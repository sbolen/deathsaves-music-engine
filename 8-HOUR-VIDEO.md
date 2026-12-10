# Astral Sea — 8-Hour 4K Ambient Video Pipeline

**Status:** finalized. The primary upload master is rendered, muxed, verified,
and checksummed. The only external blocker is YouTube's channel-owner phone
verification (see “YouTube upload notes”).

This is the durable reference for starting a new session. Read this file before
re-rendering anything; the expensive stages are the 8-hour audio render and the
10-minute 4K visual loop.

---

## 1. What was produced

All outputs live in `renders/astral_sea_8h/`. `renders/` is gitignored; never
commit the masters.

| File | Size | Description |
|---|---:|---|
| **`astral_sea_8h_4k.mp4`** | **48.93 GB** | **Primary upload master.** 8:00:00, 3840×2160, 30 fps, H.264 High@5.2, BT.709, AAC, permanent watermark, **1 s quarter-sine audio ramp-in**. |
| `astral_sea_8h_4k_noramp.mp4` | 48.96 GB | Same video/audio without the start ramp. Keeps the clean 8-hour audio loop. |
| `astral_sea_8h_preview_5min_4k.mp4` | ~500 MB | First 5 minutes of the ramped master. |
| `astral_sea_8h_preview_5min_4k_noramp.mp4` | ~500 MB | First 5 minutes without the ramp. |
| `mix.flac` | 1.26 GB | 8-hour lossless audio bed, 44.1 kHz / 16-bit stereo, clean loop reference. |
| `visual_loop_4k.mp4` | 953 MiB | 10-minute seamless 4K visual loop with watermark. |
| `poster_4k.jpg` | 275 KB | 3840×2160 still from the loop. |
| `manifest.json` | small | Audio engine parameters, seed, stem levels, LFO cycles, constraints. |
| `SHA256SUMS` | small | Checksums for both masters, both previews, loop, and FLAC. |

**Primary upload:** `astral_sea_8h_4k.mp4`.

### Current SHA-256 values

```text
25ebad4f2cb71143a310ac22e9d5dd44eda71c5b89802eba30f546c74dd1ca33  astral_sea_8h_4k.mp4
81e1bf5ad4ceb516c6d91108ee294b53b099371441839663b6b7ee326a4fec43  astral_sea_8h_4k_noramp.mp4
aa38ad301169892d48d3516a1a6e79d1aab2acdc12565c44a6721faeb5b6c12c  mix.flac
66538ceb4d41fc0b62a139197b5db8b2ac1da50b395e0a1d0ae139f2ccc2fef7  visual_loop_4k.mp4
54fbefe1ae86c6dc5e702d276853a256d6b79e53a6a28f87d38ebac890846992  astral_sea_8h_preview_5min_4k.mp4
44c560fd55de21977d649c2fc9de3babec553c382483427d737a42fc9de22b84  astral_sea_8h_preview_5min_4k_noramp.mp4
```

---

## 2. Core design

### Audio

- Scene: `astral_sea` from `deathsaves/scenes.py`.
- Seed: `11`.
- Length: exactly `28,800 s` (`8h`).
- Format: 44.1 kHz, 16-bit stereo, master RMS about **−18.8 dBFS**, peak
  **0.669**.
- The engine renders `length + 6 s`, folds the reverb tail over the head with a
  6-second equal-power crossfade, then trims to the requested length.
- The lossless source is `mix.flac`. It is the clean-loop reference.
- The 16-bit stereo WAV would exceed the 4 GB RIFF limit, so the long render is
  streamed into FLAC by `scripts/astral_8h/render_long_audio.py`. The PCM is
  still exactly what the engine would have written as WAV.

### Video

- 10-minute (`600 s`) seamless loop, 18,000 frames at 30 fps.
- 3840×2160 (16:9), H.264 High profile, level 5.2, BT.709, TV range.
- Encoded at CRF 16, `preset slow`, ~13.3 Mb/s for this content.
- 48 loops × 600 s = 28,800 s.
- Procedural only: periodic FFT noise for the nebula, pre-rendered star layers,
  an analytic “astral current” band, bloom, vignette, and a small static dither
  to prevent 8-bit banding.
