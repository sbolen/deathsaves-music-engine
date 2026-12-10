import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  diffCombat,
  parseSyncPayload,
  type SyncCombatant,
  type SyncState,
} from '../src/combat-sync.js';

function combatant(
  name: string,
  hp: number,
  maxHp: number,
  options: Partial<SyncCombatant> = {},
): SyncCombatant {
  return {
    name,
    hp,
    maxHp,
    creatureType: options.creatureType ?? null,
    monsterName: options.monsterName ?? null,
    effects: options.effects ?? [],
  };
}

function state(round: number, combatants: SyncCombatant[]): SyncState {
  return { round, current: combatants[0]?.name ?? '', combatants };
}

const player = (
  name: string,
  hp = 24,
  options: Partial<SyncCombatant> = {},
) => combatant(name, hp, 24, options);
const monster = (
  name: string,
  hp: number,
  maxHp: number,
  type = 'humanoid',
  options: Partial<SyncCombatant> = {},
) =>
  combatant(name, hp, maxHp, {
    creatureType: type,
    monsterName: name,
    ...options,
  });

test('parseSyncPayload accepts the compact packet and clamps HP', () => {
  const parsed = parseSyncPayload(
    JSON.stringify({
      r: 3,
      c: 'Goblin 2',
      m: [
        ['Aria', 24, 24, '', '', []],
        ['Goblin 1', 7, 7, 'humanoid', 'Goblin', ['Prone']],
        ['Goblin 2', -2, 7, 'humanoid', 'Goblin', []],
      ],
    }),
  );
  assert.ok(parsed);
  assert.equal(parsed.round, 3);
  assert.equal(parsed.current, 'Goblin 2');
  assert.equal(parsed.combatants.length, 3);
  assert.equal(parsed.combatants[1].effects[0], 'Prone');
  assert.equal(parsed.combatants[2].hp, 0);
});

test('parseSyncPayload rejects malformed packets', () => {
  assert.equal(parseSyncPayload('not json'), null);
  assert.equal(parseSyncPayload('{}'), null);
  assert.equal(parseSyncPayload('{"r":1,"m":[]}'), null);
  assert.equal(parseSyncPayload('{"r":1,"m":[["",0,0,"","",[]]]}'), null);
});

test('the first sync starts combat and chooses a scene', () => {
  const cues = diffCombat(null, state(1, [player('Aria'), monster('Goblin', 7, 7)]));
  assert.deepEqual(cues, [
    { kind: 'stinger', name: 'roll_for_initiative', reason: 'combat-start' },
    { kind: 'scene', name: 'combat', reason: 'combat-start' },
  ]);
});

test('the first sync with a supernatural boss reveals the lair', () => {
  const cues = diffCombat(
    null,
    state(1, [player('Aria'), monster('Ancient Red Dragon', 546, 546, 'dragon')]),
  );
  assert.deepEqual(cues, [
    { kind: 'stinger', name: 'boss_reveal', reason: 'boss-reveal' },
    { kind: 'scene', name: 'boss_lair', reason: 'boss-lair' },
  ]);
});

test('a monster dropping to zero fires the finishing blow', () => {
  const before = state(2, [
    player('Aria'),
    monster('Goblin 1', 7, 7),
    monster('Goblin 2', 7, 7),
  ]);
  const after = state(2, [
    player('Aria'),
    monster('Goblin 1', 0, 7),
    monster('Goblin 2', 7, 7),
  ]);
  assert.deepEqual(diffCombat(before, after), [
    { kind: 'stinger', name: 'finishing_blow', reason: 'monster-down' },
  ]);
});

test('a player dropping to zero fires the death-save stinger', () => {
  const before = state(2, [
    player('Aria'),
    player('Borin'),
    monster('Goblin', 7, 7),
  ]);
  const after = state(2, [
    player('Aria', 0),
    player('Borin'),
    monster('Goblin', 7, 7),
  ]);
  assert.deepEqual(diffCombat(before, after), [
    { kind: 'stinger', name: 'failed_death_save', reason: 'player-down' },
  ]);
});

test('a boss crossing half HP moves to the second phase', () => {
  const before = state(4, [
    player('Aria'),
    monster('Ancient Red Dragon', 400, 546, 'dragon'),
  ]);
  const after = state(4, [
    player('Aria'),
    monster('Ancient Red Dragon', 250, 546, 'dragon'),
  ]);
  assert.deepEqual(diffCombat(before, after), [
    { kind: 'stinger', name: 'villain_phase', reason: 'boss-phase' },
    { kind: 'scene', name: 'boss_phase', reason: 'boss-phase' },
  ]);
});

test('all monsters at zero is a victory', () => {
  const before = state(5, [player('Aria'), monster('Goblin', 7, 7)]);
  const after = state(5, [player('Aria'), monster('Goblin', 0, 7)]);
  assert.deepEqual(diffCombat(before, after), [
    { kind: 'stinger', name: 'triumph', reason: 'victory' },
    { kind: 'scene', name: 'triumph', reason: 'victory' },
  ]);
});

test('all players at zero is a TPK', () => {
  const before = state(5, [player('Aria'), player('Borin'), monster('Goblin', 7, 7)]);
  const after = state(5, [player('Aria', 0), player('Borin', 0), monster('Goblin', 7, 7)]);
  assert.deepEqual(diffCombat(before, after), [
    { kind: 'stinger', name: 'tpk', reason: 'tpk' },
    { kind: 'scene', name: 'grief', reason: 'tpk' },
  ]);
});

test('healing, new conditions, and no-op syncs', () => {
  const before = state(3, [player('Aria', 10), monster('Goblin', 7, 7)]);
  const healed = state(3, [player('Aria', 15), monster('Goblin', 7, 7)]);
  assert.deepEqual(diffCombat(before, healed), [
    { kind: 'stinger', name: 'healing', reason: 'healing' },
  ]);

  const conditioned = state(3, [
    player('Aria', 10, { effects: ['Poisoned'] }),
    monster('Goblin', 7, 7),
  ]);
  assert.deepEqual(diffCombat(before, conditioned), [
    { kind: 'stinger', name: 'afflicted', reason: 'condition' },
  ]);

  assert.deepEqual(diffCombat(before, before), []);
});

test('a new combat that resets the round is treated as a fresh start', () => {
  const before = state(8, [player('Aria'), monster('Goblin', 0, 7)]);
  const after = state(1, [player('Aria'), monster('Goblin', 7, 7)]);
  assert.deepEqual(diffCombat(before, after), [
    { kind: 'stinger', name: 'roll_for_initiative', reason: 'combat-start' },
    { kind: 'scene', name: 'combat', reason: 'combat-start' },
  ]);
});
