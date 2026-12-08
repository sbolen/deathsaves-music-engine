import { createHash } from 'node:crypto';
import { config } from './config.js';

type Level = 'debug' | 'info' | 'warn' | 'error';

const levels: Record<Level, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const threshold = levels[(config.logLevel as Level) in levels ? (config.logLevel as Level) : 'info'];

function tag(id: unknown): string {
  return createHash('sha256').update(String(id)).digest('hex').slice(0, 10);
}

/**
 * Discord IDs are stable and easy to correlate with a server. Hash them by
 * default so a copied log does not expose which server a DM runs; the raw IDs
 * are a `LOG_HASH_IDS=false` opt-out for private debugging.
 */
function redact(meta: Record<string, unknown>): Record<string, unknown> {
  if (!config.logHashIds) return meta;

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (key === 'guildId' && value != null) out.guild = tag(value);
    else if (key === 'channelId' && value != null) out.channel = tag(value);
    else out[key] = value;
  }
  return out;
}

export function log(level: Level, msg: string, meta: Record<string, unknown> = {}): void {
  if (levels[level] < threshold) return;
  console.log(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...redact(meta) }));
}
