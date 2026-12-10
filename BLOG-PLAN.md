# Blog at `/blog/` with Astro — feasibility and integration plan

**Status:** shipped. This file records the feasibility work and phase results.
**Backlog:** actionable follow-ups are tracked in `BACKLOG.md`.
**Scope:** a self-contained Astro blog at `https://deathsaves.rip/blog/`, built alongside the existing static site and deployed in the same Cloudflare Pages artifact.
**Mode:** Read (the visitor is there to understand something). The visual system is an extension of the incumbent site, not a redesign.

## Verdict

**Feasible, with low technical risk.** Astro's static output is just files, and this site already deploys a directory of files. There is no adapter, worker, or database involved; `dist/blog/` merges into the existing `dist/` artifact and Cloudflare Pages serves it.

The work is not in Astro. It is in four integration seams:

1. **Chrome reuse.** The header and footer are Python-inlined partials with relative links; `/blog/` pages need the same chrome with root-absolute links.
2. **The persistent player.** `mini-player.js` and stored table state use relative `audio/...` and `sound.html` paths that 404 from a nested route.
3. **Same-document navigation.** `page-nav.js` only knows the existing page set. Entering or leaving `/blog/` is a real document load today, which stops audio.
4. **A second build toolchain.** Node 26.14.0 LTS and npm become build prerequisites for the Pages job, next to Python and ffmpeg.

None of these is a blocker. The first three are small, testable changes; the fourth is routine CI work.

**Effort:** roughly **4–6 focused days** for a strong first release that treats the blog boundary as a normal navigation, or **6–10 days** if the player keeps running across the boundary and the design gets the full Read-mode pass.

## Why Astro fits

- Content collections over Markdown with a validated frontmatter schema, drafts, and typed entries.
- Static output by default, zero client-side framework runtime, hashed CSS/assets, RSS via `@astrojs/rss`.
- `base: '/blog'` gives one project ownership of every `/blog/...` URL, including `_astro` assets.
- It does not require touching the Python engine or the existing page structure.

It is **not** a reason to migrate the rest of the site. The existing site is deliberately framework-free and its build is 200 lines of Python. Adding Astro for the blog is a bounded second toolchain; converting the toolkit or sound hub to Astro would be a separate, much larger decision.

## What exists today (evidence)

| Area | Current behaviour | File |
|---|---|---|
| Build | `make dist` runs `site` (audio), `toolkit-data` (SRD), `html` (assemble). `make html` deletes `dist/`, copies `site/`, inlines `@include` partials in **root-level** `*.html`, and fails on any leftover `{{...}}`. | `Makefile`, `scripts/build_site.py` |
| Chrome | Header and footer are single-source partials. Primary nav: Sound, Toolkit, Campaign, About. Section rows are defined in `SECTIONS` (`home`, `sound`, `campaign`, `toolkit`, `about`). All links are page-relative. | `site/_partials/header.html`, `site/_partials/footer.html`, `scripts/build_site.py` |
| CSS | `site/styles.css` owns tokens, fonts, body, header, footer, theme bar, buttons. Page CSS is separate (`landing.css`, `toolkit.css`, …). Fonts are referenced as `url("fonts/...")`, which resolves against the stylesheet URL, so `/styles.css` works from any depth. | `site/styles.css` |
| Theme | `theme.js` runs in `<head>` before paint, applies `data-theme` and `data-mode` from localStorage, and fills the Theme Alignment select. | `site/theme.js`, header partial |
| Player | `mini-player.js` is included on every page except `sound.html`. It builds one `<audio>` and a Web Audio graph. `page-nav.js` swaps `<main>` and the footer in place so the graph survives navigation. | `site/mini-player.js`, `site/page-nav.js` |
| Player paths | `DEFAULT_SCENE.src = "audio/dungeon/mix.mp3"`; "Open full player" links `sound.html`; table state stores `src` exactly as read from the manifest. | `site/mini-player.js`, `site/table-state.js`, `site/app.js` |
| Deploy | `wrangler.toml` sets `pages_build_output_dir = "dist"`. CI builds `dist/` and runs `wrangler pages deploy dist`. `_headers` and `_redirects` live at the root of `dist/`. | `wrangler.toml`, `.github/workflows/deploy-pages.yml`, `site/_headers`, `site/_redirects` |
| Testing | Cross-browser smoke test asserts the player and soft navigation; one selector is `header a[href="toolkit.html"]`. | `tests/browser/lib/flow.mjs` |

