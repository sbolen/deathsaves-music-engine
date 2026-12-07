import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';

// Fixed sections for the launch archive; see BLOG-PLAN.md. Category drives the
// section row, so adding one is a deliberate editorial decision, not a typo.
const blog = defineCollection({
  loader: glob({ base: './src/content/blog', pattern: '**/*.md' }),
  schema: z.object({
    title: z.string().min(1).max(120),
    description: z.string().min(1).max(300),
    pubDate: z.coerce.date(),
    updated: z.coerce.date().optional(),
    category: z.enum(['Devlog', 'Craft', 'Releases', 'Table']),
    draft: z.boolean().default(false),
    scene: z.string().optional(),
    sceneTitle: z.string().max(80).optional(),
  }),
});

export const collections = { blog };
