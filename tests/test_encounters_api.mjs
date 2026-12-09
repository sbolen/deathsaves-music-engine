/* Contract test for saved encounters: schema, routes, and the browser module.
 *
 * Runs entirely offline against an in-memory SQLite database and a fetch shim,
 * so it covers the real route handlers and the real saved-encounters.js:
 *
 *   node --test tests/test_encounters_api.mjs
 *
 * (Node 22.5+ for node:sqlite. Wrangler is not needed.)
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { onRequestGet as listGet, onRequestPost as listPost } from "../functions/api/encounters/index.js";
import {
  onRequestGet as oneGet,
  onRequestDelete as oneDelete,
} from "../functions/api/encounters/[id].js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OWNER_A = "a".repeat(64);
const OWNER_B = "b".repeat(64);
const ID = "11111111-2222-4333-8444-555555555555";
const OTHER_ID = "99999999-2222-4333-8444-555555555555";

/* ------------------------------------------------------------------ harness */

function makeDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(ROOT, "migrations/0003-saved-encounters.sql"), "utf8"));
  return db;
}

function d1(db) {
  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      const api = {
        bind(...params) {
          api.params = params;
          return api;
        },
        params: [],
        async first() {
          const row = statement.get(...api.params);
          return row === undefined ? null : row;
        },
        async all() {
          return { results: statement.all(...api.params) };
        },
        async run() {
          const info = statement.run(...api.params);
          return { success: true, meta: { changes: Number(info.changes) } };
        },
      };
      return api;
    },
  };
}

