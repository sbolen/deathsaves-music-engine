/**
 * DeathSaves.rip → Bluesky syndication.
 *
 * The deployed RSS feed is the source of truth: it lists only posts that are
 * live and not drafts, so an announced link can never 404. Every URL that has
 * been announced is recorded in KV, so a run never repeats itself.
 *
 * Posted format:
 *   [Title] - [Description]
 *   🔗: [URL]
 *
 * A cron trigger runs the check. The fetch handler is read-only: it reports
 * feed health and what is pending, so the deployment can be inspected without
 * publishing anything.
 */

const MAX_PER_RUN = 3; // guards against a wiped KV dumping the whole archive
const LIMIT = 300; // Bluesky counts graphemes
const SEP = ' - ';
const tail = (url) => `\n🔗: ${url}`;
const seenKey = (url) => `seen:${url}`;
const LAST_RUN_KEY = 'meta:lastRun';
const HEARTBEAT_MS = 60 * 60 * 1000; // refresh meta:lastRun at most hourly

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

function tidy(text) {
  return decode(text).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

function xmlTag(block, tag) {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  if (!match) return '';
  const cdata = match[1].match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  return cdata ? cdata[1] : match[1];
}

/* Intl.Segmenter gives true grapheme clusters; code points are a conservative
 * fallback that can only truncate earlier, never overflow. */
let segmenter;
function graphemes(text) {
  if (segmenter === undefined) {
    try {
      segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
    } catch {
      segmenter = null;
    }
  }
  return segmenter ? [...segmenter.segment(text)].map((part) => part.segment) : [...text];
}

const graphemeLength = (text) => graphemes(text).length;

export function buildText({ title, description, url }) {
  const link = tail(url);
  const whole = `${title}${SEP}${description}${link}`;
  if (graphemeLength(whole) <= LIMIT) return whole;

  const budget = LIMIT - graphemeLength(link) - 1;
  if (budget < 8) throw new Error(`link leaves no room for text: ${url}`);

  let cut = graphemes(`${title}${SEP}${description}`).slice(0, budget).join('');
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace > budget * 0.6) cut = cut.slice(0, lastSpace);
  return `${cut.replace(/[\s.\-–—]+$/u, '')}…${link}`;
}

export function buildFacets(text, url) {
  const index = text.lastIndexOf(url);
  if (index < 0) return [];
  const byteStart = new TextEncoder().encode(text.slice(0, index)).length;
  return [{
    index: { byteStart, byteEnd: byteStart + new TextEncoder().encode(url).length },
    features: [{ $type: 'app.bsky.richtext.facet#link', uri: url }],
  }];
}

