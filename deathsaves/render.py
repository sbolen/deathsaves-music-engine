"""Streaming scene render: generate -> RMS normalize -> reverb -> tilt -> fold.

The whole point of this module is that none of those stages allocate a
full-length buffer.  Raw stems go to a float32 scratch file, get normalized and
processed in fixed blocks, are folded into loop form in place, and are then
summed to the mix one block at a time.
"""
from __future__ import annotations

import json
import os
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from . import (
    MASTER_PEAK,
    SAMPLE_RATE,
    STEM_ORDER,
    XFADE_SECONDS,
    __version__,
)
from .dsp import equal_power_crossfade, frame_count, rms_gain
from .filters import StreamingSOS, lowpass_sos
from .reverb import StreamingConvolver, make_ir
from .scenes import Scene, get_scene
from .stems import generate_stem_blocks
from .wavio import WavWriter, iter_float32, read_last_float32

SR = SAMPLE_RATE


@dataclass
class RenderResult:
    scene: str
    directory: Path
    mix_path: Path
    stem_paths: dict[str, Path]
    manifest_path: Path
    length_seconds: float
    seed: int
    peak: float
    rms_dbfs: float
    master_gain: float
    lfo_rates: dict[str, float] = field(default_factory=dict)


def _log(message: str) -> None:
    print(message, flush=True)


def validate_length(length_seconds: float) -> float:
    length_seconds = float(length_seconds)
    if length_seconds < 2.0 * XFADE_SECONDS:
        raise ValueError(
            f"length must be at least {2.0 * XFADE_SECONDS:g}s so the "
            f"{XFADE_SECONDS:g}s loop fold still leaves a real loop body; got {length_seconds:g}s"
        )
    return length_seconds


def _delay_block(delayline: np.ndarray, x: np.ndarray, delay: int):
    """One block of a circular delay, for loop-safe stereo width."""
    if delay <= 0:
        return x, delayline
    combined = np.concatenate((delayline, x))
    return combined[: len(x)], combined[len(x):]


def _process_stem(
    scene: Scene,
    stem: str,
    total_frames: int,
    loop_frames: int,
    seed: int,
    ir: np.ndarray,
    scratch_dir: Path,
    verbose: bool,
) -> tuple[Path, np.ndarray, float]:
    """Render one stem to a folded, normalized mono scratch file.

    Returns ``(path, head_used_for_fold_check, raw_rms)``.
    """
    raw_path = scratch_dir / f"{stem}.raw.f32"
    proc_path = scratch_dir / f"{stem}.proc.f32"
    started = time.time()

    sumsq = 0.0
    frames = 0
    with open(raw_path, "wb") as fh:
        for block in generate_stem_blocks(
            scene, stem, total_frames, seed, loop_frames / SR
        ):
            b64 = block.astype(np.float64)
            fh.write(block.astype("<f4").tobytes())
            sumsq += float(np.sum(b64 * b64, dtype=np.float64))
            frames += len(block)
    if frames != total_frames:
        raise RuntimeError(f"{scene.name}/{stem}: generated {frames} != {total_frames} frames")
    raw_rms = float(np.sqrt(sumsq / max(1, frames)))

    target_db = float(scene.stem_targets[stem])
    gain = rms_gain(raw_rms, target_db)

    xf = total_frames - loop_frames
    head = np.empty(xf, dtype=np.float64)
    convolver = StreamingConvolver(ir)
    tilt = StreamingSOS(lowpass_sos(scene.tilt_hz, order=scene.tilt_order))

    pos = 0
    with open(proc_path, "wb") as fh:
        for block in iter_float32(raw_path, total_frames):
            dry = block * gain
            wet_signal = convolver.process(dry)
            y = tilt.process((1.0 - scene.reverb_wet) * dry + scene.reverb_wet * wet_signal)
            if pos < xf:
                take = min(len(y), xf - pos)
                head[pos:pos + take] = y[:take]
            fh.write(y.astype("<f4").tobytes())
            pos += len(y)
    if pos != total_frames:
        raise RuntimeError(f"{scene.name}/{stem}: processed {pos} != {total_frames} frames")

    # Constraint 5: this fold happens after convolution.  The last XFADE
    # seconds already contain the reverb tail of the loop body, so folding it
    # onto the head is what closes the loop without a click.
    tail = read_last_float32(proc_path, xf, total_frames)
    fade_in, fade_out = equal_power_crossfade(xf)
    folded = head * fade_in + tail * fade_out

    with open(proc_path, "r+b") as fh:
        fh.seek(0)
        fh.write(folded.astype("<f4").tobytes())
        fh.truncate(loop_frames * 4)
    os.remove(raw_path)

    if verbose:
        _log(
            f"  {stem:<5} raw rms {20*np.log10(max(raw_rms,1e-12)):6.1f} dBFS "
            f"-> {target_db:5.1f} dBFS target | {time.time()-started:5.1f}s"
        )
    return proc_path, head, raw_rms


