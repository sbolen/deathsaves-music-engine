/* DeathSaves day budget — pure math and link parsing, no DOM, no framework.
 *
 * The encounter builder, the table runner, and the campaign day ledger all
 * read this file, so the 2014 and 2024 tables and the 2014 multiplier cannot
 * drift apart between pages.
 *
 * Usage:
 *   XpBudget.dayBudget({ rules, level, party })
 *   XpBudget.buildEntry({ rules, party, level, monsters, lookup })
 *   XpBudget.parseLink(text)
 *   XpBudget.parseEncounterLink(text, lookup)
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.XpBudget = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /* 2024 DMG, XP Budget per Character (SRD 5.2 p. 202). */
  const XP_2024 = {
    1: { low: 50, moderate: 75, high: 100 },
    2: { low: 100, moderate: 150, high: 200 },
    3: { low: 150, moderate: 225, high: 400 },
    4: { low: 250, moderate: 375, high: 500 },
    5: { low: 500, moderate: 750, high: 1100 },
    6: { low: 600, moderate: 1000, high: 1400 },
    7: { low: 750, moderate: 1300, high: 1700 },
    8: { low: 1000, moderate: 1700, high: 2100 },
    9: { low: 1300, moderate: 2000, high: 2600 },
    10: { low: 1600, moderate: 2300, high: 3100 },
    11: { low: 1900, moderate: 2900, high: 4100 },
    12: { low: 2200, moderate: 3700, high: 4700 },
    13: { low: 2600, moderate: 4200, high: 5400 },
    14: { low: 2900, moderate: 4900, high: 6200 },
    15: { low: 3300, moderate: 5400, high: 7800 },
    16: { low: 3800, moderate: 6100, high: 9800 },
    17: { low: 4500, moderate: 7200, high: 11700 },
    18: { low: 5000, moderate: 8700, high: 14200 },
    19: { low: 5500, moderate: 10700, high: 17200 },
    20: { low: 6400, moderate: 13200, high: 22000 },
  };

  /* 2014 DMG, XP Thresholds by Character Level. */
  const XP_2014 = {
    1: { easy: 25, medium: 50, hard: 75, deadly: 100 },
    2: { easy: 50, medium: 100, hard: 150, deadly: 200 },
    3: { easy: 75, medium: 150, hard: 225, deadly: 400 },
    4: { easy: 125, medium: 250, hard: 375, deadly: 500 },
    5: { easy: 250, medium: 500, hard: 750, deadly: 1100 },
    6: { easy: 300, medium: 600, hard: 900, deadly: 1400 },
    7: { easy: 350, medium: 750, hard: 1100, deadly: 1700 },
    8: { easy: 450, medium: 900, hard: 1400, deadly: 2100 },
    9: { easy: 550, medium: 1100, hard: 1600, deadly: 2400 },
    10: { easy: 600, medium: 1200, hard: 1900, deadly: 2800 },
    11: { easy: 800, medium: 1600, hard: 2400, deadly: 3600 },
    12: { easy: 1000, medium: 2000, hard: 3000, deadly: 4500 },
    13: { easy: 1100, medium: 2200, hard: 3400, deadly: 5100 },
    14: { easy: 1250, medium: 2500, hard: 3800, deadly: 5700 },
    15: { easy: 1400, medium: 2800, hard: 4300, deadly: 6400 },
    16: { easy: 1600, medium: 3200, hard: 4800, deadly: 7200 },
    17: { easy: 2000, medium: 3900, hard: 5900, deadly: 8800 },
    18: { easy: 2100, medium: 4200, hard: 6300, deadly: 9500 },
    19: { easy: 2400, medium: 4900, hard: 7300, deadly: 10900 },
    20: { easy: 2800, medium: 5700, hard: 8500, deadly: 12700 },
  };

  /* 2014 DMG, Adventuring Day XP per character. Level 5 × 4 = 14,000. */
  const DAILY_2014 = {
    1: 300,
    2: 600,
    3: 1200,
    4: 1700,
    5: 3500,
    6: 4000,
    7: 5000,
    8: 6000,
    9: 7500,
    10: 9000,
    11: 10500,
    12: 11500,
    13: 13500,
    14: 15000,
    15: 18000,
    16: 20000,
    17: 25000,
    18: 27000,
    19: 30000,
    20: 40000,
  };

  /* Fallback only: the snapshot's experience_points is authoritative. */
  const XP_BY_CR = {
    0: 10,
    0.125: 25,
    0.25: 50,
    0.5: 100,
    1: 200,
    2: 450,
    3: 700,
    4: 1100,
    5: 1800,
    6: 2300,
    7: 2900,
    8: 3900,
    9: 5000,
    10: 5900,
    11: 7200,
    12: 8400,
    13: 10000,
    14: 11500,
    15: 13000,
    16: 15000,
    17: 18000,
    18: 20000,
    19: 22000,
    20: 25000,
    21: 33000,
    22: 41000,
    23: 50000,
    24: 62000,
    25: 75000,
    26: 90000,
    27: 105000,
    28: 120000,
    29: 135000,
    30: 155000,
  };

  const MULTIPLIERS = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5];
  const GENERIC_PREFIX = "cr:";
  const CR_STEPS = Object.keys(XP_BY_CR)
    .map(Number)
    .sort((a, b) => a - b);

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function formatNumber(value) {
    return Number(value || 0).toLocaleString("en-US");
  }

  function crLabel(value) {
    const cr = Number(value);
    if (cr === 0.125) return "1/8";
    if (cr === 0.25) return "1/4";
    if (cr === 0.5) return "1/2";
    return String(cr);
  }

  function genericKeyForCr(cr) {
    return `${GENERIC_PREFIX}${Number(cr)}`;
  }

  function genericCrFromKey(key) {
    if (typeof key !== "string" || !key.startsWith(GENERIC_PREFIX)) return null;
    if (key.length <= GENERIC_PREFIX.length) return null;
    const cr = Number(key.slice(GENERIC_PREFIX.length));
    if (!Number.isFinite(cr) || !CR_STEPS.includes(cr)) return null;
    return cr;
  }

  function genericCreature(cr) {
    const value = Number(cr);
    const label = crLabel(value);
    return {
      key: genericKeyForCr(value),
      name: `CR ${label} monster`,
      doc: "generic",
      generic: true,
      cr: value,
      crText: label,
      xp: XP_BY_CR[String(value)] || 0,
    };
  }

  /* Called with a Map, a function, or a plain object of key → creature. */
  function lookupCreature(lookup, key) {
    if (!lookup) return null;
    if (typeof lookup === "function") return lookup(key) || null;
    if (typeof lookup.get === "function") return lookup.get(key) || null;
    return lookup[key] || null;
  }

  function monsterXp(creature) {
    if (!creature) return 0;
    const xp = Number(creature.xp);
    if (xp > 0) return xp;
    return XP_BY_CR[String(creature.cr)] || 0;
  }

  /* 2014 only: the encounter multiplier from the DMG. Party size shifts the
     step one notch in either direction. */
  function multiplierFor(count, party) {
    let index = 1; // ×1
    if (count === 2) index = 2;
    else if (count >= 3 && count <= 6) index = 3;
    else if (count >= 7 && count <= 10) index = 4;
    else if (count >= 11 && count <= 14) index = 5;
    else if (count >= 15) index = 6;
    if (party < 3) index = Math.min(index + 1, MULTIPLIERS.length - 1);
    else if (party >= 6) index = Math.max(index - 1, 0);
    return MULTIPLIERS[index];
  }

  /* ------------------------------------------------------------ day budget */

  function dayBudget(raw) {
    const budget = raw || {};
    const rules = budget.rules === "2014" ? "2014" : "2024";
    const level = clamp(Math.round(Number(budget.level)) || 5, 1, 20);
    const party = clamp(Math.round(Number(budget.party)) || 4, 1, 10);

    if (rules === "2014") {
      const perCharacter = DAILY_2014[level];
      return {
        rules,
        level,
        party,
        perCharacter,
        total: perCharacter * party,
        label: "Adventuring Day XP, 2014 DMG",
        note: `The 2014 Adventuring Day table: ${formatNumber(
          perCharacter
        )} XP per character at level ${level}. Adjusted XP spends the day.`,
      };
    }

    const row = XP_2024[level];
    const perCharacter = row.high * 3;
    return {
      rules,
      level,
      party,
      perCharacter,
      total: perCharacter * party,
      thresholds: {
        low: row.low * party,
        moderate: row.moderate * party,
        high: row.high * party,
      },
      label: "Three high encounters, 2024",
      note: `2024 has no published daily table. This day is three high encounters: ${formatNumber(
        perCharacter
      )} XP per character at level ${level}.`,
    };
  }

  function thresholdsFor(day) {
    if (day.rules === "2014") {
      const row = XP_2014[day.level];
      return {
        easy: row.easy * day.party,
        medium: row.medium * day.party,
        hard: row.hard * day.party,
        deadly: row.deadly * day.party,
      };
    }
    return dayBudget(day).thresholds;
  }

  /* The class the stacked meter uses for one fight at the day's basis. */
  function toneForXp(xp, day) {
    const value = Number(xp) || 0;
    if (day.rules === "2014") {
      const t = thresholdsFor(day);
      if (value >= t.deadly) return "is-deadly";
      if (value >= t.hard) return "is-high";
      if (value >= t.medium) return "is-moderate";
      if (value >= t.easy) return "is-low";
      return "is-trivial";
    }
    const t = thresholdsFor(day);
    if (value > t.moderate) return "is-high";
    if (value > t.low) return "is-moderate";
    /* The builder calls anything at or below Low simply "Low". */
    return "is-low";
  }

  function daySummary(entries, day) {
    const used = (entries || []).reduce(
      (sum, entry) => sum + (Number(entry && entry.xp) || 0),
      0
    );
    const total = day ? day.total : 0;
    return {
      used,
      total,
      left: Math.max(0, total - used),
      over: Math.max(0, used - total),
      ratio: total ? Math.min(1, used / total) : 0,
    };
  }

  /* The labels the meter uses, per edition. The runner adds a pending key. */
  function difficultyLegend(rules) {
    if (rules === "2014") {
      return [
        { tone: "is-low", label: "Easy" },
        { tone: "is-moderate", label: "Medium" },
        { tone: "is-high", label: "Hard" },
        { tone: "is-deadly", label: "Deadly" },
      ];
    }
    return [
      { tone: "is-low", label: "Low" },
      { tone: "is-moderate", label: "Moderate" },
      { tone: "is-high", label: "High" },
    ];
  }

  /* ------------------------------------------------------------- one fight */

  function contributionFor({ rules, party, baseXp, count }) {
    if (rules === "2014") {
      const multiplier = count ? multiplierFor(count, party) : 1;
      return { adjustedXp: Math.round(baseXp * multiplier), multiplier };
    }
    return { adjustedXp: baseXp, multiplier: 1 };
  }

  function encounterKey({ rules, party, level, monsters }) {
    const packed = normaliseMonsters(monsters)
      .map((entry) => `${entry.key}~${entry.qty}`)
      .sort()
      .join(",");
    return `${rules}|${party}|${level}|${packed}`;
  }

  /* The campaign only needs the payload; the page path is noise in a pasted
     code. Keep it out of the query so a code can travel without a URL. */
  function buildCode({ rules, party, level, monsters }) {
    const params = new URLSearchParams();
    params.set("rules", rules);
    params.set("party", String(party));
    params.set("level", String(level));
    params.set(
      "m",
      (monsters || []).map((entry) => `${entry.key}~${entry.qty}`).join(",")
    );
    return params.toString();
  }

  /* Build the canonical encounter.html link for a fight. */
  function buildUrl({ rules, party, level, monsters }) {
    return `encounter.html?${buildCode({ rules, party, level, monsters })}`;
  }

  function nameForRoster(roster) {
    const parts = (roster || []).map((entry) => `${entry.name} ×${entry.qty}`);
    if (!parts.length) return "Fight";
    if (parts.length === 1) return parts[0];
    if (parts.length === 2) return `${parts[0]} + ${parts[1]}`;
    return `${parts[0]} + ${parts[1]} +${parts.length - 2}`;
  }

  /* Monsters may arrive as a Map, as [{key, qty}], or as the packed string. */
  function normaliseMonsters(monsters) {
    if (!monsters) return [];
    let list = monsters;
    if (typeof monsters === "string") {
      list = monsters
        .split(",")
        .map((chunk) => {
          const [key, qty] = chunk.split("~");
          return key ? { key, qty } : null;
        })
        .filter(Boolean);
    } else if (typeof monsters.forEach === "function" && !Array.isArray(monsters)) {
      list = [];
      monsters.forEach((qty, key) => list.push({ key, qty }));
    }
    return list
      .map((entry) => {
        if (!entry || !entry.key) return null;
        return {
          key: String(entry.key),
          qty: clamp(Math.round(Number(entry.qty)) || 1, 1, 99),
        };
      })
      .filter(Boolean);
  }

  /* Resolve a fight without touching the DOM. Returns { entry, error }.
     `lookup` is required for named monsters; generic cr: slots resolve here. */
  function buildEntry({ rules, party, level, monsters, lookup, url }) {
    const nextRules = rules === "2014" ? "2014" : "2024";
    const nextParty = clamp(Math.round(Number(party)) || 4, 1, 10);
    const nextLevel = clamp(Math.round(Number(level)) || 5, 1, 20);
    const packed = normaliseMonsters(monsters);
    if (!packed.length) {
      return { error: "That link has no monsters in it." };
    }

    const roster = [];
    for (const slot of packed) {
      const genericCr = genericCrFromKey(slot.key);
      if (genericCr !== null) {
        roster.push({ ...genericCreature(genericCr), qty: slot.qty });
        continue;
      }
      const creature = lookupCreature(lookup, slot.key);
      if (!creature) {
        return {
          error: `“${slot.key}” is not in the bestiary. Open the fight in the runner and add it from there.`,
        };
      }
      roster.push({
        key: creature.key || slot.key,
        name: creature.name || slot.key,
        cr: Number(creature.cr) || 0,
        xp: monsterXp(creature),
        qty: slot.qty,
      });
    }

    const count = roster.reduce((sum, entry) => sum + entry.qty, 0);
    const baseXp = roster.reduce((sum, entry) => sum + entry.xp * entry.qty, 0);
    const contribution = contributionFor({
      rules: nextRules,
      party: nextParty,
      baseXp,
      count,
    });
    const packedForLink = packed.map((entry) => ({ key: entry.key, qty: entry.qty }));

    return {
      entry: {
        name: nameForRoster(roster),
        url: url || buildUrl({ rules: nextRules, party: nextParty, level: nextLevel, monsters: packedForLink }),
        key: encounterKey({ rules: nextRules, party: nextParty, level: nextLevel, monsters: packedForLink }),
        rules: nextRules,
        party: nextParty,
        level: nextLevel,
        xp: contribution.adjustedXp,
        count,
        baseXp,
        multiplier: contribution.multiplier,
      },
    };
  }

  /* Parse a pasted link or bare code into the four numbers and the monster
     list, with no bestiary lookup. Returns null when it is not an encounter
     link or code. */
  function parseLink(text) {
    const value = String(text == null ? "" : text).trim();
    if (!value) return null;

    /* A pasted query can arrive without its question mark. */
    const candidate =
      !value.includes("?") && /(^|[&,\s])m=/.test(value) ? `?${value}` : value;

    let parsed;
    try {
      parsed = new URL(candidate, "https://deathsaves.rip/");
    } catch (_) {
      return null;
    }

    const isEncounterPath = /\/encounter\.html$/i.test(parsed.pathname);
    const isBareQuery = parsed.pathname === "/" || parsed.pathname === "";
    if (!isEncounterPath && !isBareQuery) return null;

    const params = parsed.searchParams;
    if (!params.has("m")) return null;

    const rules = params.get("rules") === "2014" ? "2014" : "2024";
    const party = clamp(Math.round(Number(params.get("party")) || 4), 1, 10);
    const level = clamp(Math.round(Number(params.get("level")) || 5), 1, 20);
    const monsters = normaliseMonsters(params.get("m"));
    if (!monsters.length) return null;

    return {
      url: value,
      rules,
      party,
      level,
      monsters,
      key: encounterKey({ rules, party, level, monsters }),
    };
  }

  function parseEncounterLink(text, lookup) {
    const link = parseLink(text);
    if (!link) {
      return {
        error:
          "That is not an encounter link or code. Copy it from the builder, with a monster list in it.",
      };
    }
    return buildEntry({
      rules: link.rules,
      party: link.party,
      level: link.level,
      monsters: link.monsters,
      lookup,
      url: text.trim(),
    });
  }

  return {
    XP_2024,
    XP_2014,
    DAILY_2014,
    XP_BY_CR,
    CR_STEPS,
    MULTIPLIERS,
    GENERIC_PREFIX,
    clamp,
    formatNumber,
    crLabel,
    genericKeyForCr,
    genericCrFromKey,
    genericCreature,
    monsterXp,
    multiplierFor,
    dayBudget,
    thresholdsFor,
    toneForXp,
    daySummary,
    difficultyLegend,
    contributionFor,
    encounterKey,
    buildCode,
    buildUrl,
    nameForRoster,
    normaliseMonsters,
    buildEntry,
    parseLink,
    parseEncounterLink,
    _internal: { lookupCreature },
  };
});
