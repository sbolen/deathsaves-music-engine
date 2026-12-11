import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ShareError,
  extractShareToken,
  fetchSharePayload,
  lootText,
  partyText,
  recapText,
  shareId,
} from '../src/share.js';

const payload = {
  version: 1,
  kind: 'campaign-player',
  title: 'The Drowned Vault',
  exportedAt: '2026-12-11',
  party: [
    { name: 'Sera', level: 5, maxHp: 32 },
    { name: 'Bram', level: 5, maxHp: 44 },
  ],
  sessions: [
    {
      title: 'The Gate',
      scene: 'Dungeon',
      recap: 'We opened the door and the water came through.',
      fights: [{ name: 'Ghouls', xp: 450 }],
    },
    {
      title: 'The Vault',
      scene: 'Temple',
      recap: 'The ledger was already gone.',
      fights: [],
    },
  ],
  entities: [],
  loot: [
    { name: 'Silver key', kind: 'item', quantity: 1, rarity: 'uncommon' },
    { name: 'Gold cup', kind: 'valuable', quantity: 2, valueGp: 25 },
  ],
};

test('share links and token strings both parse', () => {
  const token = 'AtiyVW6HHjQpoCFV3yHojbZXaL86D7uN';
  assert.equal(extractShareToken(token), token);
  assert.equal(
    extractShareToken(`https://deathsaves.rip/share.html#t=${token}`),
    token,
  );
  assert.equal(
    extractShareToken(`https://www.deathsaves.rip/share#t=${token}`),
    token,
  );
});

test('foreign hosts and malformed links are rejected', () => {
  const token = 'AtiyVW6HHjQpoCFV3yHojbZXaL86D7uN';
  assert.equal(extractShareToken(`https://evil.example/share.html#t=${token}`), null);
  assert.equal(extractShareToken('https://deathsaves.rip/toolkit.html#t=x'), null);
  assert.equal(extractShareToken('not a link'), null);
  assert.equal(extractShareToken(''), null);
});

test('share ids are deterministic SHA-256 hex', () => {
  const token = 'AtiyVW6HHjQpoCFV3yHojbZXaL86D7uN';
  assert.equal(shareId(token), shareId(token));
  assert.match(shareId(token), /^[a-f0-9]{64}$/);
  assert.notEqual(shareId(token), token);
});

test('recap and party text are readable and bounded', () => {
  const recap = recapText(payload, 1);
  assert.match(recap, /The Gate/);
  assert.match(recap, /We opened the door/);
  assert.match(recap, /and 1 more/);
  assert.ok(recap.length <= 3_900);

  const party = partyText(payload);
  assert.match(party, /Sera — level 5 · 32 HP/);
  assert.match(party, /Bram/);
  assert.ok(party.length <= 1_000);
});

test('loot text groups claimed loot', () => {
  const text = lootText(payload);
  assert.match(text, /Silver key/);
  assert.match(text, /Gold cup/);
  assert.match(text, /×2/);
  assert.match(text, /25 gp/);
  assert.equal(lootText({ ...payload, loot: [] }), 'No claimed loot on this share link.');
});

test('fetchSharePayload hashes the token and reads the player-safe payload', async () => {
  const token = 'AtiyVW6HHjQpoCFV3yHojbZXaL86D7uN';
  const calls: string[] = [];
  const fetchImpl = (async (url: string | URL | Request) => {
    calls.push(String(url));
    return new Response(JSON.stringify({ share: { payload } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  const result = await fetchSharePayload(token, {
    baseUrl: 'https://deathsaves.rip',
    fetchImpl,
  });
  assert.equal(result.title, 'The Drowned Vault');
  assert.deepEqual(calls, [`https://deathsaves.rip/api/share/${shareId(token)}`]);
});

test('fetchSharePayload rejects missing and non-player payloads', async () => {
  const token = 'AtiyVW6HHjQpoCFV3yHojbZXaL86D7uN';
  const missing = (async () =>
    new Response(JSON.stringify({ error: 'gone' }), { status: 404 })) as typeof fetch;
  await assert.rejects(
    fetchSharePayload(token, { fetchImpl: missing }),
    (error: unknown) => error instanceof ShareError && error.status === 404,
  );

  const wrong = (async () =>
    new Response(JSON.stringify({ share: { payload: { kind: 'campaign' } } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })) as typeof fetch;
  await assert.rejects(
    fetchSharePayload(token, { fetchImpl: wrong }),
    (error: unknown) => error instanceof ShareError,
  );
});
