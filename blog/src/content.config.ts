import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';
import { parseCentralDate } from './lib/datetime';

const centralTimestamp = z
  .union([z.string(), z.date()])
  .refine((value) => parseCentralDate(value) !== null, {
    message:
      'Use "YYYY-MM-DD HH:MM" in US Central time, or an ISO 8601 timestamp with an explicit offset.',
  })
  .transform((value) => parseCentralDate(value)!);

// Fixed sections for the launch archive; see BLOG-PLAN.md. Category drives the
// section row, so adding one is a deliberate editorial decision, not a typo.
const blog = defineCollection({
  loader: glob({
    base: './src/content/blog',
    // _templates is the Obsidian template folder; .obsidian is vault config.
    // Neither is content, and neither may ever become a route.
    pattern: ['**/*.md', '!**/_templates/**', '!**/.obsidian/**'],
    // The file name is the URL. Slugify it so an Obsidian note called
    // "Bring Your Own Monsters" still becomes /blog/bring-your-own-monsters/.
    generateId: ({ entry }) =>
      entry
        .replace(/\.md$/i, '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, ''),
  }),
  schema: z.object({
    title: z.string().min(1).max(120),
    description: z.string().min(1).max(300),
    pubDate: centralTimestamp,
    updated: centralTimestamp.optional(),
    category: z.enum(['General', 'Devlog', 'Craft', 'Releases', 'Table']),
    draft: z.boolean().default(false),
    scene: z.string().optional(),
    sceneTitle: z.string().max(80).optional(),
  }),
});

export const collections = { blog };
