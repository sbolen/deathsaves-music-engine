/* Saved encounters and homebrew monsters: one named record per row, owned by
 * a sync code.
 *
 *   GET  /api/encounters?kind=encounter|homebrew  list the caller's records
 *   POST /api/encounters                          create or update one
 *
 * `kind` defaults to `encounter`, so a client that predates homebrew keeps
 * receiving exactly the list it used to. The list carries the payload too, so
 * a device can merge in one request instead of fetching each record. Rows are
 * capped per owner and per kind to bound the free-tier write quota.
 */

import { HttpError, failure, json, readJson, requireSameOrigin } from "../../_lib/http.js";
import {
  MAX_BODY,
  MAX_PER_OWNER,
  checkId,
  checkKind,
  normalizeEncounter,
  normalizeHomebrew,
  normalizeName,
  readKind,
  readOwner,
} from "../../_lib/encounters.js";

export async function onRequestGet(context) {
  try {
    const owner = readOwner(context.request);
    const kind = readKind(context.request);
    const { results } = await context.env.DB.prepare(
      `SELECT id, kind, name, ruleset, payload, updated_at AS updatedAt
         FROM saved_encounters
        WHERE owner = ? AND kind = ?
        ORDER BY updated_at DESC
        LIMIT ?`
    )
      .bind(owner, kind, MAX_PER_OWNER)
      .all();

    const encounters = (results || []).map((row) => ({
      id: row.id,
      kind: row.kind,
      name: row.name,
      ruleset: row.ruleset,
      payload: parsePayload(row.payload),
      updatedAt: Number(row.updatedAt),
    }));
    return json({ encounters, kind });
  } catch (error) {
    return failure(error);
  }
}

export async function onRequestPost(context) {
  try {
    requireSameOrigin(context.request);
    const owner = readOwner(context.request);
    const body = await readJson(context.request, MAX_BODY);

    const kind = checkKind(body.kind);
    const id = checkId(body.id);
    const name = normalizeName(body.name);
    const { rules, payload } =
      kind === "homebrew" ? normalizeHomebrew(body) : normalizeEncounter(body);
    const updatedAt = Number(body.updatedAt);
    if (!Number.isFinite(updatedAt) || updatedAt <= 0) {
      throw new HttpError(400, "Send the record's updatedAt timestamp.");
    }

    const db = context.env.DB;
    const existing = await db
      .prepare("SELECT owner, kind, updated_at AS updatedAt FROM saved_encounters WHERE id = ?")
      .bind(id)
      .first();

    if (existing && (existing.owner !== owner || existing.kind !== kind)) {
      throw new HttpError(404, "No saved record with that id.");
    }
    if (existing && Number(existing.updatedAt) > updatedAt) {
      return json(
        { error: "This was updated on another device.", code: "conflict" },
        409
      );
    }

    if (existing) {
      await db
        .prepare(
          `UPDATE saved_encounters
              SET name = ?, ruleset = ?, payload = ?, updated_at = ?
            WHERE id = ? AND owner = ?`
        )
        .bind(name, rules, payload, updatedAt, id, owner)
        .run();
      return json({ ok: true, updatedAt });
    }

    const count = await db
      .prepare("SELECT COUNT(*) AS total FROM saved_encounters WHERE owner = ? AND kind = ?")
      .bind(owner, kind)
      .first();
    if (Number(count && count.total) >= MAX_PER_OWNER) {
      const label = kind === "homebrew" ? "homebrew monsters" : "saved encounters";
      return json(
        {
          error: `That sync code already holds ${MAX_PER_OWNER} ${label}. Delete one first.`,
          code: "limit",
        },
        409
      );
    }

    await db
      .prepare(
        `INSERT INTO saved_encounters (id, owner, kind, name, ruleset, payload, updated_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(id, owner, kind, name, rules, payload, updatedAt, Date.now())
      .run();
    return json({ ok: true, updatedAt });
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
