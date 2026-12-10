import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReplayGuard } from '../src/replay.js';

test('a replay guard accepts an id once and rejects it after', () => {
  const guard = createReplayGuard();
  assert.equal(guard.remember('message-1', 1_000), true);
  assert.equal(guard.remember('message-1', 2_000), false);
  assert.equal(guard.remember('message-2', 2_000), true);
});

test('a replay guard can be created with a small limit and sweeps old ids', () => {
  const guard = createReplayGuard(2, 1_000);
  assert.equal(guard.remember('a', 0), true);
  assert.equal(guard.remember('b', 0), true);
  assert.equal(guard.remember('c', 2_000), true);
  assert.equal(guard.remember('a', 2_000), true);
});