## Recommended architecture

```
deathsaves-music-engine/
├── site/                         # existing static site (unchanged output)
│   ├── _partials/                # shared header/footer — single source
│   ├── styles.css                # shared tokens + chrome
│   └── ...
├── blog/                         # self-contained Astro project
│   ├── package.json
│   ├── astro.config.mjs
│   ├── src/
│   │   ├── chrome.ts             # renders the shared partials for blog URLs
│   │   ├── content.config.ts     # posts schema + glob loader
│   │   ├── content/blog/*.md
│   │   ├── layouts/Base.astro
│   │   ├── layouts/Post.astro
│   │   ├── components/
│   │   ├── pages/
│   │   │   ├── index.astro       # /blog/
│   │   │   ├── [...slug].astro   # /blog/<slug>/
│   │   │   ├── tags/[tag].astro  # optional
│   │   │   └── rss.xml.ts
│   │   ├── styles/blog.css       # only blog-specific rules
│   │   └── assets/               # post images
│   ├── public/                   # blog-only static files
│   └── dist/                     # build output, gitignored
├── dist/                         # assembled site + dist/blog (gitignored)
└── scripts/build_site.py         # copies blog/dist → dist/blog
```

**Key decision: the blog shares the site's chrome and tokens at runtime.** Truly duplicating `styles.css`, the fonts, and the header/footer inside `blog/` would satisfy "self-contained" literally but guarantees drift: two accent palettes, two navs, two definitions of the wordmark. The recommended meaning of self-contained is: all **content, routes, Astro config, and blog-specific CSS/assets** live under `blog/`; the shared shell is consumed as one source of truth.

### Build order

1. `cd blog && npm ci && npm run build` → `blog/dist/`.
2. `make html` (existing) assembles `site/` into `dist/` and, at the end, copies `blog/dist/*` into `dist/blog/`.
3. `make dist` depends on `site toolkit-data blog html`.
4. `_headers` and `_redirects` stay owned by `site/`; Astro must not emit either.

Astro builds to `blog/dist` rather than `../dist/blog` on purpose: `build_site.py` deletes and recreates `dist/`, and Vite warns when `outDir` is outside the project root. A copy step is boring and reliable.

With `base: '/blog'`, Astro still emits the project root at the top of `blog/dist` (`index.html`, `_astro/`, `rss.xml`); the base only rewrites generated URLs. Copying `blog/dist/*` into `dist/blog/` therefore produces the correct `/blog/...` URLs without a doubled `blog/blog` path.

### Config sketch

```js
// blog/astro.config.mjs
import { defineConfig, passthroughImageService } from 'astro/config';

export default defineConfig({
  site: 'https://deathsaves.rip',
  base: '/blog',
  trailingSlash: 'always',
  output: 'static',
  build: {
    format: 'directory',
    inlineStylesheets: 'never', // page-nav.js needs external CSS
  },
  // Only if posts are text-only. Replace with sharpImageService() when
  // post images need responsive variants.
  image: { service: passthroughImageService() },
});
```

### Chrome reuse

The cleanest low-drift path has two small parts:

**A. Make the shared partials root-absolute (one-time).**
Change `href="sound.html"` → `href="/sound.html"`, `href="toolkit.html"` → `/toolkit.html`, the wordmark, footer links, and the `{{...}}` token renderers to produce `/...` values. Then the same markup works from `/`, `/blog/`, and any future depth. The site is served at the domain root, so this is safe. Cost: one browser test selector changes (`header a[href="/toolkit.html"]`).

**B. Render the partials for the blog in Astro.**
`blog/src/chrome.ts` imports the raw partials, replaces `{{home_href}}`, `{{current:*}}`, and `{{SECTION_NAV}}`, and returns header/footer HTML. No nav list is duplicated: the partial remains the only definition of the links. The blog layout injects the result with `set:html` and adds its own section row (All posts / categories / RSS) where the site would put one.

Alternatives considered:

- **Duplicate a blog header component.** Fastest to start, worst to maintain. Rejected.
- **Generate committed chrome files with Python.** Keeps Astro Node-only and gives a CI staleness check, but adds a generation step and a diff gate. Good fallback if the team does not want to touch the partials' relative URLs.
- **Rewrite relative hrefs inside Astro.** Contained but fragile around token values and future partial changes. Less honest than fixing the source.

