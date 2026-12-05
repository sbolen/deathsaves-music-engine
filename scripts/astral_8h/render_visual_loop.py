#!/usr/bin/env python3
"""Generate a seamless 4K ambient-space visual loop.

The field is built from periodic FFT noise, so every layer tiles exactly. All
motions complete an integer number of tile traversals over the loop, which makes
the first and last frame identical at the seam. The result is encoded once, then
stream-copied for the long master.

Palettes: ``astral`` (the original blue/violet/rose field), ``wildspace``
(yellow, yellow-green, green, blue-green, and blue highlights), and ``air``
(the Elemental Plane of Air: no stars, pale drifting cloud fields, and a slow
six-mood colour drift).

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
from scipy.ndimage import gaussian_filter, map_coordinates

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
    # Elemental Plane of Air. A light-mode palette rather than a recolour of the
    # dark nebula: the frame is a pale sky gradient with soft cloud fields, no
    # stars, and a slow cyclic drift through six airy moods. Every mood is a
    # (top, low, cloud, shadow, glow) colour set; `_blend_moods` walks them in a
    # smooth loop over the visual cycle.
    "air": {
        "mode": "light",
        "moods": [
            {  # dawn
                "top": (0.60, 0.74, 0.90),
                "low": (0.94, 0.93, 0.90),
                "cloud": (1.00, 0.98, 0.94),
                "shadow": (0.56, 0.64, 0.78),
                "glow": (1.00, 0.90, 0.76),
            },
            {  # morning
                "top": (0.56, 0.76, 0.94),
                "low": (0.90, 0.95, 0.98),
                "cloud": (0.99, 1.00, 1.00),
                "shadow": (0.53, 0.66, 0.82),
                "glow": (0.90, 0.96, 1.00),
            },
            {  # high noon
                "top": (0.50, 0.74, 0.96),
                "low": (0.84, 0.93, 0.99),
                "cloud": (1.00, 1.00, 1.00),
                "shadow": (0.50, 0.64, 0.82),
                "glow": (0.94, 0.99, 1.00),
            },
            {  # golden
                "top": (0.66, 0.79, 0.92),
                "low": (0.98, 0.94, 0.86),
                "cloud": (1.00, 0.98, 0.90),
                "shadow": (0.62, 0.67, 0.79),
                "glow": (1.00, 0.92, 0.78),
            },
            {  # rose
                "top": (0.70, 0.74, 0.92),
                "low": (0.97, 0.90, 0.90),
                "cloud": (1.00, 0.96, 0.96),
                "shadow": (0.64, 0.64, 0.80),
                "glow": (1.00, 0.88, 0.88),
            },
            {  # lavender
                "top": (0.66, 0.72, 0.93),
                "low": (0.92, 0.92, 0.99),
                "cloud": (0.98, 0.98, 1.00),
                "shadow": (0.60, 0.63, 0.84),
                "glow": (0.92, 0.90, 1.00),
            },
        ],
        "clouds": {
            # Speeds are whole texture traversals per loop. Non-integer speeds
            # jump at the 600 s seam even though the textures themselves tile.
            "far_speed": 1.0,
            "far_opacity": 0.40,
            "near_speed": 2.0,
            "near_opacity": 0.88,
        },
    },
    # Elemental Plane of Fire: a lava sea under an ash sky, with a distant
    # volcanic ridge, glowing crust plates, cracks, and rising embers.
    "fire": {
        "mode": "fire",
        "smoke_speed": 1.0,
        "lava_speed": 1.0,
        "crust_speed": 2.0,
        "moods": [
            {  # Ember
                "sky_top": (0.010, 0.003, 0.004),
                "sky_low": (0.160, 0.035, 0.012),
                "smoke": (0.045, 0.018, 0.015),
                "smoke_glow": (0.42, 0.11, 0.03),
                "rock": (0.030, 0.020, 0.018),
                "rock_glow": (0.16, 0.035, 0.010),
                "lava_deep": (0.30, 0.035, 0.006),
                "lava_mid": (0.95, 0.26, 0.020),
                "lava_core": (1.00, 0.72, 0.16),
                "ember": (1.00, 0.50, 0.10),
            },
            {  # Magma
                "sky_top": (0.012, 0.004, 0.003),
                "sky_low": (0.220, 0.060, 0.015),
                "smoke": (0.055, 0.022, 0.014),
                "smoke_glow": (0.55, 0.16, 0.04),
                "rock": (0.035, 0.022, 0.018),
                "rock_glow": (0.22, 0.050, 0.010),
                "lava_deep": (0.38, 0.050, 0.006),
                "lava_mid": (1.00, 0.38, 0.030),
                "lava_core": (1.00, 0.85, 0.26),
                "ember": (1.00, 0.62, 0.15),
            },
            {  # Furnace
                "sky_top": (0.014, 0.005, 0.003),
                "sky_low": (0.280, 0.085, 0.020),
                "smoke": (0.060, 0.026, 0.015),
                "smoke_glow": (0.65, 0.22, 0.05),
                "rock": (0.040, 0.026, 0.020),
                "rock_glow": (0.28, 0.065, 0.012),
                "lava_deep": (0.45, 0.070, 0.008),
                "lava_mid": (1.00, 0.50, 0.045),
                "lava_core": (1.00, 0.95, 0.55),
                "ember": (1.00, 0.75, 0.25),
            },
            {  # Ash
                "sky_top": (0.008, 0.004, 0.004),
                "sky_low": (0.100, 0.030, 0.015),
                "smoke": (0.035, 0.018, 0.017),
                "smoke_glow": (0.28, 0.08, 0.03),
                "rock": (0.025, 0.018, 0.017),
                "rock_glow": (0.12, 0.030, 0.010),
                "lava_deep": (0.22, 0.030, 0.006),
                "lava_mid": (0.75, 0.18, 0.020),
                "lava_core": (0.95, 0.55, 0.12),
                "ember": (0.95, 0.42, 0.10),
            },
        ],
    },
    # Elemental Plane of Earth, seen as a slow orbital pass over a blue-green
    # ocean world. The planet is a huge off-frame sphere; only the top cap is
    # visible, with a cyan atmosphere rim and darker space above. The surface
    # and clouds are periodic fields so the 600 s loop wraps.
    "earth": {
        "mode": "planet",
        "planet": {
            "center_x": 0.50,
            "center_y": 3.38,
            "radius": 3.00,
            "edge": 0.0025,
            "atmo_width": 0.010,
            "glow_width": 0.040,
        },
        "surface_speed": 1.0,
        "cloud_speed": 2.0,
        "moods": [
            {  # Atlantic
                "ocean_deep": (0.008, 0.030, 0.080),
                "ocean_mid": (0.012, 0.080, 0.160),
                "ocean_shallow": (0.020, 0.180, 0.220),
                "land_low": (0.025, 0.120, 0.055),
                "land_high": (0.070, 0.300, 0.100),
                "desert": (0.48, 0.37, 0.20),
                "mountain": (0.14, 0.16, 0.15),
                "snow": (0.52, 0.60, 0.64),
                "cloud": (0.78, 0.88, 0.94),
                "atmosphere": (0.16, 0.52, 0.82),
                "space_top": (0.003, 0.007, 0.018),
                "space_low": (0.008, 0.026, 0.055),
            },
            {  # Teal
                "ocean_deep": (0.006, 0.030, 0.080),
                "ocean_mid": (0.010, 0.090, 0.160),
                "ocean_shallow": (0.018, 0.200, 0.230),
                "land_low": (0.020, 0.130, 0.075),
                "land_high": (0.050, 0.280, 0.150),
                "desert": (0.45, 0.36, 0.20),
                "mountain": (0.13, 0.15, 0.15),
                "snow": (0.50, 0.58, 0.62),
                "cloud": (0.76, 0.92, 0.93),
                "atmosphere": (0.10, 0.62, 0.78),
                "space_top": (0.003, 0.008, 0.020),
                "space_low": (0.009, 0.030, 0.060),
            },
            {  # Emerald
                "ocean_deep": (0.006, 0.028, 0.070),
                "ocean_mid": (0.010, 0.080, 0.130),
                "ocean_shallow": (0.016, 0.180, 0.180),
                "land_low": (0.025, 0.150, 0.055),
                "land_high": (0.075, 0.330, 0.115),
                "desert": (0.50, 0.39, 0.21),
                "mountain": (0.15, 0.17, 0.15),
                "snow": (0.55, 0.62, 0.64),
                "cloud": (0.82, 0.94, 0.90),
                "atmosphere": (0.10, 0.68, 0.62),
                "space_top": (0.003, 0.008, 0.018),
                "space_low": (0.009, 0.030, 0.052),
            },
            {  # Blue-green
                "ocean_deep": (0.008, 0.030, 0.090),
                "ocean_mid": (0.012, 0.085, 0.180),
                "ocean_shallow": (0.020, 0.170, 0.240),
                "land_low": (0.030, 0.135, 0.085),
                "land_high": (0.065, 0.270, 0.150),
                "desert": (0.46, 0.37, 0.20),
                "mountain": (0.14, 0.16, 0.16),
                "snow": (0.53, 0.60, 0.66),
                "cloud": (0.78, 0.90, 0.98),
                "atmosphere": (0.14, 0.54, 0.92),
                "space_top": (0.003, 0.007, 0.020),
                "space_low": (0.008, 0.025, 0.060),
            },
        ],
    },
    # Elemental Plane of Water: a vast ocean under a drifting sky, with a low
    # moon and a shimmering moon path on the water.
    "water": {
        "mode": "water",
        "horizon": 0.44,
        "moon_x": 0.70,
        "moon_y": 0.20,
        "moon_r": 0.045,
        "cloud_speed": 1.0,
        "wave_speed": 1.0,
        "wave2_speed": 2.0,
        "moods": [
            {  # Deep blue
                "sky_top": (0.006, 0.020, 0.060),
                "sky_low": (0.080, 0.220, 0.360),
                "cloud": (0.58, 0.72, 0.82),
                "cloud_shadow": (0.14, 0.24, 0.36),
                "sea_deep": (0.002, 0.018, 0.055),
                "sea_mid": (0.006, 0.060, 0.140),
                "sea_light": (0.025, 0.160, 0.250),
                "foam": (0.72, 0.86, 0.92),
                "moon": (0.88, 0.94, 1.00),
                "moon_glow": (0.22, 0.48, 0.70),
            },
            {  # Teal
                "sky_top": (0.005, 0.025, 0.060),
                "sky_low": (0.070, 0.260, 0.340),
                "cloud": (0.55, 0.75, 0.78),
                "cloud_shadow": (0.12, 0.25, 0.33),
                "sea_deep": (0.002, 0.022, 0.055),
                "sea_mid": (0.005, 0.080, 0.135),
                "sea_light": (0.020, 0.190, 0.230),
                "foam": (0.70, 0.90, 0.88),
                "moon": (0.85, 0.96, 0.98),
                "moon_glow": (0.16, 0.52, 0.58),
            },
            {  # Aquamarine
                "sky_top": (0.006, 0.030, 0.070),
                "sky_low": (0.090, 0.290, 0.380),
                "cloud": (0.58, 0.78, 0.82),
                "cloud_shadow": (0.13, 0.27, 0.36),
                "sea_deep": (0.002, 0.025, 0.065),
                "sea_mid": (0.006, 0.090, 0.160),
                "sea_light": (0.025, 0.220, 0.260),
                "foam": (0.76, 0.94, 0.92),
                "moon": (0.90, 0.98, 1.00),
                "moon_glow": (0.18, 0.58, 0.68),
            },
            {  # Moonlit
                "sky_top": (0.004, 0.012, 0.040),
                "sky_low": (0.055, 0.130, 0.270),
                "cloud": (0.42, 0.52, 0.68),
                "cloud_shadow": (0.08, 0.14, 0.24),
                "sea_deep": (0.001, 0.010, 0.040),
                "sea_mid": (0.004, 0.040, 0.110),
                "sea_light": (0.018, 0.110, 0.220),
                "foam": (0.58, 0.70, 0.85),
                "moon": (0.92, 0.95, 1.00),
                "moon_glow": (0.30, 0.45, 0.72),
            },
        ],
    },
}


def periodic_noise(shape: tuple[int, int], beta: float, seed: int,
                   fx_weight: float = 1.0,
                   fy_weight: float = 1.0) -> np.ndarray:
    """Periodic 1/f^beta noise via spectral synthesis.

    Because the field is built in the frequency domain on a periodic grid, it
    tiles seamlessly in both directions. Raising `fx_weight` penalises
    horizontal frequency and stretches features along x (for cirrus streaks).
    """
    rng = np.random.default_rng(seed)
    white = rng.standard_normal(shape).astype(np.float32)
    spec = np.fft.rfft2(white)
    fy = np.fft.fftfreq(shape[0]).astype(np.float32)[:, None]
    fx = np.fft.rfftfreq(shape[1]).astype(np.float32)[None, :]
    f = np.sqrt((fx * fx_weight) ** 2 + (fy * fy_weight) ** 2)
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


def blend_moods(moods: list[dict], phase: float) -> dict[str, tuple[float, float, float]]:
    """Cyclically blend the colour moods at `phase` in [0, 1).

    One full walk through the mood list happens per visual loop, and the last
    mood blends back into the first, so phase 0 and phase 1 match exactly.
    """
    n = len(moods)
    u = (phase % 1.0) * n
    i = int(u) % n
    f = u - math.floor(u)
    # Smooth the key-to-key transition so the drift never has a linear seam.
    f = f * f * (3.0 - 2.0 * f)
    a, b = moods[i], moods[(i + 1) % n]
    return {
        key: tuple(a[key][c] * (1.0 - f) + b[key][c] * f for c in range(3))
        for key in a
    }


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


def _domain_warp(field: np.ndarray, wx: np.ndarray, wy: np.ndarray,
                 amount_x: float, amount_y: float) -> np.ndarray:
    """Warp a periodic field with a periodic displacement field."""
    h, w = field.shape
    yy = np.arange(h, dtype=np.float32)[:, None]
    xx = np.arange(w, dtype=np.float32)[None, :]
    cy = ((yy + wy * amount_y) % h).ravel()
    cx = ((xx + wx * amount_x) % w).ravel()
    out = map_coordinates(field, [cy, cx], order=1, mode="wrap")
    return out.reshape(h, w).astype(np.float32)


def make_air_density(
    shape: tuple[int, int],
    seed: int,
    beta_detail: float,
    beta_mass: float,
    beta_wisp: float,
    threshold: float,
    sharpness: float,
    wisp_amp: float,
    warp_frac: float,
    bandpass_frac: float,
) -> np.ndarray:
    """Return a single-channel cloud density field in [0, 1].

    Domain warping folds the base noise into swirled masses and billows instead
    of round blobs, then a fine octave and thin filaments break up the edges.
    A high-pass of `bandpass_frac` of the texture width removes the single
    giant cloud wall and leaves scattered cumulus. Everything is periodic, so
    the cloud layer tiles and drifts seamlessly.
    """
    h, w = shape
    mass = periodic_noise(shape, beta_mass, seed)
    wx = periodic_noise(shape, 2.20, seed + 10)
    wy = periodic_noise(shape, 2.20, seed + 11)
    mass = _domain_warp(mass, wx, wy, warp_frac * w, warp_frac * h)
    del wx, wy

    detail = periodic_noise(shape, beta_detail, seed + 1)
    fine = periodic_noise(shape, 1.95, seed + 2)
    field = 0.58 * mass + 0.29 * detail + 0.13 * fine
    del detail, fine
    if bandpass_frac > 0:
        field -= gaussian_filter(field, bandpass_frac * w, mode="wrap")
        std = float(field.std())
        if std > 0:
            field /= std
    field = np.clip(field, -3.0, 3.0)

    # A wide smoothstep keeps cloud edges feathered instead of plateaus.
    width = 1.4 / max(sharpness, 1e-3)
    dens = smoothstep(threshold - width, threshold + width, field)
    # Break up the coverage with a large-scale value variation.
    dens *= 0.68 + 0.32 * smoothstep(-1.6, 1.4, mass)
    del mass

    wisp = 1.0 - np.exp(-np.abs(periodic_noise(shape, beta_wisp, seed + 3)) * 1.8)
    dens = np.clip(dens * (1.0 - 0.34 * wisp) + wisp * wisp_amp, 0.0, 1.0)
    dens = gaussian_filter(dens, 4.0, mode="wrap")
    return dens.astype(np.float32)


def make_air_cirrus(shape: tuple[int, int], seed: int) -> np.ndarray:
    """Thin, horizontally stretched high-cloud streaks."""
    streak = periodic_noise(shape, 2.10, seed, fx_weight=4.2)
    breakup = periodic_noise(shape, 2.75, seed + 1)
    field = 0.76 * streak + 0.24 * breakup
    field -= gaussian_filter(field, 0.018 * shape[1], mode="wrap")
    std = float(field.std())
    if std > 0:
        field /= std
    dens = smoothstep(0.70, 1.70, field)
    veil = periodic_noise(shape, 3.20, seed + 2)
    dens *= 0.50 + 0.50 * smoothstep(-1.3, 1.1, veil)
    return np.clip(dens, 0.0, 1.0).astype(np.float32)


def make_air_shade(dens: np.ndarray, sigma: float = 45.0,
                   grad_scale: float = 150.0) -> np.ndarray:
    """Soft volume shading for a cloud density height field.

    Thicker cloud is brighter (more scattering), and light from above gives the
    tops a lift and the undersides a falloff. Precomputed once, then translated
    with the cloud layer, so the per-frame cost is just a texture sample.
    """
    smooth = gaussian_filter(dens, sigma, mode="wrap")
    gy, gx = np.gradient(smooth)
    shade = 0.30 + 0.55 * smooth + (0.30 * gx + gy) * grad_scale
    return np.clip(shade, 0.0, 1.0).astype(np.float32)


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


def build_air_layers(pad_w: int, pad_h: int, palette: dict) -> dict:
    """Build two periodic cloud-density layers for the light Air field."""
    shape = (NEB_H, NEB_W)
    print("building air cloud fields…", flush=True)
    t0 = time.time()
    far = make_air_density(
        shape, 1101,
        beta_detail=1.80, beta_mass=1.50, beta_wisp=4.10,
        threshold=0.40, sharpness=1.20, wisp_amp=0.10, warp_frac=0.035,
        bandpass_frac=0.0,
    )
    print(f"  far haze in {time.time()-t0:.1f}s", flush=True)
    t1 = time.time()
    mid = make_air_density(
        shape, 2202,
        beta_detail=2.30, beta_mass=1.50, beta_wisp=3.70,
        threshold=0.50, sharpness=1.20, wisp_amp=0.18, warp_frac=0.050,
        bandpass_frac=0.0,
    )
    print(f"  mid clouds in {time.time()-t1:.1f}s", flush=True)
    t2 = time.time()
    cirrus = make_air_cirrus(shape, 1301)
    print(f"  cirrus in {time.time()-t2:.1f}s", flush=True)

    far_shade = make_air_shade(far, sigma=30.0, grad_scale=100.0)
    mid_shade = make_air_shade(mid, sigma=45.0, grad_scale=150.0)
    cirrus_shade = make_air_shade(cirrus, sigma=25.0, grad_scale=45.0)

    specs = [
        {
            "dens": far, "shade": far_shade,
            "speed": palette["clouds"]["far_speed"], "opacity": 0.55,
            "shadow": 0.85, "tint": 0.10, "y_tiles": 1,
            "lit_lo": 0.25, "lit_hi": 0.82,
            "shadow_lo": 0.10, "shadow_hi": 0.52, "shadow_hi2": 0.90,
        },
        {
            "dens": mid, "shade": mid_shade,
            "speed": palette["clouds"]["near_speed"], "opacity": 0.70,
            "shadow": 0.95, "tint": 0.00, "y_tiles": 1,
        },
        {
            "dens": cirrus, "shade": cirrus_shade,
            "speed": 3.0, "opacity": 0.34,
            "shadow": 0.20, "tint": 0.06, "y_tiles": 1,
            "lit_lo": 0.45, "lit_hi": 0.95,
            "shadow_lo": 0.15, "shadow_hi": 0.55, "shadow_hi2": 0.90,
        },
    ]
    return [
        {
            "tex": pad_wrap(s["dens"], pad_w, pad_h),
            "shade": pad_wrap(s["shade"], pad_w, pad_h),
            "speed": s["speed"],
            "opacity": s["opacity"],
            "shadow": s["shadow"],
            "tint": s["tint"],
            "y_tiles": s["y_tiles"],
            "lit_lo": s.get("lit_lo", 0.52),
            "lit_hi": s.get("lit_hi", 0.97),
            "shadow_lo": s.get("shadow_lo", 0.20),
            "shadow_hi": s.get("shadow_hi", 0.62),
            "shadow_hi2": s.get("shadow_hi2", 0.96),
        }
        for s in specs
    ]


def make_earth_land(shape: tuple[int, int], seed: int) -> np.ndarray:
    """Return a continent/land coverage field in [0, 1]."""
    mass = periodic_noise(shape, 2.30, seed)
    wx = periodic_noise(shape, 2.10, seed + 10)
    wy = periodic_noise(shape, 2.10, seed + 11)
    mass = _domain_warp(mass, wx, wy, 0.045 * shape[1], 0.045 * shape[0])
    del wx, wy

    detail = periodic_noise(shape, 1.85, seed + 1)
    fine = periodic_noise(shape, 1.30, seed + 2)
    field = np.clip(0.64 * mass + 0.24 * detail + 0.12 * fine, -3.0, 3.0)
    del mass, detail, fine
    return smoothstep(-0.20, 1.20, field).astype(np.float32)


def make_earth_ocean(shape: tuple[int, int], seed: int) -> np.ndarray:
    """Return a broad ocean-depth variation field in [0, 1]."""
    a = periodic_noise(shape, 2.70, seed)
    b = periodic_noise(shape, 1.60, seed + 1)
    field = 0.70 * a + 0.30 * b
    return (0.5 + 0.5 * np.tanh(0.75 * field)).astype(np.float32)


def make_earth_detail(shape: tuple[int, int], seed: int) -> np.ndarray:
    """Fine surface detail used to break up ocean and land flatness."""
    a = periodic_noise(shape, 1.25, seed)
    b = periodic_noise(shape, 2.00, seed + 1)
    field = 0.60 * a + 0.40 * b
    return (0.5 + 0.5 * np.tanh(0.90 * field)).astype(np.float32)


def make_earth_desert(shape: tuple[int, int], seed: int) -> np.ndarray:
    """Sparse warm desert/arid climate patches in [0, 1]."""
    n = periodic_noise(shape, 2.40, seed)
    wx = periodic_noise(shape, 2.00, seed + 10)
    wy = periodic_noise(shape, 2.00, seed + 11)
    n = _domain_warp(n, wx, wy, 0.035 * shape[1], 0.035 * shape[0])
    return smoothstep(0.55, 1.40, n).astype(np.float32)


def make_earth_mountain(shape: tuple[int, int], seed: int) -> np.ndarray:
    """Ridged mountain-range field in [0, 1]."""
    n = periodic_noise(shape, 1.90, seed)
    ridge = 1.0 - np.clip(np.abs(n) / 2.5, 0.0, 1.0)
    fine = periodic_noise(shape, 1.20, seed + 1)
    field = 0.78 * ridge + 0.22 * (0.5 + 0.5 * np.tanh(fine))
    return smoothstep(0.82, 0.99, field).astype(np.float32)


def make_fire_lava(shape: tuple[int, int], seed: int) -> np.ndarray:
    """Molten flow field in [0, 1]."""
    n = periodic_noise(shape, 2.00, seed)
    wx = periodic_noise(shape, 2.10, seed + 10)
    wy = periodic_noise(shape, 2.10, seed + 11)
    n = _domain_warp(n, wx, wy, 0.050 * shape[1], 0.050 * shape[0])
    fine = periodic_noise(shape, 1.20, seed + 1)
    field = 0.76 * n + 0.24 * (0.5 + 0.5 * np.tanh(fine))
    return (0.5 + 0.5 * np.tanh(0.90 * field)).astype(np.float32)


def make_fire_crust(shape: tuple[int, int], seed: int) -> np.ndarray:
    """Dark cooled crust plates in [0, 1]."""
    n = periodic_noise(shape, 2.35, seed)
    wx = periodic_noise(shape, 2.00, seed + 10)
    wy = periodic_noise(shape, 2.00, seed + 11)
    n = _domain_warp(n, wx, wy, 0.040 * shape[1], 0.040 * shape[0])
    return smoothstep(0.62, 0.86, n).astype(np.float32)


def make_fire_cracks(shape: tuple[int, int], seed: int) -> np.ndarray:
    """Thin glowing crack field in [0, 1]."""
    n = periodic_noise(shape, 1.70, seed)
    ridge = 1.0 - np.clip(np.abs(n) / 2.5, 0.0, 1.0)
    fine = periodic_noise(shape, 1.10, seed + 1)
    field = 0.80 * ridge + 0.20 * (0.5 + 0.5 * np.tanh(fine))
    return smoothstep(0.72, 0.95, field).astype(np.float32)


def make_fire_flames(shape: tuple[int, int], seed: int) -> np.ndarray:
    """Vertical flame-tongue field in [0, 1]."""
    base = periodic_noise(
        shape, 1.65, seed, fx_weight=0.55, fy_weight=2.40
    )
    wx = periodic_noise(shape, 2.00, seed + 10)
    wy = periodic_noise(shape, 2.00, seed + 11)
    base = _domain_warp(base, wx, wy, 0.025 * shape[1], 0.015 * shape[0])
    detail = periodic_noise(
        shape, 1.25, seed + 1, fx_weight=0.75, fy_weight=1.80
    )
    field = 0.78 * base + 0.22 * detail
    flame = smoothstep(0.18, 1.10, field)
    cluster = periodic_noise(shape, 2.60, seed + 2)
    flame *= 0.55 + 0.45 * smoothstep(-1.2, 1.2, cluster)
    return np.clip(flame, 0.0, 1.0).astype(np.float32)


def make_flame_sprite(w: int = 256, h: int = 512, seed: int = 4420) -> np.ndarray:
    """A soft teardrop flame tongue, row 0 at the tip and last row at the base."""
    y = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    x = np.linspace(-1.0, 1.0, w, dtype=np.float32)[None, :]
    s = 1.0 - y  # 0 at the base, 1 at the tip
    width = 0.10 + 0.58 * (1.0 - s)
    wiggle = (
        0.11 * np.sin(2.0 * math.pi * (1.30 * s + 0.20))
        + 0.055 * np.sin(2.0 * math.pi * (2.70 * s + 0.70))
    ) * (s ** 0.75)
    xw = x - wiggle
    env = (
        np.exp(-(xw / width) ** 2)
        * (1.0 - s) ** 0.85
        * smoothstep(0.0, 0.06, s)
    )
    noise = periodic_noise((h, w), 1.60, seed)
    turb = 0.55 + 0.45 * (0.5 + 0.5 * np.tanh(noise * 0.9))
    core = (
        np.exp(-(xw / (width * 0.42)) ** 2)
        * (1.0 - s) ** 1.15
        * smoothstep(0.0, 0.08, s)
    )
    env = np.clip(env * turb + 0.65 * core, 0.0, 1.0)
    env = gaussian_filter(env, 1.2)
    peak = float(env.max())
    if peak > 0:
        env /= peak
    return env.astype(np.float32)


def build_fire_layers(pad_w: int, pad_h: int, palette: dict) -> dict:
    """Build lava, crust, crack, smoke, and ember layers."""
    shape = (NEB_H, NEB_W)
    print("building fire fields…", flush=True)
    t0 = time.time()
    lava = make_fire_lava(shape, 4401)
    crust = make_fire_crust(shape, 4402)
    cracks = make_fire_cracks(shape, 4403)
    rock_detail = make_earth_detail(shape, 4408)
    flames = make_fire_flames(shape, 4409)
    flames2 = make_fire_flames(shape, 4411)
    print(f"  lava/crust/cracks in {time.time()-t0:.1f}s", flush=True)
    t1 = time.time()
    smoke = make_air_density(
        shape, 4404,
        beta_detail=2.80, beta_mass=2.40, beta_wisp=3.80,
        threshold=0.35, sharpness=1.00, wisp_amp=0.15, warp_frac=0.040,
        bandpass_frac=0.0,
    )
    smoke_shade = make_air_shade(smoke, sigma=35.0, grad_scale=90.0)
    print(f"  smoke in {time.time()-t1:.1f}s", flush=True)

    ember1 = make_stars(
        (STAR_H, STAR_W), 2200, 1.0, 4.0, 0.30, 1.60,
        (1.00, 0.55, 0.15), 4405,
    ).mean(axis=2).astype(np.float32)
    ember2 = make_stars(
        (STAR_H, STAR_W), 480, 2.1, 12.0, 1.20, 4.00,
        (1.00, 0.82, 0.32), 4406,
    ).mean(axis=2).astype(np.float32)
    ash1 = make_stars(
        (STAR_H, STAR_W), 520, 1.6, 7.0, 0.12, 0.55,
        (0.82, 0.45, 0.22), 4407,
    ).mean(axis=2).astype(np.float32)
    ash2 = make_stars(
        (STAR_H, STAR_W), 140, 2.6, 12.0, 0.30, 0.90,
        (0.95, 0.55, 0.28), 4410,
    ).mean(axis=2).astype(np.float32)

    return {
        "lava": pad_wrap(lava, pad_w, pad_h),
        "crust": pad_wrap(crust, pad_w, pad_h),
        "cracks": pad_wrap(cracks, pad_w, pad_h),
        "rock_detail": pad_wrap(rock_detail, pad_w, pad_h),
        "flames": pad_wrap(flames, pad_w, pad_h),
        "flames2": pad_wrap(flames2, pad_w, pad_h),
        "smoke": pad_wrap(smoke, pad_w, pad_h),
        "smoke_shade": pad_wrap(smoke_shade, pad_w, pad_h),
        "ember1": pad_wrap(ember1, pad_w, pad_h),
        "ember2": pad_wrap(ember2, pad_w, pad_h),
        "ash1": pad_wrap(ash1, pad_w, pad_h),
        "ash2": pad_wrap(ash2, pad_w, pad_h),
    }


def make_water_waves(shape: tuple[int, int], seed: int) -> np.ndarray:
    """Long horizontal swell/wave field in [0, 1]."""
    base = periodic_noise(
        shape, 1.70, seed, fx_weight=2.20, fy_weight=0.55
    )
    wx = periodic_noise(shape, 2.00, seed + 10)
    wy = periodic_noise(shape, 2.00, seed + 11)
    base = _domain_warp(base, wx, wy, 0.035 * shape[1], 0.020 * shape[0])
    detail = periodic_noise(
        shape, 1.15, seed + 1, fx_weight=1.80, fy_weight=0.75
    )
    field = 0.78 * base + 0.22 * detail
    return (0.5 + 0.5 * np.tanh(0.90 * field)).astype(np.float32)


def build_water_layers(pad_w: int, pad_h: int, palette: dict) -> dict:
    """Build ocean swell, cloud, and shading layers."""
    shape = (NEB_H, NEB_W)
    print("building water fields…", flush=True)
    t0 = time.time()
    waves = make_water_waves(shape, 5501)
    waves2 = make_water_waves(shape, 5502)
    wave_shade = make_air_shade(waves, sigma=8.0, grad_scale=110.0)
    print(f"  waves in {time.time()-t0:.1f}s", flush=True)
    t1 = time.time()
    cloud = make_air_density(
        shape, 5503,
        beta_detail=2.80, beta_mass=2.50, beta_wisp=3.80,
        threshold=0.55, sharpness=1.15, wisp_amp=0.15, warp_frac=0.040,
        bandpass_frac=0.0,
    )
    cloud_shade = make_air_shade(cloud, sigma=40.0, grad_scale=70.0)
    print(f"  clouds in {time.time()-t1:.1f}s", flush=True)
    stars = make_stars(
        (STAR_H, STAR_W), 3000, 1.0, 3.5, 0.15, 0.90,
        (0.72, 0.86, 1.00), 5504,
    )
    return {
        "waves": pad_wrap(waves, pad_w, pad_h),
        "waves2": pad_wrap(waves2, pad_w, pad_h),
        "wave_shade": pad_wrap(wave_shade, pad_w, pad_h),
        "cloud": pad_wrap(cloud, pad_w, pad_h),
        "cloud_shade": pad_wrap(cloud_shade, pad_w, pad_h),
        "stars": stars,
    }


def build_earth_layers(pad_w: int, pad_h: int, palette: dict) -> dict:
    """Build the periodic surface, cloud, and star layers for the planet."""
    shape = (NEB_H, NEB_W)
    print("building earth surface fields…", flush=True)
    t0 = time.time()
    land = make_earth_land(shape, 3401)
    print(f"  land in {time.time()-t0:.1f}s", flush=True)
    t1 = time.time()
    ocean = make_earth_ocean(shape, 3402)
    detail = make_earth_detail(shape, 3403)
    desert = make_earth_desert(shape, 3406)
    mountain = make_earth_mountain(shape, 3407)
    print(f"  ocean/detail/desert/mountain in {time.time()-t1:.1f}s", flush=True)
    t2 = time.time()
    cloud = make_air_density(
        shape, 5404,
        beta_detail=2.20, beta_mass=1.70, beta_wisp=3.80,
        threshold=0.75, sharpness=1.40, wisp_amp=0.14, warp_frac=0.045,
        bandpass_frac=0.0,
    )
    cloud_shade = make_air_shade(cloud, sigma=20.0, grad_scale=80.0)
    print(f"  clouds in {time.time()-t2:.1f}s", flush=True)

    stars = make_stars(
        (STAR_H, STAR_W), 3200, 1.0, 3.6, 0.28, 1.10,
        (0.72, 0.86, 1.00), 3405,
    )
    return {
        "land": pad_wrap(land, pad_w, pad_h),
        "ocean": pad_wrap(ocean, pad_w, pad_h),
        "detail": pad_wrap(detail, pad_w, pad_h),
        "desert": pad_wrap(desert, pad_w, pad_h),
        "mountain": pad_wrap(mountain, pad_w, pad_h),
        "cloud": pad_wrap(cloud, pad_w, pad_h),
        "cloud_shade": pad_wrap(cloud_shade, pad_w, pad_h),
        "stars": stars,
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
        self.mode = self.palette.get("mode", "dark")
        self.light = self.mode == "light"
        if self.mode == "light":
            self.layer_sets = {
                "air": build_air_layers(width + 2, height + 2, self.palette)
            }
        elif self.mode == "planet":
            self.layer_sets = build_earth_layers(width + 2, height + 2, self.palette)
        elif self.mode == "fire":
            self.layer_sets = build_fire_layers(width + 2, height + 2, self.palette)
        elif self.mode == "water":
            self.layer_sets = build_water_layers(width + 2, height + 2, self.palette)
        else:
            self.layer_sets = build_layers(width + 2, height + 2, self.palette)

        # Vignette and a static dither pattern (kills 8-bit banding in the
        # dark gradients without adding visible noise).
        yy = np.linspace(0.0, 1.0, height, dtype=np.float32)[:, None]
        xx = np.linspace(0.0, 1.0, width, dtype=np.float32)[None, :]
        r2 = ((xx - 0.5) * 1.06) ** 2 + ((yy - 0.5) * 0.94) ** 2
        t = np.linspace(0.0, 1.0, height, dtype=np.float32)[:, None]
        if self.light:
            self.vignette = np.clip(1.0 - 0.16 * r2, 0.72, 1.0).astype(np.float32)[..., None]
            # Top-to-bottom sky gradient coordinate (0 at top, 1 at bottom).
            self.sky_t = (t ** 1.22).astype(np.float32)
        elif self.mode == "planet":
            self.vignette = np.clip(1.0 - 0.20 * r2, 0.64, 1.0).astype(np.float32)[..., None]
            self.sky_t = (t ** 0.90).astype(np.float32)
        elif self.mode == "fire":
            self.vignette = np.clip(1.0 - 0.34 * r2, 0.46, 1.0).astype(np.float32)[..., None]
            self.sky_t = None
        elif self.mode == "water":
            self.vignette = np.clip(1.0 - 0.28 * r2, 0.52, 1.0).astype(np.float32)[..., None]
            self.sky_t = None
        else:
            self.vignette = np.clip(1.0 - 0.40 * r2, 0.45, 1.0).astype(np.float32)[..., None]
            self.sky_t = None

        rng = np.random.default_rng(909)
        dith = rng.uniform(-0.5, 0.5, (64, 64)).astype(np.float32) * (
            1.35 if self.light else 1.15
        ) / 255.0
        self.dither = np.tile(dith, (height // 64 + 1, width // 64 + 1))[:height, :width][..., None]

        # Static planet geometry: a huge off-frame sphere with a soft limb,
        # atmosphere band, and upper-left daylight falloff.
        if self.mode == "planet":
            pp = self.palette["planet"]
            px = np.arange(width, dtype=np.float32)[None, :]
            py = np.arange(height, dtype=np.float32)[:, None]
            cx = pp["center_x"] * width
            cy = pp["center_y"] * height
            radius = pp["radius"] * height
            r = np.sqrt((px - cx) ** 2 + (py - cy) ** 2)
            edge = pp["edge"] * height
            self.planet_mask = (1.0 - smoothstep(radius - edge, radius + edge, r))[..., None]
            self.atmo_glow = np.exp(
                -0.5 * ((r - radius) / (pp["atmo_width"] * height)) ** 2
            ).astype(np.float32)[..., None]
            self.atmo_outer = np.exp(
                -0.5 * ((r - radius) / (pp["glow_width"] * height)) ** 2
            ).astype(np.float32)[..., None]
            self.atmo_haze = np.exp(
                -0.5 * ((r - radius) / (0.10 * height)) ** 2
            ).astype(np.float32)[..., None]
            self.limb_line = np.exp(
                -0.5 * ((r - radius) / (0.0016 * height)) ** 2
            ).astype(np.float32)[..., None]
            u = px / width
            v = py / height
            falloff = smoothstep(0.10, 1.10, 0.55 * u + 0.55 * v)
            self.planet_light = (0.65 + 0.35 * (1.0 - falloff)).astype(np.float32)[..., None]
            self.stars_frame = self.layer_sets["stars"][:height, :width]

        # Static fire silhouette: a low ridge with one volcano cone, the
        # glowing rim, and the ground heat gradient.
        if self.mode == "fire":
            x = np.linspace(0.0, 1.0, width, dtype=np.float32)
            ridge = (
                0.600
                + 0.018 * np.sin(2.0 * math.pi * 2.0 * x + 0.3)
                + 0.010 * np.sin(2.0 * math.pi * 5.0 * x + 1.7)
                + 0.006 * np.sin(2.0 * math.pi * 9.0 * x + 0.2)
            )
            cx = 0.72
            cone = np.clip(1.0 - np.abs(x - cx) / 0.18, 0.0, 1.0) ** 1.6
            ridge -= 0.22 * cone
            ridge += 0.018 * np.exp(-0.5 * ((x - cx) / 0.012) ** 2)
            yy = np.arange(height, dtype=np.float32)[:, None] / height
            ridge = ridge[None, :]
            self.fire_ground = smoothstep(ridge - 0.0015, ridge + 0.0015, yy)[..., None]
            self.fire_rim = np.exp(-0.5 * ((yy - ridge) / 0.0035) ** 2)[..., None]
            volcano = np.exp(-0.5 * ((x - cx) / 0.11) ** 2)[None, :]
            self.fire_glow = (
                np.exp(-0.5 * ((yy - ridge) / 0.06) ** 2)
                * (0.45 + 0.55 * volcano)
            )[..., None]
            flame_band = np.exp(
                -0.5 * ((yy - (ridge - 0.06)) / 0.22) ** 2
            )
            self.fire_flame_mask = (
                flame_band * (0.35 + 0.65 * volcano)
            )[..., None]
            self.fire_heat = (
                0.25 + 0.75 * smoothstep(0.55, 1.0, yy)
            )[..., None]
            self.fire_sky_t = (np.clip(yy / 0.66, 0.0, 1.0) ** 1.15)[..., None]
            self.ember_fade = np.clip(1.70 * yy - 0.25, 0.0, 1.0)[..., None]
            self.fire_ridge = ridge[0].copy()
            self.fire_sprites = self._build_fire_sprites()

        # Static water composition: horizon, moon, and moon path.
        if self.mode == "water":
            pp = self.palette
            px = np.arange(width, dtype=np.float32)[None, :]
            py = np.arange(height, dtype=np.float32)[:, None]
            x = px / width
            y = py / height
            hz = pp["horizon"]
            self.water_sea = smoothstep(hz - 0.040, hz + 0.040, y)[..., None]
            self.water_sky_t = (np.clip(y / hz, 0.0, 1.0) ** 1.10)[..., None]
            self.water_haze = np.exp(-0.5 * ((y - hz) / 0.070) ** 2)[..., None]
            mx = pp["moon_x"] * width
            my = pp["moon_y"] * height
            mr = pp["moon_r"] * height
            dx = (px - mx) / mr
            dy = (py - my) / mr
            d2 = dx * dx + dy * dy
            self.water_moon = np.exp(-0.5 * d2 * 2.2)[..., None]
            self.water_moon_glow = np.exp(-0.5 * d2 * 0.20)[..., None]
            sea_y = np.clip(y - hz, 0.0, None)
            width_path = 0.018 + 0.10 * sea_y
            dxp = (x - pp["moon_x"]) / width_path
            self.water_path = (
                np.exp(-0.5 * dxp * dxp) * np.exp(-sea_y / 0.32)
            )[..., None]
            self.water_stars = self.layer_sets["stars"][:height, :width]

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

    def _sample_density(self, tex: np.ndarray, x: float, y: float) -> np.ndarray:
        """Bilinearly sample a padded single-channel texture at (x, y)."""
        h, w = self.h, self.w
        ix, iy = int(x), int(y)
        fx, fy = x - ix, y - iy
        a = tex[iy:iy + h, ix:ix + w]
        b = tex[iy:iy + h, ix + 1:ix + 1 + w]
        c = tex[iy + 1:iy + 1 + h, ix:ix + w]
        d = tex[iy + 1:iy + 1 + h, ix + 1:ix + 1 + w]
        return (a * (1.0 - fx) + b * fx) * (1.0 - fy) + (c * (1.0 - fx) + d * fx) * fy

    @staticmethod
    def _cloud_layer(frame: np.ndarray, dens: np.ndarray, shade: np.ndarray,
                     mood: dict, opacity: float, shadow_strength: float,
                     lit_lo: float = 0.52, lit_hi: float = 0.97,
                     shadow_lo: float = 0.20, shadow_hi: float = 0.62,
                     shadow_hi2: float = 0.96) -> np.ndarray:
        # Mid-density billows are shaded; the densest cores are lit cloud. The
        # precomputed shade field gives the forms a light direction. Background
        # layers pass lower thresholds so their finer texture still registers.
        shadow = (smoothstep(shadow_lo, shadow_hi, dens)
                  * (1.0 - smoothstep(shadow_hi, shadow_hi2, dens)))
        lit = smoothstep(lit_lo, lit_hi, dens)

        a_s = (shadow * shadow_strength * opacity
               * (0.10 + 0.34 * (1.0 - shade)))[..., None]
        frame *= (1.0 - a_s)
        frame += np.array(mood["shadow"], np.float32) * a_s

        a_l = (lit * opacity * (0.52 + 0.48 * shade))[..., None]
        frame *= (1.0 - a_l)
        frame += np.array(mood["cloud"], np.float32) * a_l
        return frame

    def _build_fire_sprites(self) -> list[dict]:
        rng = np.random.default_rng(4422)
        variants = [make_flame_sprite(seed=4420 + i) for i in range(4)]
        specs = []
        for i in range(20):
            cluster = i < 7
            cx = rng.uniform(0.58, 0.86) if cluster else rng.uniform(0.03, 0.97)
            hf = rng.uniform(0.06, 0.18) * (1.25 if cluster else 1.0)
            wf = rng.uniform(0.025, 0.065)
            amp = rng.uniform(0.35, 0.90) * (1.15 if cluster else 1.0)
            speed = int(rng.integers(1, 3))
            phase = float(rng.uniform(0.0, 2.0 * math.pi))
            variant = int(rng.integers(0, len(variants)))
            specs.append((cx, hf, wf, amp, speed, phase, variant))

        out = []
        for cx, hf, wf, amp, speed, phase, variant in specs:
            base = variants[variant]
            hpx = max(8, int(hf * self.h))
            wpx = max(6, int(wf * self.w))
            img = Image.fromarray((base * 255.0).astype(np.uint8)).resize(
                (wpx, hpx), Image.Resampling.BILINEAR
            )
            arr = np.ascontiguousarray(
                np.asarray(img, dtype=np.float32) / 255.0
            )
            ridge_px = float(self.fire_ridge[int(cx * self.w)]) * self.h
            x0 = int(cx * self.w - wpx * 0.5)
            y0 = int(ridge_px - hpx)
            x1, y1 = x0 + wpx, y0 + hpx
            sx0, sy0 = max(0, -x0), max(0, -y0)
            x0, y0 = max(0, x0), max(0, y0)
            x1, y1 = min(self.w, x1), min(self.h, y1)
            if x1 <= x0 or y1 <= y0:
                continue
            out.append({
                "x0": x0, "y0": y0,
                "sprite": arr[sy0:sy0 + (y1 - y0), sx0:sx0 + (x1 - x0)],
                "amp": amp, "speed": speed, "phase": phase,
            })
        return out

    def _frame_water(self, index: int) -> np.ndarray:
        """Vast ocean: sky, moon, clouds, swells, whitecaps, moon path."""
        phase = index / self.frames
        mood = blend_moods(self.palette["moods"], phase)
        h, w = self.h, self.w
        layers = self.layer_sets

        sky_top = np.array(mood["sky_top"], np.float32)
        sky_low = np.array(mood["sky_low"], np.float32)
        cloud_col = np.array(mood["cloud"], np.float32)
        cloud_shadow = np.array(mood["cloud_shadow"], np.float32)
        sea_deep = np.array(mood["sea_deep"], np.float32)
        sea_mid = np.array(mood["sea_mid"], np.float32)
        sea_light = np.array(mood["sea_light"], np.float32)
        foam_col = np.array(mood["foam"], np.float32)
        moon_col = np.array(mood["moon"], np.float32)
        moon_glow = np.array(mood["moon_glow"], np.float32)

        sky = np.broadcast_to(
            sky_top + (sky_low - sky_top) * self.water_sky_t, (h, w, 3)
        ).astype(np.float32)
        sky += moon_col * self.water_moon * 0.90
        sky += moon_glow * self.water_moon_glow * 0.35
        sky += self.water_stars * 0.55

        cx = (phase * self.palette["cloud_speed"] * NEB_W) % NEB_W
        cy = 0.32 * NEB_H
        cloud = self._sample_density(layers["cloud"], cx, cy)
        cloud2 = self._sample_density(
            layers["cloud"], (cx + 0.37 * NEB_W) % NEB_W, 0.58 * NEB_H
        )
        cloud = np.maximum(cloud, 0.75 * cloud2)
        cloud_sh = self._sample_density(layers["cloud_shade"], cx, cy)
        cloud_tint = cloud_shadow + (cloud_col - cloud_shadow) * cloud_sh[..., None]
        cloud_a = smoothstep(0.25, 0.80, cloud) * 0.72
        sky = sky * (1.0 - cloud_a)[..., None] + cloud_tint * cloud_a[..., None]
        sky = sky * 1.18 + 0.004
        sky += self.water_stars * (1.0 - cloud_a[..., None] * 0.85) * 0.70
        haze = self.water_haze * (0.55 + 0.45 * cloud)[..., None]

        wx = (phase * self.palette["wave_speed"] * NEB_W) % NEB_W
        wy = (-phase * self.palette["wave_speed"] * NEB_H) % NEB_H
        wave1 = self._sample_density(layers["waves"], wx, wy)
        shade = self._sample_density(layers["wave_shade"], wx, wy)
        wx2 = (phase * self.palette["wave2_speed"] * NEB_W) % NEB_W
        wy2 = (-phase * self.palette["wave2_speed"] * NEB_H) % NEB_H
        wave2 = self._sample_density(layers["waves2"], wx2, wy2)
        wave = 0.72 * wave1 + 0.28 * wave2

        sea = sea_deep + (sea_mid - sea_deep) * smoothstep(
            0.12, 0.80, wave
        )[..., None]
        sea = sea + (sea_light - sea) * (
            smoothstep(0.60, 0.95, wave)[..., None] * 0.80
        )
        sea *= (0.78 + 0.42 * shade)[..., None]
        sea *= 1.35

        foam = smoothstep(0.85, 0.98, wave) * smoothstep(0.45, 0.80, shade)
        sea += foam_col * (foam[..., None] * 0.35)

        path = self.water_path * smoothstep(0.55, 0.82, wave)[..., None]
        path *= (0.35 + 0.75 * shade)[..., None]
        sea += moon_col * path * 0.95
        sea += moon_col * self.water_path * 0.12
        sea += moon_col * self.water_path * foam[..., None] * 0.80

        sea = sea * (1.0 - haze * 0.80) + (sky_low * haze * 0.80)
        frame = sky * (1.0 - self.water_sea) + sea * self.water_sea
        frame += sky_low * haze * 0.10

        frame *= self.vignette
        frame += self.dither
        frame = np.clip(frame, 0.0, 1.0)
        return self._apply_watermark(frame)

    def _frame_fire(self, index: int) -> np.ndarray:
        """Fire plane: ash sky, lava sea, crust, cracks, volcanic rim, embers."""
        phase = index / self.frames
        mood = blend_moods(self.palette["moods"], phase)
        h, w = self.h, self.w
        layers = self.layer_sets

        sky_top = np.array(mood["sky_top"], np.float32)
        sky_low = np.array(mood["sky_low"], np.float32)
        smoke_col = np.array(mood["smoke"], np.float32)
        smoke_glow = np.array(mood["smoke_glow"], np.float32)
        rock = np.array(mood["rock"], np.float32)
        rock_glow = np.array(mood["rock_glow"], np.float32)
        lava_deep = np.array(mood["lava_deep"], np.float32)
        lava_mid = np.array(mood["lava_mid"], np.float32)
        lava_core = np.array(mood["lava_core"], np.float32)
        ember = np.array(mood["ember"], np.float32)

        sky = np.broadcast_to(
            sky_top + (sky_low - sky_top) * self.fire_sky_t, (h, w, 3)
        ).astype(np.float32)

        # Ash/smoke layer, warmer near the horizon.
        sx = (phase * self.palette["smoke_speed"] * NEB_W) % NEB_W
        sy = 0.32 * NEB_H
        smoke = self._sample_density(layers["smoke"], sx, sy)
        smoke_shade = self._sample_density(layers["smoke_shade"], sx, sy)
        smoke_tint = smoke_col + (smoke_glow - smoke_col) * (
            0.18 + 0.82 * self.fire_sky_t
        )
        smoke_alpha = smoothstep(0.25, 0.80, smoke) * 0.88
        smoke_alpha *= 0.72 + 0.28 * smoke_shade
        sky = sky * (1.0 - smoke_alpha)[..., None] + smoke_tint * smoke_alpha[..., None]

        lx = (phase * self.palette["lava_speed"] * NEB_W) % NEB_W
        cx = (phase * self.palette["crust_speed"] * NEB_W) % NEB_W
        lava = self._sample_density(layers["lava"], lx, 0.0)
        crust = self._sample_density(layers["crust"], cx, 0.0)
        cracks = self._sample_density(layers["cracks"], cx, 0.0)
        rock_detail = self._sample_density(layers["rock_detail"], cx, 0.0)

        heat = np.clip(self.fire_heat * (0.55 + 0.55 * lava)[..., None], 0.0, 1.0)
        lava_col = lava_deep + (lava_mid - lava_deep) * smoothstep(0.08, 0.65, heat)
        core = smoothstep(0.58, 0.97, heat) ** 1.5
        lava_col = lava_col * (1.0 - core) + lava_core * core

        # Dark cooled crust plates; their edges stay molten. The plates pick
        # up a little heat from below so they never read as flat black.
        rock_col = (
            rock
            + rock_glow * (0.60 + 0.80 * self.fire_heat)
            + lava_mid * 0.08 * self.fire_heat
        )
        rock_col = rock_col * (0.70 + 0.50 * rock_detail)[..., None]
        rock_col += rock_glow * (0.22 * rock_detail)[..., None]
        crust_mask = (
            smoothstep(0.55, 0.78, crust)[..., None] * self.fire_ground * 0.85
        )
        lava_col = lava_col * (1.0 - crust_mask) + rock_col * crust_mask
        crust_edge = (
            smoothstep(0.40, 0.55, crust)
            * (1.0 - smoothstep(0.55, 0.70, crust))
        )
        lava_col += lava_core * (crust_edge[..., None] * self.fire_ground) * 0.85

        # Thin glowing cracks in the rock.
        crack_mask = smoothstep(0.65, 0.85, cracks)[..., None] * self.fire_ground
        lava_col += (rock_glow + lava_core) * 0.5 * crack_mask

        frame = sky * (1.0 - self.fire_ground) + lava_col * self.fire_ground

        # Hot rim along the ridge and a soft glow above the volcano.
        frame += lava_mid * self.fire_glow * 0.75
        frame += lava_core * self.fire_rim * 0.55

        # Embers rise from the lava and fade toward the top.
        e1 = self._sample_density(
            layers["ember1"], 0.0, (-phase * STAR_H) % STAR_H
        )
        e2 = self._sample_density(
            layers["ember2"], 0.0, (-phase * 2.0 * STAR_H) % STAR_H
        )
        frame += (e1[..., None] * self.ember_fade) * ember * 1.30
        frame += (e2[..., None] * self.ember_fade) * ember * 1.20

        # Open flames licking up around the ridge and volcano.
        fx = (phase * NEB_W) % NEB_W
        fy = (-phase * NEB_H) % NEB_H
        flame_a = self._sample_density(layers["flames"], fx, fy)
        flame_b = self._sample_density(
            layers["flames2"],
            (phase * 2.0 * NEB_W) % NEB_W,
            (-phase * 2.0 * NEB_H) % NEB_H,
        )
        flame = np.maximum(flame_a, 0.72 * flame_b)
        flame_alpha = smoothstep(0.28, 0.82, flame)[..., None]
        flame_alpha *= np.clip(
            self.fire_flame_mask + 0.15 * self.fire_ground, 0.0, 1.0
        )
        flame_col = lava_mid + (lava_core - lava_mid) * smoothstep(
            0.42, 0.95, flame
        )[..., None]
        frame += flame_col * flame_alpha * 0.65

        # Consistent flame tongues along the ridge and volcano.
        sprite_tint = 0.65 * lava_core + 0.35 * lava_mid
        for sp in self.fire_sprites:
            flicker = 0.82 + 0.18 * math.sin(
                2.0 * math.pi * phase * sp["speed"] + sp["phase"]
            )
            region = frame[
                sp["y0"]:sp["y0"] + sp["sprite"].shape[0],
                sp["x0"]:sp["x0"] + sp["sprite"].shape[1],
            ]
            region += (
                sp["sprite"][..., None]
                * sprite_tint
                * (sp["amp"] * flicker)
            )

        # Ash embers drifting through the sky above the ridge.
        ax = (phase * STAR_W) % STAR_W
        ash1 = self._sample_density(layers["ash1"], ax, 0.0)
        ash2 = self._sample_density(layers["ash2"], ax, 0.0)
        sky_mask = 1.0 - self.fire_ground
        ash_tint = 0.55 * ember + 0.45 * smoke_glow
        frame += ((ash1[..., None] + 0.75 * ash2[..., None])
                  * sky_mask) * ash_tint * 0.75

        # Bloom on the hot lava and embers.
        small = frame[::4, ::4]
        bright = np.maximum(small - 0.30, 0.0)
        bloom_small = gaussian_filter(bright, sigma=(1.8, 1.8, 0))
        frame += bloom_small.repeat(4, axis=0).repeat(4, axis=1) * 0.65

        frame *= self.vignette
        frame += self.dither
        frame = np.clip(frame, 0.0, 1.0)
        return self._apply_watermark(frame)

    def _frame_planet(self, index: int) -> np.ndarray:
        """Earth-from-space frame: ocean/land surface, clouds, atmosphere."""
        phase = index / self.frames
        mood = blend_moods(self.palette["moods"], phase)
        h, w = self.h, self.w

        top = np.array(mood["space_top"], np.float32)
        low = np.array(mood["space_low"], np.float32)
        t = self.sky_t
        frame = np.broadcast_to(
            top * (1.0 - t[..., None]) + low * t[..., None], (h, w, 3)
        ).astype(np.float32)
        frame += self.stars_frame * 0.80

        layers = self.layer_sets
        sx = (phase * self.palette["surface_speed"] * NEB_W) % NEB_W
        land = self._sample_density(layers["land"], sx, 0.0)
        ocean = self._sample_density(layers["ocean"], sx, 0.0)
        detail = self._sample_density(layers["detail"], sx, 0.0)
        desert = self._sample_density(layers["desert"], sx, 0.0)
        mountain = self._sample_density(layers["mountain"], sx, 0.0)

        cx = (phase * self.palette["cloud_speed"] * NEB_W) % NEB_W
        cloud = self._sample_density(layers["cloud"], cx, 0.0)
        cshade = self._sample_density(layers["cloud_shade"], cx, 0.0)

        ocean_deep = np.array(mood["ocean_deep"], np.float32)
        ocean_mid = np.array(mood["ocean_mid"], np.float32)
        ocean_shallow = np.array(mood["ocean_shallow"], np.float32)
        land_low = np.array(mood["land_low"], np.float32)
        land_high = np.array(mood["land_high"], np.float32)
        desert_col = np.array(mood["desert"], np.float32)
        mountain_col = np.array(mood["mountain"], np.float32)
        snow_col = np.array(mood["snow"], np.float32)
        cloud_col = np.array(mood["cloud"], np.float32)

        depth = smoothstep(0.15, 0.85, ocean)[..., None]
        ocean_col = ocean_deep + (ocean_mid - ocean_deep) * depth
        ocean_col *= (0.62 + 0.76 * detail)[..., None]

        # Shallow shelf and a thin bright coastline, then the land itself.
        shelf = smoothstep(0.12, 0.34, land) * (1.0 - smoothstep(0.34, 0.64, land))
        ocean_col = (ocean_col * (1.0 - 0.78 * shelf)[..., None]
                     + ocean_shallow * (0.78 * shelf)[..., None])
        coast = smoothstep(0.26, 0.36, land) * (1.0 - smoothstep(0.36, 0.50, land))
        ocean_col += ocean_shallow * (0.30 * coast)[..., None]
        land_mask = smoothstep(0.30, 0.52, land)
        land_col = land_low + (land_high - land_low) * smoothstep(
            0.42, 0.88, land
        )[..., None]
        land_col *= (0.62 + 0.76 * detail)[..., None]

        # A few warm deserts and ridged mountain ranges, with snow on the
        # highest peaks. Both only appear where there is land.
        desert_mask = smoothstep(0.55, 0.85, desert) * land_mask
        mountain_mask = smoothstep(0.65, 0.92, mountain) * land_mask
        snow_mask = smoothstep(0.92, 1.00, mountain) * land_mask
        land_col = (land_col * (1.0 - 0.90 * desert_mask)[..., None]
                    + desert_col * (0.90 * desert_mask)[..., None])
        land_col = (land_col * (1.0 - 0.45 * mountain_mask)[..., None]
                    + mountain_col * (0.45 * mountain_mask)[..., None])
        land_col = (land_col * (1.0 - 0.30 * snow_mask)[..., None]
                    + snow_col * (0.30 * snow_mask)[..., None])

        surface = ocean_col * (1.0 - land_mask)[..., None] + land_col * land_mask[..., None]

        cloud_alpha = smoothstep(0.35, 0.85, cloud) * 0.40
        cloud_alpha *= 0.70 + 0.30 * cshade
        cloud_lit = cloud_col * (0.85 + 0.15 * cshade)[..., None]
        surface = (surface * (1.0 - cloud_alpha)[..., None]
                   + cloud_lit * cloud_alpha[..., None])
        surface *= self.planet_light * 1.15

        frame = frame * (1.0 - self.planet_mask) + surface * self.planet_mask

        atmo = np.array(mood["atmosphere"], np.float32)
        frame += atmo * (
            self.atmo_glow * 0.80
            + self.atmo_outer * 0.38
            + self.atmo_haze * 0.12
        )
        limb_col = 0.55 * cloud_col + 0.45 * atmo
        frame += limb_col * self.limb_line * 0.55

        frame *= self.vignette
        frame += self.dither
        frame = np.clip(frame, 0.0, 1.0)
        return self._apply_watermark(frame)

    def _frame_light(self, index: int) -> np.ndarray:
        """Light, starless Air frame: sky gradient, two cloud layers, haze."""
        phase = index / self.frames
        w, h = self.w, self.h
        mood = blend_moods(self.palette["moods"], phase)

        top = np.array(mood["top"], np.float32)
        low = np.array(mood["low"], np.float32)
        glow = np.array(mood["glow"], np.float32)
        t = self.sky_t
        frame = np.broadcast_to(
            top * (1.0 - t[..., None]) + low * t[..., None], (h, w, 3)
        ).astype(np.float32)

        # Periodic cloud layers drift at different speeds for depth: a soft
        # haze, scattered mid-level cumulus, and high cirrus streaks.
        for layer in self.layer_sets["air"]:
            x = (phase * layer["speed"] * NEB_W) % NEB_W
            y = (phase * layer["y_tiles"] * NEB_H) % NEB_H
            dens = self._sample_density(layer["tex"], x, y)
            shade = self._sample_density(layer["shade"], x, y)
            if layer["tint"]:
                frame += (glow - frame) * (dens * layer["tint"])[..., None]
            frame = self._cloud_layer(
                frame, dens, shade, mood, layer["opacity"], layer["shadow"],
                layer["lit_lo"], layer["lit_hi"],
                layer["shadow_lo"], layer["shadow_hi"], layer["shadow_hi2"],
            )

        # Broad illuminated wind currents, low and slow in the frame.
        X = self.ax
        ph = 2.0 * math.pi * phase
        center = (
            0.700
            + 0.050 * np.sin(1.25 * X * 2.0 * math.pi + ph)
            + 0.024 * np.sin(2.60 * X * 2.0 * math.pi - 2.0 * ph + 1.1)
        )
        width = 0.110 + 0.028 * np.sin(2.00 * X * 2.0 * math.pi + ph + 0.8)
        d = (self.ay - center) / width
        band = np.exp(-0.5 * d * d)

        center2 = (
            0.845
            + 0.060 * np.sin(0.95 * X * 2.0 * math.pi - ph + 0.7)
            + 0.020 * np.sin(3.20 * X * 2.0 * math.pi + 2.0 * ph)
        )
        width2 = 0.130 + 0.028 * np.sin(1.40 * X * 2.0 * math.pi - ph)
        d2 = (self.ay - center2) / width2
        band2 = np.exp(-0.5 * d2 * d2)

        alpha = np.clip(band * 0.10 + band2 * 0.06, 0.0, 1.0)
        a = alpha.repeat(4, axis=0).repeat(4, axis=1)[..., None]
        haze = glow[None, None, :] * alpha[..., None]
        frame *= (1.0 - a)
        frame += haze.repeat(4, axis=0).repeat(4, axis=1)

        # Gentle bloom around the brightest cloud cores.
        small = frame[::4, ::4]
        bright = np.maximum(small - 0.82, 0.0)
        bloom_small = gaussian_filter(bright, sigma=(1.6, 1.6, 0))
        frame += bloom_small.repeat(4, axis=0).repeat(4, axis=1) * 0.30

        frame *= self.vignette
        frame += self.dither
        frame = np.clip(frame, 0.0, 1.0)
        return self._apply_watermark(frame)

    def _apply_watermark(self, frame: np.ndarray) -> np.ndarray:
        if self.wm_rgb is None:
            return frame
        x0, y0 = self.wm_pos
        h, w = self.wm_a.shape[:2]
        region = frame[y0:y0 + h, x0:x0 + w]
        region *= (1.0 - self.wm_a)
        region += self.wm_rgb * self.wm_a
        return frame

    def frame(self, index: int) -> np.ndarray:
        if self.mode == "water":
            return self._frame_water(index)
        if self.mode == "fire":
            return self._frame_fire(index)
        if self.mode == "planet":
            return self._frame_planet(index)
        if self.light:
            return self._frame_light(index)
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

        return self._apply_watermark(frame)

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
