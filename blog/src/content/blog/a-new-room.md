---
title: "A new room in the same building"
description: "The first entry: what this space is for, and why the blog lives beside the engine instead of replacing it."
pubDate: 2026-12-07
category: Devlog
draft: false
scene: dungeon
---

This is the first post on the DeathSaves.rip blog. It exists so the route, the
styles, and the feed have something real to render while the rest of the site is
wired up.

Expect three kinds of entries: devlog notes about the audio engine, craft notes
about the toolkit and the site's design, and release notes when something ships.
The archive is meant to be read, not refreshed — no comments, no newsletter, no
analytics.

## Why a separate build

The site is deliberately framework-free: plain HTML assembled by a small Python
script, with one stylesheet and a handful of modules. That is a good shape for
pages that mostly show instruments and tables. It is a poor shape for an archive
of prose, where routing, frontmatter, feeds, and pagination are the whole job.

So the blog is a second, bounded toolchain that produces files into the same
deploy. It shares the site's chrome and tokens; it does not take over the
toolkit.
