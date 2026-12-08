import type { Scene } from './catalog.js';

export type TransitionPolicy = {
  fade: number;
  filter: boolean;
};

function scenePitchClasses(scene: Scene): Set<number> {
  const intervals = Array.isArray(scene.scale_intervals) ? scene.scale_intervals : [];
  const root = Number(scene.root_midi) || 0;
  return new Set(intervals.map((interval) => (((root + Number(interval)) % 12) + 12) % 12));
}

/**
 * Port of site/app.js transitionPolicy().
 *
 * Fade lengths are deliberately identical to the browser player: intensity
 * jumps shorten or lengthen the fade, same-game-state changes get 3.5 s, and
 * distant keys get at least 6.5 s.
 */
export function transitionPolicy(from: Scene | null, to: Scene): TransitionPolicy {
  const hint = to.transition ?? {};
  const fromIntensity = Number(from?.intensity ?? 0.5);
  const toIntensity = Number(to?.intensity ?? 0.5);
  const jump = toIntensity - fromIntensity;
  const fromPitch = from ? scenePitchClasses(from) : new Set<number>();
  const toPitch = scenePitchClasses(to);

  let shared = 0;
  toPitch.forEach((pitchClass) => {
    if (fromPitch.has(pitchClass)) shared += 1;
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

  if (filter == null) {
    filter = jump > 0.35 || (distant && Math.abs(jump) <= 0.35);
  }

  const numericFade = Number(fade);
  return {
    fade: Number.isFinite(numericFade)
      ? Math.max(1.2, Math.min(10, numericFade))
      : 4.5,
    filter: Boolean(filter),
  };
}
