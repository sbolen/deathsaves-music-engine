#!/usr/bin/env node
/* Posts new DeathSaves.rip blog entries to Bluesky.
 *
 *   node blog/scripts/bsky-syndicate.mjs --dry-run
 *   node blog/scripts/bsky-syndicate.mjs --seed
 *   node blog/scripts/bsky-syndicate.mjs --post-latest
 *   node blog/scripts/bsky-syndicate.mjs
 *
 * The live RSS feed is the source of truth: it only lists posts that are
 * deployed and not drafts, so a link can never 404. Every URL that gets posted
 * is recorded in a state file, and the record is written only after the post
 * succeeds, so a failed run retries instead of skipping.
 *
 * Posted format:
 *   [Title] - [Description]
 *   🔗: [URL]
 *
 * The app password is read from BSKY_PASSWORD_FILE, or
 * ~/.config/bsky/app-password by default. It is never printed.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const FEED_URL = process.env.BSKY_FEED_URL || 'https://deathsaves.rip/blog/rss.xml';
const HANDLE = process.env.BSKY_HANDLE || 'deathsaves.rip';
const PDS = process.env.BSKY_PDS || 'https://magic.us-west.host.bsky.network';
const PW_FILE = process.env.BSKY_PASSWORD_FILE || join(homedir(), '.config/bsky/app-password');
const STATE_DIR = join(homedir(), '.local/state/deathsaves-bsky');
const STATE_PATH = join(STATE_DIR, 'state.json');
const LOG_PATH = join(STATE_DIR, 'syndicate.log');

// Bluesky counts graphemes, not bytes or code units.
const LIMIT = 300;
const SEP = ' - ';
const TAIL = (url) => `\n🔗: ${url}`;

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has('--dry-run');
const SEED = args.has('--seed');
const POST_LATEST = args.has('--post-latest');
const ALLOW_BULK = args.has('--allow-bulk');

/* Guard against a lost state file dumping the whole archive in one run. */
const MAX_PER_RUN = 3;

const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
export const graphemes = (text) => Array.from(segmenter.segment(text), (part) => part.segment);
export const graphemeLength = (text) => graphemes(text).length;

/* RSS descriptions are escaped text, sometimes with numeric entities. */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(text) {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X'
        ? parseInt(body.slice(2), 16)
        : parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[body.toLowerCase()] ?? match;
  });
}

export function tidy(text) {
  return decode(text).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

function xmlTag(block, tag) {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  if (!match) return '';
  const value = match[1];
  const cdata = value.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  return cdata ? cdata[1] : value;
}

async function fetchFeed() {
  const response = await fetch(FEED_URL, { headers: { 'user-agent': 'deathsaves-bsky-syndicate/1.0' } });
  if (!response.ok) throw new Error(`feed returned ${response.status}`);
  const xml = await response.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map((match) => {
    const block = match[1];
    return {
      title: tidy(xmlTag(block, 'title')),
      url: tidy(xmlTag(block, 'link')),
      description: tidy(xmlTag(block, 'description')),
      pubDate: tidy(xmlTag(block, 'pubDate')),
    };
  }).filter((item) => item.title && item.url);
  if (items.length === 0) throw new Error('feed parsed to zero items');
  return items;
}

/* Fits the post inside 300 graphemes, trimming the description and keeping the
 * title and the link intact. */
export function buildText({ title, description, url }) {
  const tail = TAIL(url);
  const whole = `${title}${SEP}${description}${tail}`;
  if (graphemeLength(whole) <= LIMIT) return whole;

  const budget = LIMIT - graphemeLength(tail) - 1;
  if (budget < 8) throw new Error(`link leaves no room for text: ${url}`);

  const head = graphemes(`${title}${SEP}${description}`);
  let cut = head.slice(0, budget).join('');
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace > budget * 0.6) cut = cut.slice(0, lastSpace);
  return `${cut.replace(/[\s.\-–—]+$/u, '')}…${tail}`;
}

/* A link facet needs byte offsets, so the 🔗 emoji ahead of the URL matters. */
export function buildFacets(text, url) {
  const index = text.lastIndexOf(url);
  if (index < 0) return [];
  const byteStart = Buffer.byteLength(text.slice(0, index), 'utf8');
  const byteEnd = byteStart + Buffer.byteLength(url, 'utf8');
  return [{
    index: { byteStart, byteEnd },
    features: [{ $type: 'app.bsky.richtext.facet#link', uri: url }],
  }];
}

