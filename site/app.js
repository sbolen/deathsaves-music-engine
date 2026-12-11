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
  { id: "checks", label: "Dice & Checks", note: "Rolls, saves, initiative, clocks, and attention." },
  { id: "combat", label: "Combat", note: "Hits, misses, hazards, and conditions." },
  { id: "exploration", label: "Exploration", note: "Stealth, loot, locks, doors, puzzles, and clues." },
  { id: "social", label: "Social", note: "Persuasion, intimidation, deception, and a caught lie." },
  { id: "magic", label: "Magic", note: "Casting, counters, concentration, surges, and travel." },
  { id: "villain", label: "Villain & Boss", note: "Reveals, lair actions, phases, escapes, and the fall." },
  { id: "recovery", label: "Death & Recovery", note: "Drops, death saves, stabilization, healing, and last words." },
  { id: "table", label: "Inspiration & Table", note: "Inspiration, rests, divine aid, and session beats." },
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

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// ---------------------------------------------------------------------------
// Bed player: two streaming decks + equal-power crossfade
// ---------------------------------------------------------------------------

let selectedScene = null;
let defaultScene = null;
let bedMaster = null;
let bedMoodLow = null;
let bedMoodHigh = null;
let bedMoodShelf = null;
let bedMood = "neutral";
let bedMasterLevel = 0.8;
if (window.TableState) {
  const savedVolume = Number(window.TableState.read().volume);
  if (Number.isFinite(savedVolume)) {
    bedMasterLevel = Math.min(1, Math.max(0, savedVolume));
  }
  if (window.TableMood) bedMood = window.TableMood.normalise(window.TableState.read().mood);
}
let deckA = null;
let deckB = null;
let activeDeck = null;
let transitionState = null;
let transitionToken = 0;
let sceneRequestToken = 0;
let bedNote = "";
let bedShown = false;
const sceneIndex = new Map();
const stingerIndex = new Map();
let autoStinger = true;
if (window.TableState) {
  const savedAuto = window.TableState.read().autoStinger;
  if (typeof savedAuto === "boolean") autoStinger = savedAuto;
}

function activeCard(name) {
  $$(".scene-card").forEach((card) => {
    const on = card.dataset.scene === name;
    card.classList.toggle("active", on);
    card.setAttribute("aria-pressed", String(on));
  });
}

/* The shared mini player paints this engine. Each change answers one
   snapshot, so the UI never reaches into the decks or the Web Audio graph. */
function playerSnapshot() {
  const deck = activeDeck;
  const liveDuration = deck && Number.isFinite(deck.audio.duration) && deck.audio.duration > 0
    ? deck.audio.duration
    : 0;
  const fallbackDuration = selectedScene ? Number(selectedScene.length_seconds) || 0 : 0;
  const meta = selectedScene
    ? `${noteName(selectedScene.root_midi)} ${titleCase(selectedScene.scale)} · `
      + `${Math.round(Number(selectedScene.length_seconds) || 0)}s loop`
    : "";
  return {
    title: selectedScene ? titleCase(selectedScene.name) : "Dungeon",
    eyebrow: bedNote || meta,
    kind: "scene",
    playing: Boolean(deck && !deck.audio.paused && !deck.audio.ended),
    currentTime: deck ? deck.audio.currentTime : 0,
    duration: liveDuration || fallbackDuration,
  };
}

function publishPlayer() {
  if (!selectedScene || !window.MiniPlayer || !window.MiniPlayer.refresh) return;
  window.MiniPlayer.refresh(playerSnapshot());
}

function updateBedButton() {
  publishPlayer();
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

/* A first visit opens the full bar, because the hub is the player page. Once
   the visitor has picked a view — here or anywhere else — their choice holds,
   exactly as on every other page. */
function showBed() {
  if (!window.MiniPlayer) return;
  if (!bedShown) {
    bedShown = true;
    if (!window.MiniPlayer.hasViewChoice || !window.MiniPlayer.hasViewChoice()) {
      window.MiniPlayer.expand();
    }
  }
  window.MiniPlayer.show();
  publishPlayer();
}

function updateBedProgress(deck) {
  if (deck === activeDeck) publishPlayer();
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
    if (deck === activeDeck) publishPlayer();
  });
  audio.addEventListener("play", () => {
    if (deck === activeDeck) updateBedButton();
    if (window.MiniPlayer && window.MiniPlayer.pulse) window.MiniPlayer.pulse();
  });
  audio.addEventListener("pause", () => {
    if (deck === activeDeck) updateBedButton();
  });
  return deck;
}

