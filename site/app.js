/* DeathSaves.rip player — no framework, no build step.
   Reads audio/manifest.json (written by dungeon_ambience.py --all --mp3). */

const AUDIO = "audio/";
const STEM_NAMES = ["drone", "air", "bells", "pulse"];
const NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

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
}

function showBed() {
  playerBar.hidden = false;
}

function updateBedProgress(deck) {
  const duration = deck.audio.duration || (selectedScene ? selectedScene.length_seconds : 0);
  if (duration > 0 && Number.isFinite(duration)) {
    bedSeek.value = String(Math.round((deck.audio.currentTime / duration) * 1000));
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
  limiter.connect(ctx.destination);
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
  bedTime.textContent = "0:00";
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
});

// ---------------------------------------------------------------------------
// Stem mixer
// ---------------------------------------------------------------------------

let audioCtx = null;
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
    stemMaster = audioCtx.createGain();
    stemMaster.gain.value = Number(stemMasterSlider.value);
    stemMaster.connect(audioCtx.destination);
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
  slider.addEventListener("input", () => applyStemGain(name, 0.03));
  mute.addEventListener("click", () => {
    const next = mute.getAttribute("aria-pressed") !== "true";
    mute.setAttribute("aria-pressed", String(next));
    row.classList.toggle("muted-stem", next);
    applyStemGain(name, 0.03);
  });
});

stemMasterSlider.addEventListener("input", () => {
  if (stemMaster && audioCtx) {
    stemMaster.gain.setTargetAtTime(Number(stemMasterSlider.value), audioCtx.currentTime, 0.03);
  }
});

// ---------------------------------------------------------------------------
// Stingers
// ---------------------------------------------------------------------------

function hitStinger(button, entry) {
  const file = entry.file_mp3 || entry.file;
  if (!file) return;
  const audio = new Audio(`${AUDIO}stingers/${file}`);
  audio.volume = 0.95;
  audio.play().catch(() => { /* gesture failure is silent */ });
  button.classList.add("firing");
  clearTimeout(button._firingTimer);
  button._firingTimer = setTimeout(() => button.classList.remove("firing"), 280);
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function renderScenes(scenes) {
  const grid = $("#scene-grid");
  grid.replaceChildren();
  scenes.forEach((scene) => {
    const card = el("button", "scene-card");
    card.type = "button";
    card.dataset.scene = scene.name;
    card.setAttribute("aria-pressed", "false");

    card.append(el("span", "scale", `${noteName(scene.root_midi)} ${titleCase(scene.scale)}`));
    card.append(el("span", "card-title", titleCase(scene.name)));
    card.append(el("span", "card-desc", scene.description || ""));

    const foot = el("span", "card-foot");
    const tilt = Number(scene.spectral_tilt_hz || 0) / 1000;
    foot.append(el("span", null, `${tilt.toFixed(1)} kHz tilt · ${Math.round(scene.length_seconds)}s loop`));
    foot.append(el("span", "play-dot", "▶"));
    card.append(foot);

    card.addEventListener("click", () => playScene(scene));
    grid.append(card);
  });
}

function renderStingers(stingers) {
  const grid = $("#stinger-grid");
  grid.replaceChildren();
  stingers.forEach((entry) => {
    const button = el("button", "stinger");
    button.type = "button";
    button.append(el("span", "stinger-event", `stinger · ${entry.name}`));
    button.append(el("span", "card-title", entry.event || titleCase(entry.name)));
    button.append(el("span", "card-desc", entry.description || ""));

    const foot = el("span", "stinger-foot");
    foot.append(el("span", null, `${Number(entry.duration_seconds || 0).toFixed(1)} s`));
    foot.append(el("span", "hit", "HIT"));
    button.append(foot);

    button.addEventListener("click", () => hitStinger(button, entry));
    grid.append(button);
  });
}

function showBuildError() {
  const message = el("div", "error-note");
  message.innerHTML = "Audio is not built yet. Run <code>make site</code> (or <code>scripts/build_site_audio.sh</code>), then serve this folder over HTTP with <code>python3 -m http.server -d site 8000</code>.";
  const a = message.cloneNode(true);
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

    const dungeon = scenes.find((s) => s.name === "dungeon") || scenes[0];
    $("#hero-play").addEventListener("click", () => playScene(dungeon));
  } catch (_) {
    showBuildError();
  }
}

init();
