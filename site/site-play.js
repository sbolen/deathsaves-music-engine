/* Header play control.
 *
 * One button, one job: start the table's sound from any page. On pages with
 * the mini player it resumes or toggles that; on the sound hub it drives the
 * full player; with nothing loaded it starts the dungeon. The button mirrors
 * playback state so it reads Play or Pause without lying.
 */

(() => {
  "use strict";

  const button = document.querySelector("[data-play-launcher]");
  if (!button) return;

  const icon = button.querySelector(".site-play-icon");
  const label = button.querySelector(".site-play-label");

  const setState = (playing) => {
    button.setAttribute("aria-pressed", String(playing));
    button.setAttribute("aria-label", playing ? "Pause the scene" : "Play the last scene");
    if (icon) icon.textContent = playing ? "❚❚" : "▶";
    if (label) label.textContent = playing ? "Pause" : "Play";
  };

  button.addEventListener("click", () => {
    if (window.MiniPlayer) {
      window.MiniPlayer.launch();
      return;
    }
    if (window.SoundPage) {
      window.SoundPage.launch();
      return;
    }
    // No player on this page: open the sound hub on the saved scene.
    const saved = window.TableState && window.TableState.read().scene;
    location.href = saved && saved.key ? `/sound.html?scene=${encodeURIComponent(saved.key)}` : "/sound.html";
  });

  window.addEventListener("deathsaves:playerchange", (event) => {
    setState(Boolean(event.detail && event.detail.playing));
  });

  const start = () => {
    if (window.MiniPlayer && window.MiniPlayer.isPlaying) {
      setState(window.MiniPlayer.isPlaying());
    } else if (window.SoundPage && window.SoundPage.isPlaying) {
      setState(window.SoundPage.isPlaying());
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
