#!/usr/bin/env python3
"""Verify the 8-hour Astral Sea master: duration, streams, loop seams."""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import numpy as np

SR = 44100
LENGTH = 28800.0


def run(cmd: list[str], **kw) -> bytes:
    return subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, **kw).stdout


def probe(path: Path) -> dict:
    out = run([
        "ffprobe", "-v", "error",
        "-show_entries", "format=duration,size,bit_rate:stream=index,codec_name,codec_type,width,height,r_frame_rate,sample_rate,channels,bit_rate,nb_frames,duration",
        "-of", "json", str(path),
    ])
    return json.loads(out)


def decode_audio(path: Path, start: float | None, dur: float, from_end: bool = False) -> np.ndarray:
    cmd = ["ffmpeg", "-v", "error", "-y"]
    if from_end:
        cmd += ["-sseof", f"-{dur:.6f}"]
    elif start is not None:
        cmd += ["-ss", f"{start:.6f}"]
    cmd += ["-i", str(path), "-map", "0:a:0", "-t", f"{dur:.6f}",
            "-f", "f32le", "-ar", str(SR), "-ac", "2", "pipe:1"]
    raw = run(cmd)
    return np.frombuffer(raw, dtype="<f4").reshape(-1, 2).astype(np.float64)


def frame_strip(path: Path, indices: list[int]) -> np.ndarray:
    info = probe(path)
    video = next(s for s in info["streams"] if s["codec_type"] == "video")
    w, h = int(video["width"]), int(video["height"])
    expr = "+".join(f"eq(n\\,{i})" for i in indices)
    raw = run([
        "ffmpeg", "-v", "error", "-i", str(path),
        "-vf", f"select='{expr}'", "-fps_mode", "passthrough",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1",
    ])
    return np.frombuffer(raw, dtype=np.uint8).reshape(-1, h, w, 3).astype(np.float32)


