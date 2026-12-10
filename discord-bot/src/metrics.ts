/**
 * Small in-process metrics registry. Counters are monotonically increasing
 * totals; gauges are sampled on each scrape from the live process. The names
 * match the `/metrics` output so a host can scrape without extra tooling.
 */
export type CounterName =
  | 'commands'
  | 'sceneChanges'
  | 'stingers'
  | 'rateLimited'
  | 'decodeHits'
  | 'decodeMisses'
  | 'reconnects'
  | 'avraeBridge'
  | 'avraeRejected';

const counters: Record<CounterName, number> = {
  commands: 0,
  sceneChanges: 0,
  stingers: 0,
  rateLimited: 0,
  decodeHits: 0,
  decodeMisses: 0,
  reconnects: 0,
  avraeBridge: 0,
  avraeRejected: 0,
};

export function inc(name: CounterName, by = 1): void {
  counters[name] += by;
}

export function counterSnapshot(): Record<CounterName, number> {
  return { ...counters };
}

export type GaugeSnapshot = {
  ready: boolean;
  gateway: boolean;
  preflight: boolean;
  guilds: number;
  sessions: number;
  uptimeSeconds: number;
  rssBytes: number;
  heapUsedBytes: number;
  catalogScenes: number;
  catalogStingers: number;
  sceneCache: number;
  stingerCache: number;
};

const COUNTER_HELP: Record<CounterName, string> = {
  commands: 'Slash commands handled',
  sceneChanges: 'Scene changes started',
  stingers: 'Stingers fired',
  rateLimited: 'Commands refused by a rate limit',
  decodeHits: 'Audio cache hits',
  decodeMisses: 'Audio cache misses (ffmpeg decodes)',
  reconnects: 'Voice disconnect events observed',
  avraeBridge: 'Avrae bridge commands accepted',
  avraeRejected: 'Avrae bridge messages rejected',
};

const COUNTER_NAMES: Record<CounterName, string> = {
  commands: 'deathsaves_bot_commands_total',
  sceneChanges: 'deathsaves_bot_scene_changes_total',
  stingers: 'deathsaves_bot_stingers_total',
  rateLimited: 'deathsaves_bot_rate_limited_total',
  decodeHits: 'deathsaves_bot_decode_hits_total',
  decodeMisses: 'deathsaves_bot_decode_misses_total',
  reconnects: 'deathsaves_bot_reconnects_total',
  avraeBridge: 'deathsaves_bot_avrae_bridge_total',
  avraeRejected: 'deathsaves_bot_avrae_rejected_total',
};

export function renderMetrics(gauges: GaugeSnapshot): string {
  const lines: string[] = [];
  const gauge = (name: string, help: string, value: number): void => {
    lines.push(`# HELP ${name} ${help}`);
    lines.push(`# TYPE ${name} gauge`);
    lines.push(`${name} ${value}`);
  };

  gauge('deathsaves_bot_ready', '1 when the gateway is connected and preflight passed', gauges.ready ? 1 : 0);
  gauge('deathsaves_bot_gateway_connected', '1 when the Discord gateway is connected', gauges.gateway ? 1 : 0);
  gauge('deathsaves_bot_preflight_ok', '1 when startup checks passed', gauges.preflight ? 1 : 0);
  gauge('deathsaves_bot_guilds', 'Guilds visible to the bot', gauges.guilds);
  gauge('deathsaves_bot_sessions', 'Active voice sessions', gauges.sessions);
  gauge('deathsaves_bot_uptime_seconds', 'Process uptime in seconds', gauges.uptimeSeconds);
  gauge('deathsaves_bot_rss_bytes', 'Resident memory in bytes', gauges.rssBytes);
  gauge('deathsaves_bot_heap_used_bytes', 'V8 heap used in bytes', gauges.heapUsedBytes);
  gauge('deathsaves_bot_catalog_scenes', 'Scenes in the cached manifest', gauges.catalogScenes);
  gauge('deathsaves_bot_catalog_stingers', 'Stingers in the cached manifest', gauges.catalogStingers);
  gauge('deathsaves_bot_scene_cache_entries', 'Decoded scenes held in the PCM cache', gauges.sceneCache);
  gauge('deathsaves_bot_stinger_cache_entries', 'Decoded stingers held in the PCM cache', gauges.stingerCache);

  const counts = counterSnapshot();
  for (const name of Object.keys(counts) as CounterName[]) {
    lines.push(`# HELP ${COUNTER_NAMES[name]} ${COUNTER_HELP[name]}`);
    lines.push(`# TYPE ${COUNTER_NAMES[name]} counter`);
    lines.push(`${COUNTER_NAMES[name]} ${counts[name]}`);
  }

  return `${lines.join('\n')}\n`;
}
