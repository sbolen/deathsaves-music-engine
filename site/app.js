/* DeathSaves.rip player — no framework, no build step.
   Reads audio/manifest.json (written by dungeon_ambience.py --all --mp3). */

const AUDIO = "/audio/";
const STEM_NAMES = ["drone", "air", "bells", "pulse"];
const NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

// Scene browser groupings. The manifest's `category` selects one of these.
const SCENE_GROUPS = [
  {
    id: "material",
    label: "Material Plane",
    note: "Taverns, roads, camps, and worlds of the Material.",
  },
  {
    id: "settlement",
    label: "Settlements",
    note: "Villages, halls, manors, and the places beneath them.",
  },
  {
    id: "inner",
    label: "Inner Planes",
    note: "The four elemental planes.",
  },
  {
    id: "astral",
    label: "Astral & Echoes",
    note: "The spaces between and the reflections of the world.",
  },
  {
    id: "outer",
    label: "Outer Planes",
    note: "The Great Wheel and its seventeen alignments.",
  },
  {
    id: "encounter",
    label: "Encounters",
    note: "Boss lairs and combat states.",
  },
  {
    id: "mood",
    label: "Moods",
    note: "Emotional beds for the moment, not the place.",
  },
];
const SCENE_GROUP_IDS = new Set(SCENE_GROUPS.map((group) => group.id));

// Stinger browser groupings. The manifest's `category` selects one of these.
const STINGER_GROUPS = [
  { id: "checks", label: "Dice & Checks", note: "Rolls, saves, initiative, and attention." },
  { id: "combat", label: "Combat", note: "Hits, misses, hazards, and conditions." },
  { id: "exploration", label: "Exploration", note: "Stealth, loot, locks, doors, and puzzles." },
  { id: "social", label: "Social", note: "Persuasion, intimidation, and deception." },
  { id: "magic", label: "Magic", note: "Casting, countering, summoning, and travel." },
  { id: "villain", label: "Villain & Boss", note: "Reveals, lair actions, phases, and escapes." },
  { id: "recovery", label: "Death & Recovery", note: "Death saves, stabilization, healing, and last words." },
  { id: "table", label: "Inspiration & Table", note: "Inspiration, level-ups, and session beats." },
];
const STINGER_GROUP_IDS = new Set(STINGER_GROUPS.map((group) => group.id));

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

