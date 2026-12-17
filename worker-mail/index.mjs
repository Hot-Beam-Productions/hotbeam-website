const inbox = "contact@hotbeamproductions.com";
const encoder = new TextEncoder();

// The website claims each job in Firestore before signing it. No visitor can
// choose the envelope sender, recipient or additional headers.
const worker = {
  async fetch(request, env) {
    const fail = (status) => new Response(null, { status });
    if (request.method !== "POST" || new URL(request.url).pathname !== "/inquiry") return fail(404);
    const mac = request.headers.get("x-hb-signature") || "";
    const time = request.headers.get("x-hb-time") || "";
    const size = Number(request.headers.get("content-length"));
    if (!env.HB_MAIL_SECRET || env.HB_MAIL_SECRET.length < 32 || !/^[0-9a-f]{64}$/.test(mac) ||
        !/^\d{13}$/.test(time) || Math.abs(Date.now() - Number(time)) > 60000) return fail(403);
    if (!size || size > 50000) return fail(413);
    const body = await request.text();
    const key = await crypto.subtle.importKey("raw", encoder.encode(env.HB_MAIL_SECRET),
      { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const signature = Uint8Array.from(mac.match(/../g), (s) => parseInt(s, 16));
    if (!(await crypto.subtle.verify("HMAC", key, signature, encoder.encode(time + "." + body)))) return fail(403);
    if (!env.EMAIL?.send) return fail(503);
    const data = JSON.parse(body);
    // An authenticated status request can verify the configuration without sending.
    if (data.check === true) return Response.json({ configured: true });
    if (data.to?.length !== 1 || data.to[0] !== inbox ||
        !/^[^@\s]+@[^@\s]+$/.test(data.reply_to) || !data.subject || /[\r\n]/.test(data.subject) ||
        typeof data.text !== "string" || !data.text.trim()) return fail(400);
    try {
      const result = await env.EMAIL.send({
        from: { name: "Hot Beam Productions", email: "inquiries@mailer.hotbeamproductions.com" },
        to: inbox, replyTo: data.reply_to, subject: data.subject, text: data.text,
      });
      return Response.json({ id: result.messageId });
    } catch (err) {
      // Known rejections can be retried. Ambiguous failures must not duplicate mail.
      if (["E_VALIDATION_ERROR", "E_SENDER_NOT_VERIFIED", "E_RECIPIENT_NOT_ALLOWED", "E_RATE_LIMITED"].includes(err?.code))
        return fail(422);
      return fail(502);
    }
  },
};

export default worker;