def _peak_and_rms_of_sum(paths: list[Path], frames: int) -> tuple[float, float]:
    if not paths:
        return 0.0, 0.0
    readers = [iter_float32(p, frames) for p in paths]
    peak = 0.0
    sumsq = 0.0
    count = 0
    for blocks in zip(*readers):
        mixed = np.zeros_like(blocks[0])
        for block in blocks:
            mixed += block
        peak = max(peak, float(np.max(np.abs(mixed))))
        sumsq += float(np.sum(mixed * mixed, dtype=np.float64))
        count += len(mixed)
    rms = float(np.sqrt(sumsq / max(1, count)))
    return peak, rms


def _write_outputs(
    scene: Scene,
    paths: list[Path],
    stems: list[str],
    loop_frames: int,
    out_dir: Path,
    master_gain: float,
    write_stems: bool,
) -> tuple[Path, dict[str, Path], float]:
    delay = frame_count(scene.stereo_delay_s)
    readers = [iter_float32(p, loop_frames) for p in paths]

    stem_paths: dict[str, Path] = {}
    if write_stems:
        stem_dir = out_dir / "stems"
        for stem in stems:
            stem_paths[stem] = stem_dir / f"{stem}.wav"

    writers = {
        stem: WavWriter(stem_paths[stem], channels=2)
        for stem in stems
        if write_stems
    }
    mix_path = out_dir / "mix.wav"
    mix_writer = WavWriter(mix_path, channels=2)

    # The scratch file is pre-master; the delay line must be pre-scaled too or
    # the first `delay` samples of the right channel would be quieter than the
    # rest and would break the loop seam in that channel.
    delaylines = {
        stem: read_last_float32(path, delay, loop_frames) * master_gain
        for stem, path in zip(stems, paths)
    }

    sumsq = 0.0
    count = 0
    try:
        for blocks in zip(*readers):
            mix_left = np.zeros_like(blocks[0])
            mix_right = np.zeros_like(blocks[0])
            for stem, block in zip(stems, blocks):
                mono = block * master_gain
                right, delaylines[stem] = _delay_block(delaylines[stem], mono, delay)
                mix_left += mono
                mix_right += right
                if write_stems:
                    writers[stem].write(mono, right)
            mix_writer.write(mix_left, mix_right)
            sumsq += float(np.sum(mix_left * mix_left, dtype=np.float64))
            count += len(mix_left)
    finally:
        for writer in writers.values():
            writer.close()
        mix_writer.close()

    mix_rms = float(np.sqrt(sumsq / max(1, count)))
    return mix_path, stem_paths, 20.0 * np.log10(max(mix_rms, 1e-12))


