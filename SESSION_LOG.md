# Session log — DeathSaves.rip

> **Current handoff:** see `../HANDOFF.md` (parent workspace) before reading this
> log. Last merged: PRs #1–#16 on `main`; the privacy notice, War Choir, header
> Play removal, notebook coexistence, and instrument bed are shipped.

- **Last updated:** 2026-12-19
- **Repository:** https://github.com/sbolen/deathsaves-music-engine
- **Live site:** https://deathsaves.rip
- **Branch:** `main`
- **Latest feature commit:** the chamber instrument bed (PR #16); before it, the
  header Play removal (PR #14), War Choir (PR #13), and privacy notice (PR #12).
- **State:** 14 pages (12 core + bot privacy/terms); 78 scenes, 60 stingers, 44
  Python tests; a campaign library
  with encrypted sync codes and deletion; D1 database `deathsaves`; a
  cross-browser smoke suite (`make smoke`, Chromium + WebKit + Firefox;
  `make smoke-safari`); Discord bot M4 with preflight, health/metrics, a pinned
  GHCR image, and a soak harness. Generated `site/data/open5e/` is gitignored and
  rebuilt with `make toolkit-data`

This is the durable memory for long/compacted sessions. Start here after a
context compaction or a new session. The README and `DEPLOY.md` remain the
authoritative product/deployment docs; this file records what was done, why,
and what is still open.

## Recovery checklist

1. `cd /Users/stephenbolen/Projects/DeathSaves.rip/deathsaves-music-engine`
2. Read this file, `README.md`, and `DEPLOY.md`.
3. `git log --oneline -12` and `git status -sb`.
4. `.venv/bin/python -m unittest discover -v` (33 tests, ~100 s).
5. `gh run list --repo sbolen/deathsaves-music-engine --limit 3`.
6. Check https://deathsaves.rip and https://www.deathsaves.rip.
7. If deployment/account work is needed, see the Cloudflare section below.
8. For the toolkit, `make toolkit-data` (stdlib, network) then open
   `http://localhost:8000/toolkit.html`; `site/data/open5e/` is generated.

Do not put API tokens or secret values in this file. Secret names only.

## Product snapshot

### Scenes (46)

| Scene | Key | Character | Figures/rhythm |
|---|---|---|---|
| `dungeon` | D2 Phrygian | Cold stone, slow breath, distant bells | Sparse bells + heartbeat |
| `tavern` | G2 Mixolydian | Warm room, fire, plucked strings | Plucks + stomp/wood click |
| `night_travel` | E2 Dorian | Open road, wide wind | Chimes + walking hoof |
| `camp` | C2 Ionian | Safe fire, low murmur | Chimes + fire crackle |
| `astral_sea` | A2 Aeolian | Interlocking organ arpeggios, steam/clockwork | 3-voice organ over Am–F–C–G, clockwork pulse; **no bells** |
| `wildspace` | D2 Lydian | Slow string swells, open synth air | 3-voice strings over Dadd9–A–Bm–F♯m, breath sub; **no bells/hard strikes** |
| `feywild` | F♯2 Whole-tone | Eternal twilight, wild magic, clear air | Crystal chimes over whole-tone drone, slow breath |
| `shadowfell` | D2 Aeolian | Gray echo, cold fog, fading memory | Hollow shadow bells, whispers, distant ravens |
| `eberron` | B♭2 Aeolian | Steampunk synthwave, forging metal and magic | Detuned synth arpeggios, forge kick/snare, anvil clangs, steam |
| `marketplace` | G2 Ionian | Busy market, social hub | Step/wood/cart bustle, plucked strings, bright drone |
| `temple` | A2 Dorian | Quiet temple, ritual, refuge | Choir swells, ritual bells, candle crackle, long reverb |
| `forest` | D2 Dorian | Ancient forest travel | Bird chirps, insects, branch creaks, green drone |
| `open_sea` | E2 Mixolydian | Open sea voyage | Wave swells, hull creaks, gull chirps, wide air |
| `ruins` | C2 Aeolian | Ruined city exploration | Stone bells, wind gusts, dust, distant bell |
| `mountain_pass` | F♯2 Aeolian | High pass travel | Wind gusts, rockfall, stone bells, thin air |
| `village` | C3 Ionian | Home base, pastoral downtime | Sparse bustle, carts, plucks, hour bell |
| `forge_hall` | A1 Dorian | Dwarven hall, craft, industry | Forge hammers, iron, heat, choral work songs |
| `elven_grove` | D3 Lydian | Elven settlement, ceremony | Plucked harps, wind chimes, birdsong |
| `manor` | D♯2 Aeolian | Intrigue, dinner, infiltration | Hall clock, fire, distant strings |
| `monastery` | C2 Dorian | Training, refuge, revelation | Low chant, single bell, mountain wind |
| `mine` | A♯1 Phrygian | Excavation, collapse, underground | Pick strikes, timber, echoes, water |
| `sewers` | F2 Aeolian | Infiltration, pursuit, underside | Water drips, filtered streets, dark tunnels |
| `battlefield` | E2 Phrygian | Quiet after a fight | Wind, crows, distant thunder, low drone |
| `elemental_air` | B2 Lydian | Endless open sky, wide moving air | Gust swells + high chimes |
| `elemental_earth` | A1 Phrygian | Bedrock, grinding stone, tremors | Quake sub-thumps + stone impacts |
| `elemental_fire` | G♯2 Phrygian dominant | Furnace roar, crackling heat | Dense crackle + roar swells + embers |
| `elemental_water` | D♯2 Dorian | Tidal swells, deep current | Wave surges + droplet plinks |
| `abyss` | F1 Locrian | Bottomless layers, screaming wind | Chaos impacts + clang cloud |
| `acheron` | A♯1 Harmonic minor | Iron cubes, marching legions | March pattern + iron anvils |
| `arborea` | C3 Major pentatonic | Impossible forests, elven halls | Choral swells + breath |
| `arcadia` | D3 Ionian | Orchards, clockwork seasons | Organ arpeggios + clockwork |
| `beastlands` | B1 Mixolydian | Wild forests, calls, hoofbeats | Wild pulse + plucks |
| `bytopia` | C♯3 Ionian | Pastoral work, warm hearth | Chimes + stomp/wood |
| `carceri` | E1 Phrygian | Red winds, broken chains | Soul wails + chains |
| `elysium` | E3 Major pentatonic | Blessed fields, warm horizon | Choral swells + breath |
| `gehenna` | G♯1 Harmonic minor | Volcanic slopes, smoke | Embers + furnace pulse |
| `hades` | D♯1 Aeolian | Gray waste, dead sky | Soul wails + low gong |
| `limbo` | D♯3 Octatonic | Raw chaos, shifting elements | Chaos pulse + crystal cloud |
| `mechanus` | F2 Dorian | Continental gears, exact intervals | Organ arpeggios + clockwork |
| `mount_celestia` | G3 Lydian | Mountain of light, seven heavens | Choral swells + breath |
| `nine_hells` | E2 Harmonic minor | Infernal industry, iron chains | Organ figures + forge pulse |
| `outlands` | G2 Dorian | Still point between planes | Chimes + hoof |
| `pandemonium` | G♯2 Locrian | Howling caverns, mad wind | Gust pulse + clang cloud |
| `ysgard` | B2 Mixolydian | Storm-lit battlefields, thunder | Storm drums + thunder |
| `boss_lair` | C♯2 Phrygian dominant | Enormous breathing, deep gong | Gong drum, low gong |
| `combat` | F2 Phrygian | Dark, percussive war drums, two distant chimes | Heavy kick/tom/snare; exactly 2 fixed chimes |

**Stems:** every scene still renders four stable stems: `drone`, `air`,
`bells`, `pulse`. For `astral_sea` the `bells` stem holds organ arpeggios; for
`wildspace` it holds slow string swells; for `eberron` it holds detuned
synthwave arpeggios; for Arborea, Elysium, and Mount Celestia it holds choral
swells. The filename is historical; the manifest's `figures.kind` says what is
actually in it. New voices live in the same stem contract:
stone/ember/drop/iron/bone/shadow timbres, choral figures, and
gust/quake/flame/tide/march/wild/chaos/souls/storm/whisper pulse patterns
(Shadowfell's whisper pattern adds distant raven calls). The Material batch
adds `bustle`, `ritual`, `woodland`, `sea`, and `mountain` pulses; `cart` and
`hull` signals fill out the market and ship decks. The Settlements batch reuses
`bustle`, `forge`, `woodland`, `clockwork`, `breath`, `tide`, and `whisper`
with different keys, timbres, and densities; it adds no new pulse code.

### Stingers (49)

The site groups the library into the same kind of filter sections as scenes:

- **Dice & Checks (6):** `nat20`, `crit_fail`, `saving_throw`,
  `perception_check`, `roll_for_initiative`, `insight`
- **Combat (7):** `hit`, `miss`, `finishing_blow`, `area_of_effect`, `ambush`,
  `trap_triggered`, `afflicted`
- **Exploration (5):** `stealth`, `treasure`, `secret_door`, `lock_picked`,
  `puzzle_solved`
- **Social (3):** `persuasion`, `intimidation`, `deception`
- **Magic (7):** `casting_spell`, `counterspell`, `dispel_magic`, `summon`,
  `teleport`, `banish`, `ritual_complete`
- **Villain & Boss (8):** `boss_reveal`, `lair_action`,
  `recharge_legendary_action`, `legendary_resistance`, `villain_phase`,
  `escape`, `capture`, `minion_summon`
- **Death & Recovery (7):** `failed_death_save`, `succeeded_death_save`, `tpk`,
  `healing`, `stabilized`, `revived`, `last_words`
- **Inspiration & Table (6):** `level_up`, `heroic_inspiration`,
  `divine_inspiration`, `session_start`, `session_recap`, `long_rest`

All are 1–4 s, peak-normalized to −0.9 dBFS, deterministic, and generated in
the dungeon's D Phrygian scale by default. `--tune-to <scene>` re-keys them.
`StingerSpec.category` reads from `STINGER_CATEGORIES`, which the manifest and
CLI both use.

### Engine constraints (still enforced)

1. Seamless loop by equal-power tail fold, not fade-out/in.
2. Per-stem RMS targets, measured before summing.
3. Speech-band rolloff: non-combat scenes ≤2.5 kHz, 4th order; combat is the
   deliberate 7 kHz exception.
4. LFO rates nudged so they do not divide the loop cleanly.
5. Convolution reverb runs **before** the loop fold.

`tests/test_constraints.py` locks these in, plus:
- combat has exactly two fixed chimes,
- wildspace uses string figures, zero bell density, breath pulse,
- feywild uses whole-tone tuning, crystal chimes, and a breath pulse,
- eberron uses synthwave figures and a forge pulse,
- each Elemental Plane has its own pulse and timbre (gust/chime, quake/stone,
  flame/ember, tide/drop),
- all 17 Outer Planes exist with the exact Great Wheel alignment strings,
- choir figures (Arborea/Elysium/Mount Celestia) and the march/wild/chaos/
  souls/storm pulses are wired into the render path,
- every new scene (Eberron, four Elemental Planes, 17 Outer Planes, Shadowfell)
  renders a loop-safe 12 s mix,
- Shadowfell uses aeolian tuning, hollow shadow bells, and whisper/raven events,
- every scene has a valid browser category (Material / Inner / Astral & Echoes /
  Outer / Encounters) and the membership sets match the site taxonomy,
- the first Material Plane expansion batch has the expected location pulse and
  reverb budget, and every new scene renders a loop-safe 12 s mix,
- the Settlements batch has the expected pulse reuse and `settlement` category,
  and all eight render a loop-safe 12 s mix,
- hit / miss / saving_throw stingers exist at 1–4 s,
- all 49 stingers have a valid category and no orphan category entries, and the
  29 new moment names are registered at 1–4 s,
- scene transition/game-state metadata,
- byte-identical same-seed renders,
- `sum(stems) == mix`.

`tests/test_streaming.py` renders 10 minutes under a bounded RSS budget.

## Player / site

- Static site in `site/`, built audio in `site/audio/` (generated and gitignored).
- The scene browser is grouped into Material Plane, Inner Planes, Astral &
  Echoes, Outer Planes, and Encounters. Each `Scene.category` drives both the
  group heading and the filter chips above the grid.
- Scene player is now **two streaming Web Audio decks**:
  `Audio → MediaElementSource → BiquadFilter(lowpass) → GainNode → master → limiter`.
- Scene changes use an **equal-power crossfade** (`cos/sin` curves). The
  lowpass sweeps from 20 kHz to 700 Hz on the outgoing deck and 700 Hz to
  20 kHz on the incoming deck when the transition policy calls for it.
- Transition policy is data-driven from scene metadata:
  - `game_state`, `intensity`, optional `transition.fade_seconds` /
    `transition.filter_sweep`.
  - Defaults: short/no-filter for same-state, longer for calming or far-key
    shifts, filtered short fade for high-intensity/distant-key entries.
  - Current examples: camp→combat = **3 s + filter**; astral_sea→wildspace =
    **6 s, no filter**; combat→camp = **6.5 s, no filter**; any→feywild =
    **5.5 s + filter** (a veil-crossing sweep).
- There is a `DynamicsCompressorNode` safety limiter on the bed bus.
- Stems and stingers remain separate from the crossfade graph; starting stems
  pauses the bed, resuming the bed stops stems.
- Stinger buttons are outside the bed crossfade, so one-shots cut through.

## Toolkit

- Static compendium at `site/toolkit.html`, `site/toolkit.js`, and
  `site/toolkit.css`. Plain HTML/CSS/JS; the existing `theme.js` and
  `styles.css` provide the shell.
- Data comes from `scripts/sync_open5e.py`: SRD 5.2 (2024) and 5.1 (2014),
  normalized into `site/data/open5e/*.json` plus one search index.
  3,419 entries, ~4.9 MiB raw, 539 KiB search index. `site/data/open5e/` is
  generated and gitignored.
- Only CC-BY-4.0 documents are synced. Attribution is verbatim in the manifest
  and the toolkit legal section; the snapshot is not MIT. See `LICENSING.md`.
- Default source is 2024; the source select switches to 2014 or all.
- `site/data/audio-map.json` is curated: creature type and environment, spell
  school, and condition map to scene and stinger keys. Detail pages preview the
  MP3s in place and deep-link the home player with `?scene=<key>`.
- Hash routes: `#/<entryType>/<key>`, e.g. `#/creature/srd-2024_aboleth`.
- The deploy workflow runs `make toolkit-data` before upload and verifies the
  manifest has more than 3,000 entries.

## Encounter builder

- `site/encounter.html`, `site/encounter.js`, and `site/encounter.css`.
- Party size and level drive the 2024 XP budget (Low / Moderate / High, SRD 5.2
  p. 202) or the 2014 thresholds (Easy / Medium / Hard / Deadly) with the
  monster-count multiplier and the under-3 / 6+ party adjustment.
- Monster search uses the same search index; statblocks use
  `site/data/open5e/creatures.json`. No runtime API calls.
- State is in the URL (`?rules=2024&party=4&level=5&m=key~2,...`) and
  `localStorage` (`deathsaves-encounter-v1`). Ruleset switches remap monsters by
  name where both SRDs have them.
- Suggestions come from `site/data/audio-map.json`; the summary previews scenes
  and a stinger in place and links to `index.html?scene=<key>`.
- Print hides the builder and prints the summary plus statblocks.
- Both the toolkit and encounter pages render the full Sources & Licenses block
  from `site/legal.js` and `site/data/open5e/manifest.json`.

## Cloudflare / deployment

- Account: **Stephen Bolen**, account ID `747d59206e260d8cad71f0cbcc730464`.
- Cloudflare Pages project: **`deathsaves`**, subdomain
  `deathsaves.pages.dev`, project ID `31a202fc-adb9-4248-a2f8-b513be44e18e`.
- Zone: **`deathsaves.rip`**, zone ID `812c893efe27eb7e0710a357f3469386`,
  already on Cloudflare nameservers `lily.ns.cloudflare.com` /
  `ben.ns.cloudflare.com`.
- DNS: proxied CNAMEs for `deathsaves.rip` and `www.deathsaves.rip` to
  `deathsaves.pages.dev`. Existing MX/TXT records were preserved.
- `www` is handled by a zone **Page Rule**:
  `www.deathsaves.rip/*` → `https://deathsaves.rip/$1`, 301.
  The `www` Pages custom domain is intentionally not used because it stayed
  stuck in verification.
- GitHub Actions workflow: `.github/workflows/deploy-pages.yml`.
  It installs ffmpeg + Python deps, runs tests, builds `site/audio`, uploads an
  artifact, and deploys `site/` with Wrangler when the secrets exist.
- GitHub secrets (names only): `CLOUDFLARE_API_TOKEN`,
  `CLOUDFLARE_ACCOUNT_ID`.
- Latest successful deploy: **manual Wrangler** deployment `f1977776` of
  `site/` for 46 scenes and 49 stingers (stinger expansion + category browser).
  GitHub Actions run `47250264301` was cancelled immediately after the manual
  deploy, following the runner-stuck pattern. Previous deploys: 46 scenes via
  manual Wrangler `bb2211dc` (Settlements batch); Actions run `47247704846`
  cancelled; 38 scenes via manual Wrangler `5f86adb7`; Actions run `47244128373`
  cancelled after getting stuck without job steps; 32 scenes via manual
  Wrangler `352e3bc7`; Shadowfell/navigation Actions run `47242058541` also
  completed successfully (12m24s); 31 scenes via Actions `47223672972`
  (11m28s); Eberron run `47219755462` was cancelled before build completion so
  the owner could preview locally; typeface/stingers `46901336160` (5m38s),
  Feywild `46889926528` (4m50s), crossfades `46810945652` (14m20s).
- The Pages project is **Direct Upload**, not Git integration. Cloudflare's
  build image does not list ffmpeg, so GitHub Actions builds the audio and
  Wrangler uploads `site/`.
- `site/_headers` sets audio cache (1 h), no-cache manifests, and security
  headers. `app.js` is still observed at Cloudflare's default
  `max-age=14400` (4 h), despite the no-cache rule; returning browsers may
  need a hard refresh. A build-version query on the script tag is the likely
  next fix if this becomes annoying.
- Audio caching is acceptable per the owner. The manifest is no-cache.

## Timeline of this build

| Commit | What |
|---|---|
| `60f9116` | Initial procedural engine, README constraints, site |
| `8cd61ad` | Split licensing: MIT code, CC0 rendered audio |
| `deca6a9` | Cloudflare Pages GitHub Actions deploy scaffold |
| `f754af5` | Fix CI build interpreter check |
| `27f4b29` | Document live Cloudflare deployment |
| `436f327` | Four table-mechanic stingers |
| `eb3b3bb` | Perception check + roll for initiative |
| `7bfed40` | Darker, drum-driven combat; two fixed chimes |
| `eb054b2` | Astral Sea organ scene |
| `17b2e3e` | Astral Sea CLI docs |
| `846ab73` | Wildspace string-swell scene |
| `f7ce18d` | Two-deck equal-power crossfades + transition policy |
| `5232ca2` | Feywild whole-tone crystal-chime scene |
| `d93cdd6` | Hit, miss, and saving throw stingers |
| `b23380f` | Eberron + four Elemental Plane scenes |
| `be8a129` | 17 Great Wheel Outer Plane scenes |

## Commands

```bash
# Python
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt

# tests (33)
make test
# or:
.venv/bin/python -m unittest discover -v

# one scene / all scenes
.venv/bin/python dungeon_ambience.py --scene combat --length 60 --mp3 --out renders
.venv/bin/python dungeon_ambience.py --all --length 60 --stingers --mp3 --out renders

# site audio
make site

# SRD snapshot for the toolkit (stdlib only; network)
make toolkit-data
python3 scripts/sync_open5e.py --docs srd-2024

# local site
python3 -m http.server -d site 8000

# deploy manually with Wrangler (already logged in locally)
make deploy

# GitHub Actions
gh workflow run deploy-pages.yml --repo sbolen/deathsaves-music-engine
gh run list --repo sbolen/deathsaves-music-engine --limit 3
gh secret list --repo sbolen/deathsaves-music-engine   # names only
```

## Known issues / next candidates

- `app.js` cache header is 4 h in production despite `_headers` no-cache.
  Add a version query (`app.js?v=<build>`) or purge the cache if instant JS
  updates matter.
- Crossfade policy handles distant keys with a filter sweep; combat and boss
  entries now score an auto-stinger (toggle in the Stingers section, persisted
  in TableState), and the first selection from silence stays quiet.
- Loudness: peak ceiling can make a very peaky long render a few dB quieter
  than a short preview; a linked limiter is the next step if exact parity is
  required.
- Licensing is MIT for code and CC0 for rendered audio; keep that split when
  adding assets.
- `bells` is a historical stem name. If renaming ever happens, update the
  manifest, site, tests, and README together.
- Toolkit: the Open5e `conditions` endpoint only contains A5E conditions; 5e
  conditions are read from the `ConditionDescription` fixtures. Re-check this on
  an Open5e release.
- Toolkit: Open5e currently ignores `document__key` on `items` and `magicitems`;
  the sync filters those records itself and will keep doing so.
- Toolkit: duplicate rule names across rulesets render as identical rows. Add a
  ruleset label to `search_meta` if it becomes confusing.
- Toolkit: encounter builder, initiative/HP runner, and saved encounters are
  not built. See `TOOLKIT-ROADMAP.md`.
- Encounter builder: all characters share one level. Mixed-level parties are a
  later refinement.
- Encounter builder: the 2024 rules only have Low / Moderate / High, so anything
  at or below the Low budget reads Low. The 2014 builder shows Trivial below
  Easy.
- Encounter builder: the compact statblock renderer duplicates part of the
  toolkit renderer. Extract a shared module if it grows again.
- Encounter builder: scene suggestions are heuristic (creature type and
  environment), not curated per encounter.

## Session log policy

- Append new dated entries below; do not rewrite old decisions.
- Record commit hashes, deployment run IDs, and any owner decisions.
- Never record secrets/tokens. Record secret names and where they live.
- If a feature changes the live site, note the verification steps and the
  relevant commit.

## 2026-12-02 — Feywild scene

- Added the `feywild` scene, keyed to the Plane of Faerie: F♯2 whole-tone,
  crystal chimes, slow breath pulse, 5.2 s reverb, 2.4 kHz / 4th-order tilt,
  and a 5.5 s filter-sweep transition. `game_state=exploration`,
  `intensity=0.20`; stem targets `drone -23`, `air -30`, `bells -22`,
  `pulse -32` dBFS.
- Added the shared `whole_tone` scale and a `crystal` bell timbre, so the
  scene is a parameter set like the others — no new script or generator.
- Rebuilt `site/audio` locally: 9 scene mixes + 12 stingers, and `feywild`
  is present in `site/audio/manifest.json` with its transition hints.
- 19 tests pass; `test_feywild_is_ethereal_and_wild` locks the scene's
  whole-tone/crystal/breath character and the ≤2.5 kHz tilt.
- Commit `5232ca2`; log commit `4770bac`. Pushed to `main` and deployed by
  GitHub Actions run `46889926528` (4m50s, success).
- Live verification: `https://deathsaves.rip` returns 200; `www` returns a
  301 to the apex; `/audio/manifest.json` lists 9 scenes with `feywild`
  (F♯2 whole-tone, 5.5 s filter transition); `/audio/feywild/mix.mp3`
  returns 200 (1,441,375 bytes, `audio/mpeg`); the page's fallback scene
  count is 9.

## 2026-12-02 — EQ visualizer in the player bar

- Added a canvas EQ meter fed by one `AnalyserNode` on the master output.
  Scene beds and the stem mixer share the tap, and one-shot stingers are
  routed in with `createMediaElementSource` when they play, so the meter
  follows every source. The visualizer idles to a dim rest state and stops
  scheduling frames when silent, honors `prefers-reduced-motion`, and
  measures the canvas with `ResizeObserver` instead of every frame.
- Fixed player-bar flicker: the animated canvas was forcing per-frame
  `backdrop-filter` snapshots of the page behind the bar. Replaced the blur
  with a near-opaque gradient, dropped the `translateX(-50%)` centering
  transform, and contained canvas repaints.
- Commit `282df31`; pushed to `main`. GitHub Actions run `46896649734`
  (3m44s, success) built and deployed the site.
- The apex zone still served the old `styles.css` from cache after deploy
  (`max-age=14400`). Invalidated `https://deathsaves.rip/styles.css` through
  the Cloudflare API; the edge revalidated to the new etag.
- Live verification with a cache-bypassing load: `/`, `/app.js`, and
  `/styles.css` return 200; the bar uses the new five-column grid with no
  `backdrop-filter`; playing a scene lights the meter (2,374 lit pixels) and
  pausing returns it to the dim rest state (198 pixels); no console errors.
- Known caveat: the zone sends `max-age=14400` for `styles.css` and `app.js`,
  so returning visitors can keep old assets for up to four hours after a
  deploy. Fingerprinted or `?v=` asset URLs remain the durable fix.

## 2026-12-02 — Theme-aware EQ meter

- Fixed the player EQ so palette and light/dark changes repaint the resting
  meter. The draw loop stops when playback pauses, so clearing the cached
  `--viz-*` colors alone left the default gradient on the canvas. The
  `themechange` and `modechange` handlers now clear the cache and request a
  frame immediately.
- Versioned `app.js` as `app.js?v=2026-12-02i` in `index.html`. The apex zone's
  four-hour cache on the bare asset URL was letting returning browsers run the
  pre-theme palette code.
- Commit `37b4ebd`; GitHub Actions run `46926022768` (4m5s, success) built and
  deployed the site.
- Verified locally: all 10 palettes × both modes produce 20 distinct canvas
  colors, and paused theme switches repaint immediately. Live verification:
  the HTML references `app.js?v=2026-12-02i`, the live JS contains the repaint
  hook, and switching to light mode while paused changed the meter from
  `22,186,136` to `12,109,80`; no console errors.

## 2026-12-02 — Hit, miss, and saving throw stingers

- Added three common attack/save one-shots. All use the standard stinger
  pipeline: D Phrygian by default, 1–4 s, −0.9 dBFS peak, deterministic,
  scale-locked.
  - `hit` (1.6 s): low thump, bright crack, D4 clang, confirming A4 fifth.
  - `miss` (1.6 s): dark air swish, dull thud, descending A4–F4–D4 plucks.
  - `saving_throw` (2.2 s): three d20 ticks, held D/A fifth, rising D4–G4–A4
    question with a high D5 shimmer.
- `tests/test_constraints.py` adds `test_attack_and_save_stingers_exist`; the
  generic stinger test now covers all 15 for duration, peak, determinism, and
  in-scale pitches. 20 tests pass.
- `make site` rebuilt locally with 15 stinger MP3s; the site manifest lists
  `hit`, `miss`, and `saving_throw` after `crit_fail`.
- Commit `d93cdd6`; log commit `df43806`. The stinger-only deploy run
  `46901263260` was superseded and cancelled when commit `5c0b57b`
  (Sorts Mill Goudy typeface) landed on `main`; its run `46901336160`
  (5m38s, success) deployed both changes.
- Live verification: `/audio/manifest.json` lists 15 stingers including
  `hit` (1.6 s), `miss` (1.6 s), and `saving_throw` (2.2 s); all three
  MP3s return 200 with `audio/mpeg`; the page fallback count is 15;
  `/fonts/sortsmillgoudy-regular.woff2` returns 200.
- The typeface work was committed concurrently as `5c0b57b`; the two
  features shipped together.

## 2026-12-03 — Themed Ko-fi support button

- Added the official Ko-fi widget to both footers, loaded by `site/support.js`
  with the current Theme Alignment `--accent`. The background repaints on
  `themechange` and `modechange`; the white label and cup stay the same in
  light and dark mode, per the owner's request.
- Replaced the widget's Google Fonts link and gave the button the site's font
  stack. If the widget cannot load, `support.js` shows a themed fallback link.
- Placed the button under the right-side footer links and right-aligned both
  the link row and the button against the content edge. `styles.css` and
  `support.js` are versioned as `2026-12-03a`.
- Commit `926fc81`; GitHub Actions run `47159267644` (3m27s, success) built and
  deployed the site.
- Live verification: `/` and `/about` show the Ko-fi widget, the links row,
  YouTube, and the button sharing the content right edge; white label/cup,
  themed background, no console errors, and no Google Fonts request. The
  footer remains right-aligned in both color modes.
- Note: a first browser check made during the Pages cutover briefly saw the
  pre-deploy footer CSS. A fresh cache-bypassed load and the edge both served
  the new stylesheet (`?v=2026-12-03a`).

## 2026-12-03 — Great Wheel Outer Planes

- Added 17 Outer Plane scenes from the Great Wheel table, each carrying its
  alignment in the scene manifest and on the site card:
  `abyss` (CE), `acheron` (LE/LN), `arborea` (CG), `arcadia` (LG/LN),
  `beastlands` (CG/NG), `bytopia` (LG/NG), `carceri` (CE/NE), `elysium` (NG),
  `gehenna` (LE/NE), `hades` (NE), `limbo` (CN), `mechanus` (LN),
  `mount_celestia` (LG), `nine_hells` (LE), `outlands` (N), `pandemonium`
  (CE/CN), and `ysgard` (CG/CN).
- Added four scales for the outer planes: `locrian`, `harmonic_minor`,
  `octatonic`, and `major_pentatonic`.
- Extended the engine with a `choir` figure kind (Arborea, Elysium, Mount
  Celestia), `iron` and `bone` timbres, and `march`, `wild`, `chaos`, `souls`,
  and `storm` pulse patterns. The existing organ, synthwave, strings, bells,
  forge, clockwork, gust, flame, and breath paths are reused where appropriate.
- `Scene.alignment` is now exported by both the per-scene manifest and the CLI
  aggregate; `site/app.js` appends it to the key/scale line on each card.
  `app.js` is versioned as `2026-12-03b`, and the HTML fallback count is 31.
- Tests: 28 pass. New coverage asserts the exact alignment strings for all 17
  planes, the choir/pulse wiring, and a loop-safe 12 s render for every new
  scene (including a Wildspace regression for the string figure path).
- Rebuilt `site/audio` locally: 31 scene mixes and 20 stingers. Previewed at
  `http://localhost:8000/`; owner approved before commit/push/deploy.
- Commit `be8a129`; GitHub Actions run `47223672972` (11m28s, success).
- Live verification: `/audio/manifest.json` lists 31 scenes and 20 stingers;
  all 17 new mixes return 200; the page fallback count is 31; the HTML serves
  `app.js?v=2026-12-03b`, and the live JS contains the alignment hook. Spot
  checks: `abyss` is Chaotic Evil / F1 Locrian / 4 s filtered transition,
  `mount_celestia` is Lawful Good / G3 Lydian / 6 s unfiltered transition, and
  `ysgard` is Chaotic Good, Chaotic Neutral / B2 Mixolydian / 4 s filtered
  transition.

## 2026-12-03 — Shadowfell and scene sub-navigation

- Added the `shadowfell` scene: D2 Aeolian, 1.9 kHz / 4th-order tilt, 5.5 s
  filtered transition, and stem targets `drone -21`, `air -30`, `bells -29`,
  `pulse -31` dBFS. It uses a new hollow `shadow` bell timbre and a `whisper`
  pulse pattern with distant raven calls.
- Added a `category` field to every scene and the manifest/CLI aggregate. The
  site now groups the browser into **Material Plane** (5), **Inner Planes** (4),
  **Astral & Echoes** (4), **Outer Planes** (17), and **Encounters** (2), with
  filter chips and a section heading/count for each group. The five group
  headings share the same zero top padding/margin and no border, per owner
  feedback.
- `site/app.js` and `site/styles.css` are versioned as `2026-12-03c`; the HTML
  fallback count is 32.
- `tests/test_constraints.py` adds category membership coverage and a
  Shadowfell character/event test; the render list now includes Shadowfell and
  Wildspace. 30 tests pass.
- Rebuilt `site/audio` locally: 32 scene mixes and 20 stingers. Previewed at
  `http://localhost:8000/`; owner approved the nav spacing, then asked to commit,
  push, and deploy.
- Commit `f00adc5`. The push did not create an Actions run, so the workflow was
  manually dispatched as `47240254350`. It stalled during the GitHub Actions
  degraded-performance incident (jobs API returning `502`, steps empty), so the
  run was cancelled and `site/` was deployed directly with
  `npx wrangler pages deploy site --branch=main` (deployment `352e3bc7`).
- Live verification: `/audio/manifest.json` lists 32 scenes with categories
  Material 5 / Inner 4 / Astral & Echoes 4 / Outer 17 / Encounters 2;
  `shadowfell` is D2 Aeolian / 1.9 kHz and its MP3 returns 200; the page fallback
  count is 32; HTML serves `styles.css?v=2026-12-03c` and
  `app.js?v=2026-12-03c`; the live CSS contains the chip styles and the live JS
  contains the `SCENE_GROUPS` taxonomy.

## 2026-12-03 — Material Plane batch 1 and roadmap

- Added the first focused Material Plane batch: `marketplace` (G2 Ionian),
  `temple` (A2 Dorian), `forest` (D2 Dorian), `open_sea` (E2 Mixolydian),
  `ruins` (C2 Aeolian), and `mountain_pass` (F♯2 Aeolian). All use
  `category="material"`.
- Added five location pulses: `bustle` (footsteps, wood, carts), `ritual`
  (bell tolls plus candle crackle), `woodland` (bird chirps, insects, branch
  snaps), `sea` (wave swells, hull creaks, gull chirps), and `mountain` (wind
  gusts plus rockfall). Added `cart` and `hull` signals for the market and ship
  deck.
- Added `MATERIAL-PLANE-ROADMAP.md` with the built batch, the remaining
  Material Plane backlog, deferred ideas, and the per-scene build checklist.
  README links it from the file table.
- Counts are now 38 scenes and 20 stingers; Material Plane has 11 scenes.
  `site/index.html` fallback count and about-page copy were updated. The app
  already groups/filters from manifest `category`, so no JS change was needed.
- Tests: 31 pass. New coverage locks the six Material scenes' pulse choices and
  reverb budgets, and the render list now covers all six.
- Rebuilt `site/audio` locally: 38 scene mixes and 20 stingers. Previewed at
  `http://localhost:8000/`; owner approved before commit/push/deploy.
- Commit `1cb3e6e`. Actions run `47244128373` got stuck in `in_progress` with an
  empty steps array for ~14 minutes and was cancelled despite GitHub reporting
  All Systems Operational. Deployed `site/` directly with
  `npx wrangler pages deploy site --branch=main` (deployment `5f86adb7`).
- Note: the earlier Shadowfell/nav push eventually produced successful Actions
  run `47242058541` (12m24s) after the manual Wrangler deployment; it shipped
  the same commit `f00adc5`.
- Live verification: `/audio/manifest.json` lists 38 scenes across Material 11 /
  Inner 4 / Astral & Echoes 4 / Outer 17 / Encounters 2; the six new Material
  MP3s return 200; the page fallback count is 38; the live Material filter shows
  all 11 material scenes; no console errors.

## 2026-12-03 — Settlements scene batch

- Added the Settlements batch and a new `settlement` category / site filter:
  `village` (C3 Ionian), `forge_hall` (A1 Dorian), `elven_grove` (D3 Lydian),
  `manor` (D♯2 Aeolian), `monastery` (C2 Dorian), `mine` (A♯1 Phrygian),
  `sewers` (F2 Aeolian), and `battlefield` (E2 Phrygian).
- Reused existing location pulses rather than adding engine code: `bustle`,
  `forge`, `woodland`, `clockwork`, `breath`, `tide`, and `whisper`. Choral
  figures carry the forge hall and monastery; strings carry the manor.
- `Scene` category validation now allows `settlement`; `site/app.js` adds the
  Settlements group between Material Plane and Inner Planes. `app.js` is
  versioned as `2026-12-03d`; the HTML fallback count is 46.
- Updated `MATERIAL-PLANE-ROADMAP.md`: the Settlements batch is marked built,
  and the remaining backlog is environments plus additional candidates.
- Tests: 32 pass. New coverage locks the Settlements pulse reuse and category,
  and all eight scenes render a loop-safe 12 s mix.
- Rebuilt `site/audio` locally: 46 scene mixes and 20 stingers. Previewed at
  `http://localhost:8000/`; owner approved before commit/push/deploy.
- Commit `1de52be`. Pushed to `main`; deploy run `47247704846` was cancelled
  following the runner-stuck pattern, and `site/` was deployed directly with
  `npx wrangler pages deploy site --branch=main` (deployment `bb2211dc`).
- Live verification: `/audio/manifest.json` lists 46 scenes across Material 11 /
  Settlements 8 / Inner 4 / Astral & Echoes 4 / Outer 17 / Encounters 2; all
  eight new MP3s return 200; the page fallback count is 46; the live
  Settlements filter shows all eight; no console errors.

## 2026-12-03 — Stinger expansion and category browser

- Added 29 stinger moments across the gaps identified after the scene work:
  `stealth`, `trap_triggered`, `treasure`, `healing`, `stabilized`,
  `afflicted`, `insight`, `legendary_resistance`, `secret_door`,
  `lock_picked`, `puzzle_solved`, `ambush`, `persuasion`, `intimidation`,
  `deception`, `dispel_magic`, `summon`, `teleport`, `banish`,
  `ritual_complete`, `villain_phase`, `escape`, `capture`, `minion_summon`,
  `revived`, `last_words`, `session_start`, `session_recap`, and `long_rest`.
- The library is now 49 stingers, grouped by `StingerSpec.category` from
  `STINGER_CATEGORIES` into Dice & Checks (6), Combat (7), Exploration (5),
  Social (3), Magic (7), Villain & Boss (8), Death & Recovery (7), and
  Inspiration & Table (6).
- The site now has a `#stinger-subnav` filter row and grouped headings using
  the same chip/heading components as scenes. The CLI `--list` also groups
  stingers by category. Manifest entries include `category`.
- Updated README stinger docs, about-page counts/chips, the HTML fallback
  count (49), and versioned `app.js` / `styles.css` as `2026-12-03e`.
- Tests: 33 pass. New coverage asserts the exact category membership sets, no
  orphan categories, 49 total stingers, and the 29 new names at 1–4 s.
- Rebuilt `site/audio` locally: 46 scenes and 49 stingers. Previewed at
  `http://localhost:8000/`; owner approved, then committed and deployed.
- Commit `9b6716b`. Pushed to `main`; Actions run `47250264301` was cancelled
  following the runner-stuck pattern, and `site/` was deployed directly with
  `npx wrangler pages deploy site --branch=main` (deployment `f1977776`).
- Live verification: `/audio/manifest.json` lists 46 scenes and 49 stingers
  across categories Checks 6 / Combat 7 / Exploration 5 / Social 3 / Magic 7 /
  Villain 8 / Recovery 7 / Table 6; all 29 new stinger MP3s return 200; the page
  fallback counts are 46 and 49; the live Villain & Boss filter shows all eight;
  no console errors.

## 2026-12-04 — Elemental Air 8-hour video

- Added the `air` palette / light renderer to
  `scripts/astral_8h/render_visual_loop.py`: no stars, pale sky gradient, three
  drifting cloud layers (soft haze, mid clouds, high cirrus), domain-warped
  periodic FFT fields, precomputed cloud shading, and a six-mood color drift
  (Dawn → Morning → Noon → Golden → Rose → Lavender).
- Added `scripts/air_8h/contact_sheet.py`; iterated the contact sheet until the
  background cloud layer had visible texture while keeping the near/mid clouds
  thin and wispy.
- Added `scripts/air_8h/finalize.sh` and `scripts/air_8h/README.md`. The Air
  master uses a 600 s loop × 48 = 28,800 s, with stream-copied video and a 1 s
  quarter-sine audio ramp.
- Built a light-mode True Neutral watermark (`#1864ab`, the site's
  `[data-mode="light"][data-theme="true-neutral"]` `--accent`) for both the d20
  and wordmark. `make_watermark.py` now supports `--ink`, `--icon-ink`,
  `--text-ink`, `--shadow`, and `--suffix`; the original white assets are
  unchanged.
- Rendered `elemental_air` audio for 8 h at seed 11: `mix.flac`, 28,800.000 s,
  1.38 GB, mix RMS −20.8 dBFS.
- First visual loop render exposed a real 600 s seam: the far and cirrus layers
  used fractional tile speeds (0.55 and 1.35) and jumped at the wrap. Fixed by
  requiring whole texture tiles per loop: far 1×1, mid 2×1, cirrus 3×1. The
  corrected seam difference is 0.598 vs 0.110–0.127 interior frame steps.
- Final master: `renders/elemental_air_8h/elemental_air_8h_4k.mp4`, 50.68 GB,
  28,800.000 s, 864,000 video packets, 3840×2160 / 30 fps / H.264 / BT.709,
  AAC 296 kb/s. `verify.py` result: PASS.
- Also wrote the 5-minute preview (531.6 MB) and 4K poster. SHA-256 values are
  in `renders/elemental_air_8h/SHA256SUMS`; the master is
  `52380923d7648e2d5491aa5b2dfb29e80ae1f2b53023bbd386a130182a8159fc`.
- Added the Air variant and the integer-tile seam rule to
  `8-HOUR-VIDEO.md` §13 and a consolidated instrument/pulse palette section to
  `README.md`.
- No site code or deployment changes in this pass.

## 2026-12-04 — Elemental Earth 8-hour video

- Added the `earth` planet mode to `scripts/astral_8h/render_visual_loop.py`:
  an off-frame blue-green planet with ocean/land/coast fields, warm desert
  patches, ridged mountain ranges with small snow caps, sparse clouds, a cyan
  atmosphere rim, faint stars, and a four-mood drift (Atlantic → Teal →
  Emerald → Blue-green).
- Extended `scripts/air_8h/contact_sheet.py` to support palette-specific
  titles, mood names, and palette strips; Earth uses the white watermark.
- Added `scripts/earth_8h/finalize.sh` and `scripts/earth_8h/README.md`.
- Rendered the `elemental_earth` audio bed for 8 h at seed 11: `mix.flac`,
  28,800.000 s, 0.90 GB, mix RMS −21.6 dBFS. Audio seam ratios 0.98 / 0.74.
- Rendered the 600 s 4K Earth loop in 283 min. Seam difference 0.578 vs
  0.157–0.219 interior frame steps.
- Final master: `renders/elemental_earth_8h/elemental_earth_8h_4k.mp4`,
  38.26 GB, 28,800.000 s, 864,000 video packets, 3840×2160 / 30 fps,
  H.264 / BT.709, AAC 259 kb/s. `verify.py` result: PASS.
- Wrote the 5-minute preview (446 MB) and 4K poster. SHA-256 values are in
  `renders/elemental_earth_8h/SHA256SUMS`; the master is
  `fed83e5b2582e102372d4c16692b58ff0ceab34139481a21e1dfedc4c6b5458e`.
- Added the Earth variant to `8-HOUR-VIDEO.md` §14. No site code or deployment
  changes in this pass.

## 2026-12-04 — Elemental Fire 8-hour video

- Added the `fire` mode to `scripts/astral_8h/render_visual_loop.py`: lava sea,
  volcanic ridge, cooled crust plates, glowing cracks, open flames, ash
  embers, and an ash sky. Added anisotropic flame textures, flame-tongue
  sprites, and ash point layers.
- Extended `scripts/air_8h/contact_sheet.py` with the Fire palette/mood strip;
  Fire uses the white watermark.
- Added `scripts/fire_8h/finalize.sh` and `scripts/fire_8h/README.md`.
- Rendered the `elemental_fire` audio bed for 8 h at seed 11: `mix.flac`,
  28,800.000 s, 1.1 GB, mix RMS −23.5 dBFS. Audio seam ratios 0.03 / 0.78.
- Rendered the 600 s 4K Fire loop in 354 min. Seam difference 1.482 vs
  0.852–1.025 interior frame steps.
- Final master: `renders/elemental_fire_8h/elemental_fire_8h_4k.mp4`,
  86.94 GB, 28,800.000 s, 864,000 video packets, 3840×2160 / 30 fps,
  H.264 / BT.709, AAC 274 kb/s. `verify.py` result: PASS.
- Wrote the 5-minute preview (837 MB) and 4K poster. SHA-256 values are in
  `renders/elemental_fire_8h/SHA256SUMS`; the master is
  `5d200aeb4233a1d01ca62a47b7c17ada2c9ce915c1243a908e243feb67ea4f85`.
- Added the Fire variant to `8-HOUR-VIDEO.md` §15. No site code or deployment
  changes in this pass.

## 2026-12-05 — Toolkit compendium (Open5e)

- Chose Open5e as the content source after confirming D&D Beyond Maps has no
  official API. Only CC-BY-4.0 documents are used: SRD 5.2 (2024) and SRD 5.1
  (2014). No OGL-only sources in v1.
- Added `scripts/sync_open5e.py` (stdlib only). It fetches the Open5e v2
  resources, enforces `document__key` locally for `items`/`magicitems`, reads
  5e conditions from the `ConditionDescription` fixtures, normalizes each
  record, and writes `site/data/open5e/*.json`, `search.json`, and
  `manifest.json`. Minimum-count checks fail the build on upstream regressions.
- Added the static toolkit page: type chips, source filter, `/` and ⌘K search,
  deep links, statblock and spell/item/rule/class/species/background/feat/
  condition renderers, markdown tables, source/license badges, and a legal
  section with the verbatim CC-BY-4.0 attributions.
- Added `site/data/audio-map.json` (curated): creature type/environment, spell
  school, and condition to scene/stinger keys. The detail panel plays previews
  in place and links to `index.html?scene=<key>`.
- Added `?scene=<key>` handling to `app.js`; verified it opens the player bar on
  `boss_lair`.
- Added `make toolkit-data`, a deploy-workflow step, `_headers` rules for
  `/data/*`, a `/toolkit` rewrite, and Toolkit links in the nav and footers.
- Data at this snapshot: 3,419 entries (creatures 656, spells 658, magic items
  1,259, equipment 440, rules 283, conditions 30, classes 48, species 22,
  backgrounds 5, feats 18); 4.9 MiB raw, 539 KiB search index.
- Verified locally in Chromium: no console errors; all ten entry types render;
  deep links work; search and source switch work; scene and stinger previews
  load; `?scene=boss_lair` selects the correct bed. `node --check` passes for
  `toolkit.js` and `app.js`.
- Pre-existing uncommitted 8-hour video scripts were left untouched. Not
  committed or deployed; owner approval still required before push.

## 2026-12-05 — Encounter builder

- Added `site/encounter.html`, `site/encounter.js`, and `site/encounter.css`.
- 2024 difficulty uses the SRD 5.2 XP Budget per Character table (Low /
  Moderate / High, p. 202). 2014 uses the DMG XP thresholds (Easy / Medium /
  Hard / Deadly) with the monster-count multiplier and the under-3 / 6+ party
  adjustment.
- Party size and level, monster search over the same snapshot, quantity roster,
  a difficulty meter, budget/threshold breakdown, URL share state, and
  `localStorage` persistence.
- Ruleset switches remap monsters by name where both SRDs have them. Monsters
  without an equivalent are dropped and the party hint says so.
- Scene and stinger suggestions are weighted by monster XP, so a dragon defines
  the mix more than the owlbears beside it.
- Compendium detail pages now link to `encounter.html?...&m=<key>~1`; encounter
  statblocks link back to the full compendium entry.
- Extracted the Sources & Licenses cards into `site/legal.js`; the encounter
  page now has the same full block as the toolkit, and future SRD pages should
  include it.
- Added the `/encounter` 200 rewrite, no-cache headers for the page and script,
  nav/footer links, and raised the deploy workflow timeout to 30 minutes.
- Verified locally: 4 owlbears at 4×level 5 = 2,800 XP → Moderate (2024) and
  5,600 adjusted → Deadly (2014); party of 6 with one owlbear = ×0.5; party of
  2 with two owlbears = ×2; CR 0 bat falls back to 10 XP; level 17 budgets are
  18,000 / 28,800 / 46,800; share URLs restore the roster; no console errors.
- Compendium deploy: commit `a57b529`, Actions run `47561501849`.

## 2026-12-05 — OpenColor palette pass

- Added explicit OpenColor tokens to `styles.css` and moved the default theme
  to the orange/yellow families: dark mode uses orange-6, orange-7, orange-5,
  and yellow-5; light mode keeps the darkened orange-9/yellow-9 contrast
  variants.
- Replaced the custom encounter difficulty colors with OpenColor families:
  low/easy teal, moderate/medium yellow, high/hard orange, deadly red, trivial
  gray. Dark mode uses shade-4/5; light mode uses shade-9, with yellow and
  orange darkened slightly to clear 4.5:1.
- Replaced the custom `--blood`, `--track`, `--code-text`, and error colors, plus
  the print grays, with OpenColor values. Updated the `support.js` and `app.js`
  fallbacks to the new default accent.
- Contrast check: dark difficulty shades are 6.1–11.9:1 on `#1c1c22`; light
  difficulty shades are 4.75–7.96:1 on the light panel. The default accent
  (`orange-6`) is 6.6:1 on dark and its light counterpart is 5.34:1.
- Documented the mapping in `site/README.md`, `LICENSING.md`, and
  `TOOLKIT-ROADMAP.md`.

## 2026-12-05 — Elemental Water 8-hour video

- Added the `water` mode to `scripts/astral_8h/render_visual_loop.py`: vast
  ocean, horizontal swells, whitecaps, hazy horizon, low moon, broken moon
  path, stars, and drifting clouds.
- Extended `scripts/air_8h/contact_sheet.py` with the Water palette/mood strip;
  Water uses the white watermark.
- Added `scripts/water_8h/finalize.sh` and `scripts/water_8h/README.md`.
- Rendered the `elemental_water` audio bed for 8 h at seed 11: `mix.flac`,
  28,800.000 s, 1.1 GB, mix RMS −19.9 dBFS. Audio seam ratios 0.81 / 0.92.
- Rendered the 600 s 4K Water loop in 277 min. Seam difference 0.576 vs
  0.094–0.114 interior frame steps.
- Final master: `renders/elemental_water_8h/elemental_water_8h_4k.mp4`,
  51.79 GB, 28,800.000 s, 864,000 video packets, 3840×2160 / 30 fps,
  H.264 / BT.709, AAC 274 kb/s. `verify.py` result: PASS.
- Wrote the 5-minute preview (579 MB) and 4K poster. SHA-256 values are in
  `renders/elemental_water_8h/SHA256SUMS`; the master is
  `ae97eca731cdfade36d70b5bc45a160e1e379c73e179ae9bdbd63e4117823f23`.
- Added the Water variant to `8-HOUR-VIDEO.md` §16. No site code or deployment
  changes in this pass.

## 2026-12-06 — Landing rebuild, campaign hub, accounts

**Landing.** `index.html` is now the landing page: a live workbench demo,
the handoff, the campaign thread, the sound, and the receipts. The audio hub
moved to `sound.html`; old `/#scenes` links forward there in script. The social
card is `site/images/og/landing-1200x630.jpg` with source in
`assets/social/og-landing.html`.

**Player.** The mini player runs on every page except the sound hub. It reads
and writes `deathsaves.table.v1` (localStorage): scene, position, four stem
levels, volume, last tool. It restores the last scene paused on a new visit.
The header Play control resumes it, or drives the full player on the sound hub.

**Hero demo.** The landing workbench is interactive: 15 curated SRD monsters
with real 2014 difficulty math, a scene picker with four real mixes, and a
handoff link that carries the roster into the encounter builder. It has its own
audio element so the persistent player does not cover the panel, and it writes
the chosen scene to the table state.

**Campaign hub.** `campaign.html` + `campaign-state.js` own a local campaign
object (`deathsaves.campaign.v1`): sessions, scene, encounter link, notes, and
one `next`. The empty state can seed a five-session example. Starting a session
sets the table scene and offers the encounter. The landing swaps its example
strip for the real campaign when one exists.

**Sync codes.** The campaign sync is a code, not an account. `sync.js`
generates a 16-character code, derives an AES-GCM key with PBKDF2 (250k,
SHA-256), and encrypts the campaign in the browser. D1 `sync_blobs` stores only
salt, iv, and ciphertext under SHA-256(code); `PUT/GET/DELETE /api/sync/:id`
upsert, load, and remove it, with a 409 when the server copy is newer. The code
never reaches the server; losing it loses the cloud copy.

Email accounts were built first and abandoned: Cloudflare's Workers Free plan
only delivers Email Sending to verified destination addresses
(`E_RECIPIENT_PLAN_RESTRICTED`). The mail worker, auth endpoints, email
templates, and `[[services]]` binding were removed. Email Sending was disabled
and its DNS records removed.

- D1: database `deathsaves` (`b4fe056e-9628-45ec-92e1-d22c6930c66a`);
  `schema.sql` is the current schema, `migrations/0002-sync-codes.sql` dropped
  the account tables. Binding `DB` in `wrangler.toml` (a Pages deployment
  replaces the project binding set, so it must stay in the file).
- Local: `wrangler d1 execute deathsaves --local --file schema.sql` and
  `wrangler pages dev dist --port 8788 --d1 DB=<id>`.
- CI: the GitHub token needs Pages + D1. The workflow deploys Pages only; there
  is no mail worker step.

**lastTool.** The compendium, encounter builder, runner, sound hub, and campaign
hub each record themselves in the table state. The landing's campaign card
offers “Back to the …” for the last one.

**Verified.** 33 engine tests; HTML parse with no duplicate IDs; local API
happy path and negative paths (401 unauthenticated, 403 cross-origin, 429 rate
limit, single-use token); sign-in and sync round trip in the browser.

**Open.** The campaign object is one per browser; multiple campaigns per
account are supported by the API but not surfaced in the UI. Account deletion
is not exposed yet (D1 rows cascade manually).

## 2026-12-06 — Mini player EQ and same-document navigation

**EQ.** The mini player grew a 32-band meter on its own row between the title
and the seek bar (`mini-player.js`, `mini-player.css`). It is fed by a real
`AnalyserNode`: element → gain → analyser → speakers, built on the first gesture
because an `AudioContext` will not start without one. Volume moves to the gain
node while that graph is live (a routed media element ignores `.volume`), the
meter normalizes against a slow-decaying per-frame ceiling so quiet beds still
read, and colors come from the shared `--viz-*` tokens so themes and light mode
repaint it. `prefers-reduced-motion` drops it to ~6 fps; a paused scene leaves a
row of dim stubs; stingers hide the seek row and keep the meter.

**Continuity.** `page-nav.js` is new and loaded by every page except
`sound.html`. Same-origin links between the seven document pages fetch the
destination and swap `<main>` + footer in place, so the `<audio>` element and
the Web Audio graph survive a page change. The header is patched, not replaced
(current item, section row, wordmark target), and the page stylesheet set swaps
after the new sheets are in place. Shared modules load once; page behaviours
re-run on entry, each wrapped in a function so a second run cannot collide, with
their out-of-page listeners registered through `SiteNav.hold()` and observers
through `SiteNav.onLeave()`. Scroll is stored per history entry; Back restores
it. Leaving the landing with the workbench demo playing hands the scene to the
mini player at the same position. Everything fails open to a real navigation.

**Panel surface.** The panel is now opaque: the gradient sits on `--bg-2`, so a
large heading behind it no longer bleeds through the title. Stingers collapse
the seek row instead of leaving a blank band.

**Verified in the browser.** Landing → toolkit → encounter → runner → campaign →
about → colophon → landing with the scene playing throughout and no console
errors; the runner rendered an encounter carried in the query string; the
toolkit search and hash routes still work after two soft entries; volume at 0
drops the meter to rest and restores it at 0.8; close → header Play resumes with
the graph intact; rapid double navigation settles on the last target; all eight
pages load clean on their own. Detector: no findings in the new player or
navigation files; the 61 it reports are the site's pre-existing hero, eyebrow,
and contrast patterns.

## 2026-12-06 — Cross-browser verification and a repeatable smoke test

**Cross-browser.** The player and the same-document navigation now pass in
Playwright WebKit, Playwright Firefox 159 (launched with
`media.autoplay.default=1`, so the gesture path is enforced), and the real
Safari 27.2 driven through `safaridriver`: 50/50 checks in WebKit and Firefox,
24/24 in Safari. The checks observe the real graph — the harness wraps
`AudioContext`, `createAnalyser`, `createGain`, and `createMediaElementSource`
in the page — rather than inferring from pixels. Covered: a trusted click starts
the scene; leaving the landing swaps `<main>` and the footer without a document
load; the `<audio>` clock is still advancing a second later; the media element
source exists, the context is `running`, the analyser peaks at 192–208, and the
meter canvas is lit; the element sits at `volume = 1` with the fader on the gain
node; 0.35 persists across a reload; a click after reload resumes audio with the
graph intact; the toolkit search re-binds after a soft entry; Back stays
in-document; all seven document pages load standalone.

**Harness.** `tests/browser/` holds the suite: a CLI (`run.mjs`), a loopback
static server with Range support, a shared flow and in-page probe, a Playwright
adapter, and a Safari adapter over WebDriver. `make smoke` runs WebKit +
Firefox headless (~40 s); `make smoke-safari` runs the real Safari app;
`make smoke-setup` installs Playwright once. It needs a built `dist/` and fails
with a hint rather than rebuilding the audio. The checks are shared, so adding
an engine means writing one adapter.

**Safari gotcha.** Enabling remote automation is not enough on its own: Safari
must be quit and reopened, or the first session hangs for 30 seconds and
reports "The session timed out while connecting to a Safari instance."
`RESTART_SAFARI=1 make smoke-safari` quiets and relaunches it (windows are
restored).

**Open.** iOS Safari is still untested. The two iOS traps are handled by design
— volume on a gain node, no context without a gesture — but the hardware mute
switch silences routed Web Audio, as it does for `sound.html`. Chromium is not
in the harness; the in-app browser review already covers that engine.

**Deployed.** Both commits went to `main`; the Pages workflow restored the
cached audio, ran the engine tests, and deployed in 5m29s. The same suite,
pointed at `https://deathsaves.rip` with `--url=`, passes 50/50 in WebKit and
Firefox. Cloudflare Pages redirects `*.html` to the extensionless URL; the
navigation handles the fetch-side redirect, and the checks accept either form.

## 2026-12-06 — Campaign library and sync deletion

**Multiple campaigns.** `campaign-state.js` now owns a library
(`deathsaves.campaigns.v2`) instead of one campaign. The hub opens on a campaign
tab row: each tab carries the campaign name and its session count, the active
tab owns the arc, editor, and table card, and `+ New campaign` opens an inline
name form. Arrow keys move between tabs. The title renames in place, and
deleting a campaign is a two-step inline confirmation that names the session
count. Reading the old `deathsaves.campaign.v1` key migrates it into the library
and removes the old key.

**Sync.** `sync.js` now encrypts the whole library. `create()` writes the sync
state only after the PUT succeeds, `join()` returns the decrypted payload, and
joining merges by campaign id (newer `updatedAt` wins) before pushing the union
back. Blobs written before the change decrypt to a bare campaign; the normalizer
wraps them.

**Account deletion.** The sync panel grows a danger block: **Delete everything**
opens a native `<dialog>`, explains that the server copy and every local
campaign are erased, and requires typing `DELETE`. `SyncCode.remove()` calls the
existing `DELETE /api/sync/:id`, then forgets the code; local data is cleared
only after the request succeeds. **Disconnect** remains the non-destructive
path. The empty state exposes the same action when a code is linked but no
campaign remains.

**Verified.** 28 browser checks in WebKit (two campaigns, tab switching, inline
rename, new campaign, delete confirmation, account dialog + DELETE request,
local clear, legacy migration, 1440 and 390 widths with no horizontal overflow)
and 13 sync checks (create PUT payload, fresh join, merge-by-id). The page
renders without console errors. `node --check` passes on all four scripts.

## 2026-12-07 — Saved encounters

**Storage.** `saved_encounters` (`migrations/0003`) holds one named roster per
row: client UUID, `owner` = SHA-256(compact sync code), plaintext roster JSON,
`updated_at`. Same owner id as `sync_blobs`, so a sync code is still the only
account and the code never reaches the server. Plaintext is deliberate — the
roster is SRD-derived, and the list needs no per-row decrypt. Writes are capped
at 200 rows per owner to bound the free-tier quota.

**API.** `GET/POST /api/encounters` and `GET/DELETE /api/encounters/:id` under
`functions/api/encounters/`. Writes require same-origin and the owner in the
`x-ds-owner` header, never the URL. A stale `updatedAt` returns 409
`{code:"conflict"}`; another owner's id reads as 404. The list carries the
rosters too, so a device merges in one request.

**Client.** `saved-encounters.js` is local-first: localStorage is the source of
truth, the D1 mirror is best effort, tombstones carry deletes, and the merge is
last-write-wins per id with a re-pull on conflict. Without a sync code nothing
leaves the browser. `saved-encounters-ui.js` is the shared UI; `page-nav.js`
treats the data module as a shared module.

**UI.** No modal: an inline save form under the Difficulty actions and under
the runner hero, prefilled with the roster label ("Ghoul ×6") and reading
`Update encounter` when the URL carries `saved`. The builder gains a
`Saved encounters.` panel between Difficulty and Statblocks with Load, Run, and
a two-step Delete; the saved id rides in the URL so Run restores the runner's
per-roster table state and Load refills the builder.

**Verified.** 9 contract tests (`make test-api`) over the real route handlers
and the real client module against in-memory SQLite. Playwright WebKit pass on
save, reload, update, rename, run, load, Escape/focus, empty-roster refusal,
and two-step delete at 1440 and 390, dark and light + Lawful Good; no console
errors. The detector adds no finding beyond the site's existing `--faint`
small-text contrast in light mode.

**Deployed.** The migration went to the live D1 first, then `main` → Pages
(run 47841343889). Live probes: 401 without an owner, 403 cross-origin,
create/list/delete round trip, empty after. The live builder picks up the
existing sync code and reads "Linked to your code."

**Open.** Homebrew is still the other half of the roadmap line (`kind` is
reserved for it). PRODUCT.md sits only in the parent folder and there is no
DESIGN.md, so design passes keep running on the incumbent code; `impeccable
init` and `document` are the follow-ups.

## 2026-12-07 — Homebrew monsters

**Why this slice.** Saved encounters shipped the named roster, and `kind` was
left in `saved_encounters` for homebrew. This completes that roadmap line: a DM
can write a monster the SRD does not have and use it in the builder and the
runner.

**One table, two kinds.** `functions/_lib/encounters.js` now owns `KINDS`
(`encounter`, `homebrew`), `readKind`, `checkKind`, and `normalizeHomebrew`.
`POST /api/encounters` reads `kind` (default `encounter`), validates the right
body shape, refuses an id that exists under another owner or kind, and inserts
the kind. `GET /api/encounters` filters by `kind` and defaults to `encounter`,
so a client that predates homebrew gets exactly the list it used to. The
per-owner cap now counts per kind, so 200 saved fights do not block a monster.
`GET /api/encounters/:id` returns `kind`. No migration was needed.

**Validation.** Homebrew payload is canonical: size from Tiny to Gargantuan,
type ≤ 40 characters, CR 0–30, AC 1–40, HP 1–5000, speed ≤ 80, six ability
scores 1–40 (missing scores default to 10), up to 30 traits and 30 actions with
a name ≤ 80 and description ≤ 4000, total payload ≤ 64 KB.

**Client.** `site/homebrew.js` mirrors `saved-encounters.js`: localStorage is
the source of truth, the D1 copy is best effort, tombstones carry deletes, and
the merge is last-write-wins per id. It exposes `creatures()` shaped like the
SRD snapshot (`key` = `homebrew_<uuid>`, `doc` = `homebrew`) and `searchRows()`
for the builder index, plus `ready()`, which caps the first cloud merge at
2.5 s so a runner opened from a link can build combatants.

**UI.** `site/homebrew-ui.js` adds an inline editor to the encounter builder:
name, size, type, CR, AC, HP, speed, ability grid, and repeatable trait and
action rows. The library lists Add / Edit / Delete (two-step), and the hint
links to the sync code. Homebrew rows are `Add`ed through
`window.EncounterAddMonster`. The builder merges homebrew into `byKey` and
search, allows it under either ruleset, keeps it through a ruleset switch, and
drops the toolkit statblock link for it. The runner merges the same creatures
before `readUrl` and accepts `doc === "homebrew"`. `page-nav.js` treats
`homebrew.js` as a shared module, so the list survives soft navigation.

**Verified.** 5 new contract tests (`make test-api`, 14 total) cover create and
kind-separated listing, defaults and validation failures, the kind collision,
per-kind caps, the local creature shape, and two-device sync plus delete. In the
in-app browser: created “The Hollow Knight” (CR 5, 68 HP), saw it in search,
added it (1,800 XP, Low), switched to 2014 without a drop, and ran it in the
table runner (DEX +1, 68/68 HP) with no console errors.

**Open.** Homebrew is edited only in the builder, not in the compendium, and
the toolkit does not list homebrew entries. iOS Safari and Chromium remain out
of the automated smoke suite. Live deploy still needs `main` to push; the D1
schema did not change.

## 2026-12-07 — Wilderness scene batch

**Why this slice.** The Material Plane roadmap queues the wilds next. Desert,
swamp, and arctic are the three that share one travel idiom, so they ship
together and sit beside each other under the **Material Plane** filter.

**Engine.** `deathsaves/scenes.py` gains three parameter sets:

- `desert` — F2 Phrygian dominant, dune wind (`gust`), sand hiss in a high air
  band, sparse chimes as camel bells, low reverb (3.6 s).
- `swamp` — A1 Aeolian, water swells and drips (`tide`), `drop` bells, low
  lowpass, and the wettest reverb in the set (5.8 s, still under the 6 s fold).
- `arctic` — G2 Aeolian, wide `gust` swells, sub-bass drone, very low air band,
  and a new `ice` pulse.

`deathsaves/stems.py` adds `ice`: sparse crystalline cracks (bright noise plus a
crystal bell) over long wind swells. It is the only new pulse; desert and swamp
reuse `gust` and `tide`.

**Editorial wiring.** `site/data/audio-map.json` now leads desert, arctic or
tundra, and swamp or marsh with the new scenes. Site counts and prose moved
from 46 to 49 in `index`, `sound`, `about`, `README`, the social-card source,
and the Discord design/hosting docs. `assets/social/og-landing.html` and the
rendered `site/images/og/landing-1200x630.jpg` carry the new proof line.

**Verified.** `.venv/bin/python -m unittest discover -v`: 34 tests, OK, including
`test_wilderness_batch_is_dry_damp_and_cold` and the three scenes in the
loop-safe 12 s render list. `make site` rendered 49 scenes and 49 stingers; the
manifest reports 14 Material scenes. In the in-app browser the Sound page shows
49 cards, the Material filter reads 14, and Desert plays in the full player (the
visualizer and clock advance). The WebKit smoke suite passes 41/41.

**Open.** Jungle, Underdark, and Harbor remain in the roadmap, with the
candidate list behind them. Nothing is committed or deployed yet; the scene
batch is waiting on owner review.

## 2026-12-07 — The full location set

**Why this slice.** The user asked for every remaining queued location, not
another partial batch. That is the eight wilds and roads left on the Material
Plane roadmap plus the three civic spaces that fit the Settlements filter.

**Scenes.** `deathsaves/scenes.py` gains eleven parameter sets:

| Key | Category | Root / scale | Pulse |
|---|---|---|---|
| `jungle` | material | E2 Mixolydian | `rain` — rain sheets, insects, birds, a distant growl |
| `underdark` | material | G1 Locrian | `underdark` — drips, crystal chimes, a distant growl |
| `coast` | material | G2 Dorian | `coast` — surf, gusting wind, gulls, loose stone |
| `riverlands` | material | F2 Dorian | `river` — current, bubbles, reed birds, wood |
| `plains` | material | A2 Mixolydian | `plains` — wide wind, insects, distant thunder |
| `crossroads` | material | C2 Mixolydian | `crossroads` — wind, cart, hooves, a village bell |
| `canyon` | material | C3 Dorian | `canyon` — long wind, returning whistle, rockfall |
| `volcano` | material | D1 Harmonic minor | `volcano` — rumble, ash wind, eruption, embers |
| `harbor` | settlement | D3 Mixolydian | `harbor` — surf, hull, gulls, carts, dock wood, bell |
| `prison` | settlement | B1 Aeolian | `prison` — cell drips, chains, doors, whispers |
| `asylum` | settlement | D2 Locrian | `asylum` — clock ticks, doors, whispers, unstable bell |

**Pulses.** `deathsaves/stems.py` gets eleven schedulers built from the existing
event vocabulary — `steam`, `crackle`, `chirp`, `growl`, `drip`, `bell`,
`wave`, `hull`, `cart`, `wood`, `gust`, `rock`, `thunder`, `hoof`, `chain`,
`stomp`, `whisper`, `valve`, `whistle`, `quake`, `roar`. No new synth primitives
and no new timbres were needed; identity comes from the schedule, root, air
band, reverb, and bell voicing.

**Counts.** 60 scenes: 22 Material, 11 Settlements, 4 Inner, 4 Astral, 17 Outer,
2 Encounters. The README table, About counts/prose/changelog, Sound and Index
proof numbers, social-card source and rendered OG image, Discord design/hosting
notes, and the parent `PRODUCT.md` / `LANDING-PROOFS.md` all moved to 60.

**Audio map.** Desert, arctic, swamp, caves, coast, forest/jungle,
grassland/plains, lake, mountain, and urban now point at the new scenes first
where the mapping is a better fit.

**Verified.** `.venv/bin/python -m unittest discover -v`: 35 tests, OK, including
`test_remaining_locations_each_have_a_pulse` and all eleven scenes in the
loop-safe render list. `make site` rendered 60 scenes and 49 stingers; new mixes
land at −19.5 to −21.9 dBFS RMS with peaks ≤ 0.872, and the manifest groups
22 / 11 / 4 / 4 / 17 / 2. In the in-app browser the Sound page shows 60 cards,
every new card selects and plays with a live clock and meter, and there are no
console errors. WebKit smoke: 41/41.

**Open.** Nothing is committed or deployed. The complete location set is waiting
on owner review. All queued Material Plane roadmap items are now built; only the
deliberately deferred ideas remain.

## 2026-12-07 — Encounter states

**Why this slice.** The deploy for the location set is held on
`feat/encounter-scenes` until the fight has more than one state. The Encounter
category had only `boss_lair` and `combat`; both are excellent at one thing and
leave a gap between a lair and a full battle.

**Scenes.** Six new `category="encounter"` sets:

| Key | Root / scale | Character | Pulse |
|---|---|---|---|
| `ambush` | D♯2 Phrygian | Tight, sudden, steel from the dark | `ambush` — held breath, irregular impacts, a shriek |
| `chase` | G2 Mixolydian | Pursuit with no room to stop | `chase` — hard gallop, wind, a loose board |
| `duel` | D2 Harmonic minor | Two fighters and the space between | `duel` — heartbeat, step, steel, whispers |
| `boss_phase` | C2 Phrygian dominant | The second stage, no longer holding back | `boss_phase` — doubled gong drum and war kit |
| `siege` | A1 Aeolian | Inside the walls while the ram works | `siege` — distant drums, quake impacts, horns |
| `skirmish` | E2 Phrygian | Small, fast, dry | `skirmish` — snare/tom kit with a kick |

**Pulses.** `deathsaves/stems.py` adds six schedulers from the existing event
vocabulary (`heartbeat`, `stomp`, `wood`, `shriek`, `hoof`, `gust`,
`gong_drum`, `war_kick`, `war_tom`, `war_snare`, `war_hat`, `quake`, `wail`,
`whisper`). No new synth primitives or timbres.

**Loudness fix.** `skirmish` first rendered 1.9 dB under its stem target because
the war-kit crest factor hit the 0.9 peak ceiling. Lowering its stem targets
(not squashing the transients) puts it at −19.48 dBFS against a −19.42 target,
peak 0.900.

**Counts.** 66 scenes: 22 Material, 11 Settlements, 4 Inner, 4 Astral, 17 Outer,
8 Encounter. README, About, Index, Sound, social card and OG image, Discord
design/hosting notes, and the parent product/proof docs all moved to 66.

**Verified.** `.venv/bin/python -m unittest discover -v`: 36 tests, OK, including
`test_encounter_batch_is_tight_fast_and_heavy` and all six in the loop-safe
render list. The full site render produced 66 scenes and 49 stingers; the six
new mixes were previewed in the browser and the WebKit smoke suite passed 41/41.

**Deployed.** `feat/encounter-scenes` merged to `main` in `4bad873`; Pages run
`47930918662` succeeded. The live manifest reports 66 scenes (22 material, 11
settlement, 4 inner, 4 astral, 17 outer, 8 encounter) and every new audio file
returns 200. Production smoke: 41/41.

## 2026-12-07 — Moods category

**Why this slice.** Every scene family so far is a place or a fight state. There
was no bed for the emotional beat itself — the pause before a negotiation, the
walk back from a grave, the moment a plan comes together. Moods fill that gap
as a seventh browser family, filed under `category="mood"`.

**Scenes.** Ten new parameter sets:

| Key | Root / scale | Use | Pulse |
|---|---|---|---|
| `tension` | C2 Phrygian | The moment before | Held pulse, clock, creak, whisper |
| `dread` | D1 Locrian | Something is coming | Slow heart, chain, growl, gong |
| `mystery` | B2 Dorian | There is a pattern here | Knocks, chime, drip, whisper |
| `wonder` | D3 Major pentatonic | You have never seen this | Breath, chime, gust; choir swells |
| `hope` | A2 Ionian | It might still be all right | Warm breath, morning bell |
| `grief` | D2 Aeolian | What is left after | Slow breath, distant bell, drip |
| `urgency` | F♯2 Dorian | There is no time | Double-time clock, engine |
| `triumph` | F3 Ionian | We did it | Gong, drums, bright bell; choir swells |
| `calm` | B1 Ionian | Nothing is hunting you | Slow breath, one chime, drip |
| `unease` | D♯2 Locrian | Something is slightly wrong | Whisper, tick, door, creak |

**Pulses.** Ten schedulers in `deathsaves/stems.py`, all from the existing event
vocabulary. No new synth primitives. Wonder and Triumph use `figure_kind="choir"`
so the bells stem carries choral swells instead of a bell cloud.

**Category wiring.** `deathsaves/scenes.py` allows `mood`; `site/app.js` adds the
**Moods** group after Encounters with the note “Emotional beds for the moment,
not the place.” Counts moved to 76 scenes / seven families in the site, README,
About, social card and OG image, Discord docs, and the parent product/proof
docs. The blog's Discord post now says 76 scenes.

**Bug caught.** `urgency` first set both breath and air LFO periods to 5.0 s;
the constraint test caught the equal resolved rates. Air is now 4.3 s.

**Verified.** `.venv/bin/python -m unittest discover -v`: 37 tests, OK, including
`test_mood_batch_covers_the_emotional_range` and all ten in the loop-safe render
list. `make site` rendered 76 scenes and 49 stingers; the mood mixes land at
−18.3 to −21.4 dBFS with peaks ≤ 0.9, and the manifest groups 22 / 11 / 4 / 4 /
17 / 8 / 10. In the browser, the Moods filter reads 10, every card selects and
plays with a live meter, and there are no console errors. WebKit smoke: 41/41.

**Shipped.** Committed to `main`; the Pages push that carries this entry deploys
the category and the ten mixes.

## 2026-12-08 — Audit pass, 20/20

**Why this slice.** The 6 December audit scored the site 17/20 with two open P2
findings. A re-audit after the Moods and party-seat work moved the score to
18/20, then to 20/20 once the two defects were fixed. This entry ships those
fixes and brings the Colophon in line with the measured result.

**Fixes.**

- `site/landing.css` — the home ledger's "next" card tints its own surface with
  `--accent`, dropping raw `--highlight` / `--accent` labels to 4.27–4.30:1 in
  light mode. Each label now mixes 85% toward `--text` in light mode only.
  Rendered-computed contrast: title 5.01–5.29:1, state 5.03–6.41:1 across all
  ten light palettes; dark mode unchanged at 11.76:1 / 7.37:1.
- `site/encounter.css` — `.enc-panel` set a min-content floor that made the
  builder 323 px at a 320 px viewport. `min-width: 0` lets it shrink; all eight
  pages now report `scrollWidth === clientWidth` at 320, 390, 768, and 1440.
- `site/styles.css` — range inputs dropped the base outline and relied on a
  ~35%-alpha halo near 1.7:1. They now take the shared 2 px `--highlight`
  outline at 2 px offset. Pixel sampling on the outline against the panel:
  5.09–5.38:1 light, 8.02–13.33:1 dark across all ten palettes.
- `site/colophon.html` — audit section moved from 17/20 to 20/20, eight core
  pages, both P2s closed, and the slider focus ring documented.
- `discord-bot/DESIGN.md` / `HOSTING.md` — stale 66-scene counts moved to 76
  (the bot README and the site were already at 76).

**Verified.** Audit reports in `.impeccable/audit/`: three passes on 8 December
(18/20 → 20/20 → 20/20), the last in WebKit and Firefox at 320/390/768/1440,
with Lighthouse 100 for accessibility, best practices, and SEO on all eight
pages. `make html` rebuilt eight pages; `.venv/bin/python -m unittest discover
-v` passed 37 tests; `make test-api` passed 14; `make smoke` passed 82/82 across
WebKit and Firefox.

**Shipped.** Pushed to `main` in `5453435`; Pages run `48073236514` deployed in
under two minutes. Live probe: `/colophon` reads 20/20 with the eight-page
audit. The remaining P3 was closed the same day; see the next entry.

**Open.** iOS Safari and Chromium remain outside the automated suite.

## 2026-12-08 — Landing distill

**Why this slice.** The 20/20 audit left one P3: the landing page carried five
kicker/eyebrow labels, four of them numbered. The numbering implied a sequence
the page does not have, and the closing "Start here" kicker repeated its own
heading.

**Cuts.**

- Removed the four numbered section kickers (`01 — The handoff` through
  `04 — The receipts`) and the `Start here` kicker. Each section now opens on
  its H2, which already carries the subject.
- Removed the hero eyebrow "For the modern DM". The Impeccable craft floor
  bans kickers and eyebrow chips above headings outright, so the H1 leads.
- Deleted the now-unused `.lp-eyebrow` / `.lp-kicker` rule from
  `site/landing.css` and bumped its cache key to `2026-12-08b`.

**Verified.** The mechanical detector now returns no kicker findings on the
landing page; the remaining warnings are the known gradient false positives,
the site's italic serif H1, and two pre-existing advisories. Screenshots at
1440 and 390 confirm the section rhythm still reads without the labels.
`make html` rebuilt eight pages and `make smoke` passed 82/82 across WebKit and
Firefox.

## 2026-12-08 — Discord bot M4

**Why this slice.** M1–M3 shipped the commands, crossfade, stingers, volume, and
resume. M4 turns the trial build into something a host can run and watch:
preflight, readiness, metrics, rate limits, reconnect supervision, a pinned
image, and a soak harness.

**Runtime.**

- `src/preflight.ts` checks ffmpeg, the data directory, and one real scene
  decode before login. A broken host fails at boot instead of mid-session.
- `src/health.ts` serves `/health` (503 until catalog, preflight, and gateway
  are ready) and `/metrics` (Prometheus text). The Docker healthcheck and the
  compose healthcheck both use it.
- `src/metrics.ts` counts commands, scene changes, stingers, rate-limit
  refusals, decode hits/misses, and reconnects; gauges cover guilds, sessions,
  uptime, RSS, heap, catalog counts, and cache entries.
- `src/ratelimit.ts` enforces one scene change per 3 s per guild and one
  stinger per second per guild and per user.
- `src/session.ts` adds a reconnect supervisor: discord.js gets 5 s to recover,
  then the bot performs one clean rejoin; a second disconnect leaves and logs.
- `src/logger.ts` hashes guild and channel IDs to 10 hex characters by default
  (`LOG_HASH_IDS=false` opts out).
- `/help` joins the command set, with counts read from the manifest.

**Host.**

- `Dockerfile` adds labels, `STOPSIGNAL`, `--enable-source-maps`, and a
  `/health` healthcheck; the image carries `scripts/backup.mjs` and
  `scripts/soak.mjs`.
- `docker-compose.yml` uses a named `bot-data` volume, `init`, a 30 s stop
  grace period, log rotation at 10 MB × 5, and the healthcheck.
- `deploy.sh` snapshots the database, pulls the pinned image, recreates the
  container, waits for `healthy`, and rolls back to the previous image on
  failure. `backup.sh` uses `VACUUM INTO`, copies the snapshot to `./backups`,
  and prunes after 14 days.
- `.github/workflows/discord-bot.yml` runs `npm run check`, builds the image,
  runs a 300 s fast soak inside it, then publishes
  `ghcr.io/sbolen/deathsaves-discord-bot:sha-<sha>` and `:latest`.
- `RUNBOOK.md` covers first deploy, updates, the six-hour soak, the
  host-migration drill, backups/restore, rollback, and troubleshooting.

**Tests.** 24 `node:test` cases over the transition policy, mixer (snap, fade,
stinger, loop, stop), catalog load/resolve/URL, health readiness/metrics, rate
limits, labels, and log hashing. `npm run check` passes typecheck, test
typecheck, and the suite.

**Verified.** `docker build` succeeded; the container preflight loaded 76 scenes
and 49 stingers, decoded Dungeon (60 s) with ffmpeg 5.1.9, and served `/health`
before an intentionally invalid token exited. The image's fast soak encoded
15,000 frames (3.5 MB Opus, 0 errors, RSS 138→152 MB). A 120 s real-time soak
passed at frameRatio 1.0 with RSS 88→72 MB. The full six-hour soak and the
migration drill are host checks in `RUNBOOK.md`.

**Shipped.** `ebae0e5` is the M4 build; `330c4a1` narrows the image workflow to
code changes; `d00b2ba` publishes a multi-arch image; `7e9e441` fixes the test
count. Discord bot run `48079424197` passed in 4m41s (15 s of typecheck/tests,
then image build, in-image 300 s fast soak, and publish). The published
manifest `sha256:69537b99…` carries `linux/amd64` and `linux/arm64`; the arm64
image was pulled on the Mac and its 15,000-frame soak passed with 0 errors.

**Deployed.** The image is live at
`ghcr.io/sbolen/deathsaves-discord-bot:latest` (and `sha-d00b2ba`). The host
pull/`up` still needs the RackNerd box and the real bot token, which are not in
this workspace; `./deploy.sh` is the host step.

**M5.** Drafts added: `PRIVACY.md`, `TERMS.md`, `TESTERS.md`, and
`VERIFICATION.md`. The privacy and terms pages were published the same day
(see the next entry); still owner-side: create the support server, recruit 2–5
then 10 DMs, and submit App Verification at 100 guilds.

**Open.** Filter sweeps are still logged but not applied. `opusscript` remains
the encoder until stream count justifies native Opus. iOS/Safari and Chromium
are still outside the site smoke suite; the bot has no physical-device test.

## 2026-12-08 — Bot legal pages

**Why this slice.** Discord App Verification needs public privacy-policy and
terms URLs. The bot drafts were ready; M5 could not move without somewhere
stable to point Discord at.

**Pages.** `site/bot/privacy.html` and `site/bot/terms.html` use the existing
About hero, section, table, and footer vocabulary, so light mode and all ten
palettes inherit the site's tokens. The privacy page lists the five stored
fields, the never-stored list, hashed logs, deletion, children, and contact;
the terms page covers acceptable use, rate limits, availability, liability,
termination, and the MIT/CC0 split. Both use the GitHub issue tracker as the
support contact until the support server opens.

**Build.** `scripts/build_site.py` now walks `rglob("*.html")` and prints
relative paths, so nested routes get the same partial inlining as root pages.
`styles.css` gains one `.legal-copy` block (72ch measure, serif h3, list and
code rhythm). The footer's legal line links Privacy and Terms on every page,
and the Markdown mirrors, runbook, verification checklist, roadmap, and bot
README point at the live URLs.

**Verified.** `make html` built 10 pages, including `bot/privacy.html` and
`bot/terms.html`; the partials and template tokens resolved, and the pages
serve at `/bot/privacy.html` and `/bot/terms.html` (the clean `/bot/privacy`
form is the Pages pretty-URL redirect). The legal pages use no new scripts or
styles beyond the shared stack.

**Shipped.** `0d5c9c6`; Pages run `48082533143` succeeded in 7m36s (the engine
tests ran because the browser flow changed; audio and toolkit caches hit).
Live probes: `/bot/privacy` and `/bot/terms` return 200 with the expected titles
and the 8 December date; the footer links render on `/` and `/blog/`. The
verification checklist lists the two live URLs and the GitHub issues contact
until the support server opens.

## 2026-12-08 — Discord link, About CTA, homepage backlog

**Why this slice.** The bot is running on the host and the support server has a
public invite. The site should point at it, and the About page should explain
the bot before asking someone to join.

**Links.** The shared footer gains a Discord icon between Bluesky and YouTube,
using the Simple Icons path and the same `target`/`rel`/`aria-label` pattern as
the other social links. The About page gains a "Take the table into Discord"
section after the toolkit: 76 scenes and 49 stingers in the voice channel, a
primary **Join the Discord** button to `https://discord.gg/MER576Vy8D`, and a
ghost **Bot privacy & terms** link to `/bot/privacy.html`. The section reuses
the About CTA card; `.bot-cta` drops its bottom margin before the campaign
section.

**Backlog.** `TOOLKIT-ROADMAP.md` gains a homepage item: use Impeccable to add
a Discord bot section to the landing page once tester feedback gives the copy
something concrete to say.

**Verified.** `make blog` + `make html` built 10 pages; the Discord invite is
present once in the home footer, once in the blog footer, and twice on About
(the icon and the CTA); 86/86 WebKit + Firefox smoke checks pass. The detector
adds no new finding category; the new CTA is plain text and existing tokens.

**Shipped.** `f49159c`; Pages run `48098783744` succeeded in 1m24s. Live
probes: `/about` returns 200 with `id="discord"`, the **Join the Discord**
button, and the footer icon; `/` and `/blog/` each carry the invite once in the
footer; `styles.css` serves as `2026-12-09d`.

## 2026-12-08 — Encounter builder: challenge-rating add

**Why this slice.** The reference encounter calculator lets a DM add an amount
and a CR without naming a monster. The builder already had the SRD search, so
this adds both readings of that request: browse real monsters by CR, and
quick-add a generic CR slot when only the XP math matters.

**Search.** `encounter.js` gains a `cr` filter beside the name search. The
select is built from the same XP-by-CR ladder used for budgets, so it includes
CR 0, 1/8, 1/4, and 1/2. Choosing a rating lists every eligible monster at that
CR (both rulesets and homebrew), and the count reads "N matches at CR X".
Search text and the CR filter compose.

**Generic slots.** A quick-add row takes an amount and a CR and stores a
`cr:<value>` key in the same roster map as real monsters. `resolveCreature`
synthesizes the XP and label, so generic slots count toward difficulty, appear
in the roster, share/save URLs, and `localStorage`. They get a dashed
placeholder instead of a statblock, and the placeholder's **Find CR X
monsters** button points back at the search filter. **Run this encounter** is
hidden when the roster is generic-only; when named monsters are present the
runner URL drops the generic keys.

**Storage.** Generic keys use a colon and a decimal point, so the encounter
validator now accepts `[A-Za-z0-9_.:-]` in a monster key. Saved encounters that
mix generic and named slots still sync; the saved-list Run link is omitted for
generic-only records, and every runner URL carries only the named monsters.

**Verified.** Built `dist/` and checked in WebKit at 1280, 390, and 320 px: the
CR filter lists only the chosen rating, quick-add resolves 3 × CR 5 to 5,400
XP, fractional CR 1/2 restores from the URL, the 2014 switch keeps generic
slots, generic-only rosters hide Run, mixed rosters keep it, and no page
overflows. `node --test tests/test_encounters_api.mjs` passes 16/16, including
a new generic-key round trip and a runner-URL filter check.

## 2026-12-09 — Daily budget: hierarchy polish

**Why this slice.** The day ledger had the right data and the right story, but
it did not read as one instrument: the balance was the quietest line, the key
was cryptic, and the derivation note competed with the meter. The proof sheet
(`.impeccable/review/daily-budget-proof/`) diagnosed the hierarchy and offered
three directions. Direction A was approved: keep the recorded `used / total`
contract and give the balance a stronger second voice.

**The band.** In the session form the day now reads as a ledger band between
Scene and Notes, with a rule above and below and its own padding. The balance
moves to the right of the total as a serif figure with a small `XP LEFT` /
`XP OVER` label; red is reserved for over. The total, balance, balance label,
and unit are rebuilt as spans so the type scale is explicit rather than
inherited.

**The meter and key.** The track grows from 10 to 14 px with a 4px radius,
2px segment gaps, and a white cap marker on an over day. The key gains a
`Fight difficulty` lead-in (just `Difficulty` in the runner rail), round
swatches, and a dashed pending swatch. The derivation note becomes a native
`<details>` disclosure under the fights, labelled **How this budget is set**;
an empty day hides the key and the disclosure and shows a dashed track instead.

**The rows.** Each fight carries a 6px tone dot in its difficulty colour, and
**Run** becomes a quiet pill that turns accent on hover. The arc card meter
follows at card scale: 12px micro text, 5px bar, 1px gaps, `1,200 / 13,200`
spacing, and a red total on an over day. The add field placeholder is now
`Paste an encounter link` rather than a sample URL.

**Mobile fix.** The 390px pending fight in the runner had been collapsing: the
`.day-row` `grid-area` names leaked onto `.day-row-copy` / `.day-row-xp` inside
`.day-pending`, creating phantom columns and overlapping text. Scoping those
rules to `.day-row` restores the intended two-column pending row with the Add
button on its own line.

**Verified.** No new tokens or typefaces; the scoped override in the proof was
merged into `day-budget.css`, `campaign.css`, and `runner.css`. `make test-js`
passes including the 15 XP-budget tests; the 39 Python constraint tests pass.
Rendered from `dist/` in WebKit: campaign at 1440 under, over, empty, and with
Change open; runner under and pending; campaign and runner at 390; the arc and
light mode. The keyboard path was exercised for the disclosure (Enter/Space),
Change, Remove, and Add; there are no console errors and no horizontal overflow
at 1440, 768, 390, or 320.

## 2026-12-09 — Scene prefetch on hover and focus

**Why this slice.** Scene mixes are ~1.4 MB and the incoming crossfade deck only
started loading after a selection, so the first moment of a scene could wait on
the network. Hovering or keyboard-focusing a card is intent; warm the file then
and the deck's own request usually comes out of cache.

**The helper.** `site/scene-prefetch.js` is a small global
(`window.ScenePrefetch`) with `warm(url)` and `bind(node, url)`. Hover waits
150 ms so a pointer crossing the grid does not start downloads; keyboard focus
(`:focus-visible`) warms immediately. Fetches use `cache: "force-cache"`, read
the body so the whole file is stored, dedupe by URL, allow two in flight, and
skip Data Saver or 2G connections. A failed fetch is forgotten so later intent
can retry.

**Wiring.** Every sound-hub scene card binds `${AUDIO}${scene.mix}`; the landing
page's four demo chips bind `audio/<key>/mix.mp3` through the same helper.
`scene-prefetch.js` loads before `app.js` and `hero-demo.js`; version queries
were bumped (`app.js`, `hero-demo.js` to `2026-12-13b`), and `_headers` now
revalidates `/scene-prefetch.js`.

**Verified.** `make html` rebuilt `dist/`. A throwaway Playwright check against
the built site in WebKit and Firefox: hovering a card warms the expected
`mix.mp3`; a pointer pass-through starts nothing; hovering the same card twice
still makes one fetch; a click still plays and marks the card active; the
landing chip warms its mix; no page errors. Firefox also passed the keyboard
path (Tab focuses a card and warms it). WebKit skips non-form controls on Tab
under the default macOS keyboard setting, so that engine could not exercise the
focus path.

**Shipped.** Commit `e55675c`; not pushed or deployed yet.

## 2026-12-09 — Automatic transition stinger

**Why this slice.** The crossfade policy already knew how big a scene change
was, but the moment a scene turned into an encounter still sounded like any
other fade. The hub now scores that change, with a toggle for tables that would
rather keep it quiet.

**The rules.** Entering `game_state="combat"` from exploration, travel, social,
or rest plays `roll_for_initiative`; entering `boss` plays `boss_reveal`.
Changes inside an encounter (combat to combat, combat to boss, boss to boss)
stay quiet, and the first scene picked from silence is never scored. A failed
playback never fires a stinger.

**The control.** An **Auto-stinger** toggle sits above the stinger grid, shows
on/off in its label and dot, and defaults on. The choice persists through
`TableState` as `autoStinger`, which is additive to the v1 record (older saved
records read the default). The stinger button paints from that state on load.

**Crossfade fix.** Testing rapid switches exposed a Firefox-only
`NotSupportedError: AudioParam.value setter: Can't add events during a curve
event`. Firefox cannot interrupt a `setValueCurveAtTime` — even after
`cancelScheduledValues`, and it has no `cancelAndHoldAtTime`. Fades are now a
24-point chain of `linearRampToValueAtTime` values built from the same
equal-power shape, which is audibly identical, stays smooth, and can be
cancelled or retargeted mid-fade in every engine. `holdParam` wraps the cancel,
and `setValueCurveAtTime` is gone from `app.js`.

**Verified.** `make html` rebuilt `dist/`. Throwaway Playwright checks in
WebKit and Firefox: default on; first selection quiet; social→combat fires one
`roll_for_initiative`; combat→combat and combat→boss stay quiet; rest→boss
fires `boss_reveal`; toggling off silences the next combat entry; the choice
survives a reload both ways; no page errors. `make test-js` passes 15/15.
`make smoke` passes 86/86 in both engines. Its two prior failures were a stale
assertion that expected the lead post's scene chip to be **Dungeon**; the probe
now reads `data-scene-title` from the chip it clicks, so both blog checks
follow the post rather than a fixed slug.

**Shipped.** Committed; not pushed or deployed yet.

## 2026-12-11 — DM expansion and Discord recap/loot

**Why this bundle.** The DM expansion moved DeathSaves from a scene player to a
session conductor, table display, and campaign memory. Ten slices merged on
`main` between `818325c` and `eabdc25`, followed by the player-safe share layer
(`07be235`) and Discord `/recap` + `/loot` (PR #11, `eac6aad`). The migration
`0004-share-links.sql` is applied to the live D1 database.

**Conductor.** Session run sheets, the conductor dialog (Start, Back, Advance,
Hold, Duck, End), the session clock, next-beat preview, clickable run sheet, and
the end ritual. The end ritual finalizes in-progress combats, queues the next
session, and drafts an editable recap with write-back for linked NPCs and thread
clocks.

**Table mode and display.** The runner has a full-screen table mode with wake
lock, large targets, a tappable order, and `Open player display`. The display is
a standalone TV window synced over `BroadcastChannel("deathsaves.table")`. It
shows scene, round, current turn, initiative, player HP, and conditions; it
never receives notes, upcoming beats, raw statblocks, or monster HP. The safe
snapshot contract is `site/table-display.js`.

**Score controls.** Duck is hold-or-toggle and never overwrites the saved
volume. Panic fades to silence. Five moods (Bright, Neutral, Muffled, Distant,
Tense) are lowpass/high-pass/high-shelf filters plus a distance trim, not new
renders. The runner, table mode, conductor, and sound-hub engine all apply the
same mood. `D` duck, `P` panic, `M` / `Shift+M` cycle.

**Speed layer.** The shared `Cmd/Ctrl-K` palette covers SRD entries, scenes,
stingers, and page actions. The runner keeps a bounded undo history for HP,
conditions, turns, rounds, initiative, names, players, legendary/lair actions,
sorting, and reset; `Cmd/Ctrl-Z` restores the last action.

**Notebook.** Phase 0 session tags/search/export; Phase 1 typed, linked entities
with DM-only cards; Phase 2a party/loot ledger; Phase 2b combat history and
end-session write-back; Phase 3 seeded generators for NPCs, factions, threads,
locations, and twists; Phase 4 player-safe share projection, D1 share links,
handouts, and JSON restore.

**Player-safe sharing.** `Notebook.sharePayload()` drops session notes, secret
cards, `npc.secret`, `thread.truth`, planned sessions, and unclaimed loot. The
raw token stays in the URL fragment; the server stores only SHA-256(token).
`share.html` is a read-only player view with print styling. The campaign hub can
publish, copy, and revoke the link, print letter/notice/rumor/menu handouts, and
restore a campaign from JSON.

**Discord.** `/recap link:<share link or token>` and `/loot` accept a share link
or raw token, reject foreign hosts, hash the token locally, fetch the
player-safe payload, and post the recap or claimed loot. They support
`private:true`; the bot stores neither token nor payload.

**Verified.** `make test-js` passes 112 tests; the Discord bot suite passes 59
tests; `make html` builds 13 pages; `make smoke` passes 86/86 in WebKit and
Firefox. Chrome checks covered the conductor, table mode, display sync, mood
filters, palette/undo, the builder, share links, handout print mode, JSON
restore, and Discord helpers. The live D1 `share_links` table exists.

**Deployed.** Pages run `48888563913` succeeded in 1m7s; the Discord bot run
`48888563859` passed its checks and published the updated image to
`ghcr.io/sbolen/deathsaves-discord-bot`. Live probes: `/blog/the-whole-night/`
and `/share` return 200; a PUT/GET/DELETE share-link round trip succeeded and
the deleted link then returned 404.

**Blog.** The release post is published at `/blog/the-whole-night/` from
`blog/src/content/blog/the-whole-night.md` (`draft: false`). It covers the
conductor, table mode/display, score, palette/undo, notebook Phases 0–4,
sharing, and Discord.

## 2026-12-12 — Site-wide privacy notice (PR #12)

**Why this slice.** The privacy notice was the last **Next** item before reach
and Discord operations, and it had to wait for the DM expansion because that
added notebook, share, and encounter data. The site already described parts of
the model on `about.html#privacy`, but there was no single page for the whole
website and no statement for the plaintext saved-encounter rows.

**The notice.** New `site/privacy.html`. It lists every browser key, the
encrypted campaign sync (PBKDF2 + AES-GCM under SHA-256(code)), the plaintext
saved encounters and homebrew keyed by the same code hash, public share links
with the token in the fragment, encounter codes in query strings, Cloudflare
request logs and network-error reports, the Ko-fi widget, the no-analytics and
no-cookie position, retention, and each delete control. The footer and About
nav now point at `/privacy.html`; `about.html#privacy` separates the encrypted
campaign sync from the plaintext encounter rows; the Discord page is retitled
**Discord bot privacy** and cross-links the site notice.

**Erasure fix.** `DELETE /api/sync/:id` now deletes `saved_encounters` for the
same owner in the same D1 batch as the `sync_blobs` row. Before this, **Delete
everything** removed the encrypted campaign and forgot the code but left the
readable encounter rows in D1. The dialog now names the encounter rows and says
published share links are revoked separately.

**Verified.** `make test-js` passes, including the new offline
`tests/test_sync_api.mjs` cascade test. `make html` builds 14 pages. In-app
browser at 888x804: `/privacy.html` and `/bot/privacy.html` load with no console
errors; nav state, footer link, tables, and cross-links render correctly.

**Shipped.** PR #12 merged into `main` in `f8d6192`.

## 2026-12-12 — War Choir combat scene (PR #13)

**Why this slice.** A `war_choir` scene had been sitting uncommitted on `main`
and in a `feature/war-choir` worktree that was 35 commits behind. The branch was
rebuilt from current `main` so the catalog counts, sound page, and tests match
the shipped tree.

**The scene.** `war_choir` is the 78th scene: F2 Phrygian, the war pulse under
an ensemble of choir and low brass, no melody, 7.2 kHz combat tilt, and stem
targets that keep the drums in front of the bells. It reuses the existing
ensemble and pulse schedulers; there is no new engine path.

**Catalog and tests.** `README.md` and `site/sound.html` move to 78 scenes. The
catalog test now expects 78, the brightness exception is the pair
`{combat, war_choir}`, and a dedicated test checks the choir and low-brass
voices, the war pulse, and the stem balance.

**Verified.** `.venv/bin/python -m unittest tests.test_constraints -v` passes 40
tests in 122 s. `make test-js` passes. `make html` builds 13 pages before the
privacy merge, 14 after it.

**Shipped.** PR #13 merged into `main` in `9ae94f3`. The scene's rendered audio
is produced by the Pages workflow, not committed.

## 2026-12-12 — Remove the header Play button (PR #14)

**Why.** The global header **Play** control read as both “play audio” and “play
the game,” while it only ever controlled the score. The landing hero and the
sound cards already have contextual play buttons, and the mini player covers
pages with audio, so the header did not need a third entry point.

**What changed.** Removed the button from the shared header and deleted
`site/site-play.js`. Removed its script tags from every page and the Astro blog
layout, its `page-nav.js` registration, the `_headers` cache rule, the
desktop/mobile CSS, and the README references. The backlog item is removed and
marked shipped. Also corrected the landing and About scene counts to 78; the
War Choir merge updated Sound and the README but missed those pages.

**Verified.** `make test-js` passes. `make blog` builds 18 pages and `make html`
builds 14. In the in-app browser at 1000px: no header Play control, the theme
selector and nav are intact, the landing proof reads 78 scenes, and there are no
console errors.

**Shipped.** PR #14.

## 2026-12-16 — Instrument bed expansion (PR #16)

The user liked the larger instrument palette of Google Lyria 4 but kept the
no-samples / no-models promise. The procedural engine now has a chamber bed.

- **New voices** in `deathsaves/instruments.py`: `harp` (stretched-partial pluck
  with finger noise), `cello` (solo bowed body, bow noise, delayed vibrato),
  `horn` (warm slow-bloom French horn), `oboe` and `clarinet` (formant reeds
  with opposite harmonic color), `vibraphone` (metal bar + motor tremolo), and
  `marimba` (wooden mallet). All are pure functions of local time, deterministic,
  and zero-length safe.
- **Scheduling** in `deathsaves/stems.py`: `_schedule_ensemble_layers()` is
  shared by `schedule_ensemble_figures()` and the new `schedule_scene_figures()`,
  which layers `ensemble_swells` / `ensemble_lines` over bells, organ, strings,
  choir, and synthwave figures inside the existing `bells` stem. No new stems,
  files, or API cost.
- **Scene beds** in `deathsaves/scenes.py`: `Scene` validation allows layers on
  any figure kind; `_BED_EXTRAS` appends curated chord swells and sparse phrases
  to 76 scenes (scale-degree progressions follow each scene's root/mode).
  Every scene except `crypt_air` now carries an instrument bed; `dungeon` keeps
  its lone reed line.
- **Docs/tests:** `README.md` stem table and instrument palette updated; new
  constraint tests cover voice purity, catalog coverage, and bed layering.
- **Verified:** `.venv/bin/python -m unittest discover -v` — 44 tests pass in
  186.4 s; `make test-js` passes; `make html` builds 14 pages; browser smoke
  passes 88/88 in WebKit and Firefox. Chromium was not run locally because the
  Playwright Chromium binary is not installed.

**Shipped.** PR #16. CI renders the new audio on merge.
