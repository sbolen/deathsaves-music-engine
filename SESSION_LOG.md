# Session log — DeathSaves.rip

- **Last updated:** 2026-12-03
- **Repository:** https://github.com/sbolen/deathsaves-music-engine
- **Live site:** https://deathsaves.rip
- **Branch:** `main`
- **Latest feature commit:** `9b6716b` (29 stinger moments + category browser)
- **State:** clean working tree, deployed, 46 scenes, 49 stingers, 33 tests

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
- Crossfade policy handles distant keys with a filter sweep, but an optional
  automatic transition stinger (e.g. `roll_for_initiative` on combat entry)
  is not implemented. A UI toggle would be the next step.
- No scene prefetch on hover/focus yet; the incoming deck loads after the
  selection. Files are ~1.4 MB, so it is usually quick.
- Loudness: peak ceiling can make a very peaky long render a few dB quieter
  than a short preview; a linked limiter is the next step if exact parity is
  required.
- Licensing is MIT for code and CC0 for rendered audio; keep that split when
  adding assets.
- `bells` is a historical stem name. If renaming ever happens, update the
  manifest, site, tests, and README together.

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
