#!/usr/bin/env node
/* Scaffolds a post with the frontmatter the schema expects.
 *
 *   npm run new -- "Why the loop has no seam" --category Craft
 *   npm run new -- "Session report" --category Table --scene tavern --publish
 *   npm run new -- "Backdated note" --date "2026-12-07 09:30"
 *
 * The publish time is US Central (`America/Chicago`), and drafts are the
 * default; --publish flips draft to false.
 */
import { existsSync, writeFileSync } from 'node:fs';

const CATEGORIES = ['General', 'Devlog', 'Craft', 'Releases', 'Table'];

const args = process.argv.slice(2);
const options = {};
let title = '';

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg.startsWith('--')) {
    const key = arg.slice(2);
    const next = args[i + 1];
    if (next && !next.startsWith('--')) {
      options[key] = next;
      i += 1;
    } else {
      options[key] = true;
    }
  } else {
    title = title ? `${title} ${arg}` : arg;
  }
}

if (!title) {
  console.error('Usage: npm run new -- "Post title" [--category Craft] [--scene dungeon] [--date "2026-12-07 09:30"] [--publish]');
  process.exit(1);
}

const category = options.category ?? 'Devlog';
if (!CATEGORIES.includes(category)) {
  console.error(`Unknown category ${category}. Use one of: ${CATEGORIES.join(', ')}`);
  process.exit(1);
}

const slug = title
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '')
  .slice(0, 80);

/* The site renders US Central, so the default publish time should be the
 * wall clock in St. Louis, not UTC or the machine's local timezone. */
function nowInCentral() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const value = (type) => parts.find((part) => part.type === type)?.value;
  const day = `${value('year')}-${value('month')}-${value('day')}`;
  return `${day} ${value('hour')}:${value('minute')}`;
}

const date = String(options.date ?? nowInCentral()).replace('T', ' ').trim();
if (!/^\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2})?$/.test(date)) {
  console.error(
    `Date must be YYYY-MM-DD or "YYYY-MM-DD HH:MM" in US Central time, got ${date}`,
  );
  process.exit(1);
}

const target = new URL(`../src/content/blog/${slug}.md`, import.meta.url);
if (existsSync(target)) {
  console.error(`${slug}.md already exists.`);
  process.exit(1);
}

const frontmatter = [
  '---',
  `title: ${JSON.stringify(title)}`,
  'description: "One sentence for the index, meta, and RSS. Replace before publishing."',
  `pubDate: ${JSON.stringify(date)}`,
  `category: ${category}`,
  ...(options.scene ? [`scene: ${options.scene}`] : []),
  `draft: ${options.publish ? 'false' : 'true'}`,
  '---',
  '',
  'Open with the thing the reader came for.',
  '',
].join('\n');

writeFileSync(target, frontmatter, { flag: 'wx' });
console.log(`Created src/content/blog/${slug}.md`);
console.log('Draft posts render in dev and are excluded from the production build.');
