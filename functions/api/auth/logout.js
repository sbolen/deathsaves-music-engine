import {
  SESSION_COOKIE,
  clearSessionCookie,
  failure,
  json,
  readCookie,
  requireSameOrigin,
  sha256Hex,
} from "../../_lib/auth.js";

export async function onRequestPost(context) {
  try {
    const { request, env } = context;
    requireSameOrigin(request);
    const token = readCookie(request, SESSION_COOKIE);
    if (token) {
      await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?")
        .bind(await sha256Hex(token))
        .run();
    }
    return json({ ok: true }, 200, { "Set-Cookie": clearSessionCookie(request) });
  } catch (error) {
    return failure(error);
  }
}
