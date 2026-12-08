import { config } from './config.js';
import { log } from './logger.js';
import { titleize } from './text.js';

export type Scene = {
  name: string;
  description?: string;
  category?: string;
  game_state?: string;
  intensity?: number;
  root_midi?: number;
  scale_intervals?: number[];
  transition?: {
    fade_seconds?: number | null;
    filter_sweep?: boolean | null;
  };
  mix: string;
};

export type Stinger = {
  name: string;
  category?: string;
  event?: string;
  description?: string;
  duration_seconds?: number;
  file_mp3?: string;
  file?: string;
};

export const SCENE_CATEGORIES = [
  { key: 'material', label: 'Material Plane' },
  { key: 'settlement', label: 'Settlements' },
  { key: 'inner', label: 'Inner Planes' },
  { key: 'astral', label: 'Astral & Echoes' },
  { key: 'outer', label: 'Outer Planes' },
  { key: 'encounter', label: 'Encounters' },
  { key: 'mood', label: 'Moods' },
] as const;

export function sceneCategoryLabel(category?: string): string {
  return (
    SCENE_CATEGORIES.find((entry) => entry.key === category)?.label ??
    titleize(category ?? 'other')
  );
}

export const STINGER_CATEGORIES = [
  { key: 'table', label: 'Table' },
  { key: 'checks', label: 'Checks' },
  { key: 'combat', label: 'Combat' },
  { key: 'exploration', label: 'Exploration' },
  { key: 'magic', label: 'Magic' },
  { key: 'recovery', label: 'Recovery' },
  { key: 'social', label: 'Social' },
  { key: 'villain', label: 'Villain' },
] as const;

export function stingerCategoryLabel(category?: string): string {
  return (
    STINGER_CATEGORIES.find((entry) => entry.key === category)?.label ??
    titleize(category ?? 'other')
  );
}

let scenes: Scene[] = [];
let stingers: Stinger[] = [];

export async function loadCatalog(): Promise<void> {
  const url = new URL('manifest.json', config.audioBaseUrl);
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`manifest ${response.status} from ${url}`);

  const data = (await response.json()) as {
    scenes?: Scene[];
    stingers?: { stingers?: Stinger[] };
  };
  if (!Array.isArray(data.scenes) || data.scenes.length === 0) {
    throw new Error('manifest has no scenes');
  }

  scenes = data.scenes.filter(
    (scene) => typeof scene.name === 'string' && typeof scene.mix === 'string',
  );
  stingers = Array.isArray(data.stingers?.stingers)
    ? data.stingers.stingers.filter(
        (stinger) =>
          typeof stinger.name === 'string' &&
          (typeof stinger.file_mp3 === 'string' || typeof stinger.file === 'string'),
      )
    : [];

  log('info', 'catalog loaded', { scenes: scenes.length, stingers: stingers.length });
}

export function allScenes(): readonly Scene[] {
  return scenes;
}

export function allStingers(): readonly Stinger[] {
  return stingers;
}

const STINGER_LABELS: Record<string, string> = {
  nat20: 'Natural 20',
  crit_fail: 'Critical Failure',
  tpk: 'TPK',
};

export function sceneLabel(scene: Scene): string {
  return titleize(scene.name);
}

export function stingerLabel(stinger: Stinger): string {
  return STINGER_LABELS[stinger.name] ?? titleize(stinger.name);
}

export function getScene(name: string): Scene | undefined {
  return scenes.find((scene) => scene.name === name);
}

export function resolveScene(input: string): Scene | undefined {
  const needle = input.trim().toLowerCase();
  return (
    scenes.find((scene) => scene.name === needle) ??
    scenes.find((scene) => sceneLabel(scene).toLowerCase() === needle)
  );
}

export function autocompleteScenes(query: string, limit = 25, category?: string): Scene[] {
  const needle = query.trim().toLowerCase();
  const pool = category ? scenes.filter((scene) => scene.category === category) : scenes;
  if (!needle) return pool.slice(0, limit);

  return pool
    .filter(
      (scene) =>
        scene.name.includes(needle) ||
        sceneLabel(scene).toLowerCase().includes(needle) ||
        (scene.description ?? '').toLowerCase().includes(needle) ||
        (scene.category ?? '').toLowerCase().includes(needle),
    )
    .slice(0, limit);
}

export function sceneUrl(scene: Scene): string {
  return new URL(scene.mix, config.audioBaseUrl).toString();
}

export function getStinger(name: string): Stinger | undefined {
  return stingers.find((stinger) => stinger.name === name);
}

export function resolveStinger(input: string): Stinger | undefined {
  const needle = input.trim().toLowerCase();
  return (
    stingers.find((stinger) => stinger.name === needle) ??
    stingers.find((stinger) => stingerLabel(stinger).toLowerCase() === needle) ??
    stingers.find((stinger) => (stinger.event ?? '').toLowerCase() === needle)
  );
}

export function autocompleteStingers(query: string, limit = 25, category?: string): Stinger[] {
  const needle = query.trim().toLowerCase();
  const pool = category ? stingers.filter((stinger) => stinger.category === category) : stingers;
  if (!needle) return pool.slice(0, limit);

  return pool
    .filter(
      (stinger) =>
        stinger.name.includes(needle) ||
        stingerLabel(stinger).toLowerCase().includes(needle) ||
        (stinger.event ?? '').toLowerCase().includes(needle) ||
        (stinger.description ?? '').toLowerCase().includes(needle) ||
        (stinger.category ?? '').toLowerCase().includes(needle),
    )
    .slice(0, limit);
}

export function stingerUrl(stinger: Stinger): string {
  const file = stinger.file_mp3 ?? stinger.file;
  if (!file) throw new Error(`stinger ${stinger.name} has no file`);
  return new URL(`stingers/${file}`, config.audioBaseUrl).toString();
}
