"""Streaming IIR filters.

The scipy filters are designed once per stem and then run block by block with a
persistent ``zi`` state.  Re-designing per block would be slow; restarting the
state per block would put a click at every block boundary.
"""
from __future__ import annotations

import numpy as np
from scipy.signal import butter, lfilter, sosfilt

from . import SAMPLE_RATE

SR = SAMPLE_RATE


def _clamp(freq: float) -> float:
    return float(min(max(freq, 1.0), SR * 0.49))


def lowpass_sos(cutoff_hz: float, order: int = 4) -> np.ndarray:
    return butter(int(order), _clamp(cutoff_hz) / (SR / 2.0), btype="low", output="sos")


def highpass_sos(cutoff_hz: float, order: int = 2) -> np.ndarray:
    return butter(int(order), _clamp(cutoff_hz) / (SR / 2.0), btype="high", output="sos")


def bandpass_sos(lo_hz: float, hi_hz: float, order: int = 2) -> np.ndarray:
    lo = _clamp(lo_hz)
    hi = _clamp(hi_hz)
    if lo >= hi:
        hi = min(SR * 0.49, lo * 1.01)
    return butter(int(order), [lo / (SR / 2.0), hi / (SR / 2.0)], btype="band", output="sos")


class StreamingSOS:
    """Stateful SOS filter that can be fed an arbitrary sequence of blocks."""

    def __init__(self, sos: np.ndarray):
        self.sos = np.asarray(sos, dtype=np.float64)
        self.zi = np.zeros((self.sos.shape[0], 2), dtype=np.float64)

    def process(self, x: np.ndarray) -> np.ndarray:
        if len(x) == 0:
            return np.zeros(0, dtype=np.float64)
        y, self.zi = sosfilt(self.sos, np.asarray(x, dtype=np.float64), zi=self.zi)
        return y


class PinkNoise:
    """Vectorised 1/f noise using Paul Kellet's three-pole approximation.

    Each pole is an independent one-pole IIR, run through ``lfilter`` so a
    two-hour render costs C-speed time rather than a Python sample loop.
    """

    # (pole, input gain)
    POLES = ((0.99765, 0.0990460), (0.96300, 0.2965164), (0.57000, 1.0526913))
    DIRECT = 0.1848

    def __init__(self) -> None:
        self._states = [0.0] * len(self.POLES)

    def process(self, white: np.ndarray) -> np.ndarray:
        white = np.asarray(white, dtype=np.float64)
        out = self.DIRECT * white
        for i, (pole, gain) in enumerate(self.POLES):
            zi = np.array([pole * self._states[i]], dtype=np.float64)
            y, _ = lfilter([gain], [1.0, -pole], white, zi=zi)
            out = out + y
            self._states[i] = float(y[-1]) if len(y) else self._states[i]
        return out
