import path from 'node:path';

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function port(): number {
  const value = Number(process.env.PORT ?? 8080);
  return Number.isFinite(value) && value > 0 ? value : 8080;
}

const guildIds = [...new Set(
  (process.env.GUILD_IDS ?? process.env.GUILD_ID ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean),
)];

export const config = {
  token: required('DISCORD_TOKEN'),
  appId: required('DISCORD_APP_ID'),
  guildId: guildIds[0],
  guildIds,
  globalCommands: process.env.GLOBAL_COMMANDS === 'true',
  audioBaseUrl:
    (process.env.AUDIO_BASE_URL?.trim() || 'https://deathsaves.rip/audio/').replace(/\/+$/, '') + '/',
  port: port(),
  dataDir: process.env.DATA_DIR?.trim() || path.join(process.cwd(), 'data'),
  logLevel: process.env.LOG_LEVEL?.trim() || 'info',
  ffmpegPath: process.env.FFMPEG_PATH?.trim() || 'ffmpeg',
  idleLeaveMs: Number(process.env.IDLE_LEAVE_MS ?? 5 * 60 * 1000),
};