### Asset paths and the player

These are concrete breakages to fix before `/blog/` ships, not optional polish:

| File | Current | Change |
|---|---|---|
| `site/mini-player.js` | `DEFAULT_SCENE.src = "audio/dungeon/mix.mp3"` | `/audio/dungeon/mix.mp3` |
| `site/mini-player.js` | `ui.open.href = "sound.html?..."`, `"sound.html#stingers"`, `<a href="sound.html">` | `/sound.html...` |
| `site/site-play.js` | fallback `sound.html` / `sound.html?scene=...` | `/sound.html...` |
| `site/table-state.js` | persists `scene.src` verbatim | normalise a leading `audio/` to `/audio/` so existing visitors' saved scenes still play from `/blog/` |
| `site/campaign.js` | `fetch("audio/manifest.json")` | `/audio/manifest.json` |
| `site/app.js` | `AUDIO = "audio/"` | `/audio/` (or leave and rely on root pages; absolute is safer) |

`styles.css` and `mini-player.css` can be linked as `/styles.css` and `/mini-player.css` with no changes, because their internal `url("fonts/...")` resolves against the stylesheet, not the document.

### Navigation integration

**Primary nav.** Add one item after Campaign and before About:

```
Sound · Toolkit · Campaign · Blog · About
```

`Blog` is the clear, searchable label, and the label the project chose. (`Journal` was the considered alternative: more voice-consistent, same `/blog/` URL. Not taken.)

**Build-script requirement.** Adding `{{current:blog}}` to the header partial **requires** adding a `blog` entry to `SECTIONS` in `scripts/build_site.py`. `render_header` only replaces current-state tokens for keys in `SECTIONS`, and `build_site.py` aborts on any unresolved `{{...}}`. Missing this turns a nav addition into a failed build.

Suggested entry:

```python
"blog": {
    "label": "Blog",
    "href": "/blog/",
    "pages": [],   # the blog renders its own section row
},
```

**Section row.** For blog routes, render a second row instead of inheriting the site's: `All posts · General · Devlog · Craft · Releases · Table · RSS`. Categories come from post frontmatter, with General pinned as the catch-all, so the row is generated from content rather than hard-coded in Python. On narrow screens it scrolls like the existing section rows.

**Footer.** Add Blog under "Elsewhere" next to About and Colophon. That group already holds the long-form links.

**Breadcrumb and active state.** Blog pages mark the primary `Blog` link with `aria-current="page"`; post pages add a quiet `Blog / <category> / <title>` breadcrumb above the h1. The section row marks the current category. All of this is server-rendered, so it works without JavaScript.

**No-JS behaviour.** Header and footer are plain links. The theme bar degrades to the default palette. The mini player is progressive enhancement.

### Same-document navigation and audio continuity

This is the one genuinely optional seam.

**Tier 1 — normal navigation (recommended first release).**
Do not add `/blog/` to `page-nav.js`. Clicking into or out of the blog is a real page load. Audio stops at the boundary; within the blog, links are ordinary Astro navigations. This is honest, low-risk, and ships fastest. The blog still includes the mini player so a reader can start a scene while reading.

**Tier 2 — audio survives the boundary.**
Extend `page-nav.js` so `pageKey` recognizes `blog/*` and treats the family as soft-navigable. Requirements:

- Astro layout must emit the same `header.site-header`, `main#main`, and `footer.site-footer` structure.
- Astro must emit **external** CSS, not inlined `<style>` (`build.inlineStylesheets: 'never'`), and page-nav's `syncStyles` must learn to add/remove stylesheets under `/blog/`. The current `PAGE_CSS` allowlist drops unknown page CSS when leaving a page, so a naive addition will either fail to load blog CSS or leak it onto site pages.
- The blog should stay zero-JS so `runScripts` has no page behaviours to rehydrate. Shared modules (`theme.js`, `nav.js`, `mini-player.js`, `site-play.js`, `support.js`) are already baselined by basename.
- `syncMeta` accumulates body classes; keep every blog selector namespaced under `.blog-*` so a leaked class cannot restyle the site.
- Extend the browser smoke test: site → blog → site with the audio clock still advancing, and a direct `/blog/` entry followed by a soft move into the toolkit.

Tier 2 is maybe 1–2 days including tests. It is worth doing only if "the player follows you everywhere" is part of the blog's promise. If it is not, defer it without guilt.

## Dependencies

