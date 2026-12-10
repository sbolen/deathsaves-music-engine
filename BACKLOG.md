# DeathSaves backlog

**This is the canonical backlog for the whole project.** Site, toolkit, blog,
audio engine, Discord bot, video pipeline, and QA all live here. Detailed specs
stay in the linked docs; this file is the one place to see what is deferred and
what is next.

When an item ships, remove it here and keep the history in the detail doc. New
deferred work goes here first.

_Last reviewed: 2026-12-09._

## Priority key

| Priority | Meaning |
|---|---|
| **Next** | Actively queued; start here. |
| **Soon** | Should happen after the current slice or as soon as its dependency clears. |
| **Later** | Real work with no current trigger. |
| **Low** | Cleanup or opportunistic; do it when it becomes annoying. |
| **Watch** | Decide later; only act if the stated condition appears. |

To answer "what's up next," read **Next up**, then scan the **Soon** rows in
the area tables.

## Next up

1. **Discord bot M5** — recruit the first 2–5 DMs, fix what they find, grow to
   10 DMs, submit Discord App Verification, and publish the listing. See
   `discord-bot/TESTERS.md` and `discord-bot/VERIFICATION.md`.
2. **Landing page Discord section** — add it after the first tester feedback so
   the copy reflects the real bot. See `SESSION_LOG.md` (2026-12-08).
3. **Discord pre-launch operations** — health alerts, a six-hour soak, a
   migration drill, off-host snapshots, support channels, and a known rollback
   tag before public listing. See `discord-bot/VERIFICATION.md`.
4. **Automated Pages deploy** — add `CLOUDFLARE_API_TOKEN` and
   `CLOUDFLARE_ACCOUNT_ID` to GitHub Actions so `main` deploys without a manual
   Wrangler run. See `DEPLOY.md`.

## Site, launch & infrastructure

| Item | Priority | Trigger / next step | Details |
|---|---|---|---|
| Landing page Discord section | Soon | After first tester feedback: what the bot does, the Avrae bridge, the support-server invite, and a join action | `SESSION_LOG.md` (2026-12-08) |
| Automated Pages deploy from Actions | Soon | Add the two Cloudflare secrets | `DEPLOY.md` |
| iOS Safari smoke coverage | Later | Before a mobile-focused release | `SESSION_LOG.md`: hardware mute and autoplay are the known traps |
| Chromium smoke coverage | Later | Before a browser-focused release | `SESSION_LOG.md`: in-app browser review covers it today |
| `impeccable init` / `document` pass | Later | Before the next design pass | `SESSION_LOG.md` (2026-12-06): `PRODUCT.md` is only in the parent workspace; there is no `DESIGN.md` |

## Blog

