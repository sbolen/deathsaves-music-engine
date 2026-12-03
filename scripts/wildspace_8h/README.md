# Wildspace — 4K Ambient Video Pipeline

This is a palette-and-scene variant of the Astral Sea 8-hour pipeline. It reuses
the tracked tooling in `scripts/astral_8h/` and adds a `wildspace` palette plus a
configurable audio scene.

Outputs live in `renders/wildspace_8h/`. `renders/` is gitignored.

The current output is the verified 8-hour ramped-only master,
`renders/wildspace_8h/wildspace_8h_4k.mp4` (48.94 GB, 28,800.000 s).

## Palette

`scripts/astral_8h/render_visual_loop.py --palette wildspace` keeps the Astral
Sea geometry, star field, nebula drift, and motion exactly the same and changes
only the colour ramp:

- deep: near-black blue-green
- mid: green and blue-green
- alt: yellow-green
- highlights: gold/yellow
- stars: blue, cyan, white, yellow, and yellow-green

`--palette astral` remains the default and reproduces the original Astral Sea
palette bit-for-bit.

## 5-minute sample (optional)

```bash
.venv/bin/python scripts/astral_8h/render_long_audio.py \
  --length 5m --seed 11 --scene wildspace \
  --title "Wildspace - 5 Minute Sample" \
  --out renders/wildspace_8h

.venv/bin/python scripts/astral_8h/render_visual_loop.py \
  --seconds 300 --palette wildspace \
  --out renders/wildspace_8h/wildspace_visual_loop_5min_4k.mp4 \
  --watermark scripts/astral_8h/assets/watermark_4k.png \
  --watermark-meta scripts/astral_8h/assets/watermark_4k.json \
  --crf 16 --preset slow

bash scripts/wildspace_8h/finalize.sh
```

## 8-hour ramped-only master (current output)

```bash
.venv/bin/python scripts/astral_8h/render_long_audio.py \
  --length 8h --seed 11 --scene wildspace \
  --title "Wildspace - 8 Hour Ambient Space Loop (4K)" \
  --out renders/wildspace_8h

.venv/bin/python scripts/astral_8h/render_visual_loop.py \
  --seconds 600 --palette wildspace \
  --out renders/wildspace_8h/visual_loop_4k.mp4 \
  --watermark scripts/astral_8h/assets/watermark_4k.png \
  --watermark-meta scripts/astral_8h/assets/watermark_4k.json \
  --crf 16 --preset slow

TARGET_SECONDS=28800 \
LOOP=renders/wildspace_8h/visual_loop_4k.mp4 \
AUDIO=renders/wildspace_8h/mix.flac \
BASE=wildspace_8h_4k \
TITLE="Wildspace - 8 Hour Ambient Space Loop (4K)" \
MAKE_NORAMP=0 MAKE_PREVIEW=0 \
bash scripts/wildspace_8h/finalize.sh
```

`MAKE_NORAMP=0` produces only the ramped master, encoded directly from the loop
and FLAC, so no second ~50 GB file is written. The visual loop length must
divide the master length exactly. At 600 s, use 48 loops; at 300 s, use 96
loops.