export async function fetchFeed(feedUrl) {
  /* A unique query string keeps a cached copy of the feed from hiding a new
   * post for the length of its Cache-Control window. */
  const request = new URL(feedUrl);
  request.searchParams.set('t', String(Date.now()));
  const response = await fetch(request.toString(), {
    headers: { 'user-agent': 'deathsaves-bsky-syndicate/2.0' },
  });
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

async function xrpc(env, method, body, token) {
  const response = await fetch(`${env.BSKY_PDS}/xrpc/${method}`, {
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

async function createSession(env) {
  if (!env.BSKY_APP_PASSWORD) throw new Error('BSKY_APP_PASSWORD secret is not set');
  return xrpc(env, 'com.atproto.server.createSession', {
    identifier: env.BSKY_HANDLE,
    password: env.BSKY_APP_PASSWORD,
  });
}

async function announce(env, session, item) {
  const text = buildText(item);
  const result = await xrpc(env, 'com.atproto.repo.createRecord', {
    repo: session.did,
    collection: 'app.bsky.feed.post',
    record: {
      $type: 'app.bsky.feed.post',
      text,
      langs: ['en'],
      facets: buildFacets(text, item.url),
      createdAt: new Date().toISOString(),
    },
  }, session.accessJwt);
  return result;
}

async function pending(env, items) {
  const checks = await Promise.all(items.map(async (item) => ({
    item,
    seen: await env.STATE.get(seenKey(item.url)),
  })));
  return checks.filter((check) => !check.seen).map((check) => check.item);
}

/* Writes are the scarce KV resource: the free plan allows 1,000 a day, and a
 * quiet blog must not spend one on every tick. The heartbeat refreshes
 * meta:lastRun at most once an hour; a run that actually posts always records
 * itself unconditionally below. */
async function stampLastRun(env, value) {
  let previous = null;
  try {
    previous = JSON.parse(await env.STATE.get(LAST_RUN_KEY));
  } catch {
    // unreadable state: fall through and rewrite it
  }
  const at = previous ? Date.parse(previous.at) : NaN;
  if (Number.isFinite(at) && Date.now() - at < HEARTBEAT_MS) return;
  await env.STATE.put(LAST_RUN_KEY, JSON.stringify(value));
}

async function run(env) {
  const dryRun = env.DRY_RUN === 'true';
  const items = await fetchFeed(env.FEED_URL);
  // RSS is newest-first; publish in the order the posts were written.
  const unseen = (await pending(env, items)).reverse();

  if (unseen.length === 0) {
    console.log(JSON.stringify({ message: 'no new posts', items: items.length }));
    await stampLastRun(env, { at: new Date().toISOString(), posted: 0, dryRun });
    return { posted: 0, unseen: 0, items: items.length };
  }

  if (!dryRun && unseen.length > MAX_PER_RUN) {
    console.error(JSON.stringify({
      message: 'refusing to post in bulk; state may have been lost',
      unseen: unseen.length, limit: MAX_PER_RUN,
    }));
    throw new Error(`refusing to post ${unseen.length} at once (limit ${MAX_PER_RUN})`);
  }

  const queue = dryRun ? unseen : unseen.slice(0, MAX_PER_RUN);
  const session = dryRun ? null : await createSession(env);
  const posted = [];

  for (const item of queue) {
    const text = buildText(item);
    if (graphemeLength(text) > LIMIT) {
      throw new Error(`post exceeds ${LIMIT} graphemes (${graphemeLength(text)}): ${item.url}`);
    }
    if (dryRun) {
      console.log(JSON.stringify({ message: 'dry run', url: item.url, text }));
      continue;
    }
    const result = await announce(env, session, item);
    await env.STATE.put(seenKey(item.url), JSON.stringify({
      uri: result.uri, cid: result.cid, at: new Date().toISOString(), title: item.title,
    }));
    console.log(JSON.stringify({ message: 'posted', url: item.url, uri: result.uri }));
    posted.push(item.url);
  }

  await env.STATE.put(LAST_RUN_KEY, JSON.stringify({
    at: new Date().toISOString(), posted: posted.length, dryRun, urls: posted,
  }));
  return { posted: posted.length, unseen: unseen.length, items: items.length };
}

export default {
  async scheduled(controller, env, ctx) {
    await run(env);
  },

  /* Read-only. Never publishes: it exists so a deployment can be checked
   * without waiting for the next cron tick. */
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/') return new Response('not found\n', { status: 404 });
    if (request.method !== 'GET') return new Response('method not allowed\n', { status: 405 });

    try {
      const items = await fetchFeed(env.FEED_URL);
      const unseen = await pending(env, items);
      const lastRun = await env.STATE.get(LAST_RUN_KEY);
      const body = {
        ok: true,
        feedItems: items.length,
        tracked: items.length - unseen.length,
        unseen: unseen.map((item) => item.url),
        lastRun: lastRun ? JSON.parse(lastRun) : null,
      };
      if (url.searchParams.get('dry') === '1') {
        body.previews = unseen.map((item) => buildText(item));
      }
      /* Proves the stored app password can still mint a session. Tokens are
       * deliberately not returned. */
      if (url.searchParams.get('auth') === '1') {
        const session = await createSession(env);
        body.auth = { ok: true, did: session.did, handle: session.handle, active: session.active };
      }
      return Response.json(body);
    } catch (error) {
      console.error(JSON.stringify({ message: 'status check failed', error: String(error) }));
      return Response.json({ ok: false, error: String(error) }, { status: 500 });
    }
  },
};
