# Elemental Earth — 4K Ambient Video Pipeline

A slow orbital pass over a blue-green ocean world. This is the `earth` planet
mode in `scripts/astral_8h/render_visual_loop.py`, built on the same 600 s
seamless-loop architecture as Astral Sea, Wildspace, and Elemental Air.

- **Off-frame planet** with a curved limb, cyan atmosphere rim, and soft
  blue halo into dark space.
- **Ocean / land / coast** fields in Atlantic blue → teal → emerald →
  blue-green.
- **A few warm deserts** and **ridged mountain ranges** with small snow/rock
  highlights on the landmasses.
- **Sparse drifting clouds** and a faint star field.
- **Slow surface drift** (1 texture tile per loop) and faster cloud drift
  (2 tiles per loop), so the loop wraps exactly.
- **600 s loop × 48 = 8 hours.** Video is stream-copied for the master.

The watermark is the standard white DeathSaves.rip lockup, used for the dark
space/planet composition.

## Current master

`renders/elemental_earth_8h/elemental_earth_8h_4k.mp4` is the verified primary
master: **38.26 GB**, 28,800.000 s, 3840×2160 / 30 fps, 864,000 video packets,
H.264 / BT.709, AAC 259 kb/s, 1 s audio ramp. `verify.py` reports **PASS**.

SHA-256:
`fed83e5b2582e102372d4c16692b58ff0ceab34139481a21e1dfedc4c6b5458e`

## Outputs

Outputs live in `renders/elemental_earth_8h/` (gitignored).

| File | Description |
|---|---|
| `contact_sheet.png` | 12-sample concept sheet with palette drift |
| `contact_frames/` | 4K stills from the sheet |
| `visual_loop_4k.mp4` | 600 s seamless 4K orbital loop |
| `mix.flac` | 8-hour lossless `elemental_earth` audio bed |
| `elemental_earth_8h_4k.mp4` | Primary 8-hour master (1 s audio ramp) |
| `elemental_earth_8h_4k_preview_5min.mp4` | 5-minute preview |
| `poster_4k.jpg` | 4K still from the midpoint of the loop |
| `SHA256SUMS` | Checksums for the deliverables |

## Render commands

### Contact sheet

```bash
.venv/bin/python scripts/air_8h/contact_sheet.py --palette earth --save-stills
```

### 8-hour lossless audio

```bash
.venv/bin/python scripts/astral_8h/render_long_audio.py \
  --length 8h --seed 11 --scene elemental_earth \
  --title "Elemental Earth - 8 Hour Ambient Orbit (4K)" \
  --out renders/elemental_earth_8h
```

### 600 s 4K visual loop

```bash
.venv/bin/python scripts/astral_8h/render_visual_loop.py \
  --seconds 600 --palette earth \
  --out renders/elemental_earth_8h/visual_loop_4k.mp4 \
  --watermark scripts/astral_8h/assets/watermark_4k.png \
  --watermark-meta scripts/astral_8h/assets/watermark_4k.json \
  --crf 16 --preset slow
```

### 8-hour master

```bash
bash scripts/earth_8h/finalize.sh
```

Default output is the ramped-only master (`MAKE_NORAMP=0`), with a 5-minute
preview and poster. Set `MAKE_NORAMP=1` to also write the clean-loop master.

### Verify and checksum

```bash
.venv/bin/python scripts/astral_8h/verify.py \
  renders/elemental_earth_8h/elemental_earth_8h_4k.mp4 \
  renders/elemental_earth_8h/mix.flac \
  renders/elemental_earth_8h/visual_loop_4k.mp4

cd renders/elemental_earth_8h
shasum -a 256 elemental_earth_8h_4k.mp4 \
  elemental_earth_8h_4k_preview_5min.mp4 mix.flac \
  visual_loop_4k.mp4 poster_4k.jpg > SHA256SUMS
```

## Seam rules

The surface fields are periodic, but each moving layer must traverse a whole
number of texture tiles per loop:

| Layer | X tiles / loop | Y tiles / loop |
|---|---:|---:|
| surface (land/ocean/deserts/mountains) | 1 | 0 |
| clouds | 2 | 0 |

The color drift is one full cycle per loop. Do not use fractional tiles; they
leave the layer at a different offset at frame 18,000 than at frame 0.

## Audio note

The current audio bed is the existing `elemental_earth` scene (A1 Phrygian,
stone tremors, dull impacts, sub-bass). That is intentionally more “rocky
plane” than “serene orbit”; if a softer orbital score is preferred, the audio
can be re-muxed without re-rendering the video because the master stream-copies
video.
