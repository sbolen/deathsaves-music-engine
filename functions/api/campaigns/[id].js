import {
  HttpError,
  failure,
  json,
  readJson,
  requireSameOrigin,
  requireUser,
} from "../../_lib/auth.js";

const ID_RE = /^[a-zA-Z0-9-]{8,64}$/;
const MAX_DATA = 180_000;

function normalise(payload) {
  const id = String(payload.id || "");
  if (!ID_RE.test(id)) throw new HttpError(400, "That campaign id is not valid.");
  const name = String(payload.name || "").trim().slice(0, 120) || "Untitled campaign";
  const updatedAt = Number(payload.updatedAt);
  if (!Number.isFinite(updatedAt) || updatedAt <= 0) {
    throw new HttpError(400, "Send the campaign's updatedAt timestamp.");
  }
  if (!payload.data || typeof payload.data !== "object") {
    throw new HttpError(400, "Send the campaign data.");
  }
  const data = JSON.stringify(payload.data);
  if (data.length > MAX_DATA) throw new HttpError(413, "This campaign is too large to sync.");
  return { id, name, updatedAt, data };
}

export async function onRequestPut(context) {
  try {
    requireSameOrigin(context.request);
    const user = await requireUser(context);
    const payload = await readJson(context.request, MAX_DATA + 8_000);
    const { id, name, updatedAt, data } = normalise(payload);

    const existing = await context.env.DB.prepare(
      "SELECT id, user_id AS userId, updated_at AS updatedAt FROM campaigns WHERE id = ?"
    )
      .bind(id)
      .first();
    if (existing && existing.userId !== user.id) {
      throw new HttpError(403, "That campaign belongs to another account.");
    }
    if (existing && Number(existing.updatedAt) > updatedAt) {
      return json(
        {
          error: "This campaign was updated on another device.",
          code: "conflict",
          serverUpdatedAt: Number(existing.updatedAt),
        },
        409
      );
    }

    const now = Date.now();
    if (existing) {
      await context.env.DB.prepare(
        "UPDATE campaigns SET name = ?, data = ?, updated_at = ? WHERE id = ? AND user_id = ?"
      )
        .bind(name, data, updatedAt, id, user.id)
        .run();
    } else {
      await context.env.DB.prepare(
        "INSERT INTO campaigns (id, user_id, name, data, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?)"
      )
        .bind(id, user.id, name, data, updatedAt, now)
        .run();
    }
    return json({ campaign: { id, name, updatedAt } });
  } catch (error) {
    return failure(error);
  }
}

export async function onRequestGet(context) {
  try {
    const user = await requireUser(context);
    const id = context.params.id;
    if (!ID_RE.test(id)) throw new HttpError(400, "That campaign id is not valid.");
    const row = await context.env.DB.prepare(
      "SELECT id, name, data, updated_at AS updatedAt, created_at AS createdAt FROM campaigns WHERE id = ? AND user_id = ?"
    )
      .bind(id, user.id)
      .first();
    if (!row) throw new HttpError(404, "Campaign not found.");
    let data;
    try {
      data = JSON.parse(row.data);
    } catch {
      throw new HttpError(500, "That campaign could not be read.");
    }
    return json({ campaign: { id: row.id, name: row.name, updatedAt: Number(row.updatedAt), data } });
  } catch (error) {
    return failure(error);
  }
}

export async function onRequestDelete(context) {
  try {
    requireSameOrigin(context.request);
    const user = await requireUser(context);
    const id = context.params.id;
    if (!ID_RE.test(id)) throw new HttpError(400, "That campaign id is not valid.");
    await context.env.DB.prepare("DELETE FROM campaigns WHERE id = ? AND user_id = ?")
      .bind(id, user.id)
      .run();
    return json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
