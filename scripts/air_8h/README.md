# Elemental Air — 4K Ambient Video Pipeline

The Elemental Air variant of the Astral Sea 8-hour pipeline. It keeps the same
seamless-loop architecture but switches to a light, starless sky:

- **No stars, spikes, or twinkle.**
- **Pale sky gradient** with three drifting procedural cloud layers: soft
  background texture, mid-level cloud masses, and thin high cirrus.
- **Six-mood colour drift** over the loop: Dawn → Morning → Noon → Golden →
  Rose → Lavender → Dawn.
- **Periodic FFT cloud fields**, domain-warped and pre-shaded, so every layer
  tiles and the 600 s loop wraps seamlessly. 48 loops = 8 hours exactly.
- **Light-mode True Neutral watermark** (`#1864ab`) on both the d20 and the
  wordmark. The original white watermark is unchanged for Astral Sea and
  Wildspace.

The palette lives in `scripts/astral_8h/render_visual_loop.py` as
`PALETTES["air"]`; select it with `--palette air`.

## Current master

`renders/elemental_air_8h/elemental_air_8h_4k.mp4` is the verified primary
master: 50.68 GB, 28,800.000 s, 3840×2160 / 30 fps, 864,000 video packets,
H.264 / BT.709, AAC 296 kb/s, 1 s audio ramp. `verify.py` reports **PASS**.

SHA-256:
`52380923d7648e2d5491aa5b2dfb29e80ae1f2b53023bbd386a130182a8159fc`

## Current outputs

All outputs live in `renders/elemental_air_8h/` (gitignored).

| File | Description |
|---|---|
| `contact_sheet.png` | 12-sample concept sheet with palette drift strip |
| `contact_frames/` | 4K stills from the sheet |
| `visual_loop_4k.mp4` | 600 s seamless 4K visual loop with watermark |
| `mix.flac` | 8-hour lossless `elemental_air` audio bed (28,800 s) |
| `elemental_air_8h_4k.mp4` | Primary 8-hour master (1 s audio ramp) |
| `elemental_air_8h_4k_preview_5min.mp4` | 5-minute preview of the master |
| `poster_4k.jpg` | 4K still from the midpoint of the loop |

## Seam rules

The cloud textures tile, but a layer only wraps seamlessly if its offset covers
a **whole number of texture tiles** in both axes over the loop. The current
layers use:

| Layer | X tiles / loop | Y tiles / loop |
|---|---:|---:|
| far haze | 1 | 1 |
| mid clouds | 2 | 1 |
| cirrus | 3 | 1 |

Do not use fractional speeds such as `0.55` or `1.35`; they leave the layer at
a different offset at frame 18,000 than at frame 0 and produce a visible jump.
The 600 s loop can be checked with:

```bash
.venv/bin/python - <<'PY'
import sys
sys.path.insert(0, "scripts/astral_8h")
from verify import frame_strip
import numpy as np
from pathlib import Path
loop = Path("renders/elemental_air_8h/visual_loop_4k.mp4")
f = frame_strip(loop, [0, 1, 17998, 17999])
for a, b, label in [(0, 1, "0->1"), (2, 3, "17998->17999"), (3, 0, "seam")]:
    print(label, float(np.mean(np.abs(f[a] - f[b]))))
PY
```

The seam difference should be in the same range as the interior frame steps.

## Watermark

The blue watermark is built from the site's **light-mode True Neutral**
`--accent` token `#1864ab`:

```bash
.venv/bin/python scripts/astral_8h/make_watermark.py \
  --ink 1864ab --suffix _true_neutral
```

Writes `scripts/astral_8h/assets/watermark_4k_true_neutral.png` and
`watermark_1080p_true_neutral.png` plus their JSON placement metadata.

## Render commands

### Contact sheet

```bash
.venv/bin/python scripts/air_8h/contact_sheet.py --save-stills
```

### 8-hour lossless audio

```bash
.venv/bin/python scripts/astral_8h/render_long_audio.py \
  --length 8h --seed 11 --scene elemental_air \
  --title "Elemental Air - 8 Hour Ambient Sky Loop (4K)" \
  --out renders/elemental_air_8h
```

### 600 s 4K visual loop

```bash
.venv/bin/python scripts/astral_8h/render_visual_loop.py \
  --seconds 600 --palette air \
  --out renders/elemental_air_8h/visual_loop_4k.mp4 \
  --watermark scripts/astral_8h/assets/watermark_4k_true_neutral.png \
  --watermark-meta scripts/astral_8h/assets/watermark_4k_true_neutral.json \
  --crf 16 --preset slow
```

### 8-hour master

```bash
bash scripts/air_8h/finalize.sh
```

The default is the ramped-only master:

- 48 loops (600 s × 48 = 28,800 s)
- video stream-copied from the 10-minute loop
- audio AAC 320 kb/s from `mix.flac`
- 1 s quarter-sine audio ramp-in
- 5-minute preview and poster frame

Set `MAKE_NORAMP=1` to also write the clean-loop master.

### Verify

```bash
.venv/bin/python scripts/astral_8h/verify.py \
  renders/elemental_air_8h/elemental_air_8h_4k.mp4 \
  renders/elemental_air_8h/mix.flac \
  renders/elemental_air_8h/visual_loop_4k.mp4
```

### Checksums

```bash
cd renders/elemental_air_8h
shasum -a 256 elemental_air_8h_4k.mp4 elemental_air_8h_4k_preview_5min.mp4 \
  mix.flac visual_loop_4k.mp4 poster_4k.jpg > SHA256SUMS
```
