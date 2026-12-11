# DeathSaves backlog

**This is the canonical backlog for the whole project.** Site, toolkit, blog,
audio engine, Discord bot, video pipeline, and QA all live here. Detailed specs
stay in the linked docs; this file is the one place to see what is deferred and
what is next.

When an item ships, remove it here and keep the history in the detail doc. New
deferred work goes here first.

_Last reviewed: 2026-12-11._

**Current state:** PRs #1–#10 are merged; `main` is `8e6566f`. Notebook Phase 4
(player-safe sharing, handouts, and JSON restore) is shipped, the D1
`share_links` migration is applied live, and Discord `/recap` + `/loot` is in
review as PR #11. The remaining reach surfaces are queued below. See
`HANDOFF.md` (parent workspace) before starting.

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

1. **Site privacy notice (after the DM expansion)** — publish a site-wide
   `/privacy` page (or extend `/bot/privacy`) covering the website's data flows:
   Cloudflare request logs, the Ko-fi CDN request, the optional encrypted D1
   sync blob, and saved encounters/homebrew. Confirm and state the no-cookie,
   no-analytics position (no consent banner is needed while that holds), and
   document erasure and retention. **Sequence this after the DM/site expansion
   PRs merge:** they touch the footer and page templates, and the notice should
   also describe the expansion's new stored data (session notes, notebook
   entities). Writing it against the merged tree avoids overlapping edits. See
   `site/about.html#privacy`, `site/bot/privacy.html`, `functions/api/sync/`,
   and `DEPLOY.md`.
2. **Discord bot M5** — recruit the first 2–5 DMs, fix what they find, and grow
   to 10 DMs running real sessions. Then clear the pre-launch checklist and
   submit App Verification when the bot approaches 100 servers; verification is
   what unlocks the public listing. See `discord-bot/TESTERS.md` and
   `discord-bot/VERIFICATION.md`.
3. **Discord pre-launch operations** — health alerts, a six-hour soak, a
   migration drill, off-host snapshots, support channels, and a known rollback
   tag before public listing. See `discord-bot/VERIFICATION.md`.
4. **DM expansion release post** — draft and publish one walkthrough of the
   conductor, table mode/display, score controls, palette/undo, notebook Phases
   0–4, and Discord recap/loot. Use `HANDOFF.md` and `SESSION_LOG.md` as the
   source of truth; follow `BLOG-PLAN.md` and `PUBLISHING.md`.
5. **Reach — pick one remaining surface** — Foundry module, remote/hybrid room
   code, or a convention one-shot kit. Discord `/recap` + `/loot` shipped in
   PR #11. Do not combine the remaining surfaces.
6. **Notebook Phase 5 — coexistence** — Markdown import, cross-search, and
   per-entity sync merge, after real usage. See `DM-EXPANSION.md` §11.

## DM session conductor

**Shipped in PR #4:** `TableEvents` + `TableAudio`, auto-score cues with the cue
toast, session run sheets, the conductor view, and the end-session recap.

**Shipped in PR #6:** table mode + player display — the safe `BroadcastChannel`
display, the shared snapshot contract, and the full-screen runner with wake lock.

**Shipped in PR #7:** duck, panic, and mood — the filter-based mood layer and
the score controls on the runner and conductor.

**Shipped in PR #8:** command palette + runner undo — the shared Cmd/Ctrl-K
surface and the bounded undo history.

**In review in PR #11:** Discord `/recap` + `/loot` — player-safe recap and
claimed-loot posts from a DeathSaves share link. The rows below are the
remaining follow-ons; see `HANDOFF.md` for the current order.

