/* Shared helpers for the Pages Functions under /api.
 *
 * Sessions are opaque random tokens in an HttpOnly cookie; only their SHA-256
 * hash is stored. Login tokens are single-use and expire in 15 minutes. The
 * campaign APIs are same-origin JSON only.
 */

export const SESSION_COOKIE = "ds_session";
export const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
export const LOGIN_MS = 15 * 60 * 1000;

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });
}

export function failure(error) {
  if (error instanceof HttpError) return json({ error: error.message }, error.status);
  console.error("api error", error);
  return json({ error: "Something went wrong. Try again." }, 500);
}

export async function readJson(request, limit = 200_000) {
  const type = request.headers.get("content-type") || "";
  if (!type.includes("application/json")) {
    throw new HttpError(415, "Send JSON.");
  }
  const text = await request.text();
  if (text.length > limit) throw new HttpError(413, "That is too large to sync.");
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "That request was not valid JSON.");
  }
}

/* Mutations must come from this origin. SameSite=Lax on the session cookie
   already blocks cross-site POSTs in current browsers; this is the explicit
   check on top. */
export function requireSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return; // non-browser clients and same-origin form posts
  let expected;
  try {
    expected = new URL(request.url).origin;
  } catch {
    throw new HttpError(400, "Bad request.");
  }
  if (origin !== expected) throw new HttpError(403, "Cross-origin request refused.");
}

export function readCookie(request, name) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

function cookieHeader(request, value, maxAge) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function sessionCookie(request, token) {
  return cookieHeader(request, token, Math.floor(SESSION_MS / 1000));
}

export function clearSessionCookie(request) {
  return cookieHeader(request, "", 0);
}

export function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function normaliseEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  if (email.length > 254) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return null;
  return email;
}

export function safeNext(value) {
  const next = String(value || "").trim();
  if (!next.startsWith("/") || next.startsWith("//")) return "/campaign.html";
  if (next.length > 200) return "/campaign.html";
  return next;
}

export async function requireUser(context) {
  const token = readCookie(context.request, SESSION_COOKIE);
  if (!token) throw new HttpError(401, "Sign in first.");
  const hash = await sha256Hex(token);
  const row = await context.env.DB.prepare(
    `SELECT s.user_id AS id, s.expires_at AS expiresAt, u.email AS email
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?`
  )
    .bind(hash)
    .first();
  if (!row) throw new HttpError(401, "That session has expired.");
  if (Number(row.expiresAt) < Date.now()) {
    await context.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(hash).run();
    throw new HttpError(401, "That session has expired.");
  }
  return { id: row.id, email: row.email };
}

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
