/**
 * Combat state packet from the Avrae `!ds sync` alias.
 *
 * The packet is deliberately small arrays rather than objects so a full
 * combat with a dozen combatants fits in one Discord message:
 *   { "r": 3, "c": "Goblin 2", "m": [["Goblin", 7, 7, "humanoid", "Goblin", []]] }
 */
export type SyncCombatant = {
  name: string;
  hp: number;
  maxHp: number;
  creatureType: string | null;
  monsterName: string | null;
  effects: string[];
};

export type SyncState = {
  round: number;
  current: string;
  combatants: SyncCombatant[];
};

export type SyncCue = {
  kind: 'scene' | 'stinger';
  name: string;
  reason: string;
};

const MAX_COMBATANTS = 40;

const SCENE_BY_TYPE: Record<string, string> = {
  aberration: 'astral_sea',
  beast: 'forest',
  celestial: 'mount_celestia',
  construct: 'forge_hall',
  dragon: 'boss_lair',
  elemental: 'elemental_fire',
  fey: 'feywild',
  fiend: 'nine_hells',
  giant: 'mountain_pass',
  humanoid: 'marketplace',
  monstrosity: 'forest',
  ooze: 'sewers',
  plant: 'forest',
  undead: 'shadowfell',
};

// These types read as a fight, not a place. The supernatural types get their
// plane or lair; ordinary creatures stay on the combat bed.
const COMBAT_TYPES = new Set(['beast', 'humanoid', 'monstrosity', 'ooze', 'plant']);

const BOSS_TYPES = new Set([
  'aberration',
  'celestial',
  'dragon',
  'elemental',
  'fiend',
  'giant',
  'monstrosity',
  'undead',
]);

