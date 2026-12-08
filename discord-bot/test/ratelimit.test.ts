import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allow, resetRateLimits } from '../src/ratelimit.js';

test('allows once then blocks until the interval has passed', () => {
  resetRateLimits();
  assert.equal(allow('guild:1', 3_000, 1_000), true);
  assert.equal(allow('guild:1', 3_000, 2_000), false);
  assert.equal(allow('guild:1', 3_000, 3_999), false);
  assert.equal(allow('guild:1', 3_000, 4_000), true);
});

test('keys are independent', () => {
  resetRateLimits();
  assert.equal(allow('guild:1', 1_000, 1_000), true);
  assert.equal(allow('guild:2', 1_000, 1_000), true);
  assert.equal(allow('guild:1', 1_000, 1_100), false);
  assert.equal(allow('guild:2', 1_000, 1_100), false);
});

test('a zero interval always allows', () => {
  resetRateLimits();
  assert.equal(allow('guild:1', 0, 1_000), true);
  assert.equal(allow('guild:1', 0, 1_000), true);
});