- Texture sizes are deliberately larger than the 4K frame so the field does not
  visibly tile inside a frame:
  - nebula: **8192×4096**
  - stars: **4096×2560**
- All motion completes an integer number of cycles over 600 s, so the last
  frame flows into the first. `48 × 600 s = 8 h`, so the full video also wraps
  cleanly at the 8-hour boundary.

### Watermark

- d20 art from `site/images/d20.svg`.
- Wordmark set in the site's self-hosted **Sorts Mill Goudy** (woff2 converted
  to TTF at build time).
- OpenColor gray family:
  - d20: gray-1 `#f1f3f5`
  - wordmark: gray-2 `#e9ecef`
  - gray-0 `#f8f9fa` is the family's lightest value.
- Bottom-left, 128 px from the left / 112 px from the bottom at 2160p, with a
  soft shadow.
- Composited into the frame buffer before encoding, so it is permanent in every
  download and re-encode.

### The 1-second audio ramp

The primary master has a **1-second quarter-sine fade-in** on the audio only:

```text
afade=t=in:st=0:d=1:curve=qsin
```

This was requested because the opening audio hit at full level immediately.
Measured RMS over the first second:

| Window | RMS |
|---|---:|
| 0.00–0.10 s | 0.0114 |
| 0.25–0.35 s | 0.0524 |
| 0.50–0.60 s | 0.0779 |
| 0.75–0.85 s | 0.1247 |
| 0.90–1.00 s | 0.1776 |
| 1.50–1.60 s steady | 0.1800 |

From 2 s onward the ramped master matches the FLAC at correlation
**0.999998**; the tail matches at **0.999994**.

**Trade-off:** the ramped master intentionally starts in silence, so its
8-hour audio boundary is not a seamless loop. `mix.flac` and
`astral_sea_8h_4k_noramp.mp4` retain the clean loop. The video loop is seamless
in both versions.

---

## 3. Verification results

| Check | Result |
|---|---|
| Duration | **28,800.000 s** exact |
| Video packets | **864,000** (exactly 30 fps × 28,800 s) |
| Resolution / aspect | 3840×2160, 16:9 |
| Color | BT.709 primaries/transfer/matrix, TV range |
| Lossless FLAC seam step ratios | **0.25 / 0.79** vs interior motion; no dip |
| No-ramp AAC seam step ratios | **1.26 / 1.99** vs interior motion (engine limit 3×) |
| Ramped master vs FLAC at 2 s | RMS error **0.000405**, correlation **0.999998** |
| Ramped master tail vs FLAC | RMS error **0.000375**, correlation **0.999994** |
| Video loop seam | **0.678** mean RGB difference vs **0.034–0.035** interior frame steps |
| Full verification | **PASS** (`scripts/astral_8h/verify.py`) |

The video seam difference is star motion at the wrap plus I-frame compression
noise. There is no structural jump or color band.

---

## 4. Reproduce from scratch

Run from the repository root. The canonical, tracked tooling is in
`scripts/astral_8h/`. The copies under `renders/astral_sea_8h/tools/` are a
local snapshot and are gitignored.

### Dependencies

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/pip install -r scripts/astral_8h/requirements.txt
```

External: **ffmpeg** with `libx264` and the native `aac` encoder. The build used
FFmpeg 9.0.1 (Homebrew), Python 3.14.10, numpy 2.5.5, scipy 1.18.1.

### 1. Watermark assets

```bash
.venv/bin/python scripts/astral_8h/make_watermark.py
```

Writes `scripts/astral_8h/assets/watermark_4k.png` and
`watermark_4k.json` (plus the 1080p pair).

### 2. 8-hour lossless audio

```bash
.venv/bin/python scripts/astral_8h/render_long_audio.py \
  --length 8h --seed 11 --out renders/astral_sea_8h