function makeRequest(method, path, { owner, body, origin } = {}) {
  const headers = {};
  if (owner) headers["x-ds-owner"] = owner;
  if (origin) headers.origin = origin;
  if (body !== undefined) headers["content-type"] = "application/json";
  return new Request(new URL(path, "http://localhost"), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function encounterBody(over = {}) {
  return {
    id: ID,
    name: "Six ghouls",
    rules: "2014",
    party: 4,
    level: 5,
    monsters: [{ key: "srd-2014_ghoul", qty: 6 }],
    updatedAt: 1_000,
    ...over,
  };
}

async function call(handler, request, env, params = {}) {
  const response = await handler({ request, env, params });
  return { status: response.status, body: await response.json() };
}

/* ------------------------------------------------------------------- routes */

test("POST stores an encounter and GET lists it with its roster", async () => {
  const env = { DB: d1(makeDb()) };

  const created = await call(
    listPost,
    makeRequest("POST", "/api/encounters", { owner: OWNER_A, body: encounterBody() }),
    env
  );
  assert.equal(created.status, 200);
  assert.deepEqual(created.body, { ok: true, updatedAt: 1_000 });

  const listed = await call(
    listGet,
    makeRequest("GET", "/api/encounters", { owner: OWNER_A }),
    env
  );
  assert.equal(listed.status, 200);
  assert.equal(listed.body.encounters.length, 1);
  assert.equal(listed.body.encounters[0].name, "Six ghouls");
  assert.deepEqual(listed.body.encounters[0].payload.monsters, [
    { key: "srd-2014_ghoul", qty: 6 },
  ]);
});

test("POST keeps a loot seed with the encounter and rejects a bad mode", async () => {
  const env = { DB: d1(makeDb()) };
  const body = encounterBody({
    loot: { seed: 7, mode: "hoard", gen: 150 },
  });

  const created = await call(
    listPost,
    makeRequest("POST", "/api/encounters", { owner: OWNER_A, body }),
    env
  );
  assert.equal(created.status, 200);

  const listed = await call(
    listGet,
    makeRequest("GET", "/api/encounters", { owner: OWNER_A }),
    env
  );
  assert.deepEqual(listed.body.encounters[0].payload.loot, {
    seed: 7,
    mode: "hoard",
    gen: 150,
  });

  const rejected = await call(
    listPost,
    makeRequest("POST", "/api/encounters", {
      owner: OWNER_A,
      body: encounterBody({
        id: OTHER_ID,
        loot: { seed: 7, mode: "jackpot", gen: 150 },
      }),
    }),
    env
  );
  assert.equal(rejected.status, 400);
});

test("POST accepts generic CR slot keys beside SRD monsters", async () => {  const env = { DB: d1(makeDb()) };
  const body = encounterBody({
    monsters: [
      { key: "cr:0.5", qty: 4 },
      { key: "srd-2014_ghoul", qty: 1 },
    ],
  });

  const created = await call(
    listPost,
    makeRequest("POST", "/api/encounters", { owner: OWNER_A, body }),
    env
  );
  assert.equal(created.status, 200);

  const listed = await call(
    listGet,
    makeRequest("GET", "/api/encounters", { owner: OWNER_A }),
    env
  );
  assert.deepEqual(listed.body.encounters[0].payload.monsters, body.monsters);
});

test("POST updates in place and rejects a stale write with 409 conflict", async () => {
  const env = { DB: d1(makeDb()) };
  const post = (body) =>
    call(listPost, makeRequest("POST", "/api/encounters", { owner: OWNER_A, body }), env);

  await post(encounterBody({ updatedAt: 2_000 }));
  const newer = await post(encounterBody({ name: "Ghoul ambush", updatedAt: 3_000 }));
  assert.equal(newer.status, 200);

  const stale = await post(encounterBody({ name: "Stale", updatedAt: 2_500 }));
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, "conflict");

  const listed = await call(listGet, makeRequest("GET", "/api/encounters", { owner: OWNER_A }), env);
  assert.equal(listed.body.encounters[0].name, "Ghoul ambush");
});

test("owner scoping: another code cannot read or overwrite a row", async () => {
  const env = { DB: d1(makeDb()) };
  await call(
    listPost,
    makeRequest("POST", "/api/encounters", { owner: OWNER_A, body: encounterBody() }),
    env
  );

  const foreignGet = await call(
    oneGet,
    makeRequest("GET", `/api/encounters/${ID}`, { owner: OWNER_B }),
    env,
    { id: ID }
  );
  assert.equal(foreignGet.status, 404);

  const foreignPost = await call(
    listPost,
    makeRequest("POST", "/api/encounters", { owner: OWNER_B, body: encounterBody({ updatedAt: 9_000 }) }),
    env
  );
  assert.equal(foreignPost.status, 404);

  const foreignDelete = await call(
    oneDelete,
    makeRequest("DELETE", `/api/encounters/${ID}`, { owner: OWNER_B }),
    env,
    { id: ID }
  );
  assert.equal(foreignDelete.status, 200);
  assert.equal(foreignDelete.body.deleted, false);

  const listed = await call(listGet, makeRequest("GET", "/api/encounters", { owner: OWNER_A }), env);
  assert.equal(listed.body.encounters.length, 1);
});

test("guards: owner header, origin, id, name, monsters, payload", async () => {
  const env = { DB: d1(makeDb()) };

  const noOwner = await call(
    listPost,
    makeRequest("POST", "/api/encounters", { body: encounterBody() }),
    env
  );
  assert.equal(noOwner.status, 401);

  const crossOrigin = await call(
    listPost,
    makeRequest("POST", "/api/encounters", {
      owner: OWNER_A,
      body: encounterBody(),
      origin: "https://evil.example",
    }),
    env
  );
  assert.equal(crossOrigin.status, 403);

  const badId = await call(
    listPost,
    makeRequest("POST", "/api/encounters", { owner: OWNER_A, body: encounterBody({ id: "nope" }) }),
    env
  );
  assert.equal(badId.status, 400);

  const longName = await call(
    listPost,
    makeRequest("POST", "/api/encounters", {
      owner: OWNER_A,
      body: encounterBody({ name: "x".repeat(81) }),
    }),
    env
  );
  assert.equal(longName.status, 400);

  const badRules = await call(
    listPost,
    makeRequest("POST", "/api/encounters", { owner: OWNER_A, body: encounterBody({ rules: "2015" }) }),
    env
  );
  assert.equal(badRules.status, 400);

  const duplicate = await call(
    listPost,
    makeRequest("POST", "/api/encounters", {
      owner: OWNER_A,
      body: encounterBody({
        monsters: [
          { key: "srd-2014_ghoul", qty: 1 },
          { key: "srd-2014_ghoul", qty: 2 },
        ],
      }),
    }),
    env
  );
  assert.equal(duplicate.status, 400);

  const huge = await call(
    listPost,
    makeRequest("POST", "/api/encounters", {
      owner: OWNER_A,
      body: encounterBody({
        monsters: Array.from({ length: 61 }, (_, index) => ({ key: `m${index}`, qty: 1 })),
      }),
    }),
    env
  );
  assert.equal(huge.status, 413);
});

test("per-owner cap returns 409 limit on the 201st encounter", async () => {
  const env = { DB: d1(makeDb()) };
  const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

  for (let index = 0; index < 200; index += 1) {
    const response = await call(
      listPost,
      makeRequest("POST", "/api/encounters", {
        owner: OWNER_A,
        body: encounterBody({ id: uuid(index), name: `Fight ${index}`, updatedAt: 1_000 + index }),
      }),
      env
    );
    assert.equal(response.status, 200);
  }

  const over = await call(
    listPost,
    makeRequest("POST", "/api/encounters", {
      owner: OWNER_A,
      body: encounterBody({ id: uuid(999), name: "One too many", updatedAt: 5_000 }),
    }),
    env
  );
  assert.equal(over.status, 409);
  assert.equal(over.body.code, "limit");
});

test("DELETE removes the row and is idempotent", async () => {
  const env = { DB: d1(makeDb()) };
  await call(
    listPost,
    makeRequest("POST", "/api/encounters", { owner: OWNER_A, body: encounterBody() }),
    env
  );

  const first = await call(
    oneDelete,
    makeRequest("DELETE", `/api/encounters/${ID}`, { owner: OWNER_A }),
    env,
    { id: ID }
  );
  assert.equal(first.status, 200);
  assert.equal(first.body.deleted, true);

  const second = await call(
    oneDelete,
    makeRequest("DELETE", `/api/encounters/${ID}`, { owner: OWNER_A }),
    env,
    { id: ID }
  );
  assert.equal(second.status, 200);
  assert.equal(second.body.deleted, false);

  const listed = await call(listGet, makeRequest("GET", "/api/encounters", { owner: OWNER_A }), env);
  assert.equal(listed.body.encounters.length, 0);
});

/* ------------------------------------------------------------------- client */

function browser(owner) {
  const store = new Map();
  globalThis.window = globalThis;
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  globalThis.SyncCode = owner
    ? { read: () => ({ id: owner, code: "AAAA-BBBB-CCCC-DDDD", salt: "x", at: 1 }) }
    : { read: () => null };
  return store;
}

async function loadClient(env, owner) {
  const store = browser(owner);
  globalThis.fetch = async (path, options = {}) => {
    const url = new URL(path, "http://localhost");
    const request = new Request(url, {
      method: options.method || "GET",
      headers: options.headers,
      body: options.body,
    });
    if (url.pathname === "/api/encounters") {
      return options.method === "POST"
        ? listPost({ request, env, params: {} })
        : listGet({ request, env, params: {} });
    }
    const id = decodeURIComponent(url.pathname.split("/").pop());
    return options.method === "DELETE"
      ? oneDelete({ request, env, params: { id } })
      : oneGet({ request, env, params: { id } });
  };

  const module = await import(`../site/saved-encounters.js?${Math.random()}`);
  return { client: globalThis.SavedEncounters, store, module };
}

test("client: save works offline and reports the sync state", async () => {
  const env = { DB: d1(makeDb()) };
  const { client } = await loadClient(env, null);

  const result = await client.save({
    name: "Six ghouls",
    rules: "2014",
    party: 4,
    level: 5,
    monsters: [{ key: "srd-2014_ghoul", qty: 6 }],
    loot: { seed: 9, mode: "hoard", gen: 125 },
  });

  assert.equal(result.sync, "local");
  assert.equal(client.all().length, 1);
  assert.equal(client.status().linked, false);
  assert.deepEqual(client.find(result.record.id).loot, {
    seed: 9,
    mode: "hoard",
    gen: 125,
    claimed: false,
  });

  const url = new URL(client.url(result.record), "http://localhost/");
  assert.equal(url.pathname, "/runner.html");
  assert.equal(url.searchParams.get("rules"), "2014");
  assert.equal(url.searchParams.get("party"), "4");
  assert.equal(url.searchParams.get("level"), "5");
  assert.equal(url.searchParams.get("m"), "srd-2014_ghoul~6");
  assert.equal(url.searchParams.get("lootSeed"), "9");
  assert.equal(url.searchParams.get("lootMode"), "hoard");
  assert.equal(url.searchParams.get("lootGen"), "125");
  assert.equal(url.searchParams.get("saved"), result.record.id);
});

test("client: runner URL drops generic CR slots but the builder keeps them", async () => {
  const env = { DB: d1(makeDb()) };
  const { client } = await loadClient(env, null);

  const result = await client.save({
    name: "Ghouls and a generic guard",
    rules: "2024",
    party: 4,
    level: 5,
    monsters: [
      { key: "cr:0.5", qty: 4 },
      { key: "srd-2024_ghoul", qty: 1 },
    ],
  });

  const run = new URL(client.url(result.record), "http://localhost/");
  assert.equal(run.pathname, "/runner.html");
  assert.equal(run.searchParams.get("m"), "srd-2024_ghoul~1");

  const load = new URL(client.url(result.record, "encounter.html"), "http://localhost/");
  assert.equal(load.pathname, "/encounter.html");
  assert.equal(load.searchParams.get("m"), "cr:0.5~4,srd-2024_ghoul~1");
});

test("client: sync pushes, pulls on a second device, and resolves conflicts", async () => {
  const env = { DB: d1(makeDb()) };
  const first = await loadClient(env, OWNER_A);

  const saved = await first.client.save({
    name: "Ghoul ambush",
    rules: "2014",
    party: 4,
    level: 5,
    monsters: [{ key: "srd-2014_ghoul", qty: 6 }],
  });
  assert.equal(saved.sync, "synced");
  assert.equal(first.client.status().synced, 1);

  /* A second device with the same code starts empty and pulls the row. */
  const second = await loadClient(env, OWNER_A);
  assert.equal(second.client.all().length, 0);
  const pulled = await second.client.sync();
  assert.equal(pulled.ok, true);
  assert.equal(second.client.all().length, 1);
  assert.equal(second.client.all()[0].name, "Ghoul ambush");

  /* The second device renames it and pushes. */
  await second.client.rename(second.client.all()[0].id, "Ghouls in the crypt");
  await second.client.sync();

  /* The first device still holds the older copy: after a sync it adopts the
     newer server record instead of clobbering it. */
  const stale = first.client.all()[0];
  first.store.set(
    "deathsaves.encounters.v1",
    JSON.stringify({
      version: 1,
      items: [{ ...stale, updatedAt: stale.updatedAt - 5_000, syncedAt: stale.updatedAt }],
    })
  );
  await first.client.sync();
  assert.equal(first.client.all()[0].name, "Ghouls in the crypt");

  /* Deleting on one device removes it everywhere. */
  await second.client.remove(second.client.all()[0].id);
  await second.client.sync();
  assert.equal(second.client.all().length, 0);

  await first.client.sync();
  assert.equal(first.client.all().length, 0);
});

test("client: tombstones survive a failed delete and retry on the next sync", async () => {
  const env = { DB: d1(makeDb()) };
  const { client, store } = await loadClient(env, OWNER_A);
  const saved = await client.save({
    name: "Doomed fight",
    rules: "2024",
    party: 4,
    level: 3,
    monsters: [{ key: "srd-2024_goblin", qty: 3 }],
  });

  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("offline");
  };
  const removed = await client.remove(saved.record.id);
  assert.equal(removed.sync, "error");
  assert.equal(client.all().length, 0, "hidden from the list immediately");
  const raw = JSON.parse(store.get("deathsaves.encounters.v1")).items[0];
  assert.ok(raw.deletedAt > 0, "tombstone kept for retry");

  globalThis.fetch = realFetch;
  const result = await client.sync();
  assert.equal(result.ok, true);
  assert.equal(result.removed, 1);
  const after = JSON.parse(store.get("deathsaves.encounters.v1")).items;
  assert.equal(after.length, 0, "tombstone cleared after the delete lands");
});

