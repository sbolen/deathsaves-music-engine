import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { startHealthServer, type HealthSnapshot } from '../src/health.js';

function snapshot(ready: boolean): HealthSnapshot {
  return {
    ready,
    gateway: ready,
    preflight: true,
    guilds: 2,
    sessions: 1,
    uptimeSeconds: 42,
    rssBytes: 123456,
    heapUsedBytes: 23456,
    catalogScenes: 76,
    catalogStingers: 49,
    sceneCache: 1,
    stingerCache: 2,
  };
}

async function close(server: ReturnType<typeof startHealthServer>): Promise<void> {
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

test('health is 503 until ready, then 200, and metrics are always available', async () => {
  let ready = false;
  const server = startHealthServer({
    port: 0,
    host: '127.0.0.1',
    snapshot: () => snapshot(ready),
  });
  await once(server, 'listening');

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;

  const starting = await fetch(`${base}/health`);
  assert.equal(starting.status, 503);
  const startingBody = (await starting.json()) as { ok: boolean; ready: boolean };
  assert.equal(startingBody.ok, false);
  assert.equal(startingBody.ready, false);

  ready = true;
  const healthy = await fetch(`${base}/health`);
  assert.equal(healthy.status, 200);
  const healthyBody = (await healthy.json()) as { ok: boolean; sessions: number };
  assert.equal(healthyBody.ok, true);
  assert.equal(healthyBody.sessions, 1);

  const metrics = await fetch(`${base}/metrics`);
  assert.equal(metrics.status, 200);
  const text = await metrics.text();
  assert.match(text, /deathsaves_bot_ready 1/);
  assert.match(text, /deathsaves_bot_guilds 2/);
  assert.match(text, /deathsaves_bot_scene_changes_total \d+/);

  const missing = await fetch(`${base}/nope`);
  assert.equal(missing.status, 404);

  await close(server);
});

test('the health JSON omits raw guild identifiers', async () => {
  const server = startHealthServer({
    port: 0,
    host: '127.0.0.1',
    snapshot: () => snapshot(true),
  });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  const response = await fetch(`http://127.0.0.1:${address.port}/health`);
  const body = (await response.json()) as Record<string, unknown>;
  assert.equal('guildId' in body, false);
  assert.equal('channelId' in body, false);

  await close(server);
});