```

Writes `renders/astral_sea_8h/mix.flac`. This is the long pole for audio:
about **42 minutes** on the M4 Pro used here. Scratch disk peaks around
**20 GB**; the delivered FLAC is 1.26 GB.

### 3. 10-minute 4K visual loop

```bash
.venv/bin/python scripts/astral_8h/render_visual_loop.py \
  --seconds 600 \
  --out renders/astral_sea_8h/visual_loop_4k.mp4 \
  --watermark scripts/astral_8h/assets/watermark_4k.png \
  --watermark-meta scripts/astral_8h/assets/watermark_4k.json \
  --crf 16 --preset slow
```

Writes 18,000 frames at 3840×2160, 30 fps. Took **78.5 minutes** on the M4 Pro.
Peak RSS was around **4.7 GB** during texture generation.

### 4. Mux masters, previews, poster

```bash
bash scripts/astral_8h/finalize.sh
```

This produces:

- `astral_sea_8h_4k_noramp.mp4` (clean loop)
- `astral_sea_8h_4k.mp4` (primary, 1 s audio ramp)
- both 5-minute previews
- `poster_4k.jpg`

The video is **stream-copied** in both masters; only the audio is re-encoded.
The mux is about **10 minutes** for the first master and **13 minutes** for the
ramped re-mux.

### 5. Verify

```bash
.venv/bin/python scripts/astral_8h/verify.py
```

Checks duration, 16:9 / 3840×2160, the 864,000 video packets, the intentional
start ramp, post-ramp FLAC match, the lossless loop seam, and the visual loop
seam.

### 6. Checksums

```bash
cd renders/astral_sea_8h
shasum -a 256 astral_sea_8h_4k.mp4 astral_sea_8h_4k_noramp.mp4 \
  mix.flac visual_loop_4k.mp4 \
  astral_sea_8h_preview_5min_4k.mp4 \
  astral_sea_8h_preview_5min_4k_noramp.mp4 > SHA256SUMS
