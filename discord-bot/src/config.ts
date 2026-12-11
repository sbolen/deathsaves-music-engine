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

function nonNegative(name: string, fallback: number): number {
  const value = Number(process.env[name] ?? fallback);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function csv(name: string, fallback: string[] = []): string[] {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  return [...new Set(raw.split(',').map((value) => value.trim()).filter(Boolean))];
}

export function resolveGuildIds(
  guildIds: string | undefined,
  guildId: string | undefined,
): string[] {
  // `||`, not `??`: an empty GUILD_IDS= in .env must not mask GUILD_ID.
  return [...new Set(
    (guildIds || guildId || '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean),
  )];
}

const guildIds = resolveGuildIds(process.env.GUILD_IDS, process.env.GUILD_ID);

// Avrae's public application ID. A server can override this if the bridge
// target ever changes, but the default works with the public Avrae bot.
const AVRAE_BOT_ID = '261302296103747584';

export const config = {
  token: required('DISCORD_TOKEN'),
  appId: required('DISCORD_APP_ID'),
  guildId: guildIds[0],
  guildIds,
  globalCommands: process.env.GLOBAL_COMMANDS === 'true',
  audioBaseUrl:
    (process.env.AUDIO_BASE_URL?.trim() || 'https://deathsaves.rip/audio/').replace(/\/+$/, '') + '/',
  shareBaseUrl: (process.env.SHARE_BASE_URL?.trim() || 'https://deathsaves.rip').replace(/\/+$/, ''),
  port: port(),
  healthHost: process.env.HEALTH_HOST?.trim() || '0.0.0.0',
  dataDir: process.env.DATA_DIR?.trim() || path.join(process.cwd(), 'data'),
  logLevel: process.env.LOG_LEVEL?.trim() || 'info',
  // Public logs hash guild and channel IDs by default. Set LOG_HASH_IDS=false
  // when debugging on a private host.
  logHashIds: process.env.LOG_HASH_IDS !== 'false',
  ffmpegPath: process.env.FFMPEG_PATH?.trim() || 'ffmpeg',
  preflightScene: process.env.PREFLIGHT_SCENE?.trim() || undefined,
  idleLeaveMs: nonNegative('IDLE_LEAVE_MS', 5 * 60 * 1000),
  sceneRateMs: nonNegative('SCENE_RATE_MS', 3_000),
  stingerRateMs: nonNegative('STINGER_RATE_MS', 1_000),
  avraeBotIds: csv('AVRAE_BOT_IDS', [AVRAE_BOT_ID]),
  avraeVerifyUrl:
    process.env.AVRAE_VERIFY_URL?.trim() || 'https://api.avrae.io/bot/signature/verify',
  avraeSignatureMaxAgeMs: nonNegative('AVRAE_SIGNATURE_MAX_AGE_MS', 60_000),
  avraeDjRoles: csv('AVRAE_DJ_ROLES', ['DJ', 'Deathsaves DJ']),
  avraeBridgeChannelId: process.env.AVRAE_BRIDGE_CHANNEL_ID?.trim() || undefined,
};