function readPassword() {
  if (!existsSync(PW_FILE)) throw new Error(`app password not found at ${PW_FILE}`);
  const password = readFileSync(PW_FILE, 'utf8').trim();
  if (!password) throw new Error(`app password file is empty: ${PW_FILE}`);
  return password;
}

function loadState() {
  if (!existsSync(STATE_PATH)) return { version: 1, posted: {} };
  const state = JSON.parse(readFileSync(STATE_PATH, 'utf8'));
  if (!state.posted) state.posted = {};
  return state;
}

/* Write via temp file + rename so an interrupted run cannot corrupt state. */
function saveState(state) {
  mkdirSync(dirname(STATE_PATH), { recursive: true });
  const temp = `${STATE_PATH}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(temp, STATE_PATH);
}

function log(line) {
  const stamp = new Date().toISOString();
  console.log(line);
  try {
    mkdirSync(STATE_DIR, { recursive: true });
    writeFileSync(LOG_PATH, `${stamp} ${line}\n`, { flag: 'a' });
  } catch {
    // Logging is best-effort; never fail a run over it.
  }
}

async function xrpc(method, body, token) {
  const response = await fetch(`${PDS}/xrpc/${method}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`${method} ${response.status}: ${payload.message || payload.error || 'unknown'}`);
  }
  return payload;
}

async function createSession() {
  const session = await xrpc('com.atproto.server.createSession', {
    identifier: HANDLE,
    password: readPassword(),
  });
  return session;
}

async function publish(session, item) {
  const text = buildText(item);
  const record = {
    $type: 'app.bsky.feed.post',
    text,
    langs: ['en'],
    facets: buildFacets(text, item.url),
    createdAt: new Date().toISOString(),
  };
  const result = await xrpc('com.atproto.repo.createRecord', {
    repo: session.did,
    collection: 'app.bsky.feed.post',
    record,
  }, session.accessJwt);
  return { result, text };
}

const stamp = (item) => ({
  uri: null, cid: null, at: new Date().toISOString(),
  title: item.title, url: item.url,
});

async function main() {
  const items = await fetchFeed();
  const state = loadState();

  if (SEED) {
    for (const item of items) {
      if (!state.posted[item.url]) state.posted[item.url] = stamp(item);
    }
    saveState(state);
    log(`seeded ${items.length} posts; nothing was published`);
    return;
  }

  const unseen = items.filter((item) => !state.posted[item.url]).reverse();

  if (POST_LATEST && unseen.length === 0) {
    log('no unseen posts to publish');
    return;
  }

  // With --post-latest, everything unseen except the newest is marked as seen.
  if (POST_LATEST) {
    for (const item of unseen.slice(0, -1)) {
      state.posted[item.url] = stamp(item);
    }
  }

  const queue = POST_LATEST ? unseen.slice(-1) : unseen;
  if (queue.length === 0) {
    log('no new posts');
    return;
  }
  if (!DRY_RUN && !ALLOW_BULK && queue.length > MAX_PER_RUN) {
    log(`refusing to post ${queue.length} at once (limit ${MAX_PER_RUN}); `
      + 'state may have been lost. Re-run with --allow-bulk if this is intended.');
    process.exitCode = 1;
    return;
  }

  let session = null;
  if (!DRY_RUN) session = await createSession();

  for (const item of queue) {
    const preview = buildText(item);
    if (graphemeLength(preview) > LIMIT) {
      throw new Error(`post exceeds ${LIMIT} graphemes (${graphemeLength(preview)}): ${item.url}`);
    }
    if (DRY_RUN) {
      log(`[dry-run] would post (${graphemeLength(preview)} graphemes):\n${preview}\n`);
      continue;
    }
    try {
      const { result } = await publish(session, item);
      state.posted[item.url] = {
        uri: result.uri, cid: result.cid, at: new Date().toISOString(),
        title: item.title, url: item.url,
      };
      saveState(state);
      log(`posted ${item.url} -> ${result.uri}`);
    } catch (error) {
      if (/ExpiredToken|InvalidToken|AuthMissing|Authentication/i.test(error.message)) {
        // Refresh once, then give up rather than spin.
        session = await createSession();
        const { result } = await publish(session, item);
        state.posted[item.url] = {
          uri: result.uri, cid: result.cid, at: new Date().toISOString(),
          title: item.title, url: item.url,
        };
        saveState(state);
        log(`posted ${item.url} -> ${result.uri} (after re-auth)`);
      } else {
        log(`FAILED ${item.url}: ${error.message}`);
        process.exitCode = 1;
        return;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    log(`ERROR ${error.message}`);
    process.exitCode = 1;
  });
}
