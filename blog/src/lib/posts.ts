import { getCollection, type CollectionEntry } from 'astro:content';

export { formatDate, formatTime, formatZone, formatClock, formatTimestamp } from './datetime';

export const CATEGORY_ORDER = ['General', 'Devlog', 'Craft', 'Releases', 'Table'] as const;
export type Category = (typeof CATEGORY_ORDER)[number];
export type Post = CollectionEntry<'blog'>;

/* General is the catch-all section, so it is always present in the row even
   before anything is filed under it. Other categories appear only when a
   published post uses them. */
export const PINNED_CATEGORIES: readonly Category[] = ['General'];

export const CATEGORY_BLURBS: Record<Category, string> = {
  General: 'Notes that do not fit the other sections.',
  Devlog: 'Build notes from the engine and the site.',
  Craft: 'Decisions about sound, rules, and design.',
  Releases: 'What shipped, and what changed.',
  Table: 'Reports from actual sessions.',
};

export function categorySlug(category: string): string {
  return category
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function readingMinutes(body?: string): number {
  return Math.max(1, Math.round((body ?? '').split(/\s+/).length / 220));
}

/** Drafts are visible in `astro dev` and excluded from the production build. */
export async function getPosts({
  includeDrafts = import.meta.env.DEV,
}: { includeDrafts?: boolean } = {}): Promise<Post[]> {
  const posts = await getCollection('blog', ({ data }) => includeDrafts || !data.draft);
  return posts.sort((a, b) => {
    const newestFirst = b.data.pubDate.valueOf() - a.data.pubDate.valueOf();
    // Two posts can share an instant; keep the order stable and reproducible.
    return newestFirst !== 0 ? newestFirst : a.id.localeCompare(b.id);
  });
}

/** Fixed editorial order, limited to pinned categories plus those with posts. */
export function presentCategories(posts: Post[]): Category[] {
  const present = new Set(posts.map((post) => post.data.category));
  return CATEGORY_ORDER.filter(
    (category) => present.has(category) || PINNED_CATEGORIES.includes(category),
  );
}
