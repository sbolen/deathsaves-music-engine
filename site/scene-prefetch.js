/* Warm the HTTP cache for a scene mix before the visitor commits.
 *
 * A mix is ~1.4 MB, and the incoming deck only starts loading after a scene is
 * picked. Hovering or keyboard-focusing a scene is intent, so warm the file
 * then; the deck's own request usually comes straight out of cache.
 *
 * Deliberately conservative: hover waits briefly so a pointer crossing the grid
 * does not start downloads, keyboard focus warms immediately, already-warmed
 * URLs are never fetched twice, and Data Saver / 2G connections are left alone.
 * There is no build step, so this stays a tiny global rather than a module.
 */
(() => {
  "use strict";

  const DWELL_MS = 150;
  const MAX_IN_FLIGHT = 2;

  const warmed = new Set();
  const queue = [];
  let inFlight = 0;

  function allowed() {
    const conn = navigator.connection;
    if (!conn) return true;
    if (conn.saveData) return false;
    return !/(^|-)2g$/.test(conn.effectiveType || "");
  }

  function drain() {
    while (inFlight < MAX_IN_FLIGHT && queue.length) {
      const url = queue.shift();
      inFlight += 1;
      fetch(url, { cache: "force-cache", credentials: "same-origin" })
        // Read the body so the whole file lands in the cache. It is released
        // right after; only the browser's copy is meant to persist.
        .then((response) => (response.ok ? response.arrayBuffer() : null))
        .catch(() => {
          // Offline or a build error: forget it so a later intent can retry.
          warmed.delete(url);
        })
        .finally(() => {
          inFlight -= 1;
          drain();
        });
    }
  }

  function warm(url) {
    if (!url || warmed.has(url) || !allowed()) return;
    warmed.add(url);
    queue.push(url);
    drain();
  }

  /* Attach hover/focus intent to one element and URL. */
  function bind(node, url) {
    if (!node || !url) return;
    let timer = 0;
    const stop = () => {
      if (timer) {
        clearTimeout(timer);
        timer = 0;
      }
    };
    node.addEventListener("pointerenter", () => {
      stop();
      timer = setTimeout(() => {
        timer = 0;
        warm(url);
      }, DWELL_MS);
    });
    node.addEventListener("pointerleave", stop);
    node.addEventListener("focus", () => {
      // Keyboard focus only; a mouse click also focuses, and by then the deck
      // is asking for the same file anyway.
      if (node.matches(":focus-visible")) warm(url);
    });
    node.addEventListener("blur", stop);
  }

  window.ScenePrefetch = { warm, bind };
})();
