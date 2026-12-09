# DeathSaves Toolkit roadmap

Status: **v4 saved encounters and homebrew shipped** (local; compendium,
builder, and runner deployed). This file records the product shape, the
decisions behind it, and the next slices.

The toolkit turns DeathSaves.rip from an ambience player into a table-side D&D
console. The differentiator is not another SRD wiki; it is the link between
rules content and sound. Every monster, spell, and condition can suggest the
scene and stinger that fit it.

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Default ruleset | **SRD 5.2 (2024)**, toggle to 5.1 (2014) | Current D&D, newest SRD, both CC-BY-4.0 |
| First slice | **Compendium + search** | Proves the data pipeline and browse UX before tools |
| Data strategy | **Build-time snapshot** | Fast, offline-capable, no runtime dependency, kind to Open5e |
| Content scope | **CC-BY-4.0 documents only** | Avoid OGL 1.0a Section 15 compliance for v1 |
| Framework | **None** | Matches the existing static site; no page build step |
| Color | **OpenColor, contrast-checked** | One palette family per meaning; shades chosen per mode |

## Architecture

```
Open5e v2 API  ──▶  scripts/sync_open5e.py  ──▶  site/data/open5e/*.json
                                                        │
site/toolkit.html  + toolkit.js  + toolkit.css  ◀───────┤
site/encounter.html + encounter.js + encounter.css ◀────┤
site/runner.html + runner.js + runner.css        ◀──────┘
        │
        └──▶ site/audio/manifest.json + site/data/audio-map.json
```

- `scripts/sync_open5e.py` fetches SRD 5.2 and 5.1, normalizes each resource,
  writes one JSON file per resource, and builds `search.json`.
- The sync enforces minimum counts. An upstream regression fails the build
  instead of shipping an empty compendium.
- The API currently ignores `document__key` on `items` and `magicitems`, so the
  script filters those records itself.
- 5e conditions are not exposed by the v2 `conditions` endpoint (it contains
  A5E conditions). The script reads the `ConditionDescription` fixtures from
  the Open5e repository instead.
- The browser never calls Open5e. `site/data/open5e/manifest.json` is the
  contract; the page loads one resource file at a time.
- `site/data/audio-map.json` is hand-curated editorial data: creature type and
  environment to scenes, spell school to stinger, condition to stinger.
- `?scene=<key>` on the home page opens the player with that scene selected.
  The toolkit uses it for "Suggested audio".
- `scripts/build_site.py` copies `site/` to `dist/` and inlines the shared
  header/footer partials. The header is one file (`site/_partials/header.html`)
  with `section` and `page` parameters, so the five pages cannot drift.
- `site/mini-player.js` is injected on the compendium, encounter builder, and
  runner. It persists scene playback in `sessionStorage` across those tool
  pages; the player lives in the corner and hands off scenes to `?scene=<key>`.
- `site/runner.js` expands the encounter URL into individual combatants, rolls
  initiative, tracks HP/conditions/rounds, and stores runtime state per
  encounter signature in `localStorage`.

### File map

