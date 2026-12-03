#!/usr/bin/env bash
# Build the 4K 8-hour Astral Sea masters from the lossless audio and the
# 10-minute seamless 2160p visual loop. Video is always stream-copied.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

OUT=renders/astral_sea_8h
LOOP="$OUT/visual_loop_4k.mp4"
S=28800

# 1) Clean-loop master (no start ramp), also used as the video source below.
ffmpeg -hide_banner -loglevel warning -stats -y \
  -stream_loop 47 -i "$LOOP" \
  -i "$OUT/mix.flac" \
  -map 0:v:0 -map 1:a:0 \
  -c:v copy \
  -c:a aac -b:a 320k -ar 44100 -ac 2 \
  -t "$S" \
  -movflags +faststart \
  -metadata title="Astral Sea - 8 Hour Ambient Space Loop (4K)" \
  -metadata artist="DeathSaves.rip" \
  -metadata album="Procedural Tabletop Ambience" \
  -metadata comment="Procedural audio and visuals. Audio CC0 1.0 Universal." \
  -metadata date="2026" \
  "$OUT/astral_sea_8h_4k_noramp.mp4"

# 2) Primary upload master: same video, 1 s quarter-sine audio ramp-in.
ffmpeg -hide_banner -loglevel warning -stats -y \
  -i "$OUT/astral_sea_8h_4k_noramp.mp4" \
  -i "$OUT/mix.flac" \
  -map 0:v:0 -map 1:a:0 \
  -c:v copy \
  -af "afade=t=in:st=0:d=1:curve=qsin" \
  -c:a aac -b:a 320k -ar 44100 -ac 2 \
  -t "$S" \
  -movflags +faststart \
  -metadata title="Astral Sea - 8 Hour Ambient Space Loop (4K)" \
  -metadata artist="DeathSaves.rip" \
  -metadata album="Procedural Tabletop Ambience" \
  -metadata comment="Procedural audio and visuals. Audio CC0 1.0 Universal. 1 s quarter-sine audio ramp-in at the start." \
  -metadata date="2026" \
  "$OUT/astral_sea_8h_4k.mp4"

# 3) Previews are copies of the first five minutes of each master.
ffmpeg -hide_banner -loglevel warning -y -t 300 \
  -i "$OUT/astral_sea_8h_4k.mp4" -c copy \
  -metadata title="Astral Sea - 5 Minute 4K Preview (Ramped)" \
  "$OUT/astral_sea_8h_preview_5min_4k.mp4"

ffmpeg -hide_banner -loglevel warning -y -t 300 \
  -i "$OUT/astral_sea_8h_4k_noramp.mp4" -c copy \
  -metadata title="Astral Sea - 5 Minute 4K Preview" \
  "$OUT/astral_sea_8h_preview_5min_4k_noramp.mp4"

# 4) Poster frame.
ffmpeg -hide_banner -loglevel warning -y \
  -ss 150 -i "$LOOP" -frames:v 1 -q:v 2 "$OUT/poster_4k.jpg"
