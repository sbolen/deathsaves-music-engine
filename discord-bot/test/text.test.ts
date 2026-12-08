import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choiceLabel, titleize } from '../src/text.js';

test('titleize turns scene keys into labels', () => {
  assert.equal(titleize('night_travel'), 'Night Travel');
  assert.equal(titleize('boss_lair'), 'Boss Lair');
  assert.equal(titleize('open_sea'), 'Open Sea');
});

test('choiceLabel leaves short labels alone', () => {
  assert.equal(choiceLabel('Dungeon', 'cold stone, slow breath'), 'Dungeon — cold stone, slow breath');
});

test('choiceLabel cuts at a word boundary at 100 characters', () => {
  const label = choiceLabel('Dungeon', 'a '.repeat(90));
  assert.ok(label.length <= 100);
  assert.ok(label.endsWith('…'));
  assert.equal(label.includes('  '), false);
});

test('choiceLabel keeps the primary when there is no description', () => {
  assert.equal(choiceLabel('Natural 20'), 'Natural 20');
});
