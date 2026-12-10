# Blog

Astro project for `https://deathsaves.rip/blog/`. Architecture, phases, and the
open decisions live in [`../BLOG-PLAN.md`](../BLOG-PLAN.md).

## Commands

Run from the repo root unless noted.

```bash
make blog-install       # cd blog && npm ci (first time, and after lockfile changes)
make blog               # build blog/dist
make html               # assemble dist/ and copy the blog into dist/blog
make dist               # audio + SRD + blog + assembled pages (run make blog-install first)
```

Inside `blog/`:

```bash
npm run dev             # dev server with shared chrome styling
npm run build           # static output to blog/dist
npm run check           # astro check (types + content schema)
npm run new -- "Post title" --category Craft
```

`npm run new` writes a draft with schema-valid frontmatter. Flags: `--category`
(General · Devlog · Craft · Releases · Table, default Devlog), `--scene`, `--date`, and
`--publish` to set `draft: false`.

### Dev server

`npm run dev` runs `scripts/sync-dev-public.mjs` first, copying the site's
`styles.css`, `mini-player.css`, theme/player scripts, fonts, and images into
the gitignored `.dev-public/`, and the config points `publicDir` there only for
`astro dev`. Astro serves that directory under `/blog`, so the layout prefixes
shared assets with `/blog` in development and leaves them root-absolute in the
build.

Drafts render in dev (and their category pages exist), so the dev index can have
more posts than production. Audio files are not copied; the player 404s in dev.
Use `make blog && make html` and serve `dist/` for player or production checks.

## Chrome

`src/chrome.ts` imports `../site/_partials/header.html` and `footer.html` at
build time and resolves the same tokens the Python inliner handles. Editing a
partial therefore changes the site and the blog together; do not fork the
header or footer into this project.

The blog layout loads the shared `theme.js`, `nav.js`, `table-state.js`,
`mini-player.js`, `site-play.js`, `page-nav.js`, and `support.js`, so the theme
bar, Play control, and mini player behave as they do elsewhere. Audio paths are
root-absolute, and `/blog/` routes take part in the same soft navigation as the
site: the player keeps running across the boundary. `sound.html` remains a full
load because it takes over the audio.

Posts with a `scene` get an end-of-post chip that starts that scene in the mini
player. It is an anchor to `/sound.html?scene=…` upgraded by the shared
mini-player's delegated handler, so it works without JavaScript and after a soft
page swap.

## Content

One Markdown file per post in `src/content/blog/`. Frontmatter is validated by
the Zod schema in `src/content.config.ts`:

| Field | Required | Notes |
| --- | --- | --- |
| `title` | yes | max 120 chars |
| `description` | yes | index dek, meta description, RSS |
| `pubDate` | yes | `YYYY-MM-DD HH:MM` in US Central; rendered in `America/Chicago` with 12-hour time |
| `updated` | no | same format as `pubDate` |
| `category` | yes | `General` · `Devlog` · `Craft` · `Releases` · `Table` |
| `draft` | no | hidden from production builds and RSS |
| `scene` | no | key of the scene the post was written to; powers the end-of-post chip |
| `sceneTitle` | no | display name for the chip (defaults to the titleized key) |

The file name becomes the URL after slugification:
`Bring Your Own Monsters.md` → `/blog/bring-your-own-monsters/`. Renaming a
published file changes its URL.

`_templates/` and `.obsidian/` are vault furniture, not content; the loader
excludes both. The vault is this folder, and its Obsidian config is committed.
See [PUBLISHING.md](PUBLISHING.md) for the writing-in-Obsidian workflow:
templates, attachments, drafts, preview, and publishing.

Categories have generated routes: `/blog/category/<slug>/`, where the slug is
the lowercased category (`Devlog` → `devlog`). `General` is pinned and always
appears in the section row, even before anything is filed there. Other
categories appear only when at least one published post uses them.

Drafts are excluded from the production build, category routes, and RSS. They
are visible in `astro dev`.

`src/content/blog/` holds the published posts plus `draft-release-note.md`, a
draft used to verify draft filtering. Images live in `attachments/` and are
committed with the post; Astro optimizes them at build time.