def main() -> int:
    mp4 = Path(sys.argv[1] if len(sys.argv) > 1 else "renders/astral_sea_8h/astral_sea_8h_4k.mp4")
    flac = Path(sys.argv[2] if len(sys.argv) > 2 else "renders/astral_sea_8h/mix.flac")
    loop = Path(sys.argv[3] if len(sys.argv) > 3 else "renders/astral_sea_8h/visual_loop_4k.mp4")

    ok = True
    print(f"== {mp4} ==")
    info = probe(mp4)
    fmt = info["format"]
    print(f"duration {float(fmt['duration']):.3f}s | size {int(fmt['size'])/1e9:.2f} GB | "
          f"bitrate {int(fmt['bit_rate'])/1e6:.2f} Mb/s")
    video = None
    for st in info["streams"]:
        if st["codec_type"] == "video":
            video = st
            print(f"video: {st['codec_name']} {st['width']}x{st['height']} "
                  f"{st['r_frame_rate']} | {int(st.get('bit_rate',0))/1e6:.2f} Mb/s | "
                  f"frames {st.get('nb_frames','?')}")
            if int(st["width"]) * 9 != int(st["height"]) * 16:
                print("  ! video is not 16:9")
                ok = False
            if (int(st["width"]), int(st["height"])) != (3840, 2160):
                print("  ! video is not 3840x2160")
                ok = False
        elif st["codec_type"] == "audio":
            print(f"audio: {st['codec_name']} {st['sample_rate']} Hz "
                  f"{st['channels']} ch | {int(st.get('bit_rate',0))/1e3:.0f} kb/s | "
                  f"{float(st['duration']):.3f}s")

    packets = int(run([
        "ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets",
        "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", str(mp4),
    ]).decode().strip())
    print(f"video packets: {packets} (expected 864000)")
    if packets != 864000:
        print("  ! unexpected video packet count")
        ok = False

    if abs(float(fmt["duration"]) - LENGTH) > 0.01:
        print(f"  ! duration is not {LENGTH:.0f}s")
        ok = False

    # -- audio --------------------------------------------------------------
    def rms(x: np.ndarray) -> float:
        return float(np.sqrt(np.mean(x * x)))

    def compare(label: str, a: np.ndarray, b: np.ndarray) -> None:
        nonlocal ok
        n = min(len(a), len(b))
        delta = a[:n] - b[:n]
        e = rms(delta)
        peak = float(np.max(np.abs(delta)))
        corr = float(np.corrcoef(a[:n, 0], b[:n, 0])[0, 1])
        print(f"{label}: peak {peak:.4f}, rms {e:.6f}, corr {corr:.6f} (AAC is lossy)")
        # A single-sample peak is not meaningful for AAC; RMS and correlation
        # catch a real offset/dropout without failing on codec noise.
        if e > 0.01 or corr < 0.99:
            print(f"  ! {label} does not match the lossless source")
            ok = False

    head = decode_audio(mp4, None, 0.25)
    steady = decode_audio(mp4, 1.5, 0.25)
    tail = decode_audio(mp4, None, 0.25, from_end=True)
    src_head = decode_audio(flac, None, 0.25)
    src_tail = decode_audio(flac, None, 0.25, from_end=True)

    ramped = rms(head[:4410]) < 0.5 * rms(steady)
    print("\n-- audio --")
    if ramped:
        print("intentional start ramp detected (1 s audio fade-in)")
        for start in (0.0, 0.25, 0.5, 0.75, 0.9, 1.5):
            win = decode_audio(mp4, start, 0.1)
            print(f"  {start:4.2f}-{start+0.1:4.2f}s rms {rms(win):.4f}")
        start_rms = rms(head[:4410])
        steady_rms = rms(steady)
        print(f"start rms {start_rms:.4f} vs steady {steady_rms:.4f}")
        if start_rms > 0.30 * steady_rms:
            print("  ! start is not ramped down enough")
            ok = False
        after = decode_audio(mp4, 2.0, 0.25)
        after_src = decode_audio(flac, 2.0, 0.25)
        compare("post-ramp 2.0 s vs flac", after, after_src)
        compare("tail vs flac", tail, src_tail)
        print("\n-- lossless source clean loop --")
        for ch in range(2):
            seam = abs(float(src_head[0, ch] - src_tail[-1, ch]))
            interior = float(np.sqrt(np.mean(np.diff(src_head[:, ch]) ** 2)))
            print(f"ch{ch}: seam step {seam:.6f} | interior rms {interior:.6f} | "
                  f"ratio {seam / max(interior, 1e-12):.2f}")
            if seam > max(1e-3, 3.0 * interior):
                print("  ! flac seam step is larger than normal sample motion")
                ok = False
        win = np.concatenate((src_tail[-2205:, 0], src_head[:2205, 0]))
        seam_rms = rms(win)
        overall = rms(src_head[:, 0])
        print(f"flac seam window rms {seam_rms:.5f} vs head rms {overall:.5f}")
        if seam_rms < 0.25 * overall:
            print("  ! flac collapses toward silence at the seam")
            ok = False
    else:
        print("no start ramp; checking the audio loop seam")
        for ch in range(2):
            seam = abs(float(head[0, ch] - tail[-1, ch]))
            interior = float(np.sqrt(np.mean(np.diff(head[:, ch]) ** 2)))
            print(f"ch{ch}: seam step {seam:.6f} | interior rms {interior:.6f} | "
                  f"ratio {seam / max(interior, 1e-12):.2f}")
            if seam > max(1e-3, 3.0 * interior):
                print("  ! seam step is larger than normal sample motion")
                ok = False
        seam_win = np.concatenate((tail[-2205:, 0], head[:2205, 0]))
        seam_rms = rms(seam_win)
        overall = rms(head[:, 0])
        print(f"seam window rms {seam_rms:.5f} vs head rms {overall:.5f}")
        if seam_rms < 0.25 * overall:
            print("  ! audio collapses toward silence at the seam")
            ok = False
        compare("head vs flac", head, src_head)
        compare("tail vs flac", tail, src_tail)

    # -- visual loop seam ---------------------------------------------------
    loop_info = probe(loop)
    loop_video = next(s for s in loop_info["streams"] if s["codec_type"] == "video")
    loop_frames = int(loop_video.get("nb_frames", 0))
    print(f"\n-- visual loop seam ({float(loop_info['format']['duration']):g} s segment, "
          f"{loop_frames} frames) --")
    strip = frame_strip(loop, [0, 1, loop_frames - 2, loop_frames - 1])
    if len(strip) != 4:
        print(f"  ! expected 4 frames, got {len(strip)}")
        ok = False
    else:
        d001 = float(np.mean(np.abs(strip[1] - strip[0])))
        d_in = float(np.mean(np.abs(strip[3] - strip[2])))
        d_seam = float(np.mean(np.abs(strip[0] - strip[3])))
        print(f"frame 0->1 mean |diff| {d001:.3f}")
        print(f"frame {loop_frames-2}->{loop_frames-1} mean |diff| {d_in:.3f}")
        print(f"seam {loop_frames-1}->0 mean |diff| {d_seam:.3f}")
        if d_seam > max(3.0 * max(d001, d_in), 1.0):
            print("  ! visual seam differs more than normal frame motion")
            ok = False

    print("\nRESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