function applyBedMood(value) {
  const spec = window.TableMood ? window.TableMood.spec(value) : null;
  if (!spec) return;
  bedMood = spec.id;
  if (!audioCtx || !bedMoodLow) return;
  const now = audioCtx.currentTime;
  const set = (param, target) => {
    try {
      param.cancelScheduledValues(now);
      param.setTargetAtTime(target, now, 0.05);
    } catch {
      param.value = target;
    }
  };
  set(bedMoodLow.frequency, spec.lowpass);
  set(bedMoodHigh.frequency, spec.highpass);
  set(bedMoodShelf.gain, spec.shelf);
}

function initBedGraph(ctx) {
  if (bedMaster) return;
  bedMaster = ctx.createGain();
  bedMaster.gain.value = bedMasterLevel;
  bedMoodLow = ctx.createBiquadFilter();
  bedMoodLow.type = "lowpass";
  bedMoodLow.frequency.value = 20000;
  bedMoodLow.Q.value = 0.7;
  bedMoodHigh = ctx.createBiquadFilter();
  bedMoodHigh.type = "highpass";
  bedMoodHigh.frequency.value = 20;
  bedMoodHigh.Q.value = 0.7;
  bedMoodShelf = ctx.createBiquadFilter();
  bedMoodShelf.type = "highshelf";
  bedMoodShelf.frequency.value = 3200;
  bedMoodShelf.gain.value = 0;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -2;
  limiter.knee.value = 0;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.25;
  bedMaster.connect(bedMoodLow);
  bedMoodLow.connect(bedMoodHigh);
  bedMoodHigh.connect(bedMoodShelf);
  bedMoodShelf.connect(limiter);
  limiter.connect(masterAnalyser);
  applyBedMood(bedMood);
  deckA = makeDeck(ctx);
  deckB = makeDeck(ctx);
}

/* ------------------------------------------------------------------------
   Shared-player bridge

   The sound hub keeps its crossfading decks and stem mixer; the UI is the
   same mini player every other page uses. These methods are what its controls
   call, and snapshot() is what the bar and its meter read.
   --------------------------------------------------------------------- */

function toggleBed() {
  if (!selectedScene || !activeDeck) return;
  if (transitionState) finishTransition();
  if (activeDeck.audio.paused) {
    stopStems(); // one bed at a time
    // A deck loaded by a deep link may still be waiting on a suspended graph.
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    activeDeck.audio.play().catch(() => {});
  } else {
    activeDeck.audio.pause();
  }
  updateBedButton();
}

function seekBed(seconds) {
  if (!activeDeck || !Number.isFinite(activeDeck.audio.duration) || !activeDeck.audio.duration) return;
  activeDeck.audio.currentTime = Math.min(
    activeDeck.audio.duration,
    Math.max(0, Number(seconds) || 0)
  );
  publishPlayer();
}

function setBedVolume(level) {
  bedMasterLevel = Math.min(1, Math.max(0, Number(level) || 0));
  if (bedMaster && audioCtx) {
    bedMaster.gain.setTargetAtTime(bedMasterLevel, audioCtx.currentTime, 0.03);
  }
  if (window.TableState) window.TableState.setVolume(bedMasterLevel);
}

/* Header Play on the hub: toggle what is loaded, restore the table's scene,
   or start the dungeon. Always a click, so the context resumes. */
function launchBed() {
  if (selectedScene && activeDeck) {
    toggleBed();
    return;
  }
  const saved = window.TableState && window.TableState.read().scene;
  const restored = saved && saved.key ? sceneIndex.get(saved.key) : null;
  if (restored) {
    playScene(restored);
    return;
  }
  if (defaultScene) playScene(defaultScene);
}

function stopBed() {
  sceneRequestToken += 1;
  pauseBed();
  stopStems();
  [deckA, deckB].forEach((deck) => {
    if (!deck) return;
    deck.audio.pause();
    deck.audio.removeAttribute("src");
    deck.audio.load();
  });
  if (activeDeck) {
    holdParam(activeDeck.gain.gain, audioCtx ? audioCtx.currentTime : 0);
    activeDeck.gain.gain.value = 0;
  }
  activeDeck = null;
  selectedScene = null;
  bedNote = "";
  activeCard(null);
  if (window.TableState) window.TableState.setScene(null);
  if (window.MiniPlayer) window.MiniPlayer.hide();
}

