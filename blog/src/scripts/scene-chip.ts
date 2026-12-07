/* Upgrades the end-of-post scene link into an in-page action.
 *
 * The anchor still points at /sound.html?scene=…, so it works without
 * JavaScript. When the shared mini player is present, the chip starts the
 * scene there and the header Play control mirrors the state. */
const chips = document.querySelectorAll<HTMLAnchorElement>('[data-scene-chip]');

for (const chip of chips) {
  chip.addEventListener('click', (event) => {
    const player = window.MiniPlayer;
    const src = chip.dataset.sceneSrc;
    const key = chip.dataset.sceneKey;
    const title = chip.dataset.sceneTitle;
    if (!player || !src || !key) return;

    event.preventDefault();
    player.play({ src, key, title, kind: 'scene' });
  });
}
