#!/usr/bin/env python3
"""Build the DeathSaves.rip watermark overlay (d20 + wordmark).

The default is the original light OpenColor gray family:
  gray-0 #f8f9fa, gray-1 #f1f3f5, gray-2 #e9ecef
Use --ink to build a solid-colour variant, e.g. the site's light-mode True
Neutral blue (#1864ab) for the Elemental Air video.

The d20 is rasterized once from the site SVG via QuickLook, then used as an
alpha mask and tinted. The wordmark uses the site's Sorts Mill Goudy woff2.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent / "assets"
QUICKLOOK_ICON = OUT / "d20-quicklook.png"
WOFF = ROOT / "site" / "fonts" / "sortsmillgoudy-regular.woff2"
TTF = OUT / "SortsMillGoudy-Regular.ttf"

GRAY0 = (248, 249, 250)
GRAY1 = (241, 243, 245)
GRAY2 = (233, 236, 239)

TEXT = "DeathSaves.rip"


def hex_rgb(value: str) -> tuple[int, int, int]:
    value = value.strip().lstrip("#")
    if len(value) != 6:
        raise argparse.ArgumentTypeError("colour must be a 6-digit hex value")
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def ensure_ttf() -> Path:
    if not TTF.exists():
        font = TTFont(str(WOFF))
        font.flavor = None
        font.save(str(TTF))
    return TTF


def icon_mask() -> Image.Image:
    """Return an L-mask of the d20, cropped to its ink."""
    lum = Image.open(QUICKLOOK_ICON).convert("L")
    mask = Image.fromarray(255 - np.asarray(lum, dtype=np.uint8))
    bbox = mask.point(lambda v: 255 if v > 8 else 0).getbbox()
    if bbox is None:
        raise RuntimeError("d20 icon mask is empty")
    return mask.crop(bbox)


def make(
    size: int,
    icon_h: int,
    text_px: int,
    gap: int,
    margin_x: int,
    margin_y: int,
    icon_rgb: tuple[int, int, int] = GRAY1,
    text_rgb: tuple[int, int, int] = GRAY2,
    shadow_rgb: tuple[int, int, int] = (0, 0, 0),
    shadow_alpha: float = 0.55,
) -> tuple[Image.Image, int, int, int]:
    """Render a transparent RGBA lockup with a soft shadow."""
    font = ImageFont.truetype(str(ensure_ttf()), text_px)

    icon = icon_mask()
    iw = max(1, round(icon.width * icon_h / icon.height))
    icon = icon.resize((iw, icon_h), Image.Resampling.LANCZOS)

    probe = ImageDraw.Draw(Image.new("RGBA", (1, 1)))
    tb = probe.textbbox((0, 0), TEXT, font=font)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    text_w = tw
    text_h = th

    lock_w = iw + gap + text_w
    lock_h = max(icon_h, text_h)

    pad = max(12, size // 120)
    canvas = Image.new("RGBA", (lock_w + pad * 2, lock_h + pad * 2), (0, 0, 0, 0))

    icon_y = pad + (lock_h - icon_h) // 2
    text_y = pad + (lock_h - text_h) // 2 - tb[1]
    text_x = pad + iw + gap

    # Build the lockup mask for the shadow.
    mask = Image.new("L", canvas.size, 0)
    mask.paste(icon, (pad, icon_y))
    text_mask = Image.new("L", canvas.size, 0)
    ImageDraw.Draw(text_mask).text((text_x, text_y), TEXT, font=font, fill=255)
    mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(text_mask)))

    shadow = mask.filter(ImageFilter.GaussianBlur(max(2, size // 180)))
    shadow_layer = Image.new("RGBA", canvas.size, shadow_rgb + (0,))
    shadow_layer.putalpha(shadow.point(lambda v: int(v * shadow_alpha)))
    canvas.alpha_composite(shadow_layer, (0, max(2, size // 260)))

    # Tint the d20 and the wordmark.
    icon_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    icon_tint = Image.new("RGBA", icon.size, icon_rgb + (0,))
    icon_tint.putalpha(icon.point(lambda v: int(v * 0.92)))
    icon_layer.alpha_composite(icon_tint, (pad, icon_y))
    canvas.alpha_composite(icon_layer)

    text_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ImageDraw.Draw(text_layer).text(
        (text_x, text_y), TEXT, font=font, fill=text_rgb + (235,)
    )
    canvas.alpha_composite(text_layer)

    return canvas, pad, lock_w, lock_h


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ink", type=hex_rgb, default=None,
                    help="solid colour for both the d20 and wordmark, e.g. 1864ab")
    ap.add_argument("--icon-ink", type=hex_rgb, default=None,
                    help="override the d20 colour")
    ap.add_argument("--text-ink", type=hex_rgb, default=None,
                    help="override the wordmark colour")
    ap.add_argument("--shadow", type=hex_rgb, default=None,
                    help="shadow colour (default black)")
    ap.add_argument("--shadow-alpha", type=float, default=None,
                    help="shadow opacity 0..1 (default 0.55)")
    ap.add_argument("--suffix", default="",
                    help="append to output names, e.g. _true_neutral")
    args = ap.parse_args()

    icon_rgb = args.icon_ink or args.ink or GRAY1
    text_rgb = args.text_ink or args.ink or GRAY2
    shadow_rgb = args.shadow if args.shadow is not None else (0, 0, 0)
    shadow_alpha = 0.55 if args.shadow_alpha is None else args.shadow_alpha

    for label, h, icon_h, text_px, gap, mx, my in (
        ("4k", 2160, 112, 84, 28, 128, 112),
        ("1080p", 1080, 56, 42, 14, 64, 56),
    ):
        canvas, pad, lock_w, lock_h = make(
            h, icon_h, text_px, gap, mx, my,
            icon_rgb=icon_rgb, text_rgb=text_rgb,
            shadow_rgb=shadow_rgb, shadow_alpha=shadow_alpha,
        )
        out = OUT / f"watermark_{label}{args.suffix}.png"
        canvas.save(out)
        meta = {
            "pad": pad,
            "lock_w": lock_w,
            "lock_h": lock_h,
            "margin_x": mx,
            "margin_y": my,
            "canvas_w": canvas.width,
            "canvas_h": canvas.height,
            "ink_icon": "#%02x%02x%02x" % icon_rgb,
            "ink_text": "#%02x%02x%02x" % text_rgb,
            "shadow": "#%02x%02x%02x" % shadow_rgb,
            "shadow_alpha": shadow_alpha,
            "gray_family": ["#f8f9fa", "#f1f3f5", "#e9ecef"],
        }
        (OUT / f"watermark_{label}{args.suffix}.json").write_text(
            json.dumps(meta, indent=2) + "\n"
        )
        print(
            f"{label}: {canvas.width}x{canvas.height} | lockup {lock_w}x{lock_h} "
            f"| pad {pad} | margin ({mx},{my}) -> {out}"
        )


if __name__ == "__main__":
    main()
