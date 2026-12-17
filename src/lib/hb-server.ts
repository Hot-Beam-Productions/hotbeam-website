import { Firestore } from "@google-cloud/firestore";
import { getVercelOidcToken } from "@vercel/oidc";
import { applicationDefault, cert, getApps, initializeApp, type Credential } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { ExternalAccountClient } from "google-auth-library";

export function isLocal() {
  return process.env.HB_LOCAL_PREVIEW === "1" && !process.env.VERCEL && process.env.NODE_ENV !== "production";
}

function createBackend() {
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const audience = process.env.HB_GCP_PROVIDER?.trim();
  const account = process.env.HB_GCP_SERVICE_ACCOUNT?.trim();
  const firebase = (credential: Credential) =>
    getApps().find((a) => a.name === "hotbeam") ??
    initializeApp({ credential, ...(projectId ? { projectId } : {}) }, "hotbeam");

  if (!audience && !account) {
    const credentials = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
      ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)
      : undefined;
    const app = firebase(credentials ? cert(credentials) : applicationDefault());
    // FieldPath, FieldValue and the database must all use the same Firestore SDK.
    const db = new Firestore({
      projectId: projectId || credentials?.project_id,
      ...(credentials ? { credentials } : {}),
      preferRest: true,
    });
    return { app, db };
  }
  if (!projectId || !audience || !account)
    throw new Error("Workload identity requires a Firebase project, provider and service account.");

  // Google caches the short-lived access token. Each refresh reads Vercel's current
  // team token from the request context, independent of the Google STS audience.
  const authClient = ExternalAccountClient.fromJSON({
    type: "external_account",
    audience,
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    token_url: "https://sts.googleapis.com/v1/token",
    subject_token_supplier: { getSubjectToken: () => getVercelOidcToken() },
    service_account_impersonation_url:
      "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/" + account + ":generateAccessToken",
    scopes: ["https://www.googleapis.com/auth/cloud-platform"],
  });
  if (!authClient) throw new Error("Could not initialize Google workload identity.");
  const app = firebase({
    async getAccessToken() {
      const { token } = await authClient.getAccessToken();
      const expiry = authClient.credentials.expiry_date;
      if (!token || !expiry || expiry <= Date.now()) throw new Error("Missing or expired Google access token.");
      return { access_token: token, expires_in: Math.floor((expiry - Date.now()) / 1000) };
    },
  });
  // Firebase Auth accepts custom credentials. Firestore requires the underlying Google client.
  return { app, db: new Firestore({ projectId, preferRest: true, authClient }) };
}

let backend: ReturnType<typeof createBackend> | undefined;
function services() {
  if (isLocal()) throw new Error("Preview cannot connect to production data");
  return (backend ??= createBackend());
}

export function getDb() {
  return services().db;
}

export async function getGoogleAccessToken() {
  const credential = services().app.options.credential;
  if (!credential) throw new Error("Missing Google credential.");
  return (await credential.getAccessToken()).access_token;
}

export async function requireEditor(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) throw new Error("Invalid origin");
  if (isLocal()) {
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.get("host") ?? ""))
      throw new Error("Loopback only");
    return {
      uid: "local",
      email: "preview@localhost",
      canReadInquiries: process.env.HB_LOCAL_ROLE !== "editor",
    };
  }
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) throw new Error("Sign in to edit");
  const id = await getAuth(services().app).verifyIdToken(token, true);
  const email = id.email?.trim().toLowerCase();
  if (!email || !id.email_verified || !email.endsWith("@hotbeamproductions.com"))
    throw new Error("Unauthorized");
  const readers = ["DANIEL", "BEAU", "CAMDAN"].map((name) =>
    process.env["HB_READER_" + name + "_UID"]?.trim(),
  );
  return { uid: id.uid, email, canReadInquiries: readers.includes(id.uid) };
}
