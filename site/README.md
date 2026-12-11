# DeathSaves.rip — static player

Plain HTML, CSS, and JavaScript. No framework, but the shared header and footer
are inlined by `scripts/build_site.py` before deploy. The engine generates the
audio; this folder presents it.

## Build the audio

From the engine directory:

```
./scripts/build_site_audio.sh
# or
make site
```

That renders:

- `audio/{scene}/mix.mp3` — 60 s previews of all scenes;
- `audio/stingers/*.mp3` — the stinger library;
- `audio/dungeon-demo/stems/*.mp3` — a 30 s four-stem set for the browser
  crossfader;
- `audio/manifest.json` and `audio/dungeon-demo/stem-manifest.json`.

The script deletes the WAV intermediates so the folder stays around 11 MB. For
VTT delivery, render WAV stems with the engine instead; the MP3s here are a
preview, not the master.

## Assemble the pages

`site/` is the source, but every page shares a header and footer. Those live
in `site/_partials/` and are inlined at build time:

```
make html          # python3 scripts/build_site.py
```

The script copies `site/` (including the generated `audio/` and `data/` folders)
to `dist/`, replaces the `<!-- @include header ... -->` and
`<!-- @include footer -->` comments, and adds the current-page state. The
navigation config is in `scripts/build_site.py`, so adding a tool to the Toolkit
hub is a one-line change.

`make dist` runs the full pipeline in order: audio, SRD data, then the page
assembly. `make deploy` builds `dist/` and deploys it.

## Copy voice

The site is written by Stephen Bolen, solo. Use first person singular ("I",
"me", "my") for the maker's voice. Do not use the editorial "we" for the
project; keep a plural "we" only when it literally means a group in a story.

## Run locally

Fetch and Web Audio need HTTP, not `file://`. Serve the assembled output:

```
make html
python3 -m http.server -d dist 8000
# open http://localhost:8000/
```

If you are only editing the SRD data or audio, `site/` still has the raw source
pages, but they contain the include comments until `make html` runs.

## Deploy

`dist/` is static, so any static host works. For Cloudflare Pages, see
`../DEPLOY.md` and `../.github/workflows/deploy-pages.yml`. The short version:

- create a Pages project named `deathsaves` (or change `wrangler.toml`);
- add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as GitHub secrets;
- push to `main`; the workflow builds `audio/` and `data/`, runs `make html`,
  and deploys `dist/`;
- attach `deathsaves.rip` as a custom domain in the Pages project.

`_headers` sets a one-hour audio cache and no-cache manifests. `_redirects`
contains a `www` → apex fallback; the live Cloudflare zone currently uses a
Page Rule for that redirect. The page reads `audio/manifest.json`, so
re-running the build is enough to update the track list.

## What the page does

- **Scenes** — two streaming decks, `loop = true`, with an equal-power
  crossfade between them. Scene metadata (`game_state`, `intensity`, and
  optional `transition` hints) chooses a short fade plus lowpass sweep for
  distant/high-intensity changes, or a longer fade for calming/far-key shifts.
  Every mix is already loop-safe in the WAV master; the MP3 preview inherits
  the same fold. Fades are a 24-point linear-ramp chain (audibly equal-power)
  rather than `setValueCurveAtTime`, so a new selection can retarget a fade
  mid-flight in every engine. `scene-prefetch.js` warms a mix (`fetch`, 150 ms
  hover dwell) when a card is hovered or keyboard-focused, so the incoming deck
  usually starts from cache; the landing page's four scene chips use the same
  helper.
- **Stems** — the four dungeon stems are fetched, decoded with
  `AudioContext.decodeAudioData`, and started from one `currentTime` with a
  `loop = true` buffer source per stem. Faders and mutes drive per-stem
  `GainNode`s. This is the Foundry/Roll20 workflow in miniature.
- **Stingers** — each button creates a fresh `Audio` element so a DM can
  retrigger or overlap a hit. Peak-normalized to −0.9 dBFS so they cut through
  the bed. Each is also routed through the shared `AnalyserNode`, so the player
  bar meter reacts to stingers. An **Auto-stinger** toggle above the grid scores
  scene changes: entering combat plays `roll_for_initiative`, entering a boss
  plays `boss_reveal`, and changes within an encounter stay quiet. The setting
  persists in `TableState`; a scene picked from silence never fires.