function titleCase(value) {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function noteName(midi) {
  const n = ((Number(midi) % 12) + 12) % 12;
  return `${NOTE_NAMES[n]}${Math.floor(Number(midi) / 12) - 1}`;
}

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// ---------------------------------------------------------------------------
// Bed player: two streaming decks + equal-power crossfade
// ---------------------------------------------------------------------------

const playerBar = $("#player-bar");
const bedToggle = $("#bed-toggle");
const bedTitle = $("#bed-title");
const bedMeta = $("#bed-meta");
const bedSeek = $("#bed-seek");
const bedTime = $("#bed-time");
const bedVolume = $("#bed-volume");

let selectedScene = null;
let bedMaster = null;
let bedMasterLevel = Number(bedVolume.value);
if (window.TableState) {
  const savedVolume = Number(window.TableState.read().volume);
  if (Number.isFinite(savedVolume)) {
    bedMasterLevel = Math.min(1, Math.max(0, savedVolume));
    bedVolume.value = String(bedMasterLevel);
  }
}
let deckA = null;
let deckB = null;
let activeDeck = null;
let transitionState = null;
let transitionToken = 0;
let sceneRequestToken = 0;

function activeCard(name) {
  $$(".scene-card").forEach((card) => {
    const on = card.dataset.scene === name;
    card.classList.toggle("active", on);
    card.setAttribute("aria-pressed", String(on));
  });
}

function updateBedButton() {
  const playing = Boolean(activeDeck && !activeDeck.audio.paused && !activeDeck.audio.ended);
  bedToggle.textContent = playing ? "❚❚" : "▶";
  bedToggle.setAttribute("aria-label", playing ? "Pause" : "Play");
  try {
    window.dispatchEvent(new CustomEvent("deathsaves:playerchange", { detail: { playing } }));
  } catch (_) {
    /* The header button reads the state again on load if this is unsupported. */
  }
}

/* The bed player is the sound hub's copy of the table scene. Writing it here
   means the landing and toolkit pages restore the same scene, paused, on the
   next visit. */
function rememberScene(scene) {
  if (!window.TableState || !scene) return;
  window.TableState.setScene({
    src: `${AUDIO}${scene.mix}`,
    title: titleCase(scene.name),
    key: scene.name,
    kind: "scene",
    position: 0,
  });
}

function showBed() {
  playerBar.hidden = false;
  measureVisualizer();
}

function updateBedProgress(deck) {
  const duration = deck.audio.duration || (selectedScene ? selectedScene.length_seconds : 0);
  if (duration > 0 && Number.isFinite(duration)) {
    bedSeek.value = String(Math.round((deck.audio.currentTime / duration) * 1000));
    bedSeek.setAttribute(
      "aria-valuetext",
      `${formatTime(deck.audio.currentTime)} of ${formatTime(duration)}`
    );
  } else {
    bedSeek.removeAttribute("aria-valuetext");
  }
  bedTime.textContent = formatTime(deck.audio.currentTime);
}

function makeDeck(ctx) {
  const audio = new Audio();
  audio.loop = true; // every mix is loop-safe by construction
  audio.preload = "auto";
  audio.volume = 1;
  const source = ctx.createMediaElementSource(audio);
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 20000;
  filter.Q.value = 0.7;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  source.connect(filter);
  filter.connect(gain);
  gain.connect(bedMaster);
  const deck = { audio, source, filter, gain };
  audio.addEventListener("timeupdate", () => {
    if (deck === activeDeck) updateBedProgress(deck);
  });
  audio.addEventListener("loadedmetadata", () => {
    if (deck === activeDeck) bedTime.textContent = formatTime(0);
  });
  audio.addEventListener("play", () => {
    if (deck === activeDeck) updateBedButton();
    startVisualizer();
  });
  audio.addEventListener("pause", () => {
    if (deck === activeDeck) updateBedButton();
  });
  return deck;
}

function initBedGraph(ctx) {
  if (bedMaster) return;
  bedMaster = ctx.createGain();
  bedMaster.gain.value = bedMasterLevel;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -2;
  limiter.knee.value = 0;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.25;
  bedMaster.connect(limiter);
  limiter.connect(masterAnalyser);
  deckA = makeDeck(ctx);
  deckB = makeDeck(ctx);
}

function scenePitchClasses(scene) {
  const intervals = Array.isArray(scene.scale_intervals) ? scene.scale_intervals : [];
  const root = Number(scene.root_midi) || 0;
  return new Set(intervals.map((i) => (((root + Number(i)) % 12) + 12) % 12));
}

function transitionPolicy(from, to) {
  const hint = to.transition || {};
  const fromIntensity = Number(from?.intensity ?? 0.5);
  const toIntensity = Number(to?.intensity ?? 0.5);
  const jump = toIntensity - fromIntensity;
  const fromPitch = from ? scenePitchClasses(from) : new Set();
  const toPitch = scenePitchClasses(to);
  let shared = 0;
  toPitch.forEach((pc) => {
    if (fromPitch.has(pc)) shared += 1;
  });
  const overlap = shared / Math.max(1, Math.min(fromPitch.size || 1, toPitch.size || 1));
  const rootDelta = from
    ? Math.abs((((Number(to.root_midi) - Number(from.root_midi)) % 12) + 12) % 12)
    : 0;
  const distant = Boolean(from) && (overlap < 0.55 || [1, 6, 11].includes(rootDelta));

  let fade = hint.fade_seconds;
  let filter = hint.filter_sweep;
  if (fade == null) {
    if (jump > 0.5) fade = 3.0;
    else if (jump < -0.3) fade = 6.0;
    else if (from && from.game_state && from.game_state === to.game_state) fade = 3.5;
    else fade = 4.5;
    if (distant && jump <= 0.5) fade = Math.max(fade, 6.5);
  }
  if (filter == null) filter = jump > 0.35 || (distant && Math.abs(jump) <= 0.35);
  return {
    fade: Math.max(1.2, Math.min(10, Number(fade))),
    filter: Boolean(filter),
  };
}

function equalPowerCurves(steps = 64) {
  const out = new Float32Array(steps);
  const inc = new Float32Array(steps);
  for (let i = 0; i < steps; i += 1) {
    const x = i / (steps - 1);
    out[i] = Math.cos((x * Math.PI) / 2);
    inc[i] = Math.sin((x * Math.PI) / 2);
  }
  return { out, inc };
}

function finishTransition() {
  if (!transitionState || !audioCtx) return;
  const { outgoing, incoming, timer } = transitionState;
  clearTimeout(timer);
  transitionToken += 1;
  if (incoming) {
    incoming.gain.gain.cancelScheduledValues(audioCtx.currentTime);
    incoming.gain.gain.value = 1;
    incoming.filter.frequency.value = 20000;
  }
  if (outgoing) {
    outgoing.gain.gain.cancelScheduledValues(audioCtx.currentTime);
    outgoing.gain.gain.value = 0;
    outgoing.filter.frequency.value = 20000;
    outgoing.audio.pause();
    outgoing.audio.currentTime = 0;
  }
  transitionState = null;
}

function startCrossfade(outgoing, incoming, policy) {
  const ctx = audioCtx;
  const now = ctx.currentTime + 0.02;
  const duration = policy.fade;
  const { out, inc } = equalPowerCurves();
  const outgoingStart = outgoing ? Math.max(0, outgoing.gain.gain.value) : 0;
  const outCurve = out.map((v) => v * outgoingStart);

  if (outgoing) {
    outgoing.gain.gain.cancelScheduledValues(now);
    outgoing.gain.gain.setValueCurveAtTime(outCurve, now, duration);
    outgoing.filter.frequency.cancelScheduledValues(now);
    outgoing.filter.frequency.setValueAtTime(20000, now);
    if (policy.filter) {
      outgoing.filter.frequency.exponentialRampToValueAtTime(700, now + duration);
    }
  }

  incoming.gain.gain.cancelScheduledValues(now);
  incoming.gain.gain.setValueCurveAtTime(inc, now, duration);
  incoming.filter.frequency.cancelScheduledValues(now);
  incoming.filter.frequency.setValueAtTime(policy.filter ? 700 : 20000, now);
  if (policy.filter) {
    incoming.filter.frequency.exponentialRampToValueAtTime(20000, now + duration);
  }

  const token = ++transitionToken;
  const timer = setTimeout(() => {
    if (token !== transitionToken) return;
    if (outgoing) {
      outgoing.audio.pause();
      outgoing.audio.currentTime = 0;
      outgoing.gain.gain.cancelScheduledValues(ctx.currentTime);
      outgoing.gain.gain.value = 0;
      outgoing.filter.frequency.value = 20000;
    }
    incoming.gain.gain.cancelScheduledValues(ctx.currentTime);
    incoming.gain.gain.value = 1;
    incoming.filter.frequency.value = 20000;
    transitionState = null;
  }, duration * 1000 + 80);
  transitionState = { outgoing, incoming, timer };
}

function fadeInDeck(deck, policy) {
  const ctx = audioCtx;
  const now = ctx.currentTime + 0.02;
  const duration = Math.min(3, policy.fade);
  const { inc } = equalPowerCurves();
  deck.gain.gain.cancelScheduledValues(now);
  deck.gain.gain.setValueCurveAtTime(inc, now, duration);
  deck.filter.frequency.cancelScheduledValues(now);
  deck.filter.frequency.setValueAtTime(20000, now);
  const token = ++transitionToken;
  const timer = setTimeout(() => {
    if (token !== transitionToken) return;
    deck.gain.gain.cancelScheduledValues(ctx.currentTime);
    deck.gain.gain.value = 1;
    deck.filter.frequency.value = 20000;
    transitionState = null;
  }, duration * 1000 + 80);
  transitionState = { outgoing: null, incoming: deck, timer };
}

function pauseBed() {
  finishTransition();
  if (!audioCtx) return;
  [deckA, deckB].forEach((deck) => {
    if (!deck) return;
    if (deck !== activeDeck) {
      deck.gain.gain.cancelScheduledValues(audioCtx.currentTime);
      deck.gain.gain.value = 0;
      deck.filter.frequency.value = 20000;
    }
    deck.audio.pause();
  });
  if (activeDeck) activeDeck.gain.gain.value = 1;
  updateBedButton();
}

async function playScene(scene) {
  const ctx = ensureContext();
  if (ctx.state === "suspended") {
    try { await ctx.resume(); } catch (_) { /* gesture failure is silent */ }
  }

  if (selectedScene && selectedScene.name === scene.name && activeDeck) {
    finishTransition();
    if (activeDeck.audio.paused) {
      stopStems();
      try { await activeDeck.audio.play(); } catch (_) { /* gesture failure is silent */ }
    } else {
      activeDeck.audio.pause();
    }
    updateBedButton();
    return;
  }

  stopStems();
  finishTransition();
  const previousScene = selectedScene;
  const previousDeck = activeDeck;
  const incoming = activeDeck === deckA ? deckB : deckA;
  const request = ++sceneRequestToken;

  // A rapid second selection can leave a previous request's deck playing at
  // gain 0.  Stop it before reusing the other deck.
  if (previousDeck && previousDeck !== incoming && previousDeck.gain.gain.value <= 0.001) {
    previousDeck.audio.pause();
    previousDeck.audio.currentTime = 0;
  }

  selectedScene = scene;
  activeDeck = incoming;
  incoming.audio.pause();
  incoming.audio.currentTime = 0;
  incoming.audio.src = `${AUDIO}${scene.mix}`;
  incoming.audio.load();
  incoming.gain.gain.cancelScheduledValues(ctx.currentTime);
  incoming.gain.gain.value = 0;
  incoming.filter.frequency.value = 20000;

  activeCard(scene.name);
  showBed();
  bedTitle.textContent = titleCase(scene.name);
  bedMeta.textContent = `${noteName(scene.root_midi)} ${titleCase(scene.scale)} · ${Math.round(scene.length_seconds)}s loop`;
  bedSeek.value = "0";
  bedSeek.removeAttribute("aria-valuetext");
  bedTime.textContent = "0:00";
  rememberScene(scene);
  updateBedButton();

  try {
    await incoming.audio.play();
    if (request !== sceneRequestToken) return;
    const policy = transitionPolicy(previousScene, scene);
    if (
      previousDeck
      && previousDeck !== incoming
      && !previousDeck.audio.paused
      && previousDeck.gain.gain.value > 0.001
    ) {
      startCrossfade(previousDeck, incoming, policy);
    } else {
      fadeInDeck(incoming, policy);
    }
    updateBedButton();
  } catch (_) {
    if (request !== sceneRequestToken) return;
    if (previousDeck && previousScene) {
      selectedScene = previousScene;
      activeDeck = previousDeck;
      activeCard(previousScene.name);
      bedTitle.textContent = titleCase(previousScene.name);
      bedMeta.textContent = `${noteName(previousScene.root_midi)} ${titleCase(previousScene.scale)} · ${Math.round(previousScene.length_seconds)}s loop`;
    } else {
      // Keep the first selection audible if the browser blocked the initial
      // play(); the player-bar button can retry from a clean gain.
      incoming.gain.gain.cancelScheduledValues(ctx.currentTime);
      incoming.gain.gain.value = 1;
      bedMeta.textContent = `${noteName(scene.root_midi)} ${titleCase(scene.scale)} · press play`;
    }
    updateBedButton();
  }
}

bedToggle.addEventListener("click", () => {
  if (!selectedScene || !activeDeck) return;
  if (transitionState) finishTransition();
  if (activeDeck.audio.paused) {
    stopStems(); // one bed at a time
    activeDeck.audio.play().catch(() => {});
  } else {
    activeDeck.audio.pause();
  }
  updateBedButton();
});

bedSeek.addEventListener("input", () => {
  if (activeDeck && activeDeck.audio.duration && Number.isFinite(activeDeck.audio.duration)) {
    activeDeck.audio.currentTime = (Number(bedSeek.value) / 1000) * activeDeck.audio.duration;
  }
});

bedVolume.addEventListener("input", () => {
  bedMasterLevel = Number(bedVolume.value);
  if (bedMaster && audioCtx) {
    bedMaster.gain.setTargetAtTime(bedMasterLevel, audioCtx.currentTime, 0.03);
  }
  if (window.TableState) window.TableState.setVolume(bedMasterLevel);
});

// ---------------------------------------------------------------------------
// EQ visualizer — passive spectrum tap on the master output
// ---------------------------------------------------------------------------

const vizCanvas = $("#bed-visualizer");
const vizCtx = vizCanvas ? vizCanvas.getContext("2d") : null;
const VIZ_BARS = 28;
const VIZ_MIN_HZ = 45;
const VIZ_MAX_HZ = 14000;
const vizLevels = new Float32Array(VIZ_BARS);
const vizMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
let vizData = null;
let vizRAF = 0;
let vizLastFrame = 0;
let vizPaletteCache = null;
let vizWidth = 0;
let vizHeight = 0;
let vizDpr = 1;

// Measure on layout changes instead of every animation frame. Reading
// clientWidth/clientHeight per frame forced style work under the fixed bar.
function measureVisualizer() {
  if (!vizCanvas) return;
  vizWidth = vizCanvas.clientWidth;
  vizHeight = vizCanvas.clientHeight;
  vizDpr = Math.min(window.devicePixelRatio || 1, 2);
  if (!vizWidth || !vizHeight) return;
  const pixelWidth = Math.round(vizWidth * vizDpr);
  const pixelHeight = Math.round(vizHeight * vizDpr);
  if (vizCanvas.width !== pixelWidth || vizCanvas.height !== pixelHeight) {
    vizCanvas.width = pixelWidth;
    vizCanvas.height = pixelHeight;
  }
  startVisualizer();
}

function vizPalette() {
  if (!vizPaletteCache) {
    const styles = getComputedStyle(document.documentElement);
    vizPaletteCache = {
      low: styles.getPropertyValue("--viz-low").trim() || "#f76707", /* orange-7 */
      mid: styles.getPropertyValue("--viz-mid").trim() || "#ff922b", /* orange-5 */
      high: styles.getPropertyValue("--viz-high").trim() || "#ffd43b", /* yellow-4 */
    };
  }
  return vizPaletteCache;
}

// theme.js dispatches these after switching palettes or color mode. Drop the
// cached canvas colors and repaint once so the resting meter updates even
// when playback (and therefore the animation loop) is stopped.
function refreshVisualizerPalette() {
  vizPaletteCache = null;
  startVisualizer();
}
document.addEventListener("themechange", refreshVisualizerPalette);
document.addEventListener("modechange", refreshVisualizerPalette);

function visualizationActive() {
  return Boolean(
    stemPlaying
    || performance.now() < visualizerHoldUntil
    || (activeDeck && !activeDeck.audio.paused && !activeDeck.audio.ended)
  );
}

function startVisualizer() {
  if (!vizCtx || vizRAF) return;
  vizRAF = requestAnimationFrame(drawVisualizer);
}

function drawVisualizer(now) {
  vizRAF = 0;
  if (!vizCtx) return;

  // Respect reduced motion by updating the meter a few times a second
  // instead of every frame.
  if (vizMotionQuery.matches && now - vizLastFrame < 160) {
    vizRAF = requestAnimationFrame(drawVisualizer);
    return;
  }
  vizLastFrame = now;

  const width = vizWidth;
  const height = vizHeight;
  if (!width || !height) return; // player bar is hidden
  vizCtx.setTransform(vizDpr, 0, 0, vizDpr, 0, 0);
  vizCtx.clearRect(0, 0, width, height);

  if (masterAnalyser) {
    if (!vizData || vizData.length !== masterAnalyser.frequencyBinCount) {
      vizData = new Uint8Array(masterAnalyser.frequencyBinCount);
    }
    masterAnalyser.getByteFrequencyData(vizData);
  }

  const nyquist = audioCtx ? audioCtx.sampleRate / 2 : 24000;
  const span = VIZ_MAX_HZ / VIZ_MIN_HZ;
  const palette = vizPalette();
  const slot = width / VIZ_BARS;
  const barWidth = Math.max(1.5, slot * 0.62);
  const radius = Math.min(barWidth / 2, 2.5);

  const gradient = vizCtx.createLinearGradient(0, height, 0, 0);
  gradient.addColorStop(0, palette.low);
  gradient.addColorStop(0.6, palette.mid);
  gradient.addColorStop(1, palette.high);
  vizCtx.fillStyle = gradient;

  let peak = 0;
  for (let i = 0; i < VIZ_BARS; i += 1) {
    const f0 = VIZ_MIN_HZ * Math.pow(span, i / VIZ_BARS);
    const f1 = VIZ_MIN_HZ * Math.pow(span, (i + 1) / VIZ_BARS);
    let target = 0;
    if (vizData) {
      const lastBin = vizData.length - 1;
      const lo = Math.max(1, Math.min(lastBin, Math.round((f0 / nyquist) * lastBin)));
      const hi = Math.max(lo, Math.min(lastBin, Math.round((f1 / nyquist) * lastBin)));
      let value = 0;
      for (let bin = lo; bin <= hi; bin += 1) value = Math.max(value, vizData[bin]);
      // The bed is dark by design, so lift the upper bands a little.
      target = Math.min(1, (value / 255) * (1 + (i / VIZ_BARS) * 0.8));
    }

    const smoothing = target > vizLevels[i] ? 0.55 : 0.16;
    vizLevels[i] += (target - vizLevels[i]) * smoothing;
    if (vizLevels[i] < 0.001) vizLevels[i] = 0;
    peak = Math.max(peak, vizLevels[i]);

    const x = i * slot + (slot - barWidth) / 2;
    const barHeight = Math.max(1.5, vizLevels[i] * (height - 3));
    vizCtx.globalAlpha = vizLevels[i] > 0.001 ? 1 : 0.35;
    vizCtx.beginPath();
    if (typeof vizCtx.roundRect === "function") {
      vizCtx.roundRect(x, height - barHeight, barWidth, barHeight, radius);
    } else {
      vizCtx.rect(x, height - barHeight, barWidth, barHeight);
    }
    vizCtx.fill();
  }
  vizCtx.globalAlpha = 1;

  // Idle down to a quiet rest state (levels are zeroed below 0.001), then
  // stop scheduling frames.
  if (visualizationActive() || peak > 0) {
    vizRAF = requestAnimationFrame(drawVisualizer);
  }
}

window.addEventListener("resize", measureVisualizer);
if (typeof ResizeObserver === "function") {
  new ResizeObserver(measureVisualizer).observe(vizCanvas);
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) startVisualizer();
});

