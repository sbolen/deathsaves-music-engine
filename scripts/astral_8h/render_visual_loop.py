#!/usr/bin/env python3
"""Generate a seamless 4K ambient-space visual loop.

The field is built from periodic FFT noise, so every layer tiles exactly. All
motions complete an integer number of tile traversals over the loop, which makes
the first and last frame identical at the seam. The result is encoded once, then
stream-copied for the long master.

Palettes: ``astral`` (the original blue/violet/rose field) and ``wildspace``
(yellow, yellow-green, green, blue-green, and blue highlights).

No external image assets: everything is procedural numpy/scipy.
"""
from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

# Texture sizes are powers of two for clean FFT synthesis.
NEB_W, NEB_H = 8192, 4096
STAR_W, STAR_H = 4096, 2560

# Colour palettes. The geometry, topology, and motion are identical; only the
# colour ramp changes. "astral" is the original blue/violet/rose field from the
# 8-hour master, reproduced with the same values so it stays bit-comparable.
PALETTES = {
    "astral": {
        "background": (0.0006, 0.0010, 0.0018),
        "nebula": {
            "deep": (0.004, 0.007, 0.022),
            "teal": (0.026, 0.130, 0.190),
            "alt": (0.115, 0.040, 0.180),
            "high": (0.200, 0.070, 0.150),
        },
        "ribbon": {
            "a": (0.038, 0.125, 0.170),
            "b": (0.070, 0.032, 0.110),
            "core": (0.025, 0.070, 0.095),
        },
        "star_tints": (
            (0.66, 0.76, 1.00),
            (0.86, 0.92, 1.00),
            (1.00, 0.94, 0.84),
            (1.00, 0.82, 0.92),
        ),
        "spike_tint": (1.00, 0.90, 0.95),
    },
    "wildspace": {
        # Wildspace: yellow, yellow-green, green, blue-green, and blue
        # highlights. The deep field stays near-black with a blue-green cast so
        # the brighter greens and golds read as bioluminescent ocean in space.
        "background": (0.0004, 0.0010, 0.0014),
        "nebula": {
            "deep": (0.002, 0.008, 0.015),
            "teal": (0.014, 0.122, 0.150),
            "alt": (0.120, 0.155, 0.025),
            "high": (0.255, 0.205, 0.055),
        },
        "ribbon": {
            "a": (0.020, 0.110, 0.140),
            "b": (0.075, 0.120, 0.030),
            "core": (0.015, 0.070, 0.090),
        },
        "star_tints": (
            (0.48, 0.72, 1.00),
            (0.62, 0.95, 0.92),
            (1.00, 0.98, 0.70),
            (0.75, 1.00, 0.78),
        ),
        "spike_tint": (0.98, 0.98, 0.75),
    },
}


def periodic_noise(shape: tuple[int, int], beta: float, seed: int) -> np.ndarray:
    """Periodic 1/f^beta noise via spectral synthesis.

    Because the field is built in the frequency domain on a periodic grid, it
    tiles seamlessly in both directions.
    """
    rng = np.random.default_rng(seed)
    white = rng.standard_normal(shape).astype(np.float32)
    spec = np.fft.rfft2(white)
    fy = np.fft.fftfreq(shape[0]).astype(np.float32)[:, None]
    fx = np.fft.rfftfreq(shape[1]).astype(np.float32)[None, :]
    f = np.sqrt(fx * fx + fy * fy)
    f[0, 0] = 1.0
    amp = f ** (-beta)
    amp[0, 0] = 0.0
    field = np.fft.irfft2(spec * amp, s=shape).astype(np.float32)
    field -= field.mean()
    std = float(field.std())
    if std > 0:
        field /= std
    return field


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def upscale_bilinear(a: np.ndarray, factor: int) -> np.ndarray:
    """Fast integer-factor bilinear upscale for an HxWxC float array.

    scipy.ndimage.zoom is correct but spends ~145 ms per 4x 1080p frame on
    coordinate mapping. This fixed-ratio version runs in ~18 ms.
    """
    h, w, _ = a.shape
    yi = np.arange(h * factor, dtype=np.float32)
    src = (yi + 0.5) / factor - 0.5
    y0 = np.clip(np.floor(src).astype(np.int32), 0, h - 1)
    y1 = np.clip(y0 + 1, 0, h - 1)
    fy = (src - y0).astype(np.float32)
    rows = a[y0] * (1.0 - fy)[:, None, None] + a[y1] * fy[:, None, None]

    xi = np.arange(w * factor, dtype=np.float32)
    src = (xi + 0.5) / factor - 0.5
    x0 = np.clip(np.floor(src).astype(np.int32), 0, w - 1)
    x1 = np.clip(x0 + 1, 0, w - 1)
    fx = (src - x0).astype(np.float32)
    return rows[:, x0] * (1.0 - fx)[None, :, None] + rows[:, x1] * fx[None, :, None]