- **Player bar** — appears after the first scene selection; loops the bed and
  pauses the stem mixer so two beds never play at once. Its EQ visualizer is a
  canvas fed by a single `AnalyserNode` tapping the master output, so it shows
  the bed or the stems with a log-spaced 28-band spectrum. The draw loop idles
  down and stops when nothing is playing.
- **About** — `about.html` is a separate static page. It indexes the whole
  suite, explains the player, stems, and stingers, walks through the
  compendium, encounter builder, table runner, and campaign hub, and covers
  privacy, licensing, the build, and development.

## Navigation

The header has three hubs plus About: **Sound**, **Toolkit**, **Campaign**, and
**About**. Campaign is a real page (`campaign.html`); each hub gets a second-row
nav for its own pages:

- Sound → Scenes, Stems, Stingers (in-page anchors; `nav.js` marks the section
  on screen).
- Toolkit → Compendium, Encounter Builder, Table Runner.

The header, footer, and theme bar are `site/_partials/header.html` and
`site/_partials/footer.html`. `scripts/build_site.py` inlines them and adds
`aria-current` from the include's `section` and `page` attributes. Add a tool by
adding one entry to `SECTIONS` in that script; do not copy the header into a
page. `nav.js` handles the small-screen disclosure and the Sound scroll-spy; the
nav stays visible without JavaScript.

The standalone **Play** control in the header is wired by `site-play.js`: it
resumes the saved scene through the shared player, on the sound hub as
everywhere else, or falls back to `sound.html`. It mirrors playback state as
Play or Pause.

## Landing page

`index.html` is the landing page. It leads with a static composite of the real
workbench (search, encounter builder, scene panel, and an initiative strip) and
then walks the handoff, the campaign thread, the sound, and the receipts. The
composite is deliberately non-interactive and marked `role="img"`, so no fake
button promises a click; the live controls sit in the hero and the sections.

The audio hub moved to `sound.html`. Old `/#scenes`, `/#stems`, `/#stingers`, and
`/#build` links are forwarded to the matching anchor on `sound.html` by a small
inline script before paint, so existing links keep working.

Landing-only styles live in `site/landing.css`; everything else uses the shared
tokens in `styles.css`.

The page's social card is `site/images/og/landing-1200x630.jpg`, wired through
`og:image` and `twitter:image`. The source layout is
`../assets/social/og-landing.html`; re-render it at 1200×630 after changing
the proof counts.

## Campaign hub

`campaign.html`, `campaign.js`, `campaign-state.js`, and `campaign.css` keep a
library of campaigns per browser in localStorage (`deathsaves.campaigns.v2`).
Each campaign holds sessions with a scene, an optional encounter link or code,
notes, and one session marked next. Tabs switch campaigns; the active campaign
owns the arc, editor, and table card. “New campaign” opens an inline form, the
title renames in place, and deleting one campaign is a two-step inline
confirmation.

The empty state can seed a five-session example. “Start this session” sets the
table scene and offers the encounter; the landing shows the active campaign's
arc when the library is not empty.

The v2 key replaced a single campaign under `deathsaves.campaign.v1`. Reading
the old key migrates it into the library and removes the old key. A sync blob
written before the change decrypts to a bare campaign; `normalise()` accepts
both shapes.

## Sync codes

