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
// Bed player
// ---------------------------------------------------------------------------

const bed = new Audio();
bed.loop = true; // every scene mix is loop-safe by construction
bed.preload = "none";
let selectedScene = null;

const playerBar = $("#player-bar");
const bedToggle = $("#bed-toggle");
const bedTitle = $("#bed-title");
const bedMeta = $("#bed-meta");
const bedSeek = $("#bed-seek");
const bedTime = $("#bed-time");
const bedVolume = $("#bed-volume");

function activeCard(name) {
  $$(".scene-card").forEach((card) => {
    const on = card.dataset.scene === name;
    card.classList.toggle("active", on);
    card.setAttribute("aria-pressed", String(on));
  });
}

function updateBedButton() {
  const playing = !bed.paused && !bed.ended;
  bedToggle.textContent = playing ? "❚❚" : "▶";
  bedToggle.setAttribute("aria-label", playing ? "Pause" : "Play");
}

function showBed() {
  playerBar.hidden = false;
}

async function playScene(scene) {
  if (selectedScene && selectedScene.name === scene.name) {
    if (bed.paused) {
      stopStems();
      try { await bed.play(); } catch (_) { /* gesture / decode failure */ }
    } else {
      bed.pause();
    }
    updateBedButton();
    return;
  }

  stopStems();
  selectedScene = scene;
  activeCard(scene.name);
  showBed();
  bedTitle.textContent = titleCase(scene.name);
  bedMeta.textContent = `${noteName(scene.root_midi)} ${titleCase(scene.scale)} · ${Math.round(scene.length_seconds)}s loop`;
  bed.src = `${AUDIO}${scene.mix}`;
  bed.load();
  try {
    await bed.play();
  } catch (_) {
    // Most browsers only allow this from a gesture; the button is a gesture.
    updateBedButton();
  }
  updateBedButton();
}

bedToggle.addEventListener("click", () => {
  if (!selectedScene) return;
  if (bed.paused) {
    stopStems(); // one bed at a time
    bed.play().catch(() => {});
  } else {
    bed.pause();
  }
  updateBedButton();
});

bed.addEventListener("play", updateBedButton);
bed.addEventListener("pause", updateBedButton);
bed.addEventListener("timeupdate", () => {
  const duration = bed.duration || (selectedScene ? selectedScene.length_seconds : 0);
  if (duration > 0 && Number.isFinite(duration)) {
    bedSeek.value = String(Math.round((bed.currentTime / duration) * 1000));
  }
  bedTime.textContent = formatTime(bed.currentTime);
});
bed.addEventListener("loadedmetadata", () => {
  bedTime.textContent = formatTime(0);
});

bedSeek.addEventListener("input", () => {
  if (bed.duration && Number.isFinite(bed.duration)) {
    bed.currentTime = (Number(bedSeek.value) / 1000) * bed.duration;
  }
});

bedVolume.addEventListener("input", () => {
  bed.volume = Number(bedVolume.value);
});
bed.volume = Number(bedVolume.value);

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
    if (!bed.paused) bed.pause();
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
