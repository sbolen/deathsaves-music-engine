#!/usr/bin/env node
/**
 * Consistent SQLite snapshot without stopping the bot. `VACUUM INTO` writes a
 * point-in-time copy even while the bot is writing.
 *
 *   node scripts/backup.mjs [output-directory]
 */
import { mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dataDir = process.env.DATA_DIR ?? '/app/data';
const databasePath = process.env.DB_PATH ?? path.join(dataDir, 'bot.sqlite');
const outputDir = process.argv[2] ?? path.join(dataDir, 'backups');
const keepDays = Number(process.env.BACKUP_KEEP_DAYS ?? 14);

mkdirSync(outputDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const target = path.join(outputDir, `bot-${stamp}.sqlite`);

const database = new DatabaseSync(databasePath);
database.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
database.close();

if (Number.isFinite(keepDays) && keepDays > 0) {
  const cutoff = Date.now() - keepDays * 86_400_000;
  for (const name of readdirSync(outputDir)) {
    if (!name.startsWith('bot-') || !name.endsWith('.sqlite')) continue;
    const file = path.join(outputDir, name);
    if (statSync(file).mtimeMs < cutoff) unlinkSync(file);
  }
}

console.log(target);
