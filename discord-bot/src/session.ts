import {
  AudioPlayerStatus,
  StreamType,
  VoiceConnectionStatus,
  createAudioPlayer,
  createAudioResource,
  entersState,
  joinVoiceChannel,
  type AudioPlayer,
  type VoiceConnection,
} from '@discordjs/voice';
import type { Guild, VoiceBasedChannel } from 'discord.js';
import { getScenePcm, getStingerPcm } from './audio.js';
import { getScene, type Scene, type Stinger } from './catalog.js';
import { config } from './config.js';
import { log } from './logger.js';
import { GuildMixer } from './mixer.js';
import { clearSession, getGuildVolume, saveSession } from './state.js';
import { transitionPolicy } from './transition.js';

export type Session = {
  guildId: string;
  channelId: string;
  scene: string | null;
  connection: VoiceConnection;
  player: AudioPlayer;
  mixer: GuildMixer;
  playing: boolean;
  stopping: boolean;
  startedAt: number;
  idleTimer: NodeJS.Timeout | null;
};

const sessions = new Map<string, Session>();

export function getSession(guildId: string): Session | undefined {
  return sessions.get(guildId);
}

export function sessionCount(): number {
  return sessions.size;
}

async function createSession(guild: Guild, channel: VoiceBasedChannel): Promise<Session> {
  const mixer = new GuildMixer();
  mixer.setVolume(getGuildVolume(guild.id));
  const player = createAudioPlayer();

  player.on('error', (error) => {
    log('error', 'player error', { guildId: guild.id, error: String(error) });
  });

  const connection = joinVoiceChannel({
    channelId: channel.id,
    guildId: guild.id,
    adapterCreator: guild.voiceAdapterCreator,
    selfDeaf: true,
    selfMute: false,
  });

  connection.on('stateChange', (oldState, newState) => {
    if (oldState.status !== newState.status) {
      log('info', 'voice state', { guildId: guild.id, state: newState.status });
    }
  });
  connection.on(VoiceConnectionStatus.Disconnected, () => {
    log('warn', 'voice disconnected', { guildId: guild.id });
  });
  connection.subscribe(player);

  const session: Session = {
    guildId: guild.id,
    channelId: channel.id,
    scene: null,
    connection,
    player,
    mixer,
    playing: false,
    stopping: false,
    startedAt: Date.now(),
    idleTimer: null,
  };
  sessions.set(guild.id, session);

  player.on('stateChange', (_oldState, newState) => {
    if (newState.status === AudioPlayerStatus.Idle && !session.stopping) {
      log('warn', 'player idle', { guildId: guild.id });
    }
  });

  try {
    await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
  } catch (error) {
    destroySession(guild.id, false);
    throw error;
  }

  return session;
}

function ensurePlaying(session: Session): void {
  if (session.playing) return;
  const resource = createAudioResource(session.mixer.stream, {
    inputType: StreamType.Raw,
  });
  session.player.play(resource);
  session.playing = true;
}

export async function playScene(
  guild: Guild,
  channel: VoiceBasedChannel,
  scene: Scene,
): Promise<Session> {
  // Decode first: the current deck keeps playing while the next scene decodes.
  const pcm = await getScenePcm(scene);

  let session = sessions.get(guild.id);
  if (session && session.channelId !== channel.id) {
    destroySession(guild.id, false);
    session = undefined;
  }
  if (!session) session = await createSession(guild, channel);

  const fromScene = session.scene ? (getScene(session.scene) ?? null) : null;
  const policy = transitionPolicy(fromScene, scene);
  const requestedFade = session.scene ? policy.fade : 0;
  const fade = session.mixer.startScene(pcm, scene, requestedFade);

  ensurePlaying(session);

  if (session.idleTimer) {
    clearTimeout(session.idleTimer);
    session.idleTimer = null;
  }

  session.scene = scene.name;
  session.startedAt = Date.now();
  saveSession(guild.id, channel.id, scene.name, session.mixer.getVolume());

  log('info', 'scene playing', {
    guildId: guild.id,
    channelId: channel.id,
    scene: scene.name,
    from: fromScene?.name ?? null,
    fadeSeconds: fade,
    filterHint: policy.filter,
  });
  return session;
}

export async function playStinger(
  guild: Guild,
  channel: VoiceBasedChannel,
  stinger: Stinger,
): Promise<{ duration: number }> {
  // Decode before joining so a stinger never arrives before its audio is ready.
  const pcm = await getStingerPcm(stinger);

  let session = sessions.get(guild.id);
  if (session && session.channelId !== channel.id) {
    destroySession(guild.id, false);
    session = undefined;
  }
  if (!session) session = await createSession(guild, channel);

  const duration = session.mixer.playStinger(pcm);
  ensurePlaying(session);

  if (session.idleTimer) {
    clearTimeout(session.idleTimer);
    session.idleTimer = null;
  }

  log('info', 'stinger fired', {
    guildId: guild.id,
    channelId: channel.id,
    stinger: stinger.name,
    duration: Number(duration.toFixed(2)),
  });
  return { duration };
}

export function setSessionVolume(guildId: string, volume: number): void {
  sessions.get(guildId)?.mixer.setVolume(volume);
}

export function destroySession(guildId: string, removeState = true): void {
  const session = sessions.get(guildId);
  if (!session) {
    if (removeState) clearSession(guildId);
    return;
  }

  if (session.idleTimer) clearTimeout(session.idleTimer);
  session.stopping = true;
  session.mixer.stop();
  try {
    session.player.stop(true);
  } catch {
    /* already stopped */
  }
  try {
    session.connection.destroy();
  } catch {
    /* already destroyed */
  }

  sessions.delete(guildId);
  if (removeState) clearSession(guildId);
  log('info', 'session ended', { guildId });
}

export function sessionIds(): string[] {
  return [...sessions.keys()];
}

export function idleTimeoutMs(): number {
  return config.idleLeaveMs;
}
