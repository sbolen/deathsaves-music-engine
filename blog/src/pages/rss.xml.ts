import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { getPosts } from '../lib/posts';

export async function GET(context: APIContext) {
  const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
  const posts = await getPosts({ includeDrafts: false });

  return rss({
    title: 'DeathSaves.rip — Blog',
    description:
      'Devlog, craft notes, releases, and table reports from the DeathSaves.rip audio engine and DM toolkit.',
    site: new URL(`${BASE}/`, context.site ?? 'https://deathsaves.rip'),
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.pubDate,
      link: `${BASE}/${post.id}/`,
      categories: [post.data.category],
    })),
    customData: '<language>en-us</language>',
  });
}