// ---------------------------------------------------------------------------
// Stem mixer
// ---------------------------------------------------------------------------

let audioCtx = null;
let masterAnalyser = null;
let stemManifest = null;
let stemBuffers = null;
let stemMaster = null;
let stemSources = [];
let stemGains = {};
let stemPlaying = false;

const stemToggle = $("#stem-toggle");
const stemStatus = $("#stem-status");
const stemMasterSlider = $("#stem-master");
const stemHint = $("#stem-hint");
const stemRows = $$(".stem-row");

function ensureContext() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) throw new Error("Web Audio is not available in this browser.");
    audioCtx = new Ctx();
    // One passive tap on the master output feeds the player-bar visualizer.
    // AnalyserNode passes audio through untouched, so both the bed (via the
    // limiter) and the stem mixer land here before the speakers.
    masterAnalyser = audioCtx.createAnalyser();
    masterAnalyser.fftSize = 512;
    masterAnalyser.smoothingTimeConstant = 0.78;
    masterAnalyser.minDecibels = -90;
    masterAnalyser.maxDecibels = -20;
    masterAnalyser.connect(audioCtx.destination);
    stemMaster = audioCtx.createGain();
    stemMaster.gain.value = Number(stemMasterSlider.value);
    stemMaster.connect(masterAnalyser);
    initBedGraph(audioCtx);
  }
  return audioCtx;
}

