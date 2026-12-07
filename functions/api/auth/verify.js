import {
  SESSION_MS,
  randomToken,
  safeNext,
  sessionCookie,
  sha256Hex,
} from "../../_lib/auth.js";

function redirect(location, headers = {}) {
  return new Response(null, { status: 302, headers: { Location: location, "cache-control": "no-store", ...headers } });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  const next = safeNext(url.searchParams.get("next"));
  const fallback = "/campaign.html";

  if (!token) return redirect(`${fallback}?auth=invalid`);

  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare(
    "SELECT email, next_path, expires_at AS expiresAt, used_at AS usedAt FROM login_tokens WHERE token_hash = ?"
  )
    .bind(tokenHash)
    .first();

  if (!row) return redirect(`${fallback}?auth=invalid`);
  if (row.usedAt) return redirect(`${fallback}?auth=used`);
  if (Number(row.expiresAt) < Date.now()) return redirect(`${fallback}?auth=expired`);

  const now = Date.now();
  const claimed = await env.DB.prepare(
    "UPDATE login_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL"
  )
    .bind(now, tokenHash)
    .run();
  if (!claimed.meta || claimed.meta.changes !== 1) {
    return redirect(`${fallback}?auth=used`);
  }

  const user = await env.DB.prepare(
    `INSERT INTO users (id, email, created_at, last_seen_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET last_seen_at = excluded.last_seen_at
     RETURNING id`
  )
    .bind(crypto.randomUUID(), row.email, now, now)
    .first();

  const session = randomToken();
  const sessionHash = await sha256Hex(session);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
    env.DB.prepare(
      "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)"
    ).bind(sessionHash, user.id, now + SESSION_MS, now),
  ]);

  const target = row.next_path && row.next_path.startsWith("/") ? row.next_path : next;
  return redirect(`${target}?welcome=1`, { "Set-Cookie": sessionCookie(request, session) });
}
