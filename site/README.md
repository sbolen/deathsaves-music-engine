# DeathSaves.rip — static player

Plain HTML, CSS, and JavaScript. No framework, no build step for the page
itself. The engine generates the audio; this folder presents it.

## Build the audio

From the engine directory:

```
./scripts/build_site_audio.sh
# or
make site
```

That renders:

- `audio/{scene}/mix.mp3` — 60 s previews of all six scenes;
- `audio/stingers/*.mp3` — the six one-shots;
- `audio/dungeon-demo/stems/*.mp3` — a 30 s four-stem set for the browser
  crossfader;
- `audio/manifest.json` and `audio/dungeon-demo/stem-manifest.json`.

The script deletes the WAV intermediates so the folder stays around 11 MB. For
VTT delivery, render WAV stems with the engine instead; the MP3s here are a
preview, not the master.

## Run locally

Fetch and Web Audio need HTTP, not `file://`:

```
python3 -m http.server -d site 8000
# open http://localhost:8000/
```

## Deploy

`site/` is static. Point Cloudflare Pages, GitHub Pages, Netlify, or any object
store at it. The audio is small enough to serve from the same origin; for a real
launch, put `site/audio/` behind a CDN with range requests and long cache
headers. The page reads `audio/manifest.json`, so re-running the build is enough
to update the track list.

## What the page does

- **Scenes** — one `<audio>` element, `loop = true`, source swapped from the
  manifest. Every mix is already loop-safe in the WAV master; the MP3 preview
  inherits the same fold.
- **Stems** — the four dungeon stems are fetched, decoded with
  `AudioContext.decodeAudioData`, and started from one `currentTime` with a
  `loop = true` buffer source per stem. Faders and mutes drive per-stem
  `GainNode`s. This is the Foundry/Roll20 workflow in miniature.
- **Stingers** — each button creates a fresh `Audio` element so a DM can
  retrigger or overlap a hit. Peak-normalised to −0.9 dBFS so they cut through
  the bed.
- **Player bar** — appears after the first scene selection; loops the bed and
  pauses the stem mixer so two beds never play at once.

## Notes

- The stem crossfader is a demo: MP3 decoder padding can introduce a few
  milliseconds at the loop point. The engine's WAV/FLAC stems are the ones to
  use in a VTT.
- The page works without JavaScript for reading, but not for playback.
- Licensing is an owner decision. The synthesis itself has no third-party
  audio; suggested split is MIT for code and CC0 for renders. Add the chosen
  license before publishing.
