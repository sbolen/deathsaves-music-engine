/* Shared validation for /api/encounters, which stores two kinds of row:
 * `encounter` (a named roster) and `homebrew` (one custom monster).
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

/* saved_encounters holds two kinds of row. An `encounter` is a named roster;
   a `homebrew` is one custom monster. Sharing the table keeps the owner model,
   the conflict check, and the client mirror identical for both. */
export const KINDS = new Set(["encounter", "homebrew"]);
export const SIZES = new Set([
  "Tiny",
  "Small",
  "Medium",
  "Large",
  "Huge",
  "Gargantuan",
]);
export const MAX_TYPE = 40;
export const MAX_SPEED = 80;
export const MAX_FEATURES = 30;
export const MAX_DESC = 4_000;
export const ABILITY_KEYS = [
  "strength",
  "dexterity",
  "constitution",
  "intelligence",
  "wisdom",
  "charisma",
];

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

/* The list endpoint defaults to encounters so an older client that knows
   nothing about homebrew keeps receiving exactly what it used to. */
export function readKind(request) {
  const value = new URL(request.url).searchParams.get("kind") || "encounter";
  return checkKind(value);
}

export function checkKind(value) {
  const kind = String(value || "encounter")
    .trim()
    .toLowerCase();
  if (!KINDS.has(kind)) throw new HttpError(400, "Choose encounter or homebrew.");
  return kind;
}

const LOOT_MODES = new Set(["auto", "purse", "hoard", "boss"]);

function normalizeLoot(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "object") {
    throw new HttpError(400, "Send loot as an object.");
  }
  const seed = integer(value.seed ?? 1, 0, 4294967295, "Loot seed");
  const mode = String(value.mode || "auto");
  if (!LOOT_MODES.has(mode)) {
    throw new HttpError(400, "Choose auto, purse, hoard, or boss loot.");
  }
  const gen = integer(value.gen ?? 100, 50, 200, "Loot generosity");
  return { seed, mode, gen };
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
  const loot = normalizeLoot(body.loot);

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
    /* SRD/homebrew keys use letters, digits, `_`, and `-`. The builder's
       generic CR slots add `cr:<value>`, so `:` and `.` are allowed too. */
    if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(key)) {
      throw new HttpError(400, "That monster key is not valid.");
    }
    if (seen.has(key)) throw new HttpError(400, "Send each monster once.");
    seen.add(key);
    return { key, qty: integer(entry.qty, 1, 99, "Monster quantity") };
  });

  const payloadData = { rules, party, level, monsters };
  if (loot) payloadData.loot = loot;
  const payload = JSON.stringify(payloadData);
  if (new TextEncoder().encode(payload).length > MAX_PAYLOAD) {
    throw new HttpError(413, "That encounter is too large to save.");
  }
  return { rules, payload };
}

function text(value, max, label, { allowEmpty = false } = {}) {
  const clean = String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean && !allowEmpty) throw new HttpError(400, `Give the monster a ${label}.`);
  if (clean.length > max) {
    throw new HttpError(400, `Keep the monster's ${label} under ${max} characters.`);
  }
  return clean;
}

function featureList(value, label) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new HttpError(400, `Send ${label} as a list.`);
  }
  if (value.length > MAX_FEATURES) {
    throw new HttpError(413, `A monster can hold ${MAX_FEATURES} ${label}.`);
  }
  return value.map((entry) => {
    if (!entry || typeof entry !== "object") {
      throw new HttpError(400, `Each ${label.replace(/s$/, "")} needs a name.`);
    }
    return {
      name: text(entry.name, MAX_NAME, `${label.replace(/s$/, "")} name`),
      desc: text(entry.desc, MAX_DESC, "description", { allowEmpty: true }),
    };
  });
}

/* Returns { rules, payload }: the canonical homebrew monster that gets stored.
   `rules` is the ruleset it was written under; the client shows homebrew
   monsters under both, because they are not tied to the SRD. */
export function normalizeHomebrew(body) {
  if (!body || typeof body !== "object") {
    throw new HttpError(400, "Send the monster as JSON.");
  }

  const rules = String(body.rules || "");
  if (!RULESETS.has(rules)) throw new HttpError(400, "Choose the 2014 or 2024 rules.");

  const size = text(body.size, 20, "size");
  const normalisedSize = size.charAt(0).toUpperCase() + size.slice(1).toLowerCase();
  if (!SIZES.has(normalisedSize)) {
    throw new HttpError(400, "Choose a size from Tiny to Gargantuan.");
  }

  const cr = Number(body.cr);
  if (!Number.isFinite(cr) || cr < 0 || cr > 30) {
    throw new HttpError(400, "Challenge rating must be between 0 and 30.");
  }

  const rawAbilities = body.abilities && typeof body.abilities === "object"
    ? body.abilities
    : {};
  const abilities = {};
  ABILITY_KEYS.forEach((key) => {
    abilities[key] = integer(rawAbilities[key] ?? 10, 1, 40, "Ability score");
  });

  const payload = JSON.stringify({
    rules,
    size: normalisedSize,
    creatureType: text(body.creatureType, MAX_TYPE, "type"),
    cr: Math.round(cr * 1000) / 1000,
    ac: integer(body.ac, 1, 40, "Armor Class"),
    hp: integer(body.hp, 1, 5_000, "Hit Points"),
    speed: text(body.speed ?? "30 ft.", MAX_SPEED, "speed"),
    abilities,
    traits: featureList(body.traits, "traits"),
    actions: featureList(body.actions, "actions"),
  });
  if (new TextEncoder().encode(payload).length > MAX_PAYLOAD) {
    throw new HttpError(413, "That monster is too large to save.");
  }
  return { rules, payload };
}
