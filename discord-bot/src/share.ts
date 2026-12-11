import { createHash } from 'node:crypto';

export const DEFAULT_SHARE_HOSTS = ['deathsaves.rip', 'www.deathsaves.rip'];
const TOKEN_RE = /^[A-Za-z0-9_-]{16,128}$/;
const MAX_EMBED_TEXT = 3_900;

export type ShareSession = {
  title?: string;
  scene?: string;
  recap?: string;
  fights?: Array<{ name?: string; xp?: number; rules?: string; level?: number }>;
};

export type ShareLoot = {
  name?: string;
  kind?: string;
  quantity?: number;
  valueGp?: number;
  rarity?: string;
  category?: string;
};

export type SharePayload = {
  version?: number;
  kind?: string;
  title?: string;
  exportedAt?: string;
  party?: Array<{ name?: string; level?: number; maxHp?: number }>;
  sessions?: ShareSession[];
  entities?: Array<{
    type?: string;
    name?: string;
    summary?: string;
    body?: string;
    tags?: string[];
    fields?: Record<string, string | number>;
  }>;
  loot?: ShareLoot[];
};

export class ShareError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ShareError';
    this.status = status;
  }
}

/** Accept either a DeathSaves share URL or the raw URL-safe token. */
export function extractShareToken(
  input: string,
  allowedHosts: string[] = DEFAULT_SHARE_HOSTS,
): string | null {
  const value = String(input || '').trim();
  if (!value) return null;
  if (TOKEN_RE.test(value)) return value;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase();
  if (!allowedHosts.some((allowed) => allowed.toLowerCase() === host)) return null;
  if (!/\/share(?:\.html)?$/.test(url.pathname)) return null;
  const token = new URLSearchParams(url.hash.replace(/^#/, '')).get('t') || '';
  return TOKEN_RE.test(token) ? token : null;
}

export function shareId(token: string): string {
  return createHash('sha256').update(String(token || '')).digest('hex');
}

function truncate(value: string, max: number): string {
  const text = String(value || '');
  if (text.length <= max) return text;
  const cut = text.slice(0, Math.max(0, max - 1));
  const boundary = cut.lastIndexOf(' ');
  return `${(boundary > max * 0.6 ? cut.slice(0, boundary) : cut).trimEnd()}…`;
}

export async function fetchSharePayload(
  token: string,
  options: {
    baseUrl?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  } = {},
): Promise<SharePayload> {
  const id = shareId(token);
  const base = (options.baseUrl || 'https://deathsaves.rip').replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl || fetch;
  let response: Response;
  try {
    response = await fetchImpl(`${base}/api/share/${id}`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(options.timeoutMs ?? 8_000),
    });
  } catch (error) {
    throw new ShareError('Could not reach the share link. Try again in a moment.');
  }
  if (response.status === 404) {
    throw new ShareError('That share link is missing or was revoked.', 404);
  }
  if (!response.ok) {
    throw new ShareError('That share link could not be read.', response.status);
  }
  let data: { share?: { payload?: SharePayload } } | null = null;
  try {
    data = (await response.json()) as { share?: { payload?: SharePayload } };
  } catch {
    data = null;
  }
  const payload = data?.share?.payload;
  if (!payload || payload.kind !== 'campaign-player') {
    throw new ShareError('That is not a DeathSaves player share link.');
  }
  return payload;
}

export function recapText(payload: SharePayload, maxSessions = 3): string {
  const sessions = Array.isArray(payload.sessions) ? payload.sessions : [];
  if (sessions.length === 0) return 'No played sessions have been shared yet.';
  const chunks = sessions.slice(0, Math.max(1, maxSessions)).map((session) => {
    const bits: string[] = [];
    if (session.scene) bits.push(session.scene);
    const fights = Array.isArray(session.fights) ? session.fights.length : 0;
    if (fights) bits.push(`${fights} fight${fights === 1 ? '' : 's'}`);
    const recap = String(session.recap || '').trim();
    return [
      `**${session.title || 'Untitled session'}**${bits.length ? ` — ${bits.join(' · ')}` : ''}`,
      recap ? truncate(recap, 700) : '_No recap text yet._',
    ].join('\n');
  });
  if (sessions.length > maxSessions) {
    chunks.push(`_…and ${sessions.length - maxSessions} more in the share link._`);
  }
  return truncate(chunks.join('\n\n'), MAX_EMBED_TEXT);
}

export function partyText(payload: SharePayload): string {
  const party = Array.isArray(payload.party) ? payload.party : [];
  if (!party.length) return '';
  return truncate(
    party
      .map((member) => {
        const bits: string[] = [];
        if (member.level) bits.push(`level ${member.level}`);
        if (member.maxHp) bits.push(`${member.maxHp} HP`);
        return `${member.name || 'Unnamed'}${bits.length ? ` — ${bits.join(' · ')}` : ''}`;
      })
      .join('\n'),
    1_000,
  );
}

export function lootText(payload: SharePayload): string {
  const loot = Array.isArray(payload.loot) ? payload.loot : [];
  if (!loot.length) return 'No claimed loot on this share link.';
  const groups = new Map<string, ShareLoot[]>();
  for (const entry of loot) {
    const kind = String(entry.kind || 'item');
    const list = groups.get(kind) ?? [];
    list.push(entry);
    groups.set(kind, list);
  }
  const labels: Record<string, string> = {
    coins: 'Coins',
    valuable: 'Valuables',
    item: 'Items',
  };
  const sections = Array.from(groups, ([kind, entries]) => {
    const lines = entries.map((entry) => {
      const bits = [
        entry.rarity,
        entry.category,
        entry.quantity && entry.quantity > 1 ? `×${entry.quantity}` : '',
        entry.valueGp ? `${Number(entry.valueGp).toLocaleString('en-US')} gp` : '',
      ].filter(Boolean);
      return `- ${entry.name || 'Item'}${bits.length ? ` — ${bits.join(' · ')}` : ''}`;
    });
    return `**${labels[kind] || 'Loot'}**\n${lines.join('\n')}`;
  });
  return truncate(sections.join('\n\n'), MAX_EMBED_TEXT);
}