The library is local-first. To carry it between devices, `sync.js` generates a
16-character code (four groups of four), derives an AES-GCM key with PBKDF2
(250,000 iterations, SHA-256), and encrypts the whole library JSON in the
browser. The server stores only `{salt, iv, ciphertext}` under `SHA-256(code)`
in the D1 table `sync_blobs`. The code itself never leaves the device. One D1
row holds the whole library, so one code carries every campaign.

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/sync/:id` | PUT | Upsert the encrypted blob; 409 when the server copy is newer |
| `/api/sync/:id` | GET | Return the encrypted blob |
| `/api/sync/:id` | DELETE | Remove the blob |

Losing the code means the cloud copy cannot be read. Anyone with the code can
read and change every campaign. There is no account, no email, and no recovery.

Joining a code merges the browser's campaigns into the code by campaign id
(the newer `updatedAt` wins) and pushes the union back. Deleting the sync code
calls `DELETE`, forgets the code, and clears the local library after a typed
confirmation; **Disconnect** leaves both the cloud copy and local work in place.
Deleting one campaign updates the synced copy on the next push.

Setup (once per account):

```
npx wrangler d1 create deathsaves
npx wrangler d1 execute deathsaves --remote --file schema.sql
```

`wrangler.toml` binds `DB`. The Pages deploy token needs **Pages: Edit** and
**D1: Edit**. Local development:

```
npx wrangler d1 execute deathsaves --local --file schema.sql
npx wrangler pages dev dist --port 8788 --d1 DB=<database-id>
```

## Mini player

`mini-player.js` injects one `<audio>`-backed player at the bottom-right of
every page. Clicking an audio suggestion loads it there and animates the chip's
play dot. Scenes loop; stingers do not.

The sound hub is the one page whose audio comes from its own engine: two
crossfading Web Audio decks, a four-stem mixer, and one-shot stingers. It loads
`mini-player.js` too and hands that engine to the player with
`MiniPlayer.setEngine({ toggle, launch, seek, setVolume, stop, snapshot,
analyser })` at startup. In bridged mode the player creates no `<audio>`
element, skips its own storage writes, reads the hub's snapshot on every
change, and draws its EQ from the hub's existing `masterAnalyser`, so the hub
looks and behaves like every other page without giving up crossfades or stems.
The centered `.player-bar` markup and styles are gone. A first visit opens the
bar wide for the first scene; after that, a view chosen anywhere — expanded or
minimized — is respected on the hub too.

**Open full player** expands that same player into a bar docked across the
bottom of the current page. It is a view change, not a navigation: the scene
keeps playing, the page stays put, and neither the scene nor its position
changes. **Minimize** — or Escape from the bar — returns it to the corner
card. The expanded view is written to `localStorage` under
`deathsaves-mini-view`, so it survives soft navigation, reloads, new tabs, and
any scene change until the visitor picks the other view. The card's transport,
meter, seek, and volume are the same controls in both views; the expanded bar
aligns them to the page's content grid and clears the page bottom with a
`player-expanded` body class.

The panel carries a 32-band EQ across its own row, between the title and the
seek bar. It reads real data: the first play (or the first click anywhere on the
page) builds a small Web Audio graph — element → gain → analyser → speakers — so
the meter follows the scene, not a decorative animation. Volume moves to the
gain node when that graph is alive, because a routed media element ignores
`volume`. Browsers only start an `AudioContext` from a gesture, so a scene the
page restored and resumed by itself shows the meter at rest until the visitor
presses something; the meter is honest about silence either way. Colors come
from the shared `--viz-low` / `--viz-mid` / `--viz-high` tokens, so themes and
light mode repaint it, and `prefers-reduced-motion` drops it to a few updates a
second. Stingers hide the seek row, since a one-shot has no place to seek.

Playback state is written to `sessionStorage` under `deathsaves-mini-player`
(on `timeupdate` every 1.5 s, and on `pagehide`). Moving between the site's pages
does not reload the document — `page-nav.js` swaps the main region in place, so
the `<audio>` element and the Web Audio graph above keep running without a gap.
That state is still written for a real reload, a new tab, and `sound.html`.

The durable copy lives in `localStorage` under `deathsaves.table.v1`
(`table-state.js`): the active scene and its position, the four stem levels, the
master volume, and the last tool opened. On a new visit the player restores that
scene paused, so one click on the header Play (or the player) resumes it.
Nothing syncs; closing the player clears the scene but keeps the stem and
volume preferences. `sound.html` reads and writes the same record, so the scene
and faders match wherever you open them.

The player exposes Media Session metadata and play/pause handlers where
available. Styles now live in `mini-player.css` rather than `toolkit.css`.

## Page navigation

`page-nav.js` turns same-origin links between `index`, `about`, `colophon`,
`campaign`, `toolkit`, `encounter`, and `runner` into same-document navigation:
it fetches the destination, swaps `<main>` and the footer, carries over the
header's current item and section row, swaps the page stylesheet, and runs the
destination's page scripts again. The point is the player: the document, the
audio element, and the audio graph survive the trip, so a scene does not stop
when the table opens the compendium mid-fight.

- Shared modules (`theme.js`, `nav.js`, `table-state.js`, `campaign-state.js`,
  `sync.js`, `mini-player.js`, `site-play.js`) load once. Everything else is a
  page behaviour and re-runs on entry.
- Page scripts wrap themselves in a function so a second run cannot collide
  with the first, and they register anything bound outside their own markup
  through `SiteNav.hold()` / `SiteNav.onLeave()` so it can be released.
- The header is not replaced — only its current item, section row, and wordmark
  target — so the theme selector, the header Play button, and the nav disclosure
  keep the elements they bound.
- Scroll positions are stored on each history entry and restored on Back, and
  cross-page hash links scroll after the swap.
- Leaving the landing while its workbench demo is playing hands that scene to
  the mini player at the same position (`SiteNav.onNavigate` runs inside the
  click, while the browser still counts it as a gesture).
- `sound.html` is not in the set: its Web Audio engine and scene browser are a
  deliberate full-page destination. Any failure — an unsupported link, a failed
  fetch, a missing `<main>`, a script that will not load — falls back to a
  normal navigation.


## Toolkit

`toolkit.html`, `toolkit.js`, and `toolkit.css` are a second static page: a
searchable SRD compendium (monsters, spells, magic items, equipment, rules,
conditions, classes, species, backgrounds, feats) for SRD 5.2 and 5.1.

- `../scripts/sync_open5e.py` writes `data/open5e/{resource}.json`,
  `data/open5e/search.json`, and `data/open5e/manifest.json`. Run
  `make toolkit-data` from the engine directory; the deploy workflow does it
  automatically.
- `data/audio-map.json` is curated, not generated. It maps creature types and
  environments, spell schools, and conditions to scene and stinger keys.
- The page loads the manifest and search index once, then one resource file per
  type on demand. Hash routes (`#/creature/srd-2024_aboleth`) are shareable and
  work with Cloudflare Pages' automatic `.html` → clean-URL rewrite
  (`/toolkit`).
