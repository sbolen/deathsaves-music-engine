#!/usr/bin/env node
/* Picks a scene for a post's `scene:` frontmatter.
 *
 *   npm run scene
 *
 * Scenes are the audio bed the post is "written to", and the end-of-post chip
 * plays it. Dungeon is the safe default and that is exactly why it should not
 * be the default: consecutive posts sharing one bed reads as an oversight.
 *
 * This picks at random from the full manifest, never the scene used by the most
 * recent published post. Use it as a starting suggestion, not a rule — if a
 * scene obviously fights the piece, roll again.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const blog = join(here, '..');
const manifest = JSON.parse(readFileSync(join(blog, '..', 'site/audio/manifest.json'), 'utf8'));
const contentDir = join(blog, 'src/content/blog');

function frontmatter(file) {
  const text = readFileSync(file, 'utf8');
  const block = text.match(/^---\n([\s\S]*?)\n---/);
  if (!block) return null;
  const field = (name) => {
    const hit = block[1].match(new RegExp(`^${name}:\\s*"?([^"\\n]*)"?\\s*$`, 'm'));
    return hit ? hit[1].trim() : '';
  };
  return { date: field('pubDate'), scene: field('scene'), draft: field('draft') };
}

/* Most recent published post, so the next one does not repeat its bed. */
const lastScene = (() => {
  const posts = readdirSync(contentDir)
    .filter((name) => name.endsWith('.md'))
    .map((name) => frontmatter(join(contentDir, name)))
    .filter((post) => post && post.scene && post.draft !== 'true')
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  return posts.length ? posts[0].scene : null;
})();

const scenes = manifest.scenes.filter((scene) => scene.directory !== lastScene);
if (scenes.length === 0) throw new Error('no scenes to choose from');

const pick = scenes[randomInt(scenes.length)];
console.log(`scene: ${pick.directory}`);
console.log(`# ${pick.description}`);
if (lastScene) console.log(`# (previous post used: ${lastScene})`);
