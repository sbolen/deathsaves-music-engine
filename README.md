# DeathSaves.rip — music engine handoff

Procedural, loop-safe tabletop ambience. Everything is synthesized from
oscillators and noise: no sample libraries, no ML models, no third-party audio.
That is a licensing feature, not just an implementation detail — nothing here can
trigger a Content ID claim.

## Support the project

[![Support me on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/L0J32BPCCE)

DeathSaves.rip is free and ad-free. If you'd like to financially support the
project, use the Ko-fi button above or
[donate through the support page](https://ko-fi.com/L0J32BPCCE).

Join the [Discord server](https://discord.gg/MER576Vy8D) or follow
[@deathsaves.rip on Bluesky](https://bsky.app/profile/deathsaves.rip) for updates.

## What exists

| File / directory | What it does |
|---|---|
| `deathsaves/` | The engine: scenes, block generators, streaming renderer, reverb, stem export, stingers, CLI. |
| `dungeon_ambience.py` | Back-compat entry point. `python3 dungeon_ambience.py` renders the 58 s dungeon loop. |
| `synth_sketch.py` | First proof: 25 s lo-fi piece, Fmaj7–Dm7–B♭maj7–C at 84 BPM. Fixed composition, not parameterized. Historical reference only. |
| `deathsaves_dungeon_loop.mp3` | Rendered demo from the dungeon scene. |
| `sketch.mp3` | Rendered demo from `synth_sketch.py`. |
| `site/` | Source for the static player: scene mixes, a stem crossfader, stinger buttons, two-deck scene crossfades, alignment themes, and a light/dark toggle. |
| `site/_partials/` | Shared header, hub nav, theme bar, and footer; inlined into `dist/` at build time. |
| `scripts/build_site.py` | Assembles `site/` into `dist/` and resolves the partials. |
| `site/toolkit.html` | Static SRD compendium: monsters, spells, magic items, equipment, rules, conditions, classes, species, backgrounds, and feats, with audio suggestions. |
| `site/encounter.html` | Encounter builder: party setup, monster search, 2024/2014 XP difficulty, suggested audio, printable statblocks, share links. |
| `site/runner.html` | Table runner: initiative, HP/temp HP, conditions, rounds, boss reminders, stinger hotkeys. |
| `site/homebrew.js` | Local-first homebrew monsters, mirrored to D1 when a sync code is open. |
| `site/homebrew-ui.js` | Inline homebrew editor, list, and add-to-encounter controls. |
| `site/runner.js` | Runner state, persistence, stinger palette, audio suggestions. |
| `site/runner.css` | Runner layout, combatant cards, conditions, print sheet. |
| `site/mini-player.js` | Persistent corner player with a live 32-band EQ, shared by every page except the sound hub. |
| `site/page-nav.js` | Same-document navigation between the site's pages, so the player's audio never stops on the way. |
| `scripts/sync_open5e.py` | Build step: snapshots SRD 5.2 and 5.1 from Open5e into `site/data/open5e/`. |
| `TOOLKIT-ROADMAP.md` | Toolkit product plan, architecture, licensing, and shipped slices. |
| `BACKLOG.md` | Canonical backlog across the site, toolkit, blog, audio, Discord bot, video, and QA. |
| `discord-bot/DESIGN.md` | Design sketch for a slash-command Discord bot: commands, mixer, milestones. |
| `discord-bot/HOSTING.md` | Capacity model and host options for 1, 10, 100, and 1,000 users. |
| `DEPLOY.md` | Cloudflare Pages deployment guide (GitHub Actions + Wrangler, custom domain, rollback). |
| `SESSION_LOG.md` | Durable build/session log for compaction recovery: current state, decisions, commits, deployment IDs, open issues. |
| `MATERIAL-PLANE-ROADMAP.md` | Material Plane scene catalogue, build checklist, and deferred-scene context. |
| `8-HOUR-VIDEO.md` | Durable pipeline reference for the 8-hour 4K Astral Sea video: renders, watermark, mux, verification, YouTube notes. |
| `tests/` | Regression tests for the five constraints, reproducibility, and bounded memory. |

## License

- **Code, tests, build scripts, site:** MIT. See `LICENSE`.
- **Rendered audio (demos, mixes, stems, stingers):** CC0 1.0 Universal. See
  `LICENSE-AUDIO`.
- **Dependencies:** `numpy` and `scipy` are BSD-3-Clause; `ffmpeg` is an
  external tool, not vendored.

`LICENSING.md` explains the split. The DeathSaves.rip name and wordmark are not
licensed as trademarks.

## Quick start

```
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt

# the historical command still works: 58 s dungeon loop + stems
.venv/bin/python dungeon_ambience.py

# every scene at 10 minutes, plus the stinger library and MP3 previews
.venv/bin/python dungeon_ambience.py --all --length 10m --mp3 --out renders

# 2-hour combat bed, no stems, no MP3
.venv/bin/python dungeon_ambience.py --scene combat --length 2h --no-stems

# see what is available
.venv/bin/python dungeon_ambience.py --list

# snapshot the SRD for the toolkit (needs network; stdlib only)
make toolkit-data
```

`--length` is the **loop length** in seconds. Accepts `58`, `58s`, `10m`, `2h`.
The renderer generates `length + 6 s`, folds the tail over the head, and trims,
so the delivered file is exactly `length` seconds. Minimum length is 12 s.

## Scenes

One engine, seventy-eight parameter sets. Root/scale, drone partials, LFO periods, air
band, bell/figure controls, pulse pattern, spectral tilt, reverb, and per-stem
RMS targets all live in `deathsaves/scenes.py`. Scenes also carry `game_state`,
`intensity`, and optional `transition` hints used by the site player; they do
not affect the rendered audio. A `category` field groups the site browser into
Material Plane, Settlements, Inner Planes, Astral & Echoes, Outer Planes, and
Encounters,
with a filter chip for each section.

| Scene | Root / scale | Tilt | Rhythm | Character |
|---|---|---|---|---|
| `dungeon` | D2 Phrygian | 1.8 kHz, 4th order | slow heartbeat + water | Something breathing: a quiet heartbeat, one low reed note every minute, and water between the beats. Built to sit under a DM's voice. |
| `crypt_air` | D2 Phrygian | 1.7 kHz, 4th order | no pulse; one stone bell | Crypt air: a low drone, cold stone air, and one distant bell every minute. Room tone for a DM's voice. |
| `tavern` | G2 Mixolydian | 2.2 kHz, 4th order | foot stomp + wood click | Warm room, low fire, the odd plucked string. |
| `night_travel` | E2 Dorian | 1.8 kHz, 4th order | walking hoof | Wide wind, a chime far off the path. |
| `camp` | C2 Ionian | 2.3 kHz, 4th order | fire crackle | A safe fire, wood settling. |
| `astral_sea` | A2 Aeolian | 2.4 kHz, 4th order | organ arpeggios + clockwork | Interlocking organ arpeggios, low astral drone, steam and clockwork. No bells. |
| `wildspace` | D2 Lydian | 2.5 kHz, 4th order | string swells + slow breath | Slow string swells, open synth air, a low breathing drone. No bells. |
| `feywild` | F♯2 Whole-tone | 2.4 kHz, 4th order | crystal chimes + slow breath | Eternal twilight, wild magic, clear moving air: glassy chimes over a shimmering whole-tone drone. |
| `shadowfell` | D2 Aeolian | 1.9 kHz, 4th order | bowed metal + reed + whispers and ravens | The gray echo of the living world: cold fog, a low choir, distant ravens, and memories that will not fade. |
| `eberron` | B♭2 Aeolian | 2.4 kHz, 4th order | synthwave arpeggios + forge pulse | Steampunk synthwave: detuned arpeggios, hammered anvils, venting steam, and arcane machinery. |
| `marketplace` | G2 Ionian | 2.3 kHz, 4th order | busy footsteps + cart creaks | A market square: plucked strings, wooden stalls, carts, and the bright clutter of a hundred voices. |
| `temple` | A2 Dorian | 2.4 kHz, 4th order | low brass + choir + ritual bells | A quiet temple: low brass and choir under stone, candle flame, and a bell that carries too far. |
| `forest` | D2 Dorian | 2.4 kHz, 4th order | birdsong + insects | An ancient forest: birds, insects, branch creaks, and a low green hush. |
| `open_sea` | E2 Mixolydian | 2.5 kHz, 4th order | swells + gull cries | Open sea: long swells, straining rigging, gulls, and no land in any direction. |
| `ruins` | C2 Aeolian | 2.0 kHz, 4th order | wind through broken stone | A ruined city: dust, distant bells, and the sense that someone was here. |
| `mountain_pass` | F♯2 Aeolian | 2.1 kHz, 4th order | thin wind + rockfall | A high pass: wind, loose rock, and weather deciding what to do with you. |
| `jungle` | E2 Mixolydian | 2.4 kHz, 4th order | rain sheets + insects + birds | Dense rainforest: rain, insects, bird calls, and a distant drum. |
| `underdark` | G1 Locrian | 1.7 kHz, 4th order | bowed metal + low brass + drips and chimes | Deep dark: water, bowed metal, low brass, crystal chimes, and something breathing. |
| `coast` | G2 Dorian | 2.2 kHz, 4th order | surf + wind + gulls | Wind-scoured coast: surf on stone, gulls, and salt air. |
| `riverlands` | F2 Dorian | 2.3 kHz, 4th order | current + birds | River country: moving water, reeds, and a soft green hush. |
| `plains` | A2 Mixolydian | 2.1 kHz, 4th order | wide wind + insects + thunder | Open grassland: wind, insects, and distant thunder. |
| `crossroads` | C2 Mixolydian | 2.1 kHz, 4th order | wind + cart + distant bell | A lonely crossroads and a bell you cannot see. |
| `canyon` | C3 Dorian | 1.9 kHz, 4th order | wind + whistle + rock | Deep canyon: wind, a returning whistle, and long echoes. |
| `volcano` | D1 Harmonic minor | 1.8 kHz, 4th order | rumble + eruption + embers | Volcanic slope: rumble, ash wind, and embers. |
| `desert` | F2 Phrygian dominant | 2.4 kHz, 4th order | dune wind + sparse bells | A dry sea of sand: wind, hiss, and camel bells far off the route. |
| `swamp` | A1 Aeolian | 1.8 kHz, 4th order | water swells + drips | A drowned lowland: water, insects, and a bell that might be a boat. |
| `arctic` | G2 Aeolian | 1.9 kHz, 4th order | wide wind + ice cracks | A white plain: wind, cracking ice, and a low drone below the horizon. |
| `village` | C3 Ionian | 2.4 kHz, 4th order | sparse bustle + plucks | A working village: carts, animals, a windmill, and the hour bell. |
| `forge_hall` | A1 Dorian | 2.1 kHz, 4th order | low brass + reed work song + forge hammers | A dwarven forge hall: hammers, low brass, reed work songs, heat, and iron. |
| `elven_grove` | D3 Lydian | 2.5 kHz, 4th order | woodland + plucked harps | An elven grove: harps, wind chimes, birdsong, and tended calm. |
| `manor` | D♯2 Aeolian | 2.3 kHz, 4th order | clock + distant strings | A noble manor: fire, a hall clock, and strings behind closed doors. |
| `monastery` | C2 Dorian | 2.4 kHz, 4th order | chant + mountain breath | A mountain monastery: low chanting, one bell, wind in cold stone. |
| `mine` | A♯1 Phrygian | 1.8 kHz, 4th order | pick strikes + deep echoes | A working mine: timber, stone, water below, and tunnels that answer. |
| `sewers` | F2 Aeolian | 1.7 kHz, 4th order | water drips + distant street | City sewers: dark water, filtered streets, and something moving. |
| `battlefield` | E2 Phrygian | 1.9 kHz, 4th order | wind + crows + distant thunder | The quiet after a battle: broken ground, crows, and nothing standing. |
| `harbor` | D3 Mixolydian | 2.3 kHz, 4th order | surf + gulls + dock work | A working harbor: docks, gulls, carts, and a bell across the water. |
| `prison` | B1 Aeolian | 1.8 kHz, 4th order | drips + chains + doors | A stone prison: dripping cells, iron, and whispers. |
| `asylum` | D2 Locrian | 1.9 kHz, 4th order | clock + whispers + doors | An asylum: clock ticks, doors, and a bell tuned wrong. |
| `elemental_air` | B2 Lydian | 2.5 kHz, 4th order | gusting wind + high chimes | The Elemental Plane of Air: endless open sky, long gusting wind, and distant chimes. |
| `elemental_earth` | A1 Phrygian | 1.6 kHz, 4th order | stone tremors + dull impacts | The Elemental Plane of Earth: sub-bass bedrock, grinding stone, and deep tremors. |
| `elemental_fire` | G♯2 Phrygian dominant | 2.4 kHz, 4th order | furnace roar + embers | The Elemental Plane of Fire: a roaring furnace, crackling embers, and restless heat. |
| `elemental_water` | D♯2 Dorian | 2.0 kHz, 4th order | tidal swells + droplets | The Elemental Plane of Water: slow tidal swells, deep current, and bright droplets. |
| `boss_lair` | C♯2 Phrygian dominant | 1.7 kHz, 4th order | deep gong drum | Something enormous breathing in the dark. |
| `combat` | F2 Phrygian | 7.0 kHz, 2nd order | war drums + low toms | Dark, percussive war drums, low dissonant drone, two distant chimes — the deliberate speech-band exception. |
| `war_choir` | F2 Phrygian | 7.2 kHz, 2nd order | war drums + choir and low brass | The combat kit under open Phrygian cadences: no melody, voices under the drums, kit still in front. |
| `ambush` | D♯2 Phrygian | 2.0 kHz, 4th order | heartbeat + sudden impacts + steel | A tight, sudden fight: a low held breath, sharp hits, and steel where you did not expect it. |
| `chase` | G2 Mixolydian | 2.4 kHz, 4th order | hard gallop + wind | A pursuit with no room to stop. |
| `duel` | D2 Harmonic minor | 2.2 kHz, 4th order | heartbeat + steel + space | Two fighters and the space between them. |
| `boss_phase` | C2 Phrygian dominant | 2.3 kHz, 4th order | doubled gong drum + war kit | The second stage, no longer holding back. |
| `siege` | A1 Aeolian | 1.9 kHz, 4th order | distant drums + ram + horns | A siege from inside the walls. |
| `skirmish` | E2 Phrygian | 2.5 kHz, 4th order | war snare and tom kit | A small, fast fight in a dry room. |
| `tension` | C2 Phrygian | 2.0 kHz, 4th order | held pulse + clock + creak | The moment before; a clock that will not stop. |
| `dread` | D1 Locrian | 1.6 kHz, 4th order | slow heart + chain + gong | Something is coming and cannot be stopped. |
| `mystery` | B2 Dorian | 2.2 kHz, 4th order | knocks + chime + drip | A pattern you almost see. |
| `wonder` | D3 Major pentatonic | 2.4 kHz, 4th order | breath + chime + wind, choral swells | You have never seen this before. |
| `hope` | A2 Ionian | 2.4 kHz, 4th order | warm breath + morning bell | It might still be all right. |
| `grief` | D2 Aeolian | 1.9 kHz, 4th order | slow breath + distant bell + drip | What is left after. |
| `urgency` | F♯2 Dorian | 2.4 kHz, 4th order | double-time clock + engine | There is no time. |
| `triumph` | F3 Ionian | 2.5 kHz, 4th order | gong + drums + bright bell, choral swells | We did it. |
| `calm` | B1 Ionian | 2.2 kHz, 4th order | slow breath + one chime | Nothing is hunting you. |
| `unease` | D♯2 Locrian | 2.0 kHz, 4th order | whisper + tick + door | Something is slightly wrong. |

### Outer Planes (17)

The Great Wheel scenes carry an `alignment` field in the manifest and on the
site card. Lawful planes lean on exact intervals, tight detune, and clockwork
or march rhythms; chaotic planes use locrian, octatonic, and whole-tone color,
wider detune, and irregular pulses.

| Scene | Alignment | Root / scale | Character |
|---|---|---|---|
| `abyss` | Chaotic Evil | F1 Locrian | Bottomless layers, screaming wind, enormous motion below. |
| `acheron` | Lawful Evil, Lawful Neutral | A♯1 Harmonic minor | Iron cubes colliding, legions marching in perfect time. |
| `arborea` | Chaotic Good | C3 Major pentatonic | Impossible forests and bright elven halls; choral swells. |
| `arcadia` | Lawful Good, Lawful Neutral | D3 Ionian | Orchards and clockwork seasons, every note on time. |
| `beastlands` | Chaotic Good, Neutral Good | B1 Mixolydian | Wild forests, hoofbeats, distant calls. |
| `bytopia` | Lawful Good, Neutral Good | C♯3 Ionian | Two pastoral worlds, shared work, bright bells, warm hearth. |
| `carceri` | Chaotic Evil, Neutral Evil | E1 Phrygian | Red winds, broken chains, hope draining away. |
| `elysium` | Neutral Good | E3 Major pentatonic | Blessed fields, warm horizon, unhurried choir. |
| `gehenna` | Lawful Evil, Neutral Evil | G♯1 Harmonic minor | Volcanic slopes, smoke, something always burning below. |
| `hades` | Neutral Evil | D♯1 Aeolian | Gray waste, slow procession of souls, dead sky. |
| `limbo` | Chaotic Neutral | D♯3 Octatonic | Raw chaos, shifting elements, music that never settles. |
| `mechanus` | Lawful Neutral | F2 Dorian | Continental gears and a metronome that never misses. |
| `mount_celestia` | Lawful Good | G3 Lydian | Mountain of light, choirs rising through seven heavens. |
| `nine_hells` | Lawful Evil | E2 Harmonic minor | Infernal industry, iron chains, fire in perfect order. |
| `outlands` | Neutral | G2 Dorian | The still point between planes, a quiet road. |
| `pandemonium` | Chaotic Evil, Chaotic Neutral | G♯2 Locrian | Howling caverns, mad laughter, a screaming wind. |
| `ysgard` | Chaotic Good, Chaotic Neutral | B2 Mixolydian | Storm-lit battlefields, heroic halls, rolling thunder. |

Every scene renders four stable stems:

| Stem | Contents |
|---|---|
| `drone` | Detuned additive root/fifth/octave bed, slow breathing LFO. |
| `air` | Pink noise through a scene-specific band, gusting LFO. |
| `bells` | Scene figure stem: Poisson bells / plucks / chimes / gongs / clangs / crystal / stone / ember / drops / iron / bone / shadow, interlocking organ arpeggios for Astral Sea, Arcadia, Mechanus, and Nine Hells, synthwave arpeggios for Eberron, choral swells for Arborea, Elysium, and Mount Celestia, slow string swells for Wildspace, a sparse reed line for the dungeon, or one fixed stone bell in Crypt Air. Every scene except Crypt Air also layers a chamber instrument bed under its primary figure: harps, cellos, horns, oboes, clarinets, vibraphones, and marimbas, with the four-voice ensembles in Underdark, Shadowfell, Temple, and Forge Hall. |
| `pulse` | Heartbeat, stomp, hoof, crackle, gong drum, war drums, forge hammers, wind gusts, stone tremors, furnace roar, tidal swells, marching legions, wild hoofbeats and calls, chaotic impacts, soul-wails and chains, thunder, Shadowfell whispers and raven calls, market bustle, temple ritual, woodland birds and insects, sea swells and hull creaks, mountain wind and rockfall, jungle rain and insects, underdark drips and chimes, harbor work and gulls, coast surf, river current, plains wind and thunder, crossroads carts and bells, prison chains and doors, asylum clocks and whispers, canyon echoes, volcanic rumbles, ambush impacts and steel, a chase gallop, duel steel, a doubled boss drum, siege rams and horns, a skirmish kit, or a mood bed: a held clock, a slow heart and chain, investigative knocks, wonder breath and chimes, morning bells, grief breath, urgency ticks, a triumph gong, calm breath, or uneasy whispers. |

### Instrument palette

The raw voices live in `deathsaves/instruments.py`. Scenes choose a timbre,
register, density, and processing for them; the voices themselves are shared.

| Family | Voices |
|---|---|
| Struck / pitched resonators | `bell`, `pluck`, `chime`, `gong`, `clang`, `crystal`, `stone`, `ember`, `drop`, `iron`, `bone`, `shadow` |
| Plucked & mallet players | `harp`, `vibraphone`, `marimba` |
| Sustained pitched ensembles | `organ`, `strings`, `synth`, `choir`, `pad` |
| Sustained players | `bowed_metal` (waterphone), `flute`, `reed`, `low_brass`, `cello`, `horn`, `oboe`, `clarinet` |
| Percussive / transient / noise | `thump`, `wood`, `noise_hit`, `noise_swell`, `riser`, `whoosh`, `raven` |
| Stinger-only | `brass` (plus the voices above) |
| Beds | `drone` (detuned additive partials + breathing LFO + lowpass) and `air` (pink noise through a scene band + gusting LFO) |

The struck voices are all one inharmonic `bell()` generator with different
partial tables; `gong` adds a detuned self-beat, and `organ`/`strings`/`synth`/
`choir` are separate additive or formant-filtered ensembles.  The sustained
players are separate voice functions: `bowed_metal` adds independent partial
drift and bow noise, `flute` adds a chiff and vibrato, `reed` adds a formant and
breath noise, and `low_brass` is a dark, slow-attack harmonic stack.  The
chamber voices extend that family: `harp` is a stretched-partial pluck with
finger noise, `vibraphone` is a metal bar with a motor tremolo, `marimba` is a
wooden mallet with short bar modes, `cello` is a solo bowed body with bow
noise, `horn` is a round slow-bloom section, and `oboe` / `clarinet` are
formant reeds with opposite harmonic color.

Loops reach them through `figure_kind="ensemble"` or through any scene's
`ensemble_swells` and `ensemble_lines` fields. Those fields now work on every
figure kind: `schedule_scene_figures()` layers the bed over bells, organ,
strings, choir, or synthwave figures in the same `bells` stem, and every scene
except Crypt Air carries a bed. Chords and phrases are stored as scale degrees,
so each scene's bed follows its own root, mode, and octave without new audio
files or stems.

### Pulse recipes

`deathsaves/stems.py` builds rhythmic `pulse` stems from these top-level
recipes: `heartbeat`, `stomp`, `hoof`, `crackle`, `gong_drum`, `war`,
`clockwork`, `breath`, `forge`, `gust`, `quake`, `flame`, `tide`, `march`,
`wild`, `chaos`, `souls`, `storm`, `whisper`, `bustle`, `ritual`, `woodland`,
`sea`, `mountain`, `catacomb`, `crawl`, `crawl_heart`.

Each recipe is a small composition, not a single sample — for example `war`
uses kick/tom/snare/hat events, `forge` uses kick/snare/anvil/steam, `sea` uses
wave/hull/gull-chirp events, and `souls` layers choir wails with iron chains.
The one-shot event recipes are in `_pulse_signal()` in `deathsaves/stems.py`.

### Where the full lists live

- `README.md` — this section and the scene tables above.
- `deathsaves/scenes.py` — canonical list of all 78 scene parameter sets.
- `deathsaves/instruments.py` — canonical `VOICES` table and voice functions.
- `deathsaves/stems.py` — canonical `schedule_pulses()` and `_pulse_signal()`.
- `dungeon_ambience.py --list` — scene names and summaries from the CLI.
- `site/audio/manifest.json` — the site's browsable scene manifest, including
  categories, root/scale, alignment, and render metadata.

## Output layout

```
renders/
  dungeon/
    mix.wav                 # 16-bit stereo, loop-safe, loudness-normalized
    stems/
      drone.wav             # same processing as the mix; sum(stems) == mix
      air.wav
      bells.wav
      pulse.wav
    manifest.json           # scene parameters, seed, LFO cycles, constraint notes
  tavern/
    ...
  stingers/
    nat20.wav
    crit_fail.wav
    failed_death_save.wav
    boss_reveal.wav
    tpk.wav
    level_up.wav
    manifest.json
  manifest.json             # site-friendly index of everything rendered
```

Stems are individually loop-safe and reverb-matched. That is what lets a DM
crossfade percussion in and out in Foundry / Roll20 without a seam or a level
jump. Because reverb and tilt are linear, per-stem processing preserves
`sum(stems) == mix` (within 16-bit rounding, verified by the test suite).

## Stinger library

Short one-shots for table events, 1–4 s, peak-normalized to −0.9 dBFS so they cut
through a bed. All pitched material is generated through the scene's scale;
the default is the dungeon's D Phrygian.

| Stinger | Length | Event | Musical idea |
|---|---|---|---|
| `nat20` | 1.8 s | Natural 20 | Rising D–F–A–D arpeggio, bright bell, short riser. |
| `crit_fail` | 1.7 s | Critical failure | Sour ♭2 descent, detuned brass, low thud. |
| `hit` | 1.6 s | Hit | Attack beats AC: impact, metallic clang, confirming fifth. |
| `miss` | 1.6 s | Miss | Attack fails to beat AC: airy swish, dull thud, descending shrug. |
| `saving_throw` | 2.2 s | Saving throw | Ability roll vs. save DC: dice ticks, held fifth, open rising question. |
| `finishing_blow` | 2.6 s | How would you like to do this? | Impact, descending Phrygian line, bright finishing shimmer. |
| `failed_death_save` | 2.6 s | Failed death save | Slowing heartbeat, low minor-second gong cluster. |
| `succeeded_death_save` | 2.4 s | Succeeded death save | Held fifth, relieved rise, soft breath. |
| `perception_check` | 1.8 s | Perception check | High attention ping, hush, low listening drone. |
| `roll_for_initiative` | 2.2 s | Roll for initiative | Dice ticks, kick and snare, rising Dm motif. |
| `boss_reveal` | 3.6 s | Boss reveal | Sub swell, stacked brass against the ♭2, deep gong and timpani. |
| `lair_action` | 3.2 s | Lair action | Sub swell, minor-second gong cluster, deep rumble. |
| `tpk` | 4.0 s | TPK | Descending Phrygian bell line into a low gong. |
| `level_up` | 2.5 s | Level up | Ascending Dm7 bell arpeggio over a warm fifth. |
| `recharge_legendary_action` | 2.2 s | Recharge legendary action | Mechanical tick, rising metallic charge, low pulse. |
| `casting_spell` | 1.8 s | Casting a spell | Rising, band-swept whoosh with two high arcane sparkles. |
| `counterspell` | 1.9 s | Counterspell | Reverse whoosh into a ♭2 clang and low impact. |
| `area_of_effect` | 2.4 s | Area of effect | Six percussive impacts, metal debris, and a low gong. |
| `heroic_inspiration` | 2.6 s | Heroic inspiration | Fast Dm fanfare from D4 to D6 over a heroic open fifth. |
| `divine_inspiration` | 3.0 s | Divine inspiration | Shimmering windchime cascade over a soft open fifth. |

On the site the library is grouped into **Dice & Checks**, **Combat**,
**Exploration**, **Social**, **Magic**, **Villain & Boss**, **Death &
Recovery**, and **Inspiration & Table**. The newer moments are:

| Category | Stingers | Musical ideas |
|---|---|---|
| Dice & Checks | `insight`, `skill_challenge` | Clear high bell and rising third for the “aha” moment; a clock that tightens as an attempt slips. |
| Combat | `ambush`, `trap_triggered`, `afflicted` | Sudden threat, mechanical snap, and a sour condition sting. |
| Exploration | `stealth`, `treasure`, `secret_door`, `lock_picked`, `puzzle_solved`, `clue_found` | Hushed footfalls, coin shimmer, stone shift, delicate ticks, resolving notes, and a page-turn “aha”. |
| Social | `persuasion`, `intimidation`, `deception`, `lie_detected` | Warm cadence, low pressure, a slippery unresolved run, and the hard unison when the lie lands. |
| Magic | `dispel_magic`, `summon`, `teleport`, `banish`, `ritual_complete`, `concentration_broken`, `wild_magic` | Unweaving, portal bloom, fold-in, collapse, a final ritual bell, a held fifth snapping, and a chaotic surge. |
| Villain & Boss | `legendary_resistance`, `villain_phase`, `escape`, `capture`, `minion_summon`, `boss_defeated` | Flat refusal, second-phase reveal, fading escape, chains, overlapping summons, and a bright chord resolving into a final gong. |
| Death & Recovery | `healing`, `stabilized`, `revived`, `last_words`, `downed`, `character_death` | Warm rise, slowing heartbeat, returning breath, a final low bell, an impact and skipped heartbeat, and one low toll. |
| Inspiration & Table | `session_start`, `session_recap`, `long_rest`, `short_rest`, `session_end`, `divine_intervention` | Warm opening motif, resolving recap, a dawn exhale, gear hitting the floor, a book closing, and a choir on the fifth. |

`--tune-to <scene>` renders the library in that scene's root/scale, so a combat
table can have combat-keyed stingers.

Every rendered file is the musical body above plus a 0.6 s fade-out tail. The
tail is added centrally in `build_stinger`, after reverb, so every current and
future stinger reaches silence instead of being trimmed mid-ring when layered
over a scene bed. That is why `manifest.json` reports `duration_seconds` slightly
longer than the table's body length (and includes `fade_out_seconds`).

## Non-obvious constraints — do not "simplify" these away

1. **Seamless loop by crossfade, not by fade-out.** Render `length + XFADE`,
   then fold the tail back over the head with an equal-power crossfade and trim.
   A fade-out/fade-in pair produces an audible dip every cycle, which is the
   single most common failure in ambient loop packs.
2. **Per-stem RMS targets, not per-stem gain guesses.** Mixing by ear on
   generated material fails: a pink-noise pad can measure 40 dB below a drone
   and still look correctly scaled in the code. `rms_gain()` / `to_rms_gain()`
   in `deathsaves/dsp.py` normalizes each stem to a target dBFS before summing.
3. **Keep energy out of 2–8 kHz.** That band is where human speech sits. The
   dungeon mix rolls off hard above 2 kHz so a DM can talk over it. Combat
   scenes are the exception and should be mixed brighter.
4. **Vary the modulator periods against the loop length.** The drone breathes at
   1/21 Hz and the wind moves at 1/17 Hz; neither divides the loop cleanly, so
   cycles don't line up audibly. Integer-ratio LFOs make a loop sound mechanical.
5. **Reverb before the loop fold.** Convolution tail has to be inside the
   crossfaded region, otherwise the loop point eats a reverb tail and clicks.

### Where each one lives now

1. `render.py::_process_stem` folds with `dsp.equal_power_crossfade` and
   `xfade = 6 s`; `render.validate_length` keeps the loop body longer than the
   fold. The seam test checks the step across the loop point against normal
   sample-to-sample motion.
2. `dsp.rms_gain` / `to_rms_gain` measure each raw stem; `Scene.stem_targets`
   sets the per-stem dBFS targets. The master aims at the power sum of those
   targets, then clamps at a −0.9 dBFS peak ceiling. A 60 s preview and a 2 h
   bed therefore aim at the same loudness; the ceiling can pull an unusually
   peaky long render down a few dB rather than let it clip.
3. `Scene.tilt_hz` / `tilt_order`: 1.7–2.5 kHz, 4th order for the ambient
   scenes; 7 kHz, 2nd order for combat. The test compares absolute 2–8 kHz band
   level, not just a ratio.
4. `Scene.resolve_lfos()` calls `dsp.resolve_lfo_rate()`, which nudges any rate
   that lands within 0.065 of an integer cycle to `integer + 0.37` cycles.
   The test sweeps every scene at 20 s, 58 s, 60 s, 90 s, 10 min, 1 h, and 2 h.
5. `render.py::_process_stem` runs the streaming convolver, then the tilt, then
   the fold. The test puts an impulse at the end of the loop body and checks
   that its reverb blooms into the head of the folded loop.

## Streaming, memory, and disk

Memory is the constraint on the box (3.7 GB total), not disk. Each stem is
rendered in two passes:

1. Generate the raw stem block by block into a float32 scratch file and measure
   its sum of squares.
2. Re-read the scratch file block by block, apply the RMS gain, streaming
   convolution reverb, spectral tilt, and loop fold. The folded result is
   rewritten in place and truncated to the loop length.
3. After all stems exist, one block-wise pass measures the peak and RMS of the
   sum, then the mix and stems are written as 16-bit WAV blocks.

No stage allocates a full-length buffer. A 10-minute render peaks around
**160 MB RSS** including the Python/numpy/scipy interpreter (the test asserts
under 400 MB); a 2-hour combat render (mix only) completed in **204 s at
120 MB RSS** and wrote exactly 7200.0 s of stereo audio. Scratch disk is the
trade: about 1.3 GB per stem per 2 hours of float32 mono, plus the delivered
WAVs. Use `--temp-dir` to put scratch on a larger volume.

## Reproducibility

Same scene + same seed + same length produces byte-identical WAVs. The test
renders twice and compares SHA-256 of the mix and every stem. Length is part of
the input because the fold and the loudness target depend on it: a 60 s render
is not a prefix of a 2 h render.

Noise is split into stable per-stem streams (`STEM_SEEDS`), the reverb IR has
its own stream, and transient noise is a hash of the absolute sample index. That
last part is what makes an event that crosses a block boundary sample-identical
to one that does not.

## CLI reference

```
python3 dungeon_ambience.py [options]

  --scene NAME        dungeon | tavern | night_travel | camp | astral_sea | wildspace | feywild | boss_lair | combat | all
  --length DUR        loop length in seconds, or 10m / 2h (default 58)
  --seed N            reproducibility seed (default 11)
  --out DIR           output directory (default renders)
  --no-stems          write only mix.wav
  --stingers          also render the stinger library
  --only-stingers     skip scenes
  --all               every scene plus stingers
  --tune-to SCENE     root/scale for the stinger library (default dungeon)
  --mp3               also transcode mixes and stingers (stems stay WAV)
  --temp-dir DIR      scratch directory for streaming renders
  --list              list scenes and stingers
  --version
```

Run as a module with `python3 -m deathsaves ...` if you prefer.

## Tests

```
.venv/bin/python -m unittest discover -v
```

The suite covers all five constraints, `sum(stems) == mix`, stinger duration /
scale / determinism / fade-out, byte-identical re-renders, and a 10-minute
render under 400 MB RSS. The memory test takes about 35 s; the rest takes about 10 s.

## Website

`dist/` is the assembled static site. It is built from `site/` by
`scripts/build_site.py`, which inlines the shared header and footer partials,
and reads `site/audio/manifest.json`. It has:

- one mix per scene, with a play/pause and a volume slider;
- a four-stem crossfader for the dungeon preview, loaded through the Web Audio
  API and started from the same clock so the stems stay in sync;
- one button per stinger, designed for a DM to hit from a tablet;
- a landing page (`index.html`) with a live workbench demo (real SRD monsters,
  2014 difficulty math, four real scenes), the handoff between tools, the
  campaign thread, and the licensing receipts, with the audio hub moved to
  `sound.html`;
- a campaign hub (`campaign.html`) that keeps a library of campaigns, each with
  sessions, scenes, and encounter links in one thread, with an optional
  encrypted sync code that carries the whole library through Pages Functions
  and D1 and can be deleted along with its data;
- a header with Sound · Toolkit · Campaign · About, a persistent Play control,
  a second-row nav for each hub, a mobile disclosure, and a sound scroll-spy;
- a site-wide mini player with a live EQ meter, which keeps a scene playing
  while you move between pages (same-document navigation, so the audio never
  restarts) and restores the last scene, paused, on the next visit
  (`deathsaves.table.v1` in localStorage);
- a table runner (`runner.html`) with initiative, HP and temporary HP,
  conditions, round tracking, boss-action reminders, and stinger hotkeys;
- an About page (`about.html`) with the full suite, a one-screen index, guides
  to the sound and toolkit, the campaign and privacy model, the licenses, the
  build story, and a running changelog;
- the constraint and licensing story, because that is the differentiator.

Build the audio, assemble the pages, and serve the result locally:

```
make site          # render the audio into site/audio
make html          # inline the partials into dist/
python3 -m http.server -d dist 8000
# open http://localhost:8000/
```

The blog at `/blog/` is an Astro project in `blog/` (Node 26.14.0 LTS;
Astro's floor is 22.23.4):

```
make blog-install  # once, and after package-lock.json changes
make blog          # build blog/dist
make html          # copy it into dist/blog along with the site
```

`make dist` runs the whole pipeline (audio + SRD data + blog + assembly).

`build_site_audio.sh` renders 60 s mixes, the stinger library, and a separate
30 s dungeon stem set for the crossfader, then trims the manifest and removes
the large WAV intermediates.

For Cloudflare Pages, see `DEPLOY.md`. The repo includes
`.github/workflows/deploy-pages.yml`, which runs the tests, builds `site/audio`
with ffmpeg, builds the SRD snapshot, builds the Astro blog, assembles `dist/`,
and deploys it with Wrangler once the `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` secrets exist. `site/_headers`
sets cache policy and security headers; the live Cloudflare zone uses a Page
Rule to send `www` to the apex (`site/_redirects` is a fallback). The player
uses two streaming decks and an equal-power crossfade; scene metadata
(`game_state`, `intensity`, and optional `transition` hints) chooses the fade
length and a lowpass sweep for distant keys. The site is live at
<https://deathsaves.rip> and is plain static files, so any static host works.

## Toolkit

`site/toolkit.html` is a static compendium built from the 5.2 (2024) and 5.1
(2014) System Reference Documents. It covers monsters, spells, magic items,
equipment, rules, conditions, classes, species, backgrounds, and feats.

- **No runtime API.** `scripts/sync_open5e.py` pulls the Open5e v2 dataset at
  build time, normalizes it, and writes `site/data/open5e/*.json` plus one
  search index. The browser loads one resource file at a time.
- **No framework.** Plain HTML, CSS, and JavaScript. `scripts/build_site.py`
  inlines the shared header/footer partials into `dist/`. Hash routes give every
  entry a shareable URL, e.g.
  `toolkit.html#/creature/srd-2024_aboleth`.
- **Audio-aware.** `site/data/audio-map.json` maps creature types,
  environments, spell schools, and conditions to scenes and stingers. The
  detail panel hands previews to the persistent mini player and links to the
  full player with `?scene=<key>`.
- **Open content only.** SRD 5.2 and 5.1 are CC-BY-4.0. Attribution is rendered
  in the toolkit and stored in `site/data/open5e/manifest.json`. The snapshot is
  not MIT-licensed; see `LICENSING.md` and `TOOLKIT-ROADMAP.md`.

The **encounter builder** (`site/encounter.html`) uses the same snapshot:

- party size and level, with the 2024 Low/Moderate/High XP budgets or the 2014
  Easy/Medium/Hard/Deadly thresholds and monster-count multiplier;
- monster search with a challenge-rating filter, a quantity roster, and
  combined printable statblocks;
- quick-add generic CR slots (for example, 4 × CR 2) for budgeting without a
  named monster; they count toward the XP total, carry no statblock, and stay
  out of the runner;
- a homebrew editor for custom monsters, available in both rulesets and synced
  under the same code as saved encounters;
- a scene and stinger suggestion derived from the encounter's creature mix;
- shareable URLs (`?rules=2024&party=4&level=5&m=key~2,...`) and `localStorage`
  persistence.

The **table runner** (`site/runner.html`) opens from the builder’s **Run this
encounter** link with the same URL state, and also runs standalone for a
party-only session:

- open with the party seats carried from the encounter, players first, each
  asking to be named (`Player 1`, `Player 2`, …); names and stats save to the
  active campaign and follow its sync code, so the same party returns next
  session;
- add players inline with a name, max HP, and Dexterity modifier, then rename
  them on the card; the party persists across encounters;
- initiative rolls (d20 + Dexterity) with Dexterity and name tiebreaks, plus
  manual entry and sorting;
- current/max HP, temporary HP, quick damage/heal buttons, and Bloodied/Down
  states;
- the 15 standard conditions as toggle pips, with creature immunities disabled;
- current turn, previous/next, round counter, and legendary/lair reminders that
  reset on a new round;
- stinger hotkeys (`1`–`0`, `L`, `B`, plus a `Shift` bank) and the full
  library, layering over the scene in the mini player; the `downed` stinger
  fires automatically when a player character reaches 0 HP;
- custom homebrew monsters from the builder, with HP, initiative, and condition
  immunities like any SRD creature;
- per-encounter `localStorage` persistence and a printable tracker sheet.

Build and preview:

```
make toolkit-data
make html
python3 -m http.server -d dist 8000
# open http://localhost:8000/toolkit.html
# open http://localhost:8000/encounter.html
# open http://localhost:8000/runner.html
```

The deploy workflow runs `make toolkit-data` and `make html` before uploading.
The sync fails if a resource returns fewer entries than expected, so upstream
breakage is visible in CI rather than on the site.

Saved encounters and homebrew monsters now ship: a named roster and a custom
statblock both live in localStorage and mirror to D1 under the same sync code.
Homebrew is written in the encounter builder, lands in the search index, and
runs in the table runner like any SRD monster. The next slice is VTT
import/export, then character-sheet links and an offline service worker; see
`TOOLKIT-ROADMAP.md`.

## Interpreter gotcha

Use the project venv on this machine. `python3` from the OS does not have
numpy/scipy:

```
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python dungeon_ambience.py
```

The original Linux handoff used the Hermes bundled interpreter because the
system `python3` lacked numpy:

```
/root/.hermes/tools/python-3.14.9+20261021-linux-x64/bin/python3 -m pip install numpy scipy
/root/.hermes/tools/python-3.14.9+20261021-linux-x64/bin/python3 dungeon_ambience.py
```

MP3 export uses system `ffmpeg` (`libmp3lame`). If ffmpeg is missing, `--mp3`
warns and keeps the WAVs.

## Build-out spec — status

1. **Scene presets** — done. Seventy-eight presets over one engine in `scenes.py`.
2. **Length parameter** — done. Block streaming, 12 s to 2 h+; bounded memory.
3. **Stem export** — done. Four loop-safe stems per scene, `sum(stems) == mix`.
4. **Stinger library** — done. Sixty one-shots tuned to the dungeon scale.
5. **Seeded reproducibility** — done. Byte-identical re-renders, tested.

Licensing is settled: MIT for code, CC0 for rendered audio. The remaining owner
decisions are:

- **Hosting/CDN.** Cloudflare Pages is scaffolded in `DEPLOY.md` and
  `.github/workflows/deploy-pages.yml`. The site is static; MP3 previews are
  small, and WAV stem packs are the large downloads. Cloudflare's edge cache
  handles the delivery once the custom domain is attached.
- **Loudness.** Mixes aim at each scene's target (about −17 to −21 dBFS RMS)
  with a −0.9 dBFS peak ceiling. Long, peaky material can land a few dB under
  target when the ceiling wins — the 2-hour combat test is the extreme case. If
  exact parity matters, add a linked limiter (the stem set makes that
  straightforward) or normalize in the player. Re-check the stinger/bed balance
  if the site streams through a loudness-normalizing player.

## Product notes

The ambience market is commoditized. The differentiation is (a) mechanic-triggered
stingers, (b) stems for VTT integration, (c) fully original synthesis with clean
licensing for streamers who monetize.