- Results render 30 at a time. The footer reports how many are showing and
  offers **Show more**, so a large source never becomes one endless scroll. On
  desktop the search and filters dock to the top of the viewport and the results
  and detail panes fill the screen beneath them.
- Audio chips play `audio/{scene}/mix.mp3` and `audio/stingers/*.mp3` in the
  persistent mini player, which expands in place for the bigger controls. The
  scene browser and stem mixer stay on `sound.html`.
- The legal section renders the CC-BY-4.0 attribution from the manifest. Do not
  add OGL-only content without the corresponding notices.
- `_headers` caches `/data/open5e/*` and `/data/audio-map.json` for an hour;
  `toolkit.html` and `toolkit.js` revalidate so a deploy is visible immediately.

## Encounter builder

`encounter.html`, `encounter.js`, and `encounter.css` build on the same snapshot
and audio manifest as the toolkit.

- Party size/level drive the 2024 XP budget (Low / Moderate / High) or the 2014
  thresholds (Easy / Medium / Hard / Deadly) with the monster-count multiplier
  and the under-3 / 6+ party adjustment.
- Monster search reads `data/open5e/search.json`; statblocks read
  `data/open5e/creatures.json`. No runtime API calls.
- State lives in the URL (`?rules=2024&party=4&level=5&m=key~2,...`) and in
  `localStorage` under `deathsaves-encounter-v1`. Switching rulesets remaps
  monsters by name where both SRDs have them.
- The summary panel recommends scenes and a stinger from
  `data/audio-map.json`; chips preview them in the persistent mini player.
- **Copy campaign code** copies the bare `?rules=&party=&level=&m=` payload for
  the campaign day ledger; **Share link** copies the full builder URL.
- `Print` hides the builder and prints the summary plus statblocks.
- Cloudflare Pages serves `/encounter` from `encounter.html` automatically; do
  not add a rewrite (it causes a self-redirect loop).

## Table runner

`runner.html`, `runner.js`, and `runner.css` are the at-the-table tracker. The
Encounter Builder's **Run this encounter** link opens it with the same
`?rules=&party=&level=&m=` state, and the page also runs on its own for a
party-only session.

- **Players.** Add a player from the initiative panel with a name, max HP, and
  Dexterity modifier. Player cards reuse the combatant card and gain a Rename
  control plus a max-HP control in More. The party is stored separately from
  the encounter signature, so it follows the table across encounters.