/* ---------------------------------------------------------------- homebrew */

function homebrewBody(over = {}) {
  return {
    kind: "homebrew",
    id: ID,
    name: "The Hollow Knight",
    rules: "2024",
    size: "Medium",
    creatureType: "Undead",
    cr: 5,
    ac: 16,
    hp: 68,
    speed: "30 ft.",
    abilities: {
      strength: 17,
      dexterity: 12,
      constitution: 16,
      intelligence: 10,
      wisdom: 13,
      charisma: 15,
    },
    traits: [{ name: "Unquiet", desc: "It does not stay down." }],
    actions: [{ name: "Longsword", desc: "Melee Attack Roll: +6, 1d8 + 3 Slashing." }],
    updatedAt: 1_000,
    ...over,
  };
}

test("homebrew: POST stores a monster and the list keeps kinds apart", async () => {
  const env = { DB: d1(makeDb()) };

  await call(
    listPost,
    makeRequest("POST", "/api/encounters", { owner: OWNER_A, body: encounterBody() }),
    env
  );
  const created = await call(
    listPost,
    makeRequest("POST", "/api/encounters", { owner: OWNER_A, body: homebrewBody({ id: OTHER_ID }) }),
    env
  );
  assert.equal(created.status, 200);

  const homebrew = await call(
    listGet,
    makeRequest("GET", "/api/encounters?kind=homebrew", { owner: OWNER_A }),
    env
  );
  assert.equal(homebrew.status, 200);
  assert.equal(homebrew.body.kind, "homebrew");
  assert.equal(homebrew.body.encounters.length, 1);
  assert.equal(homebrew.body.encounters[0].kind, "homebrew");
  assert.equal(homebrew.body.encounters[0].payload.creatureType, "Undead");
  assert.equal(homebrew.body.encounters[0].payload.abilities.strength, 17);

  /* The default list is still encounters only, so older clients are safe. */
  const encounters = await call(
    listGet,
    makeRequest("GET", "/api/encounters", { owner: OWNER_A }),
    env
  );
  assert.equal(encounters.body.encounters.length, 1);
  assert.equal(encounters.body.encounters[0].kind, "encounter");

  const one = await call(
    oneGet,
    makeRequest("GET", `/api/encounters/${OTHER_ID}`, { owner: OWNER_A }),
    env,
    { id: OTHER_ID }
  );
  assert.equal(one.body.encounter.kind, "homebrew");
});

