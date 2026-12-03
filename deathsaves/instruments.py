"""Instrument voices used by the scene stems and the stinger library.

Every voice takes a vector of local times ``t`` in seconds and returns a
waveform.  That makes an event a pure function of (event start, absolute
sample index), so events can be rendered across block boundaries without any
hidden state.
"""
from __future__ import annotations

import numpy as np
from scipy.signal import sosfilt

from .dsp import SR, hash_noise
from .filters import bandpass_sos

# ratio, amplitude, relative decay rate.  Decay is scaled by the note duration
# so a 1.8 s pluck and a 9 s gong both reach silence by the end of their buffer.
VOICES: dict[str, tuple[tuple[float, float, float], ...]] = {
    "bell": ((1.0, 1.0, 1.0), (2.76, 0.50, 1.6), (5.40, 0.28, 2.4), (8.90, 0.14, 3.2)),
    "pluck": ((1.0, 1.0, 1.0), (2.0, 0.45, 1.7), (3.0, 0.22, 2.4), (4.0, 0.12, 3.2)),
    "chime": ((1.0, 1.0, 1.0), (2.0, 0.30, 1.8), (3.0, 0.12, 2.6)),
    "gong": ((1.0, 1.0, 0.7), (1.52, 0.60, 0.9), (2.10, 0.40, 1.2), (2.76, 0.25, 1.5), (4.10, 0.12, 1.9)),
    "clang": ((1.0, 1.0, 1.4), (2.40, 0.60, 2.0), (3.90, 0.30, 2.7), (5.10, 0.18, 3.4), (7.20, 0.10, 4.2)),
    # Feywild glass: inharmonic partials that ring long after the strike.
    "crystal": ((1.0, 1.0, 0.8), (2.00, 0.36, 1.15), (3.01, 0.22, 1.55), (4.24, 0.13, 2.1), (6.63, 0.07, 2.7)),
}


def _attack(t: np.ndarray, seconds: float = 0.002) -> np.ndarray:
    if seconds <= 0:
        return np.ones_like(t)
    return np.minimum(t / seconds, 1.0)


def bell(t: np.ndarray, freq: float, timbre: str = "bell", duration: float = 6.0,
         detune_cents: float = 0.0, _beat: bool = True) -> np.ndarray:
    """Inharmonic struck tone (bell / pluck / chime / gong / clang)."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.05, float(duration))
    partials = VOICES.get(timbre, VOICES["bell"])
    det = 2.0 ** (float(detune_cents) / 1200.0)
    sig = np.zeros_like(t)
    for i, (ratio, amp, decay_mult) in enumerate(partials):
        rate = 6.0 * decay_mult / duration
        sig += amp * np.sin(2.0 * np.pi * freq * ratio * det * t + 0.37 * i) * np.exp(-t * rate)
    # A gong beats against itself; the slight detune is what makes it feel huge.
    if timbre == "gong" and _beat:
        sig += 0.45 * bell(
            t, freq * 2.0 ** (-4.0 / 1200.0), "gong", duration * 1.15, _beat=False
        )
    return sig * _attack(t)


def thump(t: np.ndarray, f_hi: float = 90.0, f_lo: float = 38.0,
          decay: float = 7.0, sweep: float = 9.0) -> np.ndarray:
    """Pitch-swept low sine: heartbeat, kick, hoof, timpani body."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    phase = 2.0 * np.pi * (f_lo * t + (f_hi - f_lo) * (1.0 - np.exp(-sweep * t)) / sweep)
    return np.sin(phase) * np.exp(-decay * t)


def noise_hit(t: np.ndarray, decay: float = 25.0, seed: int = 0,
              offset: int = 0, bright: bool = True) -> np.ndarray:
    """Short noise transient.  Uses stateless hash noise for reproducibility."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    n = hash_noise(len(t), seed=seed, offset=offset)
    if bright:
        n = np.diff(np.concatenate(([0.0], n)))
    return n * np.exp(-decay * t) * _attack(t, 0.001)


def wood(t: np.ndarray, seed: int = 0, offset: int = 0) -> np.ndarray:
    """Tiny wooden click for tavern offbeats and camp crackle."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    body = (
        np.sin(2.0 * np.pi * 920.0 * t) * np.exp(-55.0 * t)
        + 0.55 * np.sin(2.0 * np.pi * 1480.0 * t + 0.4) * np.exp(-75.0 * t)
    )
    return body + 0.22 * noise_hit(t, decay=90.0, seed=seed, offset=offset)


def brass(t: np.ndarray, freq: float, duration: float, bright: float = 0.45,
          attack: float = 0.03, release: float = 0.45,
          bend_cents: float = 0.0) -> np.ndarray:
    """Saw-ish additive brass used only by stingers."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    if bend_cents:
        cents = np.linspace(0.0, float(bend_cents), len(t))
    else:
        cents = np.zeros_like(t)
    inst = freq * 2.0 ** (cents / 1200.0)
    phase = 2.0 * np.pi * np.cumsum(inst) / SR
    sig = np.zeros_like(t)
    for k in range(1, 13):
        sig += (bright ** (k - 1)) / k * np.sin(k * phase + 0.31 * k)
    env = np.minimum(t / max(attack, 1e-4), 1.0)
    env *= np.clip((duration - t) / max(release, 1e-4), 0.0, 1.0)
    return sig * env


# Additive drawbars for the Astral Sea organ.  The detuned pair gives it the
# ensemble chorus; the tremolo is applied in the envelope.
ORGAN_HARMONICS = ((1.0, 1.00), (2.0, 0.50), (3.0, 0.32), (4.0, 0.22),
                   (6.0, 0.14), (8.0, 0.09), (10.0, 0.05))


def organ(t: np.ndarray, freq: float, duration: float, detune_cents: float = 4.0,
          tremolo_hz: float = 5.2, tremolo_depth: float = 0.08) -> np.ndarray:
    """Additive pipe-organ voice for interlocking arpeggios."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.05, float(duration))
    det = 2.0 ** (float(detune_cents) / 1200.0)
    sig = np.zeros_like(t)
    for ratio, amp in ORGAN_HARMONICS:
        sig += amp * 0.5 * (
            np.sin(2.0 * np.pi * freq * ratio * det * t)
            + np.sin(2.0 * np.pi * freq * ratio / det * t + 0.37 * ratio)
        )
    sig /= sum(amp for _, amp in ORGAN_HARMONICS)
    attack = 0.012
    release = min(0.14, max(0.02, duration * 0.3))
    env = np.minimum(t / attack, 1.0) * np.clip((duration - t) / release, 0.0, 1.0)
    tremolo = 1.0 - tremolo_depth + tremolo_depth * (
        0.5 + 0.5 * np.sin(2.0 * np.pi * tremolo_hz * t + 0.4)
    )
    return sig * env * tremolo


