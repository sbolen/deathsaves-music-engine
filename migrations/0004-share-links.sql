-- Player-safe recap share links.
--
-- The client generates a random token, hashes it in the browser, and writes a
-- player-safe payload under that hash. The raw token stays in the link
-- fragment and never reaches the server. Anyone with the token can read or
-- revoke the link, so the token is the capability.
--
-- Apply with:
--   npx wrangler d1 execute deathsaves --remote --file migrations/0004-share-links.sql

CREATE TABLE IF NOT EXISTS share_links (
  id TEXT PRIMARY KEY,          -- SHA-256 of the share token
  payload TEXT NOT NULL,        -- player-safe JSON
  updated_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS share_links_updated_idx ON share_links(updated_at DESC);
