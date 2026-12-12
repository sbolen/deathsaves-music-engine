#!/usr/bin/env node
/* Populates blog/.dev-public with the site's shared chrome, fonts, and images,
 * so `astro dev` can serve /styles.css and /theme.js at the root. The
 * production build uses blog/public instead and never copies these into
 * dist/blog. Run automatically by the `predev` npm script.
 */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';

const site = new URL('../../site/', import.meta.url);
const out = new URL('../.dev-public/', import.meta.url);

const FILES = [
  'styles.css',
  'mini-player.css',
  'theme.js',
  'nav.js',
  'table-state.js',
  'mini-player.js',
  'site-play.js',
  'support.js',
  'favicon.svg',
];

const DIRS = ['fonts', 'images'];

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

for (const file of FILES) {
  const source = new URL(file, site);
  if (existsSync(source)) cpSync(source, new URL(file, out));
}

for (const dir of DIRS) {
  const source = new URL(`${dir}/`, site);
  if (existsSync(source)) cpSync(source, new URL(`${dir}/`, out), { recursive: true });
}

// Blog-only assets live under blog/public for the production build; mirror
// them into .dev-public so `astro dev` serves the same image URLs.
const publicDir = new URL('../public/', import.meta.url);
if (existsSync(publicDir)) cpSync(publicDir, out, { recursive: true });

console.log('Synced shared site assets into blog/.dev-public/');