function stemLevel(name) {
  const row = stemRows.find((r) => r.dataset.stem === name);
  if (!row) return 0.8;
  return Number(row.querySelector(".slider").value);
}

function stemMuted(name) {
  const row = stemRows.find((r) => r.dataset.stem === name);
  const mute = row && row.querySelector(".mute");
  return Boolean(mute && mute.getAttribute("aria-pressed") === "true");
}

function applyStemGain(name, when = 0.02) {
  const gain = stemGains[name];
  if (!gain || !audioCtx) return;
  const value = stemMuted(name) ? 0 : stemLevel(name);
  gain.gain.setTargetAtTime(value, audioCtx.currentTime, when);
}

function setStemStatus(text) {
  stemStatus.textContent = text;
}

async function loadStems() {
  const response = await fetch(`${AUDIO}dungeon-demo/stem-manifest.json`);
  if (!response.ok) throw new Error(`stem manifest ${response.status}`);
  stemManifest = await response.json();
  const ctx = ensureContext();
  stemBuffers = await Promise.all(
    STEM_NAMES.map(async (name) => {
      const res = await fetch(`${AUDIO}dungeon-demo/${stemManifest.stems[name]}`);
      if (!res.ok) throw new Error(`${name} ${res.status}`);
      return ctx.decodeAudioData(await res.arrayBuffer());
    })
  );
}