def pad_wrap(tex: np.ndarray, pad_w: int, pad_h: int) -> np.ndarray:
    """Pad a tileable texture by wrapping, for cheap offset slicing."""
    h, w = tex.shape[:2]
    xpad = np.concatenate([tex, tex[:, :pad_w]], axis=1)
    return np.concatenate([xpad, xpad[:pad_h]], axis=0)


def make_nebula(palette: dict) -> np.ndarray:
    """Return an RGB float32 nebula texture in [0, ~0.35]."""
    n1 = periodic_noise((NEB_H, NEB_W), 3.1, 101)
    n2 = periodic_noise((NEB_H, NEB_W), 2.45, 202)
    n3 = periodic_noise((NEB_H, NEB_W), 3.5, 303)
    n4 = periodic_noise((NEB_H, NEB_W), 2.05, 606)

    cloud = np.clip(0.55 * n1 + 0.45 * n2, -3.0, 3.0)
    cloud = 1.0 / (1.0 + np.exp(-1.30 * (cloud - 0.10)))
    cloud = smoothstep(0.30, 0.94, cloud)

    # Thin, bright ridges read as wisps/filaments rather than a smooth wash.
    filament = 1.0 - np.exp(-np.abs(n4) * 1.35)
    cloud = np.clip(cloud * 0.88 + filament * 0.22, 0.0, 1.0)

    # A few soft periodic cores give the field somewhere bright to gather.
    yy = np.arange(NEB_H, dtype=np.float32)[:, None]
    xx = np.arange(NEB_W, dtype=np.float32)[None, :]
    cores = [
        (0.18, 0.35, 680.0, 0.42),
        (0.62, 0.58, 520.0, 0.34),
        (0.86, 0.22, 600.0, 0.30),
        (0.40, 0.82, 760.0, 0.26),
    ]
    for fx, fy, sig, amp in cores:
        cx, cy = fx * NEB_W, fy * NEB_H
        dx = np.abs(xx - cx)
        dx = np.minimum(dx, NEB_W - dx)
        dy = np.abs(yy - cy)
        dy = np.minimum(dy, NEB_H - dy)
        cores_field = amp * np.exp(-(dx * dx + dy * dy) / (2.0 * sig * sig))
        cloud += cores_field.astype(np.float32)
    cloud = np.clip(cloud, 0.0, 1.0)

    hue = 0.5 + 0.5 * n3
    deep = np.array(palette["nebula"]["deep"], dtype=np.float32)
    teal = np.array(palette["nebula"]["teal"], dtype=np.float32)
    alt = np.array(palette["nebula"]["alt"], dtype=np.float32)
    high = np.array(palette["nebula"]["high"], dtype=np.float32)

    vis = smoothstep(0.48, 0.92, cloud)
    col = deep + (teal - deep) * vis[..., None]
    w = np.clip((hue - 0.45) / 0.55, 0.0, 1.0) ** 1.5 * vis * 0.85
    col = col * (1.0 - w[..., None]) + alt * w[..., None]

    hi = np.clip((cloud - 0.66) / 0.34, 0.0, 1.0) ** 2.0
    hi *= np.clip((hue - 0.42) / 0.58, 0.0, 1.0)
    col += high * (hi * 0.45)[..., None]

    # Large-scale value variation keeps the cloud from looking uniform.
    bright = 0.70 + 0.38 * smoothstep(0.20, 0.90, cloud)
    col *= bright[..., None]
    return np.clip(col, 0.0, 1.0).astype(np.float32)


def make_stars(
    shape: tuple[int, int],
    count: int,
    sigma_core: float,
    sigma_glow: float,
    b_lo: float,
    b_hi: float,
    tint: tuple[float, float, float],
    seed: int,
) -> np.ndarray:
    rng = np.random.default_rng(seed)
    h, w = shape
    core = np.zeros(shape, dtype=np.float32)
    glow = np.zeros(shape, dtype=np.float32)

    ys = rng.integers(0, h, count)
    xs = rng.integers(0, w, count)
    u = rng.random(count).astype(np.float32)
    brightness = b_lo + (b_hi - b_lo) * (u ** 2.4)
    np.add.at(core, (ys, xs), brightness)
    np.add.at(glow, (ys, xs), brightness * 0.14)

    core = gaussian_filter(core, sigma_core, mode="wrap")
    glow = gaussian_filter(glow, sigma_glow, mode="wrap")
    lum = core + glow
    return (lum[..., None] * np.array(tint, dtype=np.float32)).astype(np.float32)