function asNumber(value: unknown): number | null {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function parseSyncPayload(payload: string): SyncState | null {
  let raw: unknown;
  try {
    raw = JSON.parse(payload);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const data = raw as Record<string, unknown>;
  const round = asNumber(data.r);
  if (round === null || round < 0) return null;

  const rows = data.m;
  if (!Array.isArray(rows) || rows.length === 0) return null;

  const combatants: SyncCombatant[] = [];
  for (const row of rows.slice(0, MAX_COMBATANTS)) {
    if (!Array.isArray(row)) continue;
    const name = asText(row[0]);
    const hp = asNumber(row[1]);
    const maxHp = asNumber(row[2]);
    if (!name || hp === null || maxHp === null || maxHp <= 0) continue;

    const effects = Array.isArray(row[5])
      ? row[5].filter((entry): entry is string => typeof entry === 'string')
      : [];

    combatants.push({
      name,
      hp: Math.min(maxHp, Math.max(0, hp)),
      maxHp,
      creatureType: asText(row[3]),
      monsterName: asText(row[4]),
      effects,
    });
  }

  if (combatants.length === 0) return null;

  return {
    round,
    current: asText(data.c) ?? '',
    combatants,
  };
}

export function isMonster(combatant: SyncCombatant): boolean {
  return Boolean(combatant.monsterName || combatant.creatureType);
}

function creatureKind(combatant: SyncCombatant): string {
  return (combatant.creatureType ?? '')
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim()
    .split(' ')[0] ?? '';
}

function isBoss(combatant: SyncCombatant): boolean {
  return (
    isMonster(combatant) &&
    combatant.maxHp >= 100 &&
    BOSS_TYPES.has(creatureKind(combatant))
  );
}

function sceneForCombat(state: SyncState): string {
  const scores = new Map<string, number>();
  for (const combatant of state.combatants) {
    if (!isMonster(combatant) || combatant.hp <= 0) continue;
    const kind = creatureKind(combatant);
    const scene = COMBAT_TYPES.has(kind) ? 'combat' : SCENE_BY_TYPE[kind];
    if (!scene) continue;
    scores.set(scene, (scores.get(scene) ?? 0) + Math.max(1, combatant.maxHp));
  }

  const best = [...scores.entries()].sort((a, b) => b[1] - a[1])[0];
  return best?.[0] ?? 'combat';
}

function comparablePrevious(
  previous: SyncState | null,
  next: SyncState,
): SyncState | null {
  if (!previous) return null;
  if (next.round < previous.round) return null;

  const names = new Set(next.combatants.map((combatant) => combatant.name));
  if (!previous.combatants.some((combatant) => names.has(combatant.name))) {
    return null;
  }
  return previous;
}

/**
 * Turn two sync packets into at most one stinger and one scene cue. The
 * ordering is intentionally dramatic first: a TPK beats a condition tick.
 */
export function diffCombat(
  previous: SyncState | null,
  next: SyncState,
): SyncCue[] {
  const base = comparablePrevious(previous, next);
  const cues: SyncCue[] = [];

  const add = (kind: SyncCue['kind'], name: string, reason: string): void => {
    if (!cues.some((cue) => cue.kind === kind)) cues.push({ kind, name, reason });
  };

  if (!base) {
    const boss = next.combatants.find(isBoss);
    if (boss) {
      add('stinger', 'boss_reveal', 'boss-reveal');
      add('scene', 'boss_lair', 'boss-lair');
    } else {
      add('stinger', 'roll_for_initiative', 'combat-start');
      add('scene', sceneForCombat(next), 'combat-start');
    }
    return cues;
  }

  const previousByName = new Map(
    base.combatants.map((combatant) => [combatant.name, combatant]),
  );

  const players = next.combatants.filter((combatant) => !isMonster(combatant));
  const monsters = next.combatants.filter(isMonster);
  const previousPlayers = base.combatants.filter((combatant) => !isMonster(combatant));
  const previousMonsters = base.combatants.filter(isMonster);

  if (
    players.length > 0 &&
    players.every((combatant) => combatant.hp <= 0) &&
    previousPlayers.some((combatant) => combatant.hp > 0)
  ) {
    add('stinger', 'tpk', 'tpk');
    add('scene', 'grief', 'tpk');
    return cues;
  }

  if (
    monsters.length > 0 &&
    monsters.every((combatant) => combatant.hp <= 0) &&
    previousMonsters.some((combatant) => combatant.hp > 0)
  ) {
    add('stinger', 'triumph', 'victory');
    add('scene', 'triumph', 'victory');
    return cues;
  }

  for (const combatant of monsters) {
    const before = previousByName.get(combatant.name);
    if (
      before &&
      isBoss(combatant) &&
      before.hp > before.maxHp / 2 &&
      combatant.hp <= combatant.maxHp / 2 &&
      combatant.hp > 0
    ) {
      add('stinger', 'villain_phase', 'boss-phase');
      add('scene', 'boss_phase', 'boss-phase');
      break;
    }
  }

  if (!cues.some((cue) => cue.kind === 'stinger')) {
    for (const combatant of players) {
      const before = previousByName.get(combatant.name);
      if (before && before.hp > 0 && combatant.hp <= 0) {
        add('stinger', 'failed_death_save', 'player-down');
        break;
      }
    }
  }

  if (!cues.some((cue) => cue.kind === 'stinger')) {
    for (const combatant of monsters) {
      const before = previousByName.get(combatant.name);
      if (before && before.hp > 0 && combatant.hp <= 0) {
        add('stinger', 'finishing_blow', 'monster-down');
        break;
      }
    }
  }

  if (!cues.some((cue) => cue.kind === 'stinger')) {
    for (const combatant of next.combatants) {
      const before = previousByName.get(combatant.name);
      if (before && combatant.hp > before.hp) {
        add('stinger', 'healing', 'healing');
        break;
      }
    }
  }

  if (!cues.some((cue) => cue.kind === 'stinger')) {
    for (const combatant of next.combatants) {
      const before = previousByName.get(combatant.name);
      const beforeEffects = new Set(before?.effects ?? []);
      if (combatant.effects.some((effect) => !beforeEffects.has(effect))) {
        add('stinger', 'afflicted', 'condition');
        break;
      }
    }
  }

  return cues;
}