if (window.MiniPlayer && window.MiniPlayer.setEngine) {
  window.MiniPlayer.setEngine({
    toggle: toggleBed,
    launch: launchBed,
    seek: seekBed,
    setVolume: setBedVolume,
    stop: stopBed,
    snapshot: playerSnapshot,
    analyser: () => (audioCtx && masterAnalyser)
      ? { node: masterAnalyser, rate: audioCtx.sampleRate }
      : null,
    volume: () => bedMasterLevel,
    setMood: applyBedMood,
    pause: () => {
      if (activeDeck && !activeDeck.audio.paused) activeDeck.audio.pause();
    },
  });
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

/* Score the moment a scene turns into an encounter. Only entry counts:
   combat-to-combat or boss-to-boss changes stay quiet, and the first scene
   after silence is never scored. */
function autoStingerFor(from, to) {
  if (!autoStinger || !from || !to) return null;
  const wasEncounter = from.game_state === "combat" || from.game_state === "boss";
  if (wasEncounter) return null;
  if (to.game_state === "boss") return stingerIndex.get("boss_reveal") || null;
  if (to.game_state === "combat") return stingerIndex.get("roll_for_initiative") || null;
  return null;
}

function equalPowerCurves(steps = 24) {
  const out = new Float32Array(steps);
  const inc = new Float32Array(steps);
  for (let i = 0; i < steps; i += 1) {
    const x = i / (steps - 1);
    out[i] = Math.cos((x * Math.PI) / 2);
    inc[i] = Math.sin((x * Math.PI) / 2);
  }
  return { out, inc };
}

/* Firefox cannot interrupt a setValueCurveAtTime: after a cancel it still
   rejects every later value event with "Can't add events during a curve event",
   and it lacks cancelAndHoldAtTime. Scheduling the equal-power shape as a short
   chain of linear ramps sounds the same, stays smooth at 24 points, and can be
   cancelled or retargeted mid-fade in every engine. */
function rampGain(param, values, start, duration) {
  param.cancelScheduledValues(start);
  const last = values.length - 1;
  param.setValueAtTime(values[0], start);
  for (let i = 1; i <= last; i += 1) {
    param.linearRampToValueAtTime(values[i], start + (duration * i) / last);
  }
}

/* Cancel what is scheduled from `when` on; the caller then sets or ramps the
   parameter from there. Only linear/exponential events are used now. */
function holdParam(param, when) {
  param.cancelScheduledValues(when);
}

function finishTransition() {
  if (!transitionState || !audioCtx) return;
  const { outgoing, incoming, timer } = transitionState;
  clearTimeout(timer);
  transitionToken += 1;
  if (incoming) {
    holdParam(incoming.gain.gain, audioCtx.currentTime);
    incoming.gain.gain.value = 1;
    incoming.filter.frequency.value = 20000;
  }
  if (outgoing) {
    holdParam(outgoing.gain.gain, audioCtx.currentTime);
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
    rampGain(outgoing.gain.gain, outCurve, now, duration);
    holdParam(outgoing.filter.frequency, now);
    outgoing.filter.frequency.setValueAtTime(20000, now);
    if (policy.filter) {
      outgoing.filter.frequency.exponentialRampToValueAtTime(700, now + duration);
    }
  }

  rampGain(incoming.gain.gain, inc, now, duration);
  holdParam(incoming.filter.frequency, now);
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
      holdParam(outgoing.gain.gain, ctx.currentTime);
      outgoing.gain.gain.value = 0;
      outgoing.filter.frequency.value = 20000;
    }
    holdParam(incoming.gain.gain, ctx.currentTime);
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
  rampGain(deck.gain.gain, inc, now, duration);
  holdParam(deck.filter.frequency, now);
  deck.filter.frequency.setValueAtTime(20000, now);
  const token = ++transitionToken;
  const timer = setTimeout(() => {
    if (token !== transitionToken) return;
    holdParam(deck.gain.gain, ctx.currentTime);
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
      holdParam(deck.gain.gain, audioCtx.currentTime);
      deck.gain.gain.value = 0;
      deck.filter.frequency.value = 20000;
    }
    deck.audio.pause();
  });
  if (activeDeck) {
    holdParam(activeDeck.gain.gain, audioCtx.currentTime);
    activeDeck.gain.gain.value = 1;
  }
  updateBedButton();
}

