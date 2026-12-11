/* Table mood — the small filter layer that makes one scene read five ways.
 *
 * This is deliberately not a sampler or a re-render. The mini player inserts a
 * lowpass, highpass, and high-shelf into its existing Web Audio tap; a mood is
 * just three filter values plus a gentle distance trim. The scene files do not
 * change, and the default is audibly neutral.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TableMood = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const NEUTRAL = "neutral";

  const MOODS = [
    {
      id: "bright",
      label: "Bright",
      lowpass: 20000,
      highpass: 20,
      shelf: 2.5,
      trim: 1,
      detail: "Open and present.",
    },
    {
      id: "neutral",
      label: "Neutral",
      lowpass: 20000,
      highpass: 20,
      shelf: 0,
      trim: 1,
      detail: "The scene as rendered.",
    },
    {
      id: "muffled",
      label: "Muffled",
      lowpass: 1500,
      highpass: 20,
      shelf: -1.5,
      trim: 1,
      detail: "Through a wall or a held breath.",
    },
    {
      id: "distant",
      label: "Distant",
      lowpass: 850,
      highpass: 20,
      shelf: -2.5,
      trim: 0.7,
      detail: "Down the hall, outside the room.",
    },
    {
      id: "tense",
      label: "Tense",
      lowpass: 2800,
      highpass: 110,
      shelf: 1.5,
      trim: 1,
      detail: "Thin, tight, and close.",
    },
  ];

  const ids = new Set(MOODS.map((mood) => mood.id));
  const byId = new Map(MOODS.map((mood) => [mood.id, mood]));

  function normalise(value) {
    return ids.has(value) ? value : NEUTRAL;
  }

  function spec(value) {
    return byId.get(normalise(value));
  }

  function next(value, direction = 1) {
    const index = MOODS.findIndex((mood) => mood.id === normalise(value));
    const step = Number(direction) < 0 ? -1 : 1;
    return MOODS[(index + step + MOODS.length) % MOODS.length].id;
  }

  return {
    MOODS,
    NEUTRAL,
    ids,
    normalise,
    spec,
    next,
  };
});
