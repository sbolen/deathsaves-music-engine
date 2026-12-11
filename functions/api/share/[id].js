/* Player-safe recap share links.
 *
 *   PUT    /api/share/:id  create or refresh a player-safe payload
 *   GET    /api/share/:id  read it (public; the token is the capability)
 *   DELETE /api/share/:id  revoke it
 *
 * The id is SHA-256(token) computed in the browser. The raw token stays in the
 * link fragment and never reaches this server. Payloads are already stripped
 * of DM-only cards and fields by site/notebook.js before they are sent.
 */

import { HttpError, failure, json, readJson, requireSameOrigin } from "../../_lib/http.js";

const ID_RE = /^[a-f0-9]{64}$/;
const MAX_PAYLOAD = 200_000;

function checkId(value) {
  const id = String(value || "");
  if (!ID_RE.test(id)) throw new HttpError(400, "That share id is not valid.");
  return id;
}

function parsePayload(value) {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (_) {
    return null;
  }
}

export async function onRequestPut(context) {
  try {
    requireSameOrigin(context.request);
    const id = checkId(context.params.id);
    const body = await readJson(context.request, MAX_PAYLOAD + 4_000);
    const payload = body.payload;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new HttpError(400, "Send a player-safe payload.");
    }
    if (payload.kind !== "campaign-player") {
      throw new HttpError(400, "That payload is not a player view.");
    }
    const serialized = JSON.stringify(payload);
    if (serialized.length > MAX_PAYLOAD) {
      throw new HttpError(413, "That recap is too large to share.");
    }
    const updatedAt = Number(body.updatedAt) || Date.now();
    const db = context.env.DB;
    const existing = await db
      .prepare("SELECT updated_at AS updatedAt FROM share_links WHERE id = ?")
      .bind(id)
      .first();
    if (existing && Number(existing.updatedAt) > updatedAt) {
      return json({ error: "This link was updated more recently.", code: "conflict" }, 409);
    }
    if (existing) {
      await db
        .prepare("UPDATE share_links SET payload = ?, updated_at = ? WHERE id = ?")
        .bind(serialized, updatedAt, id)
        .run();
    } else {
      await db
        .prepare(
          "INSERT INTO share_links (id, payload, updated_at, created_at) VALUES (?, ?, ?, ?)"
        )
        .bind(id, serialized, updatedAt, Date.now())
        .run();
    }
    return json({ ok: true, updatedAt });
  } catch (error) {
    return failure(error);
  }
}

export async function onRequestGet(context) {
  try {
    const id = checkId(context.params.id);
    const row = await context.env.DB.prepare(
      "SELECT payload, updated_at AS updatedAt, created_at AS createdAt FROM share_links WHERE id = ?"
    )
      .bind(id)
      .first();
    if (!row) throw new HttpError(404, "That share link is missing or was revoked.");
    const payload = parsePayload(row.payload);
    if (!payload) throw new HttpError(500, "That share link is unreadable.");
    return json({
      share: {
        payload,
        updatedAt: Number(row.updatedAt),
        createdAt: Number(row.createdAt),
      },
    });
  } catch (error) {
    return failure(error);
  }
}

export async function onRequestDelete(context) {
  try {
    requireSameOrigin(context.request);
    const id = checkId(context.params.id);
    await context.env.DB.prepare("DELETE FROM share_links WHERE id = ?").bind(id).run();
    return json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
