/* In-page instrumentation and probing, as functions.
 *
 * The same function object is handed to Playwright (page.evaluate) and its
 * source string to WebDriver (execute/sync), so the two engines can never
 * drift apart.
 */

/* Wraps the Web Audio constructors so the test can see the graph the player
 * builds: how many sources, the gain value, the analyser buffer, and the media
 * element itself. Guarded so a re-run inside the same document is harmless. */
export function instrumentFn() {
  if (window.__docId) return true;
  window.__docId = Math.random().toString(36).slice(2);
  window.__ctxs = [];
  window.__nodes = { sources: 0, analysers: [], gains: [], el: null };

  const wrapCtor = (Ctx) => {
    if (!Ctx) return null;
    const Wrapped = function (...args) {
      const ctx = new Ctx(...args);
      window.__ctxs.push(ctx);
      return ctx;
    };
    Wrapped.prototype = Ctx.prototype;
    try { window.AudioContext = Wrapped; } catch { /* read-only */ }
    try { window.webkitAudioContext = Wrapped; } catch { /* read-only */ }
    return Ctx.prototype;
  };

  const proto = wrapCtor(window.AudioContext) || wrapCtor(window.webkitAudioContext);
  if (!proto) return true;

  for (const name of ["createAnalyser", "createGain", "createMediaElementSource"]) {
    const original = proto[name];
    if (!original) continue;
    proto[name] = function (...args) {
      const node = original.apply(this, args);
      if (name === "createAnalyser") window.__nodes.analysers.push(node);
      if (name === "createGain") window.__nodes.gains.push(node);
      if (name === "createMediaElementSource") {
        window.__nodes.sources += 1;
        window.__nodes.el = args[0];
      }
      return node;
    };
  }
  return true;
}

/* One snapshot of everything the checks care about. */
export function probeFn() {
  const el = window.__nodes && window.__nodes.el;
  const canvas = document.querySelector(".mini-player-eq");

  let lit = -1;
  if (canvas && canvas.width) {
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    lit = 0;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 8) lit += 1;
  }

  const ctx = window.__ctxs && window.__ctxs[window.__ctxs.length - 1];
  let peak = -1;
  const analyser = window.__nodes && window.__nodes.analysers[window.__nodes.analysers.length - 1];
  if (analyser) {
    const bins = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(bins);
    peak = 0;
    for (const value of bins) if (value > peak) peak = value;
  }

  const seek = document.querySelector(".mini-player-seek");
  const volume = document.querySelector(".mini-player-volume-range");

  return {
    docId: window.__docId || null,
    url: location.pathname,
    title: document.title,
    audioTime: el ? el.currentTime : null,
    paused: el ? el.paused : null,
    volume: el ? el.volume : null,
    ctxState: ctx ? ctx.state : null,
    sources: window.__nodes ? window.__nodes.sources : 0,
    gains: window.__nodes ? window.__nodes.gains.map((node) => node.gain.value) : [],
    analyserPeak: peak,
    lit,
    timeLabel: document.querySelector(".mini-player-time")?.textContent || "",
    seek: seek ? seek.value : null,
    seekMax: seek ? seek.max : null,
    miniVisible: Boolean(document.getElementById("mini-player")),
    miniTitle: document.querySelector(".mini-player-title")?.textContent || "",
    volumeInput: volume ? volume.value : null,
    demoPressed: document.getElementById("demo-play")?.getAttribute("aria-pressed") || null,
    mainFocus: document.activeElement === document.getElementById("main"),
    resultCount: document.querySelectorAll("#results > *").length,
    hasMain: Boolean(document.querySelector("main#main")),
    styles: Array.from(document.querySelectorAll('link[rel="stylesheet"][href]'))
      .map((link) => link.getAttribute("href")),
    /* The newest post is whatever the blog index leads with; the smoke test
       asserts the soft navigation lands on that href rather than a fixed slug. */
    leadHref: document.querySelector(".blog-lead-title a")?.getAttribute("href") || "",
    /* The scene chip in a post names its own scene, so the check follows the
       content instead of assuming a particular post is the lead. */
    chipTitle: document.querySelector("[data-scene-chip]")?.getAttribute("data-scene-title") || "",
  };
}

/* Moves the volume slider the way a visitor would, so the player's own
 * handlers and persistence run. */
export function setVolumeFn(level) {
  const input = document.querySelector(".mini-player-volume-range");
  if (!input) return false;
  input.value = String(level);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

export const instrumentSrc = `return (${instrumentFn.toString()})();`;
export const probeSrc = `return (${probeFn.toString()})();`;
export const setVolumeSrc = `return (${setVolumeFn.toString()}).apply(null, arguments);`;
