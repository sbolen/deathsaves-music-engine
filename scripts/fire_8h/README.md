# Elemental Fire — 4K Ambient Video Pipeline

A molten lava sea under an ash sky, with a distant volcanic ridge, open flames,
cooled crust islands, glowing cracks, and ash embers. This is the `fire` mode in
`scripts/astral_8h/render_visual_loop.py`, built on the same 600 s seamless-loop
architecture as Astral Sea, Wildspace, Elemental Air, and Elemental Earth.

- **Lava sea** with a broad heat gradient, glowing cracks, and dark cooled
  crust plates.
- **Volcanic ridge** with one cone, a hot rim, and a soft atmospheric glow.
- **Open flames** along the ridge and volcano: turbulent texture flames plus
  randomized flame-tongue sprites.
- **Ash embers** drifting in the sky above the ridge.
- **Four moods**: Ember → Magma → Furnace → Ash.
- **600 s loop × 48 = 8 hours.** Video is stream-copied for the master.

The watermark is the standard white DeathSaves.rip lockup.

## Current master

`renders/elemental_fire_8h/elemental_fire_8h_4k.mp4` is the verified primary
master: **86.94 GB**, 28,800.000 s, 3840×2160 / 30 fps, 864,000 video packets,
H.264 / BT.709, AAC 274 kb/s, 1 s audio ramp. `verify.py` reports **PASS**.

SHA-256:
`5d200aeb4233a1d01ca62a47b7c17ada2c9ce915c1243a908e243feb67ea4f85`

## Outputs

Outputs live in `renders/elemental_fire_8h/` (gitignored).

| File | Description |
|---|---|
| `contact_sheet.png` | 12-sample concept sheet with palette drift |
| `contact_frames/` | 4K stills from the sheet |
| `visual_loop_4k.mp4` | 600 s seamless 4K lava loop |
| `mix.flac` | 8-hour lossless `elemental_fire` audio bed |
| `elemental_fire_8h_4k.mp4` | Primary 8-hour master (1 s audio ramp) |
| `elemental_fire_8h_4k_preview_5min.mp4` | 5-minute preview |
| `poster_4k.jpg` | 4K still from the midpoint of the loop |
| `SHA256SUMS` | Checksums for the deliverables |

## Render commands

### Contact sheet

```bash
.venv/bin/python scripts/air_8h/contact_sheet.py --palette fire --save-stills
```

### 8-hour lossless audio

```bash
.venv/bin/python scripts/astral_8h/render_long_audio.py \
  --length 8h --seed 11 --scene elemental_fire \
  --title "Elemental Fire - 8 Hour Ambient Lava Loop (4K)" \
  --out renders/elemental_fire_8h
```

### 600 s 4K visual loop

```bash
.venv/bin/python scripts/astral_8h/render_visual_loop.py \
  --seconds 600 --palette fire \
  --out renders/elemental_fire_8h/visual_loop_4k.mp4 \
  --watermark scripts/astral_8h/assets/watermark_4k.png \
  --watermark-meta scripts/astral_8h/assets/watermark_4k.json \
  --crf 16 --preset slow
```

### 8-hour master

```bash
bash scripts/fire_8h/finalize.sh
```

Default output is the ramped-only master (`MAKE_NORAMP=0`), with a 5-minute
preview and poster. Set `MAKE_NORAMP=1` to also write the clean-loop master.

### Verify and checksum

```bash
.venv/bin/python scripts/astral_8h/verify.py \
  renders/elemental_fire_8h/elemental_fire_8h_4k.mp4 \
  renders/elemental_fire_8h/mix.flac \
  renders/elemental_fire_8h/visual_loop_4k.mp4

cd renders/elemental_fire_8h
shasum -a 256 elemental_fire_8h_4k.mp4 \
  elemental_fire_8h_4k_preview_5min.mp4 mix.flac \
  visual_loop_4k.mp4 poster_4k.jpg > SHA256SUMS
```

## Seam rules

The lava, crust, smoke, flame textures, and ash all use whole texture
traversals per loop:

| Layer | X tiles / loop | Y tiles / loop |
|---|---:|---:|
| smoke | 1 | 0 |
| lava | 1 | 0 |
| crust / cracks | 2 | 0 |
| flame texture | 1 | 1 |
| flame texture 2 | 2 | 2 |
| ash | 1 | 0 |

Flame sprites flicker with integer-cycle sine functions. Do not use fractional
speeds; they leave a layer at a different offset at frame 18,000 than at frame
0.
