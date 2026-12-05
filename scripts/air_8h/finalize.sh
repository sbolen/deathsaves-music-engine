#!/usr/bin/env bash
# Build the Elemental Air 8-hour master from the lossless audio and the
# seamless 600 s visual loop. Video is always stream-copied; only audio is
# encoded.
#
# Defaults produce the ramped-only 8-hour master (no second ~50 GB no-ramp
# file). Override the env vars for other cuts:
#   TARGET_SECONDS=28800 \
#   LOOP=renders/elemental_air_8h/visual_loop_4k.mp4 \
#   AUDIO=renders/elemental_air_8h/mix.flac \
#   BASE=elemental_air_8h_4k \
#   TITLE="Elemental Air - 8 Hour Ambient Sky Loop (4K)" \
#   MAKE_NORAMP=0 MAKE_PREVIEW=1 \
#   bash scripts/air_8h/finalize.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

OUT="${OUT:-renders/elemental_air_8h}"
LOOP="${LOOP:-$OUT/visual_loop_4k.mp4}"
AUDIO="${AUDIO:-$OUT/mix.flac}"
TARGET_SECONDS="${TARGET_SECONDS:-28800}"
BASE="${BASE:-elemental_air_8h_4k}"
TITLE="${TITLE:-Elemental Air - 8 Hour Ambient Sky Loop (4K)}"
MAKE_NORAMP="${MAKE_NORAMP:-0}"
MAKE_PREVIEW="${MAKE_PREVIEW:-1}"

LOOP_SECONDS="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$LOOP")"
LOOPS="$(awk -v s="$TARGET_SECONDS" -v l="$LOOP_SECONDS" 'BEGIN { print int(s/l - 1e-9) }')"
if [ "$LOOPS" -lt 0 ]; then
  echo "loop is longer than the target" >&2
  exit 1
fi

if [ "$MAKE_NORAMP" -eq 1 ]; then
  # 1) Clean-loop master (no start ramp).
  ffmpeg -hide_banner -loglevel warning -stats -y \
    -stream_loop "$LOOPS" -i "$LOOP" \
    -i "$AUDIO" \
    -map 0:v:0 -map 1:a:0 \
    -c:v copy \
    -c:a aac -b:a 320k -ar 44100 -ac 2 \
    -t "$TARGET_SECONDS" \
    -movflags +faststart \
    -metadata title="$TITLE" \
    -metadata artist="DeathSaves.rip" \
    -metadata album="Procedural Tabletop Ambience" \
    -metadata comment="Procedural audio and visuals. Audio CC0 1.0 Universal." \
    -metadata date="2026" \
    "$OUT/${BASE}_noramp.mp4"

  # 2) Primary master: same video, 1 s quarter-sine audio ramp-in.
  ffmpeg -hide_banner -loglevel warning -stats -y \
    -i "$OUT/${BASE}_noramp.mp4" \
    -i "$AUDIO" \
    -map 0:v:0 -map 1:a:0 \
    -c:v copy \
    -af "afade=t=in:st=0:d=1:curve=qsin" \
    -c:a aac -b:a 320k -ar 44100 -ac 2 \
    -t "$TARGET_SECONDS" \
    -movflags +faststart \
    -metadata title="$TITLE" \
    -metadata artist="DeathSaves.rip" \
    -metadata album="Procedural Tabletop Ambience" \
    -metadata comment="Procedural audio and visuals. Audio CC0 1.0 Universal. 1 s quarter-sine audio ramp-in at the start." \
    -metadata date="2026" \
    "$OUT/${BASE}.mp4"
else
  # Ramped-only master, encoded directly from the loop and FLAC. This avoids
  # writing a second multi-gigabyte file just to apply the audio ramp.
  ffmpeg -hide_banner -loglevel warning -stats -y \
    -stream_loop "$LOOPS" -i "$LOOP" \
    -i "$AUDIO" \
    -map 0:v:0 -map 1:a:0 \
    -c:v copy \
    -af "afade=t=in:st=0:d=1:curve=qsin" \
    -c:a aac -b:a 320k -ar 44100 -ac 2 \
    -t "$TARGET_SECONDS" \
    -movflags +faststart \
    -metadata title="$TITLE" \
    -metadata artist="DeathSaves.rip" \
    -metadata album="Procedural Tabletop Ambience" \
    -metadata comment="Procedural audio and visuals. Audio CC0 1.0 Universal. 1 s quarter-sine audio ramp-in at the start." \
    -metadata date="2026" \
    "$OUT/${BASE}.mp4"
fi

# 3) For long masters, optionally emit a 5-minute preview of the ramped cut.
if [ "$TARGET_SECONDS" -gt 300 ] && [ "$MAKE_PREVIEW" -eq 1 ]; then
  ffmpeg -hide_banner -loglevel warning -y -t 300 \
    -i "$OUT/${BASE}.mp4" -c copy \
    -metadata title="$TITLE (5 Minute Preview, Ramped)" \
    "$OUT/${BASE}_preview_5min.mp4"
  if [ "$MAKE_NORAMP" -eq 1 ]; then
    ffmpeg -hide_banner -loglevel warning -y -t 300 \
      -i "$OUT/${BASE}_noramp.mp4" -c copy \
      -metadata title="$TITLE (5 Minute Preview)" \
      "$OUT/${BASE}_preview_5min_noramp.mp4"
  fi
fi

# 4) Poster frame at the midpoint of the loop.
ffmpeg -hide_banner -loglevel warning -y \
  -ss "$(awk -v l="$LOOP_SECONDS" 'BEGIN { printf "%.3f", l/2 }')" \
  -i "$LOOP" -frames:v 1 -update 1 -q:v 2 "$OUT/poster_4k.jpg"