| Path | Role |
|---|---|
| `scripts/sync_open5e.py` | Fetch, normalize, validate, emit JSON + search index |
| `scripts/build_site.py` | Inline shared partials and assemble `dist/` |
| `site/_partials/header.html` | Primary nav, hub subnav, theme bar |
| `site/_partials/footer.html` | Shared footer and support slot |
| `site/nav.js` | Mobile disclosure and Audio scroll-spy |
| `site/mini-player.js` | Persistent corner player for the tool pages |
| `site/toolkit.html` | Page shell, controls, legal section |
| `site/toolkit.js` | Router, filters, renderers, audio handoff |
| `site/toolkit.css` | Master-detail layout, statblock, mini-player styles |
| `site/encounter.html` | Encounter shell: party, search, roster, summary |
| `site/encounter.js` | XP math, URL state, statblocks, audio suggestions |
| `site/encounter.css` | Builder layout, difficulty meter, print styles |
| `site/runner.html` | Runner shell: turn panel, initiative list, stingers |
| `site/runner.js` | Combatant state, HP, conditions, rounds, persistence |
| `site/runner.css` | Runner layout, combatant cards, conditions, print sheet |
| `site/saved-encounters.js` | Local-first named rosters, mirrored to D1 |
| `site/saved-encounters-ui.js` | Save form and saved-encounter library, shared by builder and runner |
| `site/homebrew.js` | Local-first custom monsters, mirrored to D1 with `kind=homebrew` |
| `site/homebrew-ui.js` | Homebrew editor, list, and add-to-encounter controls |
| `site/legal.js` | Shared Sources & Licenses cards from the manifest |
| `site/data/open5e/manifest.json` | Documents, counts, licenses, filenames |
| `site/data/open5e/search.json` | One row per entry: key, type, doc, name, meta, text |
| `site/data/open5e/*.json` | One normalized array per resource |
| `site/data/audio-map.json` | Curated sound suggestions |

## Licensing

Only CC-BY-4.0 content is synced. The verbatim WotC attribution statements are
stored in the manifest and rendered in the toolkit's legal section. The SRD
content is **not** covered by the project's MIT license; see `LICENSING.md`.

Do not add OGL-only documents (Kobold Press, Monstrous Menagerie, etc.) without
implementing OGL 1.0a Section 15 notices. A5E's Adventurer's Guide, Dungeon
Delver's Guide, and Gate Pass Gazette are dual-licensed, but mixing A5E
mechanics into a 5e toolkit is a product decision, not a free addition.

Every page that uses the snapshot must render the full **Sources & Licenses**
block from `site/legal.js` and `data/open5e/manifest.json`, not a one-line
credit. The toolkit and encounter builder both do; keep it that way.

## Shipped — v1 compendium

- [x] Open5e sync with SRD 5.2 + 5.1 (3,419 entries)
- [x] Monsters, spells, magic items, equipment, rules, conditions, classes,
      species, backgrounds, feats
- [x] Client-side search over one compact index, `/` and `⌘K` shortcuts
- [x] Type chips and source filter with live counts
- [x] Deep links: `toolkit.html#/creature/srd-2024_aboleth`
- [x] Statblock, spell, item, rule, class, species, background, feat, and
      condition renderers
- [x] Markdown including tables and dice notation
- [x] Per-entry source and license badges
- [x] Curated audio suggestions with in-page previews and `?scene=` deep links
- [x] Verbatim CC-BY-4.0 attribution
- [x] Build step in `.github/workflows/deploy-pages.yml`

## Shipped — v2 encounter builder

- [x] Party size and level inputs
- [x] XP budget and difficulty for 2024 (Low / Moderate / High) and 2014
      (Easy / Medium / Hard / Deadly), clearly labeled
- [x] 2014 monster-count multiplier with the under-3 / 6+ party adjustment
- [x] Add monsters from the compendium to a local encounter
- [x] Filter the monster search by challenge rating
- [x] Quick-add generic CR slots for XP budgeting, with no-statblock handling
- [x] Roster with quantity controls and per-monster XP
- [x] Combined statblock view and print stylesheet
- [x] Scene and stinger recommendation from the encounter's mix
- [x] Share an encounter in the URL (no backend)
- [x] `localStorage` persistence and ruleset remapping by monster name
- [x] `Add to encounter` links from the compendium and `Full statblock` links
      back from the builder

## Shipped — two-hub navigation & mini player

- [x] Audio · Toolkit · About primary nav with a second-row nav for each hub
- [x] Shared header/footer partials assembled into `dist/` by
      `scripts/build_site.py`
- [x] Mobile nav disclosure and Audio section scroll-spy
- [x] Persistent mini player on the compendium, encounter builder, and runner
- [x] Scene playback survives navigation between the tool pages
      (`sessionStorage`, with a paused fallback when autoplay is blocked)
- [x] Scene and stinger previews hand off to the full player with `?scene=<key>`

## Shipped — v3 table runner