STRINGS_HARMONICS = ((1.0, 1.00), (2.0, 0.42), (3.0, 0.24), (4.0, 0.15),
                     (5.0, 0.09), (6.0, 0.06), (8.0, 0.035))


def strings(t: np.ndarray, freq: float, duration: float,
            detune_cents: float = 6.0, vibrato_hz: float = 0.13,
            vibrato_cents: float = 3.0) -> np.ndarray:
    """Slow, detuned string-ensemble swell.  No transient attack."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.1, float(duration))
    attack = duration * 0.28
    release = duration * 0.38
    env = np.minimum(t / attack, 1.0) * np.clip((duration - t) / release, 0.0, 1.0)
    sig = np.zeros_like(t)
    for cents in (-detune_cents, 0.0, detune_cents):
        f = freq * 2.0 ** (cents / 1200.0)
        beta = f * (2.0 ** (vibrato_cents / 1200.0) - 1.0) / max(vibrato_hz, 1e-6)
        phase = 2.0 * np.pi * f * t + beta * np.sin(
            2.0 * np.pi * vibrato_hz * t + cents * 0.013
        )
        for harmonic, amp in STRINGS_HARMONICS:
            sig += amp * np.sin(harmonic * phase + 0.21 * harmonic)
    sig /= 3.0 * sum(amp for _, amp in STRINGS_HARMONICS)
    return sig * env


def pad(t: np.ndarray, freq: float, duration: float, attack: float = 0.45,
        release: float = 0.9, detune_cents: float = 5.0) -> np.ndarray:
    """Slow detuned additive pad used by stingers."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    sig = np.zeros_like(t)
    for cents in (-detune_cents, 0.0, detune_cents):
        f = freq * 2.0 ** (cents / 1200.0)
        sig += np.sin(2.0 * np.pi * f * t) + 0.32 * np.sin(4.0 * np.pi * f * t + 1.1)
    sig /= 3.0
    env = np.minimum(t / max(attack, 1e-4), 1.0)
    env *= np.clip((duration - t) / max(release, 1e-4), 0.0, 1.0)
    return sig * env


def riser(t: np.ndarray, duration: float, seed: int = 0, offset: int = 0) -> np.ndarray:
    """Bright noise swell for nat-20 / boss-reveal moments."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    n = hash_noise(len(t), seed=seed, offset=offset)
    n = np.diff(np.concatenate(([0.0], n)))
    env = np.clip(t / max(duration, 1e-4), 0.0, 1.0) ** 2
    env *= np.clip((duration - t) / 0.08, 0.0, 1.0)
    return n * env


def whoosh(
    t: np.ndarray,
    duration: float = 1.2,
    seed: int = 0,
    offset: int = 0,
    reverse: bool = False,
    bright: float = 0.5,
) -> np.ndarray:
    """Band-swept noise pass-by for casting and counterspell stingers.

    Three static noise bands get overlapping Gaussian emphases in time, which
    reads as a low-to-high sweep without needing a per-sample filter loop.  Set
    ``reverse=True`` to turn the swell into a counterspell "suck-in" that peaks
    at the end of its buffer.
    """
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.05, float(duration))
    x = np.clip(t / duration, 0.0, 1.0)

    bands = ((160.0, 700.0), (700.0, 2600.0), (2600.0, 10000.0))
    centers = (0.20, 0.50, 0.80)
    widths = (0.24, 0.28, 0.24)
    gains = (0.75, 0.95, 0.55 + 0.9 * float(bright))
    out = np.zeros(len(t), dtype=np.float64)
    for i, ((lo, hi), center, width, gain) in enumerate(
        zip(bands, centers, widths, gains)
    ):
        noise = hash_noise(len(t), seed=seed, offset=offset + 211 * (i + 1))
        filtered = sosfilt(bandpass_sos(lo, hi, order=2), noise)
        out += gain * np.exp(-0.5 * ((x - center) / width) ** 2) * filtered

    if reverse:
        # Reverse the spectral sweep and use a slow suck-in that peaks just
        # before the negation, with an 8 ms release so the cut cannot click.
        out = out[::-1].copy()
        env = x ** 2.2
        env *= np.clip((duration * (1.0 - x)) / 0.008, 0.0, 1.0)
    else:
        # Fast pass-by attack, longer decay.
        env = (x ** 0.6) * ((1.0 - x) ** 1.6)

    env_peak = float(np.max(env))
    if env_peak > 0:
        env /= env_peak
    out *= env
    peak = float(np.max(np.abs(out)))
    if peak > 0:
        out /= peak
    return out