test("homebrew: validation defaults scores and rejects bad fields", async () => {
  const env = { DB: d1(makeDb()) };
  const post = (body) =>
    call(listPost, makeRequest("POST", "/api/encounters", { owner: OWNER_A, body }), env);

  const defaults = await post(
    homebrewBody({ abilities: undefined, traits: undefined, actions: undefined })
  );
  assert.equal(defaults.status, 200);
  const listed = await call(
    listGet,
    makeRequest("GET", "/api/encounters?kind=homebrew", { owner: OWNER_A }),
    env
  );
  assert.deepEqual(listed.body.encounters[0].payload.abilities, {
    strength: 10,
    dexterity: 10,
    constitution: 10,
    intelligence: 10,
    wisdom: 10,
    charisma: 10,
  });
  assert.deepEqual(listed.body.encounters[0].payload.traits, []);

  const badKind = await post(homebrewBody({ kind: "spell" }));
  assert.equal(badKind.status, 400);

  const badSize = await post(homebrewBody({ size: "Colossal" }));
  assert.equal(badSize.status, 400);

  const badCr = await post(homebrewBody({ cr: 31 }));
  assert.equal(badCr.status, 400);

  const badHp = await post(homebrewBody({ hp: 0 }));
  assert.equal(badHp.status, 400);

  const badAbility = await post(
    homebrewBody({ abilities: { ...homebrewBody().abilities, strength: 99 } })
  );
  assert.equal(badAbility.status, 400);

  const missingName = await post(homebrewBody({ traits: [{ desc: "No name" }] }));
  assert.equal(missingName.status, 400);

  const tooMany = await post(
    homebrewBody({
      traits: Array.from({ length: 31 }, (_, index) => ({
        name: `Trait ${index}`,
        desc: "",
      })),
    })
  );
  assert.equal(tooMany.status, 413);

  /* An id already used by an encounter cannot be rewritten as homebrew. */
  await call(
    listPost,
    makeRequest("POST", "/api/encounters", { owner: OWNER_A, body: encounterBody({ id: OTHER_ID }) }),
    env
  );
  const clash = await call(
    listPost,
    makeRequest("POST", "/api/encounters", { owner: OWNER_A, body: homebrewBody({ id: OTHER_ID }) }),
    env
  );
  assert.equal(clash.status, 404);
});