Current versions verified against the npm registry on 2026-12-07.

| Package | Version | Role | Notes |
|---|---|---|---|
| `astro` | 7.4.14 | Build, routing, content collections, Markdown | Requires **Node >= 22.23.4**, npm >= 9.6.5. Pinned to Node 26.14.0 (current LTS). |
| `@astrojs/rss` | 4.0.20 | `/blog/rss.xml` | Three transitive deps; no peer requirement. |
| `@astrojs/sitemap` | 3.7.7 | Optional blog sitemap | The rest of the site has no sitemap today; a blog-only sitemap is fine as a start. |
| `sharp` | 0.35.6 | Optional responsive post images | Native binary, works on current CI. Use `passthroughImageService()` and skip sharp if posts are text-only. |
| `@astrojs/check` + `typescript` | 0.9.12 / 5.x | Optional authoring check | Dev-only; worthwhile if the frontmatter schema is non-trivial. |
| `pagefind` | 1.6.0 | Optional full-text search | Zero runtime deps, builds a static index. Not needed at launch with a small archive. |
| `@astrojs/mdx` | 8.1.6 | Optional MDX posts | Only if posts need interactive Astro components inside prose. Plain Markdown is enough otherwise. |

What is deliberately **not** included: React/Vue/Svelte, Tailwind, a CMS, a comment system, analytics, a newsletter service, or an SSR adapter. Astro's static output keeps the existing "no runtime, no accounts, no analytics" posture intact.

Footprint: roughly 200 transitive packages and ~40 MB of `node_modules` in `blog/`, ignored by git. Production output is HTML, one CSS file, and images; Astro ships no JavaScript unless a component asks for it. Build adds roughly 15–40 seconds to CI, far below the 14-minute audio render.

## Blog design direction (Read mode)

The brief says "integration", so the blog should feel like another room in the same building, not a separately themed publication.

**Inherit, do not re-skin.** Near-black ground, Sorts Mill Goudy display, Uncut Sans UI, OpenColor accent, fine rules, flat panels, the theme bar, and the ten Theme Alignment palettes. Light mode is the same system, not a paper theme.

**Index: a ledger, not a card grid.** The site's visual language is instrumentation and ruled surfaces. The blog index should read as a field log:

- A wide lead entry for the newest post: mono kicker (date · category · reading time), large serif title, one-line dek, hairline rule.
- Below it, a chronological ledger of rows: date in tabular mono, title in serif, a short dek in muted sans, category on the right. Hover/focus moves the row's rule, not the whole card.
- No three-column card grid, no stock imagery tiles, no gradient hero. Those are the category defaults the site already refuses.
- Category filters live in the section row, not as pills floating in the page.

**Post: built for reading.**

- Header: breadcrumb, mono kicker, serif h1, dek, byline/date, a strong hairline.
- Body: Uncut Sans for prose at ~1.125rem with ~1.65 line-height and a 64–68ch measure; Sorts Mill Goudy for the headline and subheads; mono for code and data. The site already pairs serif display with sans body, so the post keeps that system instead of introducing a second reading register.
- Code blocks use the existing `--code-bg` / `--code-text`; tables and callouts reuse the about-page patterns rather than inventing a second component language.
- End matter: a rule, a short author line, prev/next, and a **scene chip** when the post names a scene in frontmatter. Pressing it starts that scene in the mini player. This is the blog's signature tie to the product: the post's mood is playable, with no signup and no interruption.
- No reading-progress gimmick unless it earns its keep; Read mode rewards restraint. A thin progress rule in the accent is acceptable; scroll-jacking, parallax, and animated headings are not.

**Accessibility and themes.** Every colour must be checked across dark and light and at least the extremes of the alignment palettes (orange default, teal, yellow, purple). Code blocks, links, focus rings, and muted captions are the usual failures. Respect `prefers-reduced-motion`. Keep the skip link, one `<main>`, and a logical heading order.

**Imagery.** Prefer diagrams, screenshots of real tools, and rendered audio artefacts over stock photography. Every raster that ships needs a provenance line (generated/sourced) per the project's asset rule. If posts are text-only at launch, skip `sharp` entirely.

## Publishing pipeline

**Content model.** Markdown in `blog/src/content/blog/`, one file per post:

