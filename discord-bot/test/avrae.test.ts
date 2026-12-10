import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hasBridgePermission,
  normalizeProof,
  parseBridgeCommand,
  parseBridgeMessage,
  parseSignatureResponse,
  proofMatches,
  type BridgeMember,
} from '../src/avrae.js';

const BOT_ID = '261302296103747584';
const SIGNATURE = 'abc123+/=.def456+/=';

test('parseBridgeMessage accepts a signed mention from Avrae', () => {
  const parsed = parseBridgeMessage(
    `<@${BOT_ID}> ds1 ${SIGNATURE} stinger nat20`,
    BOT_ID,
  );
  assert.ok(parsed);
  assert.equal(parsed.signature, SIGNATURE);
  assert.equal(parsed.commandText, 'stinger nat20');
});

test('parseBridgeMessage accepts the nickname mention form and whitespace', () => {
  const parsed = parseBridgeMessage(
    `   <@!${BOT_ID}>   ds1 ${SIGNATURE}   scene boss_lair   `,
    BOT_ID,
  );
  assert.ok(parsed);
  assert.equal(parsed.commandText, 'scene boss_lair');
});

test('parseBridgeMessage accepts the !echo display-name prefix', () => {
  const parsed = parseBridgeMessage(
    `Stephen: <@${BOT_ID}> ds1 ${SIGNATURE} ping`,
    BOT_ID,
  );
  assert.ok(parsed);
  assert.equal(parsed.commandText, 'ping');
});

test('parseBridgeMessage rejects the wrong bot, a missing signature, and junk', () => {
  assert.equal(
    parseBridgeMessage(`<@999> ds1 ${SIGNATURE} stinger nat20`, BOT_ID),
    null,
  );
  assert.equal(parseBridgeMessage(`<@${BOT_ID}> ds1 stinger nat20`, BOT_ID), null);
  assert.equal(parseBridgeMessage(`<@${BOT_ID}> ds1 not-a-signature stinger nat20`, BOT_ID), null);
  assert.equal(parseBridgeMessage('hello', BOT_ID), null);
});

test('parseBridgeCommand maps the small command vocabulary', () => {
  assert.deepEqual(parseBridgeCommand('scene boss_lair'), {
    kind: 'scene',
    name: 'boss_lair',
  });
  assert.deepEqual(parseBridgeCommand('STINGER NAT20'), {
    kind: 'stinger',
    name: 'nat20',
  });
  assert.deepEqual(parseBridgeCommand('stop'), { kind: 'stop' });
  assert.deepEqual(parseBridgeCommand('now'), { kind: 'now' });
  assert.deepEqual(parseBridgeCommand('ping'), { kind: 'ping' });
  assert.deepEqual(parseBridgeCommand('sync {"r":1,"c":"Goblin"}'), {
    kind: 'sync',
    payload: '{"r":1,"c":"Goblin"}',
  });
});

test('parseBridgeCommand tolerates quoted arguments from Avrae aliases', () => {
  assert.deepEqual(parseBridgeCommand('"scene combat"'), {
    kind: 'scene',
    name: 'combat',
  });
  assert.deepEqual(parseBridgeCommand('"scene" "boss_lair"'), {
    kind: 'scene',
    name: 'boss_lair',
  });
  assert.deepEqual(parseBridgeCommand("'stinger' 'nat20'"), {
    kind: 'stinger',
    name: 'nat20',
  });
});

test('parseBridgeCommand rejects malformed commands', () => {
  assert.equal(parseBridgeCommand(''), null);
  assert.equal(parseBridgeCommand('scene'), null);
  assert.equal(parseBridgeCommand('scene boss_lair extra'), null);
  assert.equal(parseBridgeCommand('scene ../etc/passwd'), null);
  assert.equal(parseBridgeCommand('stinger nat-20'), null);
  assert.equal(parseBridgeCommand('stop now'), null);
  assert.equal(parseBridgeCommand('play nat20'), null);
  assert.equal(parseBridgeCommand('sync'), null);
});