test("homebrew: the per-owner cap counts each kind separately", async () => {
  const db = makeDb();
  const insert = db.prepare(
    `INSERT INTO saved_encounters (id, owner, kind, name, ruleset, payload, updated_at, created_at)
     VALUES (?, ?, 'encounter', 'Fight', '2024', '{}', ?, 1)`
  );
  for (let index = 0; index < 200; index += 1) {
    insert.run(`enc-${String(index).padStart(8, "0")}`, OWNER_A, 1_000 + index);
  }
  const env = { DB: d1(db) };

  const first = await call(
    listPost,
    makeRequest("POST", "/api/encounters", { owner: OWNER_A, body: homebrewBody() }),
    env
  );
  assert.equal(first.status, 200);
  const second = await call(
    listPost,
    makeRequest("POST", "/api/encounters", {
      owner: OWNER_A,
      body: homebrewBody({
        id: "99999999-2222-4333-8444-555555555555",
        name: "Second monster",
      }),
    }),
    env
  );
  assert.equal(second.status, 200, "the encounter cap does not block homebrew");
});

/* -------------------------------------------------------- homebrew client */

globalThis.dispatchEvent = () => true;
globalThis.addEventListener = () => {};

async function loadHomebrew(env, owner) {
  const store = browser(owner);
  globalThis.fetch = async (path, options = {}) => {
    const url = new URL(path, "http://localhost");
    const request = new Request(url, {
      method: options.method || "GET",
      headers: options.headers,
      body: options.body,
    });
    if (url.pathname === "/api/encounters") {
      return options.method === "POST"
        ? listPost({ request, env, params: {} })
        : listGet({ request, env, params: {} });
    }
    const id = decodeURIComponent(url.pathname.split("/").pop());
    return options.method === "DELETE"
      ? oneDelete({ request, env, params: { id } })
      : oneGet({ request, env, params: { id } });
  };

  await import(`../site/homebrew.js?${Math.random()}`);
  return { client: globalThis.Homebrew, store };
}