- **Initiative.** Roll d20 + Dexterity for every combatant, sort high-to-low
  with a Dexterity and then name tiebreak, or enter values manually. `Sort by
  initiative` reorders after edits.
- **HP.** Current/max, temporary HP, quick `−5/−1/+1/+5`, and a custom amount.
  Damage spends temporary HP first. Bloodied and Down states use text badges,
  not color alone.
- **Conditions.** The 15 standard conditions as toggle pips; conditions the
  creature is immune to are disabled. Active conditions appear as removable
  pills.
- **Rounds.** Current turn, previous/next, and a New round button. Wrapping or
  starting a new round resets legendary and lair reminders.
- **Boss reminders.** Creatures with `LEGENDARY_ACTION` entries get a 3/round
  legendary tracker plus the action names; legendary or lair-text creatures get
  a once-per-round lair reminder.
- **Stingers.** The quick palette maps `1`–`0`, `L` (lair action), and `B` (boss
  reveal) to the stinger library. The full 49-entry library is in the
  expandable panel. Stingers layer over the scene in the mini player, and the
  hotkeys are ignored while focus is in a text field.
- **Suggested audio.** The runner reuses the encounter's creature mix to
  suggest a scene and stinger from `data/audio-map.json`.
- **Data.** The runner reads `data/open5e/creatures-runner.json`, a trimmed
  index (name, HP, DEX, condition immunities, legendary/lair markers, and audio
  hints) written by `scripts/sync_open5e.py`. It is about 14 KB gzipped, so the
  runner does not parse the full creature snapshot on every visit.
- **Persistence.** Runtime state is stored per encounter signature under
  `deathsaves-runner-v1` in `localStorage`, including the current combatant id
  so a reload resumes on the same turn. The party lives under
  `deathsaves-runner-party-v1` so it survives an encounter change. `Reset`
  clears that encounter's saved state and restores party HP.
- **Print.** Produces a clean initiative/HP sheet. The runner loads
  `mini-player.js` so the scene bed can keep playing while you run the fight.
- Cloudflare Pages serves `/runner` from `runner.html` automatically; do not add
  a rewrite.

## Sources & Licenses

`legal.js` fills the `#legal-docs` grid from `data/open5e/manifest.json`. The
toolkit, encounter builder, and table runner all include:

- a `.section.toolkit-legal` block with the heading and lede;
- `<div class="legal-grid" id="legal-docs">`;
- `<script src="legal.js" defer>`.

Any new page that reads the SRD snapshot should include the same block and
script. The cards carry the verbatim CC-BY-4.0 attribution; do not replace them
with a one-line credit.

## Themes

Every page carries a theme selector under the header navigation. There are ten
palettes: Default (orange + yellow) plus the nine alignments, each mapped to an
OpenColor hue:

| Theme | OpenColor hue |
|---|---|
| Default | orange + yellow |
| Lawful Good | teal |
| Neutral Good | green |
| Chaotic Good | lime |
| Lawful Neutral | indigo |
| True Neutral | blue |
| Chaotic Neutral | cyan |
| Lawful Evil | grape |
| Neutral Evil | pink |
| Chaotic Evil | red |

- Palettes live in `styles.css` as `--accent`, `--highlight`, `--glow`, and
  `--viz-*` tokens on `[data-theme]` selectors. Body text is faintly tinted with
  the hue; secondary copy uses neutral OpenColor gray-5 (`#adb5bd`) on dark so
  the page keeps its color mostly in the accents. The default palette uses
  OpenColor orange-6 with a yellow-5 highlight.
- Semantic colors are OpenColor families too. `styles.css` exposes
  `--difficulty-*` tokens: low/easy is teal, moderate/medium is yellow,
  high/hard is orange, deadly is red, and trivial is gray. Dark mode uses
  shade-4/5; light mode uses shade-9, with the yellow and orange shades
  darkened slightly to clear 4.5:1 on the light panels.

