import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { isLocal } from "./hb-server";

export const mediaRoot = join(/* turbopackIgnore: true */ process.cwd(), ".hotbeam", "media");
export const mediaKey =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.(webp|webm|mp4)$/;
export const mediaCookie = "hb-media";
const ttl = 900;
const mediaFields = new Set([
  "mainImageUrl",
  "listingImageUrl",
  "imageUrl",
  "heroLogo",
  "videoPoster",
  "heroVideo",
  "videoUrl",
  "mobileVideoUrl",
  "gallery",
]);

// Local route modules can be evaluated in different bundles in the same dev server.
const local = globalThis as typeof globalThis & { hbLocalMediaSecret?: Buffer };
function signature(expiry: string) {
  const secret = isLocal() ? (local.hbLocalMediaSecret ??= randomBytes(32)) : process.env.HB_PREVIEW_SECRET;
  if (!secret) return null;
  return createHmac("sha256", secret)
    .update("hotbeam:media:v1:" + expiry)
    .digest("base64url");
}

export function withMediaCookie<T extends Response>(response: T): T {
  const expiry = String(Date.now() + ttl * 1000);
  const mac = signature(expiry);
  response.headers.set("Cache-Control", "private, no-store");
  if (mac)
    response.headers.append(
      "Set-Cookie",
      `${mediaCookie}=${expiry}.${mac}; Path=/api/media; Max-Age=${ttl}; HttpOnly; SameSite=Strict${isLocal() ? "" : "; Secure"}`,
    );
  return response;
}

export function hasMediaAccess(ticket?: string): boolean {
  const match = ticket?.match(/^(\d{13})\.([A-Za-z0-9_-]{43})$/);
  if (!match || Number(match[1]) <= Date.now()) return false;
  const expected = signature(match[1]);
  return !!expected && timingSafeEqual(Buffer.from(expected), Buffer.from(match[2]));
}

// Match only actual media fields. A pasted draft URL in a note or caption isn't a publication.
export function referencesMedia(value: unknown, url: string, field = ""): boolean {
  if (typeof value === "string") return mediaFields.has(field) && value.split(/[?#]/, 1)[0] === url;
  if (Array.isArray(value)) return value.some((item) => referencesMedia(item, url, field));
  if (!value || typeof value !== "object" || ("hidden" in value && value.hidden)) return false;
  return Object.entries(value).some(([name, child]) => {
    // The Our Work page only renders a thumbnail while the project is featured.
    if (name === "listingImageUrl" && !("featured" in value && value.featured)) return false;
    return referencesMedia(child, url, name);
  });
}

function mediaType(key: string) {
  return key.endsWith(".webp") ? "image/webp" : key.endsWith(".webm") ? "video/webm" : "video/mp4";
}

// Use a private R2 binding when the site's S3 credentials only cover the old public bucket.
function workerUrl(key: string, method: "PUT" | "GET" | "HEAD") {
  const host = process.env.HB_MEDIA_ORIGIN?.trim();
  const secret = process.env.HB_MEDIA_SIGNING_SECRET;
  if (!host && !secret) return null;
  if (isLocal() || !mediaKey.test(key) || !host || !secret || secret.length < 32)
    throw new Error("Private media signing is unavailable.");
  const origin = new URL(host);
  if (origin.protocol !== "https:" || host.replace(/\/$/, "") !== origin.origin)
    throw new Error("Expected an HTTPS media origin.");
  const expires = Math.floor(Date.now() / 1000) + (method === "PUT" ? 300 : 60);
  const signature = createHmac("sha256", secret)
    .update(["hotbeam:r2:v1", method, key, expires].join("\n"))
    .digest("hex");
  return `${origin.origin}/${key}?expires=${expires}&signature=${signature}`;
}

let client: S3Client | undefined;
function storage(key: string) {
  const account = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.HB_PRIVATE_MEDIA_BUCKET?.trim();
  const legacy = process.env.R2_BUCKET_NAME?.trim();
  if (
    isLocal() ||
    !mediaKey.test(key) ||
    !account ||
    !accessKeyId ||
    !secretAccessKey ||
    !process.env.HB_PREVIEW_SECRET ||
    !bucket ||
    !legacy ||
    bucket === legacy ||
    !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)
  ) {
    throw new Error("Private media storage is not configured.");
  }
  client ??= new S3Client({
    region: "auto",
    endpoint: `https://${account}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
  });
  return { client, object: { Bucket: bucket, Key: key }, type: mediaType(key) };
}

export async function storeMedia(key: string, bytes: Buffer) {
  const url = workerUrl(key, "PUT");
  if (url) {
    const result = await fetch(url, {
      method: "PUT",
      body: new Uint8Array(bytes),
      headers: { "Content-Type": mediaType(key) },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (!result.ok) throw new Error("Unable to save private media.");
    return;
  }
  const { client, object, type } = storage(key);
  await client.send(
    new PutObjectCommand({
      ...object,
      ContentType: type,
      Body: bytes,
      CacheControl: "private, no-store",
    }),
  );
}

export async function videoUploadUrl(key: string) {
  if (!mediaType(key).startsWith("video/")) throw new Error("Only video uploads may bypass image processing.");
  const url = workerUrl(key, "PUT");
  if (url) return url;
  const { client, object, type } = storage(key);
  return getSignedUrl(client, new PutObjectCommand({ ...object, ContentType: type }), {
    expiresIn: 300,
    signableHeaders: new Set(["content-type"]),
  });
}

export async function mediaReadUrl(key: string, head: boolean) {
  const url = workerUrl(key, head ? "HEAD" : "GET");
  if (url) return url;
  const { client, object, type } = storage(key);
  const command = head
    ? new HeadObjectCommand(object)
    : new GetObjectCommand({
        ...object,
        ResponseCacheControl: "private, no-store",
        ResponseContentType: type,
      });
  return getSignedUrl(client, command, { expiresIn: 60 });
}