def make_spikes(shape: tuple[int, int], seed: int, scale: float = 1.0) -> np.ndarray:
    """A handful of four-point diffraction spikes on the brightest stars."""
    rng = np.random.default_rng(seed)
    h, w = shape
    field = np.zeros(shape, dtype=np.float32)
    for _ in range(9):
        y = int(rng.integers(0, h))
        x = int(rng.integers(0, w))
        strength = float(rng.uniform(0.35, 0.8))
        length = int(rng.integers(9, 20) * scale)
        for d in range(-length, length + 1):
            fall = math.exp(-abs(d) / (length * 0.42))
            field[(y + d) % h, x] += strength * fall
            field[y, (x + d) % w] += strength * fall
            field[(y - d) % h, x] += strength * fall * 0.7
    field = gaussian_filter(field, 0.55 * scale, mode="wrap")
    return field


def build_layers(pad_w: int, pad_h: int, palette: dict) -> dict:
    print("building nebula texture…", flush=True)
    t0 = time.time()
    neb = make_nebula(palette)
    print(f"  nebula {NEB_W}x{NEB_H} in {time.time()-t0:.1f}s", flush=True)

    print("building star layers…", flush=True)
    t0 = time.time()
    star_shapes = (STAR_H, STAR_W)
    tints = palette["star_tints"]
    layers = [
        {
            "tex": make_stars(star_shapes, 13800, 1.10, 3.8, 0.48, 1.80, tints[0], 401),
            "speed": (0.0, 0.0),
            "twinkle": 0.10,
        },
        {
            "tex": make_stars(star_shapes, 4220, 1.50, 5.6, 1.28, 3.40, tints[1], 402),
            "speed": (1.0, 0.0),
            "twinkle": 0.14,
        },
        {
            "tex": make_stars(star_shapes, 580, 2.0, 9.0, 2.80, 6.00, tints[2], 403),
            "speed": (2.0, 1.0),
            "twinkle": 0.18,
        },
        {
            "tex": make_stars(star_shapes, 31, 2.8, 15.0, 4.80, 8.00, tints[3], 404),
            "speed": (3.0, -1.0),
            "twinkle": 0.22,
        },
    ]
    spikes = make_spikes(star_shapes, 405, scale=2.0)
    layers[3]["tex"] = np.clip(
        layers[3]["tex"] + spikes[..., None] * np.array(palette["spike_tint"], np.float32) * 2.5,
        0.0,
        12.0,
    ).astype(np.float32)
    print(f"  stars in {time.time()-t0:.1f}s", flush=True)

    tw0 = periodic_noise((STAR_H, STAR_W), 3.6, 501)
    tw1 = periodic_noise((STAR_H, STAR_W), 4.1, 502)
    tw0 = 1.0 + 0.5 * np.tanh(tw0 * 0.7)
    tw1 = 1.0 + 0.5 * np.tanh(tw1 * 0.7)

    return {
        "nebula": pad_wrap(neb, pad_w, pad_h),
        "stars": [
            {
                **layer,
                "tex": pad_wrap(layer["tex"], pad_w, pad_h),
            }
            for layer in layers
        ],
        "twinkle": [
            (pad_wrap(tw0, pad_w, pad_h), 1, 0, 0.7),
            (pad_wrap(tw1, pad_w, pad_h), 2, 1, -0.4),
        ],
    }