- [x] Add players inline with name, max HP, and Dexterity modifier; rename them
      on the card and adjust max HP from More
- [x] Party persistence separate from the encounter signature, including
      party-only sessions with no monster roster
- [x] Encounter seats carried into the runner at the top, named inline, and
      saved per campaign so a sync code restores the same party next session
- [x] Initiative order with dexterity tiebreak, manual entry, and sort control
- [x] HP, temporary HP, damage/heal controls, and Bloodied/Down states
- [x] Condition pips with creature condition-immunity checks
- [x] Current turn, round counter, and previous/next controls
- [x] Legendary action tracker and lair-action reminder, reset on a new round
- [x] Stinger hotkeys (`1`–`0`, `L`, `B`) wired to the existing library
- [x] Full stinger palette and suggested scene/stinger from the encounter mix
- [x] `localStorage` persistence per encounter, including the current combatant
- [x] Printable initiative/HP sheet
- [x] `Run this encounter` handoff from the encounter builder

## Shipped — saved encounters and homebrew

- [x] Named rosters, local-first in `localStorage` and mirrored to D1 under
      SHA-256(sync code); no code means nothing leaves the browser
- [x] `saved_encounters` table with `kind`, one owner id shared with the
      campaign sync; last-write-wins merge with a 409 conflict path
- [x] Save, rename, load, run, and a two-step delete in the builder; the saved
      id rides in the URL so the runner restores per-roster table state
- [x] Homebrew monster editor: name, size, type, CR, AC, HP, speed, six
      abilities, traits, and actions
- [x] Homebrew monsters merge into builder search and both rulesets, and run
      in the table runner with HP, initiative, and condition immunities
- [x] Homebrew uses the same owner and conflict rules; caps count per kind

## Later — v4 integrations

- [ ] Optional cached proxy to Open5e for content newer than the snapshot
- [ ] Import/export for Foundry and other VTTs
- [ ] Character sheet links (public sheets only; no D&D Beyond internal APIs)
- [ ] Optional service worker for offline table use

## Later — Discord bot

The first surface that is not the website. DMs already run games in Discord; a
slash-command bot that joins a voice channel and plays scenes and stingers puts
the license-clean, loop-safe audio in the room without a second screen. The
trial build is in `discord-bot/`; M5 testers are next.

- [x] Design and hosting sketch — `discord-bot/DESIGN.md`,
      `discord-bot/HOSTING.md`; trial host: RackNerd 6 GB, Chicago, 2–5 testers
- [x] M1 — `/scene`, `/stop`, join/leave, one looping scene
- [x] M1.5 — SQLite state, resume on boot, `/now`
- [x] M2 — manifest autocomplete, two-deck crossfade matching the site
- [x] M3 — `/stinger`, `/volume`, `/now`, rate limits
- [x] M4 — Docker, preflight, health/metrics, hashed logs, pinned image,
      deploy/rollback scripts, soak harness, migration runbook — see
      `discord-bot/RUNBOOK.md`
- [ ] M5 — 10 friendly DMs, then Discord App Verification and public listing.
      Privacy and terms are live at `/bot/privacy` and `/bot/terms`; the
      tester and verification checklists are in `discord-bot/TESTERS.md` and
      `discord-bot/VERIFICATION.md`. The support server, testers, and
      verification remain owner-side.

Hosting is a VPS or Fly machine, not Cloudflare Pages: the Gateway websocket
and Discord voice need a long-lived process. `discord-bot/HOSTING.md` sizes it
for 1, 10, 100, and 1,000 users.

## Backlog — homepage

- [ ] Use Impeccable to add a Discord bot section to the landing page: what it
      does, the support-server invite, and a join action. Run the design pass
      after the first tester feedback so the copy reflects the real bot.

## Non-goals

- Reproducing D&D Beyond character sheets or its undocumented Maps API.
- A full rules engine. The toolkit is a reference and a table aid, not a
  rules adjudicator.
- Shipping OGL-only content without the corresponding license compliance.
