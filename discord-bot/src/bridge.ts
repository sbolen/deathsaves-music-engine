import type { Guild, GuildMember, Message, VoiceBasedChannel } from 'discord.js';
import {
  hasBridgePermission,
  parseBridgeCommand,
  parseBridgeMessage,
  proofMatches,
  verifyAvraeSignature,
} from './avrae.js';
import {
  getScene,
  resolveScene,
  resolveStinger,
  sceneLabel,
  stingerLabel,
} from './catalog.js';
import { diffCombat, parseSyncPayload, type SyncState } from './combat-sync.js';
import { config } from './config.js';
import { log } from './logger.js';
import { inc } from './metrics.js';
import { allow } from './ratelimit.js';
import { createReplayGuard } from './replay.js';
import {
  destroySession,
  getSession,
  playScene,
  playStinger,
} from './session.js';
import { getAvraeSettings } from './state.js';

const replay = createReplayGuard();
const lastSync = new Map<string, SyncState>();

/**
 * Handle a signed bridge message from Avrae. Discord strips content from
 * bot-authored messages even when they mention this bot, so the client needs
 * the limited Message Content intent. The handler still ignores every author
 * except the allowlisted Avrae bot.
 */
export async function handleBridgeMessage(message: Message): Promise<void> {
  try {
    await handleBridgeMessageInner(message);
  } catch (error) {
    log('error', 'avrae bridge failed', {
      guildId: message.guildId,
      channelId: message.channelId,
      error: error instanceof Error ? (error.stack ?? error.message) : String(error),
    });
    reject(message, 'error');
  }
}

async function handleBridgeMessageInner(message: Message): Promise<void> {
  if (!message.inGuild()) return;
  if (!message.author.bot) return;
  if (!config.avraeBotIds.includes(message.author.id)) return;

  const botUser = message.client.user;
  if (!botUser) return;

  // The parser checks the mention ID. The debug line is intentionally
  // content-free; it distinguishes an empty payload (intent problem) from a
  // malformed alias (parser problem).
  const mentionsBot =
    message.mentions.has(botUser) ||
    message.content.includes(`<@${botUser.id}>`) ||
    message.content.includes(`<@!${botUser.id}>`);
  if (!mentionsBot) return;

  const parsed = parseBridgeMessage(message.content, botUser.id);
  if (!parsed) {
    log('debug', 'avrae bridge candidate unparsed', {
      contentLength: message.content.length,
    });
    return;
  }

  const settings = getAvraeSettings(message.guildId);
  if (!settings.enabled) {
    reject(message, 'bridge-disabled');
    return;
  }
  if (settings.bridgeChannelId && settings.bridgeChannelId !== message.channelId) {
    // The alias may be used in other channels; stay quiet there.
    return;
  }

  const proof = await verifyAvraeSignature(parsed.signature);
  if (!proof) {
    reject(message, 'signature-verify-failed');
    return;
  }
  if (
    !proofMatches(proof, {
      guildId: message.guildId,
      channelId: message.channelId,
    })
  ) {
    reject(message, 'signature-context-mismatch');
    return;
  }

  if (!replay.remember(proof.messageId)) {
    reject(message, 'replayed-invocation');
    return;
  }

  const command = parseBridgeCommand(parsed.commandText);
  if (!command) {
    reject(message, 'bad-command');
    return;
  }

  const member = await resolveMember(message.guild, proof.authorId);
  if (!member || !hasBridgePermission(member)) {
    reject(message, 'forbidden');
    return;
  }

  const voice = voiceChannelFor(message.guild, member);

  if (command.kind === 'scene') {
    const scene = resolveScene(command.name);
    if (!scene) {
      reject(message, 'unknown-scene');
      return;
    }
    if (!voice) {
      reject(message, 'no-voice');
      return;
    }
    if (!allow(`scene:g:${message.guildId}`, config.sceneRateMs)) {
      inc('rateLimited');
      reject(message, 'rate-limited');
      return;
    }

    await playScene(message.guild, voice, scene);
    success(message, 'scene', scene.name);
    return;
  }

  if (command.kind === 'stinger') {
    const stinger = resolveStinger(command.name);
    if (!stinger) {
      reject(message, 'unknown-stinger');
      return;
    }
    if (!voice) {
      reject(message, 'no-voice');
      return;
    }
    if (
      !allow(`stinger:g:${message.guildId}`, config.stingerRateMs) ||
      !allow(`stinger:u:${message.guildId}:${proof.authorId}`, config.stingerRateMs)
    ) {
      inc('rateLimited');
      reject(message, 'rate-limited');
      return;
    }

    const { duration } = await playStinger(message.guild, voice, stinger);
    success(message, 'stinger', `${stingerLabel(stinger)} (${duration.toFixed(1)}s)`);
    return;
  }

  if (command.kind === 'sync') {
    const state = parseSyncPayload(command.payload);
    if (!state) {
      reject(message, 'bad-sync-payload');
      return;
    }
    if (!voice) {
      reject(message, 'no-voice');
      return;
    }

    const cues = diffCombat(lastSync.get(message.guildId) ?? null, state);
    lastSync.set(message.guildId, state);

    // Move the bed first, then fire the one-shot over the new scene.
    for (const cue of cues.filter((entry) => entry.kind === 'scene')) {
      const scene = resolveScene(cue.name);
      if (!scene) continue;
      if (!allow(`scene:g:${message.guildId}`, config.sceneRateMs)) {
        inc('rateLimited');
        continue;
      }
      await playScene(message.guild, voice, scene);
    }

    for (const cue of cues.filter((entry) => entry.kind === 'stinger')) {
      const stinger = resolveStinger(cue.name);
      if (!stinger) continue;
      if (
        !allow(`stinger:g:${message.guildId}`, config.stingerRateMs) ||
        !allow(`stinger:u:${message.guildId}:${proof.authorId}`, config.stingerRateMs)
      ) {
        inc('rateLimited');
        continue;
      }
      await playStinger(message.guild, voice, stinger);
    }

    success(
      message,
      'sync',
      cues.map((cue) => `${cue.kind}:${cue.name}`).join(',') || 'no-change',
    );
    return;
  }

  if (command.kind === 'stop') {
    destroySession(message.guildId);
    success(message, 'stop');
    return;
  }

  if (command.kind === 'now') {
    await sendNow(message, message.guildId);
    success(message, 'now');
    return;
  }

  success(message, 'ping');
}

