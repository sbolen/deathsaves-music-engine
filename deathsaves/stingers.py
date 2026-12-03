"""Short mechanic-triggered one-shots, tuned to the dungeon's scale.

Stingers are the brand: nat 20, crit fail, failed death save, boss reveal,
TPK, level up.  They are 1-4 s, fully synthesized, and every pitched
note goes through ``note_midi`` against the same Phrygian scale as the dungeon
(or whichever scene you ask the CLI to tune them to).

Every stinger also gets a fade-out tail appended by ``build_stinger``.  Stingers
are layered over a scene bed at the table, so ending on a hard trim is jarring;
the tail costs a little length and guarantees the one-shot reaches silence.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

import numpy as np

from . import SAMPLE_RATE, __version__
from .dsp import frame_count, hz
from .instruments import bell, brass, noise_hit, pad, riser, thump, whoosh
from .reverb import make_ir, reverb_full
from .scenes import DUNGEON_ROOT, DUNGEON_SCALE, DUNGEON_SCALE_NAME, note_midi
from .wavio import WavWriter

SR = SAMPLE_RATE

#: Appended after every stinger's musical body.  This is deliberately applied in
#: ``build_stinger`` rather than in the individual builders: new stingers must
#: not be able to ship with an abrupt ending.
FADE_OUT_SECONDS = 0.6


def note_hz(root: int, scale: tuple[int, ...], degree: int, octave: int = 0) -> float:
    return hz(note_midi(root, scale, degree, octave))


def _buf(duration: float) -> np.ndarray:
    return np.zeros(frame_count(duration), dtype=np.float64)


def _add(buf: np.ndarray, sig: np.ndarray, at_s: float, amp: float = 1.0) -> None:
    i = max(0, int(round(at_s * SR)))
    if i >= len(buf):
        return
    n = min(len(sig), len(buf) - i)
    if n > 0:
        buf[i:i + n] += np.asarray(sig[:n], dtype=np.float64) * amp


def _t(seconds: float) -> np.ndarray:
    return np.arange(frame_count(seconds), dtype=np.float64) / SR


def _fade_out_curve(n: int) -> np.ndarray:
    """Raised-cosine gain from 1 to exactly 0 over ``n`` samples.

    The zero slope at both ends means the fade joins the body and the silent
    file boundary without an audible step.
    """
    if n <= 0:
        return np.zeros(0, dtype=np.float64)
    if n == 1:
        return np.zeros(1, dtype=np.float64)
    x = np.linspace(0.0, 1.0, n, endpoint=True)
    return 0.5 * (1.0 + np.cos(np.pi * x))


# ---------------------------------------------------------------------------
# Builders
# ---------------------------------------------------------------------------


def _nat20(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(1.8)
    # D4 - F4 - A4 - D5, a rising open arpeggio.  Degree 7 is the octave.
    for i, (degree, octave) in enumerate(((0, 2), (2, 2), (4, 2), (7, 2))):
        f = note_hz(root, scale, degree, octave)
        _add(out, bell(_t(1.3), f, "bell", 1.3), 0.03 + 0.105 * i, 0.55)
    # A high shimmer and a short bright riser make the moment feel like a win.
    _add(out, bell(_t(0.95), note_hz(root, scale, 0, 4), "chime", 0.95), 0.46, 0.24)
    _add(out, riser(_t(0.5), 0.5, seed=seed, offset=0), 0.0, 0.22)
    _add(out, pad(_t(1.35), note_hz(root, scale, 0, 1), 1.35, attack=0.01, release=0.7), 0.0, 0.22)
    return out


def _crit_fail(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(1.7)
    # The b2 is the sour note: D4 -> Eb4 -> A3, all bending downward.
    line = ((0, 2, 0.00, -70.0), (1, 2, 0.24, -150.0), (4, 1, 0.54, -260.0))
    for degree, octave, at, bend in line:
        f = note_hz(root, scale, degree, octave)
        _add(out, brass(_t(0.9), f, 0.9, bright=0.5, attack=0.01, release=0.45, bend_cents=bend), at, 0.45)
    _add(out, thump(_t(0.9), 150.0, 38.0, decay=7.0, sweep=10.0), 0.0, 0.8)
    _add(out, noise_hit(_t(0.20), decay=22.0, seed=seed, offset=17), 0.03, 0.45)
    _add(out, bell(_t(1.1), note_hz(root, scale, 1, 1), "gong", 1.1), 0.30, 0.30)
    return out


def _hit(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(1.6)
    # A weapon lands: low body, a bright crack, and a metallic ring.
    _add(out, thump(_t(0.55), 150.0, 52.0, decay=11.0, sweep=16.0), 0.0, 0.90)
    _add(out, noise_hit(_t(0.14), decay=40.0, seed=seed, offset=1001), 0.0, 0.45)
    _add(out, bell(_t(0.9), note_hz(root, scale, 0, 2), "clang", 0.9), 0.015, 0.45)
    # The confirming fifth turns the impact into a "yes".
    _add(out, bell(_t(1.0), note_hz(root, scale, 4, 2), "bell", 1.0), 0.10, 0.32)
    _add(out, pad(_t(1.2), note_hz(root, scale, 0, 0), 1.2, attack=0.01, release=0.7), 0.0, 0.24)
    _add(out, bell(_t(0.8), note_hz(root, scale, 7, 2), "chime", 0.8), 0.34, 0.14)
    return out


def _miss(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(1.6)
    # Steel cuts empty air: a dark swish and a dull pass-by thud.
    _add(out, noise_hit(_t(0.9), decay=7.0, seed=seed, offset=1103, bright=False), 0.0, 0.34)
    _add(out, noise_hit(_t(0.16), decay=32.0, seed=seed, offset=1109), 0.12, 0.10)
    _add(out, thump(_t(0.45), 135.0, 55.0, decay=15.0, sweep=20.0), 0.20, 0.30)
    # A descending "not this time": A4 - F4 - D4.
    for i, (degree, octave) in enumerate(((4, 2), (2, 2), (0, 2))):
        f = note_hz(root, scale, degree, octave)
        _add(out, bell(_t(0.9), f, "pluck", 0.9), 0.10 + 0.16 * i, 0.26 - 0.03 * i)
    _add(out, pad(_t(1.3), note_hz(root, scale, 0, 1), 1.3, attack=0.06, release=0.8), 0.0, 0.10)
    return out


def _saving_throw(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.2)
    # Three quick d20 ticks.
    for i in range(3):
        _add(out, noise_hit(_t(0.05), decay=95.0, seed=seed, offset=1201 + i * 7),
             0.0 + 0.06 * i, 0.10 + 0.02 * i)
    # A held low fifth: the outcome has not landed yet.
    _add(out, pad(_t(2.0), note_hz(root, scale, 0, 1), 2.0, attack=0.10, release=1.0), 0.0, 0.20)
    _add(out, pad(_t(2.0), note_hz(root, scale, 4, 1), 2.0, attack=0.16, release=1.0), 0.0, 0.13)
    # D4 - G4 - A4: an open, rising question.
    for i, (degree, octave) in enumerate(((0, 2), (3, 2), (4, 2))):
        f = note_hz(root, scale, degree, octave)
        _add(out, bell(_t(1.1), f, "bell", 1.1), 0.14 + 0.12 * i, 0.28 - 0.02 * i)
    _add(out, bell(_t(1.0), note_hz(root, scale, 7, 3), "chime", 1.0), 0.48, 0.12)
    _add(out, riser(_t(0.55), 0.55, seed=seed, offset=1231), 0.0, 0.10)
    return out


def _failed_death_save(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.6)
    # A heartbeat that slows and fades, then a low minor-second cluster.
    for at, amp in ((0.05, 1.0), (0.50, 0.85), (1.35, 0.62)):
        _add(out, thump(_t(0.85), 68.0, 32.0, decay=6.0, sweep=8.0), at, 0.85 * amp)
    for degree in (0, 1):
        _add(out, bell(_t(1.7), note_hz(root, scale, degree, 1), "gong", 1.7), 0.52, 0.42)
    _add(out, pad(_t(2.3), note_hz(root, scale, 0, 0), 2.3, attack=0.25, release=1.1), 0.0, 0.22)
    _add(out, noise_hit(_t(0.6), decay=4.0, seed=seed, offset=71, bright=False), 1.2, 0.10)
    return out


def _boss_reveal(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(3.6)
    # Sub swell, then a stacked brass chord with the b2 grinding against D.
    _add(out, pad(_t(2.8), note_hz(root, scale, 0, -1), 2.8, attack=0.85, release=0.8), 0.0, 0.48)
    for i, (degree, octave) in enumerate(((0, 0), (4, 0), (0, 1), (1, 1))):
        _add(
            out,
            brass(_t(2.0), note_hz(root, scale, degree, octave), 2.0,
                  bright=0.58, attack=0.22, release=0.65),
            0.35 + 0.05 * i,
            0.26,
        )
    _add(out, bell(_t(2.2), note_hz(root, scale, 0, 1), "gong", 2.2), 0.62, 0.62)
    _add(out, thump(_t(1.5), 78.0, 30.0, decay=1.7, sweep=3.0), 0.66, 0.85)
    _add(out, riser(_t(0.65), 0.65, seed=seed, offset=131), 0.0, 0.20)
    return out


def _tpk(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(4.0)
    # A descending Phrygian line: D5 down to D4.
    line = ((7, 2), (6, 2), (5, 2), (4, 2), (3, 2), (2, 2), (1, 2), (0, 2))
    for i, (degree, octave) in enumerate(line):
        f = note_hz(root, scale, degree, octave)
        _add(out, bell(_t(1.7), f, "bell", 1.7), 0.05 + 0.30 * i, 0.48 - 0.022 * i)
    _add(out, pad(_t(3.4), note_hz(root, scale, 0, 1), 3.4, attack=0.5, release=1.3), 0.0, 0.26)
    _add(out, bell(_t(1.8), note_hz(root, scale, 0, 0), "gong", 1.8), 2.25, 0.55)
    _add(out, noise_hit(_t(1.2), decay=3.0, seed=seed, offset=211, bright=False), 2.2, 0.08)
    return out


def _level_up(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.5)
    # D4 - F4 - A4 - C5 - D5: a Dm7 arpeggio, entirely inside Phrygian.
    for i, (degree, octave) in enumerate(((0, 2), (2, 2), (4, 2), (6, 2), (7, 2))):
        f = note_hz(root, scale, degree, octave)
        _add(out, bell(_t(1.2), f, "bell", 1.2), 0.02 + 0.10 * i, 0.46)
    _add(out, pad(_t(1.9), note_hz(root, scale, 0, 1), 1.9, attack=0.12, release=0.9), 0.0, 0.30)
    _add(out, pad(_t(1.9), note_hz(root, scale, 4, 1), 1.9, attack=0.18, release=0.9), 0.0, 0.20)
    _add(out, bell(_t(1.1), note_hz(root, scale, 0, 4), "chime", 1.1), 0.55, 0.22)
    _add(out, riser(_t(0.45), 0.45, seed=seed, offset=307), 0.0, 0.16)
    return out


def _succeeded_death_save(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.4)
    # A held fifth, then a relieved rise: D4 - A4 - D5.
    _add(out, pad(_t(2.2), note_hz(root, scale, 0, 1), 2.2, attack=0.08, release=1.0), 0.0, 0.22)
    _add(out, pad(_t(2.2), note_hz(root, scale, 4, 1), 2.2, attack=0.12, release=1.0), 0.0, 0.14)
    for i, (degree, octave) in enumerate(((0, 2), (4, 2), (7, 2))):
        f = note_hz(root, scale, degree, octave)
        _add(out, bell(_t(1.5), f, "bell", 1.5), 0.02 + 0.16 * i, 0.34)
    _add(out, noise_hit(_t(1.3), decay=2.0, seed=seed, offset=401, bright=False), 0.04, 0.10)
    _add(out, bell(_t(0.9), note_hz(root, scale, 0, 4), "chime", 0.9), 0.58, 0.12)
    return out


def _finishing_blow(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.6)
    _add(out, thump(_t(1.1), 95.0, 30.0, decay=5.0, sweep=7.0), 0.0, 0.75)
    _add(out, noise_hit(_t(0.25), decay=22.0, seed=seed, offset=503), 0.0, 0.38)
    # D5 - C5 - A4 - D4, the last note landing low.
    for i, (degree, octave) in enumerate(((7, 2), (6, 2), (4, 2), (0, 2))):
        f = note_hz(root, scale, degree, octave)
        timbre = "clang" if i == 0 else "bell"
        _add(out, bell(_t(1.3), f, timbre, 1.3), 0.03 + 0.14 * i, 0.40 - 0.03 * i)
    _add(out, bell(_t(1.0), note_hz(root, scale, 0, 4), "chime", 1.0), 0.64, 0.18)
    _add(out, pad(_t(2.2), note_hz(root, scale, 0, 0), 2.2, attack=0.01, release=1.2), 0.0, 0.22)
    return out


def _lair_action(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(3.2)
    _add(out, pad(_t(2.8), note_hz(root, scale, 0, -1), 2.8, attack=0.45, release=0.9), 0.0, 0.42)
    for i, degree in enumerate((0, 1)):
        _add(out, bell(_t(2.4), note_hz(root, scale, degree, 1), "gong", 2.4), 0.15 + 0.02 * i, 0.38)
    _add(out, thump(_t(1.6), 72.0, 28.0, decay=1.8, sweep=3.0), 0.18, 0.85)
    _add(out, noise_hit(_t(2.0), decay=1.4, seed=seed, offset=607, bright=False), 0.10, 0.16)
    _add(out, bell(_t(1.4), note_hz(root, scale, 4, 2), "gong", 1.4), 0.90, 0.18)
    return out


def _recharge_legendary_action(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.2)
    _add(out, thump(_t(0.5), 160.0, 60.0, decay=18.0, sweep=20.0), 0.0, 0.50)
    _add(out, noise_hit(_t(0.08), decay=70.0, seed=seed, offset=701), 0.0, 0.22)
    for i, (degree, octave) in enumerate(((0, 2), (2, 2), (4, 2), (7, 2))):
        f = note_hz(root, scale, degree, octave)
        _add(out, bell(_t(0.9), f, "clang", 0.9), 0.02 + 0.09 * i, 0.28)
    _add(out, riser(_t(0.85), 0.85, seed=seed, offset=709), 0.0, 0.16)
    _add(out, bell(_t(0.8), note_hz(root, scale, 0, 4), "chime", 0.8), 0.55, 0.16)
    _add(out, pad(_t(1.6), note_hz(root, scale, 0, 1), 1.6, attack=0.02, release=0.7), 0.0, 0.16)
    return out


def _perception_check(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(1.8)
    # A hush, a held low drone, and two high attention pings.
    _add(out, noise_hit(_t(1.2), decay=3.0, seed=seed, offset=801, bright=False), 0.02, 0.10)
    _add(out, pad(_t(1.6), note_hz(root, scale, 0, 1), 1.6, attack=0.05, release=0.8), 0.0, 0.16)
    _add(out, bell(_t(1.1), note_hz(root, scale, 0, 4), "chime", 1.1), 0.02, 0.35)
    _add(out, bell(_t(0.9), note_hz(root, scale, 4, 3), "chime", 0.9), 0.22, 0.20)
    _add(out, bell(_t(1.0), note_hz(root, scale, 7, 2), "bell", 1.0), 0.05, 0.16)
    return out


def _roll_for_initiative(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.2)
    # Four quick dice ticks, then a kick/snare pulse under a rising Dm motif.
    for i in range(4):
        _add(out, noise_hit(_t(0.05), decay=95.0, seed=seed, offset=901 + i * 7),
             0.0 + 0.06 * i, 0.12 + 0.02 * i)
    _add(out, thump(_t(0.8), 120.0, 42.0, decay=10.0, sweep=14.0), 0.0, 0.65)
    _add(out, noise_hit(_t(0.22), decay=30.0, seed=seed, offset=951), 0.18, 0.35)
    _add(out, thump(_t(0.8), 120.0, 42.0, decay=10.0, sweep=14.0), 0.36, 0.55)
    for i, (degree, octave) in enumerate(((0, 2), (2, 2), (4, 2), (7, 2))):
        f = note_hz(root, scale, degree, octave)
        _add(out, bell(_t(1.0), f, "bell", 1.0), 0.02 + 0.10 * i, 0.30)
    _add(out, pad(_t(1.8), note_hz(root, scale, 0, 0), 1.8, attack=0.01, release=0.9), 0.0, 0.20)
    _add(out, bell(_t(0.8), note_hz(root, scale, 0, 4), "chime", 0.8), 0.45, 0.14)
    return out


def _casting_spell(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(1.8)
    # A rising noise pass-by, with two high sparkles at the peak.
    _add(out, whoosh(_t(1.5), 1.5, seed=seed, offset=1401, bright=0.7), 0.0, 0.62)
    _add(out, bell(_t(0.9), note_hz(root, scale, 0, 4), "chime", 0.9), 0.70, 0.20)
    _add(out, bell(_t(1.0), note_hz(root, scale, 4, 3), "crystal", 1.0), 0.95, 0.15)
    _add(out, pad(_t(1.5), note_hz(root, scale, 0, 1), 1.5, attack=0.25, release=0.8), 0.0, 0.12)
    return out


def _counterspell(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(1.9)
    # A reverse pass-by sucks in, then a b2 clang negates the spell.
    _add(out, whoosh(_t(1.4), 1.4, seed=seed, offset=1501, reverse=True, bright=0.5), 0.0, 0.60)
    _add(out, thump(_t(0.7), 150.0, 42.0, decay=12.0, sweep=16.0), 1.24, 0.55)
    _add(out, bell(_t(1.4), note_hz(root, scale, 1, 2), "clang", 1.4), 1.26, 0.42)
    _add(out, bell(_t(1.2), note_hz(root, scale, 0, 3), "crystal", 1.2), 1.32, 0.20)
    _add(out, noise_hit(_t(0.20), decay=26.0, seed=seed, offset=1517), 1.22, 0.28)
    return out


def _area_of_effect(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.4)
    # Six impacts, each with a low body, a bright crack, and metal debris.
    impacts = ((0.00, 0.95), (0.16, 0.80), (0.33, 0.72), (0.52, 0.90), (0.74, 0.78), (1.02, 1.0))
    for i, (at, amp) in enumerate(impacts):
        _add(out, thump(_t(0.7), 155.0 - 8.0 * i, 48.0 - 2.0 * i,
                        decay=10.0, sweep=14.0), at, 0.55 * amp)
        _add(out, noise_hit(_t(0.12), decay=30.0, seed=seed, offset=1601 + 13 * i),
             at, 0.30 * amp)
        if (i + 1) % 3 == 0:
            _add(out, bell(_t(0.9), note_hz(root, scale, (0, 2, 4, 7)[i % 4], 2),
                           "clang", 0.9), at + 0.01, 0.16 * amp)
    _add(out, bell(_t(1.9), note_hz(root, scale, 0, 1), "gong", 1.9), 0.42, 0.30)
    _add(out, pad(_t(2.1), note_hz(root, scale, 0, 0), 2.1,
                  attack=0.03, release=0.9), 0.0, 0.22)
    return out


def _heroic_inspiration(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.6)
    # A fast Dm fanfare from D4 up to D6, with a heroic fifth underneath.
    line = ((0, 2), (2, 2), (4, 2), (7, 2), (9, 2), (11, 2), (14, 2))
    for i, (degree, octave) in enumerate(line):
        f = note_hz(root, scale, degree, octave)
        timbre = "bell" if i < 4 else "crystal"
        _add(out, bell(_t(1.4), f, timbre, 1.4), 0.02 + 0.10 * i, 0.34 - 0.015 * i)
    _add(out, pad(_t(2.4), note_hz(root, scale, 0, 1), 2.4,
                  attack=0.04, release=1.0), 0.0, 0.22)
    _add(out, pad(_t(2.4), note_hz(root, scale, 4, 1), 2.4,
                  attack=0.08, release=1.0), 0.0, 0.15)
    _add(out, bell(_t(1.5), note_hz(root, scale, 0, 4), "chime", 1.5), 0.68, 0.22)
    _add(out, riser(_t(0.55), 0.55, seed=seed, offset=1701), 0.0, 0.20)
    _add(out, thump(_t(0.8), 120.0, 42.0, decay=10.0, sweep=14.0), 0.0, 0.35)
    return out


def _divine_inspiration(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(3.0)
    # A windchime cascade: high crystal and chime voices over a soft open fifth.
    chimes = (
        (0, 3, 0.02), (7, 3, 0.14), (4, 3, 0.26), (11, 3, 0.40),
        (9, 3, 0.56), (2, 3, 0.74), (14, 3, 0.92), (7, 4, 1.12),
        (4, 4, 1.32), (11, 3, 1.55), (9, 4, 1.78), (0, 4, 2.02),
    )
    for i, (degree, octave, at) in enumerate(chimes):
        timbre = "crystal" if i % 3 else "chime"
        duration = 1.2 + 0.12 * (i % 4)
        _add(out, bell(_t(duration), note_hz(root, scale, degree, octave),
                       timbre, duration), at, 0.24 - 0.008 * i)
    _add(out, pad(_t(2.6), note_hz(root, scale, 0, 2), 2.6,
                  attack=0.15, release=1.0), 0.0, 0.14)
    _add(out, pad(_t(2.6), note_hz(root, scale, 4, 2), 2.6,
                  attack=0.22, release=1.0), 0.0, 0.10)
    _add(out, noise_hit(_t(2.0), decay=1.6, seed=seed, offset=1801, bright=False),
         0.0, 0.07)
    _add(out, bell(_t(1.2), note_hz(root, scale, 0, 4), "chime", 1.2), 1.82, 0.14)
    return out


# ---------------------------------------------------------------------------
# Registry / rendering
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class StingerSpec:
    name: str
    event: str
    description: str
    duration_s: float
    degrees: tuple[int, ...]
    build: Callable[[int, tuple[int, ...], int], np.ndarray]


def stinger_frames(spec: StingerSpec) -> int:
    """Frames in a rendered stinger: musical body plus the fade-out tail."""
    return frame_count(spec.duration_s) + frame_count(FADE_OUT_SECONDS)


def stinger_duration_s(spec: StingerSpec) -> float:
    """Playable length of a rendered stinger, including its fade-out tail."""
    return stinger_frames(spec) / SR


STINGERS: dict[str, StingerSpec] = {
    "nat20": StingerSpec(
        "nat20", "Natural 20",
        "Rising Dm arpeggio, bright bell, short riser.",
        1.8, (0, 2, 4, 6, 7), _nat20,
    ),
    "crit_fail": StingerSpec(
        "crit_fail", "Critical failure",
        "Sour b2 descent, detuned brass, low thud.",
        1.7, (0, 1, 4), _crit_fail,
    ),
    "hit": StingerSpec(
        "hit", "Hit",
        "A player's attack beats the enemy's AC: impact, clang, and a confirming fifth.",
        1.6, (0, 4, 7), _hit,
    ),
    "miss": StingerSpec(
        "miss", "Miss",
        "A player's attack fails to beat AC: an airy swish, a dull thud, and a descending shrug.",
        1.6, (0, 2, 4), _miss,
    ),
    "saving_throw": StingerSpec(
        "saving_throw", "Saving throw",
        "A player rolls an ability against a save DC: dice ticks, a held fifth, an open rise.",
        2.2, (0, 3, 4, 7), _saving_throw,
    ),
    "finishing_blow": StingerSpec(
        "finishing_blow", "How would you like to do this?",
        "Impact, descending Phrygian line, bright finishing shimmer.",
        2.6, (0, 4, 6, 7), _finishing_blow,
    ),
    "failed_death_save": StingerSpec(
        "failed_death_save", "Failed death save",
        "Slowing heartbeat and a low minor-second gong cluster.",
        2.6, (0, 1), _failed_death_save,
    ),
    "succeeded_death_save": StingerSpec(
        "succeeded_death_save", "Succeeded death save",
        "A held fifth and a relieved rise, with a soft breath.",
        2.4, (0, 4, 7), _succeeded_death_save,
    ),
    "perception_check": StingerSpec(
        "perception_check", "Perception check",
        "High attention ping, hush, and a low listening drone.",
        1.8, (0, 4, 7), _perception_check,
    ),
    "roll_for_initiative": StingerSpec(
        "roll_for_initiative", "Roll for initiative",
        "Dice ticks, kick and snare, rising Dm motif.",
        2.2, (0, 2, 4, 7), _roll_for_initiative,
    ),
    "boss_reveal": StingerSpec(
        "boss_reveal", "Boss reveal",
        "Sub swell, stacked brass against the b2, deep gong and timpani.",
        3.6, (0, 1, 4), _boss_reveal,
    ),
    "lair_action": StingerSpec(
        "lair_action", "Lair action",
        "Sub swell, minor-second gong cluster, deep rumble.",
        3.2, (0, 1, 4), _lair_action,
    ),
    "tpk": StingerSpec(
        "tpk", "TPK",
        "Descending Phrygian bell line into a low gong.",
        4.0, (0, 1, 2, 3, 4, 5, 6, 7), _tpk,
    ),
    "level_up": StingerSpec(
        "level_up", "Level up",
        "Ascending Dm7 bell arpeggio over a warm fifth.",
        2.5, (0, 2, 4, 6, 7), _level_up,
    ),
    "recharge_legendary_action": StingerSpec(
        "recharge_legendary_action", "Recharge legendary action",
        "Mechanical tick, rising metallic charge, low pulse.",
        2.2, (0, 2, 4, 7), _recharge_legendary_action,
    ),
    "casting_spell": StingerSpec(
        "casting_spell", "Casting a spell",
        "A rising, band-swept whoosh with two high arcane sparkles.",
        1.8, (0, 4, 7), _casting_spell,
    ),
    "counterspell": StingerSpec(
        "counterspell", "Counterspell",
        "A reverse whoosh sucking inward into a b2 clang and low impact.",
        1.9, (0, 1, 4, 7), _counterspell,
    ),
    "area_of_effect": StingerSpec(
        "area_of_effect", "Area of effect",
        "Six percussive impacts, metal debris, and a low gong.",
        2.4, (0, 2, 4, 7), _area_of_effect,
    ),
    "heroic_inspiration": StingerSpec(
        "heroic_inspiration", "Heroic inspiration",
        "A fast Dm fanfare from D4 to D6 over a heroic open fifth.",
        2.6, (0, 2, 4, 7, 9, 11, 14), _heroic_inspiration,
    ),
    "divine_inspiration": StingerSpec(
        "divine_inspiration", "Divine inspiration",
        "A shimmering windchime cascade over a soft open fifth.",
        3.0, (0, 2, 4, 7, 9, 11, 14), _divine_inspiration,
    ),
}


def build_stinger(
    name: str,
    *,
    root: int = DUNGEON_ROOT,
    scale: tuple[int, ...] = DUNGEON_SCALE,
    seed: int = 11,
    reverb_decay_s: float = 3.4,
    reverb_wet: float = 0.38,
) -> np.ndarray:
    """Build one stinger as a stereo float array at -0.9 dBFS peak.

    The returned array is the musical body followed by a ``FADE_OUT_SECONDS``
    tail.  The tail is appended (not carved out of the body) so the fade never
    truncates the musical idea, and the reverb runs into it before the fade.
    """
    spec = STINGERS[name]
    mono = spec.build(int(root), tuple(scale), int(seed))

    # Trim/pad the body to the declared duration, then extend it with silence.
    # Reverb is applied to the extended buffer, so the tail contains the actual
    # convolution decay instead of reverb being cut at the body boundary.
    n = frame_count(spec.duration_s)
    if len(mono) < n:
        mono = np.pad(mono, (0, n - len(mono)))
    else:
        mono = mono[:n]
    mono -= float(np.mean(mono))

    fade_n = frame_count(FADE_OUT_SECONDS)
    mono = np.pad(mono, (0, fade_n))
    ir = make_ir(seed, reverb_decay_s)
    mono = reverb_full(mono, ir, reverb_wet)
    mono -= float(np.mean(mono))

    delay = frame_count(0.011)
    right = np.concatenate((np.zeros(delay), mono[:-delay])) if delay else mono.copy()
    left = mono
    stereo = np.stack([left, 0.78 * left + 0.22 * right], axis=1)

    # Fade the whole tail to exact silence on both channels.  Because this
    # happens after the reverb and the stereo delay, the last audible moments
    # are a decay rather than a cut, and neither channel ends on a stray sample.
    fade = min(len(stereo), fade_n)
    if fade > 0:
        stereo[-fade:] *= _fade_out_curve(fade)[:, None]

    peak = float(np.max(np.abs(stereo)))
    if peak > 0:
        stereo *= 0.9 / peak
    return stereo


def render_stinger(
    name: str,
    out_dir: str | Path,
    *,
    root: int = DUNGEON_ROOT,
    scale: tuple[int, ...] = DUNGEON_SCALE,
    seed: int = 11,
) -> Path:
    stereo = build_stinger(name, root=root, scale=scale, seed=seed)
    path = Path(out_dir) / f"{name}.wav"
    with WavWriter(path, channels=2) as writer:
        writer.write(stereo[:, 0], stereo[:, 1])
    return path


def render_stinger_library(
    out_dir: str | Path,
    *,
    root: int = DUNGEON_ROOT,
    scale: tuple[int, ...] = DUNGEON_SCALE,
    scale_name: str = DUNGEON_SCALE_NAME,
    seed: int = 11,
    verbose: bool = True,
) -> dict:
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    entries = []
    for name, spec in STINGERS.items():
        path = render_stinger(name, out_dir, root=root, scale=scale, seed=seed)
        entries.append(
            {
                "name": name,
                "event": spec.event,
                "description": spec.description,
                "duration_seconds": round(stinger_duration_s(spec), 3),
                "body_seconds": spec.duration_s,
                "fade_out_seconds": FADE_OUT_SECONDS,
                "scale_degrees": list(spec.degrees),
                "file": path.name,
            }
        )
        if verbose:
            print(
                f"  stinger {name:<18} {stinger_duration_s(spec):.1f}s "
                f"(+{FADE_OUT_SECONDS:.1f}s fade) -> {path}",
                flush=True,
            )
    manifest = {
        "generator": "DeathSaves.rip music engine",
        "version": __version__,
        "sample_rate": SR,
        "seed": int(seed),
        "root_midi": int(root),
        "scale": scale_name,
        "scale_intervals": list(scale),
        "stingers": entries,
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    return manifest
