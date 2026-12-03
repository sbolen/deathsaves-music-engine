#!/usr/bin/env python3
"""Build the DeathSaves.rip watermark overlay (d20 + wordmark).

Colors are OpenColor gray-0/1/2:
  gray-0 #f8f9fa, gray-1 #f1f3f5, gray-2 #e9ecef
The d20 is rasterized once from the site SVG via QuickLook, then used as an
alpha mask and tinted. The wordmark uses the site's Sorts Mill Goudy woff2.
"""
from __future__ import annotations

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


def make(size: int, icon_h: int, text_px: int, gap: int, margin_x: int, margin_y: int) -> Image.Image:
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
    shadow_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    shadow_layer.putalpha(shadow.point(lambda v: int(v * 0.55)))
    canvas.alpha_composite(shadow_layer, (0, max(2, size // 260)))

    # Tint the d20 with gray-1 and the wordmark with gray-2.
    icon_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    icon_tint = Image.new("RGBA", icon.size, GRAY1 + (0,))
    icon_tint.putalpha(icon.point(lambda v: int(v * 0.92)))
    icon_layer.alpha_composite(icon_tint, (pad, icon_y))
    canvas.alpha_composite(icon_layer)

    text_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ImageDraw.Draw(text_layer).text(
        (text_x, text_y), TEXT, font=font, fill=GRAY2 + (235,)
    )
    canvas.alpha_composite(text_layer)

    return canvas, pad, lock_w, lock_h


def main() -> None:
    for label, h, icon_h, text_px, gap, mx, my in (
        ("4k", 2160, 112, 84, 28, 128, 112),
        ("1080p", 1080, 56, 42, 14, 64, 56),
    ):
        canvas, pad, lock_w, lock_h = make(h, icon_h, text_px, gap, mx, my)
        out = OUT / f"watermark_{label}.png"
        canvas.save(out)
        meta = {
            "pad": pad,
            "lock_w": lock_w,
            "lock_h": lock_h,
            "margin_x": mx,
            "margin_y": my,
            "canvas_w": canvas.width,
            "canvas_h": canvas.height,
            "gray_family": ["#f8f9fa", "#f1f3f5", "#e9ecef"],
        }
        (OUT / f"watermark_{label}.json").write_text(json.dumps(meta, indent=2) + "\n")
        print(
            f"{label}: {canvas.width}x{canvas.height} | lockup {lock_w}x{lock_h} "
            f"| pad {pad} | margin ({mx},{my}) -> {out}"
        )


if __name__ == "__main__":
    main()