```yaml
---
title: "Why the loop has no seam"
description: "A one-sentence dek used on the index, in meta, and in RSS."
pubDate: 2026-12-07
updated: 2026-12-09        # optional
category: "Craft"          # drives the section row
tags: ["audio", "engine"]  # optional
draft: false
scene: dungeon             # optional; powers the end-of-post scene chip
hero: ./hero.png           # optional; Astro image pipeline
heroAlt: "…"
---
```

A Zod schema in `content.config.ts` validates required fields and rejects unknown typo-prone keys. Drafts are filtered in production and visible in `astro dev`.

**Authoring flow.**

- `npm run new -- "Post title"` scaffolds a file with today's date and the schema fields.
- `npm run dev` inside `blog/` drafts prose. Because the shared `/styles.css`, `/fonts`, and scripts live outside the Astro root, use a dev-only `publicDir` (`.dev-public/`) populated by a `predev` script with copies or symlinks. The production build uses `blog/public/` only, so no shared file gets duplicated into `dist/blog/`.
- Verify the real chrome in the merged artifact: `make dist && npx wrangler pages dev dist` (or `python3 -m http.server -d dist`). This is also the required screenshot environment for the design review.

**CI.** Add to `.github/workflows/deploy-pages.yml`:

1. `actions/setup-node` with Node 26.14.0 and `cache: npm`, `cache-dependency-path: blog/package-lock.json`.
2. `npm ci --prefix blog`.
3. `make dist` (now depends on the blog build) or an explicit `npm run build --prefix blog` before `make html`.
4. Verify `dist/blog/index.html`, `dist/blog/rss.xml`, and at least one post.
5. Optional: `npm run check --prefix blog` and a link checker.
6. Deploy the same `dist/` as today. No new secrets, bindings, or runtime.

**Caching.** Extend `site/_headers`:

```
/blog/_astro/*
  Cache-Control: public, max-age=31536000, immutable

/blog/
  Cache-Control: no-cache

/blog/*
  Cache-Control: no-cache

/blog/rss.xml
  Cache-Control: public, max-age=3600
```

**Feeds and discovery.** `/blog/rss.xml` plus `<link rel="alternate" type="application/rss+xml">` on blog pages. A blog sitemap is optional; a site-wide sitemap is a separate SEO task. Per-post canonical URLs and `og:type=article` with `article:published_time` are worth doing at launch.

**Licensing.** The site is MIT (code) and CC0 (audio). Blog prose is a new category. Decide before the first post: CC BY 4.0 is the natural fit for a project that already promises reuse, with a one-line note in the footer or colophon. Do not leave it implicit.

## Phased plan

| Phase | Work | Exit check | Estimate |
|---|---|---|---|
| 0. Spike | Scaffold `blog/`, one post, build to `blog/dist`, copy into `dist/blog`, serve via `wrangler pages dev`. Prove the route and asset base. | `/blog/` and `/blog/<slug>/` render with correct `_astro` URLs | 0.5 day |
| 1. Chrome | Root-absolute partials; `SECTIONS` blog entry; Astro chrome renderer; footer link; `_headers`. | Header/footer pixel-match the site; `make html` still passes; browser smoke test updated | 1–1.5 days |
| 2. Content | Schema, content collection, index, post layout, RSS, drafts, `new` script. | Three real posts build; draft hidden in prod; feed validates | 1–1.5 days |
| 3. Design | Read-mode index and post, theme/mode pass, responsive, accessibility. | `impeccable` finish review at 1440 and 390; no contrast or reflow defects | 2–3 days |
| 4. Player (optional) | Absolute audio paths, table-state migration, `page-nav` blog family + CSS handling, tests. | Audio clock advances across site ↔ blog; no style leak; direct entry works | 1–2 days |
| 5. Ship | CI Node step, artifact verification, docs, rollback note. | A push to `main` deploys `/blog/`; rollback verified | 0.5–1 day |

**Recommended first release:** phases 0–3 and 5 (4–6 days), with phase 4 as a fast follow once the archive has enough posts to make continuous listening worth the extra navigation complexity.

## Risks and gotchas

