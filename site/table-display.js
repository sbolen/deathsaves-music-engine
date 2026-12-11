/* Player display contract — the one safe shape the runner may broadcast.
 *
 * The display is a projection, not a second source of truth. The runner owns
 * live combat state; this module strips it down to the fields a player may see
 * and refuses to pass notes, secret HP, upcoming beats, or raw statblocks.
 *
 * Shape (BroadcastChannel "deathsaves.table"):
 *
 *   {
 *     version: 1,
 *     type: "state",
 *     updatedAt: epoch ms,
 *     started: boolean,
 *     round: number,
 *     scene: { title, key, kind } | null,
 *     currentId: string,
 *     combatants: [
 *       { id, label, kind, initiative, conditions, current, down, bloodied,
 *         hp?, maxHp?, tempHp? }   // hp fields exist for players only
 *     ]
 *   }
 *
 * The display page renders this object and nothing else. Monster HP stays on
 * the DM's screen; players see only the bloodied/down state.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TableDisplay = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const CHANNEL = "deathsaves.table";
  const VERSION = 1;
  const MAX_LABEL = 80;
  const MAX_CONDITIONS = 24;

  function text(value, max = MAX_LABEL) {
    return typeof value === "string" ? value.slice(0, max) : "";
  }

  function integer(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.round(number) : fallback;
  }

  function safeScene(scene) {
    if (!scene || typeof scene !== "object") return null;
    const title = text(scene.title).trim();
    if (!title) return null;
    return {
      title,
      key: text(scene.key, 120),
      kind: scene.kind === "stinger" ? "stinger" : "scene",
    };
  }

  function safeInitiative(value) {
    if (value === null || value === undefined || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function safeCombatant(raw, currentId) {
    if (!raw || typeof raw !== "object") return null;
    const id = text(raw.id, 160);
    if (!id) return null;
    const kind = raw.kind === "player" ? "player" : "monster";
    const maxHp = Math.max(1, integer(raw.maxHp, 1));
    const hp = Math.min(maxHp, Math.max(0, integer(raw.hp, 0)));
    const combatant = {
      id,
      label: text(raw.label).trim() || "Combatant",
      kind,
      initiative: safeInitiative(raw.initiative),
      conditions: Array.isArray(raw.conditions)
        ? raw.conditions
            .filter((condition) => typeof condition === "string")
            .map((condition) => text(condition, 40))
            .slice(0, MAX_CONDITIONS)
        : [],
      current: id === currentId,
      down: hp <= 0,
      bloodied: hp > 0 && hp <= maxHp / 2,
    };
    /* Exact HP is player-safe only for a player character. A monster's HP is
       the DM's information, so the display receives a state tag instead. */
    if (kind === "player") {
      combatant.hp = hp;
      combatant.maxHp = maxHp;
      combatant.tempHp = Math.max(0, integer(raw.tempHp, 0));
    }
    return combatant;
  }

  function snapshot(input = {}) {
    const currentId = text(input.currentId, 160);
    const combatants = Array.isArray(input.combatants)
      ? input.combatants
          .map((combatant) => safeCombatant(combatant, currentId))
          .filter(Boolean)
      : [];
    return {
      version: VERSION,
      type: "state",
      updatedAt: Number(input.updatedAt) || Date.now(),
      started: Boolean(input.started),
      round: Math.max(1, integer(input.round, 1)),
      scene: safeScene(input.scene),
      currentId,
      combatants,
    };
  }

  function post(channel, input) {
    if (!channel || typeof channel.postMessage !== "function") return null;
    const state = snapshot(input);
    channel.postMessage(state);
    return state;
  }

  return {
    CHANNEL,
    VERSION,
    snapshot,
    safeScene,
    post,
  };
});
