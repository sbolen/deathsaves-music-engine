-- D1 schema for encrypted campaign sync.
-- Apply with:
--   npx wrangler d1 execute deathsaves --remote --file schema.sql

CREATE TABLE IF NOT EXISTS sync_blobs (
  id TEXT PRIMARY KEY,          -- SHA-256 of the sync code (never the code)
  salt TEXT NOT NULL,           -- PBKDF2 salt, base64url
  iv TEXT NOT NULL,             -- AES-GCM iv, base64url
  ciphertext TEXT NOT NULL,     -- base64url campaign JSON
  updated_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sync_blobs_updated_idx ON sync_blobs(updated_at DESC);

-- Saved encounters and homebrew monsters. Same owner id as sync_blobs (the
-- SHA-256 of the sync code), plaintext payload JSON. `kind` separates a named
-- roster (`encounter`) from one custom statblock (`homebrew`).
-- See migrations/0003-saved-encounters.sql.
CREATE TABLE IF NOT EXISTS saved_encounters (
  id TEXT PRIMARY KEY,                    -- client-generated UUID
  owner TEXT NOT NULL,                    -- SHA-256 of the compact sync code
  kind TEXT NOT NULL DEFAULT 'encounter', -- 'encounter' | 'homebrew'
  name TEXT NOT NULL,
  ruleset TEXT NOT NULL,                  -- '2014' | '2024'
  payload TEXT NOT NULL,                  -- JSON roster, <= 64 KB
  updated_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS saved_encounters_owner_idx
  ON saved_encounters(owner, updated_at DESC);

-- Player-safe recap share links. See migrations/0004-share-links.sql.
CREATE TABLE IF NOT EXISTS share_links (
  id TEXT PRIMARY KEY,          -- SHA-256 of the share token
  payload TEXT NOT NULL,        -- player-safe JSON
  updated_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS share_links_updated_idx ON share_links(updated_at DESC);
