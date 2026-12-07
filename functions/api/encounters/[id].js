/* One saved encounter, addressed by its client-generated id.
 *
 *   GET    /api/encounters/:id  load one roster
 *   DELETE /api/encounters/:id  remove it (idempotent)
 *
 * Both are owner-scoped: a row that belongs to another sync code reads as
 * missing, so the endpoint never confirms that an id exists.
 */

import { HttpError, failure, json, requireSameOrigin } from "../../_lib/http.js";
import { checkId, readOwner } from "../../_lib/encounters.js";

export async function onRequestGet(context) {
  try {
    const owner = readOwner(context.request);
    const id = checkId(context.params.id);
    const row = await context.env.DB.prepare(
      `SELECT id, kind, name, ruleset, payload, updated_at AS updatedAt, created_at AS createdAt
         FROM saved_encounters
        WHERE id = ? AND owner = ?`
    )
      .bind(id, owner)
      .first();
    if (!row) throw new HttpError(404, "No saved record with that id.");

    return json({
      encounter: {
        id: row.id,
        kind: row.kind,
        name: row.name,
        ruleset: row.ruleset,
        payload: parsePayload(row.payload),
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
    const owner = readOwner(context.request);
    const id = checkId(context.params.id);
    const result = await context.env.DB.prepare(
      "DELETE FROM saved_encounters WHERE id = ? AND owner = ?"
    )
      .bind(id, owner)
      .run();

    const changes = Number(result && result.meta && result.meta.changes);
    return json({ ok: true, deleted: Number.isFinite(changes) ? changes > 0 : true });
  } catch (error) {
    return failure(error);
  }
}

function parsePayload(value) {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (_) {
    return null;
  }
}
