import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveGuildIds } from '../src/config.js';

test('an empty GUILD_IDS falls back to GUILD_ID', () => {
  assert.deepEqual(resolveGuildIds('', '1579882275280130143'), [
    '1579882275280130143',
  ]);
  assert.deepEqual(resolveGuildIds(undefined, '1579882275280130143'), [
    '1579882275280130143',
  ]);
});

test('GUILD_IDS wins, is split, trimmed, and deduplicated', () => {
  assert.deepEqual(resolveGuildIds(' 1, 2 ,1, ', '3'), ['1', '2']);
  assert.deepEqual(resolveGuildIds('', ''), []);
  assert.deepEqual(resolveGuildIds(undefined, undefined), []);
});
