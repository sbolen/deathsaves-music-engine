import {
  HttpError,
  LOGIN_MS,
  failure,
  json,
  normaliseEmail,
  randomToken,
  readJson,
  requireSameOrigin,
  safeNext,
  sha256Hex,
} from "../../_lib/auth.js";
import { signInEmail } from "../../_lib/email.js";

const MINUTES = Math.round(LOGIN_MS / 60000);
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX = 3;

export async function onRequestPost(context) {
  try {
    const { request, env } = context;
    requireSameOrigin(request);
    const body = await readJson(request, 4000);
    const email = normaliseEmail(body.email);
    if (!email) throw new HttpError(400, "That does not look like an email address.");
    const next = safeNext(body.next);

    const recent = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM login_tokens WHERE email = ? AND created_at > ?"
    )
      .bind(email, Date.now() - RATE_WINDOW_MS)
      .first();
    if (Number(recent && recent.n) >= RATE_MAX) {
      throw new HttpError(429, "That address has asked for several links. Try again in a few minutes.");
    }

    const token = randomToken();
    const tokenHash = await sha256Hex(token);
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM login_tokens WHERE expires_at < ?").bind(now),
      env.DB.prepare(
        "INSERT INTO login_tokens (token_hash, email, next_path, expires_at, created_at) VALUES (?, ?, ?, ?, ?)"
      ).bind(tokenHash, email, next, now + LOGIN_MS, now),
    ]);

    const origin = new URL(request.url).origin;
    const link = `${origin}/api/auth/verify?token=${encodeURIComponent(token)}&next=${encodeURIComponent(next)}`;
    const message = signInEmail({ link, minutes: MINUTES });

    // Local development can print the link instead of waiting on a mailbox.
    const devMode = env.DEV_LINKS === "1";
    let delivered = true;
    if (!devMode) {
      try {
        const response = await env.MAIL.fetch("https://mail/send", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            to: email,
            subject: message.subject,
            text: message.text,
            html: message.html,
          }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.ok) {
          delivered = false;
          console.error("sign-in email failed", response.status, result && result.code);
        }
      } catch (error) {
        delivered = false;
        console.error("sign-in email failed", error && error.message);
      }
    }

    return json({ ok: true, delivered, ...(devMode ? { link } : {}) });
  } catch (error) {
    return failure(error);
  }
}