def render_scene(
    scene: str | Scene,
    length_seconds: float,
    seed: int = 11,
    out_dir: str | os.PathLike = "renders",
    *,
    write_stems: bool = True,
    temp_dir: str | os.PathLike | None = None,
    verbose: bool = True,
) -> RenderResult:
    """Render one scene to a loop-safe mix plus per-stem WAVs.

    Memory use is bounded by the block size, the reverb IR, and one loop fold
    region -- not by ``length_seconds``.
    """
    scene = get_scene(scene) if isinstance(scene, str) else scene
    length_seconds = validate_length(length_seconds)
    loop_frames = frame_count(length_seconds)
    xf = frame_count(XFADE_SECONDS)
    total_frames = loop_frames + xf
    loop_seconds = loop_frames / SR

    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    lfos = scene.resolve_lfos(loop_seconds)
    ir = make_ir(seed, scene.reverb_decay_s)

    if verbose:
        _log(
            f"{scene.name}: {length_seconds:g}s loop (+{XFADE_SECONDS:g}s fold) "
            f"seed {seed} -> {out_dir}"
        )
        _log(
            f"  lfo {lfos['breathe_hz']:.5f} Hz / {lfos['air_hz']:.5f} Hz "
            f"(cycles {lfos['breathe_hz']*loop_seconds:.3f} / "
            f"{lfos['air_hz']*loop_seconds:.3f})"
        )

    scratch_parent = Path(temp_dir) if temp_dir is not None else None
    started = time.time()
    with tempfile.TemporaryDirectory(prefix="deathsaves-", dir=scratch_parent) as td:
        scratch = Path(td)
        stems = list(STEM_ORDER)
        proc_paths: list[Path] = []
        for stem in stems:
            path, _head, _raw_rms = _process_stem(
                scene, stem, total_frames, loop_frames, seed, ir, scratch, verbose
            )
            proc_paths.append(path)

        peak, pre_rms = _peak_and_rms_of_sum(proc_paths, loop_frames)
        # Loudness-consistent master: aim at the power sum of the stem
        # targets, but never let the peak go over the ceiling.  This keeps a
        # 60 s preview and a 2 h bed at the same level.
        target_gain = (10.0 ** (scene.mix_target_dbfs / 20.0) / pre_rms) if pre_rms > 0 else 1.0
        ceiling_gain = (MASTER_PEAK / peak) if peak > 0 else 1.0
        master_gain = min(target_gain, ceiling_gain)
        if verbose:
            _log(
                f"  sum peak {peak:.4f}, rms {20*np.log10(max(pre_rms,1e-12)):.1f} dBFS "
                f"-> master {20*np.log10(max(master_gain,1e-12)):+.2f} dB "
                f"(target {scene.mix_target_dbfs:.1f} dBFS)"
            )

        mix_path, stem_paths, mix_rms = _write_outputs(
            scene, proc_paths, stems, loop_frames, out_dir, master_gain, write_stems
        )

        manifest = {
            "generator": "DeathSaves.rip music engine",
            "version": __version__,
            "sample_rate": SR,
            "seed": int(seed),
            "length_seconds": float(length_seconds),
            "loop_frames": loop_frames,
            "xfade_seconds": XFADE_SECONDS,
            "total_rendered_seconds": total_frames / SR,
            "master_peak": float(peak * master_gain),
            "master_gain": float(master_gain),
            "mix_target_dbfs": float(scene.mix_target_dbfs),
            "mix_rms_dbfs": float(mix_rms),
            "lfo_rates_hz": {k: float(v) for k, v in lfos.items()},
            "lfo_cycles": {
                "breathe": float(lfos["breathe_hz"] * loop_seconds),
                "air": float(lfos["air_hz"] * loop_seconds),
            },
            "scene": scene.manifest(),
            "files": {
                "mix": mix_path.name,
                "stems": {k: str(v.relative_to(out_dir)) for k, v in stem_paths.items()},
            },
            "constraints": {
                "loop": "equal-power crossfade tail folded over head, then trimmed",
                "levels": "per-stem RMS measured and normalized before summing",
                "speech_band": f"lowpass at {scene.tilt_hz:g} Hz, order "
                f"{scene.tilt_order} (combat is the deliberate exception)",
                "modulation": "LFO cycle counts nudged off integers against loop length",
                "reverb": "convolution applied before the loop fold",
            },
        }
        manifest_path = out_dir / "manifest.json"
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")

    if verbose:
        _log(
            f"  done in {time.time()-started:.1f}s | mix rms {mix_rms:.1f} dBFS | "
            f"files: {out_dir}"
        )

    return RenderResult(
        scene=scene.name,
        directory=out_dir,
        mix_path=mix_path,
        stem_paths=stem_paths,
        manifest_path=manifest_path,
        length_seconds=float(length_seconds),
        seed=int(seed),
        peak=float(peak * master_gain),
        rms_dbfs=float(mix_rms),
        master_gain=float(master_gain),
        lfo_rates={k: float(v) for k, v in lfos.items()},
    )