| Item | Priority | Trigger / next step | Details |
|---|---|---|---|
| Foundry VTT module | Later | License-clean scenes/stingers as playlists/macros plus encounter import; pick after Discord validation | `DM-EXPANSION.md` §6 bet 7 |
| Remote/hybrid room code | Later | Only after table mode proves the in-person loop | `DM-EXPANSION.md` §6 bet 7 |
| Convention one-shot kit | Later | When convention or demo play is a target | `DM-EXPANSION.md` §6 bet 7 |
| Between-sessions tools | Later | Travel, downtime, NPC cards, rumors; after the session loop is a habit | `DM-EXPANSION.md` §6 bet 7 |
| Smart-light / room cue | Watch | Only if a DM asks and a local bridge is acceptable; never a dependency | `DM-EXPANSION.md` §7 |

## DM notebook / campaign memory

The second track of `DM-EXPANSION.md` (parent workspace): the notebook the
session conductor writes into. It is a set of typed, linked cards — NPCs,
locations, factions, threads, items, notes, handouts — not a general wiki. The
object model and phase gates live in `DM-EXPANSION.md` §6 bet 8 and §11.

**Shipped in PRs #1–#3 and #5:** Phase 0 session memory, Phase 1 typed entities
and links, Phase 2a party/loot ledger, and Phase 2b combat history and
end-session write-back.

**Shipped in PR #9:** Phase 3 — the builder — authored generators, preview,
reroll, edit-before-save, thread truths, and encounter twist notes.

**Shipped in PR #10:** Phase 4 — the shareable layer — player-safe projection,
read-only D1 recap links, handout templates, and JSON restore.

| Item | Priority | Trigger / next step | Details |
|---|---|---|---|
| Phase 5 — Coexistence and scale | Watch | Markdown import, cross-search, per-entity sync merge; after real usage | `DM-EXPANSION.md` §11 |

Phase 5 waits for real usage. See `HANDOFF.md` for the current order.

## Site, launch & infrastructure

| Item | Priority | Trigger / next step | Details |
|---|---|---|---|
| Site privacy notice and cookie statement | Next | After the DM/site expansion PRs merge: site-wide `/privacy` covering Cloudflare logs, Ko-fi, D1 sync, and encounters; no-cookie statement; footer link | `site/about.html#privacy`, `site/bot/privacy.html`, `DEPLOY.md` |
| iOS Safari smoke coverage | Later | Before a mobile-focused release | `SESSION_LOG.md`: hardware mute and autoplay are the known traps |
| Chromium smoke coverage | Later | Before a browser-focused release | `SESSION_LOG.md`: in-app browser review covers it today |
| `impeccable init` / `document` pass | Later | Before the next design pass | `SESSION_LOG.md` (2026-12-06): `PRODUCT.md` is only in the parent workspace; there is no `DESIGN.md` |

## Blog

| Item | Priority | Trigger / next step | Details |
|---|---|---|---|
| DM expansion release post | Next | Draft and publish the walkthrough of the conductor, table mode/display, score controls, palette/undo, notebook Phases 0–4, and Discord recap/loot | `BLOG-PLAN.md`, `PUBLISHING.md`; draft in progress |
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
| Foundry/VTT import and export | Later | When VTT users ask for it | `TOOLKIT-ROADMAP.md`; `DM-EXPANSION.md` §6 bet 7 |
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

The **DM notebook / campaign memory** section above extends this hub with typed
entities and links; it is not a separate product.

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
| M5 testers, verification, and public listing | Next | Recruit 2–5 then 10 DMs; clear the pre-launch checklist, then submit App Verification near 100 servers | `discord-bot/TESTERS.md`, `discord-bot/VERIFICATION.md` |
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
- LLM-generated recaps or a model-driven DM. Recaps are templates over the DM's
  own notes; the product's promise is authored, deterministic, and
  license-clean.
- A generic music player or sample-library import; it erases the licensing moat.
- A general-purpose wiki, rich-text worldbuilding suite, or image/map storage.
  The notebook is a table-side memory, not a world bible.
- Discord stems or per-listener mixing, recording/transcription, or a general
  music bot.

## Detail docs

- Blog: `BLOG-PLAN.md`, `blog/README.md`, `blog/PUBLISHING.md`
- DM expansion: `DM-EXPANSION.md` (parent workspace) — session conductor and campaign memory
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
