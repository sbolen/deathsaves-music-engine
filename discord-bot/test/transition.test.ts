import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Scene } from '../src/catalog.js';
import { transitionPolicy } from '../src/transition.js';

function scene(overrides: Partial<Scene> = {}): Scene {
  return {
    name: 'scene',
    mix: 'scene/mix.mp3',
    root_midi: 62,
    scale_intervals: [0, 2, 4, 5, 7, 9, 11],
    intensity: 0.5,
    game_state: 'explore',
    ...overrides,
  };
}

test('first scene with no predecessor uses the default fade', () => {
  assert.equal(transitionPolicy(null, scene()).fade, 4.5);
});

test('same game state gets a 3.5 second fade', () => {
  assert.equal(transitionPolicy(scene(), scene()).fade, 3.5);
});

test('an intensity jump shortens the fade', () => {
  const policy = transitionPolicy(scene({ intensity: 0.2 }), scene({ intensity: 0.9 }));
  assert.equal(policy.fade, 3.0);
  assert.equal(policy.filter, true);
});

test('a drop in intensity lengthens the fade', () => {
  assert.equal(transitionPolicy(scene({ intensity: 0.9 }), scene({ intensity: 0.2 })).fade, 6.0);
});

test('distant keys get at least 6.5 seconds', () => {
  const policy = transitionPolicy(scene({ root_midi: 60 }), scene({ root_midi: 61 }));
  assert.equal(policy.fade, 6.5);
});

test('explicit fade hints are clamped to 1.2 through 10 seconds', () => {
  assert.equal(transitionPolicy(scene(), scene({ transition: { fade_seconds: 0.2 } })).fade, 1.2);
  assert.equal(transitionPolicy(scene(), scene({ transition: { fade_seconds: 99 } })).fade, 10);
});

test('an explicit filter hint wins', () => {
  assert.equal(
    transitionPolicy(scene(), scene({ transition: { filter_sweep: false } })).filter,
    false,
  );
});
