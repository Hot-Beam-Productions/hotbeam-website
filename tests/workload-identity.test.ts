import assert from "node:assert/strict";
import { Socket } from "node:net";
import { Readable } from "node:stream";
import { test } from "node:test";
import { deleteApp, getApp } from "firebase-admin/app";
import { ExternalAccountClient } from "google-auth-library";
import { getDb } from "../src/lib/hb-server";
import { LiveLeads } from "../src/lib/leads-storage";
import { changeSection } from "../src/lib/content-store";
import { seed } from "../src/lib/catalogue-seed";

test("Vercel workload identity supplies both Firebase Auth and Firestore REST", async (t) => {
  t.mock.method(Socket.prototype, "connect", () => assert.fail("Unexpected network request"));
  delete process.env.VERCEL;
  delete process.env.VERCEL_OIDC_TOKEN_FILE;
  delete process.env.FIRESTORE_EMULATOR_HOST;
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() / 1000 + 3600 })).toString("base64url");
  Object.assign(process.env, {
    NODE_ENV: "test",
    HB_LOCAL_PREVIEW: "1",
    FIREBASE_PROJECT_ID: "test-project",
    HB_GCP_PROVIDER: "//iam.googleapis.com/projects/123456789/locations/global/workloadIdentityPools/test/providers/vercel",
    HB_GCP_SERVICE_ACCOUNT: "",
    VERCEL_OIDC_TOKEN: "test." + payload + ".test",
  });
  assert.throws(() => getDb(), /Preview cannot connect/);
  process.env.HB_LOCAL_PREVIEW = "0";
  assert.throws(() => getDb(), /Workload identity requires/);

  process.env.HB_GCP_SERVICE_ACCOUNT = "runtime@test-project.iam.gserviceaccount.com";
  const factory = t.mock.method(ExternalAccountClient, "fromJSON");
  const db = getDb();
  const app = getApp("hotbeam");
  t.after(async () => {
    await db.terminate();
    await deleteApp(app);
  });
  assert.equal(getDb(), db);
  assert.equal(factory.mock.callCount(), 1);
  const { arguments: [config], result: client } = factory.mock.calls[0];
  assert.ok(client);
  assert.equal(config.audience, process.env.HB_GCP_PROVIDER);
  assert.equal(client.getServiceAccountEmail(), process.env.HB_GCP_SERVICE_ACCOUNT);
  assert.deepEqual(client.scopes, ["https://www.googleapis.com/auth/cloud-platform"]);
  assert.equal(await client.retrieveSubjectToken(), process.env.VERCEL_OIDC_TOKEN);

  // Prime Google's cache and intercept only the HTTP transport. Exercise the real
  // Firebase credential wrapper and the Firestore -> google-gax -> auth client path.
  client.setCredentials({ access_token: "local-test", expiry_date: Date.now() + 3600000 });
  const token = await app.options.credential!.getAccessToken();
  assert.equal(token.access_token, "local-test");
  assert.ok(token.expires_in > 3590 && token.expires_in <= 3600);
  const request = t.mock.method(client.transporter, "request", async (opts: { url: URL; headers: Headers }) => {
    assert.equal(new URL(opts.url).hostname, "firestore.googleapis.com");
    assert.equal(opts.headers.get("authorization"), "Bearer local-test");
    const missing = "projects/test-project/databases/(default)/documents/hbPublic/current";
    const result = JSON.stringify([{ missing, readTime: "2025-01-01T00:00:00Z" }]);
    return { ok: true, status: 200, body: Readable.from([Buffer.from(result)]) };
  });
  assert.equal((await db.doc("hbPublic/current").get()).exists, false);
  assert.equal(request.mock.callCount(), 1);

  // Exercise real Firestore write serialization without committing any writes.
  // Mixing versions of FieldPath or FieldValue with the database SDK breaks these.
  const home = seed.find((item) => item.key === "home")!;
  const batch = db.batch();
  t.mock.method(db, "runTransaction", async (callback: (transaction: object) => Promise<unknown>) => callback({
    get: async (ref: { path: string }) => ({
      data: () => ref.path === "hbContent/home" ? { ...home, draft: home.published } : undefined,
    }),
    set: batch.set.bind(batch),
  }));
  assert.equal(await new LiveLeads(db).allow("test", 6, new Date()), true);
  const edited = await changeSection({ key: "home", action: "publish", revision: home.revision });
  assert.deepEqual(edited.published, home.published);
  assert.equal(request.mock.callCount(), 1);
});