test("client: a saved homebrew monster becomes a creature and a search row", async () => {
  const env = { DB: d1(makeDb()) };
  const { client } = await loadHomebrew(env, null);

  const result = await client.save({
    ...homebrewBody(),
    kind: undefined,
    id: undefined,
    updatedAt: undefined,
  });
  assert.equal(result.sync, "local");
  assert.equal(client.all().length, 1);

  const [creature] = client.creatures();
  assert.equal(creature.key, `homebrew_${result.record.id}`);
  assert.equal(creature.doc, "homebrew");
  assert.equal(creature.name, "The Hollow Knight");
  assert.equal(creature.crText, "5");
  assert.equal(creature.xp, 1800);
  assert.equal(creature.mods.strength, 3);
  assert.equal(creature.mods.dexterity, 1);
  assert.equal(creature.passivePerception, 11);
  assert.equal(creature.actions[0].type, "ACTION");
  assert.equal(creature.homebrew, true);

  const [row] = client.searchRows();
  assert.equal(row.key, creature.key);
  assert.equal(row.type, "creature");
  assert.equal(row.doc, "homebrew");
  assert.ok(row.text.includes("undead"));
});

test("client: homebrew syncs to a second device and deletes everywhere", async () => {
  const env = { DB: d1(makeDb()) };
  const first = await loadHomebrew(env, OWNER_A);

  const saved = await first.client.save({
    ...homebrewBody(),
    kind: undefined,
    id: undefined,
    updatedAt: undefined,
  });
  assert.equal(saved.sync, "synced");
  assert.equal(first.client.status().synced, 1);

  const second = await loadHomebrew(env, OWNER_A);
  assert.equal(second.client.all().length, 0);
  const pulled = await second.client.sync();
  assert.equal(pulled.ok, true);
  assert.equal(second.client.all().length, 1);
  assert.equal(second.client.creatures()[0].name, "The Hollow Knight");

  /* An edit on the second device reaches the first. */
  await second.client.save({ ...second.client.all()[0], name: "The Quiet Knight" });
  await second.client.sync();
  await first.client.sync();
  assert.equal(first.client.all()[0].name, "The Quiet Knight");

  /* The record rides the homebrew endpoint, not the encounter list. */
  const listed = await call(
    listGet,
    makeRequest("GET", "/api/encounters", { owner: OWNER_A }),
    env
  );
  assert.equal(listed.body.encounters.length, 0);

  await second.client.remove(second.client.all()[0].id);
  await second.client.sync();
  assert.equal(second.client.all().length, 0);
  await first.client.sync();
  assert.equal(first.client.all().length, 0);
});