class Renderer:
    def __init__(
        self,
        width: int,
        height: int,
        fps: int,
        seconds: float,
        watermark: Path | None = None,
        watermark_meta: Path | None = None,
        palette: str = "astral",
    ):
        self.w = width
        self.h = height
        self.fps = fps
        self.frames = int(round(seconds * fps))
        if palette not in PALETTES:
            raise ValueError(f"unknown palette {palette!r}")
        self.palette = PALETTES[palette]
        self.layer_sets = build_layers(width + 2, height + 2, self.palette)

        # Vignette and a static dither pattern (kills 8-bit banding in the
        # dark gradients without adding visible noise).
        yy = np.linspace(0.0, 1.0, height, dtype=np.float32)[:, None]
        xx = np.linspace(0.0, 1.0, width, dtype=np.float32)[None, :]
        r2 = ((xx - 0.5) * 1.06) ** 2 + ((yy - 0.5) * 0.94) ** 2
        self.vignette = np.clip(1.0 - 0.40 * r2, 0.45, 1.0).astype(np.float32)[..., None]

        rng = np.random.default_rng(909)
        dith = rng.uniform(-0.5, 0.5, (64, 64)).astype(np.float32) * (1.15 / 255.0)
        self.dither = np.tile(dith, (height // 64 + 1, width // 64 + 1))[:height, :width][..., None]

        # Low-resolution astral current coordinates.
        self.rw, self.rh = width // 4, height // 4
        self.ax = np.linspace(0.0, 1.0, self.rw, dtype=np.float32)[None, :]
        self.ay = np.linspace(0.0, 1.0, self.rh, dtype=np.float32)[:, None]

        # Permanent bottom-left watermark (d20 + wordmark).
        self.wm_rgb = None
        if watermark is not None:
            if watermark_meta is None:
                raise ValueError("watermark_meta is required with watermark")
            meta = json.loads(Path(watermark_meta).read_text())
            wm = Image.open(watermark).convert("RGBA")
            arr = np.asarray(wm, dtype=np.float32) / 255.0
            self.wm_rgb = np.ascontiguousarray(arr[..., :3])
            self.wm_a = np.ascontiguousarray(arr[..., 3:4])
            x0 = int(meta["margin_x"] - meta["pad"])
            y0 = int(height - meta["margin_y"] - meta["lock_h"] - meta["pad"])
            self.wm_pos = (x0, y0)
            if x0 < 0 or y0 < 0 or x0 + wm.width > width or y0 + wm.height > height:
                raise ValueError("watermark does not fit inside the frame")

    def frame(self, index: int) -> np.ndarray:
        phase = index / self.frames
        w, h = self.w, self.h

        # --- nebula: one full tile traverse per loop, both axes ---
        nx = (phase * NEB_W) % NEB_W
        ny = (phase * NEB_H) % NEB_H
        ix, iy = int(nx), int(ny)
        fx, fy = nx - ix, ny - iy
        neb = self.layer_sets["nebula"]
        a = neb[iy:iy + h, ix:ix + w]
        b = neb[iy:iy + h, ix + 1:ix + 1 + w]
        c = neb[iy + 1:iy + 1 + h, ix:ix + w]
        d = neb[iy + 1:iy + 1 + h, ix + 1:ix + 1 + w]
        frame = (a * (1.0 - fx) + b * fx) * (1.0 - fy) + (c * (1.0 - fx) + d * fx) * fy

        # --- stars: integer pixel offsets, wrap-safe padded slices ---
        for i, layer in enumerate(self.layer_sets["stars"]):
            tx = (phase * layer["speed"][0] * STAR_W) % STAR_W
            ty = (phase * layer["speed"][1] * STAR_H) % STAR_H
            sx, sy = int(tx), int(ty)
            stars = layer["tex"][sy:sy + h, sx:sx + w]

            tw_tex, tw_speed_x, tw_speed_y, tw_phase = self.layer_sets["twinkle"][i % 2]
            twx = int((phase * tw_speed_x * STAR_W + tw_phase * STAR_W) % STAR_W)
            twy = int((phase * tw_speed_y * STAR_H + tw_phase * 100) % STAR_H)
            tw = tw_tex[twy:twy + h, twx:twx + w]
            gain = 1.0 + layer["twinkle"] * (tw - 1.0)
            frame += stars * gain[..., None]

        # --- astral current: a broad luminous nebula river low in frame ---
        X = self.ax
        ph = 2.0 * math.pi * phase
        center = (
            0.715
            + 0.044 * np.sin(1.35 * X * 2.0 * math.pi + ph)
            + 0.023 * np.sin(2.70 * X * 2.0 * math.pi - 2.0 * ph + 1.25)
            + 0.012 * np.sin(5.10 * X * 2.0 * math.pi + 3.0 * ph + 0.4)
        )
        width = 0.080 + 0.022 * np.sin(2.10 * X * 2.0 * math.pi + ph + 0.8)
        d = (self.ay - center) / width
        band = np.exp(-0.5 * d * d)

        center2 = (
            0.835
            + 0.060 * np.sin(0.95 * X * 2.0 * math.pi - ph + 0.7)
            + 0.020 * np.sin(3.30 * X * 2.0 * math.pi + 2.0 * ph)
        )
        width2 = 0.105 + 0.025 * np.sin(1.40 * X * 2.0 * math.pi - ph)
        d2 = (self.ay - center2) / width2
        band2 = np.exp(-0.5 * d2 * d2)

        core = np.exp(-0.5 * (d / 0.50) ** 2) * 0.18
        palette = self.palette["ribbon"]
        ribbon = band[..., None] * np.array(palette["a"], np.float32)
        ribbon += band2[..., None] * np.array(palette["b"], np.float32)
        ribbon += core[..., None] * np.array(palette["core"], np.float32)

        # The current is already soft; a small low-res blur hides the 4x
        # nearest-neighbour blocks and is much cheaper than a full bilinear
        # upscale at 4K.
        ribbon = gaussian_filter(ribbon, sigma=(1.3, 1.3, 0))
        frame += ribbon.repeat(4, axis=0).repeat(4, axis=1)

        # --- cheap bloom on the brightest content ---
        small = frame[::4, ::4]
        bright = np.maximum(small - 0.075, 0.0)
        bloom_small = gaussian_filter(bright, sigma=(1.8, 1.8, 0))
        frame += bloom_small.repeat(4, axis=0).repeat(4, axis=1) * 0.55

        # --- grade, vignette, dither ---
        frame += np.array(self.palette["background"], np.float32)
        frame *= self.vignette
        frame += self.dither
        frame = np.clip(frame, 0.0, 1.0)

        if self.wm_rgb is not None:
            x0, y0 = self.wm_pos
            h, w = self.wm_a.shape[:2]
            region = frame[y0:y0 + h, x0:x0 + w]
            region *= (1.0 - self.wm_a)
            region += self.wm_rgb * self.wm_a

        return frame

    def frames_iter(self):
        for i in range(self.frames):
            yield self.frame(i)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seconds", type=float, default=600.0)
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--width", type=int, default=3840)
    ap.add_argument("--height", type=int, default=2160)
    ap.add_argument("--crf", type=int, default=16)
    ap.add_argument("--preset", default="slow")
    ap.add_argument("--out", required=True)
    ap.add_argument("--watermark", default=None,
                    help="RGBA watermark PNG, composited bottom-left")
    ap.add_argument("--watermark-meta", default=None,
                    help="JSON with pad/lockup/margin placement")
    ap.add_argument("--palette", default="astral", choices=sorted(PALETTES),
                    help="colour palette (geometry is identical)")
    ap.add_argument("--test-frames", type=int, default=0,
                    help="render only N frames (for timing)")
    args = ap.parse_args()

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    renderer = Renderer(
        args.width, args.height, args.fps, args.seconds,
        watermark=Path(args.watermark) if args.watermark else None,
        watermark_meta=Path(args.watermark_meta) if args.watermark_meta else None,
        palette=args.palette,
    )
    print(
        f"visual loop: {renderer.frames} frames @ {args.fps} fps, "
        f"{args.width}x{args.height}, {args.seconds:g}s, palette={args.palette}",
        flush=True,
    )

    cmd = [
        "ffmpeg", "-hide_banner", "-loglevel", "warning", "-y",
        "-f", "rawvideo", "-pix_fmt", "rgb24",
        "-s", f"{args.width}x{args.height}", "-r", str(args.fps),
        "-i", "pipe:0",
        "-an",
        "-vf", "scale=in_range=full:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv420p",
        "-colorspace", "bt709", "-color_primaries", "bt709",
        "-color_trc", "bt709", "-color_range", "tv",
        "-c:v", "libx264", "-preset", args.preset, "-crf", str(args.crf),
        "-pix_fmt", "yuv420p", "-profile:v", "high", "-level", "5.2",
        "-tune", "film",
        "-x264-params", "keyint=60:min-keyint=60:scenecut=0:ref=4:bframes=3:colorprim=bt709:transfer=bt709:colormatrix=bt709",
        "-movflags", "+faststart",
        str(out),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    started = time.time()
    n = args.test_frames or renderer.frames
    try:
        for i in range(n):
            frame = renderer.frame(i)
            proc.stdin.write((frame * 255.0 + 0.5).astype(np.uint8).tobytes())
            if (i + 1) % max(1, renderer.fps * 15) == 0 or i + 1 == n:
                elapsed = time.time() - started
                rate = (i + 1) / max(elapsed, 1e-9)
                eta = (n - i - 1) / max(rate, 1e-9)
                print(
                    f"  {i+1}/{n} frames | {rate:.1f} fps | "
                    f"{elapsed/60:.1f} min | eta {eta/60:.1f} min",
                    flush=True,
                )
    finally:
        proc.stdin.close()
        rc = proc.wait()
    if rc != 0:
        print(f"ffmpeg exited with {rc}", file=sys.stderr)
        return rc
    print(f"wrote {out} in {(time.time()-started)/60:.1f} min", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