| Risk | Why it bites | Mitigation |
|---|---|---|
| Unresolved `{{current:blog}}` | `build_site.py` aborts on leftover `{{...}}`; `render_header` only replaces keys in `SECTIONS`. | Add `blog` to `SECTIONS` in the same change as the header link. |
| Relative chrome links under `/blog/` | `href="sound.html"` resolves to `/blog/sound.html`. | Root-absolute partials, or an explicit rewrite in the Astro chrome renderer. Add a test that reads `dist/blog/index.html` and asserts the nav hrefs. |
| Player 404s from `/blog/` | `audio/...` and `sound.html` are document-relative; saved table state stores relative `src`. | Absolute paths plus a `normaliseScene` migration for old stored values. |
| Soft-nav CSS mismatch | `page-nav.js` only manages `PAGE_CSS`; Astro emits hashed CSS and may inline it. | Tier 1: no soft nav into the blog. Tier 2: `inlineStylesheets: 'never'`, explicit blog style family, tests. |
| Build order wipes output | `build_site.py` deletes `dist/` before copying. | Build Astro to `blog/dist`; copy after `make html`. |
| Astro emits `_headers`/`_redirects` | Would overwrite or conflict with the single root file. | Keep them out of `blog/public`; root `site/_headers` is authoritative. |
| Dev preview lacks site chrome | `/styles.css`, `/fonts`, `/theme.js` are outside the Astro root. | Dev-only `publicDir` with copies/symlinks; verify in merged `dist`. |
| Theme contrast regression | Ten palettes × two modes; new article colours can fail 4.5:1. | Use tokens only; explicitly test the extremes; run the Impeccable contrast detector. |
| Body class leak under soft nav | `syncMeta` adds classes and never removes them. | Namespace all blog CSS under `.blog-*`; only pursue Tier 2 with tests. |
| SEO duplicates | Blog canonical/OG can point at the wrong base if `site`/`base` drift. | Configure `site` + `base` once; assert canonical in the build check. |
| Unknown `/blog/` URL | Cloudflare serves the root 404, which the site does not define. | Accept at launch, or add a branded 404 later. |
| Supply chain | Astro pulls a large transitive tree. | Commit `package-lock.json`; CI uses `npm ci`; pin Node; no `latest` ranges. |
| Cloudflare Limits | Pages has per-deployment file limits. The audio tree is the bulk today; a blog adds pages, not audio. | Keep post images optimized; monitor artifact size. |
| Functions shadowing | Static Astro cannot shadow Pages Functions. | Never add an SSR adapter or `_worker.js` for the blog. |

## Decisions

Locked on 2026-12-07:

1. **Nav label:** `Blog` at `/blog/`.
2. **Audio continuity:** Tier 1 shipped in Phase 1; Tier 2 (blog routes join the same-document navigation) shipped in Phase 4.
3. **Categories:** five fixed sections — General, Devlog, Craft, Releases, Table — read from post frontmatter. General is pinned as the catch-all and stays visible in the section row; the others appear when a published post uses them. No free-form tag taxonomy at launch.
4. **Prose licence:** CC BY 4.0, stated in the shared footer next to the existing MIT/CC0 line.

Still open, with defaults if nothing changes (actionable follow-ups are in
`BACKLOG.md`):

5. **Byline:** single Stephen Bolen author line (default).
6. **Imagery:** text-only launch; add `sharp` when the first screenshot post exists (default).
7. **OG images:** one authored template per category (default).
8. **URL shape:** flat `/blog/<slug>/` (default; recommended).
9. **Discovery:** RSS only at launch; blog sitemap later (default).
10. **Comments/newsletter:** neither. Both break the no-account, no-analytics posture.

## Recommendation

Build it. Astro is the right tool for a Markdown archive that must stay static, fast, and independent of the Python engine. Start with Tier 1: one Astro project under `blog/`, shared chrome via the existing partials, root-absolute player paths, a ledger-style index, a sans reading surface with serif headings, RSS, and the same `dist/` deploy. Add audio continuity across the boundary only after the first posts prove the blog is somewhere readers spend time.

## Phase 0 result (2026-12-07)

Complete on branch `feat/blog`.

- `blog/` builds `blog/dist` in under a second for one post; production output is two HTML pages, one hashed CSS file, and `rss.xml`.
- `scripts/build_site.py` copies `blog/dist/*` into `dist/blog/` after page assembly, so its HTML never passes through the partial inliner. `make html` stays the single assembler.
- With `base: '/blog'`, Astro rewrites its own asset URLs correctly: the page links `/blog/_astro/Base.<hash>.css`, and canonical, RSS, and post links are all `/blog/...`.
- `wrangler pages dev dist` serves `/blog/` and `/blog/<slug>/` with 301 trailing-slash redirects; unknown paths return 404.
- Content dates are formatted in UTC. Astro parses `pubDate` as UTC midnight, and local-time formatting rendered a 7 December post as 6 December.
- `astro check` is clean. `@astrojs/check` 0.9.12 and TypeScript 5.9.3 are dev-only; `z` now comes from `astro/zod`, since the `astro:content` re-export is deprecated in Astro 7.
- `make dist` does **not** depend on `make blog` yet at this phase (Phase 5 wires it in); CI has no Node step until then. Run `make blog` before `make html`.

