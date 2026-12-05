#!/usr/bin/env python3
"""Render a concept contact sheet for the Elemental Air visual loop.

Samples the actual 4K renderer at evenly spaced points through the seamless
loop, downsamples each frame, and assembles a labelled grid plus a palette-drift
strip. Use this to approve the look before committing to the 10-minute loop and
the 8-hour master.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "scripts" / "astral_8h"))

from render_visual_loop import PALETTES, Renderer  # noqa: E402

ASSETS = REPO / "scripts" / "astral_8h" / "assets"

PALETTE_SHEETS = {
    "air": {
        "title": "ELEMENTAL AIR",
        "moods": ["Dawn", "Morning", "Noon", "Golden", "Rose", "Lavender"],
        "note": "no stars  \u00b7  procedural clouds",
        "footer": "Cloud geometry, drift, and colour are fully procedural "
                  "(periodic FFT noise); the 600 s loop wraps seamlessly for "
                  "a 48-loop master.",
        "strip": {"top": "top", "low": "low", "cloud": "cloud", "land": None},
        "stills": "air",
    },
    "earth": {
        "title": "ELEMENTAL EARTH",
        "moods": ["Atlantic", "Teal", "Emerald", "Blue-green"],
        "note": "orbital pass  \u00b7  blue-green planet",
        "footer": "Ocean, land, desert, mountain, cloud, and atmosphere "
                  "fields are fully procedural (periodic FFT noise); the "
                  "600 s loop wraps seamlessly for a 48-loop master.",
        "strip": {"top": "space_top", "low": "ocean_mid",
                  "cloud": "cloud", "land": "land_high"},
        "stills": "earth",
    },
    "fire": {
        "title": "ELEMENTAL FIRE",
        "moods": ["Ember", "Magma", "Furnace", "Ash"],
        "note": "lava sea  \u00b7  open flames  \u00b7  ash embers",
        "footer": "Lava, crust, cracks, open flames, ash, smoke, embers, and "
                  "the volcanic rim are fully procedural (periodic FFT noise); "
                  "the 600 s loop wraps seamlessly for a 48-loop master.",
        "strip": {"top": "sky_top", "low": "lava_mid",
                  "cloud": "smoke_glow", "land": "lava_core"},
        "stills": "fire",
    },
    "water": {
        "title": "ELEMENTAL WATER",
        "moods": ["Deep Blue", "Teal", "Aquamarine", "Moonlit"],
        "note": "vast ocean  \u00b7  moon path  \u00b7  swells",
        "footer": "Ocean swells, whitecaps, clouds, moon path, and sky "
                  "gradient are fully procedural (periodic FFT noise); the "
                  "600 s loop wraps seamlessly for a 48-loop master.",
        "strip": {"top": "sky_top", "low": "sea_mid",
                  "cloud": "cloud", "land": "sea_light"},
        "stills": "water",
    },
}

BG = (16, 22, 30)
PANEL = (25, 33, 43)
INK = (241, 243, 245)
MUTED = (160, 174, 188)
LINE = (48, 61, 76)


def load_fonts() -> tuple[ImageFont.FreeTypeFont, ImageFont.FreeTypeFont,
                          ImageFont.FreeTypeFont]:
    title = ImageFont.truetype(str(ASSETS / "SortsMillGoudy-Regular.ttf"), 76)
    arial = Path("/System/Library/Fonts/Supplemental/Arial.ttf")
    if arial.exists():
        body = ImageFont.truetype(str(arial), 24)
        small = ImageFont.truetype(str(arial), 18)
    else:  # pragma: no cover - fallback for non-macOS machines
        body = ImageFont.load_default(size=24)
        small = ImageFont.load_default(size=18)
    return title, body, small


def mood_label(phase: float, names: list[str]) -> str:
    u = (phase % 1.0) * len(names)
    i = int(u)
    f = u - i
    if f < 0.18:
        return names[i % len(names)]
    if f > 0.82:
        return names[(i + 1) % len(names)]
    return f"{names[i]} \u2192 {names[(i + 1) % len(names)]}"


def timecode(seconds: float) -> str:
    m, s = divmod(int(round(seconds)), 60)
    return f"{m}:{s:02d}"


def draw_palette_strip(img: Image.Image, draw: ImageDraw.ImageDraw, x: int, y: int,
                       w: int, h: int, font: ImageFont.FreeTypeFont,
                       palette: str, names: list[str]) -> None:
    moods = PALETTES[palette]["moods"]
    keys = PALETTE_SHEETS[palette]["strip"]
    sw = (w - (len(moods) - 1) * 12) // len(moods)
    for i, mood in enumerate(moods):
        sx = x + i * (sw + 12)
        top = tuple(int(round(c * 255)) for c in mood[keys["top"]])
        low = tuple(int(round(c * 255)) for c in mood[keys["low"]])
        cloud = tuple(int(round(c * 255)) for c in mood[keys["cloud"]])
        draw.rounded_rectangle((sx, y, sx + sw, y + h), radius=8, fill=top)
        # Vertical top-to-low gradient inside a clipped strip.
        strip = Image.new("RGB", (1, h))
        for py in range(h):
            f = py / max(h - 1, 1)
            px = tuple(int(round(top[c] * (1 - f) + low[c] * f)) for c in range(3))
            strip.putpixel((0, py), px)
        strip = strip.resize((sw, h), Image.Resampling.NEAREST)
        mask = Image.new("L", (sw, h), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, sw - 1, h - 1), radius=8, fill=255)
        img.paste(strip, (sx, y), mask)
        # A small cloud sample, plus a land chip for the planet palette.
        if keys["land"]:
            land = tuple(int(round(c * 255)) for c in mood[keys["land"]])
            draw.ellipse((sx + int(sw * 0.14), y + int(h * 0.62),
                          sx + int(sw * 0.52), y + int(h * 0.94)), fill=land)
        cy = y + int(h * 0.46)
        draw.ellipse((sx + int(sw * 0.34), cy - 6, sx + int(sw * 0.88), cy + 6),
                     fill=cloud)
        draw.text((sx, y + h + 10), names[i], font=font, fill=MUTED)


def build_sheet(frames: list[Image.Image], times: list[float], seconds: float,
                cols: int, rows: int, tile_w: int, out: Path,
                palette: str) -> None:
    meta = PALETTE_SHEETS[palette]
    title_font, body, small = load_fonts()
    tile_h = int(round(tile_w * 9 / 16))
    gap_x, gap_y, label_h = 22, 22, 40
    margin, header_h, footer_h = 56, 168, 170
    grid_w = cols * tile_w + (cols - 1) * gap_x
    grid_h = rows * (tile_h + label_h) + (rows - 1) * gap_y
    sheet_w = grid_w + 2 * margin
    sheet_h = margin + header_h + grid_h + footer_h + margin
    sheet = Image.new("RGB", (sheet_w, sheet_h), BG)
    draw = ImageDraw.Draw(sheet)

    # Header.
    draw.text((margin, margin - 6), meta["title"], font=title_font, fill=INK)
    draw.text((margin + 4, margin + 88),
              "8-hour ambient video  \u00b7  concept contact sheet  \u00b7  "
              f"{int(seconds)} s seamless loop, {len(frames)} samples",
              font=body, fill=MUTED)
    draw.multiline_text((sheet_w - margin, margin + 24),
                        "3840 \u00d7 2160  \u00b7  30 fps\n" + meta["note"],
                        font=small, fill=MUTED, anchor="ra", align="right",
                        spacing=7)
    draw.line((margin, margin + header_h - 34, sheet_w - margin, margin + header_h - 34),
              fill=LINE, width=1)

    # Frame grid.
    y = margin + header_h
    for idx, (frame, t) in enumerate(zip(frames, times)):
        row, col = divmod(idx, cols)
        x = margin + col * (tile_w + gap_x)
        ty = y + row * (tile_h + label_h + gap_y)
        thumb = frame.resize((tile_w, tile_h), Image.Resampling.LANCZOS)
        sheet.paste(thumb, (x, ty))
        draw.rectangle((x, ty, x + tile_w - 1, ty + tile_h - 1), outline=LINE, width=1)
        phase = t / seconds
        draw.text((x + 2, ty + tile_h + 9),
                  f"{timecode(t)}   \u00b7   {mood_label(phase, meta['moods'])}",
                  font=body, fill=INK)
        draw.text((x + tile_w - 52, ty + tile_h + 12),
                  f"{idx + 1:02d}", font=small, fill=MUTED)

    # Palette drift strip.
    fy = margin + header_h + grid_h + 26
    draw.text((margin, fy), "PALETTE DRIFT  \u2014  one full colour cycle per "
              f"{int(seconds)} s loop", font=small, fill=MUTED)
    draw_palette_strip(sheet, draw, margin, fy + 30, grid_w, 44, small,
                       palette, meta["moods"])
    draw.text((margin, fy + 112), meta["footer"], font=small, fill=MUTED)

    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out, quality=95)
    print(f"wrote {out}  {sheet_w}x{sheet_h}", flush=True)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seconds", type=float, default=600.0,
                    help="visual loop length represented by the samples")
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--samples", type=int, default=12)
    ap.add_argument("--cols", type=int, default=4)
    ap.add_argument("--rows", type=int, default=3)
    ap.add_argument("--tile-width", type=int, default=920)
    ap.add_argument("--palette", default="air", choices=sorted(PALETTE_SHEETS))
    ap.add_argument("--out", default=None)
    ap.add_argument("--save-stills", action="store_true",
                    help="also write each sampled 4K frame as a JPEG")
    ap.add_argument("--watermark", default=None)
    ap.add_argument("--watermark-meta", default=None)
    ap.add_argument("--no-watermark", action="store_true")
    args = ap.parse_args()

    if args.samples != args.cols * args.rows:
        ap.error("--samples must equal --cols * --rows for the grid")

    if args.out is None:
        args.out = str(REPO / "renders" / f"elemental_{args.palette}_8h"
                       / "contact_sheet.png")
    if args.no_watermark:
        wm, wm_meta = None, None
    else:
        default_wm = ("watermark_4k.png"
                      if args.palette in ("earth", "fire", "water")
                      else "watermark_4k_true_neutral.png")
        wm = Path(args.watermark) if args.watermark else ASSETS / default_wm
        wm_meta = (Path(args.watermark_meta) if args.watermark_meta
                   else wm.with_suffix(".json"))
    renderer = Renderer(3840, 2160, args.fps, args.seconds,
                        watermark=wm, watermark_meta=wm_meta, palette=args.palette)
    print(f"contact sheet: {args.samples} samples over {args.seconds:g}s, "
          f"palette={args.palette}", flush=True)

    stills_dir = Path(args.out).parent / "contact_frames"
    frames: list[Image.Image] = []
    times = [i * args.seconds / args.samples for i in range(args.samples)]
    for i, t in enumerate(times):
        index = int(round(t * args.fps)) % renderer.frames
        arr = renderer.frame(index)
        img = Image.fromarray((np.clip(arr, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8))
        frames.append(img)
        print(f"  sample {i + 1:02d}/{args.samples}  t={timecode(t)}  "
              f"mood={mood_label(t / args.seconds, PALETTE_SHEETS[args.palette]['moods'])}  "
              f"mean={arr.mean():.3f}", flush=True)
        if args.save_stills:
            stills_dir.mkdir(parents=True, exist_ok=True)
            img.save(stills_dir / f"{PALETTE_SHEETS[args.palette]['stills']}_"
                     f"{i + 1:02d}_{int(round(t)):04d}s.jpg", quality=92)

    build_sheet(frames, times, args.seconds, args.cols, args.rows,
                args.tile_width, Path(args.out), args.palette)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
