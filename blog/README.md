# Blog

Astro project for `https://deathsaves.rip/blog/`. Architecture, phases, and the
open decisions live in [`../BLOG-PLAN.md`](../BLOG-PLAN.md).

## Commands

Run from the repo root unless noted.

```bash
make blog-install       # cd blog && npm ci (first time, and after lockfile changes)
make blog               # build blog/dist
make html               # assemble dist/ and copy the blog into dist/blog
make dist               # audio + SRD + assembled pages (does not build the blog yet)
```

Inside `blog/`:

```bash
npm run dev             # dev server
npm run build           # static output to blog/dist
npm run check           # astro check (types + content schema)
```

### Dev-server caveat

`/styles.css`, `/fonts`, and the theme scripts live in the site root, outside the
Astro project. `npm run dev` therefore renders the blog without the shared
chrome styling. Use `make blog && make html` and serve `dist/` when judging
appearance; Phase 2 adds a dev-only `publicDir` populated by a `predev` step.

## Content

One Markdown file per post in `src/content/blog/`. Frontmatter is validated by
the Zod schema in `src/content.config.ts`:

| Field | Required | Notes |
| --- | --- | --- |
| `title` | yes | max 120 chars |
| `description` | yes | index dek, meta description, RSS |
| `pubDate` | yes | `YYYY-MM-DD`; parsed and rendered as UTC |
| `updated` | no | ISO date |
| `category` | yes | `Devlog` · `Craft` · `Releases` · `Table` |
| `draft` | no | hidden from production builds and RSS |
| `scene` | no | reserved for the end-of-post scene chip |

The file name becomes the URL: `a-new-room.md` → `/blog/a-new-room/`.

`src/content/blog/a-new-room.md` is scaffolding written for Phase 0. Replace it
with a real first post before the branch merges.
