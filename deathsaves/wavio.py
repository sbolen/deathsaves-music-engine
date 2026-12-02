"""Disk-streaming audio I/O.

The render path deliberately never builds a full-length numpy array.  Float32
scratch files hold intermediate stems; the delivered WAVs are written block by
block through the stdlib ``wave`` module.
"""
from __future__ import annotations

import os
import wave
from pathlib import Path

import numpy as np

from . import BLOCK_FRAMES, SAMPLE_RATE


def _to_int16(x: np.ndarray) -> np.ndarray:
    scaled = np.rint(np.clip(x, -1.0, 1.0) * 32767.0)
    return scaled.astype("<i2")


class WavWriter:
    """Streaming 16-bit WAV writer (mono or stereo)."""

    def __init__(self, path: str | os.PathLike, channels: int = 2, sr: int = SAMPLE_RATE):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.channels = int(channels)
        self.sr = int(sr)
        self.frames = 0
        self._wav = wave.open(str(self.path), "wb")
        self._wav.setnchannels(self.channels)
        self._wav.setsampwidth(2)
        self._wav.setframerate(self.sr)
        self._wav.setnframes(0)

    def write(self, left: np.ndarray, right: np.ndarray | None = None) -> None:
        left = np.asarray(left, dtype=np.float64)
        if self.channels == 1 or right is None:
            data = _to_int16(left)
        else:
            right = np.asarray(right, dtype=np.float64)
            if len(right) != len(left):
                raise ValueError("stereo channels must be the same length")
            data = np.empty((len(left), 2), dtype="<i2")
            data[:, 0] = _to_int16(left)
            data[:, 1] = _to_int16(right)
        if data.size:
            self._wav.writeframesraw(data.tobytes())
        self.frames += len(left)

    def close(self) -> None:
        if self._wav is not None:
            self._wav.close()
            self._wav = None

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


def write_float32_blocks(path: str | os.PathLike, blocks) -> int:
    """Write float32 blocks to a scratch file, returning the frame count."""
    total = 0
    with open(path, "wb") as fh:
        for block in blocks:
            b = np.asarray(block, dtype="<f4")
            fh.write(b.tobytes())
            total += len(b)
    return total


def iter_float32(path: str | os.PathLike, frames: int, block: int = BLOCK_FRAMES):
    """Read a mono float32 scratch file as float64 blocks."""
    remaining = int(frames)
    with open(path, "rb") as fh:
        while remaining > 0:
            n = min(int(block), remaining)
            data = np.fromfile(fh, dtype="<f4", count=n)
            if len(data) != n:
                raise IOError(f"{path}: truncated scratch file")
            yield data.astype(np.float64)
            remaining -= n


def read_last_float32(path: str | os.PathLike, frames: int, total_frames: int) -> np.ndarray:
    """Read the final ``frames`` samples of a mono float32 scratch file."""
    frames = max(0, int(frames))
    if frames == 0:
        return np.zeros(0, dtype=np.float64)
    offset = max(0, int(total_frames) - frames)
    count = int(total_frames) - offset
    with open(path, "rb") as fh:
        fh.seek(offset * 4)
        data = np.fromfile(fh, dtype="<f4", count=count)
    if len(data) != count:
        raise IOError(f"{path}: truncated scratch file")
    return data.astype(np.float64)


def read_wav_mono(path: str | os.PathLike) -> tuple[np.ndarray, int]:
    """Read a 16-bit WAV as float64 mono (utility for tests / analysis)."""
    with wave.open(str(path), "rb") as fh:
        channels = fh.getnchannels()
        sr = fh.getframerate()
        raw = fh.readframes(fh.getnframes())
    data = np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32767.0
    if channels > 1:
        data = data.reshape(-1, channels).mean(axis=1)
    return data, sr


def read_wav_stereo(path: str | os.PathLike) -> np.ndarray:
    with wave.open(str(path), "rb") as fh:
        channels = fh.getnchannels()
        raw = fh.readframes(fh.getnframes())
    data = np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32767.0
    if channels == 1:
        data = np.stack([data, data], axis=1)
    else:
        data = data.reshape(-1, channels)[:, :2]
    return data
