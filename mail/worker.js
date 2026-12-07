/* Internal mail worker.
 *
 * Pages cannot declare a `send_email` binding in its config, so this Worker
 * owns the binding and is reachable only through the service binding on the
 * Pages project. It has no public route and no workers.dev subdomain.
 */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "POST" || url.pathname !== "/send") {
      return new Response("Not found", { status: 404 });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
    }

    const to = String(body && body.to ? body.to : "").trim();
    const subject = String(body && body.subject ? body.subject : "").trim();
    const text = String(body && body.text ? body.text : "");
    const html = String(body && body.html ? body.html : "");
    if (!to || !subject || (!text && !html)) {
      return Response.json({ ok: false, error: "Missing fields" }, { status: 400 });
    }

    try {
      const result = await env.EMAIL.send({
        to,
        from: { email: "signin@deathsaves.rip", name: "DeathSaves.rip" },
        subject,
        text,
        html,
      });
      return Response.json({ ok: true, id: result.messageId });
    } catch (error) {
      console.error("mail worker send failed", error && error.code, error && error.message);
      return Response.json(
        { ok: false, code: (error && error.code) || "send_failed" },
        { status: 502 }
      );
    }
  },
};
