#!/usr/bin/env python3
"""Render a long procedural scene loop without hitting the 4 GB RIFF WAV ceiling.

The engine's WavWriter uses Python's stdlib ``wave`` module, which cannot write
RIFF files larger than 4 GB. Eight hours of 44.1 kHz 16-bit stereo is ~5.08 GB,
so this script swaps in a streaming FLAC writer (via ffmpeg) for the mix. The
audio is bit-identical to what the engine would write as PCM: same
normalisation, reverb, tilt, loop fold, and 16-bit conversion.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

PROJECT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT))

from deathsaves import SAMPLE_RATE  # noqa: E402
import deathsaves.render as render  # noqa: E402


def _to_int16(x: np.ndarray) -> np.ndarray:
    scaled = np.rint(np.clip(x, -1.0, 1.0) * 32767.0)
    return scaled.astype("<i2")


class FlacWriter:
    """Drop-in WavWriter replacement that streams 16-bit PCM into FLAC."""

    def __init__(self, path, channels: int = 2, sr: int = SAMPLE_RATE,
                 title: str = "Astral Sea - 8 Hour Loop"):
        self.path = Path(path).with_suffix(".flac")
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.channels = int(channels)
        self.sr = int(sr)
        self.frames = 0
        cmd = [
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-f", "s16le", "-ar", str(self.sr), "-ac", str(self.channels),
            "-i", "pipe:0",
            "-c:a", "flac", "-compression_level", "6",
            "-metadata", f"title={title}",
            "-metadata", "artist=DeathSaves.rip",
            "-metadata", "album=Procedural Tabletop Ambience",
            "-metadata", "comment=CC0 1.0 Universal",
            str(self.path),
        ]
        self.proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)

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
            self.proc.stdin.write(data.tobytes())
        self.frames += len(left)

    def close(self) -> None:
        if self.proc is not None:
            self.proc.stdin.close()
            rc = self.proc.wait()
            self.proc = None
            if rc != 0:
                raise RuntimeError(f"ffmpeg FLAC encoder exited with {rc}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--length", default="8h")
    ap.add_argument("--seed", type=int, default=11)
    ap.add_argument("--scene", default="astral_sea",
                    help="scene name from deathsaves/scenes.py")
    ap.add_argument("--title", default=None,
                    help="FLAC title metadata (defaults from the scene name)")
    ap.add_argument("--out", default="renders/astral_sea_8h")
    ap.add_argument("--temp-dir", default=None)
    args = ap.parse_args()

    def parse(text: str) -> float:
        text = text.strip().lower()
        if text.endswith("h"):
            return float(text[:-1]) * 3600.0
        if text.endswith("m"):
            return float(text[:-1]) * 60.0
        return float(text.rstrip("s"))

    length = parse(args.length)
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    title = args.title or (
        args.scene.replace("_", " ").title() + " - Ambient Loop"
    )

    # The only substitution: mix output goes to FLAC instead of WAV.
    class _SceneFlacWriter(FlacWriter):
        def __init__(self, path, channels: int = 2, sr: int = SAMPLE_RATE):
            super().__init__(path, channels=channels, sr=sr, title=title)

    render.WavWriter = _SceneFlacWriter

    print(f"rendering {args.scene} for {length:g}s -> {out_dir}", flush=True)
    result = render.render_scene(
        args.scene,
        length,
        seed=args.seed,
        out_dir=out_dir,
        write_stems=False,
        temp_dir=args.temp_dir,
        verbose=True,
    )

    flac = out_dir / "mix.flac"
    manifest_path = out_dir / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    manifest["files"]["mix"] = flac.name
    manifest["files"]["mix_container"] = "flac"
    manifest["files"]["mix_pcm_bits"] = 16
    manifest["long_render"] = {
        "reason": "16-bit stereo exceeds the 4 GB RIFF/WAV limit",
        "writer": "streaming ffmpeg FLAC, 16-bit PCM source",
    }
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")

    print(
        f"done: {flac} ({flac.stat().st_size / 1e9:.2f} GB), "
        f"{result.length_seconds:g}s, mix rms {result.rms_dbfs:.1f} dBFS",
        flush=True,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
