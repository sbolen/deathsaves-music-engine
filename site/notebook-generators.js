/* Notebook builders — deterministic, seeded drafts from authored tables.
 *
 * The module is pure: it takes the table data and a seed, and returns an
 * entity-shaped draft. It never touches the DOM, localStorage, or the network.
 * The campaign page opens the returned draft in the normal entity editor so the
 * DM can edit or link it before saving.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.NotebookGenerators = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const TYPES = [
    { id: "npc", label: "Person", type: "npc" },
    { id: "faction", label: "Faction", type: "faction" },
    { id: "thread", label: "Thread / rumor", type: "thread" },
    { id: "location", label: "Location", type: "location" },
    { id: "twist", label: "Encounter twist", type: "note" },
  ];
  const TYPE_INDEX = new Map(TYPES.map((entry) => [entry.id, entry]));

  function hashString(value) {
    const text = String(value == null ? "" : value);
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function makeRng(seed) {
    let state = hashString(seed);
    return function next() {
      state += 0x6d2b79f5;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pick(rng, list, fallback = "") {
    if (!Array.isArray(list) || !list.length) return fallback;
    return list[Math.floor(rng() * list.length)];
  }

  function pickInt(rng, min, max) {
    return Math.floor(rng() * (max - min + 1)) + min;
  }

  function unique(list) {
    const seen = new Set();
    return list
      .filter((value) => typeof value === "string" && value.trim())
      .map((value) => value.trim())
      .filter((value) => {
        const key = value.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }

  function tags(rng, table, extra) {
    const picked = [pick(rng, table && table.tags, "generated")];
    if (rng() > 0.62) picked.push(pick(rng, table && table.tags, "generated"));
    return unique([...picked, ...(extra || [])]).slice(0, 5);
  }

  function normaliseKind(kind) {
    return TYPE_INDEX.has(kind) ? kind : "npc";
  }

  function buildNpc(rng, table) {
    const name = `${pick(rng, table.given, "Sera")} ${pick(rng, table.surname, "Vale")}`;
    const role = pick(rng, table.roles, "A local contact");
    const want = pick(rng, table.wants, "to keep their position");
    const secret = pick(rng, table.secrets, "They are hiding something.");
    const voice = pick(rng, table.voices, "measured and careful");
    const tell = pick(rng, table.tells, "watches the door");
    return {
      generator: "npc",
      type: "npc",
      name,
      summary: `${role} who wants ${want}.`,
      body: [
        `${role}. Wants ${want}.`,
        `Voice: ${voice}. Tell: ${tell}.`,
        `Secret: ${secret}`,
      ].join("\n\n"),
      tags: tags(rng, table, ["npc", "person"]),
      secret: true,
      fields: {
        role,
        want,
        secret,
        voice,
        status: "Unknown",
        lastSeen: "",
      },
    };
  }

  function buildFaction(rng, table) {
    const name = pick(rng, table.names, "The Quiet Chorus");
    const goal = pick(rng, table.goals, "to hold the district");
    const method = pick(rng, table.methods, "careful pressure");
    const weakness = pick(rng, table.weaknesses, "a divided leadership");
    const resource = pick(rng, table.resources, "a handful of loyal agents");
    const clock = pickInt(rng, 1, 5);
    return {
      generator: "faction",
      type: "faction",
      name,
      summary: `They want ${goal}.`,
      body: [
        `Goal: ${goal}`,
        `Method: ${method}`,
        `Weakness: ${weakness}`,
        `Resource: ${resource}`,
        `Clock: ${clock}/8. Advance it when the faction acts without opposition.`,
      ].join("\n\n"),
      tags: tags(rng, table, ["faction"]),
      secret: false,
      fields: { goal, method, weakness, resource, clock },
    };
  }

  function buildThread(rng, table) {
    const title = pick(rng, table.titles, "The unanswered question");
    const rumor = pick(rng, table.rumors, "Something is not where it should be.");
    const truth = pick(rng, table.truths, "The rumor is only half the story.");
    const stakes = pick(rng, table.stakes, "The party loses the trust of the district.");
    const nextStep = pick(rng, table.nextSteps, "Ask the person who saw it first.");
    const clock = pickInt(rng, 1, 4);
    return {
      generator: "thread",
      type: "thread",
      name: title,
      summary: `Rumor: ${rumor}`,
      body: [
        `Rumor: ${rumor}`,
        `Truth: ${truth}`,
        `Stakes: ${stakes}`,
        `Next step: ${nextStep}`,
      ].join("\n\n"),
      tags: tags(rng, table, ["thread", "rumor"]),
      secret: true,
      fields: {
        status: "Open",
        stakes,
        nextStep,
        clock,
        truth,
      },
    };
  }

  function buildTwist(rng, table) {
    const title = pick(rng, table.titles, "The complication");
    const twist = pick(rng, table.twists, "Something changes at the worst moment.");
    const use = pick(rng, table.uses, "Reveal it when the fight seems decided.");
    return {
      generator: "twist",
      type: "note",
      name: `Twist: ${title}`,
      summary: twist,
      body: `${twist}\n\nUse it: ${use}`,
      tags: tags(rng, table, ["twist", "encounter"]),
      secret: false,
      fields: {},
    };
  }

  function buildLocation(rng, table) {
    const name = pick(rng, table.names, "The Old Tollhouse");
    const description = pick(rng, table.descriptions, "A quiet room with too many exits.");
    const occupant = pick(rng, table.occupants, "someone who does not want company");
    const secret = pick(rng, table.secrets, "The place is older than it looks.");
    const connection = pick(rng, table.connections, "A tunnel leads somewhere useful.");
    const scene = pick(rng, table.scenes, "");
    return {
      generator: "location",
      type: "location",
      name,
      summary: description,
      body: [
        description,
        `Occupants: ${occupant}.`,
        `Secret: ${secret}`,
        `Connections: ${connection}`,
      ].join("\n\n"),
      tags: tags(rng, table, ["location"]),
      secret: false,
      fields: {
        scene,
        occupants: occupant,
        connections: connection,
      },
    };
  }

  function generate(kind, seed, tables) {
    const id = normaliseKind(kind);
    if (!tables || typeof tables !== "object") return null;
    const table = tables[id];
    if (!table || typeof table !== "object") return null;
    const rng = makeRng(`${id}:${seed == null ? 0 : seed}`);
    if (id === "npc") return buildNpc(rng, table);
    if (id === "faction") return buildFaction(rng, table);
    if (id === "thread") return buildThread(rng, table);
    if (id === "twist") return buildTwist(rng, table);
    return buildLocation(rng, table);
  }

  return {
    TYPES,
    normaliseKind,
    generate,
    hashString,
    _internal: { makeRng, pick, pickInt, unique },
  };
});