| Difficulty | Family | Dark | Light |
|---|---|---|---|
| Low / Easy | teal | teal-4 `#38d9a9` (9.4:1) | teal-9 `#087f5b` (4.9:1) |
| Moderate / Medium | yellow | yellow-4 `#ffd43b` (11.9:1) | yellow-9 darkened `#a85f00` (4.8:1) |
| High / Hard | orange | orange-4 `#ffa94d` (8.9:1) | orange-9 darkened `#c3410e` (5.0:1) |
| Deadly | red | red-4 `#ff6b6b` (6.1:1) | red-9 `#c92a2a` (5.3:1) |
| Trivial | gray | gray-5 `#adb5bd` (8.2:1) | gray-7 `#495057` (8.0:1) |

- The near-black dark surfaces and hairlines are neutral derivatives of
  OpenColor gray-9; the light-mode alignment accents are darkened shade-8/9
  variants so every family keeps its text contrast.
- `theme.js` runs in `<head>`, applies the saved theme before first paint,
  builds the **Appearance** popover's 3×3 alignment chart in the header, and
  stores the choice in `localStorage` under `deathsaves-theme`.
- `app.js` reads `--viz-low`, `--viz-mid`, and `--viz-high` for the EQ canvas
  gradient. On `themechange` and `modechange` it clears the palette cache and
  repaints immediately, so the resting meter follows even while playback is
  paused.
- The footer Ko-fi button follows the same tokens. `support.js` loads the
  official widget with the current `--accent` and repaints the background on
  `themechange` and `modechange`. It keeps the widget's white light-theme label
  and cup in both color modes, and falls back to a themed link if the widget
  cannot load.
- The **sun / moon** switch inside the Appearance popover changes color mode. The
  active icon uses `--accent`; the inactive icon uses `--muted`. The choice is
  stored under `deathsaves-mode` and applied as `data-mode` before first paint.
- Light mode uses the OpenColor gray family for the page (`#f8f9fa`, `#f1f3f5`,
  `#e9ecef` — gray-0/1/2). Each palette has a second set of darker shade-8/9
  accents in light mode; the dark-mode shade-3/4 accents stay on the dark
  background. Surfaces, borders, code blocks, and the player bar switch through
  the same tokens.
- Mode changes cross-fade the whole page with the View Transitions API where
  available. Browsers without it get a short background veil, and
  `prefers-reduced-motion` users get an instant swap.
- The d20 logo is `images/d20.svg`, used as a CSS mask and filled with
  `--accent`, followed by the **DeathSaves.rip** wordmark in Sorts Mill Goudy.
- Contrast is checked against the darkest panel in dark mode (`#1c1c22`) and the
  darkest page stop in light mode (`#e9ecef`): accent, muted, faint, highlight,
  and body text are at least 4.5:1 in both modes; visualizer graphics are at
  least 3:1. Lighthouse accessibility scores 100 on the home and about pages in
  both light and dark modes.
- The Appearance control closes the primary nav row: a swatch plus the current
  alignment name, styled like the nav links beside it. Opening it reveals the
  nine palettes as a 3×3 chart with a Light/Dark switch and a reset. On phones
  it joins the Play button as a round swatch and the panel right-aligns under
  the header. It stays hidden until `theme.js` builds the chart, so the page
  still reads normally with JavaScript disabled (default dark theme).

## Notes

- The stem crossfader is a demo: MP3 decoder padding can introduce a few
  milliseconds at the loop point. The engine's WAV/FLAC stems are the ones to
  use in a VTT.
- `styles.css` and `toolkit.css` are linked with a `?v=` query. Cloudflare serves
  the bare file from a four-hour edge cache despite `_headers`, so bump the
  version on every page whenever either stylesheet changes.
- The page works without JavaScript for reading, but not for playback.
- The footer social row (GitHub, Bluesky, YouTube) uses Simple Icons marks
  (CC0) and tints them with the active alignment color on hover.
- Sorts Mill Goudy is the serif face (`fonts/sortsmillgoudy-*.woff2`, converted
  from the upstream TTFs). Uncut Sans is the body/UI face
  (`fonts/uncut-sans-variable.woff2` for weights 300–700 plus the regular
  italic). Both load locally; the page makes no font CDN request.
- Licensing is settled: MIT for the code, CC0 1.0 Universal for rendered audio,
  and SIL OFL 1.1 for both typefaces. See `../LICENSE`, `../LICENSE-AUDIO`,
  `../LICENSING.md`, `fonts/OFL.txt`, and `fonts/OFL-UncutSans.txt`.
