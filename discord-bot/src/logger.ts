import { config } from './config.js';

type Level = 'debug' | 'info' | 'warn' | 'error';

const levels: Record<Level, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const threshold = levels[(config.logLevel as Level) in levels ? (config.logLevel as Level) : 'info'];

export function log(level: Level, msg: string, meta: Record<string, unknown> = {}): void {
  if (levels[level] < threshold) return;
  console.log(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...meta }));
}