test('normalizeProof accepts seconds or milliseconds and numeric IDs', () => {
  const seconds = normalizeProof({
    message_id: 123,
    channel_id: '456',
    author_id: 789,
    guild_id: '111',
    timestamp: 1_700_000_000.5,
    scope: 'SERVER_ALIAS',
  });
  assert.ok(seconds);
  assert.equal(seconds.messageId, '123');
  assert.equal(seconds.channelId, '456');
  assert.equal(seconds.authorId, '789');
  assert.equal(seconds.guildId, '111');
  assert.equal(seconds.timestampMs, 1_700_000_000_500);

  const millis = normalizeProof({
    message_id: '1',
    channel_id: '2',
    author_id: '3',
    guild_id: '4',
    timestamp: 1_700_000_000_500,
  });
  assert.ok(millis);
  assert.equal(millis.timestampMs, 1_700_000_000_500);
});

test('normalizeProof rejects incomplete or impossible proofs', () => {
  assert.equal(normalizeProof({}), null);
  assert.equal(
    normalizeProof({
      message_id: '1',
      channel_id: '2',
      author_id: '3',
      guild_id: '4',
      timestamp: 0,
    }),
    null,
  );
});

test('parseSignatureResponse unwraps data and preserves large IDs exactly', () => {
  const proof = parseSignatureResponse(
    '{"success":true,"data":{"message_id":1580612418722205952,' +
      '"channel_id":1580611661507727475,"author_id":660927418248200194,' +
      '"timestamp":1796917766.982,"scope":"SERVER_ALIAS","user_data":0,' +
      '"workshop_collection_id":null}}',
  );
  assert.ok(proof);
  assert.equal(proof.messageId, '1580612418722205952');
  assert.equal(proof.channelId, '1580611661507727475');
  assert.equal(proof.authorId, '660927418248200194');
  assert.equal(proof.guildId, null);
  assert.equal(proof.scope, 'SERVER_ALIAS');
  assert.equal(proof.timestampMs, 1_796_917_766_982);
});

test('parseSignatureResponse rejects an error body', () => {
  assert.equal(
    parseSignatureResponse('{"success":false,"error":"invalid format"}'),
    null,
  );
  assert.equal(parseSignatureResponse('not json'), null);
});

test('proofMatches checks the guild, channel, age, and scope', () => {
  const proof = normalizeProof({
    message_id: '1',
    channel_id: '2',
    author_id: '3',
    guild_id: '4',
    timestamp: 1_700_000_000,
    scope: 'SERVER_ALIAS',
  });
  assert.ok(proof);

  const context = { guildId: '4', channelId: '2' };
  assert.equal(proofMatches(proof, context, 60_000, 1_700_000_030_000), true);
  assert.equal(
    proofMatches({ ...proof, guildId: null }, context, 60_000, 1_700_000_030_000),
    true,
  );
  assert.equal(proofMatches(proof, { ...context, guildId: '5' }, 60_000, 1_700_000_030_000), false);
  assert.equal(proofMatches(proof, { ...context, channelId: '5' }, 60_000, 1_700_000_030_000), false);
  assert.equal(proofMatches(proof, context, 60_000, 1_700_000_090_000), false);
  assert.equal(proofMatches(proof, context, 60_000, 1_699_999_000_000), false);

  const commandTest = normalizeProof({
    message_id: '1',
    channel_id: '2',
    author_id: '3',
    guild_id: '4',
    timestamp: 1_700_000_000,
    scope: 'COMMAND_TEST',
  });
  assert.ok(commandTest);
  assert.equal(proofMatches(commandTest, context, 60_000, 1_700_000_030_000), false);
});

function member(manageGuild: boolean, roles: string[]): BridgeMember {
  const cache = new Map(roles.map((name, index) => [String(index), { name }]));
  return {
    permissions: { has: () => manageGuild },
    roles: { cache: { values: () => cache.values() } },
  };
}

test('authorization accepts Manage Server or a configured DJ role', () => {
  assert.equal(hasBridgePermission(member(true, []), ['DJ']), true);
  assert.equal(hasBridgePermission(member(false, ['Player', 'DJ']), ['DJ']), true);
  assert.equal(hasBridgePermission(member(false, ['Player']), ['DJ']), false);
  assert.equal(hasBridgePermission(member(false, ['dj']), ['DJ']), true);
});
