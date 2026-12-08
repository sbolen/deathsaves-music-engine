import { test } from 'node:test';
import assert from 'node:assert/strict';

test('the logger hashes guild and channel IDs by default', async () => {
  process.env.LOG_LEVEL = 'info';
  delete process.env.LOG_HASH_IDS;

  const { log } = await import('../src/logger.js');
  const lines: string[] = [];
  const original = console.log;
  console.log = (line?: unknown) => {
    lines.push(String(line));
  };
  try {
    log('info', 'test line', { guildId: '1234567890', channelId: '0987654321', scene: 'dungeon' });
  } finally {
    console.log = original;
  }

  assert.equal(lines.length, 1);
  const parsed = JSON.parse(lines[0]) as Record<string, unknown>;
  assert.equal(parsed.guildId, undefined);
  assert.equal(parsed.channelId, undefined);
  assert.match(String(parsed.guild), /^[0-9a-f]{10}$/);
  assert.match(String(parsed.channel), /^[0-9a-f]{10}$/);
  assert.equal(parsed.scene, 'dungeon');
  assert.equal(parsed.msg, 'test line');
});
