/* Contract test for player-safe share links, offline against SQLite. */

import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  onRequestDelete,
  onRequestGet,
  onRequestPut,
} from "../functions/api/share/[id].js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ID = "a".repeat(64);
const OTHER_ID = "b".repeat(64);

function makeDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(ROOT, "migrations/0004-share-links.sql"), "utf8"));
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

function makeRequest(method, path, { body, origin } = {}) {
  const headers = {};
  if (origin) headers.origin = origin;
  if (body !== undefined) headers["content-type"] = "application/json";
  return new Request(new URL(path, "http://localhost"), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function payload(over = {}) {
  return {
    version: 1,
    kind: "campaign-player",
    title: "The Drowned Vault",
    exportedAt: "2026-12-11",
    party: [{ name: "Sera", level: 5, maxHp: 32 }],
    sessions: [{ title: "The Gate", scene: "Dungeon", recap: "We opened the door." }],
    entities: [{ type: "npc", name: "Sera", fields: { role: "Clerk" } }],
    loot: [],
    ...over,
  };
}

async function call(handler, request, env, params = {}) {
  const response = await handler({ request, env, params });
  return { status: response.status, body: await response.json() };
}

test("PUT stores a player-safe payload and GET returns it", async () => {
  const env = { DB: d1(makeDb()) };
  const created = await call(
    onRequestPut,
    makeRequest("PUT", `/api/share/${ID}`, {
      body: { payload: payload(), updatedAt: 1000 },
    }),
    env,
    { id: ID }
  );
  assert.equal(created.status, 200);
  assert.equal(created.body.ok, true);

  const read = await call(onRequestGet, makeRequest("GET", `/api/share/${ID}`), env, {
    id: ID,
  });
  assert.equal(read.status, 200);
  assert.equal(read.body.share.payload.title, "The Drowned Vault");
  assert.deepEqual(read.body.share.payload.entities[0], {
    type: "npc",
    name: "Sera",
    fields: { role: "Clerk" },
  });
});

test("DELETE revokes the link and GET then reads as missing", async () => {
  const env = { DB: d1(makeDb()) };
  await call(
    onRequestPut,
    makeRequest("PUT", `/api/share/${ID}`, {
      body: { payload: payload(), updatedAt: 1000 },
    }),
    env,
    { id: ID }
  );
  const deleted = await call(
    onRequestDelete,
    makeRequest("DELETE", `/api/share/${ID}`),
    env,
    { id: ID }
  );
  assert.equal(deleted.status, 200);
  const read = await call(onRequestGet, makeRequest("GET", `/api/share/${ID}`), env, {
    id: ID,
  });
  assert.equal(read.status, 404);
});

test("share ids and payload shapes are validated", async () => {
  const env = { DB: d1(makeDb()) };
  const badId = await call(
    onRequestPut,
    makeRequest("PUT", "/api/share/nope", {
      body: { payload: payload(), updatedAt: 1000 },
    }),
    env,
    { id: "nope" }
  );
  assert.equal(badId.status, 400);

  const badKind = await call(
    onRequestPut,
    makeRequest("PUT", `/api/share/${ID}`, {
      body: { payload: payload({ kind: "campaign" }), updatedAt: 1000 },
    }),
    env,
    { id: ID }
  );
  assert.equal(badKind.status, 400);

  const missing = await call(
    onRequestGet,
    makeRequest("GET", `/api/share/${OTHER_ID}`),
    env,
    { id: OTHER_ID }
  );
  assert.equal(missing.status, 404);
});

test("cross-origin writes and stale writes are refused", async () => {
  const env = { DB: d1(makeDb()) };
  const cross = await call(
    onRequestPut,
    makeRequest("PUT", `/api/share/${ID}`, {
      origin: "https://evil.example",
      body: { payload: payload(), updatedAt: 1000 },
    }),
    env,
    { id: ID }
  );
  assert.equal(cross.status, 403);

  await call(
    onRequestPut,
    makeRequest("PUT", `/api/share/${ID}`, {
      body: { payload: payload(), updatedAt: 2000 },
    }),
    env,
    { id: ID }
  );
  const stale = await call(
    onRequestPut,
    makeRequest("PUT", `/api/share/${ID}`, {
      body: { payload: payload({ title: "Older" }), updatedAt: 1000 },
    }),
    env,
    { id: ID }
  );
  assert.equal(stale.status, 409);
});
