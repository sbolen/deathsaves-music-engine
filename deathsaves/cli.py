"""Command line interface for the DeathSaves.rip engine."""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

from . import SAMPLE_RATE, __version__
from .render import render_scene, validate_length
from .scenes import SCENES, get_scene
from .stingers import (
    STINGER_CATEGORIES,
    STINGERS,
    render_stinger_library,
    stinger_duration_s,
)


def parse_duration(text: str) -> float:
    s = str(text).strip().lower().replace("_", "")
    if not s:
        raise argparse.ArgumentTypeError("empty duration")
    if s.endswith("h") or s.endswith("m"):
        try:
            return float(s[:-1]) * (3600.0 if s.endswith("h") else 60.0)
        except ValueError as exc:
            raise argparse.ArgumentTypeError(f"bad duration {text!r}") from exc
    try:
        return float(s[:-1]) if s.endswith("s") else float(s)
    except ValueError as exc:
        raise argparse.ArgumentTypeError(f"bad duration {text!r}") from exc


def _parse_length(text: str) -> float:
    value = parse_duration(text)
    try:
        return validate_length(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError(str(exc)) from exc


def _transcode_mp3(wav: Path, bitrate: str = "192k") -> Path | None:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        print("  ! ffmpeg not found; keeping WAV only", flush=True)
        return None
    out = wav.with_suffix(".mp3")
    cmd = [
        ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
        "-i", str(wav), "-codec:a", "libmp3lame", "-b:a", bitrate, str(out),
    ]
    subprocess.run(cmd, check=True)
    return out


def _print_list() -> None:
    print("Scenes:")
    for name, scene in SCENES.items():
        print(f"  {name:<12} {scene.description}")
    print("\nStingers:")
    groups: dict[str, list] = {}
    for name, spec in STINGERS.items():
        groups.setdefault(spec.category, []).append((name, spec))
    for category in dict.fromkeys(STINGER_CATEGORIES.values()):
        entries = groups.get(category)
        if not entries:
            continue
        print(f"  [{category}]")
        for name, spec in entries:
            print(f"  {name:<30} {stinger_duration_s(spec):.1f}s  {spec.event}")


def _build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="dungeon_ambience.py",
        description="DeathSaves.rip procedural tabletop ambience engine.",
    )
    p.add_argument("--scene", default="dungeon",
                   help="scene preset, or 'all' (default: dungeon)")
    p.add_argument("--length", default="58", type=_parse_length,
                   help="loop length in seconds, or 10m / 2h (default: 58)")
    p.add_argument("--seed", type=int, default=11, help="reproducibility seed (default: 11)")
    p.add_argument("--out", default="renders", help="output directory (default: renders)")
    p.add_argument("--no-stems", action="store_true", help="write only the mix")
    p.add_argument("--stingers", action="store_true",
                   help="also render the stinger library")
    p.add_argument("--only-stingers", action="store_true",
                   help="render the stinger library and skip scenes")
    p.add_argument("--all", action="store_true",
                   help="render every scene plus the stinger library")
    p.add_argument("--tune-to", default="dungeon",
                   help="scene whose root/scale tunes the stingers (default: dungeon)")
    p.add_argument("--mp3", action="store_true",
                   help="also transcode mixes and stingers to MP3 (stems stay WAV)")
    p.add_argument("--temp-dir", default=None,
                   help="scratch directory for streaming renders (default: system temp)")
    p.add_argument("--quiet", action="store_true")
    p.add_argument("--list", action="store_true", help="list scenes and stingers")
    p.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    return p


def main(argv: list[str] | None = None) -> int:
    args = _build_parser().parse_args(argv)
    if args.list:
        _print_list()
        return 0

    if args.all:
        args.scene = "all"
        args.stingers = True
    if args.only_stingers:
        args.stingers = True

    try:
        tune_scene = get_scene(args.tune_to)
    except KeyError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2

    out_root = Path(args.out)
    out_root.mkdir(parents=True, exist_ok=True)
    verbose = not args.quiet

    scene_names: list[str]
    if args.only_stingers:
        scene_names = []
    elif args.scene == "all":
        scene_names = list(SCENES)
    else:
        try:
            get_scene(args.scene)
        except KeyError as exc:
            print(f"error: {exc}", file=sys.stderr)
            return 2
        scene_names = [args.scene]

    aggregate: dict = {
        "generator": "DeathSaves.rip music engine",
        "version": __version__,
        "sample_rate": SAMPLE_RATE,
        "seed": int(args.seed),
        "length_seconds": float(args.length),
        "scenes": [],
        "stingers": None,
    }

    for name in scene_names:
        scene_dir = out_root / name
        result = render_scene(
            name,
            args.length,
            seed=args.seed,
            out_dir=scene_dir,
            write_stems=not args.no_stems,
            temp_dir=args.temp_dir,
            verbose=verbose,
        )
        mix_playable = result.mix_path
        if args.mp3:
            mp3 = _transcode_mp3(result.mix_path)
            if mp3 is not None:
                mix_playable = mp3
        scene = get_scene(name)
        aggregate["scenes"].append(
            {
                "name": name,
                "directory": name,
                "description": scene.description,
                "root_midi": scene.root,
                "scale": scene.scale_name,
                "scale_intervals": list(scene.scale),
                "category": scene.category,
                "alignment": scene.alignment,
                "game_state": scene.game_state,
                "intensity": scene.intensity,
                "transition": {
                    "fade_seconds": scene.transition_fade_s,
                    "filter_sweep": scene.transition_filter,
                },
                "spectral_tilt_hz": scene.tilt_hz,
                "length_seconds": result.length_seconds,
                "seed": result.seed,
                "peak": result.peak,
                "rms_dbfs": result.rms_dbfs,
                "mix": str(mix_playable.relative_to(out_root)),
                "mix_wav": str(result.mix_path.relative_to(out_root)),
                "stems": {k: str(v.relative_to(out_root)) for k, v in result.stem_paths.items()},
                "manifest": str(result.manifest_path.relative_to(out_root)),
            }
        )

    if args.stingers:
        stinger_dir = out_root / "stingers"
        if verbose:
            print(f"stingers tuned to {tune_scene.name} "
                  f"({tune_scene.root} / {tune_scene.scale_name})", flush=True)
        stinger_manifest = render_stinger_library(
            stinger_dir,
            root=tune_scene.root,
            scale=tune_scene.scale,
            scale_name=tune_scene.scale_name,
            seed=args.seed,
            verbose=verbose,
        )
        if args.mp3:
            for entry in stinger_manifest["stingers"]:
                wav = stinger_dir / entry["file"]
                mp3 = _transcode_mp3(wav)
                if mp3 is not None:
                    entry["file_mp3"] = mp3.name
        (stinger_dir / "manifest.json").write_text(
            json.dumps(stinger_manifest, indent=2) + "\n"
        )
        aggregate["stingers"] = stinger_manifest

    (out_root / "manifest.json").write_text(json.dumps(aggregate, indent=2) + "\n")
    if verbose:
        print(f"\nmanifest: {out_root / 'manifest.json'}", flush=True)
    return 0
