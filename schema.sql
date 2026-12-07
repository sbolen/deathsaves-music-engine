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
