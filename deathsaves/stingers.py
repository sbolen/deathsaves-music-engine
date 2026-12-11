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
from .instruments import bell, brass, choir, noise_hit, pad, riser, thump, whoosh, wood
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


def _stealth(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.0)
    _add(out, noise_hit(_t(1.6), decay=4.0, seed=seed, offset=2101, bright=False), 0.0, 0.11)
    _add(out, pad(_t(1.8), note_hz(root, scale, 0, 1), 1.8, attack=0.20, release=0.9), 0.0, 0.17)
    for at, amp in ((0.18, 0.24), (0.62, 0.17), (1.05, 0.20)):
        _add(out, thump(_t(0.40), 80.0, 35.0, decay=14.0, sweep=18.0), at, amp)
    for i, (degree, octave) in enumerate(((4, 2), (2, 2), (0, 2))):
        _add(out, bell(_t(0.8), note_hz(root, scale, degree, octave), "pluck", 0.8),
             0.15 + 0.22 * i, 0.22 - 0.03 * i)
    _add(out, bell(_t(0.8), note_hz(root, scale, 0, 4), "chime", 0.8), 1.25, 0.08)
    return out


def _trap_triggered(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.2)
    _add(out, noise_hit(_t(0.08), decay=70.0, seed=seed, offset=2201), 0.0, 0.35)
    _add(out, noise_hit(_t(0.25), decay=22.0, seed=seed, offset=2203), 0.05, 0.40)
    _add(out, thump(_t(0.9), 140.0, 45.0, decay=9.0, sweep=13.0), 0.0, 0.85)
    _add(out, bell(_t(1.2), note_hz(root, scale, 1, 2), "clang", 1.2), 0.08, 0.35)
    for i, degree in enumerate((1, 4, 7)):
        _add(out, bell(_t(0.9), note_hz(root, scale, degree, 2), "chime", 0.9),
             0.35 + 0.10 * i, 0.12)
    _add(out, riser(_t(0.6), 0.6, seed=seed, offset=2221), 0.0, 0.15)
    return out


def _treasure(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.4)
    _add(out, pad(_t(1.8), note_hz(root, scale, 0, 1), 1.8, attack=0.05, release=0.9), 0.0, 0.18)
    for i, (degree, octave) in enumerate(((0, 3), (2, 3), (4, 3), (7, 3), (11, 3))):
        timbre = "chime" if i < 3 else "crystal"
        _add(out, bell(_t(1.2), note_hz(root, scale, degree, octave), timbre, 1.2),
             0.04 + 0.11 * i, 0.32 - 0.02 * i)
    _add(out, bell(_t(1.0), note_hz(root, scale, 7, 4), "crystal", 1.0), 0.62, 0.18)
    _add(out, noise_hit(_t(0.15), decay=30.0, seed=seed, offset=2301), 0.02, 0.08)
    return out


def _healing(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.6)
    _add(out, pad(_t(2.4), note_hz(root, scale, 0, 1), 2.4, attack=0.18, release=1.1), 0.0, 0.24)
    _add(out, pad(_t(2.4), note_hz(root, scale, 4, 1), 2.4, attack=0.28, release=1.1), 0.0, 0.14)
    for i, (degree, octave) in enumerate(((0, 2), (2, 2), (4, 2), (7, 2))):
        _add(out, bell(_t(1.5), note_hz(root, scale, degree, octave), "bell", 1.5),
             0.10 + 0.16 * i, 0.28 - 0.02 * i)
    _add(out, noise_hit(_t(1.4), decay=1.8, seed=seed, offset=2401, bright=False), 0.05, 0.08)
    _add(out, bell(_t(1.0), note_hz(root, scale, 0, 4), "chime", 1.0), 0.95, 0.12)
    return out


