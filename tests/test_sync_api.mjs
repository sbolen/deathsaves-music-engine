/* Contract test for deleting a sync code: the encrypted blob and the saved
 * encounters/homebrew owned by that code go together. Runs offline against
 * in-memory SQLite, like the other API tests.
 *
 *   node --test tests/test_sync_api.mjs
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { onRequestDelete } from "../functions/api/sync/[id].js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OWNER_A = "a".repeat(64);
const OWNER_B = "b".repeat(64);
const SHARE = "c".repeat(64);

function makeDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(ROOT, "migrations/0002-sync-codes.sql"), "utf8"));
  db.exec(readFileSync(join(ROOT, "migrations/0003-saved-encounters.sql"), "utf8"));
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
    async batch(statements) {
      db.exec("BEGIN");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        db.exec("COMMIT");
        return results;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

function makeRequest(method, path, { origin } = {}) {
  const headers = {};
  if (origin) headers.origin = origin;
  return new Request(new URL(path, "http://localhost"), { method, headers });
}

function seed(db) {
  const blob = db.prepare(
    "INSERT INTO sync_blobs (id, salt, iv, ciphertext, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  );
  blob.run(OWNER_A, "salt", "iv", "cipher", 1000, 1000);
  blob.run(OWNER_B, "salt", "iv", "cipher", 1000, 1000);

  const encounter = db.prepare(
    `INSERT INTO saved_encounters
       (id, owner, kind, name, ruleset, payload, updated_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  encounter.run("11111111-2222-4333-8444-555555555555", OWNER_A, "encounter", "A fight", "2024", "{}", 1000, 1000);
  encounter.run("22222222-2222-4333-8444-555555555555", OWNER_A, "homebrew", "A monster", "2024", "{}", 1000, 1000);
  encounter.run("33333333-2222-4333-8444-555555555555", OWNER_B, "encounter", "B fight", "2024", "{}", 1000, 1000);

  db.prepare(
    "INSERT INTO share_links (id, payload, updated_at, created_at) VALUES (?, ?, ?, ?)"
  ).run(SHARE, '{"kind":"campaign-player"}', 1000, 1000);
}

function count(db, sql, ...params) {
  return Number(db.prepare(sql).get(...params).total);
}

test("deleting a sync code also deletes its saved encounters and homebrew", async () => {
  const db = makeDb();
  seed(db);
  const env = { DB: d1(db) };

  const response = await onRequestDelete({
    request: makeRequest("DELETE", `/api/sync/${OWNER_A}`, {
      origin: "http://localhost",
    }),
    env,
    params: { id: OWNER_A },
  });
  assert.equal(response.status, 200);

  assert.equal(count(db, "SELECT COUNT(*) AS total FROM sync_blobs WHERE id = ?", OWNER_A), 0);
  assert.equal(
    count(db, "SELECT COUNT(*) AS total FROM saved_encounters WHERE owner = ?", OWNER_A),
    0
  );
  assert.equal(count(db, "SELECT COUNT(*) AS total FROM sync_blobs WHERE id = ?", OWNER_B), 1);
  assert.equal(
    count(db, "SELECT COUNT(*) AS total FROM saved_encounters WHERE owner = ?", OWNER_B),
    1
  );
  assert.equal(count(db, "SELECT COUNT(*) AS total FROM share_links WHERE id = ?", SHARE), 1);
});

test("a cross-origin delete is refused before anything is removed", async () => {
  const db = makeDb();
  seed(db);
  const env = { DB: d1(db) };

  const response = await onRequestDelete({
    request: makeRequest("DELETE", `/api/sync/${OWNER_A}`, {
      origin: "https://elsewhere.example",
    }),
    env,
    params: { id: OWNER_A },
  });
  assert.equal(response.status, 403);
  assert.equal(count(db, "SELECT COUNT(*) AS total FROM sync_blobs WHERE id = ?", OWNER_A), 1);
  assert.equal(
    count(db, "SELECT COUNT(*) AS total FROM saved_encounters WHERE owner = ?", OWNER_A),
    2
  );
});