| Item | Priority | Trigger / next step | Details |
|---|---|---|---|
| Pagination | Low | Revisit at 15 published posts | [Detail](#blog-pagination) |
| Blog sitemap | Later | After an SEO/discovery pass | `BLOG-PLAN.md` decision 9 |
| Branded 404 for unknown `/blog/` URLs | Later | When stray URLs matter | `BLOG-PLAN.md` risks: Cloudflare serves the root 404 today |
| Per-category OG art | Later | Before a social-sharing push | `BLOG-PLAN.md` Phase 3: one authored template per category |
| Reading-progress affordance | Low | If long posts need orientation | `BLOG-PLAN.md` Phase 3 |
| Blog search | Later | When the archive gets large | `BLOG-PLAN.md` Phase 3 |
| Post imagery and `sharp` | Later | When the first screenshot post exists | `BLOG-PLAN.md` open decisions |

### Blog pagination

Currently `/blog/` and every `/blog/category/<slug>/` page render all published
posts in one list. Pagination is not implemented, and there is no setting that
makes it appear automatically.

When it is time:

- Keep `/blog/` as page 1 and generate `/blog/page/2/`, `/blog/page/3/`, and so
  on with a dynamic Astro route.
- Use Astro's `paginate()` helper, starting with a page size of 8–10.
- Reuse `blog/src/components/Ledger.astro` for the list. Decide whether page 2+
  keeps the lead-post treatment or switches to rows only.
- Paginate category pages too if they get long; RSS can stay a full feed.
- Keep page 1's canonical URL at `/blog/` and add previous/next navigation.

Relevant files: `blog/src/pages/index.astro`,
`blog/src/pages/category/[category].astro`, `blog/src/lib/posts.ts`, and
`blog/src/components/Ledger.astro`.

## Toolkit

| Item | Priority | Trigger / next step | Details |
|---|---|---|---|
| Optional cached Open5e proxy | Later | If snapshot lag becomes a complaint | `TOOLKIT-ROADMAP.md` |
| Foundry/VTT import and export | Later | When VTT users ask for it | `TOOLKIT-ROADMAP.md` |
| Public character-sheet links | Later | Public sheets only; no D&D Beyond internals | `TOOLKIT-ROADMAP.md` |
| Optional service worker for offline use | Later | When offline table use matters | `TOOLKIT-ROADMAP.md` |
| Show and edit homebrew in the compendium | Later | When homebrew usage grows | `SESSION_LOG.md` (2026-12-07) |
| Ruleset label for duplicate rules | Low | If duplicate rows become confusing | `SESSION_LOG.md` known issues |
| Mixed-level parties | Later | When mixed-level parties are common | `SESSION_LOG.md` known issues |
| 2024 Low/Trivial difficulty label | Low | If users misread the Low floor | `SESSION_LOG.md` known issues |
| Curated encounter scene suggestions | Later | If the heuristic suggestions feel off | `SESSION_LOG.md` known issues |
| Shared statblock renderer | Low | If the compact renderer grows again | `SESSION_LOG.md` known issues |
| Re-check the Open5e conditions endpoint | Low | Next Open5e release | `SESSION_LOG.md` known issues |
| Re-check the Open5e `document__key` workaround | Low | Next Open5e release | `SESSION_LOG.md` known issues |
| Loot: campaign log of awarded items | Later | When the campaign hub records sessions | `LOOT-DROPS.md` (parent workspace) |
| Loot: table-theme weighting for item categories | Later | If item variety feels flat | `LOOT-DROPS.md` (parent workspace) |
| Loot: print-only runner loot block | Low | If runners print the loot panel | `LOOT-DROPS.md` (parent workspace) |

## Campaign hub

| Item | Priority | Trigger / next step | Details |
|---|---|---|---|
| Multiple campaigns per account in the UI | Later | When one campaign per browser is limiting | `SESSION_LOG.md` (2026-12-05): API supports multiple; UI is one per browser |
| Account deletion UI | Later | Before account features expand | `SESSION_LOG.md` (2026-12-05): D1 rows cascade manually |
| Discord campaign-state sync | Watch | Only if bot users ask; needs a separate design | `discord-bot/DESIGN.md` non-goals |

## Audio & scenes

| Item | Priority | Trigger / next step | Details |
|---|---|---|---|
| Linked limiter for preview/long-render parity | Later | If loudness mismatch matters | `SESSION_LOG.md` known issues |
| Rename the `bells` stem | Low | If a stem rename happens | `SESSION_LOG.md` known issues |
| Generic graveyard or crypt scene | Watch | Only with a specific hook; too close to dungeon/shadowfell | `MATERIAL-PLANE-ROADMAP.md` |
| Another fire/camp variant | Watch | Only if it adds something new | `MATERIAL-PLANE-ROADMAP.md` |
| Ravenloft / Domains of Dread | Watch | If a separate Dread category is justified | `MATERIAL-PLANE-ROADMAP.md` |
| Active siege or battle scene | Watch | Covered by Encounter scenes unless a new hook appears | `MATERIAL-PLANE-ROADMAP.md` |

## Discord bot

| Item | Priority | Trigger / next step | Details |
|---|---|---|---|
| Avrae bridge tester pass | Next | Install the alias in the test server; verify signature, DJ role, voice lookup, and `!ds sync` diffs | `discord-bot/AVRAE.md` |
| Message Content intent approval | Before 100 servers | The Avrae bridge uses the limited intent; request the privileged intent during App Verification | `discord-bot/VERIFICATION.md`, `discord-bot/PRIVACY.md` |
| M5 testers, verification, and public listing | Next | Recruit 2–5 then 10 DMs; submit App Verification | `discord-bot/TESTERS.md`, `discord-bot/VERIFICATION.md` |
| Pre-launch operations checklist | Soon | Before public listing | `discord-bot/VERIFICATION.md`: health alerts, soak, migration drill, off-host snapshots, support channels, rollback tag |
| Filter sweeps on crossfades | Later | If transitions need more polish | `discord-bot/DESIGN.md`, `discord-bot/TESTERS.md` |
| Native Opus encoder | Later | When stream count justifies it | `SESSION_LOG.md` (2026-12-08) |
| Physical-device test | Later | Before public listing | `SESSION_LOG.md` (2026-12-08) |
| Resolve open design questions | Later | Before public launch | `discord-bot/DESIGN.md`: public vs per-community bot, bundle vs fetch audio, DJ role, warm standby, `/scene random` and `/scene list`, Containers vs VPS |

## Video pipeline

| Item | Priority | Trigger / next step | Details |
|---|---|---|---|
| Finish the YouTube upload | Later | When the owner is ready to publish | `8-HOUR-VIDEO.md` §7 |
| Delete unused ramped/no-ramp masters | Low | After the upload | `8-HOUR-VIDEO.md` §11 |

## Not planned

These are deliberate non-goals, not backlog items:

- Blog comments or a newsletter.
- A full rules engine.
- D&D Beyond internal APIs or character-sheet reproduction.
- OGL-only content without the corresponding Section 15 compliance.
- Loot item GP prices; the SRD has no prices.
- Discord stems or per-listener mixing, recording/transcription, or a general
  music bot.

## Detail docs

- Blog: `BLOG-PLAN.md`, `blog/README.md`, `blog/PUBLISHING.md`
- Toolkit: `TOOLKIT-ROADMAP.md`
- Campaign hub: `SESSION_LOG.md`
- Loot: `LOOT-DROPS.md` (parent workspace)
- Audio scenes: `MATERIAL-PLANE-ROADMAP.md`
- Discord bot: `discord-bot/DESIGN.md`, `discord-bot/TESTERS.md`,
  `discord-bot/VERIFICATION.md`, `discord-bot/README.md`,
  `discord-bot/AVRAE.md`
- Video: `8-HOUR-VIDEO.md`
- Deploy: `DEPLOY.md`
- Design: `site/README.md`, `PRODUCT.md` (parent workspace)