async function resolveMember(
  guild: Guild,
  userId: string,
): Promise<GuildMember | null> {
  const cached = guild.members.cache.get(userId);
  if (cached) return cached;

  // Voice state updates often carry the member even when the full member
  // cache is cold. This avoids needing the privileged GuildMembers intent.
  const voiceState = guild.voiceStates.cache.get(userId);
  if (voiceState?.member) return voiceState.member;

  try {
    return await guild.members.fetch(userId);
  } catch {
    return null;
  }
}

function voiceChannelFor(
  guild: Guild,
  member: GuildMember,
): VoiceBasedChannel | null {
  return member.voice.channel ?? guild.voiceStates.cache.get(member.id)?.channel ?? null;
}

async function sendNow(message: Message, guildId: string): Promise<void> {
  const session = getSession(guildId);
  const scene = session?.scene ? getScene(session.scene) : null;
  const content = scene
    ? `**${sceneLabel(scene)}** in <#${session?.channelId}>.`
    : 'Nothing is playing.';

  try {
    const reply = await message.reply({
      content,
      allowedMentions: { repliedUser: false },
    });
    setTimeout(() => {
      void reply.delete().catch(() => {});
    }, 8_000).unref();
  } catch {
    /* The reaction still confirms the command. */
  }
}

function success(message: Message, command: string, detail?: string): void {
  inc('avraeBridge');
  log('info', 'avrae bridge command', {
    guildId: message.guildId,
    channelId: message.channelId,
    command,
    detail,
  });
  void message.react('🎵').catch(() => {});
}

function reject(message: Message, reason: string): void {
  inc('avraeRejected');
  log('warn', 'avrae bridge rejected', {
    guildId: message.guildId,
    channelId: message.channelId,
    reason,
  });
  void message.react('❌').catch(() => {});
}
