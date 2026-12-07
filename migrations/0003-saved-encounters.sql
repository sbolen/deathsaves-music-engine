-- Saved encounters for the table runner.
--
-- A saved encounter is the roster the builder already puts in the URL, plus a
-- name. Rows are owned by SHA-256(sync code) — the same id the campaign sync
-- uses — so the code never reaches the server and there are no accounts.
--
-- Unlike sync_blobs the roster is stored as plain JSON. It is SRD-derived
-- data, and keeping it plain means the list endpoint needs no per-row decrypt.
--
-- Apply with:
--   npx wrangler d1 execute deathsaves --remote --file migrations/0003-saved-encounters.sql

CREATE TABLE IF NOT EXISTS saved_encounters (
  id TEXT PRIMARY KEY,                    -- client-generated UUID
  owner TEXT NOT NULL,                    -- SHA-256 of the compact sync code
  kind TEXT NOT NULL DEFAULT 'encounter', -- reserved for homebrew
  name TEXT NOT NULL,
  ruleset TEXT NOT NULL,                  -- '2014' | '2024'
  payload TEXT NOT NULL,                  -- JSON roster, <= 64 KB
  updated_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS saved_encounters_owner_idx
  ON saved_encounters(owner, updated_at DESC);
