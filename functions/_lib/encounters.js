/* Shared validation for the saved-encounter routes under /api/encounters.
 *
 * The owner is SHA-256(compact sync code), which the browser already derives
 * for the campaign sync. It arrives in the x-ds-owner header so it stays out
 * of URL logs. The code itself never reaches the server.
 */

import { HttpError } from "./http.js";

export const OWNER_RE = /^[a-f0-9]{64}$/;
export const ID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export const MAX_NAME = 80;
export const MAX_PAYLOAD = 64_000;
export const MAX_MONSTERS = 60;
export const MAX_PER_OWNER = 200;
export const RULESETS = new Set(["2014", "2024"]);

/* The body is the payload plus a name, an id, and a timestamp. */
export const MAX_BODY = MAX_PAYLOAD + 8_000;

export function readOwner(request) {
  const owner = String(request.headers.get("x-ds-owner") || "")
    .trim()
    .toLowerCase();
  if (!OWNER_RE.test(owner)) {
    throw new HttpError(401, "Open a sync code before saving encounters to the cloud.");
  }
  return owner;
}

export function checkId(id) {
  const value = String(id || "")
    .trim()
    .toLowerCase();
  if (!ID_RE.test(value)) throw new HttpError(400, "That saved encounter id is not valid.");
  return value;
}

export function normalizeName(value) {
  const name = String(value || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!name) throw new HttpError(400, "Give the encounter a name.");
  if (name.length > MAX_NAME) {
    throw new HttpError(400, `Keep the name under ${MAX_NAME} characters.`);
  }
  return name;
}

function integer(value, min, max, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || Math.round(number) !== number) {
    throw new HttpError(400, `Send ${label} as a whole number.`);
  }
  const rounded = Math.round(number);
  if (rounded < min || rounded > max) {
    throw new HttpError(400, `${label} must be between ${min} and ${max}.`);
  }
  return rounded;
}

/* Returns { rules, payload }: the canonical roster JSON that gets stored. */
export function normalizeEncounter(body) {
  if (!body || typeof body !== "object") {
    throw new HttpError(400, "Send the encounter as JSON.");
  }

  const rules = String(body.rules || "");
  if (!RULESETS.has(rules)) throw new HttpError(400, "Choose a 2014 or 2024 encounter.");

  const party = integer(body.party, 1, 10, "Party size");
  const level = integer(body.level, 1, 20, "Party level");

  if (!Array.isArray(body.monsters)) throw new HttpError(400, "Send the monster list.");
  if (body.monsters.length > MAX_MONSTERS) {
    throw new HttpError(413, `An encounter can hold ${MAX_MONSTERS} monster entries.`);
  }

  const seen = new Set();
  const monsters = body.monsters.map((entry) => {
    if (!entry || typeof entry !== "object") {
      throw new HttpError(400, "Each monster needs a key and a quantity.");
    }
    const key = String(entry.key || "").trim();
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(key)) {
      throw new HttpError(400, "That monster key is not valid.");
    }
    if (seen.has(key)) throw new HttpError(400, "Send each monster once.");
    seen.add(key);
    return { key, qty: integer(entry.qty, 1, 99, "Monster quantity") };
  });

  const payload = JSON.stringify({ rules, party, level, monsters });
  if (new TextEncoder().encode(payload).length > MAX_PAYLOAD) {
    throw new HttpError(413, "That encounter is too large to save.");
  }
  return { rules, payload };
}
