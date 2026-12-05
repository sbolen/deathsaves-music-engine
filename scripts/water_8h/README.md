# Elemental Water — 4K Ambient Video Pipeline

A vast ocean under a drifting sky, with a low moon, a shimmering moon path,
horizontal swells, whitecaps, and stars. This is the `water` mode in
`scripts/astral_8h/render_visual_loop.py`, built on the same 600 s seamless-loop
architecture as the other plane videos.

- **Vast ocean** with horizontal swells, wave shading, whitecaps, and a soft
  hazy horizon.
- **Low moon** with a broken moon path across the water.
- **Starry sky** with drifting clouds and a deep blue/teal gradient.
- **Four moods**: Deep Blue → Teal → Aquamarine → Moonlit.
- **600 s loop × 48 = 8 hours.** Video is stream-copied for the master.

The watermark is the standard white DeathSaves.rip lockup.

## Current master

`renders/elemental_water_8h/elemental_water_8h_4k.mp4` is the verified primary
master: **51.79 GB**, 28,800.000 s, 3840×2160 / 30 fps, 864,000 video packets,
H.264 / BT.709, AAC 274 kb/s, 1 s audio ramp. `verify.py` reports **PASS**.

SHA-256:
`ae97eca731cdfade36d70b5bc45a160e1e379c73e179ae9bdbd63e4117823f23`

## Outputs

Outputs live in `renders/elemental_water_8h/` (gitignored).

| File | Description |
|---|---|
| `contact_sheet.png` | 12-sample concept sheet with palette drift |
| `contact_frames/` | 4K stills from the sheet |
| `visual_loop_4k.mp4` | 600 s seamless 4K ocean loop |
| `mix.flac` | 8-hour lossless `elemental_water` audio bed |
| `elemental_water_8h_4k.mp4` | Primary 8-hour master (1 s audio ramp) |
| `elemental_water_8h_4k_preview_5min.mp4` | 5-minute preview |
| `poster_4k.jpg` | 4K still from the midpoint of the loop |
| `SHA256SUMS` | Checksums for the deliverables |

## Render commands

### Contact sheet

```bash
.venv/bin/python scripts/air_8h/contact_sheet.py --palette water --save-stills
```

### 8-hour lossless audio

```bash
.venv/bin/python scripts/astral_8h/render_long_audio.py \
  --length 8h --seed 11 --scene elemental_water \
  --title "Elemental Water - 8 Hour Ambient Ocean Loop (4K)" \
  --out renders/elemental_water_8h
```

### 600 s 4K visual loop

```bash
.venv/bin/python scripts/astral_8h/render_visual_loop.py \
  --seconds 600 --palette water \
  --out renders/elemental_water_8h/visual_loop_4k.mp4 \
  --watermark scripts/astral_8h/assets/watermark_4k.png \
  --watermark-meta scripts/astral_8h/assets/watermark_4k.json \
  --crf 16 --preset slow
```

### 8-hour master

```bash
bash scripts/water_8h/finalize.sh
```

Default output is the ramped-only master (`MAKE_NORAMP=0`), with a 5-minute
preview and poster. Set `MAKE_NORAMP=1` to also write the clean-loop master.

### Verify and checksum

```bash
.venv/bin/python scripts/astral_8h/verify.py \
  renders/elemental_water_8h/elemental_water_8h_4k.mp4 \
  renders/elemental_water_8h/mix.flac \
  renders/elemental_water_8h/visual_loop_4k.mp4

cd renders/elemental_water_8h
shasum -a 256 elemental_water_8h_4k.mp4 \
  elemental_water_8h_4k_preview_5min.mp4 mix.flac \
  visual_loop_4k.mp4 poster_4k.jpg > SHA256SUMS
```

## Seam rules

The ocean, clouds, and stars use whole texture traversals per loop:

| Layer | X tiles / loop | Y tiles / loop |
|---|---:|---:|
| ocean swell | 1 | 1 |
| ocean fine swell | 2 | 2 |
| clouds | 1 | 0 |

The moon, moon path, and star field are static. The color drift is one full
cycle per loop. Do not use fractional speeds; they leave a layer at a different
offset at frame 18,000 than at frame 0.
