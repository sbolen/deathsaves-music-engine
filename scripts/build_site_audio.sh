#!/usr/bin/env bash
# Build the static player's audio:
#   - 60 s mixes for all scenes (MP3)
#   - the full stinger library (MP3)
#   - a 30 s dungeon stem set (MP3) for the browser crossfader
#   - a trimmed manifest that only points at files the site actually serves
set -euo pipefail

cd "$(dirname "$0")/.."
PY="${PY:-.venv/bin/python}"
OUT="site/audio"

if ! command -v "$PY" >/dev/null 2>&1; then
  echo "error: Python interpreter '$PY' not found. Run: python3 -m venv .venv && .venv/bin/python -m pip install -r requirements.txt, or set PY=..." >&2
  exit 1
fi

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "error: ffmpeg is required to build the MP3 previews" >&2
  exit 1
fi

rm -rf "$OUT"
mkdir -p "$OUT"

"$PY" dungeon_ambience.py --scene all --length 60 --stingers --mp3 --out "$OUT" --quiet
find "$OUT" -name '*.wav' -delete
find "$OUT" -mindepth 2 -name 'manifest.json' -delete

TMP="$(mktemp -d "${TMPDIR:-/tmp}/deathsaves-site.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT

"$PY" dungeon_ambience.py --scene dungeon --length 30 --out "$TMP" --quiet
mkdir -p "$OUT/dungeon-demo/stems"
for stem in drone air bells pulse; do
  ffmpeg -hide_banner -loglevel error -y \
    -i "$TMP/dungeon/stems/$stem.wav" \
    -codec:a libmp3lame -b:a 160k \
    "$OUT/dungeon-demo/stems/$stem.mp3"
done

"$PY" - "$OUT" <<'PY'
import json
import sys
from pathlib import Path

out = Path(sys.argv[1])

stems = {
    "length_seconds": 30.0,
    "stems": {name: f"stems/{name}.mp3" for name in ("drone", "air", "bells", "pulse")},
}
(out / "dungeon-demo" / "stem-manifest.json").write_text(json.dumps(stems, indent=2) + "\n")

manifest_path = out / "manifest.json"
manifest = json.loads(manifest_path.read_text())
for scene in manifest.get("scenes", []):
    # These pointed at WAVs that the site does not serve.
    scene.pop("mix_wav", None)
    scene.pop("stems", None)
    scene.pop("manifest", None)
if manifest.get("stingers"):
    for stinger in manifest["stingers"].get("stingers", []):
        stinger.pop("file", None)
manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
PY

echo "site audio written to $OUT"
