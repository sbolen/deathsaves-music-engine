"""Small DSP primitives shared by every scene and stinger.

The helpers here are deliberately stateless where possible.  Anything that can
be written as a pure function of absolute time (oscillators, event one-shots)
is written that way, because a pure function is trivially block-streamable and
reproducible.
"""
from __future__ import annotations

import numpy as np

from . import BLOCK_FRAMES, SAMPLE_RATE

SR = SAMPLE_RATE


def hz(midi: float) -> float:
    """MIDI note number to frequency in Hz."""
    return 440.0 * 2.0 ** ((float(midi) - 69.0) / 12.0)


def db_to_amp(db: float) -> float:
    return float(10.0 ** (db / 20.0))


def amp_to_db(amp: float) -> float:
    return 20.0 * float(np.log10(max(float(amp), 1e-12)))


def rms(x: np.ndarray) -> float:
    x = np.asarray(x)
    if x.size == 0:
        return 0.0
    return float(np.sqrt(np.mean(np.square(x, dtype=np.float64))))


def peak(x: np.ndarray) -> float:
    x = np.asarray(x)
    if x.size == 0:
        return 0.0
    return float(np.max(np.abs(x)))


def rms_gain(current_rms: float, target_db: float) -> float:
    """Gain that moves a measured RMS to ``target_db`` dBFS."""
    current = float(current_rms)
    if current <= 1e-15:
        return 0.0
    return db_to_amp(target_db) / current


def to_rms_gain(x: np.ndarray, target_db: float) -> float:
    """Gain that puts ``x`` at ``target_db`` dBFS RMS.

    This is constraint 2 from the README.  Never guess a stem's gain: generated
    material has wildly different crest factors, so measure and normalise.
    """
    return rms_gain(rms(x), target_db)


def osc_sin(freq: float, start_frame: int, n: int, phase_cycles: float = 0.0) -> np.ndarray:
    """Sine evaluated at absolute sample positions, without phase drift.

    ``phase_cycles`` is in turns (0..1), not radians.  Using the absolute frame
    index keeps blocks phase-continuous across a multi-hour render.
    """
    if n <= 0:
        return np.zeros(0, dtype=np.float64)
    start = np.mod(freq * (start_frame / SR) + phase_cycles, 1.0)
    local = freq * np.arange(n, dtype=np.float64) / SR
    return np.sin(2.0 * np.pi * (start + local))


def lfo(freq: float, start_frame: int, n: int, phase_cycles: float = 0.0) -> np.ndarray:
    """Unipolar 0..1 sine LFO at absolute sample positions."""
    return 0.5 + 0.5 * osc_sin(freq, start_frame, n, phase_cycles)


def resolve_lfo_rate(
    period_s: float,
    loop_seconds: float,
    tolerance: float = 0.065,
    offset: float = 0.37,
) -> float:
    """Return an LFO rate whose cycle count does not divide the loop cleanly.

    Constraint 4.  A 1/21 Hz breath over a 60 s loop is 2.857 cycles: good.  A
    rate that lands within ``tolerance`` of an integer number of cycles gets
    nudged to ``integer + offset`` cycles so the modulation never resets at the
    loop point.  This is why the engine passes the *loop* length, not the total
    render length, into scene modulation.
    """
    if period_s <= 0:
        raise ValueError("LFO period must be positive")
    if loop_seconds <= 0:
        raise ValueError("loop length must be positive")

    rate = 1.0 / float(period_s)
    cycles = rate * loop_seconds
    nearest = int(round(cycles))
    if abs(cycles - nearest) < tolerance:
        if nearest <= 0:
            rate = offset / loop_seconds
        else:
            rate = (nearest + offset) / loop_seconds
    return float(rate)


def equal_power_crossfade(n: int) -> tuple[np.ndarray, np.ndarray]:
    """Equal-power fade-in / fade-out pair (constraint 1).

    ``fade_in**2 + fade_out**2 == 1``.  A linear fade would dip by 3 dB in the
    middle for uncorrelated material, which is exactly the audible hole the
    README warns about.
    """
    if n <= 0:
        z = np.zeros(0, dtype=np.float64)
        return z, z
    x = np.linspace(0.0, 1.0, n, endpoint=True)
    return np.sin(0.5 * np.pi * x), np.cos(0.5 * np.pi * x)


def block_ranges(total_frames: int, block: int = BLOCK_FRAMES):
    """Yield ``(start, n)`` for every fixed-size block, last block shortened."""
    for start in range(0, int(total_frames), int(block)):
        yield start, min(int(block), int(total_frames) - start)


def hash_noise(n: int, seed: int = 0, offset: int = 0) -> np.ndarray:
    """Stateless white noise in [-1, 1) from a splitmix64 hash.

    Used for transient one-shots whose noise must not depend on which block the
    event happens to land in.  Indexing by absolute sample position makes the
    result block-boundary independent.
    """
    if n <= 0:
        return np.zeros(0, dtype=np.float64)
    x = np.arange(int(offset), int(offset) + int(n), dtype=np.uint64)
    x = x + np.uint64(int(seed) & 0xFFFFFFFFFFFFFFFF)
    with np.errstate(over="ignore"):
        z = x + np.uint64(0x9E3779B97F4A7C15)
        z = (z ^ (z >> np.uint64(30))) * np.uint64(0xBF58476D1CE4E5B9)
        z = (z ^ (z >> np.uint64(27))) * np.uint64(0x94D049BB133111EB)
        z = z ^ (z >> np.uint64(31))
    return (z >> np.uint64(11)).astype(np.float64) * (2.0 / 9007199254740992.0) - 1.0


def soft_clip(x: np.ndarray, ceiling: float = 0.999) -> np.ndarray:
    """Gentle tanh limiter for one-shot stingers (never used on loops)."""
    return np.tanh(np.asarray(x, dtype=np.float64) / ceiling) * ceiling


def frame_count(seconds: float) -> int:
    return max(0, int(round(float(seconds) * SR)))


def seconds(frames: int) -> float:
    return float(frames) / SR
