// The website checks publication or editor access before signing an individual request.
const site = "https://www.hotbeamproductions.com";
const filename = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.(webp|webm|mp4)$/;
const encoder = new TextEncoder();

async function authorized(url, method, key, secret) {
  const expires = url.searchParams.get("expires");
  const signature = url.searchParams.get("signature");
  const remaining = Number(expires) - Math.floor(Date.now() / 1000);
  if (
    !secret || secret.length < 32 || !filename.test(key) || [...url.searchParams].length !== 2 ||
    !/^\d{10}$/.test(expires) || remaining <= 0 || remaining > (method === "PUT" ? 300 : 60) + 5 ||
    !/^[a-f0-9]{64}$/.test(signature)
  ) return false;
  const signingKey = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"],
  );
  const bytes = Uint8Array.from(signature.match(/../g), (pair) => parseInt(pair, 16));
  return crypto.subtle.verify(
    "HMAC", signingKey, bytes, encoder.encode(["hotbeam:r2:v1", method, key, expires].join("\n")),
  );
}

function byteRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || !(match[1] || match[2])) return null;
  const offset = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return offset > end ? null : { offset, length: end - offset + 1 };
}

const mediaWorker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    const key = url.pathname.slice(1);
    const origin = request.headers.get("Origin");
    const preflight = request.method === "OPTIONS";
    const method = preflight ? request.headers.get("Access-Control-Request-Method") : request.method;
    const headers = new Headers({
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      Vary: "Origin, Range",
    });
    const reply = (status, body = null) => new Response(body, { status, headers });
    if ((origin && origin !== site) || (preflight && !origin)) return reply(403);
    if (origin === site) {
      headers.set("Access-Control-Allow-Origin", site);
      headers.set("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges");
    }
    if (!["PUT", "GET", "HEAD"].includes(method)) return reply(405);
    try {
      if (!(await authorized(url, method, key, env.HB_MEDIA_SIGNING_SECRET))) return reply(403);
      if (preflight) {
        headers.set("Access-Control-Allow-Methods", method);
        headers.set("Access-Control-Allow-Headers", "Content-Type, Range");
        return reply(204);
      }
      const type = key.endsWith(".webp") ? "image/webp" : key.endsWith(".webm") ? "video/webm" : "video/mp4";
      if (method === "PUT") {
        if (request.headers.get("Content-Type") !== type || request.headers.has("Content-Encoding")) {
          return reply(415);
        }
        const size = Number(request.headers.get("Content-Length"));
        if (!request.body || !Number.isSafeInteger(size) || size <= 0) return reply(411);
        if (size > (type === "image/webp" ? 10 : 50) * 1024 * 1024) return reply(413);
        const saved = await env.MEDIA.put(key, request.body, {
          onlyIf: new Headers({ "If-None-Match": "*" }),
          httpMetadata: { contentType: type, cacheControl: "private, no-store" },
        });
        return reply(saved ? 201 : 412);
      }

      const rangeHeader = request.headers.get("Range");
      headers.set("Content-Type", type);
      headers.set("Accept-Ranges", "bytes");
      if (method === "HEAD" || rangeHeader) {
        const meta = await env.MEDIA.head(key);
        if (!meta) return reply(404);
        if (method === "HEAD") {
          headers.set("Content-Length", String(meta.size));
          return reply(200);
        }
        const range = byteRange(rangeHeader, meta.size);
        if (!range) {
          headers.set("Content-Range", "bytes */" + meta.size);
          return reply(416);
        }
        const object = await env.MEDIA.get(key, { range });
        if (!object) return reply(404);
        const end = range.offset + range.length - 1;
        headers.set("Content-Range", `bytes ${range.offset}-${end}/${meta.size}`);
        headers.set("Content-Length", String(range.length));
        return reply(206, object.body);
      }
      const object = await env.MEDIA.get(key);
      if (!object) return reply(404);
      headers.set("Content-Length", String(object.size));
      return reply(200, object.body);
    } catch {
      return reply(503);
    }
  },
};

export default mediaWorker;
