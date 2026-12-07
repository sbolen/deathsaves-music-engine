import { getCollection, type CollectionEntry } from 'astro:content';

export const CATEGORY_ORDER = ['General', 'Devlog', 'Craft', 'Releases', 'Table'] as const;
export type Category = (typeof CATEGORY_ORDER)[number];
export type Post = CollectionEntry<'blog'>;

/* General is the catch-all section, so it is always present in the row even
   before anything is filed under it. Other categories appear only when a
   published post uses them. */
export const PINNED_CATEGORIES: readonly Category[] = ['General'];

const SHORT_DATE = new Intl.DateTimeFormat('en-US', {
  // Content dates are UTC midnights; format in UTC so a post dated the 7th
  // never renders as the 6th in a negative-offset timezone.
  timeZone: 'UTC',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

const LONG_DATE = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});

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

export function formatDate(date: Date, long = false): string {
  return (long ? LONG_DATE : SHORT_DATE).format(date);
}

export function readingMinutes(body?: string): number {
  return Math.max(1, Math.round((body ?? '').split(/\s+/).length / 220));
}

/** Drafts are visible in `astro dev` and excluded from the production build. */
export async function getPosts({
  includeDrafts = import.meta.env.DEV,
}: { includeDrafts?: boolean } = {}): Promise<Post[]> {
  const posts = await getCollection('blog', ({ data }) => includeDrafts || !data.draft);
  return posts.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}

/** Fixed editorial order, limited to pinned categories plus those with posts. */
export function presentCategories(posts: Post[]): Category[] {
  const present = new Set(posts.map((post) => post.data.category));
  return CATEGORY_ORDER.filter(
    (category) => present.has(category) || PINNED_CATEGORIES.includes(category),
  );
}
