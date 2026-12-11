/* Persistent player for every page, including the sound hub.
 *
 * One <audio> element lives in a corner card at first. "Open full player"
 * expands the same card into a docked bottom bar without navigating; Minimize
 * returns it. Playback state is written to sessionStorage, so a scene keeps its
 * place when you move between pages in the same tab. The active scene, its
 * position, and the volume are also written to TableState (localStorage), so
 * the next visit can restore the scene paused with one click. If the browser's
 * autoplay policy refuses a gesture-less resume it lands paused with the play
 * button ready. The expanded view is kept separately and survives scene
 * changes and page swaps until the visitor minimizes it.
 *
 * The page scripts call window.MiniPlayer.toggleFromButton(button); the button
 * carries data-preview (file), data-title, data-kind, and data-key. The header
 * play control calls window.MiniPlayer.launch().
 *
 * The sound hub has its own Web Audio engine (crossfading decks, stems, and
 * stingers) and does not use the <audio> element. It calls setEngine() before
 * init, then refresh() whenever its playback changes, so this same UI drives
 * that engine. In that mode the player never touches audio, storage, or
 * TableState itself; the engine owns all of it.
 */

(() => {
  "use strict";

  const STATE_KEY = "deathsaves-mini-player";
  const VOLUME_KEY = "deathsaves-mini-volume";
  const VIEW_KEY = "deathsaves-mini-view";
  const DEFAULT_VOLUME = 0.8;
  const DEFAULT_SCENE = { src: "/audio/dungeon/mix.mp3", title: "Dungeon", key: "dungeon" };
  const SAVE_EVERY_MS = 1500;
  const TABLE_SAVE_EVERY_MS = 15000;
  const RESUME_WINDOW_MS = 2 * 60 * 1000;

  /* The EQ band. Frequency edges match the full player's meter so a scene
     reads the same wherever it is playing. */
  const EQ_BARS = 32;
  const EQ_MIN_HZ = 45;
  const EQ_MAX_HZ = 7000;
  const EQ_FLOOR = 2;
  const FALLBACK_VIZ = { low: "#f76707", mid: "#ff922b", high: "#ffd43b" };

  let audio = null;
  let state = null;
  let ui = null;
  let lastSave = 0;
  let lastTableSave = 0;
  let syncQueued = false;
  let tap = null;
  let tapBusy = false;
  let tapBlocked = false;
  let lastAnnounced = null;
  let eq = null;
  /* Non-null when another engine owns the audio (the sound hub). Kept separate
     from `audio` so no <audio> element is created on that page. */
  let engine = null;
  /* Expanded is a view, not playback: it survives scene changes, page swaps,
     and visits, and only the visitor's own expand/minimize control changes it. */
  let expanded = false;
  /* Duck and mood are score layers, not a new volume. The visitor's chosen
     level stays in baseLevel / TableState; the graph multiplies it. */
  let ducked = false;
  let moodId = "neutral";
  let baseLevel = null;
  let panicTimer = 0;

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  const table = () => window.TableState || null;

  function formatTime(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  }

  function readVolume() {
    const store = table();
    if (store) {
      const saved = Number(store.read().volume);
      if (Number.isFinite(saved)) return clamp(saved, 0, 1);
    }
    try {
      const value = Number(window.localStorage.getItem(VOLUME_KEY));
      if (Number.isFinite(value)) return clamp(value, 0, 1);
    } catch {
      // Private browsing can refuse storage.
    }
    return DEFAULT_VOLUME;
  }

  function readMood() {
    const mood = window.TableMood;
    const store = table();
    const saved = store ? store.read().mood : null;
    return mood ? mood.normalise(saved) : "neutral";
  }

  function readState() {
    try {
      const raw = window.sessionStorage.getItem(STATE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function readView() {
    try {
      return window.localStorage.getItem(VIEW_KEY) === "expanded";
    } catch {
      return false;
    }
  }

  /* False until the visitor picks a view, so the sound hub can open wide for a
     first-time visitor without overriding a compact choice made elsewhere. */
  function hasViewChoice() {
    try {
      return window.localStorage.getItem(VIEW_KEY) !== null;
    } catch {
      return false;
    }
  }

  function saveView() {
    try {
      window.localStorage.setItem(VIEW_KEY, expanded ? "expanded" : "compact");
    } catch {
      // Storage can be unavailable; the current view still holds in memory.
    }
  }

  /* ------------------------------------------------------------------------
     External engine

     The sound hub registers an engine with toggle, launch, seek, setVolume,
     stop, snapshot, and analyser. From then on this UI is only presentation:
     it calls those methods and paints whatever snapshot() reports. The engine
     keeps its own playback state and its own TableState record.
     --------------------------------------------------------------------- */

  function setEngine(api) {
    engine = api || {};
    if (ui) {
      measureEq();
      startEq();
    }
  }

  function readEngineSnapshot() {
    if (!engine || typeof engine.snapshot !== "function") return null;
    try {
      return engine.snapshot();
    } catch {
      return null;
    }
  }

  /* Paint an engine state. `info` is optional; without it the engine's own
     snapshot() is read. */
  function refresh(info) {
    if (!ui) return;
    const snapshot = info || readEngineSnapshot();
    if (!snapshot) return;
    state = state || { src: "", key: "", updatedAt: Date.now() };
    const before = `${state.title}|${state.eyebrow}|${state.kind}|${state.playing}`;
    if (Object.prototype.hasOwnProperty.call(snapshot, "title")) {
      state.title = snapshot.title || "Ambience";
    }
    if (Object.prototype.hasOwnProperty.call(snapshot, "eyebrow")) {
      state.eyebrow = snapshot.eyebrow || "";
    }
    if (Object.prototype.hasOwnProperty.call(snapshot, "kind")) {
      state.kind = snapshot.kind === "stinger" ? "stinger" : "scene";
    }
    state.playing = Boolean(snapshot.playing);
    state.currentTime = Number(snapshot.currentTime) || 0;
    state.duration = Number(snapshot.duration) || 0;
    const after = `${state.title}|${state.eyebrow}|${state.kind}|${state.playing}`;
    if (after === before) {
      updateProgress();
      if (state.playing) startEq();
      return;
    }
    updateUI();
    syncButtons();
    if (state.playing) startEq();
  }

  /* Expanding never touches playback. The bar and the corner card are the same
     player; this only changes how much of it the visitor can see. */
  function setExpanded(next, options = {}) {
    if (!ui) return;
    const value = Boolean(next);
    const previousFocus = document.activeElement;
    expanded = value;
    ui.root.classList.toggle("is-expanded", value);
    document.body.classList.toggle("player-expanded", value && !ui.root.hidden);
    ui.open.hidden = value;
    ui.minimize.hidden = !value;
    ui.open.setAttribute("aria-expanded", String(value));
    ui.minimize.setAttribute("aria-expanded", String(value));
    if (options.persist !== false) saveView();
    measureEq();
    /* The control that was pressed disappears; keep keyboard focus on its
       replacement instead of dropping it back to the top of the document. */
    if (options.focus !== false && (previousFocus === ui.open || previousFocus === ui.minimize)) {
      const target = value ? ui.minimize : ui.open;
      target.focus({ preventScroll: true });
    }
  }

  function saveNow() {
    if (engine || !state) return;
    if (audio) {
      if (Number.isFinite(audio.currentTime)) state.currentTime = audio.currentTime;
      state.playing = !audio.paused && !audio.ended;
    }
    state.updatedAt = Date.now();
    try {
      window.sessionStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch {
      // Storage can be unavailable; the in-memory state still works.
    }
    lastSave = Date.now();
  }

  /* The durable copy. Only scenes belong in the table record — a stinger is a
     one-shot, not the thing you want restored next Thursday. */
  function saveTable(force) {
    if (engine) return;
    const store = table();
    if (!store || !state || state.kind !== "scene") return;
    const now = Date.now();
    if (!force && now - lastTableSave < TABLE_SAVE_EVERY_MS) return;
    lastTableSave = now;
    const position = audio && Number.isFinite(audio.currentTime) ? audio.currentTime : state.currentTime;
    store.patch({
      scene: {
        src: state.src,
        title: state.title,
        key: state.key,
        kind: state.kind,
        position,
      },
      volume: currentVolume(),
    });
  }

  function announce() {
    const playing = Boolean(state && state.playing);
    /* refresh() repaints on every timeupdate; the header only cares when the
       transport actually changes. */
    if (playing === lastAnnounced) return;
    lastAnnounced = playing;
    try {
      window.dispatchEvent(new CustomEvent("deathsaves:playerchange", { detail: { playing } }));
    } catch {
      // Older engines; nothing depends on the event beyond the header button.
    }
  }

  function clearState() {
    state = null;
    try {
      window.sessionStorage.removeItem(STATE_KEY);
    } catch {
      // Ignore.
    }
  }

  function updateMediaSession() {
    if (!("mediaSession" in navigator)) return;
    if (state && typeof window.MediaMetadata === "function") {
      try {
        navigator.mediaSession.metadata = new window.MediaMetadata({
          title: state.title,
          artist: "DeathSaves.rip",
          album: state.kind === "stinger" ? "Stinger" : "Ambient scene",
        });
      } catch {
        // Older implementations can refuse metadata.
      }
    }
    try {
      navigator.mediaSession.playbackState = state && state.playing ? "playing" : "paused";
    } catch {
      // Ignore.
    }
  }

  function setupMediaSession() {
    if (!("mediaSession" in navigator)) return;
    const handlers = {
      play: () => attemptPlay(),
      pause: () => {
        if (audio) audio.pause();
      },
    };
    Object.entries(handlers).forEach(([action, handler]) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // The action is not supported in this browser.
      }
    });
  }

  function updateProgress() {
    if (!ui || !state) return;
    const duration = engine
      ? Number(state.duration) || 0
      : (Number.isFinite(audio && audio.duration) ? audio.duration : 0);
    const current = engine
      ? Number(state.currentTime) || 0
      : (Number.isFinite(audio && audio.currentTime) ? audio.currentTime : 0);
    if (duration > 0) {
      ui.seek.value = String(Math.round((current / duration) * 1000));
      ui.seek.setAttribute("aria-valuetext", `${formatTime(current)} of ${formatTime(duration)}`);
      ui.time.textContent = `${formatTime(current)} / ${formatTime(duration)}`;
    } else {
      ui.seek.value = "0";
      ui.seek.removeAttribute("aria-valuetext");
      ui.time.textContent = formatTime(current);
    }
  }

  function updateUI() {
    if (!ui || !state) return;
    const playing = Boolean(state.playing);
    ui.root.dataset.kind = state.kind;
    ui.root.dataset.mood = moodId;
    ui.root.dataset.ducked = ducked ? "true" : "false";
    ui.root.classList.toggle("is-ducked", ducked);
    ui.title.textContent = state.title;
    ui.eyebrow.textContent = state.eyebrow
      || (state.kind === "stinger" ? "Stinger" : "Scene");
    ui.toggle.textContent = playing ? "❚❚" : "▶";
    ui.toggle.setAttribute("aria-label", playing ? "Pause" : "Play");
    ui.toggle.setAttribute("aria-pressed", String(playing));

    ui.open.textContent = "Open full player";

    updateProgress();
    updateMediaSession();
    announce();
  }

  function show() {
    if (!ui) return;
    ui.root.hidden = false;
    document.body.classList.add("has-mini-player");
    document.body.classList.toggle("player-expanded", expanded);
    measureEq();
  }

  function hide() {
    if (!ui) return;
    ui.root.hidden = true;
    document.body.classList.remove("has-mini-player");
    document.body.classList.remove("player-expanded");
  }

  function syncButtons() {
    const playingSrc = state && state.playing ? state.src : null;
    document.querySelectorAll("[data-preview]").forEach((button) => {
      const on = Boolean(playingSrc) && button.dataset.preview === playingSrc;
      button.dataset.playing = on ? "true" : "false";
      button.setAttribute("aria-pressed", String(on));
    });
  }

  function onPlay() {
    if (!state) return;
    applyOutput();
    state.playing = true;
    updateUI();
    syncButtons();
    startEq();
    saveNow();
    saveTable(true);
  }

  function onPause() {
    if (!state) return;
    state.playing = false;
    updateUI();
    syncButtons();
    startEq();
    saveNow();
    saveTable(true);
  }

  function onEnded() {
    if (!state) return;
    state.playing = false;
    updateUI();
    syncButtons();
    startEq();
    saveNow();
    saveTable(true);
  }

  function onTimeUpdate() {
    updateProgress();
    if (Date.now() - lastSave > SAVE_EVERY_MS) {
      saveNow();
      saveTable(false);
    }
  }

  function onError() {
    if (!state) return;
    state.playing = false;
    updateUI();
  }

  function ensureAudio() {
    if (audio) return audio;
    audio = new Audio();
    audio.preload = "auto";
    audio.volume = readVolume();
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("error", onError);
    setupMediaSession();
    return audio;
  }

  /* ------------------------------------------------------------------------
     EQ tap

     The meter needs an AnalyserNode, so the element is routed once through a
     small Web Audio graph: element → gain → analyser → speakers. Routing
     moves volume into the gain node, so every volume write goes through
     applyVolume(). The graph is only built from a real click - a context
     created without a gesture is suspended, and a media element attached to a
     suspended graph is silent.
     --------------------------------------------------------------------- */

  function ensureTap() {
    if (engine || tap || tapBusy || !audio || tapBlocked) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) {
      tapBlocked = true;
      return;
    }

    let ctx;
    try {
      ctx = new Ctx();
    } catch {
      tapBlocked = true;
      return;
    }

    tapBusy = true;
    const settle = () => {
      tapBusy = false;
      if (!audio || tap) {
        try { ctx.close(); } catch { /* already closing */ }
        return;
      }
      if (ctx.state !== "running") {
        // No gesture, or the device refused. Leave the element unrouted so it
        // keeps playing, and try again on the next click.
        try { ctx.close(); } catch { /* already closing */ }
        return;
      }
      try {
        const source = ctx.createMediaElementSource(audio);
        const lowpass = ctx.createBiquadFilter();
        lowpass.type = "lowpass";
        lowpass.frequency.value = 20000;
        lowpass.Q.value = 0.7;
        const highpass = ctx.createBiquadFilter();
        highpass.type = "highpass";
        highpass.frequency.value = 20;
        highpass.Q.value = 0.7;
        const shelf = ctx.createBiquadFilter();
        shelf.type = "highshelf";
        shelf.frequency.value = 3200;
        shelf.gain.value = 0;
        const gain = ctx.createGain();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.8;
        analyser.minDecibels = -90;
        analyser.maxDecibels = -20;
        source.connect(lowpass);
        lowpass.connect(highpass);
        highpass.connect(shelf);
        shelf.connect(gain);
        gain.connect(analyser);
        analyser.connect(ctx.destination);
        baseLevel = baseLevel == null ? readVolume() : baseLevel;
        tap = { ctx, source, lowpass, highpass, shelf, gain, analyser };
        if (typeof ctx.addEventListener === "function") {
          ctx.addEventListener("statechange", onTapState);
        }
        applyMoodFilters();
        applyOutput();
        startEq();
      } catch {
        tapBlocked = true;
      }
    };

    let resumed;
    try {
      resumed = ctx.resume();
    } catch {
      resumed = null;
    }
    if (resumed && typeof resumed.then === "function") resumed.then(settle, settle);
    else settle();
  }

  /* An OS interruption can suspend the context mid-scene. Resume it while the
     scene is supposed to be playing; a resumed context keeps the meter and the
     speakers alive together. */
  function onTapState() {
    if (!tap || !state || !state.playing) return;
    if (tap.ctx.state === "suspended" || tap.ctx.state === "interrupted") {
      try { tap.ctx.resume().catch(() => {}); } catch { /* ignore */ }
    }
  }

  function moodSpec() {
    return window.TableMood ? window.TableMood.spec(moodId) : { trim: 1 };
  }

  function applyMoodFilters() {
    if (!tap) return;
    const spec = moodSpec();
    const now = tap.ctx.currentTime;
    const set = (param, value) => {
      try {
        param.cancelScheduledValues(now);
        param.setTargetAtTime(value, now, 0.04);
      } catch {
        param.value = value;
      }
    };
    set(tap.lowpass.frequency, Number(spec.lowpass) || 20000);
    set(tap.highpass.frequency, Number(spec.highpass) || 20);
    set(tap.shelf.gain, Number(spec.shelf) || 0);
  }

  /* The graph multiplies three things: the visitor's level, duck (a hold), and
     the mood trim. Keeping them separate means a duck or a mood never overwrites
     the volume the visitor chose. */
  function applyOutput() {
    if (!audio) return;
    const level = clamp(baseLevel == null ? readVolume() : baseLevel, 0, 1);
    const trim = Number(moodSpec().trim) || 1;
    const effective = clamp(level * (ducked ? 0.35 : 1) * trim, 0, 1);
    if (tap) {
      const now = tap.ctx.currentTime;
      try {
        tap.gain.gain.cancelScheduledValues(now);
        tap.gain.gain.setTargetAtTime(effective, now, 0.02);
      } catch {
        tap.gain.gain.value = effective;
      }
      audio.volume = 1;
    } else {
      audio.volume = level;
    }
  }

  function applyVolume(value) {
    baseLevel = clamp(Number(value) || 0, 0, 1);
    applyOutput();
  }

  /* The volume the visitor set. With the EQ tap live the element is pinned at
     1 and the gain node carries the level, so reading audio.volume there would
     report full blast; this is what gets written to the table record. */
  function currentVolume() {
    if (engine && typeof engine.volume === "function") {
      return clamp(Number(engine.volume()) || 0, 0, 1);
    }
    if (baseLevel != null) return clamp(baseLevel, 0, 1);
    if (tap) return clamp(tap.gain.gain.value, 0, 1);
    if (audio && Number.isFinite(audio.volume)) return clamp(audio.volume, 0, 1);
    return readVolume();
  }

  function setDucked(on) {
    const next = Boolean(on);
    if (ducked === next) return ducked;
    ducked = next;
    applyOutput();
    if (ui && ui.root) {
      ui.root.classList.toggle("is-ducked", ducked);
      ui.root.dataset.ducked = ducked ? "true" : "false";
    }
    if (engine && typeof engine.setDucked === "function") engine.setDucked(ducked);
    return ducked;
  }

  function setMood(value, options = {}) {
    const next = window.TableMood ? window.TableMood.normalise(value) : "neutral";
    const changed = next !== moodId;
    moodId = next;
    if (changed) {
      applyMoodFilters();
      applyOutput();
      if (engine && typeof engine.setMood === "function") engine.setMood(moodId);
    }
    if (!engine && options.persist !== false && table()) table().setMood(moodId);
    if (ui && ui.root) ui.root.dataset.mood = moodId;
    return moodId;
  }

  function panic() {
    if (engine) {
      if (typeof engine.panic === "function") {
        engine.panic();
      } else if (typeof engine.pause === "function") {
        engine.pause();
      }
      return;
    }
    if (!audio || audio.paused) return;
    const fadeSeconds = 0.24;
    if (tap) {
      const now = tap.ctx.currentTime;
      const current = Math.max(0.0001, tap.gain.gain.value);
      try {
        tap.gain.gain.cancelScheduledValues(now);
        tap.gain.gain.setValueAtTime(current, now);
        tap.gain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSeconds);
      } catch {
        tap.gain.gain.value = 0.0001;
      }
    }
    window.clearTimeout(panicTimer);
    panicTimer = window.setTimeout(() => {
      if (!audio) return;
      audio.pause();
      applyOutput();
    }, fadeSeconds * 1000 + 40);
  }

  /* ------------------------------------------------------------------------
     EQ meter
     --------------------------------------------------------------------- */

  function eqPalette() {
    if (!eq) return FALLBACK_VIZ;
    if (!eq.palette) {
      const styles = window.getComputedStyle(document.documentElement);
      const read = (name, fallback) => styles.getPropertyValue(name).trim() || fallback;
      eq.palette = {
        low: read("--viz-low", FALLBACK_VIZ.low),
        mid: read("--viz-mid", FALLBACK_VIZ.mid),
        high: read("--viz-high", FALLBACK_VIZ.high),
      };
    }
    return eq.palette;
  }

  /* theme.js changes palettes and color modes on the document, not the player.
     Drop the cached canvas colors and repaint once so the resting meter
     follows the new accent even while paused. */
  function refreshEqPalette() {
    if (!eq) return;
    eq.palette = null;
    startEq();
  }

  function measureEq() {
    if (!eq) return;
    const width = eq.canvas.clientWidth;
    const height = eq.canvas.clientHeight;
    eq.width = width;
    eq.height = height;
    eq.dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (!width || !height) return;
    const pixelWidth = Math.round(width * eq.dpr);
    const pixelHeight = Math.round(height * eq.dpr);
    if (eq.canvas.width !== pixelWidth || eq.canvas.height !== pixelHeight) {
      eq.canvas.width = pixelWidth;
      eq.canvas.height = pixelHeight;
    }
    startEq();
  }

  function startEq() {
    if (!eq || eq.frame) return;
    eq.frame = window.requestAnimationFrame(drawEq);
  }

  /* The meter reads either the element tap (ordinary pages) or the external
     engine's analyser (the sound hub, which already taps its master output). */
  function liveAnalyser() {
    if (tap) return { node: tap.analyser, rate: tap.ctx.sampleRate };
    if (engine && typeof engine.analyser === "function") {
      try {
        const source = engine.analyser();
        if (source && source.node) {
          return { node: source.node, rate: Number(source.rate) || 24000 };
        }
      } catch {
        // No live graph yet; the meter rests.
      }
    }
    return null;
  }

  function drawEq(now) {
    if (!eq) return;
    eq.frame = 0;
    const width = eq.width;
    const height = eq.height;
    if (!width || !height) return;

    // Reduced motion keeps the meter honest but calm: a few updates a second
    // instead of every frame.
    const reducing = eq.reduce.matches;
    if (reducing && now - eq.drawnAt < 160) {
      eq.frame = window.requestAnimationFrame(drawEq);
      return;
    }
    const delta = Math.min(400, Math.max(8, now - eq.drawnAt || 16));
    eq.drawnAt = now;

    const ctx = eq.ctx;
    ctx.setTransform(eq.dpr, 0, 0, eq.dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const analyser = liveAnalyser();
    if (analyser) {
      if (!eq.data || eq.data.length !== analyser.node.frequencyBinCount) {
        eq.data = new Uint8Array(analyser.node.frequencyBinCount);
      }
      analyser.node.getByteFrequencyData(eq.data);
    }

    // Bands this narrow sit under one bin at the bass end and several at the
    // top; take the loudest bin in each so a corner of the spectrum is not
    // averaged away.
    const nyquist = analyser ? analyser.rate / 2 : 24000;
    const span = EQ_MAX_HZ / EQ_MIN_HZ;
    const raw = eq.raw;
    let loudest = 0;
    for (let index = 0; index < EQ_BARS; index += 1) {
      let value = 0;
      if (analyser && eq.data) {
        const from = EQ_MIN_HZ * Math.pow(span, index / EQ_BARS);
        const to = EQ_MIN_HZ * Math.pow(span, (index + 1) / EQ_BARS);
        const lastBin = eq.data.length - 1;
        const lo = Math.max(1, Math.min(lastBin, Math.round((from / nyquist) * lastBin)));
        const hi = Math.max(lo, Math.min(lastBin, Math.round((to / nyquist) * lastBin)));
        for (let bin = lo; bin <= hi; bin += 1) value = Math.max(value, eq.data[bin]);
      }
      raw[index] = value / 255;
      if (raw[index] > loudest) loudest = raw[index];
    }

    // Scenes sit at very different levels, so the meter normalizes against the
    // loudest band it has seen lately. The 12% headroom keeps the loudest bar
    // just under the top, so a transient still reads as a peak instead of the
    // whole left side clipping into one flat block.
    eq.ceiling = Math.max(loudest * 1.12, eq.ceiling * Math.exp(-delta / 2600));
    eq.ceiling = Math.min(1.2, Math.max(eq.ceiling, 0.26));

    const palette = eqPalette();
    const slot = width / EQ_BARS;
    const barWidth = Math.max(2, slot * 0.36);
    const radius = Math.min(barWidth / 2, 1.5);
    const travel = Math.max(0, height - EQ_FLOOR);

    const gradient = ctx.createLinearGradient(0, height, 0, 0);
    gradient.addColorStop(0, palette.low);
    gradient.addColorStop(0.62, palette.mid);
    gradient.addColorStop(1, palette.high);
    ctx.fillStyle = gradient;

    let peak = 0;
    for (let index = 0; index < EQ_BARS; index += 1) {
      // A square-root-ish curve opens the quiet bands up. Ambient beds are
      // bass-heavy; without it the meter reads as one wall at the left.
      const target = Math.pow(Math.min(1, raw[index] / eq.ceiling), 0.7);
      const level = eq.levels[index];
      eq.levels[index] = level + (target - level) * (target > level ? 0.55 : 0.16);
      if (eq.levels[index] < 0.001) eq.levels[index] = 0;
      peak = Math.max(peak, eq.levels[index]);

      const lit = eq.levels[index];
      const barHeight = EQ_FLOOR + lit * travel;
      ctx.globalAlpha = lit > 0.001 ? 1 : 0.3;
      const x = index * slot + (slot - barWidth) / 2;
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(x, height - barHeight, barWidth, barHeight, radius);
      } else {
        ctx.rect(x, height - barHeight, barWidth, barHeight);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const playing = Boolean(state && state.playing);
    if (playing || peak > 0.002) {
      eq.frame = window.requestAnimationFrame(drawEq);
    }
  }

  function attemptPlay() {
    if (!audio || !state) return;
    const result = audio.play();
    if (result && typeof result.catch === "function") {
      result.catch(() => {
        if (!state) return;
        state.playing = false;
        updateUI();
        saveNow();
      });
    }
  }

  function toggle() {
    if (engine) {
      if (typeof engine.toggle === "function") engine.toggle();
      return;
    }
    if (!audio || !state) return;
    ensureTap();
    if (audio.paused) {
      if (audio.ended || (Number.isFinite(audio.duration) && audio.currentTime >= audio.duration - 0.05)) {
        try {
          audio.currentTime = 0;
        } catch {
          // Ignore.
        }
      }
      attemptPlay();
    } else {
      audio.pause();
    }
  }

  function start(entry) {
    if (engine) return;
    const element = ensureAudio();
    const at = Math.max(0, Number(entry.position) || 0);
    element.pause();
    state = {
      src: entry.src,
      title: entry.title || "Ambience",
      kind: entry.kind === "stinger" ? "stinger" : "scene",
      key: entry.key || "",
      currentTime: at,
      playing: false,
      updatedAt: Date.now(),
    };
    element.src = entry.src;
    element.loop = state.kind === "scene";
    ensureTap();
    applyVolume(readVolume());
    try {
      element.currentTime = 0;
    } catch {
      // Metadata may not be ready yet.
    }
    /* A handoff from the landing demo arrives with a place already played. */
    if (at > 0) {
      const seek = () => {
        try {
          element.currentTime = at;
        } catch {
          // Ignore a seek the element cannot take.
        }
      };
      if (element.readyState >= 1) seek();
      else element.addEventListener("loadedmetadata", seek, { once: true });
    }
    show();
    updateUI();
    startEq();
    if (state.kind === "scene") saveTable(true);
    attemptPlay();
  }

  /* Header Play. With a scene already loaded it toggles; with a saved scene
     from a previous visit it restores and plays; with nothing at all it starts
     the dungeon. Always called from a click, so the autoplay gesture is real. */
  function launch() {
    if (engine) {
      if (typeof engine.launch === "function") engine.launch();
      return;
    }
    if (state && audio) {
      toggle();
      return;
    }
    const saved = table() && table().read().scene;
    if (saved) {
      start({ ...saved, kind: "scene" });
      return;
    }
    start({ ...DEFAULT_SCENE, kind: "scene" });
  }

  function toggleFromButton(button) {
    if (!button) return;
    const src = button.dataset.preview;
    if (!src) return;
    if (state && state.src === src) {
      toggle();
      return;
    }
    start({
      src,
      title: button.dataset.title || button.textContent.trim(),
      kind: button.dataset.kind || "scene",
      key: button.dataset.key || "",
    });
  }

  function restore() {
    if (engine) return;
    const saved = readState();
    const stored = table() ? table().read() : null;
    const durable = stored ? stored.scene : null;

    let source = null;
    let shouldPlay = false;

    // The newer record wins. sessionStorage is written far more often while
    // this tab is open, so it usually leads; the durable copy takes over after
    // a reload or when another page (the sound hub) changed the scene.
    const savedAt = saved && saved.src ? Number(saved.updatedAt) || 0 : -1;
    const durableAt = durable && durable.src ? Number(stored.updatedAt) || 0 : -1;

    if (saved && saved.src && savedAt >= durableAt) {
      const fresh = Date.now() - (Number(saved.updatedAt) || 0) < RESUME_WINDOW_MS;
      shouldPlay = Boolean(saved.playing) && saved.kind === "scene" && fresh;
      source = {
        src: saved.src,
        title: saved.title,
        kind: saved.kind,
        key: saved.key,
        currentTime: Number(saved.currentTime) || 0,
        updatedAt: Number(saved.updatedAt) || Date.now(),
      };
    } else if (durable && durable.src) {
      // A previous visit, not this tab: restore the scene paused at its place.
      // One click on the header Play (or the player) resumes it.
      source = {
        src: durable.src,
        title: durable.title,
        kind: durable.kind,
        key: durable.key,
        currentTime: Number(durable.position) || 0,
        updatedAt: durableAt,
      };
    }

    if (!source) return;

    state = {
      src: source.src,
      title: source.title || "Ambience",
      kind: source.kind === "stinger" ? "stinger" : "scene",
      key: source.key || "",
      currentTime: source.currentTime,
      playing: shouldPlay,
      updatedAt: source.updatedAt,
    };

    const element = ensureAudio();
    element.loop = state.kind === "scene";
    applyVolume(readVolume());
    element.src = state.src;
    element.load();
    show();
    updateUI();
    startEq();

    const applyTime = () => {
      let time = state.currentTime;
      const duration = Number(element.duration);
      if (Number.isFinite(duration) && duration > 0) {
        if (state.kind === "stinger" && time >= duration - 0.05) time = 0;
        time = clamp(time, 0, duration);
      }
      try {
        element.currentTime = time;
      } catch {
        // Ignore a seek before the media is ready.
      }
      updateProgress();
      if (shouldPlay) attemptPlay();
    };

    if (element.readyState >= 1) applyTime();
    else element.addEventListener("loadedmetadata", applyTime, { once: true });
  }

  function createUI() {
    if (ui) return;

    const root = document.createElement("section");
    root.className = "mini-player";
    root.id = "mini-player";
    root.hidden = true;
    root.setAttribute("aria-label", "Ambience player");
    root.innerHTML = `
      <button class="mini-player-toggle" type="button" aria-label="Play" aria-pressed="false">▶</button>
      <div class="mini-player-track">
        <span class="mini-player-eyebrow">Scene</span>
        <strong class="mini-player-title">—</strong>
      </div>
      <div class="mini-player-actions">
        <button class="mini-player-minimize" type="button" aria-label="Minimize player" aria-expanded="true" hidden>Minimize</button>
        <button class="mini-player-close" type="button" aria-label="Close player">×</button>
      </div>
      <canvas class="mini-player-eq" width="0" height="0" aria-hidden="true"></canvas>
      <div class="mini-player-progress">
        <input class="slider mini-player-seek" type="range" min="0" max="1000" step="1" value="0" aria-label="Seek">
        <span class="mini-player-time" aria-hidden="true">0:00</span>
      </div>
      <label class="mini-player-volume">
        <span aria-hidden="true">Vol</span>
        <input class="slider mini-player-volume-range" type="range" min="0" max="1" step="0.01" value="0.8" aria-label="Volume">
      </label>
      <button class="mini-player-open" type="button" aria-expanded="false" aria-controls="mini-player">Open full player</button>
    `;
    document.body.append(root);

    ui = {
      root,
      toggle: root.querySelector(".mini-player-toggle"),
      title: root.querySelector(".mini-player-title"),
      eyebrow: root.querySelector(".mini-player-eyebrow"),
      seek: root.querySelector(".mini-player-seek"),
      time: root.querySelector(".mini-player-time"),
      volume: root.querySelector(".mini-player-volume-range"),
      open: root.querySelector(".mini-player-open"),
      minimize: root.querySelector(".mini-player-minimize"),
      close: root.querySelector(".mini-player-close"),
      eq: root.querySelector(".mini-player-eq"),
    };

    eq = {
      canvas: ui.eq,
      ctx: ui.eq.getContext("2d"),
      width: 0,
      height: 0,
      dpr: 1,
      levels: new Float32Array(EQ_BARS),
      raw: new Float32Array(EQ_BARS),
      ceiling: 0.24,
      data: null,
      frame: 0,
      drawnAt: 0,
      palette: null,
      reduce: window.matchMedia("(prefers-reduced-motion: reduce)"),
    };
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(measureEq).observe(ui.eq);
    } else {
      window.addEventListener("resize", measureEq);
    }

    ui.volume.value = String(readVolume());
    ui.toggle.addEventListener("click", toggle);
    ui.open.addEventListener("click", () => setExpanded(true));
    ui.minimize.addEventListener("click", () => setExpanded(false));
    root.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !expanded) return;
      event.stopPropagation();
      setExpanded(false);
    });
    /* Any press on the panel is a chance to build the audio tap for browsers
       that restore a scene without a gesture. */
    root.addEventListener("pointerdown", ensureTap);
    ui.close.addEventListener("click", () => {
      if (engine) {
        if (typeof engine.stop === "function") engine.stop();
        hide();
        startEq();
        return;
      }
      clearState();
      if (table()) table().patch({ scene: null });
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
      hide();
      syncButtons();
      announce();
      startEq();
    });
    ui.seek.addEventListener("input", () => {
      if (engine) {
        const duration = Number(state && state.duration) || 0;
        if (!duration || typeof engine.seek !== "function") return;
        engine.seek((Number(ui.seek.value) / 1000) * duration);
        return;
      }
      if (!audio || !Number.isFinite(audio.duration) || !audio.duration) return;
      audio.currentTime = (Number(ui.seek.value) / 1000) * audio.duration;
      saveNow();
    });
    ui.volume.addEventListener("input", () => {
      const value = clamp(Number(ui.volume.value), 0, 1);
      if (engine) {
        if (typeof engine.setVolume === "function") engine.setVolume(value);
        try {
          window.localStorage.setItem(VOLUME_KEY, String(value));
        } catch {
          // Ignore.
        }
        return;
      }
      applyVolume(value);
      if (table()) table().setVolume(value);
      try {
        window.localStorage.setItem(VOLUME_KEY, String(value));
      } catch {
        // Ignore.
      }
    });
  }

  function watchButtons() {
    if (typeof MutationObserver !== "function") return;

    const observer = new MutationObserver(() => {
      if (syncQueued) return;
      syncQueued = true;
      window.requestAnimationFrame(() => {
        syncQueued = false;
        syncButtons();
      });
    });

    /* The whole body, not the page's own results panel: page-nav.js replaces
       that panel when the visitor moves between pages, and the player outlives
       the swap. */
    observer.observe(document.body, { childList: true, subtree: true });
  }

  function init() {
    createUI();
    expanded = readView();
    setExpanded(expanded, { persist: false, focus: false });
    setMood(readMood(), { persist: false });
    /* With an external engine there is nothing to restore here: the sound hub
       starts its own scene (or the URL asks for one). */
    if (!engine) restore();
    watchButtons();
    syncButtons();
    /* A restored scene can start playing before the visitor touches the page.
       The audio graph needs a gesture to start, so the first press anywhere
       finishes the wiring. */
    document.addEventListener("pointerdown", ensureTap, { capture: true, passive: true });
  }

  window.addEventListener("pagehide", () => {
    saveNow();
    saveTable(true);
  });
  window.addEventListener("beforeunload", () => {
    saveNow();
    saveTable(true);
  });
  window.addEventListener("pageshow", () => {
    // Returning through the back/forward cache does not re-run init(); make
    // the controls agree with the audio element the browser restored.
    if (!audio || !state) return;
    state.playing = !audio.paused && !audio.ended;
    updateUI();
    syncButtons();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      saveNow();
      saveTable(true);
    } else {
      if (tap && tap.ctx.state === "suspended" && state && state.playing) {
        try { tap.ctx.resume().catch(() => {}); } catch { /* ignore */ }
      }
      startEq();
    }
  });
  document.addEventListener("themechange", refreshEqPalette);
  document.addEventListener("modechange", refreshEqPalette);

  /* End-of-post scene chips are anchors to the sound hub. On any page with
     this player they start the scene in place instead. Delegated from the
     document so it survives page-nav.js swapping <main> when a reader moves
     into the blog; blog pages need no behaviour script of their own. */
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const chip = event.target && event.target.closest
      ? event.target.closest("[data-scene-chip]")
      : null;
    if (!chip) return;
    const src = chip.dataset.sceneSrc;
    if (!src) return;
    event.preventDefault();
    start({
      src,
      title: chip.dataset.sceneTitle || "",
      key: chip.dataset.sceneKey || "",
      kind: "scene",
    });
  });

  window.MiniPlayer = {
    toggleFromButton,
    syncButtons,
    launch,
    toggle,
    /* The sound hub hands its engine over before DOMContentLoaded. */
    setEngine,
    isBridged: () => Boolean(engine),
    refresh,
    show,
    hide,
    hasViewChoice,
    expand() { setExpanded(true); },
    /* Let the meter animate through a one-shot even when no scene is playing. */
    pulse() { startEq(); },
    /* Start a specific scene from another page (the campaign hub). */
    play(entry) {
      if (engine) return;
      if (!entry || !entry.src) return;
      start({ ...entry, kind: entry.kind === "stinger" ? "stinger" : "scene" });
    },
    /* Used by the conductor's duck control and by any future table cue. */
    setVolume(value) {
      const level = clamp(Number(value), 0, 1);
      if (engine) {
        if (typeof engine.setVolume === "function") engine.setVolume(level);
      } else {
        applyVolume(level);
      }
      if (table()) table().setVolume(level);
      if (ui && ui.volume) ui.volume.value = String(level);
    },
    setDucked,
    isDucked: () => ducked,
    setMood: (value) => setMood(value),
    mood: () => moodId,
    panic,
    pause() {
      if (engine) {
        if (typeof engine.pause === "function") engine.pause();
        return;
      }
      if (audio && !audio.paused) audio.pause();
    },
    isPlaying: () => Boolean(state && state.playing),
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
