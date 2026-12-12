---
title: "How the blog was built"
description: "A second toolchain beside the Python site, five passes from spike to deploy, and the quality and privacy rules it had to keep."
pubDate: "2026-12-07 11:10"
category: Devlog
draft: false
scene: dungeon
---

The blog is the first part of DeathSaves.rip that is not assembled by the
Python script. Everything else on the site — the landing page, the sound hub,
the toolkit, the campaign page — is plain HTML with two shared partials inlined
at build time. That shape is deliberate, and it is a poor fit for an archive of
prose.

So the blog is a second toolchain, kept in its own directory, with a narrow job:
turn Markdown into pages, a feed, and nothing else. It shares the site's chrome
and tokens. It does not take over the engine, the player, or the toolkit.

## Astro, specifically

The blog is an [Astro](https://astro.build/) 7.4.14 project in `blog/`. Astro's
static output is just files, which is why it fits: the site already deploys a
directory of files to Cloudflare Pages. The blog adds no adapter, no database,
no worker, and no client framework.

Content collections give the posts a validated frontmatter schema: title, dek,
date, category, draft state, and an optional scene. A category is one of four
fixed sections, and category pages are generated only when a published post
files under them. RSS comes from `@astrojs/rss`; assets are hashed under
`/blog/_astro/`. There is no CMS, no React or Vue, no Tailwind, and no
analytics library.

`base: '/blog'` lets one project own every URL beneath `/blog/`. The build
writes `blog/dist/`, and `scripts/build_site.py` copies it into `dist/blog/`
after assembling the rest of the site. One deploy artifact, one Pages project.

## The spike, then five passes

Before touching shared code, a half-day spike proved the riskiest part: that
Astro's `_astro` URLs, canonical links, and feed would land correctly under
`/blog/` when copied into the existing `dist/`. They did. The spike also caught
a timezone bug: a post dated the 7th rendered as the 6th until dates were
formatted in UTC.

Then came five passes.

**One: chrome.** The header and footer are single-source partials in the Python
build. The blog needed the same markup at a nested route, so the partials became
root-absolute and the blog renders them through a small build-time module. No
second navigation list exists. The player's audio and `sound.html` paths became
root-absolute at the same time, so the Play control works from any depth.

This pass also produced the most useful infrastructure surprise: Cloudflare
*appends* every matching `Cache-Control` rule in `_headers`. A broad `/blog/*`
no-cache rule turned the hashed stylesheet into `immutable, no-cache`. The
broad rule is gone; the immutable asset rule and the RSS cache rule now stand
alone.

**Two: content.** The schema, draft filtering, category routes, ledger
component, feed, and an `npm run new` scaffold. Drafts render in development and
are absent from the production index, category routes, and RSS. The section row
is generated from the posts, not hard-coded.

The dev server needed its own correction. Astro serves public files under the
base path in development, so the layout prefixes the shared styles and scripts
with `/blog` only while developing; production markup stays root-absolute.

**Three: design.** The index is a ledger — a lead entry, then ruled rows with
date, title, dek, and category — rather than a card grid. Post copy is Uncut
Sans with Sorts Mill Goudy for headlines, matching the rest of the site. A
scene chip at the end of a post starts that post's scene in the mini player,
with a plain link to the sound hub when JavaScript is unavailable.

<figure>
  <img src="/blog/images/blog-built/ledger.jpg" alt="The blog index with a lead entry for the newest post and ruled rows for the archive" width="1600" height="1000" decoding="async">
  <figcaption>The ledger: a lead entry for the newest post, then ruled rows with date, title, dek, and category. No card grid, no stock imagery, no gradient hero.</figcaption>
</figure>

The quality checks were the point of this pass. Every primary text role was
measured against all ten Theme Alignment palettes in both light and dark, and
each measured role clears 4.5:1. Lighthouse scored 100 for accessibility, best
practices, and SEO on the index and a post. The browser suite grew to cover the
blog routes and the scene chip.

**Four: the router.** The site already swaps `<main>` in place so the player
keeps running between pages. The blog joined that router, which meant teaching
it about hashed blog stylesheets and blog URLs. Two defects surfaced: leaving
`/blog/` resolved relative site styles under `/blog/` and 404'd, because the URL
changed after the markup was imported; and the router was injecting itself a
second time on every swap. Both are fixed, and scene chips are handled by the
player's delegated listener so they work after a same-document page change
without a blog-specific script.

**Five: ship.** Node 22.23.4 is pinned in CI, the blog is type-checked before
the build, and `make dist` now includes it. The deploy verifies that the blog
index, feed, a post, and a category page exist; that navigation stays
root-absolute; that no template tokens leaked; and that every feed item stays
under `/blog/`. The 14-minute audio render is not repeated, the Pages project
and secrets are unchanged, and rollback is the normal deployment rollback
because the blog ships in the same artifact.

## What did not change

The blog adds no accounts, analytics, ad scripts, tracking pixels, comments, or
newsletter. It is static files like the rest of the site. Theme, color mode, and
player volume still live in local storage; nothing about reading a post is sent
anywhere. Fonts are self-hosted. The only third-party request is the Ko-fi
support widget that already appears in the footer on every page.

Quality is held by the same mechanisms as the rest of the site: one set of
tokens, one header and footer, the same ten palettes and light/dark modes, and
automated checks that run in both WebKit and Firefox. At the end of the router
pass the suite was 82 checks, including audio continuing from the site into the
blog and back out again.

## What this place is for

This is where the project explains itself: how the audio engine works, why the
toolkit behaves the way it does, what changed in a release, and what a session
actually looked like at the table. Feature notes and shipping updates for both
the site and the engine belong here too, including what is next and roughly
when it should land. It is a place to learn about the project, not a marketing
feed.

If that is useful, the [RSS feed](/blog/rss.xml) is the honest way to follow it.
For the wider picture, the [About page](/about.html) covers the suite, the
privacy model, and the licenses, and the [Colophon](/colophon.html) documents
the type and color system this blog inherits.
