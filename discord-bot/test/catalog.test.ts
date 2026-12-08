import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';

const manifest = {
  scenes: [
    {
      name: 'dungeon',
      description: 'cold stone, slow breath',
      category: 'material',
      intensity: 0.5,
      root_midi: 62,
      scale_intervals: [0, 2, 4, 5, 7, 9, 11],
      mix: 'dungeon/mix.mp3',
    },
    {
      name: 'tavern',
      description: 'warm room',
      category: 'settlement',
      intensity: 0.4,
      mix: 'tavern/mix.mp3',
    },
  ],
  stingers: {
    stingers: [
      {
        name: 'nat20',
        event: 'crit',
        description: 'a natural twenty',
        duration_seconds: 2.2,
        file_mp3: 'nat20.mp3',
      },
    ],
  },
};

test('the catalog loads, resolves names, and builds audio URLs', async () => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(manifest));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  process.env.AUDIO_BASE_URL = `http://127.0.0.1:${address.port}/`;
  const catalog = await import('../src/catalog.js');
  await catalog.loadCatalog();

  assert.equal(catalog.allScenes().length, 2);
  assert.equal(catalog.allStingers().length, 1);
  assert.equal(catalog.resolveScene('Dungeon')?.name, 'dungeon');
  assert.equal(catalog.resolveScene('tavern')?.name, 'tavern');
  assert.equal(catalog.resolveStinger('Natural 20')?.name, 'nat20');
  assert.equal(catalog.resolveStinger('crit')?.name, 'nat20');
  assert.equal(catalog.autocompleteScenes('cold')[0]?.name, 'dungeon');
  assert.equal(catalog.autocompleteStingers('twenty')[0]?.name, 'nat20');

  const scene = catalog.getScene('dungeon');
  assert.ok(scene);
  assert.equal(
    catalog.sceneUrl(scene),
    `http://127.0.0.1:${address.port}/dungeon/mix.mp3`,
  );

  const stinger = catalog.getStinger('nat20');
  assert.ok(stinger);
  assert.equal(
    catalog.stingerUrl(stinger),
    `http://127.0.0.1:${address.port}/stingers/nat20.mp3`,
  );

  await new Promise<void>((resolve) => server.close(() => resolve()));
});
