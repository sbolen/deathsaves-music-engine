# Browser smoke test

Checks the two things that cannot be tested from Python: the mini player's Web
Audio graph, and the same-document navigation in `page-nav.js`. It drives real
browsers against a built `dist/`.

```
make dist          # once, if dist/ is missing
make smoke         # WebKit + Firefox, headless, ~40 s
make smoke-safari  # the real Safari app (see below)
node tests/browser/run.mjs --url=https://deathsaves.rip   # against the deployed site
```

`make smoke` needs a one-time `make smoke-setup` (installs Playwright and its
WebKit/Firefox builds). `make smoke-safari` additionally needs Safari's remote
automation switched on.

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
| `run-playwright.mjs` | WebKit + Firefox adapter |
| `run-safari.mjs` | Safari adapter over WebDriver |

Adding an engine means writing an adapter with `navigate`, `click`, `type`,
`back`, `refresh`, `resize`, `instrument`, `probe`, and `setVolume`; the checks
are shared.

## Limits

- Needs a built `dist/`; `make smoke` fails with a hint if it is missing rather
  than rebuilding (the audio build is slow).
- Firefox is launched with `media.autoplay.default = 1` so the gesture path is
  enforced. Chromium is not included because the site's own review already runs
  in Chrome; adding it is a one-line adapter.
- iOS Safari is out of reach here. The two iOS traps are handled by design
  (volume on a gain node, no context without a gesture), but the hardware mute
  switch still silences routed Web Audio, as it does for `sound.html`.