def _stabilized(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(3.0)
    for at, amp in ((0.05, 0.90), (0.55, 0.75), (1.25, 0.55), (2.05, 0.35)):
        _add(out, thump(_t(0.9), 68.0, 32.0, decay=6.0, sweep=8.0), at, amp)
    _add(out, pad(_t(2.6), note_hz(root, scale, 0, 1), 2.6, attack=0.10, release=1.1), 0.0, 0.20)
    _add(out, pad(_t(2.6), note_hz(root, scale, 4, 1), 2.6, attack=0.15, release=1.1), 0.0, 0.12)
    _add(out, bell(_t(1.5), note_hz(root, scale, 0, 2), "bell", 1.5), 0.35, 0.22)
    _add(out, bell(_t(1.2), note_hz(root, scale, 4, 2), "chime", 1.2), 0.85, 0.14)
    _add(out, noise_hit(_t(1.8), decay=2.0, seed=seed, offset=2501, bright=False), 0.0, 0.08)
    return out


def _afflicted(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.0)
    line = ((0, 2, 0.00, -60.0), (1, 2, 0.22, -120.0), (4, 1, 0.50, -220.0))
    for degree, octave, at, bend in line:
        _add(out, brass(_t(1.0), note_hz(root, scale, degree, octave), 1.0,
                       bright=0.55, attack=0.01, release=0.45, bend_cents=bend), at, 0.38)
    _add(out, thump(_t(0.8), 130.0, 40.0, decay=8.0, sweep=12.0), 0.0, 0.65)
    _add(out, bell(_t(1.4), note_hz(root, scale, 1, 1), "gong", 1.4), 0.15, 0.32)
    _add(out, noise_hit(_t(0.2), decay=24.0, seed=seed, offset=2601), 0.0, 0.28)
    return out


def _insight(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.0)
    _add(out, noise_hit(_t(1.5), decay=3.0, seed=seed, offset=2701, bright=False), 0.0, 0.10)
    _add(out, pad(_t(1.8), note_hz(root, scale, 0, 1), 1.8, attack=0.06, release=0.9), 0.0, 0.14)
    _add(out, bell(_t(1.5), note_hz(root, scale, 0, 4), "chime", 1.5), 0.02, 0.32)
    _add(out, bell(_t(1.1), note_hz(root, scale, 4, 3), "crystal", 1.1), 0.25, 0.18)
    _add(out, bell(_t(1.0), note_hz(root, scale, 2, 3), "bell", 1.0), 0.48, 0.14)
    return out


def _legendary_resistance(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(3.2)
    _add(out, whoosh(_t(1.5), 1.5, seed=seed, offset=2801, reverse=True, bright=0.4), 0.0, 0.55)
    _add(out, thump(_t(1.6), 75.0, 28.0, decay=1.6, sweep=2.8), 1.15, 0.95)
    _add(out, bell(_t(2.2), note_hz(root, scale, 0, 1), "gong", 2.2), 1.18, 0.68)
    _add(out, brass(_t(1.8), note_hz(root, scale, 1, 1), 1.8,
                   bright=0.5, attack=0.02, release=0.6, bend_cents=-120.0), 1.20, 0.35)
    _add(out, noise_hit(_t(0.2), decay=26.0, seed=seed, offset=2821), 1.16, 0.30)
    _add(out, pad(_t(2.4), note_hz(root, scale, 0, 0), 2.4, attack=0.30, release=1.2), 0.0, 0.18)
    return out


def _secret_door(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.4)
    _add(out, noise_hit(_t(1.6), decay=3.0, seed=seed, offset=2901, bright=False), 0.0, 0.18)
    _add(out, thump(_t(1.0), 70.0, 30.0, decay=3.0, sweep=5.0), 0.05, 0.55)
    _add(out, bell(_t(1.8), note_hz(root, scale, 0, 1), "stone", 1.8), 0.12, 0.30)
    _add(out, bell(_t(1.3), note_hz(root, scale, 4, 3), "chime", 1.3), 1.00, 0.20)
    _add(out, pad(_t(1.8), note_hz(root, scale, 0, 1), 1.8, attack=0.10, release=0.9), 0.0, 0.12)
    return out


def _lock_picked(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.0)
    for i in range(5):
        _add(out, noise_hit(_t(0.04), decay=110.0, seed=seed, offset=3001 + i * 11),
             0.10 + 0.12 * i, 0.08)
        _add(out, thump(_t(0.12), 420.0, 180.0, decay=40.0, sweep=50.0),
             0.10 + 0.12 * i, 0.12)
    _add(out, bell(_t(0.8), note_hz(root, scale, 0, 3), "pluck", 0.8), 0.75, 0.22)
    _add(out, bell(_t(1.0), note_hz(root, scale, 4, 3), "chime", 1.0), 0.92, 0.15)
    return out


def _puzzle_solved(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.6)
    notes = ((0, 2), (2, 2), (4, 2), (7, 2))
    for i, (degree, octave) in enumerate(notes):
        timbre = "pluck" if i < 3 else "bell"
        _add(out, bell(_t(1.0), note_hz(root, scale, degree, octave), timbre, 1.0),
             0.05 + 0.14 * i, 0.26)
    _add(out, pad(_t(2.2), note_hz(root, scale, 0, 1), 2.2, attack=0.12, release=1.0), 0.0, 0.18)
    _add(out, pad(_t(2.2), note_hz(root, scale, 4, 1), 2.2, attack=0.18, release=1.0), 0.0, 0.12)
    _add(out, bell(_t(1.2), note_hz(root, scale, 0, 4), "chime", 1.2), 0.65, 0.15)
    return out


def _ambush(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(1.8)
    _add(out, noise_hit(_t(1.2), decay=5.0, seed=seed, offset=3101, bright=False), 0.0, 0.10)
    _add(out, thump(_t(0.9), 110.0, 40.0, decay=8.0, sweep=12.0), 0.05, 0.85)
    _add(out, noise_hit(_t(0.18), decay=28.0, seed=seed, offset=3111), 0.05, 0.38)
    _add(out, bell(_t(1.0), note_hz(root, scale, 1, 2), "clang", 1.0), 0.08, 0.28)
    _add(out, riser(_t(0.7), 0.7, seed=seed, offset=3121), 0.0, 0.18)
    return out


def _persuasion(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.4)
    _add(out, pad(_t(2.2), note_hz(root, scale, 0, 1), 2.2, attack=0.12, release=1.0), 0.0, 0.18)
    _add(out, pad(_t(2.2), note_hz(root, scale, 4, 1), 2.2, attack=0.18, release=1.0), 0.0, 0.12)
    for i, (degree, octave) in enumerate(((0, 2), (2, 2), (4, 2), (7, 2))):
        _add(out, bell(_t(1.2), note_hz(root, scale, degree, octave), "bell", 1.2),
             0.05 + 0.18 * i, 0.26 - 0.02 * i)
    _add(out, bell(_t(1.0), note_hz(root, scale, 0, 3), "chime", 1.0), 0.72, 0.12)
    return out


def _intimidation(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.2)
    _add(out, thump(_t(1.2), 90.0, 35.0, decay=5.0, sweep=7.0), 0.0, 0.85)
    _add(out, brass(_t(1.6), note_hz(root, scale, 0, 1), 1.6,
                   bright=0.45, attack=0.04, release=0.6), 0.05, 0.40)
    _add(out, brass(_t(1.6), note_hz(root, scale, 1, 1), 1.6,
                   bright=0.45, attack=0.04, release=0.6), 0.08, 0.32)
    _add(out, bell(_t(1.6), note_hz(root, scale, 1, 1), "gong", 1.6), 0.12, 0.38)
    _add(out, noise_hit(_t(0.3), decay=18.0, seed=seed, offset=3201), 0.0, 0.20)
    return out


def _deception(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.0)
    line = ((0, 2, 0.00, -40.0), (2, 2, 0.18, -80.0),
            (4, 2, 0.36, -140.0), (3, 2, 0.58, -200.0))
    for degree, octave, at, bend in line:
        _add(out, brass(_t(0.9), note_hz(root, scale, degree, octave), 0.9,
                       bright=0.50, attack=0.01, release=0.40, bend_cents=bend), at, 0.30)
    _add(out, noise_hit(_t(0.8), decay=8.0, seed=seed, offset=3301, bright=False), 0.0, 0.12)
    _add(out, bell(_t(1.0), note_hz(root, scale, 3, 2), "pluck", 1.0), 0.75, 0.20)
    return out


def _dispel_magic(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.0)
    _add(out, whoosh(_t(1.2), 1.2, seed=seed, offset=3401, reverse=True, bright=0.7), 0.0, 0.55)
    _add(out, bell(_t(1.2), note_hz(root, scale, 1, 2), "clang", 1.2), 0.75, 0.35)
    _add(out, bell(_t(1.4), note_hz(root, scale, 0, 3), "crystal", 1.4), 0.80, 0.20)
    _add(out, noise_hit(_t(0.3), decay=18.0, seed=seed, offset=3421), 0.78, 0.30)
    _add(out, pad(_t(1.6), note_hz(root, scale, 0, 1), 1.6, attack=0.10, release=0.8), 0.0, 0.12)
    return out


def _summon(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.8)
    _add(out, riser(_t(1.2), 1.2, seed=seed, offset=3501), 0.0, 0.35)
    _add(out, pad(_t(2.2), note_hz(root, scale, 0, 1), 2.2, attack=0.40, release=1.0), 0.0, 0.18)
    _add(out, pad(_t(2.2), note_hz(root, scale, 4, 1), 2.2, attack=0.50, release=1.0), 0.0, 0.12)
    for i, (degree, octave) in enumerate(((0, 3), (2, 3), (4, 3), (7, 3))):
        _add(out, bell(_t(1.2), note_hz(root, scale, degree, octave), "crystal", 1.2),
             0.55 + 0.12 * i, 0.24)
    _add(out, thump(_t(0.8), 90.0, 35.0, decay=6.0, sweep=9.0), 0.90, 0.40)
    return out


def _teleport(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.0)
    _add(out, whoosh(_t(1.0), 1.0, seed=seed, offset=3601, reverse=True, bright=0.8), 0.0, 0.50)
    _add(out, thump(_t(0.6), 90.0, 35.0, decay=8.0, sweep=12.0), 0.55, 0.60)
    _add(out, bell(_t(1.2), note_hz(root, scale, 0, 3), "crystal", 1.2), 0.58, 0.28)
    _add(out, bell(_t(1.0), note_hz(root, scale, 4, 3), "chime", 1.0), 0.78, 0.15)
    return out


def _banish(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.4)
    _add(out, whoosh(_t(1.4), 1.4, seed=seed, offset=3701, reverse=True, bright=0.4), 0.0, 0.45)
    _add(out, brass(_t(1.6), note_hz(root, scale, 0, 1), 1.6,
                   bright=0.45, attack=0.02, release=0.8, bend_cents=-300.0), 0.20, 0.35)
    _add(out, bell(_t(1.6), note_hz(root, scale, 1, 1), "gong", 1.6), 0.30, 0.30)
    _add(out, noise_hit(_t(1.2), decay=3.0, seed=seed, offset=3721, bright=False), 0.40, 0.15)
    _add(out, pad(_t(1.8), note_hz(root, scale, 0, 0), 1.8, attack=0.10, release=1.0), 0.0, 0.14)
    return out


def _ritual_complete(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(3.6)
    _add(out, riser(_t(1.8), 1.8, seed=seed, offset=3801), 0.0, 0.25)
    for i, (degree, octave) in enumerate(((0, 2), (2, 2), (4, 2), (7, 2), (11, 2), (14, 2))):
        timbre = "bell" if i < 4 else "crystal"
        _add(out, bell(_t(1.4), note_hz(root, scale, degree, octave), timbre, 1.4),
             0.10 + 0.28 * i, 0.24 - 0.01 * i)
    _add(out, pad(_t(3.0), note_hz(root, scale, 0, 1), 3.0, attack=0.60, release=1.2), 0.0, 0.20)
    _add(out, bell(_t(2.0), note_hz(root, scale, 0, 1), "gong", 2.0), 2.20, 0.45)
    _add(out, noise_hit(_t(2.0), decay=1.5, seed=seed, offset=3821, bright=False), 0.0, 0.08)
    return out


def _villain_phase(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(3.2)
    _add(out, pad(_t(2.8), note_hz(root, scale, 0, 0), 2.8, attack=0.60, release=1.0), 0.0, 0.35)
    _add(out, bell(_t(2.2), note_hz(root, scale, 0, 1), "gong", 2.2), 0.20, 0.50)
    for i, degree in enumerate((1, 4, 6)):
        _add(out, brass(_t(1.8), note_hz(root, scale, degree, 1), 1.8,
                       bright=0.50, attack=0.30, release=0.7), 0.60 + 0.08 * i, 0.24)
    _add(out, riser(_t(1.2), 1.2, seed=seed, offset=3901), 0.80, 0.20)
    _add(out, thump(_t(1.4), 75.0, 30.0, decay=1.5, sweep=2.5), 1.00, 0.70)
    return out


def _escape(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.2)
    for at, amp in ((0.00, 0.30), (0.18, 0.25), (0.34, 0.20)):
        _add(out, thump(_t(0.3), 150.0, 70.0, decay=18.0, sweep=20.0), at, amp)
    _add(out, whoosh(_t(1.4), 1.4, seed=seed, offset=4001, bright=0.5), 0.20, 0.35)
    for i, (degree, octave) in enumerate(((4, 2), (2, 2), (0, 2))):
        _add(out, bell(_t(1.0), note_hz(root, scale, degree, octave), "pluck", 1.0),
             0.40 + 0.20 * i, 0.20 - 0.03 * i)
    return out


def _capture(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.6)
    _add(out, thump(_t(1.0), 120.0, 45.0, decay=8.0, sweep=12.0), 0.0, 0.85)
    _add(out, noise_hit(_t(0.2), decay=26.0, seed=seed, offset=4101), 0.0, 0.35)
    for i, (degree, octave) in enumerate(((7, 2), (4, 2), (2, 2), (0, 2))):
        timbre = "clang" if i == 0 else "bell"
        _add(out, bell(_t(1.4), note_hz(root, scale, degree, octave), timbre, 1.4),
             0.05 + 0.18 * i, 0.30 - 0.02 * i)
    _add(out, bell(_t(1.4), note_hz(root, scale, 0, 1), "gong", 1.4), 0.70, 0.35)
    _add(out, noise_hit(_t(1.0), decay=5.0, seed=seed, offset=4121, bright=False), 0.50, 0.12)
    return out


def _minion_summon(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.8)
    for i in range(3):
        _add(out, riser(_t(0.8), 0.8, seed=seed, offset=4201 + i * 13), 0.0 + 0.35 * i, 0.18)
        _add(out, bell(_t(1.0), note_hz(root, scale, 0 + 2 * i, 2), "clang", 1.0),
             0.25 + 0.35 * i, 0.22)
    _add(out, pad(_t(2.4), note_hz(root, scale, 0, 1), 2.4, attack=0.30, release=1.0), 0.0, 0.18)
    _add(out, thump(_t(0.8), 90.0, 35.0, decay=6.0, sweep=9.0), 1.00, 0.40)
    return out


def _revived(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(3.0)
    _add(out, noise_hit(_t(1.4), decay=2.0, seed=seed, offset=4301, bright=False), 0.0, 0.16)
    for at, amp in ((0.20, 0.50), (0.70, 0.65), (1.30, 0.75), (1.90, 0.55)):
        _add(out, thump(_t(0.8), 68.0, 32.0, decay=6.0, sweep=8.0), at, amp)
    _add(out, pad(_t(2.6), note_hz(root, scale, 0, 1), 2.6, attack=0.20, release=1.1), 0.0, 0.22)
    _add(out, pad(_t(2.6), note_hz(root, scale, 4, 1), 2.6, attack=0.30, release=1.1), 0.0, 0.14)
    _add(out, bell(_t(1.4), note_hz(root, scale, 0, 2), "bell", 1.4), 1.20, 0.18)
    return out


def _last_words(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(3.4)
    _add(out, noise_hit(_t(2.0), decay=2.0, seed=seed, offset=4401, bright=False), 0.0, 0.08)
    _add(out, pad(_t(3.0), note_hz(root, scale, 0, 1), 3.0, attack=0.50, release=1.4), 0.0, 0.18)
    _add(out, bell(_t(2.0), note_hz(root, scale, 0, 2), "bell", 2.0), 0.15, 0.22)
    _add(out, bell(_t(1.8), note_hz(root, scale, 4, 1), "gong", 1.8), 1.60, 0.28)
    return out


def _session_start(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.4)
    for i, (degree, octave) in enumerate(((0, 2), (2, 2), (4, 2), (7, 2))):
        _add(out, bell(_t(1.2), note_hz(root, scale, degree, octave), "bell", 1.2),
             0.02 + 0.14 * i, 0.30)
    _add(out, pad(_t(2.0), note_hz(root, scale, 0, 1), 2.0, attack=0.15, release=1.0), 0.0, 0.18)
    _add(out, pad(_t(2.0), note_hz(root, scale, 4, 1), 2.0, attack=0.20, release=1.0), 0.0, 0.10)
    _add(out, bell(_t(1.0), note_hz(root, scale, 0, 3), "chime", 1.0), 0.65, 0.12)
    return out


def _session_recap(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.8)
    for i, (degree, octave) in enumerate(((7, 2), (4, 2), (2, 2), (0, 2))):
        _add(out, bell(_t(1.4), note_hz(root, scale, degree, octave), "bell", 1.4),
             0.03 + 0.18 * i, 0.28 - 0.02 * i)
    _add(out, pad(_t(2.4), note_hz(root, scale, 0, 1), 2.4, attack=0.10, release=1.0), 0.0, 0.18)
    _add(out, pad(_t(2.4), note_hz(root, scale, 4, 1), 2.4, attack=0.15, release=1.0), 0.0, 0.10)
    _add(out, bell(_t(1.2), note_hz(root, scale, 0, 3), "chime", 1.2), 0.80, 0.14)
    return out


def _long_rest(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(3.0)
    _add(out, noise_hit(_t(2.4), decay=1.2, seed=seed, offset=4501, bright=False), 0.0, 0.08)
    _add(out, pad(_t(2.8), note_hz(root, scale, 0, 1), 2.8, attack=0.50, release=1.3), 0.0, 0.20)
    _add(out, pad(_t(2.8), note_hz(root, scale, 4, 1), 2.8, attack=0.60, release=1.3), 0.0, 0.12)
    _add(out, bell(_t(1.6), note_hz(root, scale, 0, 3), "chime", 1.6), 0.90, 0.16)
    _add(out, bell(_t(1.4), note_hz(root, scale, 4, 3), "crystal", 1.4), 1.30, 0.12)
    return out


def _downed(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.6)
    # The hit that drops a character, then a heartbeat that misses a beat.
    _add(out, thump(_t(1.0), 120.0, 34.0, decay=5.0, sweep=8.0), 0.0, 0.90)
    _add(out, noise_hit(_t(0.18), decay=26.0, seed=seed, offset=4601), 0.0, 0.40)
    for at, amp in ((0.30, 0.85), (0.62, 0.70), (1.55, 0.45)):
        _add(out, thump(_t(0.70), 62.0, 30.0, decay=10.0, sweep=12.0), at, amp)
    # A bell falls from the fifth through the root to the b2.
    for i, (degree, octave) in enumerate(((4, 2), (2, 2), (1, 1), (0, 1))):
        _add(out, bell(_t(1.4), note_hz(root, scale, degree, octave), "bell", 1.4),
             0.06 + 0.30 * i, 0.30 - 0.04 * i)
    _add(out, pad(_t(2.2), note_hz(root, scale, 0, 0), 2.2,
                  attack=0.05, release=1.2), 0.0, 0.20)
    _add(out, bell(_t(1.6), note_hz(root, scale, 0, 1), "gong", 1.6), 1.30, 0.35)
    return out


def _concentration_broken(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.2)
    # A held fifth wavers like a spell under strain...
    _add(out, pad(_t(1.4), note_hz(root, scale, 0, 1), 1.4,
                  attack=0.30, release=0.5), 0.0, 0.22)
    _add(out, pad(_t(1.4), note_hz(root, scale, 4, 1), 1.4,
                  attack=0.36, release=0.5), 0.0, 0.15)
    _add(out, pad(_t(1.4), note_hz(root, scale, 7, 1), 1.4,
                  attack=0.42, release=0.5), 0.0, 0.08)
    # ...the pitch bends out, and the harmonic shatters.
    _add(out, brass(_t(1.1), note_hz(root, scale, 4, 1), 1.1,
                    bright=0.55, attack=0.01, release=0.6, bend_cents=-220.0),
         0.86, 0.40)
    _add(out, thump(_t(0.7), 140.0, 42.0, decay=12.0, sweep=16.0), 0.92, 0.55)
    _add(out, bell(_t(1.2), note_hz(root, scale, 1, 2), "clang", 1.2), 0.93, 0.40)
    _add(out, bell(_t(1.1), note_hz(root, scale, 0, 4), "crystal", 1.1), 0.98, 0.20)
    _add(out, noise_hit(_t(0.20), decay=26.0, seed=seed, offset=4701), 0.90, 0.28)
    _add(out, noise_hit(_t(0.9), decay=4.0, seed=seed, offset=4711, bright=False),
         1.10, 0.08)
    return out


def _character_death(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(3.4)
    # One low toll, a breath, and a second toll that never resolves.
    _add(out, bell(_t(3.0), note_hz(root, scale, 0, 0), "gong", 3.0), 0.0, 0.70)
    _add(out, thump(_t(1.2), 58.0, 28.0, decay=3.0, sweep=4.0), 0.0, 0.60)
    _add(out, noise_hit(_t(2.2), decay=1.6, seed=seed, offset=4801, bright=False),
         0.0, 0.08)
    _add(out, pad(_t(3.0), note_hz(root, scale, 0, 1), 3.0,
                  attack=0.20, release=1.5), 0.0, 0.20)
    _add(out, bell(_t(2.2), note_hz(root, scale, 1, 1), "gong", 2.2), 1.15, 0.40)
    _add(out, bell(_t(1.6), note_hz(root, scale, 0, 2), "bell", 1.6), 2.10, 0.14)
    return out


def _short_rest(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.6)
    # Gear hits the floor, a canteen is uncorked, and the table exhales.
    _add(out, noise_hit(_t(1.8), decay=2.2, seed=seed, offset=4901, bright=False),
         0.0, 0.10)
    for at, amp in ((0.10, 0.28), (0.22, 0.22), (0.34, 0.16)):
        _add(out, thump(_t(0.30), 220.0, 90.0, decay=28.0, sweep=34.0), at, amp)
    _add(out, wood(_t(0.5), seed=seed, offset=4911), 0.16, 0.10)
    _add(out, noise_hit(_t(0.5), decay=9.0, seed=seed, offset=4921, bright=False),
         0.20, 0.08)
    _add(out, pad(_t(2.3), note_hz(root, scale, 0, 1), 2.3,
                  attack=0.25, release=1.2), 0.0, 0.20)
    _add(out, pad(_t(2.3), note_hz(root, scale, 4, 1), 2.3,
                  attack=0.32, release=1.2), 0.0, 0.12)
    for i, (degree, octave) in enumerate(((0, 2), (2, 2), (4, 2))):
        _add(out, bell(_t(1.2), note_hz(root, scale, degree, octave), "bell", 1.2),
             0.55 + 0.16 * i, 0.20 - 0.02 * i)
    return out


def _session_end(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(3.2)
    # The night's motif descends and hangs on the b2...
    for i, (degree, octave) in enumerate(((7, 2), (4, 2), (2, 2), (1, 2))):
        _add(out, bell(_t(1.8), note_hz(root, scale, degree, octave), "bell", 1.8),
             0.04 + 0.30 * i, 0.28 - 0.02 * i)
    _add(out, pad(_t(2.8), note_hz(root, scale, 0, 1), 2.8,
                  attack=0.25, release=1.4), 0.0, 0.18)
    _add(out, pad(_t(2.8), note_hz(root, scale, 1, 1), 2.8,
                  attack=0.35, release=1.4), 0.0, 0.10)
    _add(out, bell(_t(1.4), note_hz(root, scale, 1, 1), "gong", 1.4), 1.85, 0.26)
    # ...and the book closes.
    _add(out, thump(_t(0.5), 180.0, 70.0, decay=20.0, sweep=24.0), 2.45, 0.35)
    _add(out, noise_hit(_t(0.30), decay=18.0, seed=seed, offset=5001, bright=False),
         2.46, 0.20)
    return out


def _wild_magic(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.8)
    # Pitch keeps slipping: a rising run detunes against itself.
    _add(out, riser(_t(1.1), 1.1, seed=seed, offset=5101), 0.0, 0.30)
    line = ((0, 2, 0.00, 120.0), (4, 2, 0.22, -160.0), (1, 2, 0.44, 90.0),
            (6, 2, 0.66, -210.0), (4, 2, 0.88, 260.0))
    for degree, octave, at, bend in line:
        _add(out, brass(_t(1.0), note_hz(root, scale, degree, octave), 1.0,
                       bright=0.62, attack=0.01, release=0.5, bend_cents=bend),
             at, 0.26)
    # The surge lands on the b2 and scatters into glass.
    _add(out, bell(_t(1.6), note_hz(root, scale, 1, 2), "clang", 1.6), 1.10, 0.42)
    _add(out, thump(_t(0.8), 150.0, 48.0, decay=10.0, sweep=14.0), 1.12, 0.55)
    _add(out, noise_hit(_t(0.22), decay=24.0, seed=seed, offset=5121), 1.10, 0.30)
    scatter = ((0, 4, 1.35), (4, 3, 1.50), (1, 4, 1.66), (7, 4, 1.84),
               (2, 4, 2.02), (14, 4, 2.22))
    for i, (degree, octave, at) in enumerate(scatter):
        _add(out, bell(_t(0.7), note_hz(root, scale, degree, octave), "crystal", 0.7),
             at, 0.13 - 0.01 * i)
    _add(out, pad(_t(2.4), note_hz(root, scale, 0, 0), 2.4,
                  attack=0.05, release=1.0), 0.0, 0.18)
    return out


def _divine_intervention(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(3.6)
    # A low drone opens into a choir on the root and fifth.
    _add(out, pad(_t(3.2), note_hz(root, scale, 0, -1), 3.2,
                  attack=1.10, release=1.2), 0.0, 0.42)
    _add(out, choir(_t(2.6), note_hz(root, scale, 0, 1), 2.6,
                    vibrato_hz=0.13, vibrato_cents=5.0), 0.35, 0.30)
    _add(out, choir(_t(2.6), note_hz(root, scale, 4, 1), 2.6,
                    vibrato_hz=0.11, vibrato_cents=6.0), 0.50, 0.22)
    _add(out, choir(_t(2.4), note_hz(root, scale, 7, 1), 2.4,
                    vibrato_hz=0.09, vibrato_cents=4.0), 0.70, 0.16)
    _add(out, riser(_t(1.4), 1.4, seed=seed, offset=5201), 0.0, 0.16)
    # One high bell answers.
    _add(out, bell(_t(2.2), note_hz(root, scale, 0, 4), "chime", 2.2), 1.45, 0.34)
    _add(out, bell(_t(1.8), note_hz(root, scale, 4, 4), "crystal", 1.8), 1.62, 0.18)
    _add(out, noise_hit(_t(2.4), decay=1.4, seed=seed, offset=5221, bright=False),
         0.0, 0.07)
    return out


def _skill_challenge(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.4)
    # A clock ticks, then compresses as the attempt slips away.
    for i, at in enumerate((0.00, 0.24, 0.44, 0.60, 0.72, 0.81)):
        _add(out, noise_hit(_t(0.04), decay=120.0, seed=seed, offset=5301 + i * 9),
             at, 0.10 + 0.015 * i)
        _add(out, thump(_t(0.10), 520.0, 260.0, decay=60.0, sweep=70.0), at, 0.06)
    # The pulse tightens under a held, unresolved chord.
    _add(out, pad(_t(2.0), note_hz(root, scale, 0, 1), 2.0,
                  attack=0.08, release=0.9), 0.0, 0.18)
    _add(out, pad(_t(2.0), note_hz(root, scale, 1, 1), 2.0,
                  attack=0.10, release=0.9), 0.0, 0.12)
    for i, at in enumerate((0.20, 0.52, 0.80, 1.02)):
        _add(out, thump(_t(0.5), 90.0, 38.0, decay=9.0, sweep=12.0),
             at, 0.35 + 0.05 * i)
    # The last tick is the failure.
    _add(out, bell(_t(1.2), note_hz(root, scale, 1, 2), "clang", 1.2), 1.28, 0.34)
    _add(out, thump(_t(0.7), 120.0, 40.0, decay=10.0, sweep=14.0), 1.30, 0.55)
    _add(out, noise_hit(_t(0.25), decay=22.0, seed=seed, offset=5341), 1.29, 0.22)
    return out


def _clue_found(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.0)
    # A page turns, a hush, and a low rising third of understanding.
    _add(out, noise_hit(_t(0.10), decay=60.0, seed=seed, offset=5401, bright=False),
         0.02, 0.18)
    _add(out, noise_hit(_t(0.45), decay=10.0, seed=seed, offset=5411, bright=False),
         0.06, 0.10)
    _add(out, pad(_t(1.8), note_hz(root, scale, 0, 1), 1.8,
                  attack=0.08, release=0.9), 0.0, 0.14)
    _add(out, bell(_t(1.4), note_hz(root, scale, 0, 2), "bell", 1.4), 0.24, 0.26)
    _add(out, bell(_t(1.2), note_hz(root, scale, 2, 2), "bell", 1.2), 0.42, 0.20)
    _add(out, bell(_t(1.0), note_hz(root, scale, 4, 2), "chime", 1.0), 0.62, 0.14)
    _add(out, bell(_t(0.9), note_hz(root, scale, 0, 3), "crystal", 0.9), 0.86, 0.10)
    return out


def _lie_detected(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(2.2)
    # A slippery run slides down...
    line = ((0, 2, 0.00, -40.0), (2, 2, 0.16, -90.0), (3, 2, 0.32, -150.0),
            (4, 2, 0.48, -210.0), (3, 2, 0.64, -280.0))
    for degree, octave, at, bend in line:
        _add(out, brass(_t(0.7), note_hz(root, scale, degree, octave), 0.7,
                       bright=0.50, attack=0.01, release=0.35, bend_cents=bend),
             at, 0.24)
    _add(out, noise_hit(_t(0.7), decay=8.0, seed=seed, offset=5501, bright=False),
         0.0, 0.10)
    # ...and lands on a hard unison.
    _add(out, bell(_t(1.4), note_hz(root, scale, 0, 2), "clang", 1.4), 0.82, 0.42)
    _add(out, thump(_t(0.7), 130.0, 45.0, decay=11.0, sweep=15.0), 0.84, 0.60)
    _add(out, bell(_t(1.0), note_hz(root, scale, 0, 3), "crystal", 1.0), 0.90, 0.16)
    _add(out, noise_hit(_t(0.2), decay=26.0, seed=seed, offset=5511), 0.83, 0.25)
    return out


def _boss_defeated(root: int, scale: tuple[int, ...], seed: int) -> np.ndarray:
    out = _buf(3.8)
    # A bright open chord breaks over the villain...
    for i, (degree, octave) in enumerate(((0, 1), (4, 1), (7, 1))):
        _add(out, brass(_t(1.6), note_hz(root, scale, degree, octave), 1.6,
                       bright=0.50, attack=0.06, release=0.8), 0.05 + 0.03 * i, 0.28)
    _add(out, thump(_t(1.2), 90.0, 32.0, decay=5.0, sweep=7.0), 0.05, 0.65)
    # ...then the minor cadence falls and the hall goes quiet.
    for i, (degree, octave) in enumerate(((7, 2), (4, 2), (2, 2), (1, 2), (0, 1))):
        _add(out, bell(_t(1.8), note_hz(root, scale, degree, octave), "bell", 1.8),
             0.55 + 0.30 * i, 0.32 - 0.03 * i)
    _add(out, bell(_t(2.6), note_hz(root, scale, 0, 0), "gong", 2.6), 1.80, 0.60)
    _add(out, thump(_t(1.4), 70.0, 28.0, decay=2.0, sweep=3.0), 1.80, 0.70)
    _add(out, pad(_t(3.2), note_hz(root, scale, 0, 0), 3.2,
                  attack=0.30, release=1.4), 0.0, 0.16)
    _add(out, noise_hit(_t(2.4), decay=1.2, seed=seed, offset=5601, bright=False),
         2.60, 0.08)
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

    @property
    def category(self) -> str:
        return STINGER_CATEGORIES.get(self.name, "table")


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
    "stealth": StingerSpec(
        "stealth", "Stealth success",
        "A hush, soft footfalls, and a sneaky descending pluck line.",
        2.0, (0, 2, 4, 7), _stealth,
    ),
    "trap_triggered": StingerSpec(
        "trap_triggered", "Trap triggered",
        "A mechanical snap, low impact, and a sour alarm shimmer.",
        2.2, (0, 1, 4, 7), _trap_triggered,
    ),
    "treasure": StingerSpec(
        "treasure", "Treasure",
        "A bright bell and crystal arpeggio over a warm pad.",
        2.4, (0, 2, 4, 7, 11), _treasure,
    ),
    "healing": StingerSpec(
        "healing", "Healing",
        "A warm rising pad, soft bells, and a relieved breath.",
        2.6, (0, 2, 4, 7), _healing,
    ),
    "stabilized": StingerSpec(
        "stabilized", "Stabilized",
        "A slowing heartbeat resolves into a held fifth and relief.",
        3.0, (0, 4, 7), _stabilized,
    ),
    "afflicted": StingerSpec(
        "afflicted", "Condition applied",
        "A sour b2 brass fall, low thump, and unstable gong tail.",
        2.0, (0, 1, 4), _afflicted,
    ),
    "insight": StingerSpec(
        "insight", "Insight",
        "A clear high bell, a hush, and a rising third of understanding.",
        2.0, (0, 2, 4, 7), _insight,
    ),
    "legendary_resistance": StingerSpec(
        "legendary_resistance", "Legendary resistance",
        "A reverse suck-in into a huge gong and a flat refusal.",
        3.2, (0, 1, 4), _legendary_resistance,
    ),
    "secret_door": StingerSpec(
        "secret_door", "Secret door",
        "Stone shifts, a low rumble, and a reveal chime.",
        2.4, (0, 4, 7), _secret_door,
    ),
    "lock_picked": StingerSpec(
        "lock_picked", "Lock picked",
        "Delicate ticks, a final click, and a tiny flourish.",
        2.0, (0, 4, 7), _lock_picked,
    ),
    "puzzle_solved": StingerSpec(
        "puzzle_solved", "Puzzle solved",
        "Interlocking notes resolve into a warm chord.",
        2.6, (0, 2, 4, 7), _puzzle_solved,
    ),
    "ambush": StingerSpec(
        "ambush", "Ambush",
        "A sudden hush, low impact, and a rising threat.",
        1.8, (0, 1, 4), _ambush,
    ),
    "persuasion": StingerSpec(
        "persuasion", "Persuasion",
        "A warm cadence resolving upward to a confident close.",
        2.4, (0, 2, 4, 7), _persuasion,
    ),
    "intimidation": StingerSpec(
        "intimidation", "Intimidation",
        "Low brass, a minor second, and a heavy pulse.",
        2.2, (0, 1, 4), _intimidation,
    ),
    "deception": StingerSpec(
        "deception", "Deception",
        "A slippery descending run that never quite resolves.",
        2.0, (0, 2, 3, 4), _deception,
    ),
    "dispel_magic": StingerSpec(
        "dispel_magic", "Dispel magic",
        "A reverse whoosh, crystal shatter, and an unweaving tail.",
        2.0, (0, 1, 4), _dispel_magic,
    ),
    "summon": StingerSpec(
        "summon", "Summon",
        "A rising cluster blooms into a portal and arrival accent.",
        2.8, (0, 2, 4, 7), _summon,
    ),
    "teleport": StingerSpec(
        "teleport", "Teleport",
        "A fold-in whoosh and a bright arrival chime.",
        2.0, (0, 4, 7), _teleport,
    ),
    "banish": StingerSpec(
        "banish", "Banish",
        "A collapsing tone and a sucked-out tail.",
        2.4, (0, 1, 4), _banish,
    ),
    "ritual_complete": StingerSpec(
        "ritual_complete", "Ritual complete",
        "A long rising pattern into a final gong.",
        3.6, (0, 2, 4, 7, 11, 14), _ritual_complete,
    ),
    "villain_phase": StingerSpec(
        "villain_phase", "Villain phase change",
        "A low gong, rising dissonance, and a second-phase reveal.",
        3.2, (0, 1, 4, 6), _villain_phase,
    ),
    "escape": StingerSpec(
        "escape", "Escape",
        "Hurried footsteps, a whoosh, and a fading motif.",
        2.2, (0, 2, 4), _escape,
    ),
    "capture": StingerSpec(
        "capture", "Capture",
        "Impact, chains, and a descending line into a low gong.",
        2.6, (0, 2, 4, 7), _capture,
    ),
    "minion_summon": StingerSpec(
        "minion_summon", "Summon minions",
        "Three overlapping summons and a low arrival pulse.",
        2.8, (0, 2, 4), _minion_summon,
    ),
    "revived": StingerSpec(
        "revived", "Revived",
        "A gasp, a returning heartbeat, and a warm chord.",
        3.0, (0, 4, 7), _revived,
    ),
    "last_words": StingerSpec(
        "last_words", "Last words",
        "A sparse held note, breath, and a final low bell.",
        3.4, (0, 4, 7), _last_words,
    ),
    "session_start": StingerSpec(
        "session_start", "Session start",
        "A short warm motif for the top of the session.",
        2.4, (0, 2, 4, 7), _session_start,
    ),
    "session_recap": StingerSpec(
        "session_recap", "Session recap",
        "A resolving cadence for the “previously on…” beat.",
        2.8, (0, 2, 4, 7), _session_recap,
    ),
    "long_rest": StingerSpec(
        "long_rest", "Long rest",
        "A slow exhale, dawn chime, and restored drone.",
        3.0, (0, 4, 7), _long_rest,
    ),
    "downed": StingerSpec(
        "downed", "A character drops to 0 HP",
        "An impact, a heartbeat that misses a beat, and a bell falling to the floor.",
        2.6, (0, 1, 2, 4), _downed,
    ),
    "concentration_broken": StingerSpec(
        "concentration_broken", "Concentration broken",
        "A held fifth wavers, the pitch bends out, and the spell shatters.",
        2.2, (0, 1, 4, 7), _concentration_broken,
    ),
    "character_death": StingerSpec(
        "character_death", "A character dies",
        "One low toll, a breath, and a second toll that never resolves.",
        3.4, (0, 1), _character_death,
    ),
    "short_rest": StingerSpec(
        "short_rest", "Short rest",
        "Gear hits the floor, the table exhales, and a warm fifth returns.",
        2.6, (0, 2, 4), _short_rest,
    ),
    "session_end": StingerSpec(
        "session_end", "That's where we'll stop",
        "The night's motif descends onto the b2 and a book closes.",
        3.2, (0, 1, 2, 4, 7), _session_end,
    ),
    "wild_magic": StingerSpec(
        "wild_magic", "Wild magic surge",
        "Slipping, detuned pitches snap onto the b2 and scatter into glass.",
        2.8, (0, 1, 2, 4, 6, 7, 14), _wild_magic,
    ),
    "divine_intervention": StingerSpec(
        "divine_intervention", "Divine intervention",
        "A low drone opens into a choir on root and fifth, answered by one high bell.",
        3.6, (0, 4, 7, 14), _divine_intervention,
    ),
    "skill_challenge": StingerSpec(
        "skill_challenge", "Skill challenge setback",
        "A clock ticks faster, the pulse tightens, and the attempt slips.",
        2.4, (0, 1, 4), _skill_challenge,
    ),
    "clue_found": StingerSpec(
        "clue_found", "Clue found",
        "A page turns, a hush, and a low rising third of understanding.",
        2.0, (0, 2, 4, 7), _clue_found,
    ),
    "lie_detected": StingerSpec(
        "lie_detected", "Caught in a lie",
        "A slippery descending run lands on a hard unison and a low impact.",
        2.2, (0, 2, 3, 4), _lie_detected,
    ),
    "boss_defeated": StingerSpec(
        "boss_defeated", "Boss defeated",
        "A bright open chord, a minor cadence, and a final gong into air.",
        3.8, (0, 1, 2, 4, 7), _boss_defeated,
    ),
}

#: Site/CLI grouping for the stinger library.  Every stinger must appear here.
STINGER_CATEGORIES: dict[str, str] = {
    "nat20": "checks",
    "crit_fail": "checks",
    "saving_throw": "checks",
    "perception_check": "checks",
    "roll_for_initiative": "checks",
    "insight": "checks",
    "hit": "combat",
    "miss": "combat",
    "finishing_blow": "combat",
    "area_of_effect": "combat",
    "ambush": "combat",
    "trap_triggered": "combat",
    "afflicted": "combat",
    "stealth": "exploration",
    "treasure": "exploration",
    "secret_door": "exploration",
    "lock_picked": "exploration",
    "puzzle_solved": "exploration",
    "persuasion": "social",
    "intimidation": "social",
    "deception": "social",
    "casting_spell": "magic",
    "counterspell": "magic",
    "dispel_magic": "magic",
    "summon": "magic",
    "teleport": "magic",
    "banish": "magic",
    "ritual_complete": "magic",
    "boss_reveal": "villain",
    "lair_action": "villain",
    "recharge_legendary_action": "villain",
    "legendary_resistance": "villain",
    "villain_phase": "villain",
    "escape": "villain",
    "capture": "villain",
    "minion_summon": "villain",
    "failed_death_save": "recovery",
    "succeeded_death_save": "recovery",
    "tpk": "recovery",
    "healing": "recovery",
    "stabilized": "recovery",
    "revived": "recovery",
    "last_words": "recovery",
    "level_up": "table",
    "heroic_inspiration": "table",
    "divine_inspiration": "table",
    "session_start": "table",
    "session_recap": "table",
    "long_rest": "table",
    "downed": "recovery",
    "concentration_broken": "magic",
    "character_death": "recovery",
    "short_rest": "table",
    "session_end": "table",
    "wild_magic": "magic",
    "divine_intervention": "table",
    "skill_challenge": "checks",
    "clue_found": "exploration",
    "lie_detected": "social",
    "boss_defeated": "villain",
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
                "category": spec.category,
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