function stopStems() {
  const wasPlaying = stemPlaying;
  stemSources.forEach((source) => {
    try { source.stop(); } catch (_) { /* already stopped */ }
    try { source.disconnect(); } catch (_) { /* already disconnected */ }
  });
  Object.values(stemGains).forEach((gain) => {
    try { gain.disconnect(); } catch (_) { /* already disconnected */ }
  });
  stemSources = [];
  stemGains = {};
  stemPlaying = false;
  stemToggle.setAttribute("aria-pressed", "false");
  stemToggle.innerHTML = '<span class="icon" aria-hidden="true">▶</span> Start stems';
  stemHint.textContent = "Start the stems, then move a fader.";
  if (wasPlaying) setStemStatus("Paused. Press start to bring the stems back in.");
}

async function startStems() {
  stemToggle.disabled = true;
  setStemStatus("Loading stems…");
  try {
    const ctx = ensureContext();
    if (ctx.state === "suspended") await ctx.resume();
    if (!stemBuffers) await loadStems();

    // One bed at a time: pause the scene player rather than layering two mixes.
    pauseBed();
    stopStems();

    const startAt = ctx.currentTime + 0.08;
    stemSources = STEM_NAMES.map((name, index) => {
      const source = ctx.createBufferSource();
      source.buffer = stemBuffers[index];
      source.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = stemMuted(name) ? 0 : stemLevel(name);
      source.connect(gain);
      gain.connect(stemMaster);
      source.start(startAt);
      stemGains[name] = gain;
      return source;
    });
    stemPlaying = true;
    startVisualizer();
    stemToggle.setAttribute("aria-pressed", "true");
    stemToggle.innerHTML = '<span class="icon" aria-hidden="true">❚❚</span> Pause stems';
    stemHint.textContent = "Move a fader. The loop is seamless.";
    setStemStatus("Playing. Four loop-safe stems, started on the same clock.");
  } catch (error) {
    stopStems();
    setStemStatus(`Stem audio is not built yet. Run scripts/build_site_audio.sh. (${error.message})`);
  } finally {
    stemToggle.disabled = false;
  }
}

