import {
  ChannelType,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  MessageFlags,
  REST,
  Routes,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type Guild,
  type GuildMember,
} from 'discord.js';
import { sceneCacheSize, stingerCacheSize } from './audio.js';
import { hasBridgePermission } from './avrae.js';
import { handleBridgeMessage } from './bridge.js';
import {
  allScenes,
  allStingers,
  autocompleteScenes,
  autocompleteStingers,
  SCENE_CATEGORIES,
  STINGER_CATEGORIES,
  getScene,
  loadCatalog,
  resolveScene,
  resolveStinger,
  sceneCategoryLabel,
  sceneLabel,
  stingerCategoryLabel,
  stingerLabel,
} from './catalog.js';
import { config } from './config.js';
import { startHealthServer, type HealthSnapshot } from './health.js';
import { log } from './logger.js';
import { inc } from './metrics.js';
import { runPreflight, type PreflightResult } from './preflight.js';
import { allow } from './ratelimit.js';
import {
  DEFAULT_SHARE_HOSTS,
  ShareError,
  extractShareToken,
  fetchSharePayload,
  lootText,
  partyText,
  recapText,
} from './share.js';
import { choiceLabel } from './text.js';
import {
  destroySession,
  getSession,
  idleTimeoutMs,
  playScene,
  playStinger,
  sessionCount,
  sessionIds,
  setSessionVolume,
} from './session.js';
import {
  allSessions,
  clearSession,
  closeState,
  getAvraeSettings,
  getGuildVolume,
  setAvraeBridgeChannel,
  setAvraeEnabled,
  setGuildVolume,
} from './state.js';

