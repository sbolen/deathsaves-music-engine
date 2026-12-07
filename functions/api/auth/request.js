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

    let delivered = true;
    try {
      await env.EMAIL.send({
        to: email,
        from: { email: "signin@deathsaves.rip", name: "DeathSaves.rip" },
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
    } catch (error) {
      delivered = false;
      console.error("sign-in email failed", error && error.code, error && error.message);
    }

    // Local development can print the link instead of waiting on a mailbox.
    const devLink = env.DEV_LINKS === "1" ? link : undefined;
    return json({ ok: true, delivered, ...(devLink ? { link: devLink } : {}) });
  } catch (error) {
    return failure(error);
  }
}