Deferred to Phase 1: the real chrome (the spike header/footer are placeholders using site classes), `_headers`, the `SECTIONS` entry, and root-absolute partials.

Cleanup: the Phase 0 scaffolding post (`a-new-room.md`) was replaced by the launch post, `how-the-blog-was-built.md`.

## Phase 1 result (2026-12-07)

Complete on `feat/blog`.

- Shared chrome is root-absolute: the header and footer partials link `/sound.html`, `/toolkit.html`, `/campaign.html`, `/about.html`, and `/blog/`; `render_header`/`render_footer` emit `/` for the wordmark and landing. The one browser selector changed to `header a[href="/toolkit.html"]`.
- `SECTIONS` has a `blog` entry with no pages, so `{{current:blog}}` resolves and `make html` still aborts on any leftover token.
- `blog/src/chrome.ts` renders the same partials for Astro through `?raw`, resolves `{{current:*}}` generically instead of duplicating the nav, and injects the blog section row. Blog pages now carry the real header, theme bar, footer, and Play control.
- The footer gained Blog under Elsewhere and the CC BY 4.0 prose line.
- Player paths are root-absolute in `mini-player.js`, `site-play.js`, `table-state.js` (which migrates saved `audio/...` scenes), `campaign.js`, and `app.js`. The blog loads the mini-player stack; playback from `/blog/` and restoration of a saved Tavern scene were verified. Crossing the boundary is still a real document load (Tier 1).
- `_headers`: a `/blog/*` Cache-Control rule cannot coexist with `/blog/_astro/*`, because Cloudflare appends every matching rule and produced `immutable, no-cache`. The immutable asset rule and the RSS rule now stand alone; HTML uses the Pages default (`public, max-age=0, must-revalidate`), verified under `wrangler pages dev`.
- Tests: the selector was updated and the blog index and a post were added to the standalone sweep. 54/54 checks passed on WebKit and Firefox.
- Drive-by: `render_section_nav` compared `section == "audio"` while the key is `sound`, so the sound hub had been shipping without its scroll-spy attributes. Fixed.

Still deferred to Phase 4: `page-nav.js` does not know blog routes, so audio stops at the boundary by design.

## Phase 2 result (2026-12-07)

Complete on `feat/blog`.

- `blog/src/lib/posts.ts` owns the draft filter (drafts included in dev, excluded in production), UTC date formatting, reading time, category order, and slugs. Index, post, category, and RSS all use it.
- Category routes at `/blog/category/<slug>/` are generated only for categories with a published post. The section row is built from the same list, so nothing is hard-coded in the layout.
- The ledger was extracted to `components/Ledger.astro` and is shared by the index and category pages; category labels are links.
- Three posts existed for the pass: `a-new-room` (Devlog, published; later replaced by the launch post), `why-the-loop-has-no-seam` (Craft, published), and `draft-release-note` (Releases, draft). Production builds two posts and two category pages; the draft route, its category, and its RSS entry are absent. Dev shows all three and the Releases category.
- `npm run new -- "Title" --category Craft [--scene] [--date] [--publish]` scaffolds a draft with schema-valid frontmatter and refuses to overwrite an existing slug.
- Dev parity: `predev` copies the shared chrome, fonts, and images into gitignored `.dev-public/`, and `publicDir` switches on the CLI command. Astro serves public files under `base` in dev, so the layout prefixes them with `/blog` in development only. Audio is not copied; use the merged `dist/` for player checks.
- Verified: production asset URLs stay root-absolute, `/blog/rss.xml` parses with two items, `astro check` is clean, and 56/56 browser checks pass on WebKit and Firefox.

Editorial note: the three posts are scaffolding. Review or replace them before merge.

## Phase 3 result (2026-12-07)

Complete on `feat/blog` (Read mode, refinement of the incumbent world).