const commands = [
  new SlashCommandBuilder()
    .setName('scene')
    .setDescription('Play a DeathSaves ambience scene')
    .addStringOption((option) =>
      option
        .setName('category')
        .setDescription('Choose a category')
        .setRequired(true)
        .addChoices(
          ...SCENE_CATEGORIES.map((category) => ({
            name: category.label,
            value: category.key,
          })),
        ),
    )
    .addStringOption((option) =>
      option
        .setName('name')
        .setDescription('Start typing to search all scenes (25 shown at a time)')
        .setRequired(true)
        .setAutocomplete(true),
    ),
  new SlashCommandBuilder()
    .setName('scenes')
    .setDescription('List every scene, grouped by category')
    .addStringOption((option) =>
      option
        .setName('category')
        .setDescription('Filter by category')
        .setAutocomplete(true),
    ),
  new SlashCommandBuilder()
    .setName('stop')
    .setDescription('Stop the scene and leave the voice channel'),
  new SlashCommandBuilder()
    .setName('stinger')
    .setDescription('Fire a one-shot stinger over the current scene')
    .addStringOption((option) =>
      option
        .setName('category')
        .setDescription('Choose a category')
        .setRequired(true)
        .addChoices(
          ...STINGER_CATEGORIES.map((category) => ({
            name: category.label,
            value: category.key,
          })),
        ),
    )
    .addStringOption((option) =>
      option
        .setName('name')
        .setDescription('Start typing to search all stingers (25 shown at a time)')
        .setRequired(true)
        .setAutocomplete(true),
    ),
  new SlashCommandBuilder()
    .setName('stingers')
    .setDescription('List every stinger, grouped by category')
    .addStringOption((option) =>
      option
        .setName('category')
        .setDescription('Filter by category')
        .setAutocomplete(true),
    ),
  new SlashCommandBuilder()
    .setName('volume')
    .setDescription('Set the ambience volume for this server')
    .addIntegerOption((option) =>
      option
        .setName('value')
        .setDescription('Volume from 0 to 100')
        .setRequired(true)
        .setMinValue(0)
        .setMaxValue(100),
    ),
  new SlashCommandBuilder().setName('now').setDescription('Show what is currently playing'),
  new SlashCommandBuilder()
    .setName('recap')
    .setDescription('Post a player-safe campaign recap from a DeathSaves share link')
    .addStringOption((option) =>
      option
        .setName('link')
        .setDescription('Paste a DeathSaves share link or its token')
        .setRequired(true)
        .setMaxLength(500),
    )
    .addBooleanOption((option) =>
      option
        .setName('private')
        .setDescription('Only show the recap to you')
        .setRequired(false),
    ),
  new SlashCommandBuilder()
    .setName('loot')
    .setDescription('Post claimed loot from a DeathSaves share link')
    .addStringOption((option) =>
      option
        .setName('link')
        .setDescription('Paste a DeathSaves share link or its token')
        .setRequired(true)
        .setMaxLength(500),
    )
    .addBooleanOption((option) =>
      option
        .setName('private')
        .setDescription('Only show the loot to you')
        .setRequired(false),
    ),
  new SlashCommandBuilder()
    .setName('avrae')
    .setDescription('Connect Avrae checks and combat to DeathSaves sound')
    .addSubcommand((subcommand) =>
      subcommand
        .setName('setup')
        .setDescription('Show the Avrae alias and how the bridge works'),
    )
    .addSubcommand((subcommand) =>
      subcommand.setName('status').setDescription('Show the Avrae bridge status'),
    )
    .addSubcommand((subcommand) =>
      subcommand
        .setName('mode')
        .setDescription('Turn the Avrae bridge on or off')
        .addStringOption((option) =>
          option
            .setName('state')
            .setDescription('Bridge state')
            .setRequired(true)
            .addChoices(
              { name: 'On', value: 'on' },
              { name: 'Off', value: 'off' },
            ),
        ),
    )
    .addSubcommand((subcommand) =>
      subcommand
        .setName('channel')
        .setDescription('Restrict the bridge to one text channel; omit the channel to allow any')
        .addChannelOption((option) =>
          option
            .setName('channel')
            .setDescription('Bridge channel')
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((subcommand) =>
      subcommand.setName('test').setDescription('Fire a test stinger through the bridge'),
    ),
  new SlashCommandBuilder()
    .setName('help')
    .setDescription('Show the DeathSaves commands and links'),
].map((command) => command.toJSON());

async function registerCommands(): Promise<void> {
  const rest = new REST({ version: '10' }).setToken(config.token);

  for (const guildId of config.guildIds) {
    await rest.put(Routes.applicationGuildCommands(config.appId, guildId), {
      body: commands,
    });
    log('info', 'commands registered', {
      scope: 'guild',
      guildId,
      count: commands.length,
    });
  }

  if (config.globalCommands || config.guildIds.length === 0) {
    await rest.put(Routes.applicationCommands(config.appId), { body: commands });
    log('info', 'commands registered', { scope: 'global', count: commands.length });
  }
}

async function resumeSessions(client: Client<true>): Promise<void> {
  for (const row of allSessions()) {
    try {
      const guild = await client.guilds.fetch(row.guildId);
      const channel = await guild.channels.fetch(row.channelId);
      if (!channel || !channel.isVoiceBased()) {
        log('warn', 'resume skipped: channel missing', { guildId: row.guildId });
        clearSession(row.guildId);
        continue;
      }

      const humans = channel.members.filter((member) => !member.user.bot).size;
      if (humans === 0) {
        log('info', 'resume skipped: channel empty', { guildId: row.guildId });
        continue;
      }

      const scene = getScene(row.scene);
      if (!scene) {
        log('warn', 'resume skipped: scene missing', { guildId: row.guildId, scene: row.scene });
        clearSession(row.guildId);
        continue;
      }

      await playScene(guild, channel, scene);
      log('info', 'session resumed', { guildId: row.guildId, scene: row.scene });
    } catch (error) {
      log('warn', 'resume failed', { guildId: row.guildId, error: String(error) });
      clearSession(row.guildId);
    }
  }
}

async function handleAvraeCommand(
  interaction: ChatInputCommandInteraction,
  guild: Guild,
  guildId: string,
): Promise<void> {
  const subcommand = interaction.options.getSubcommand();
  const botId = interaction.client.user?.id ?? config.appId;
  const member = interaction.member as GuildMember | null;

  if (
    (subcommand === 'mode' || subcommand === 'channel') &&
    (!member || !hasBridgePermission(member))
  ) {
    await interaction.reply({
      flags: MessageFlags.Ephemeral,
      content: 'You need Manage Server or a DJ role to change the Avrae bridge settings.',
    });
    return;
  }

  if (subcommand === 'setup') {
    const settings = getAvraeSettings(guildId);
    const channel = settings.bridgeChannelId
      ? `<#${settings.bridgeChannelId}>`
      : 'any text channel';
    const alias = `!servalias ds echo <@${botId}> ds1 {{signature()}} %*%`;

    await interaction.reply({
      flags: MessageFlags.Ephemeral,
      content: [
        '**Avrae bridge**',
        'Run this once in Avrae as a server admin with the Dragonspeaker or Server Aliaser role:',
        '',
        '```',
        alias,
        '```',
        '',
        'Then use Avrae as usual:',
        '`!ds scene combat`',
        '`!ds stinger nat20`',
        '`!ds stop`',
        '`!ds sync` needs the full alias: https://github.com/sbolen/deathsaves-music-engine/blob/main/discord-bot/AVRAE.md',
        '',
        `Bridge: **${settings.enabled ? 'on' : 'off'}** · Channel: ${channel}`,
        'Only members with Manage Server or a DJ role can fire commands. Avrae’s signature is verified before anything plays.',
      ].join('\n'),
    });
    return;
  }

  if (subcommand === 'status') {
    const settings = getAvraeSettings(guildId);
    await interaction.reply({
      flags: MessageFlags.Ephemeral,
      content: [
        `Bridge: **${settings.enabled ? 'on' : 'off'}**`,
        `Channel: ${settings.bridgeChannelId ? `<#${settings.bridgeChannelId}>` : 'any text channel'}`,
        `Avrae bot IDs: ${config.avraeBotIds.map((id) => `\`${id}\``).join(', ') || 'none'}`,
        `DJ roles: ${config.avraeDjRoles.map((role) => `\`${role}\``).join(', ') || 'none'}`,
        'Signature verification: `api.avrae.io/bot/signature/verify`',
      ].join('\n'),
    });
    return;
  }

  if (subcommand === 'mode') {
    const state = interaction.options.getString('state', true);
    setAvraeEnabled(guildId, state === 'on');
    await interaction.reply({
      flags: MessageFlags.Ephemeral,
      content: `Avrae bridge **${state === 'on' ? 'on' : 'off'}**.`,
    });
    return;
  }

  if (subcommand === 'channel') {
    const channel = interaction.options.getChannel('channel');
    setAvraeBridgeChannel(guildId, channel?.id ?? null);
    await interaction.reply({
      flags: MessageFlags.Ephemeral,
      content: channel
        ? `Avrae bridge commands will only be accepted in <#${channel.id}>.`
        : 'Avrae bridge commands will be accepted in any text channel.',
    });
    return;
  }

  if (subcommand === 'test') {
    const channel = member?.voice.channel;
    if (!channel) {
      await interaction.reply({
        flags: MessageFlags.Ephemeral,
        content: 'Join a voice channel first, then run `/avrae test`.',
      });
      return;
    }

    const stinger = resolveStinger('nat20');
    if (!stinger) {
      await interaction.reply({
        flags: MessageFlags.Ephemeral,
        content: 'The test stinger is missing from the catalog.',
      });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { duration } = await playStinger(guild, channel, stinger);
    await interaction.editReply({
      content: `Bridge test fired **${stingerLabel(stinger)}** (${duration.toFixed(1)}s).`,
    });
  }
}

function shareHosts(): string[] {
  const hosts = new Set(DEFAULT_SHARE_HOSTS);
  try {
    hosts.add(new URL(config.shareBaseUrl).hostname);
  } catch {
    /* The default hosts still work if SHARE_BASE_URL is malformed. */
  }
  return Array.from(hosts);
}

async function handleShareCommand(interaction: ChatInputCommandInteraction): Promise<void> {
  const link = interaction.options.getString('link', true);
  const token = extractShareToken(link, shareHosts());
  if (!token) {
    await interaction.reply({
      flags: MessageFlags.Ephemeral,
      content:
        'Paste a DeathSaves share link like `https://deathsaves.rip/share.html#t=…` or its token.',
    });
    return;
  }

  const isLoot = interaction.commandName === 'loot';
  const privateReply = Boolean(interaction.options.getBoolean('private'));
  await interaction.deferReply(
    privateReply ? { flags: MessageFlags.Ephemeral } : {},
  );

  try {
    const payload = await fetchSharePayload(token, { baseUrl: config.shareBaseUrl });
    const embed = new EmbedBuilder()
      .setColor(0xfd7e14)
      .setFooter({ text: 'deathsaves.rip · player-safe view' });
    if (isLoot) {
      embed
        .setTitle(`Claimed loot — ${payload.title || 'Campaign'}`)
        .setDescription(lootText(payload));
    } else {
      embed
        .setTitle(`${payload.title || 'Campaign'} — recap`)
        .setDescription(recapText(payload));
      const party = partyText(payload);
      if (party) embed.addFields({ name: 'Party', value: party });
    }
    await interaction.editReply({ embeds: [embed] });
  } catch (error) {
    const message =
      error instanceof ShareError
        ? error.message
        : 'Could not read that share link. Try again in a moment.';
    await interaction.editReply({ content: message });
  }
}

async function handleCommand(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.inCachedGuild()) {
    await interaction.reply({ content: 'This bot only works inside a server.', flags: MessageFlags.Ephemeral });
    return;
  }

  inc('commands');

  if (interaction.commandName === 'avrae') {
    await handleAvraeCommand(interaction, interaction.guild, interaction.guildId);
    return;
  }

  if (interaction.commandName === 'recap' || interaction.commandName === 'loot') {
    await handleShareCommand(interaction);
    return;
  }

  if (interaction.commandName === 'scene') {
    if (!allow(`scene:g:${interaction.guildId}`, config.sceneRateMs)) {
      inc('rateLimited');
      await interaction.reply({
        content: 'Give the last scene a few seconds before changing it again.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const name = interaction.options.getString('name', true);
    const category = interaction.options.getString('category') ?? undefined;
    const scene = resolveScene(name);
    if (!scene) {
      await interaction.reply({
        content: `Unknown scene \`${name}\`. Use the autocomplete list.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (category && scene.category !== category) {
      await interaction.reply({
        content: `**${sceneLabel(scene)}** is in ${sceneCategoryLabel(scene.category)}, not ${sceneCategoryLabel(category)}. Pick a scene from the selected category or clear the category.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const channel = interaction.member.voice.channel;
    if (!channel) {
      await interaction.reply({
        content: 'Join a voice channel first, then run `/scene`.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await playScene(interaction.guild, channel, scene);
    await interaction.editReply({
      content: `Playing **${sceneLabel(scene)}** in <#${channel.id}>.`,
    });
    return;
  }

  if (interaction.commandName === 'scenes') {
    const requested = interaction.options.getString('category');
    const category = requested
      ? (SCENE_CATEGORIES.find(
          (entry) =>
            entry.key === requested || entry.label.toLowerCase() === requested.toLowerCase(),
        )?.key ?? requested)
      : undefined;

    const list = category ? allScenes().filter((scene) => scene.category === category) : allScenes();
    if (list.length === 0) {
      await interaction.reply({
        content: 'No scenes in that category.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle(category ? `${sceneCategoryLabel(category)} — ${list.length} scenes` : `Scenes — ${list.length}`)
      .setDescription(
        'Discord shows 25 suggestions at a time in `/scene`. Start typing to filter, or browse the full list below. Pick a name from `/scene` to play it.',
      )
      .setFooter({ text: 'deathsaves.rip' });

    const groups = category
      ? [{ key: category, label: sceneCategoryLabel(category) }]
      : [...SCENE_CATEGORIES];
    const known = new Set<string>(SCENE_CATEGORIES.map((entry) => entry.key));

    for (const group of groups) {
      const items = list.filter((scene) => (scene.category ?? '') === group.key);
      if (items.length === 0) continue;
      const value = items.map((scene) => sceneLabel(scene)).join(', ');
      embed.addFields({
        name: `${group.label} (${items.length})`,
        value: value.length > 1024 ? `${value.slice(0, 1023)}…` : value,
      });
    }

    const other = list.filter((scene) => !known.has(scene.category ?? ''));
    if (other.length > 0) {
      const value = other.map((scene) => sceneLabel(scene)).join(', ');
      embed.addFields({
        name: `Other (${other.length})`,
        value: value.length > 1024 ? `${value.slice(0, 1023)}…` : value,
      });
    }

    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    return;
  }

  if (interaction.commandName === 'stinger') {
    if (
      !allow(`stinger:g:${interaction.guildId}`, config.stingerRateMs) ||
      !allow(`stinger:u:${interaction.guildId}:${interaction.user.id}`, config.stingerRateMs)
    ) {
      inc('rateLimited');
      await interaction.reply({
        content: 'One stinger per second, so the table can hear it.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const name = interaction.options.getString('name', true);
    const category = interaction.options.getString('category') ?? undefined;
    const stinger = resolveStinger(name);
    if (!stinger) {
      await interaction.reply({
        content: `Unknown stinger \`${name}\`. Use the autocomplete list.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (category && stinger.category !== category) {
      await interaction.reply({
        content: `**${stingerLabel(stinger)}** is in ${stingerCategoryLabel(stinger.category)}, not ${stingerCategoryLabel(category)}. Pick a stinger from the selected category or clear the category.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const channel = interaction.member.voice.channel;
    if (!channel) {
      await interaction.reply({
        content: 'Join a voice channel first, then run `/stinger`.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { duration } = await playStinger(interaction.guild, channel, stinger);
    await interaction.editReply({
      content: `Fired **${stingerLabel(stinger)}** (${duration.toFixed(1)}s).`,
    });
    return;
  }

  if (interaction.commandName === 'stingers') {
    const requested = interaction.options.getString('category');
    const category = requested
      ? (STINGER_CATEGORIES.find(
          (entry) =>
            entry.key === requested || entry.label.toLowerCase() === requested.toLowerCase(),
        )?.key ?? requested)
      : undefined;

    const list = category
      ? allStingers().filter((stinger) => stinger.category === category)
      : allStingers();
    if (list.length === 0) {
      await interaction.reply({
        content: 'No stingers in that category.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle(
        category
          ? `${stingerCategoryLabel(category)} — ${list.length} stingers`
          : `Stingers — ${list.length}`,
      )
      .setDescription(
        'Discord shows 25 suggestions at a time in `/stinger`. Start typing to filter, or browse the full list below. Pick a name from `/stinger` to fire it.',
      )
      .setFooter({ text: 'deathsaves.rip' });

    const groups = category
      ? [{ key: category, label: stingerCategoryLabel(category) }]
      : [...STINGER_CATEGORIES];
    const known = new Set<string>(STINGER_CATEGORIES.map((entry) => entry.key));

    for (const group of groups) {
      const items = list.filter((stinger) => (stinger.category ?? '') === group.key);
      if (items.length === 0) continue;
      const value = items.map((stinger) => stingerLabel(stinger)).join(', ');
      embed.addFields({
        name: `${group.label} (${items.length})`,
        value: value.length > 1024 ? `${value.slice(0, 1023)}…` : value,
      });
    }

    const other = list.filter((stinger) => !known.has(stinger.category ?? ''));
    if (other.length > 0) {
      const value = other.map((stinger) => stingerLabel(stinger)).join(', ');
      embed.addFields({
        name: `Other (${other.length})`,
        value: value.length > 1024 ? `${value.slice(0, 1023)}…` : value,
      });
    }

    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    return;
  }

  if (interaction.commandName === 'volume') {
    const percent = interaction.options.getInteger('value', true);
    const volume = percent / 100;
    setGuildVolume(interaction.guildId, volume);
    setSessionVolume(interaction.guildId, volume);
    await interaction.reply({
      content: `Volume set to **${percent}%** for this server.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (interaction.commandName === 'stop') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    destroySession(interaction.guildId);
    await interaction.editReply({ content: 'Stopped and left the voice channel.' });
    return;
  }

  if (interaction.commandName === 'now') {
    const session = getSession(interaction.guildId);
    const volume = Math.round(
      (session ? session.mixer.getVolume() : getGuildVolume(interaction.guildId)) * 100,
    );
    if (!session || !session.scene) {
      await interaction.reply({
        content: `Nothing is playing. Volume ${volume}%.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const minutes = Math.floor((Date.now() - session.startedAt) / 60_000);
    const currentScene = getScene(session.scene);
    const currentLabel = currentScene ? sceneLabel(currentScene) : session.scene;
    await interaction.reply({
      content: `**${currentLabel}** in <#${session.channelId}> for ${minutes} minute${minutes === 1 ? '' : 's'}. Volume ${volume}%.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (interaction.commandName === 'help') {
    await interaction.reply({
      flags: MessageFlags.Ephemeral,
      content: [
        '**DeathSaves** — procedural tabletop ambience in your voice channel.',
        '',
        '`/scene <category> <name>` — join your voice channel and crossfade to a scene',
        '`/scenes` — list every scene by category',
        '`/stinger <category> <name>` — fire a one-shot over the bed',
        '`/stingers` — list every stinger by category',
        '`/volume <0-100>` — set the server ambience level',
        '`/now` — current scene, time, and volume',
        '`/stop` — stop and leave the channel',
        '`/recap <share link>` — post the player-safe campaign recap',
        '`/loot <share link>` — post the claimed loot from that recap',
        '`/avrae setup` — connect Avrae checks and combat to sound',
        '`/avrae status` — bridge state, channel, and permissions',
        '',
        `${allScenes().length} scenes and ${allStingers().length} stingers, all synthesized — no samples, no Content ID claims.`,
        'Full player and toolkit: https://deathsaves.rip',
      ].join('\n'),
    });
  }
}

let preflight: PreflightResult | null = null;
let gatewayReady = false;

function healthSnapshot(client: Client): HealthSnapshot {
  const memory = process.memoryUsage();
  return {
    ready: gatewayReady && preflight !== null,
    gateway: gatewayReady,
    preflight: preflight !== null,
    guilds: client.guilds.cache.size,
    sessions: sessionCount(),
    uptimeSeconds: Math.round(process.uptime()),
    rssBytes: memory.rss,
    heapUsedBytes: memory.heapUsed,
    catalogScenes: allScenes().length,
    catalogStingers: allStingers().length,
    sceneCache: sceneCacheSize(),
    stingerCache: stingerCacheSize(),
  };
}

async function main(): Promise<void> {
  await loadCatalog();
  preflight = await runPreflight();

  const client = new Client({
    // GuildMessages receives MESSAGE_CREATE. MessageContent is required
    // because Discord strips the content of bot-authored messages even when
    // they mention this bot; Avrae's bridge output is bot-authored. The
    // handler ignores every author except the allowlisted Avrae bot.
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildVoiceStates,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
  });

  client.on(Events.Error, (error) => log('error', 'client error', { error: String(error) }));
  client.on(Events.Warn, (message) => log('warn', 'client warning', { message }));
  client.on(Events.ShardDisconnect, () => {
    gatewayReady = false;
    log('warn', 'gateway disconnected');
  });
  client.on(Events.ShardReconnecting, () => {
    gatewayReady = false;
  });
  client.on(Events.ShardResume, () => {
    gatewayReady = true;
    log('info', 'gateway resumed');
  });
  client.on(Events.ShardReady, () => {
    gatewayReady = true;
  });

  client.once(Events.ClientReady, (readyClient) => {
    gatewayReady = true;
    log('info', 'ready', {
      user: readyClient.user.tag,
      appId: readyClient.user.id,
      guilds: readyClient.guilds.cache.size,
      scenes: allScenes().length,
    });

    void (async () => {
      try {
        await registerCommands();
        await resumeSessions(readyClient);
      } catch (error) {
        log('error', 'startup tasks failed', {
          error: error instanceof Error ? (error.stack ?? error.message) : String(error),
        });
      }
    })();
  });

  client.on(Events.InteractionCreate, (interaction) => {
    void (async () => {
      try {
        if (interaction.isAutocomplete()) {
          const query = interaction.options.getFocused();

          if (interaction.commandName === 'scene') {
            const category = interaction.options.getString('category') ?? undefined;
            const choices = autocompleteScenes(query, 25, category).map((scene) => ({
              name: choiceLabel(sceneLabel(scene), scene.description ?? scene.category),
              value: scene.name,
            }));
            await interaction.respond(choices);
            return;
          }

          if (interaction.commandName === 'stinger') {
            const category = interaction.options.getString('category') ?? undefined;
            const choices = autocompleteStingers(query, 25, category).map((stinger) => ({
              name: choiceLabel(
                stingerLabel(stinger),
                stinger.description ?? stinger.event ?? stinger.category,
              ),
              value: stinger.name,
            }));
            await interaction.respond(choices);
            return;
          }

          if (interaction.commandName === 'scenes') {
            const needle = query.trim().toLowerCase();
            const choices = SCENE_CATEGORIES.filter(
              (category) =>
                category.key.includes(needle) || category.label.toLowerCase().includes(needle),
            ).map((category) => ({ name: category.label, value: category.key }));
            await interaction.respond(choices);
            return;
          }

          if (interaction.commandName === 'stingers') {
            const needle = query.trim().toLowerCase();
            const choices = STINGER_CATEGORIES.filter(
              (category) =>
                category.key.includes(needle) || category.label.toLowerCase().includes(needle),
            ).map((category) => ({ name: category.label, value: category.key }));
            await interaction.respond(choices);
            return;
          }

          await interaction.respond([]);
          return;
        }

        if (interaction.isChatInputCommand()) {
          await handleCommand(interaction);
        }
      } catch (error) {
        log('error', 'interaction failed', {
          error: error instanceof Error ? (error.stack ?? error.message) : String(error),
          command: 'commandName' in interaction ? interaction.commandName : 'unknown',
        });

        if (interaction.isRepliable()) {
          const content = 'Something went wrong. Check the bot logs.';
          if (interaction.deferred) {
            await interaction.editReply({ content }).catch(() => {});
          } else if (interaction.replied) {
            await interaction.followUp({ content, flags: MessageFlags.Ephemeral }).catch(() => {});
          } else {
            await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => {});
          }
        }
      }
    })();
  });

  client.on(Events.MessageCreate, (message) => {
    void handleBridgeMessage(message);
  });

  client.on(Events.VoiceStateUpdate, (oldState) => {
    const guild = oldState.guild;
    const session = getSession(guild.id);
    if (!session) return;

    const channel = guild.channels.cache.get(session.channelId);
    if (!channel?.isVoiceBased()) return;

    const humans = channel.members.filter((member) => !member.user.bot).size;
    if (humans > 0) {
      if (session.idleTimer) {
        clearTimeout(session.idleTimer);
        session.idleTimer = null;
      }
      return;
    }

    if (session.idleTimer) return;

    const timer = setTimeout(() => {
      const current = getSession(guild.id);
      if (!current || current.idleTimer !== timer) return;

      const currentChannel = guild.channels.cache.get(current.channelId);
      const stillEmpty = currentChannel?.isVoiceBased()
        ? currentChannel.members.filter((member) => !member.user.bot).size === 0
        : true;

      if (stillEmpty) {
        log('info', 'leaving empty channel', { guildId: guild.id });
        destroySession(guild.id);
      }
    }, idleTimeoutMs());

    session.idleTimer = timer;
    log('info', 'idle timer started', { guildId: guild.id });
  });

  const healthServer = startHealthServer({
    port: config.port,
    host: config.healthHost,
    snapshot: () => healthSnapshot(client),
    onRequest: (path, status) => log('debug', 'health request', { path, status }),
  });
  healthServer.on('listening', () => {
    log('info', 'health server listening', { port: config.port, host: config.healthHost });
  });
  healthServer.on('error', (error) => {
    log('error', 'health server failed', { error: String(error) });
    process.exit(1);
  });

  const shutdown = (signal: string): void => {
    log('info', 'shutting down', { signal });
    for (const guildId of sessionIds()) destroySession(guildId, false);
    healthServer.close();
    closeState();
    client.destroy();
    setTimeout(() => process.exit(0), 100).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => {
    log('error', 'unhandled rejection', { error: String(reason) });
  });
  process.on('uncaughtException', (error) => {
    log('error', 'uncaught exception', { error: error.stack ?? error.message });
    process.exit(1);
  });

  await client.login(config.token);
}

main().catch((error) => {
  log('error', 'fatal', {
    error: error instanceof Error ? (error.stack ?? error.message) : String(error),
  });
  process.exit(1);
});