async function playScene(scene) {
  const ctx = ensureContext();
  /* A deep link (?scene=…) runs before any gesture. Wait for the context only
     inside the play attempt: the player still opens, paused, and a press on
     its transport resumes the graph. */
  const resumed = ctx.state === "suspended" ? ctx.resume().catch(() => {}) : null;

  if (selectedScene && selectedScene.name === scene.name && activeDeck) {
    finishTransition();
    if (activeDeck.audio.paused) {
      stopStems();
      if (resumed) await resumed;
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
  holdParam(incoming.gain.gain, ctx.currentTime);
  incoming.gain.gain.value = 0;
  incoming.filter.frequency.value = 20000;

  bedNote = "";
  activeCard(scene.name);
  showBed();
  rememberScene(scene);
  updateBedButton();

  try {
    if (resumed) await resumed;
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
    const auto = autoStingerFor(previousScene, scene);
    if (auto) fireStinger(auto);
    updateBedButton();
  } catch (_) {
    if (request !== sceneRequestToken) return;
    if (previousDeck && previousScene) {
      selectedScene = previousScene;
      activeDeck = previousDeck;
      activeCard(previousScene.name);
    } else {
      // Keep the first selection audible if the browser blocked the initial
      // play(); the shared player's button can retry from a clean gain.
      holdParam(incoming.gain.gain, ctx.currentTime);
      incoming.gain.gain.value = 1;
      bedNote = "Press play to start";
    }
    updateBedButton();
  }
}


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
    // One passive tap on the master output feeds the shared player's meter.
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
    if (window.MiniPlayer && window.MiniPlayer.pulse) window.MiniPlayer.pulse();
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

function fireStinger(entry) {
  const file = entry.file_mp3 || entry.file;
  if (!file) return;
  const audio = new Audio(`${AUDIO}stingers/${file}`);
  audio.volume = 0.95;
  const duration = Math.max(1.5, Number(entry.duration_seconds) || 2);
  playStinger(audio, duration);
  // Keep the shared meter alive through the hit, then let it idle down.
  if (window.MiniPlayer && window.MiniPlayer.pulse) window.MiniPlayer.pulse();
}

function hitStinger(button, entry) {
  fireStinger(entry);
  button.classList.add("firing");
  clearTimeout(button._firingTimer);
  button._firingTimer = setTimeout(() => button.classList.remove("firing"), 280);
}

/* The auto-stinger switch lives at the top of the stingers section. It is a
   preference, so it persists through TableState like the scene and volume. */
function paintAutoStinger() {
  const button = $("#auto-stinger");
  const label = $("#auto-stinger-label");
  if (!button) return;
  button.setAttribute("aria-pressed", String(autoStinger));
  if (label) label.textContent = autoStinger ? "Auto-stinger on" : "Auto-stinger off";
}

function setAutoStinger(next) {
  autoStinger = Boolean(next);
  if (window.TableState) window.TableState.setAutoStinger(autoStinger);
  paintAutoStinger();
}

function bindAutoStinger() {
  const button = $("#auto-stinger");
  if (!button) return;
  paintAutoStinger();
  button.addEventListener("click", () => setAutoStinger(!autoStinger));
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
  if (window.ScenePrefetch) window.ScenePrefetch.bind(card, `${AUDIO}${scene.mix}`);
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
    sceneIndex.clear();
    scenes.forEach((entry) => sceneIndex.set(entry.name, entry));
    stingerIndex.clear();
    stingers.forEach((entry) => stingerIndex.set(entry.name, entry));
    renderScenes(scenes);
    renderStingers(stingers);
    bindAutoStinger();

    const requestedScene = new URLSearchParams(location.search).get("scene");
    if (requestedScene) {
      const scene = scenes.find((entry) => entry.name === requestedScene);
      if (scene) {
        playScene(scene);
        const card = document.querySelector(`.scene-card[data-scene="${requestedScene}"]`);
        if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }

    defaultScene = scenes.find((s) => s.name === "dungeon") || scenes[0];
    $("#hero-play").addEventListener("click", () => playScene(defaultScene));

    // The shared player's header control (site-play.js) routes to the engine
    // bridge registered above; the hub no longer needs its own launcher.
    if (window.TableState) window.TableState.setLastTool("sound");
  } catch (_) {
    showBuildError();
  }
}

init();
