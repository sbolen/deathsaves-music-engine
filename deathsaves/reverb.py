"""Convolution reverb, in a form that can run over a streamed render.

Constraint 5: reverb must happen *before* the loop fold.  The fold's crossfade
region then contains the reverb tail of the material at the end of the loop,
which is what makes the seam sound continuous.  Doing it the other way round
folds the dry signal and then truncates the reverb at the loop point.
"""
from __future__ import annotations

import numpy as np
from scipy.signal import fftconvolve

from . import SAMPLE_RATE

SR = SAMPLE_RATE
_IR_STREAM = 0x52455642  # "REVB"


def make_ir(seed: int, decay_s: float, pre_delay_s: float = 0.02) -> np.ndarray:
    """Deterministic, unit-energy reverb impulse.

    The IR is generated from its own seed stream so changing the length of a
    render, or adding a stem, cannot change the reverb.
    """
    if decay_s <= 0:
        return np.ones(1, dtype=np.float64)
    rng = np.random.default_rng(np.random.SeedSequence([int(seed), _IR_STREAM]))
    n = max(1, int(round(decay_s * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    ir = rng.normal(0.0, 1.0, n) * np.exp(-t / (decay_s * 0.3))
    pre = min(n, int(round(pre_delay_s * SR)))
    ir[:pre] = 0.0
    energy = np.sqrt(np.sum(ir * ir))
    if energy > 0:
        ir /= energy
    return ir


class StreamingConvolver:
    """Exact overlap-add convolution with a fixed impulse response.

    ``process(block)`` returns the same number of samples it was given and
    carries the convolution tail into the next call, so a render can be fed to
    it block by block without ever holding the full mix in memory.
    """

    def __init__(self, ir: np.ndarray):
        self.ir = np.asarray(ir, dtype=np.float64)
        self.tail = np.zeros(max(0, len(self.ir) - 1), dtype=np.float64)

    def process(self, x: np.ndarray) -> np.ndarray:
        x = np.asarray(x, dtype=np.float64)
        n = len(x)
        if n == 0:
            return np.zeros(0, dtype=np.float64)
        if len(self.ir) == 1:
            return x * self.ir[0]
        y = fftconvolve(x, self.ir, mode="full")
        if len(self.tail):
            m = min(len(self.tail), len(y))
            y[:m] += self.tail[:m]
            self.tail = y[n:].copy()
        return y[:n]


def reverb_full(x: np.ndarray, ir: np.ndarray, wet: float) -> np.ndarray:
    """One-shot reverb for stingers (the whole buffer is already in memory)."""
    x = np.asarray(x, dtype=np.float64)
    if len(x) == 0 or wet <= 0:
        return x
    conv = fftconvolve(x, np.asarray(ir, dtype=np.float64), mode="full")[: len(x)]
    return (1.0 - wet) * x + wet * conv
