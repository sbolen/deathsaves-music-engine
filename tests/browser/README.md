# Browser smoke test

Checks the two things that cannot be tested from Python: the mini player's Web
Audio graph, and the same-document navigation in `page-nav.js`. It drives real
browsers against a built `dist/`.

```
make dist          # once, if dist/ is missing
make smoke         # Chromium + WebKit + Firefox, headless
make smoke-safari  # the real Safari app (see below)
node tests/browser/run.mjs --url=https://deathsaves.rip   # against the deployed site
```

`make smoke` needs a one-time `make smoke-setup` (installs Playwright and its
Chromium/WebKit/Firefox builds). `make smoke-safari` additionally needs Safari's
remote automation switched on.

## What it proves

- A trusted click starts the scene; the harness never grants autoplay for free.
- Leaving the landing for `/toolkit.html` swaps content without a document
  load (`__docId` survives, the URL changes).
- The `<audio>` element survives that swap and its clock is still advancing a
  second later.
- `createMediaElementSource` was called, the `AudioContext` is `running`, the
  analyser sees non-zero signal, and the meter canvas has lit pixels.
- The element is pinned at `volume = 1` while routed, and the fader value lives
  on the `GainNode`.
- Setting the fader to 0.35 persists across a reload, and a click after the
  reload resumes audio with the graph intact.
- Page behaviours re-bind after a soft entry (the toolkit search still works).
- Back stays in-document.
- All eight document pages load standalone with their title and `<main>`.

The harness wraps `AudioContext`, `createAnalyser`, `createGain`, and
`createMediaElementSource` in the page, so these are observations of the real
graph rather than inferences from pixels.

## Safari

The other engines are Playwright builds. `make smoke-safari` drives the actual
Safari app through `safaridriver`, which is what exercises Safari's own
autoplay policy and media stack.

Once, on the machine:

```
sudo safaridriver --enable
```

or Safari → Settings → Advanced → **Show features for web developers**, then
**Develop → Allow Remote Automation**.

Safari must be quit and reopened once after that. Without the restart, the
first session hangs for 30 seconds and reports "The session timed out while
connecting to a Safari instance." `make smoke-safari` will quit and reopen
Safari for you if you ask:

```
RESTART_SAFARI=1 make smoke-safari
```

That closes your Safari windows (they are restored on relaunch). It also leaves
Safari open on the last page it tested. Sessions run in your normal Safari
profile, so `localStorage`/`sessionStorage` for the loopback origin are the
real thing; the origin uses an ephemeral port, so each run starts clean.

## Files

| Path | Role |
| --- | --- |
| `run.mjs` | CLI: parses flags, serves `dist/`, runs engines, summarises |
| `lib/server.mjs` | Static server on an ephemeral loopback port (with Range) |
| `lib/flow.mjs` | The checks, engine-agnostic |
| `lib/probe.mjs` | In-page instrumentation and probe, shared by both drivers |
| `lib/report.mjs` | PASS/FAIL recorder |
| `run-playwright.mjs` | Chromium + WebKit + Firefox adapter |
| `run-safari.mjs` | Safari adapter over WebDriver |

The Chromium, WebKit, and Firefox adapters share `runFlow`; Safari uses its own
WebDriver adapter. The assertions stay common across all four desktop engines.

## Limits

- Needs a built `dist/`; `make smoke` fails with a hint if it is missing rather
  than rebuilding (the audio build is slow).
- Firefox is launched with `media.autoplay.default = 1` so the gesture path is
  enforced. Chromium runs with its default autoplay policy and must start audio
  from the same trusted click as the other engines.
- Desktop automation does not exercise iOS Safari's media stack or hardware
  mute switch. Use the physical-device check below before a mobile-focused
  release; desktop WebKit is not a substitute.

## iOS Safari physical-device check

Run this on a physical iPhone in Safari against `https://deathsaves.rip`. The
available Xcode command line tools in this environment do not include
`simctl`, so an iOS simulator or device cannot be driven from this workspace.

1. Open the home page in a fresh Safari tab. Confirm audio is silent until you
   tap **Play this scene**.
2. Tap **Play this scene**. Confirm the scene starts, then use the header link
   to open the toolkit. Confirm playback continues across the in-page change.
3. Open the mini-player fader, lower it to about one third, and confirm the
   scene gets quieter without stopping.
4. Turn on the iPhone's silent mode with its switch or Action button. Confirm
   routed Web Audio is silenced; turn silent mode off and confirm playback
   returns. This behavior is a platform constraint, not a site setting.
5. Lock and unlock the phone, then tap the mini-player control if Safari paused
   playback. Confirm a user gesture resumes audio without reloading the page.

Record the iPhone model, iOS version, Safari result, and any autoplay, mute,
fader, navigation, or resume issue in `SESSION_LOG.md`.