stemToggle.addEventListener("click", () => {
  if (stemPlaying) stopStems();
  else startStems();
});

stemRows.forEach((row) => {
  const name = row.dataset.stem;
  const slider = row.querySelector(".slider");
  const mute = row.querySelector(".mute");
  slider.addEventListener("input", () => {
    applyStemGain(name, 0.03);
    if (window.TableState) window.TableState.setStems({ [name]: Number(slider.value) });
  });
  mute.addEventListener("click", () => {
    const next = mute.getAttribute("aria-pressed") !== "true";
    mute.setAttribute("aria-pressed", String(next));
    row.classList.toggle("muted-stem", next);
    applyStemGain(name, 0.03);
  });
});

/* Faders pick up where the last visit left them. Nothing autoplays: the stem
   levels only describe the mix, and the transport is still a click. */
if (window.TableState) {
  const savedStems = window.TableState.read().stems;
  stemRows.forEach((row) => {
    const saved = Number(savedStems[row.dataset.stem]);
    if (Number.isFinite(saved)) {
      row.querySelector(".slider").value = String(Math.min(1, Math.max(0, saved)));
    }
  });
}

stemMasterSlider.addEventListener("input", () => {
  if (stemMaster && audioCtx) {
    stemMaster.gain.setTargetAtTime(Number(stemMasterSlider.value), audioCtx.currentTime, 0.03);
  }
});

// ---------------------------------------------------------------------------
// Stingers
// ---------------------------------------------------------------------------

// One-shot stingers are plain Audio elements so they can overlap and retrigger.
// Each is tapped into masterAnalyser at play time so the EQ meter sees them too.
const stingerSources = new Set();
let visualizerHoldUntil = 0;

function releaseStingerSource(source) {
  if (!stingerSources.has(source)) return;
  try { source.disconnect(); } catch (_) { /* already disconnected */ }
  stingerSources.delete(source);
}