- Removed the kicker/eyebrow labels above headings on the index, category pages, and posts. Metadata now sits below the heading, with dates and reading time in mono (measurement) and categories in the site's tracked sans (label).
- End matter: a scene chip that starts the post's scene in the shared mini player (an anchor upgraded by the player's delegated handler, so it works without JS and after a soft entry) and older/newer navigation. The byline and license reference stay above the prose and in the shared footer.
- Type: 68ch reading measure, sans body at 1.125rem/1.65 with serif subheads, balanced headings, pretty deks, styled tables and code inherited from the site's tokens.
- Browser surfaces themed: selection uses the accent, the caret is accent-colored, and blog links get a visible accent focus ring. The one transition respects `prefers-reduced-motion`.
- Theming verified by computing contrast for every text role across all ten palettes in both modes; every sampled role stays above 4.5:1 (lowest 9.47 for muted text). Lighthouse on the index and a post: 100 accessibility, 100 best practices, 100 SEO. The Impeccable detector returns no findings.
- Responsive checked at 1440, 768, and 390. The ledger date takes its own row and the older/newer pair stacks below 720.
- Titles now follow the site's em-dash convention, with `og:title`, `og:description`, `og:type`, `og:url`, and `article:published_time` on posts.

Tests: 62/62 across WebKit and Firefox, including a trusted click on the scene chip that advances the audio clock to 2.13 s with the Dungeon scene.

Not done here: per-category OG art, reading-progress affordance, search, and audio continuity across the boundary (Phase 4).

## Phase 4 result (2026-12-07)

Complete on `feat/blog` (Tier 2, audio survives the blog boundary).

- `page-nav.js` treats `blog/` and every route beneath it as a soft-navigable family. Entering or leaving `/blog/` swaps `<main>`, the footer, the section row, and the document title in place; `sound.html` stays a full load because it takes over the audio.
- Blog stylesheets are hashed under `/blog/_astro/`. `syncStyles` identifies them by path, adds the incoming hash, and removes the outgoing one, so a soft entry gets blog styles and a soft exit drops them without touching the shared `styles.css` or `mini-player.css`.
- The URL now changes before imported markup is inserted. Site stylesheets and images use relative paths; previously, moving from `/blog/` to a site page resolved `toolkit.css` under `/blog/` and 404'd. This also protects relative images in imported content.
- `page-nav.js` had been injected a second time on every soft navigation, creating a second router with duplicate listeners. It is now in `MODULES` and loads once.
- Scene chips are handled by delegation inside `mini-player.js`, so they work after a soft entry without a blog page script. The one-off `scene-chip.ts` was removed; blog pages ship no page JavaScript.
- Canonical URLs sync with the title on soft navigation. `page-nav.js` and `mini-player.js` cache-busting versions were bumped across the site and blog.

Verified: 82/82 checks on WebKit and Firefox. Site → blog → post keeps one document and the audio clock running; starting the post's scene from the chip works after that soft entry; blog → toolkit removes the blog CSS, loads `toolkit.css` from the root, and keeps playing; a direct `/blog/` entry soft-navigates into the toolkit; Back returns to the blog in the same document with its CSS restored and no console errors.

## Phase 5 result (2026-12-07)

Complete on `feat/blog`.

- `make dist` now depends on `site`, `toolkit-data`, `blog`, and `html`. `make blog-install` wraps `npm ci`, and a missing `blog/node_modules` fails with a clear message instead of a confusing Astro error.
- CI pins Node 26.14.0 (current LTS), caches npm by `blog/package-lock.json`, runs `npm ci --prefix blog`, and runs `astro check` before any build.
- The deploy job builds the blog with `make blog` after the cached audio and toolkit steps, then runs `make html`. The 14-minute audio render is not repeated.
- The verification step now fails closed on: missing blog index, feed, post, or category output; relative nav hrefs in the blog; leftover `{{` tokens; missing blog rules in `_headers`; unresolved `@include`; and an RSS feed whose item links leave `/blog/`.
- Deploy inputs are unchanged: same `dist/`, Pages project, bindings, and secrets. There is no Worker, adapter, or new runtime.
- Docs updated: `DEPLOY.md` (pipeline, local build, caching, rollback, troubleshooting), `README.md` build commands, and `blog/README.md`.

Validated locally with the exact CI sequence: `npm ci --prefix blog`, `astro check`, `make blog`, `make html`, the shell artifact checks, and the Python manifest/feed assertions all pass. The live deploy runs on the first push to `main` after merge; rollback remains the Pages deployment rollback, since `/blog/` ships in the same artifact.






