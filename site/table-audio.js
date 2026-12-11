/* Table audio — the one audio path for the runner and the campaign conductor.
 *
 * Scenes go through the persistent mini player. Stingers are one-shots. Duck
 * lowers the scene without changing the volume the visitor chose.
 *
 * It listens to TableEvents, so a page only has to say what happened:
 *   TableEvents.emit("table.stinger", { src: "/audio/stingers/nat20.mp3" })
 *   TableEvents.emit("table.scene", { entry })
 *   TableEvents.emit("table.duck", { on: true })
 */
(function (root) {
  "use strict";
  if (!root) return;

  const STINGER_ROOT = "/audio/stingers/";
  const active = new Set();
  let ducked = false;
  let baseVolume = null;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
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
    if (!root.MiniPlayer || typeof root.MiniPlayer.setVolume !== "function") return;
    root.MiniPlayer.setVolume(value);
  }

  function duck(on) {
    const enabled = Boolean(on);
    if (enabled) {
      if (ducked) return;
      const table = root.TableState;
      baseVolume = table && typeof table.read === "function" ? table.read().volume : 0.8;
      ducked = true;
      setVolume(Math.max(0.03, Number(baseVolume) * 0.35));
      return;
    }
    if (!ducked) return;
    ducked = false;
    setVolume(baseVolume == null ? 0.8 : baseVolume);
    baseVolume = null;
  }

  function wire() {
    const events = root.TableEvents;
    if (!events) return;
    events.on("table.stinger", (event) => stinger(event.src, { volume: event.volume }));
    events.on("table.scene", (event) => scene(event.entry));
    events.on("table.duck", (event) => duck(event.on));
  }

  root.TableAudio = {
    stinger,
    scene,
    setVolume,
    duck,
    isDucked: () => ducked,
    active,
  };

  wire();
})(typeof globalThis !== "undefined" ? globalThis : this);
