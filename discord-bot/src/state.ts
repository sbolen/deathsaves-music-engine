import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

export type PersistedSession = {
  guildId: string;
  channelId: string;
  scene: string;
  volume: number;
  updatedAt: number;
};

mkdirSync(config.dataDir, { recursive: true });
const db = new DatabaseSync(path.join(config.dataDir, 'bot.sqlite'));
db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    guild_id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL,
    scene TEXT NOT NULL,
    volume REAL NOT NULL DEFAULT 1.0,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS guild_settings (
    guild_id TEXT PRIMARY KEY,
    volume REAL NOT NULL DEFAULT 0.9
  );
  CREATE TABLE IF NOT EXISTS avrae_settings (
    guild_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    bridge_channel_id TEXT,
    updated_at INTEGER NOT NULL
  );
`);

const upsertStmt = db.prepare(`
  INSERT INTO sessions (guild_id, channel_id, scene, volume, updated_at)
  VALUES (?, ?, ?, ?, ?)
  ON CONFLICT(guild_id) DO UPDATE SET
    channel_id = excluded.channel_id,
    scene = excluded.scene,
    volume = excluded.volume,
    updated_at = excluded.updated_at
`);
const deleteStmt = db.prepare('DELETE FROM sessions WHERE guild_id = ?');
const allStmt = db.prepare(
  'SELECT guild_id, channel_id, scene, volume, updated_at FROM sessions ORDER BY updated_at ASC',
);
const getVolumeStmt = db.prepare('SELECT volume FROM guild_settings WHERE guild_id = ?');
const upsertVolumeStmt = db.prepare(`
  INSERT INTO guild_settings (guild_id, volume)
  VALUES (?, ?)
  ON CONFLICT(guild_id) DO UPDATE SET volume = excluded.volume
`);
const getAvraeStmt = db.prepare(
  'SELECT enabled, bridge_channel_id FROM avrae_settings WHERE guild_id = ?',
);
const ensureAvraeStmt = db.prepare(`
  INSERT INTO avrae_settings (guild_id, enabled, bridge_channel_id, updated_at)
  VALUES (?, 1, NULL, ?)
  ON CONFLICT(guild_id) DO NOTHING
`);
const setAvraeEnabledStmt = db.prepare(
  'UPDATE avrae_settings SET enabled = ?, updated_at = ? WHERE guild_id = ?',
);
const setAvraeChannelStmt = db.prepare(
  'UPDATE avrae_settings SET bridge_channel_id = ?, updated_at = ? WHERE guild_id = ?',
);

type Row = {
  guild_id: string;
  channel_id: string;
  scene: string;
  volume: number;
  updated_at: number;
};

export function saveSession(
  guildId: string,
  channelId: string,
  scene: string,
  volume: number,
): void {
  upsertStmt.run(guildId, channelId, scene, volume, Date.now());
}

export function clearSession(guildId: string): void {
  deleteStmt.run(guildId);
}

export function allSessions(): PersistedSession[] {
  const rows = allStmt.all() as Row[];
  return rows.map((row) => ({
    guildId: row.guild_id,
    channelId: row.channel_id,
    scene: row.scene,
    volume: row.volume,
    updatedAt: row.updated_at,
  }));
}

export function getGuildVolume(guildId: string): number {
  const row = getVolumeStmt.get(guildId) as { volume: number } | undefined;
  return row?.volume ?? 0.9;
}

export function setGuildVolume(guildId: string, volume: number): void {
  upsertVolumeStmt.run(guildId, Math.max(0, Math.min(1, volume)));
}

export type AvraeSettings = {
  enabled: boolean;
  bridgeChannelId: string | null;
};

/**
 * The bridge starts enabled for a guild. A row only exists after the first
 * /avrae command; until then the environment default is the fallback.
 */
export function getAvraeSettings(guildId: string): AvraeSettings {
  const row = getAvraeStmt.get(guildId) as
    | { enabled: number; bridge_channel_id: string | null }
    | undefined;
  if (!row) {
    return {
      enabled: true,
      bridgeChannelId: config.avraeBridgeChannelId ?? null,
    };
  }
  return {
    enabled: row.enabled !== 0,
    bridgeChannelId: row.bridge_channel_id ?? null,
  };
}

export function setAvraeEnabled(guildId: string, enabled: boolean): void {
  ensureAvraeStmt.run(guildId, Date.now());
  setAvraeEnabledStmt.run(enabled ? 1 : 0, Date.now(), guildId);
}

export function setAvraeBridgeChannel(guildId: string, channelId: string | null): void {
  ensureAvraeStmt.run(guildId, Date.now());
  setAvraeChannelStmt.run(channelId, Date.now(), guildId);
}

export function closeState(): void {
  db.close();
}