function playStinger(audio, durationSeconds) {
  let ctx = null;
  try {
    ctx = ensureContext();
  } catch (_) {
    // No Web Audio: let the element play straight to the output.
  }
  if (ctx) {
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    try {
      const source = ctx.createMediaElementSource(audio);
      source.connect(masterAnalyser);
      stingerSources.add(source);
      const release = () => releaseStingerSource(source);
      audio.addEventListener("ended", release);
      audio.addEventListener("error", release);
      // Safety net for a playback that never starts or never reports ended.
      setTimeout(release, (Math.max(1.5, Number(durationSeconds) || 2) + 15) * 1000);
    } catch (_) {
      // If the tap cannot be created, the element still plays normally.
    }
  }
  audio.play().catch(() => { /* gesture failure is silent */ });
}

function hitStinger(button, entry) {
  const file = entry.file_mp3 || entry.file;
  if (!file) return;
  const audio = new Audio(`${AUDIO}stingers/${file}`);
  audio.volume = 0.95;
  const duration = Math.max(1.5, Number(entry.duration_seconds) || 2);
  playStinger(audio, duration);
  // Keep the meter loop alive through the hit, then let it idle down.
  visualizerHoldUntil = performance.now() + (duration + 0.35) * 1000;
  startVisualizer();
  button.classList.add("firing");
  clearTimeout(button._firingTimer);
  button._firingTimer = setTimeout(() => button.classList.remove("firing"), 280);
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function sceneCategory(scene) {
  return SCENE_GROUP_IDS.has(scene.category) ? scene.category : "material";
}

function sceneCard(scene) {
  const card = el("button", "scene-card");
  card.type = "button";
  card.dataset.scene = scene.name;
  card.dataset.category = sceneCategory(scene);
  card.setAttribute("aria-pressed", "false");

  const alignment = scene.alignment ? ` · ${scene.alignment}` : "";
  const scale = `${noteName(scene.root_midi)} ${titleCase(scene.scale)}${alignment}`;
  const tilt = Number(scene.spectral_tilt_hz || 0) / 1000;

  const dot = el("span", "play-dot", "▶");
  dot.setAttribute("aria-hidden", "true");
  card.append(dot);

  const copy = el("span", "catalog-copy");
  // The visible text stays the accessible name; the verb is announced only.
  copy.append(el("span", "sr-only", "Play "));
  copy.append(el("span", "card-title", titleCase(scene.name)));
  copy.append(el("span", "catalog-meta", scale));
  copy.append(el("span", "card-desc", scene.description || ""));
  card.append(copy);

  card.title = `${titleCase(scene.name)} — ${tilt.toFixed(1)} kHz tilt, ${Math.round(scene.length_seconds)}s loop`;

  card.addEventListener("click", () => playScene(scene));
  return card;
}

function groupScenes(scenes) {
  return SCENE_GROUPS.map((group) => ({
    ...group,
    scenes: scenes.filter((scene) => sceneCategory(scene) === group.id),
  })).filter((group) => group.scenes.length);
}

let activeSceneGroup = "all";

function setSceneGroup(groupID) {
  activeSceneGroup = groupID;
  $$("#scene-subnav .scene-nav-chip").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.group === groupID));
  });
  $$("#scene-grid .scene-card, #scene-grid .scene-group-head").forEach((node) => {
    node.hidden = groupID !== "all" && node.dataset.category !== groupID;
  });
}

function renderSceneNav(groups, total) {
  const nav = $("#scene-subnav");
  if (!nav) return;
  nav.replaceChildren();
  const items = [
    { id: "all", label: "All scenes", count: total },
    ...groups.map((group) => ({ ...group, count: group.scenes.length })),
  ];
  items.forEach((item) => {
    const button = el("button", "scene-nav-chip");
    button.type = "button";
    button.dataset.group = item.id;
    button.setAttribute("aria-pressed", String(item.id === activeSceneGroup));
    button.append(el("span", null, item.label));
    button.append(el("span", "chip-count", String(item.count)));
    button.addEventListener("click", () => setSceneGroup(item.id));
    nav.append(button);
  });
}

function renderScenes(scenes) {
  const grid = $("#scene-grid");
  const groups = groupScenes(scenes);
  grid.replaceChildren();
  groups.forEach((group) => {
    const head = el("div", "scene-group-head");
    head.dataset.category = group.id;
    const copy = el("div", "scene-group-copy");
    copy.append(el("h3", null, group.label));
    copy.append(el("p", null, group.note));
    head.append(copy);
    head.append(el("span", "scene-group-count", `${group.scenes.length} scenes`));
    grid.append(head);
    group.scenes.forEach((scene) => grid.append(sceneCard(scene)));
  });
  renderSceneNav(groups, scenes.length);
  setSceneGroup(activeSceneGroup);
}

function stingerCategory(entry) {
  return STINGER_GROUP_IDS.has(entry.category) ? entry.category : "table";
}

