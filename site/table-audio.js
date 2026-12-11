/* Table audio — the one audio path for the runner and the campaign conductor.
 *
 * Scenes go through the persistent mini player. Stingers are one-shots. Duck
 * lowers the scene without changing the volume the visitor chose; panic fades
 * out; mood changes the filter layer rather than the scene file.
 *
 * It listens to TableEvents, so a page only has to say what happened:
 *   TableEvents.emit("table.stinger", { src: "/audio/stingers/nat20.mp3" })
 *   TableEvents.emit("table.scene", { entry })
 *   TableEvents.emit("table.duck", { on: true })
 *   TableEvents.emit("table.mood", { mood: "distant" })
 *   TableEvents.emit("table.panic", {})
 */
(function (root) {
  "use strict";
  if (!root) return;

  const STINGER_ROOT = "/audio/stingers/";
  const active = new Set();

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function player() {
    return root.MiniPlayer || null;
  }

  function stingerSource(src) {
    const value = String(src || "").trim();
    if (!value) return "";
    if (/^[a-z]+:/i.test(value) || value.startsWith("/") || value.startsWith("//")) {
      return value;
    }
    if (value.startsWith("audio/")) return `/${value}`;
    return `${STINGER_ROOT}${value}`;
  }

  function stinger(src, options = {}) {
    const url = stingerSource(src);
    if (!url) return null;
    const audio = new Audio(url);
    audio.volume = clamp(Number(options.volume == null ? 0.95 : options.volume), 0, 1);
    active.add(audio);
    const release = () => active.delete(audio);
    audio.addEventListener("ended", release);
    audio.addEventListener("error", release);
    setTimeout(release, 15000);
    audio.play().catch(release);
    return audio;
  }

  function scene(entry) {
    if (!entry || !root.MiniPlayer || typeof root.MiniPlayer.play !== "function") return;
    root.MiniPlayer.play(entry);
  }

  function setVolume(value) {
    const mini = player();
    if (!mini || typeof mini.setVolume !== "function") return;
    mini.setVolume(value);
  }

  function duck(on) {
    const mini = player();
    if (!mini || typeof mini.setDucked !== "function") return false;
    return mini.setDucked(on);
  }

  function mood(value) {
    const mini = player();
    if (!mini || typeof mini.setMood !== "function") return "neutral";
    return mini.setMood(value);
  }

  function panic() {
    const mini = player();
    if (mini && typeof mini.panic === "function") {
      mini.panic();
      return true;
    }
    return false;
  }

  function isDucked() {
    const mini = player();
    return Boolean(mini && typeof mini.isDucked === "function" && mini.isDucked());
  }

  function wire() {
    const events = root.TableEvents;
    if (!events) return;
    events.on("table.stinger", (event) => stinger(event.src, { volume: event.volume }));
    events.on("table.scene", (event) => scene(event.entry));
    events.on("table.duck", (event) => duck(event.on));
    events.on("table.mood", (event) => mood(event.mood));
    events.on("table.panic", () => panic());
  }

  root.TableAudio = {
    stinger,
    scene,
    setVolume,
    duck,
    mood,
    panic,
    isDucked,
    active,
    currentMood: () =>
      player() && typeof player().mood === "function" ? player().mood() : "neutral",
  };

  wire();
})(typeof globalThis !== "undefined" ? globalThis : this);
