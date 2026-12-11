/* Table events — the small vocabulary shared by the runner, the campaign
 * conductor, and the audio layer.
 *
 * It is deliberately tiny: no DOM, no framework, no network. The runner emits
 * what happened; TableAudio (or any later surface) decides what to play.
 *
 * Usage:
 *   TableEvents.on("combat.start", ({ label }) => { ... })
 *   TableEvents.emit("table.stinger", { src: "/audio/stingers/nat20.mp3" })
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TableEvents = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const listeners = new Map();

  function on(type, handler) {
    if (typeof type !== "string" || typeof handler !== "function") return () => {};
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(handler);
    return () => off(type, handler);
  }

  function off(type, handler) {
    const set = listeners.get(type);
    if (!set) return;
    set.delete(handler);
    if (!set.size) listeners.delete(type);
  }

  function once(type, handler) {
    const unsubscribe = on(type, (detail) => {
      unsubscribe();
      handler(detail);
    });
    return unsubscribe;
  }

  function emit(type, detail = {}) {
    const event = {
      type,
      at: Date.now(),
      ...detail,
    };
    const set = listeners.get(type);
    if (set) {
      Array.from(set).forEach((handler) => {
        try {
          handler(event);
        } catch (_) {
          /* One bad listener must not stop the rest of the table. */
        }
      });
    }
    return event;
  }

  function clear() {
    listeners.clear();
  }

  return {
    on,
    off,
    once,
    emit,
    clear,
    _listeners: listeners,
  };
});