function stingerCard(entry) {
  const button = el("button", "stinger");
  button.type = "button";
  button.dataset.category = stingerCategory(entry);
  button.dataset.stinger = entry.name;

  const dot = el("span", "play-dot", "▶");
  dot.setAttribute("aria-hidden", "true");
  button.append(dot);

  const copy = el("span", "catalog-copy");
  copy.append(el("span", "card-title", entry.event || titleCase(entry.name)));
  copy.append(el("span", "catalog-meta", `${Number(entry.duration_seconds || 0).toFixed(1)} s`));
  copy.append(el("span", "card-desc", entry.description || ""));
  button.append(copy);

  const label = entry.event || titleCase(entry.name);
  const seconds = Number(entry.duration_seconds || 0).toFixed(1);
  button.title = `Hit ${label} (${entry.name})`;
  button.setAttribute("aria-label", `${label}. ${seconds} seconds. ${entry.description || ""}`);

  button.addEventListener("click", () => hitStinger(button, entry));
  return button;
}

function groupStingers(stingers) {
  return STINGER_GROUPS.map((group) => ({
    ...group,
    stingers: stingers.filter((entry) => stingerCategory(entry) === group.id),
  })).filter((group) => group.stingers.length);
}

let activeStingerGroup = "all";

function setStingerGroup(groupID) {
  activeStingerGroup = groupID;
  $$("#stinger-subnav .scene-nav-chip").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.group === groupID));
  });
  $$("#stinger-grid .stinger, #stinger-grid .scene-group-head").forEach((node) => {
    node.hidden = groupID !== "all" && node.dataset.category !== groupID;
  });
}

function renderStingerNav(groups, total) {
  const nav = $("#stinger-subnav");
  if (!nav) return;
  nav.replaceChildren();
  const items = [
    { id: "all", label: "All stingers", count: total },
    ...groups.map((group) => ({ ...group, count: group.stingers.length })),
  ];
  items.forEach((item) => {
    const button = el("button", "scene-nav-chip");
    button.type = "button";
    button.dataset.group = item.id;
    button.setAttribute("aria-pressed", String(item.id === activeStingerGroup));
    button.append(el("span", null, item.label));
    button.append(el("span", "chip-count", String(item.count)));
    button.addEventListener("click", () => setStingerGroup(item.id));
    nav.append(button);
  });
}

function renderStingers(stingers) {
  const grid = $("#stinger-grid");
  const groups = groupStingers(stingers);
  grid.replaceChildren();
  groups.forEach((group) => {
    const head = el("div", "scene-group-head");
    head.dataset.category = group.id;
    const copy = el("div", "scene-group-copy");
    copy.append(el("h3", null, group.label));
    copy.append(el("p", null, group.note));
    head.append(copy);
    head.append(el("span", "scene-group-count", `${group.stingers.length} stingers`));
    grid.append(head);
    group.stingers.forEach((entry) => grid.append(stingerCard(entry)));
  });
  renderStingerNav(groups, stingers.length);
  setStingerGroup(activeStingerGroup);
}

function showBuildError() {
  const message = el("div", "error-note");
  message.innerHTML = "Audio is not built yet. Run <code>make site</code> (or <code>scripts/build_site_audio.sh</code>), then serve this folder over HTTP with <code>python3 -m http.server -d site 8000</code>.";
  const a = message.cloneNode(true);
  $("#scene-subnav").replaceChildren();
  $("#stinger-subnav").replaceChildren();
  $("#scene-grid").replaceChildren(message);
  $("#stinger-grid").replaceChildren(a);
  $("#hero-play").disabled = true;
  $("#stem-toggle").disabled = true;
  setStemStatus("Stem audio is not built yet.");
}

async function init() {
  try {
    const response = await fetch(`${AUDIO}manifest.json`, { cache: "no-cache" });
    if (!response.ok) throw new Error(`manifest ${response.status}`);
    const manifest = await response.json();
    const scenes = manifest.scenes || [];
    const stingers = manifest.stingers && manifest.stingers.stingers ? manifest.stingers.stingers : [];
    if (!scenes.length) throw new Error("manifest has no scenes");
    $("#proof-scenes").textContent = String(scenes.length);
    $("#proof-stingers").textContent = String(stingers.length);
    renderScenes(scenes);
    renderStingers(stingers);

    const requestedScene = new URLSearchParams(location.search).get("scene");
    if (requestedScene) {
      const scene = scenes.find((entry) => entry.name === requestedScene);
      if (scene) {
        playScene(scene);
        const card = document.querySelector(`.scene-card[data-scene="${requestedScene}"]`);
        if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }

    const dungeon = scenes.find((s) => s.name === "dungeon") || scenes[0];
    $("#hero-play").addEventListener("click", () => playScene(dungeon));

    // The header play control drives the full player on this page instead of
    // the mini player it uses everywhere else.
    window.SoundPage = {
      launch() {
        if (selectedScene && activeDeck) {
          bedToggle.click();
          return;
        }
        playScene(dungeon);
      },
      isPlaying() {
        return Boolean(activeDeck && !activeDeck.audio.paused && !activeDeck.audio.ended);
      },
    };
    if (window.TableState) window.TableState.setLastTool("sound");
  } catch (_) {
    showBuildError();
  }
}

init();