```

---

## 5. Why the pipeline is shaped this way

Do not “simplify” these away:

1. **FLAC, not WAV, for the 8-hour audio.** Python's stdlib `wave` writer
   cannot write a RIFF file larger than 4 GB; 8 h of 16-bit stereo is ~5.08 GB.
   `render_long_audio.py` streams the same 16-bit PCM into ffmpeg's FLAC
   encoder.
2. **Native AAC, not `aac_at`.** FFmpeg's native AAC encoder trims to exactly
   28,800.000 s with no end padding. `aac_at` added ~208 samples (4.7 ms) of
   end silence in testing, which is a gap at the loop point.
3. **Video is stream-copied, never re-encoded for the 8-hour master.** A full
   4K re-encode of 8 hours is an all-day job. The 10-minute loop is encoded
   once, then copied 48 times.
4. **48 loops exactly.** 600 s × 48 = 28,800 s. Keeping the loop length a
   divisor of the master length makes the full video wrap cleanly.
5. **Texture sizes exceed the 4K frame.** The nebula is 8192×4096 and the stars
   4096×2560. Smaller textures visibly repeat inside a 3840×2160 frame.
6. **No scipy `zoom` in the frame loop.** It cost ~145 ms per 4K frame. The
   current path uses low-res blur + nearest-repeat upscaling, which is visually
   indistinguishable for the soft current/bloom and much faster (~3.8 fps vs
   ~2.1 fps).
7. **Watermark after grade/vignette, before quantization.** It stays crisp and
   fully opaque while the underlying scene moves.
8. **Static dither.** A very low-amplitude 64×64 dither tile prevents banding in
   the dark gradients without adding visible noise or much bitrate.
9. **The ramp is audio-only and start-only.** It is applied at mux time with
   `afade`, not baked into the 10-minute loop; otherwise it would fade every
   10 minutes.

---

## 6. Changing the target length

The audio render accepts any length, e.g. `--length 2h`. For video:

- Choose a visual loop length that divides the target exactly.
- `loops = target_seconds / loop_seconds`.
- Final mux: `-stream_loop (loops - 1) -i loop.mp4` and `-t target_seconds`.

For another 8-hour master with a different loop, keep `600 s` (48 loops) or use
another exact divisor such as 480 s (60 loops) or 300 s (96 loops). Longer loops
mean less visible repetition but longer render time.

If you change resolution, scale the nebula/star texture sizes so they remain
larger than the frame. The current generator defaults are 4K; 1080p watermarks
are in `scripts/astral_8h/assets/watermark_1080p.png`.

---

## 7. YouTube upload notes

- **Upload** `astral_sea_8h_4k.mp4`.
- YouTube accepts up to **256 GB or 12 hours**; this is 48.93 GB / 8 h.
- 4K processing of an 8-hour file can take a long time. Keep the local master
  until the 4K version is processed.
- The 5-minute preview is under the 15-minute unverified limit if you need a
  quick test upload.

### Phone verification

The upload flow is gated by the **primary channel owner's** phone verification.
A manager's verified account does **not** satisfy it. The relevant error was:

> This number is associated with too many accounts. Only two accounts can be
> verified per phone number, per year.

What that means:

- The limit is **two channels per phone number per rolling 12 months**.
- Disassociating the number from an old account does **not** reset the count.
- The **primary owner** must verify the channel, using a number that has not
  already verified two channels in the window, or wait for the window to age
  out.
- A manager cannot bypass the owner verification. Adding a manager only works
  if the owner has already completed verification.
- Avoid temporary/VoIP numbers and paid “verification” services.

### AI disclosure

The audio and visuals are **not AI-generated**. They are deterministic
procedural synthesis:

- audio: oscillators, noise, filters, reverb; no ML models or sample libraries;
- visuals: periodic FFT noise, star layers, analytic geometry; no AI image or
  video model.

For YouTube's “Was AI used to generate or edit your content?” questions, the
honest answers are **No** for the four content categories (real person, real
event/place, realistic scene, AI-generated music). An AI assistant helped with
the build/pipeline, but no AI model generated or edited the media. If a
description field is available, this line is accurate:

> Audio and visuals are procedurally generated by original Python code
> (oscillators, noise, FFT). No generative AI models, sample libraries, or AI
> editing were used. Audio is reproducible from seed 11.

---

## 8. Repository hygiene

- `renders/` is gitignored. Root `.gitignore` uses:
  ```gitignore
  renders/*
  !renders/.gitignore
  ```
  and `renders/.gitignore` ignores everything except itself. The 40+ GB masters
  will not be picked up by `git add .`.
- The durable tooling is tracked in:
  - `scripts/astral_8h/render_long_audio.py`
  - `scripts/astral_8h/render_visual_loop.py`
  - `scripts/astral_8h/make_watermark.py`
  - `scripts/astral_8h/finalize.sh`
  - `scripts/astral_8h/verify.py`
  - `scripts/astral_8h/assets/` (watermark PNG/JSON, d20 raster, TTF)
- The copies under `renders/astral_sea_8h/tools/` are local snapshots and are
  ignored. Use the `scripts/astral_8h/` versions.

---

## 9. Environment used

- Apple M4 Pro, 24 GB RAM, macOS.
- Python 3.14.10 in `.venv`.
- numpy 2.5.5, scipy 1.18.1, Pillow 13.0.0, fonttools 4.69.1, brotli.
- FFmpeg 9.0.1 with libx264, native AAC, and VideoToolbox available.
- Disk: allow ~120 GB free to reproduce both masters plus previews and audio
  scratch.

---

## 10. Session bootstrap prompt

Paste something like this into a new session:

> We are in `/Users/stephenbolen/Projects/DeathSaves.rip/deathsaves-music-engine`.
> Read `8-HOUR-VIDEO.md` and `SESSION_LOG.md` first. The 8-hour 4K Astral Sea
> master is already rendered and verified; `renders/` is gitignored and contains
> ~49 GB files. Do not re-render or delete the masters unless I ask. The tracked
> pipeline is in `scripts/astral_8h/`. The primary upload file is
> `renders/astral_sea_8h/astral_sea_8h_4k.mp4` (1 s audio ramp). The clean-loop
> backup is `astral_sea_8h_4k_noramp.mp4`; the lossless audio is `mix.flac`.

---

## 11. Known open items

> The canonical project backlog is `BACKLOG.md`; the video items below are
> mirrored there.

- YouTube upload may still require the primary owner's phone verification; see
  §7.
- The render folder contains both ramped and no-ramp masters (~98 GB total).
  Delete whichever you do not need once uploaded.
- The local `renders/astral_sea_8h/README.md` and `tools/` snapshot are ignored;
  this file is the canonical reference.

---

## 12. Wildspace variant

The same pipeline now supports a Wildspace palette and scene:

- `scripts/astral_8h/render_visual_loop.py --palette wildspace` changes only
  the color ramp (yellow, yellow-green, green, blue-green, blue) while keeping
  the Astral Sea geometry and motion. The default `--palette astral` still
  reproduces the original field bit-for-bit.
- `scripts/astral_8h/render_long_audio.py --scene wildspace` renders the
  existing `wildspace` scene from `deathsaves/scenes.py`.
- `scripts/wildspace_8h/finalize.sh` muxes a Wildspace master. Use
  `TARGET_SECONDS` (not `SECONDS`, which bash reserves) for the target length.
  Set `MAKE_NORAMP=0` to write only the ramped master directly from the loop
  and FLAC.
- `scripts/wildspace_8h/README.md` has the full command sequence.

The verified 8-hour Wildspace ramped-only master is
`renders/wildspace_8h/wildspace_8h_4k.mp4` (48.94 GB, 28,800.000 s, 864,000
video packets, 1 s audio ramp). It was built from a 600 s loop (48 loops); no
clean-loop/no-ramp master was written.

---

## 13. Elemental Air variant

The Elemental Air video is a light, starless variant of the same pipeline:

- `scripts/astral_8h/render_visual_loop.py --palette air` renders pale sky,
  three procedural cloud layers, no stars, and a six-mood color drift
  (Dawn → Morning → Noon → Golden → Rose → Lavender).
- `scripts/astral_8h/render_long_audio.py --scene elemental_air` renders the
  existing `elemental_air` scene (B2 Lydian, chimes, gust pulse).
- The watermark is built from the site's light-mode True Neutral token
  `#1864ab`:
  `scripts/astral_8h/assets/watermark_4k_true_neutral.png`.
- `scripts/air_8h/contact_sheet.py` renders the 12-sample concept sheet.
- `scripts/air_8h/finalize.sh` builds the ramped-only 8-hour master from the
  600 s loop (48 loops), plus a 5-minute preview and poster.
- `scripts/air_8h/README.md` has the full command sequence and seam rules.

**Seam rule for the Air clouds:** each layer must traverse a whole number of
texture tiles per loop. The current loop uses far 1×1, mid 2×1, and cirrus 3×1
tiles. Fractional speeds leave the far/cirrus layers at a different offset and
produce a visible 600 s jump.

The current Air outputs live in `renders/elemental_air_8h/`:
`visual_loop_4k.mp4`, `mix.flac`, `elemental_air_8h_4k.mp4`, the 5-minute
preview, poster, contact sheet, and checksums.

---

## 14. Elemental Earth variant

The Earth video is an orbital-pass variant of the same pipeline:

- `scripts/astral_8h/render_visual_loop.py --palette earth` renders an
  off-frame blue-green planet with ocean/land/coast, warm deserts, ridged
  mountains with small snow caps, sparse clouds, a cyan atmosphere rim, and a
  faint star field.
- `scripts/astral_8h/render_long_audio.py --scene elemental_earth` renders the
  existing `elemental_earth` scene (A1 Phrygian, stone tremors, sub-bass).
- The watermark is the standard white `watermark_4k.png`.
- `scripts/air_8h/contact_sheet.py --palette earth` renders the 12-sample
  concept sheet and Earth mood/palette strip.
- `scripts/earth_8h/finalize.sh` builds the ramped-only 8-hour master from the
  600 s loop (48 loops), plus a 5-minute preview and poster.
- `scripts/earth_8h/README.md` has the full command sequence and seam rules.

**Seam rule:** the surface traverses 1 whole texture tile per loop; clouds
traverse 2. Do not use fractional speeds. The visual seam check is 0.578 vs
0.157–0.219 interior frame steps.

The verified Earth master is
`renders/elemental_earth_8h/elemental_earth_8h_4k.mp4`: **38.26 GB**,
28,800.000 s, 864,000 video packets, 1 s audio ramp. SHA-256:
`fed83e5b2582e102372d4c16692b58ff0ceab34139481a21e1dfedc4c6b5458e`.

---

## 15. Elemental Fire variant

The Fire video is a molten-lava variant of the same pipeline:

- `scripts/astral_8h/render_visual_loop.py --palette fire` renders a lava sea,
  volcanic ridge, cooled crust plates, glowing cracks, open flames, ash
  embers, and an ash sky.
- `scripts/astral_8h/render_long_audio.py --scene elemental_fire` renders the
  existing `elemental_fire` scene.
- The watermark is the standard white `watermark_4k.png`.
- `scripts/air_8h/contact_sheet.py --palette fire` renders the Fire concept
  sheet and Ember/Magma/Furnace/Ash palette strip.
- `scripts/fire_8h/finalize.sh` builds the ramped-only 8-hour master from the
  600 s loop (48 loops), plus a 5-minute preview and poster.
- `scripts/fire_8h/README.md` has the full command sequence and seam rules.

**Seam rule:** lava/smoke/flame textures use whole tile traversals; crust and
the second flame layer use 2 tiles; flame sprites flicker on integer-cycle
sines. The visual seam check is 1.482 vs 0.852–1.025 interior frame steps.

The verified Fire master is
`renders/elemental_fire_8h/elemental_fire_8h_4k.mp4`: **86.94 GB**,
28,800.000 s, 864,000 video packets, 1 s audio ramp. SHA-256:
`5d200aeb4233a1d01ca62a47b7c17ada2c9ce915c1243a908e243feb67ea4f85`.

---

## 16. Elemental Water variant

The Water video is a vast-ocean variant of the same pipeline:

- `scripts/astral_8h/render_visual_loop.py --palette water` renders a moonlit
  ocean with horizontal swells, whitecaps, a low moon, a broken moon path,
  stars, drifting clouds, and a soft hazy horizon.
- `scripts/astral_8h/render_long_audio.py --scene elemental_water` renders the
  existing `elemental_water` scene.
- The watermark is the standard white `watermark_4k.png`.
- `scripts/air_8h/contact_sheet.py --palette water` renders the Water concept
  sheet and Deep Blue/Teal/Aquamarine/Moonlit palette strip.
- `scripts/water_8h/finalize.sh` builds the ramped-only 8-hour master from the
  600 s loop (48 loops), plus a 5-minute preview and poster.
- `scripts/water_8h/README.md` has the full command sequence and seam rules.

**Seam rule:** the swell moves 1×1 tiles per loop, the fine swell 2×2, and
clouds 1 tile across. The moon/star field is static. The visual seam check is
0.576 vs 0.094–0.114 interior frame steps.

The verified Water master is
`renders/elemental_water_8h/elemental_water_8h_4k.mp4`: **51.79 GB**,
28,800.000 s, 864,000 video packets, 1 s audio ramp. SHA-256:
`ae97eca731cdfade36d70b5bc45a160e1e379c73e179ae9bdbd63e4117823f23`.
