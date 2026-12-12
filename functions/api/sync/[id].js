import { HttpError, failure, json, readJson, requireSameOrigin } from "../../_lib/http.js";

const ID_RE = /^[a-f0-9]{64}$/;
const MAX_CIPHERTEXT = 200_000;

function checkId(id) {
  if (!ID_RE.test(id)) throw new HttpError(400, "That sync id is not valid.");
}

export async function onRequestPut(context) {
  try {
    requireSameOrigin(context.request);
    const id = context.params.id;
    checkId(id);
    const body = await readJson(context.request, MAX_CIPHERTEXT + 2_000);
    const salt = String(body.salt || "");
    const iv = String(body.iv || "");
    const ciphertext = String(body.ciphertext || "");
    const updatedAt = Number(body.updatedAt);
    if (!salt || salt.length > 64) throw new HttpError(400, "Missing salt.");
    if (!iv || iv.length > 64) throw new HttpError(400, "Missing iv.");
    if (!ciphertext || ciphertext.length > MAX_CIPHERTEXT) {
      throw new HttpError(413, "That campaign is too large to sync.");
    }
    if (!Number.isFinite(updatedAt) || updatedAt <= 0) {
      throw new HttpError(400, "Send the campaign's updatedAt timestamp.");
    }

    const existing = await context.env.DB.prepare(
      "SELECT updated_at AS updatedAt FROM sync_blobs WHERE id = ?"
    )
      .bind(id)
      .first();
    if (existing && Number(existing.updatedAt) > updatedAt) {
      return json({ error: "This campaign was updated on another device.", code: "conflict" }, 409);
    }

    const now = Date.now();
    if (existing) {
      await context.env.DB.prepare(
        "UPDATE sync_blobs SET salt = ?, iv = ?, ciphertext = ?, updated_at = ? WHERE id = ?"
      )
        .bind(salt, iv, ciphertext, updatedAt, id)
        .run();
    } else {
      await context.env.DB.prepare(
        "INSERT INTO sync_blobs (id, salt, iv, ciphertext, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?)"
      )
        .bind(id, salt, iv, ciphertext, updatedAt, now)
        .run();
    }
    return json({ ok: true, updatedAt });
  } catch (error) {
    return failure(error);
  }
}

export async function onRequestGet(context) {
  try {
    const id = context.params.id;
    checkId(id);
    const row = await context.env.DB.prepare(
      "SELECT salt, iv, ciphertext, updated_at AS updatedAt FROM sync_blobs WHERE id = ?"
    )
      .bind(id)
      .first();
    if (!row) throw new HttpError(404, "No campaign is stored under that code.");
    return json({ blob: { salt: row.salt, iv: row.iv, ciphertext: row.ciphertext, updatedAt: Number(row.updatedAt) } });
  } catch (error) {
    return failure(error);
  }
}

/* Deleting a sync code is account deletion for that code. The encrypted blob
   and the saved encounters/homebrew owned by the same SHA-256(code) go
   together, so a code that stops working cannot leave readable rows behind.
   Share links are separate capabilities and are revoked from the campaign
   page, not here. */
export async function onRequestDelete(context) {
  try {
    requireSameOrigin(context.request);
    const id = context.params.id;
    checkId(id);
    await context.env.DB.batch([
      context.env.DB.prepare("DELETE FROM saved_encounters WHERE owner = ?").bind(id),
      context.env.DB.prepare("DELETE FROM sync_blobs WHERE id = ?").bind(id),
    ]);
    return json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
