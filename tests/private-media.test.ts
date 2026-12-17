import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import worker from "../worker-media/index.mjs";
import { mediaReadUrl, storeMedia, videoUploadUrl } from "../src/lib/hb-media";

// Exercise the website signer and Worker together without a storage account.
const site = "https://www.hotbeamproductions.com";
const origin = "https://media.example.test";
const secret = randomUUID();
process.env.HB_LOCAL_PREVIEW = "0";
process.env.HB_MEDIA_ORIGIN = origin;
process.env.HB_MEDIA_SIGNING_SECRET = secret;

function bucket() {
  const files = new Map<string, string>();
  const MEDIA = {
    async put(key: string, body: ReadableStream, options: { onlyIf: Headers }) {
      assert.equal(options.onlyIf.get("If-None-Match"), "*");
      if (files.has(key)) return null;
      files.set(key, await new Response(body).text());
      return {};
    },
    async head(key: string) {
      return files.has(key) ? { size: files.get(key)!.length } : null;
    },
    async get(key: string, options?: { range: { offset: number; length: number } }) {
      const data = files.get(key);
      if (!data) return null;
      const range = options?.range;
      return {
        size: data.length,
        body: range ? data.slice(range.offset, range.offset + range.length) : data,
      };
    },
  };
  return (url: string, init?: RequestInit) =>
    worker.fetch(new Request(url, init), { MEDIA, HB_MEDIA_SIGNING_SECRET: secret });
}

test("signed video upload is create-only and browser reads support HEAD and byte ranges", async () => {
  const request = bucket();
  const key = randomUUID() + ".mp4";
  const upload = await videoUploadUrl(key);
  const get = await mediaReadUrl(key, false);
  const head = await mediaReadUrl(key, true);
  assert.equal((await request(get)).status, 404);
  const preflight = await request(upload, {
    method: "OPTIONS",
    headers: { Origin: site, "Access-Control-Request-Method": "PUT" },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), site);
  const put = {
    method: "PUT",
    headers: { Origin: site, "Content-Type": "video/mp4", "Content-Length": "10" },
    body: "0123456789",
  };
  assert.equal((await request(upload, put)).status, 201);
  assert.equal((await request(upload, put)).status, 412);
  const meta = await request(head, { method: "HEAD" });
  assert.equal(meta.status, 200);
  assert.equal(meta.headers.get("Content-Length"), "10");
  assert.equal(meta.headers.get("Content-Type"), "video/mp4");
  assert.equal(await meta.text(), "");
  assert.equal(await (await request(get)).text(), put.body);
  for (const [Range, expected] of [["bytes=2-4", "234"], ["bytes=-3", "789"], ["bytes=8-", "89"]]) {
    const response = await request(get, { headers: { Range } });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.equal(response.headers.get("Content-Length"), String(expected.length));
    assert.equal(await response.text(), expected);
  }
  const invalid = await request(get, { headers: { Range: "bytes=10-" } });
  assert.equal(invalid.status, 416);
  assert.equal(invalid.headers.get("Content-Range"), "bytes */10");
});

test("private media rejects stale or tampered links, foreign origins and invalid uploads", async (t) => {
  const request = bucket();
  const key = randomUUID() + ".webm";
  const get = await mediaReadUrl(key, false);
  const upload = await videoUploadUrl(key);
  assert.equal((await request(upload)).status, 403);
  assert.equal((await request(get, { method: "HEAD" })).status, 403);
  assert.equal((await request(get.replace(key, randomUUID() + ".webm"))).status, 403);
  assert.equal((await request(get.replace("expires=", "expires=1"))).status, 403);
  assert.equal((await request(origin + "/" + key)).status, 403);
  const foreign = await request(upload, {
    method: "OPTIONS",
    headers: { Origin: "https://other.example.test", "Access-Control-Request-Method": "PUT" },
  });
  assert.equal(foreign.status, 403);
  assert.equal(foreign.headers.has("Access-Control-Allow-Origin"), false);
  const put = (type: string, size: number) => request(upload, {
    method: "PUT", body: "x", headers: { "Content-Type": type, "Content-Length": String(size) },
  });
  assert.equal((await put("text/html", 1)).status, 415);
  assert.equal((await put("video/webm", 51 * 1024 * 1024)).status, 413);
  await assert.rejects(videoUploadUrl(randomUUID() + ".webp"));
  await assert.rejects(mediaReadUrl("../file.webp", false));
  t.mock.method(Date, "now", () => (Number(new URL(upload).searchParams.get("expires")) + 1) * 1000);
  assert.equal((await request(get)).status, 403);
  assert.equal((await put("video/webm", 1)).status, 403);
});

test("processed images go directly from the server to private storage", async (t) => {
  const request = bucket();
  const key = randomUUID() + ".webp";
  t.mock.method(globalThis, "fetch", (url: string, options: RequestInit) => {
    const headers = new Headers(options.headers);
    headers.set("Content-Length", "4");
    return request(url, { ...options, headers });
  });
  await storeMedia(key, Buffer.from("test"));
  const image = await request(await mediaReadUrl(key, false));
  assert.equal(image.headers.get("Content-Type"), "image/webp");
  assert.equal(await image.text(), "test");
});
