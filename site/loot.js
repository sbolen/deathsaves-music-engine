/* DeathSaves loot engine — pure functions, no DOM, no framework.
 *
 * The budget is a house table calibrated to the A5E SRD Treasure by Level
 * (CC BY 4.0), with per-encounter shares checked against PF2e's Treasure by
 * Encounter (ORC) and PF1's Treasure Values per Encounter (OGL 1.0a). Magic
 * items come from the 5e SRD snapshot already shipped with the toolkit.
 *
 * Usage:
 *   const plan = Loot.plan(lootData, { rules, party, level, label, monsters });
 *   const drop = Loot.roll(plan, seed, lootItems);
 *   Loot.format(drop);
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Loot = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const PARCELS = ["auto", "purse", "hoard", "boss"];
  const UNIT_VALUE = { cp: 0.01, sp: 0.1, gp: 1, pp: 10 };
  const RARITY_ORDER = ["common", "uncommon", "rare", "veryRare", "legendary"];

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function formatNumber(value) {
    return Number(value || 0).toLocaleString("en-US");
  }

  function normalizeLabel(label) {
    return String(label || "")
      .trim()
      .toLowerCase();
  }

  function levelRow(data, level) {
    const rows = (data && data.levels) || [];
    return rows[clamp(Math.round(level) - 1, 0, rows.length - 1)] || rows[0];
  }

  function difficultyWeight(data, label) {
    const table = (data && data.calibration && data.calibration.difficultyWeight) || {};
    return Number(table[normalizeLabel(label)]) || 1;
  }

  function lootCr(level, label) {
    const offsets = {
      trivial: -2,
      low: -1,
      easy: -1,
      moderate: 0,
      medium: 0,
      high: 1,
      hard: 1,
      deadly: 2,
    };
    return clamp(Math.round(level) + (offsets[normalizeLabel(label)] || 0), 0, 20);
  }

  function cleanMonsters(monsters) {
    return (Array.isArray(monsters) ? monsters : [])
      .filter((monster) => monster && typeof monster === "object")
      .map((monster) => ({
        key: String(monster.key || monster.name || ""),
        name: String(monster.name || ""),
        cr: Number(monster.cr) || 0,
        xp: Math.max(0, Number(monster.xp) || 0),
        qty: clamp(Math.round(Number(monster.qty) || 1), 1, 99),
        creatureType: String(monster.creatureType || ""),
        legendary: Array.isArray(monster.legendary) ? monster.legendary : [],
      }));
  }

  function hashString(value) {
    let hash = 2166136261;
    const text = String(value);
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  /* Kept in sync with encounter.js. The runner needs a label even when it is
     opened without a builder link, and a share link should resolve the same
     way on both pages. */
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

  const MULTIPLIERS = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5];

  function multiplierFor(count, party) {
    let index = 1;
    if (count === 2) index = 2;
    else if (count >= 3 && count <= 6) index = 3;
    else if (count >= 7 && count <= 10) index = 4;
    else if (count >= 11 && count <= 14) index = 5;
    else if (count >= 15) index = 6;
    if (party < 3) index = Math.min(index + 1, MULTIPLIERS.length - 1);
    else if (party >= 6) index = Math.max(index - 1, 0);
    return MULTIPLIERS[index];
  }

  function difficulty(input) {
    const level = clamp(Math.round(Number(input.level) || 1), 1, 20);
    const party = clamp(Math.round(Number(input.party) || 4), 1, 10);
    const monsters = cleanMonsters(input.monsters);
    const count = monsters.reduce((sum, monster) => sum + monster.qty, 0);
    const baseXp = monsters.reduce((sum, monster) => sum + monster.xp * monster.qty, 0);
    if (input.rules === "2014") {
      const row = XP_2014[level];
      const thresholds = {
        easy: row.easy * party,
        medium: row.medium * party,
        hard: row.hard * party,
        deadly: row.deadly * party,
      };
      const multiplier = count ? multiplierFor(count, party) : 1;
      const adjustedXp = Math.round(baseXp * multiplier);
      let label = "Trivial";
      if (adjustedXp >= thresholds.deadly) label = "Deadly";
      else if (adjustedXp >= thresholds.hard) label = "Hard";
      else if (adjustedXp >= thresholds.medium) label = "Medium";
      else if (adjustedXp >= thresholds.easy) label = "Easy";
      return { rules: "2014", label, baseXp, adjustedXp, multiplier, thresholds, count };
    }
    const row = XP_2024[level];
    const budgets = {
      low: row.low * party,
      moderate: row.moderate * party,
      high: row.high * party,
    };
    let label = "Low";
    if (baseXp > budgets.high) label = "High";
    else if (baseXp > budgets.moderate) label = "High";
    else if (baseXp > budgets.low) label = "Moderate";
    return { rules: "2024", label, baseXp, adjustedXp: baseXp, multiplier: 1, thresholds: budgets, count };
  }

  function carrierFor(data, monsters) {
    const table = (data && data.carriers) || {};
    const fallback = table.default || { coins: 1, items: 1, note: "carried" };
    const totals = new Map();
    let weight = 0;
    let coins = 0;
    let items = 0;

    cleanMonsters(monsters).forEach((monster) => {
      const type = monster.creatureType.toLowerCase();
      const carrier = table[type] || fallback;
      /* A monster with no XP still counts a little; otherwise a zero-XP
         placeholder would erase every other monster in the mix. */
      const share = Math.max(1, monster.xp) * monster.qty;
      weight += share;
      coins += carrier.coins * share;
      items += carrier.items * share;
      totals.set(type, (totals.get(type) || 0) + share);
    });

    if (!weight) {
      return { coins: 1, items: 1, type: "default", note: fallback.note, weight: 0 };
    }

    const dominant = Array.from(totals).sort((a, b) => b[1] - a[1])[0][0];
    const carrier = table[dominant] || fallback;
    return {
      coins: coins / weight,
      items: items / weight,
      type: dominant || "default",
      note: carrier.note,
      weight,
    };
  }

  function isBossish(monsters, level) {
    return cleanMonsters(monsters).some((monster) => {
      const type = monster.creatureType.toLowerCase();
      if (type === "dragon" && monster.cr >= level - 2) return true;
      if (monster.qty === 1 && monster.cr >= level + 3) return true;
      return monster.legendary.length > 0;
    });
  }

  function suggestParcel(data, input) {
    if (isBossish(input.monsters, input.level)) return "boss";
    const label = normalizeLabel(input.label);
    if (input.rules === "2014") {
      if (label === "deadly") return "boss";
      if (label === "trivial" || label === "easy") return "purse";
      return "hoard";
    }
    if (label === "low" || label === "trivial") return "purse";
    return "hoard";
  }

  function resolveParcel(data, input) {
    const mode = String(input.parcel || "auto");
    if (PARCELS.includes(mode) && mode !== "auto") return mode;
    return suggestParcel(data, input);
  }

  function plan(data, input) {
    const options = input || {};
    const level = clamp(Math.round(Number(options.level) || 1), 1, 20);
    const party = clamp(Math.round(Number(options.party) || 4), 1, 10);
    const row = levelRow(data, level);
    const label = options.label || "";
    const parcel = resolveParcel(data, {
      rules: options.rules === "2014" ? "2014" : "2024",
      level,
      label,
      monsters: options.monsters,
      parcel: options.parcel,
    });
    const carrier = carrierFor(data, options.monsters);
    const generosity = clamp(Number(options.generosity ?? 1), 0.5, 2);
    const weight = difficultyWeight(data, label);
    const calibration = (data && data.calibration) || {};
    const parcelShare = Number(calibration.parcelShare && calibration.parcelShare[parcel]) || 1;
    const coinShare = Number(calibration.coinShare && calibration.coinShare[parcel]) || 0.7;
    const partySize = Number(calibration.partySize) || 4;
    const encountersPerLevel = Number(calibration.encountersPerLevel) || 6;

    const budget =
      (row.partyWealth * (party / partySize) / encountersPerLevel) *
      parcelShare *
      weight *
      carrier.coins *
      generosity;

    const fingerprint = [
      options.rules === "2014" ? "2014" : "2024",
      party,
      level,
      normalizeLabel(label),
      parcel,
      cleanMonsters(options.monsters)
        .map((monster) => `${monster.key || monster.name}:${monster.cr}:${monster.qty}`)
        .sort()
        .join(","),
    ].join("|");

    return {
      rules: options.rules === "2014" ? "2014" : "2024",
      level,
      party,
      label,
      parcel,
      auto: String(options.parcel || "auto") === "auto",
      bossish: isBossish(options.monsters, level),
      tier: row.tier,
      lootCr: lootCr(level, label),
      generosity,
      carrier,
      difficultyWeight: weight,
      parcelShare,
      encountersPerLevel,
      budget: Math.max(0, budget),
      coinBudget: Math.max(0, budget * coinShare),
      valuableBudget: Math.max(0, budget * (1 - coinShare)),
      row,
      valuableNames: (data && data.valuableNames) || {},
      fingerprint,
      source: data && data.source,
    };
  }

  /* --------------------------------------------------------------- dice */

  function mulberry32(seed) {
    let value = Number(seed) >>> 0;
    return function random() {
      value = (value + 0x6d2b79f5) >>> 0;
      let t = value;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* The rolled result should differ between encounters even at the same
     level and parcel, but stay stable for a share link. Base seed plus the
     plan's fingerprint gives both. */
  function seedFrom(baseSeed, state) {
    return (hashString((state && state.fingerprint) || "") ^ (Number(baseSeed) >>> 0)) >>> 0;
  }

  function randInt(rng, min, max) {
    const low = Math.round(min);
    const high = Math.round(max);
    if (high <= low) return low;
    return low + Math.floor(rng() * (high - low + 1));
  }

  function pick(rng, list) {
    if (!list || !list.length) return null;
    return list[Math.floor(rng() * list.length)];
  }

  function shuffle(rng, list) {
    const out = list.slice();
    for (let index = out.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(rng() * (index + 1));
      [out[index], out[swap]] = [out[swap], out[index]];
    }
    return out;
  }

  /* --------------------------------------------------------------- coins */

  function rollCoins(state, rng) {
    const mix = (state.row && state.row.coins) || {};
    const coins = [];
    /* One jitter for the whole purse: rerolls change the count without
       changing the tier's denomination mix. */
    const jitter = 0.85 + rng() * 0.3;
    Object.keys(UNIT_VALUE).forEach((unit) => {
      const share = Number(mix[unit]) || 0;
      if (!share) return;
      const value = state.coinBudget * share * jitter;
      const step = unit === "cp" || unit === "sp" ? 10 : 1;
      const count = Math.max(0, Math.round(value / UNIT_VALUE[unit] / step) * step);
      if (count > 0) {
        coins.push({ unit, count, valueGp: count * UNIT_VALUE[unit] });
      }
    });
    return coins;
  }

  function rollValuables(state, rng) {
    const bands = ((state.row && state.row.valuableBands) || []).slice().sort((a, b) => a - b);
    if (!bands.length || state.valuableBudget <= 0) return [];
    const median = bands[Math.floor(bands.length / 2)] || bands[0];
    const count = clamp(
      Math.round((state.valuableBudget / median) * (0.75 + rng() * 0.5)),
      1,
      3
    );
    const per = (state.valuableBudget / count) * (0.85 + rng() * 0.3);
    const band = bands.reduce(
      (best, value) =>
        Math.abs(Math.log(value / per)) < Math.abs(Math.log(best / per)) ? value : best,
      bands[0]
    );
    const names = shuffle(rng, state.valuableNames[String(band)] || ["an unmarked valuable"]);
    return Array.from({ length: count }, (_, index) => ({
      valueGp: band,
      name: names[index % names.length],
    }));
  }

  /* --------------------------------------------------------------- items */

  function pickRarity(weights, rng) {
    const entries = RARITY_ORDER.map((rarity) => [rarity, Number(weights && weights[rarity]) || 0]).filter(
      ([, weight]) => weight > 0
    );
    const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
    if (!total) return "uncommon";
    let roll = rng() * total;
    for (const [rarity, weight] of entries) {
      roll -= weight;
      if (roll <= 0) return rarity;
    }
    return entries[entries.length - 1][0];
  }

  function rarityLabel(rarity) {
    return String(rarity || "Common")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/^./, (letter) => letter.toUpperCase());
  }

  function rarityKey(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/\s+/g, "");
  }

  function itemKind(entry) {
    const category = String(entry.category || "").toLowerCase();
    const name = String(entry.name || "").toLowerCase();
    if (category === "potion" || category === "scroll") return "consumable";
    if (/^(potion|scroll|spell scroll|oil|dust|feather token|bead)\b/.test(name)) {
      return "consumable";
    }
    return "permanent";
  }

  function matchesKind(entry, kind) {
    return kind === "consumable" ? itemKind(entry) === "consumable" : itemKind(entry) === "permanent";
  }

  function pickItem(index, rules, rarity, kind, used, rng) {
    const doc = `srd-${rules}`;
    const pool = (index || []).filter(
      (entry) =>
        entry &&
        entry.doc === doc &&
        entry.rarity &&
        rarityKey(entry.rarity) === rarityKey(rarity) &&
        matchesKind(entry, kind) &&
        !used.has(entry.key)
    );
    if (pool.length) return pick(rng, pool);

    /* Fall back through neighbouring rarities inside the same kind. */
    const start = RARITY_ORDER.indexOf(rarity);
    for (let distance = 1; distance < RARITY_ORDER.length; distance += 1) {
      for (const direction of [-1, 1]) {
        const next = RARITY_ORDER[start + direction * distance];
        if (!next) continue;
        const fallback = (index || []).filter(
          (entry) =>
            entry &&
            entry.doc === doc &&
            entry.rarity &&
            rarityKey(entry.rarity) === rarityKey(next) &&
            matchesKind(entry, kind) &&
            !used.has(entry.key)
        );
        if (fallback.length) return pick(rng, fallback);
      }
    }
    return null;
  }

  function rollItems(state, rng, index) {
    const table = state.row && state.row.items && state.row.items[state.parcel];
    const rarity = (state.row && state.row.rarity) || {};
    if (!table) return [];
    const items = [];
    const used = new Set();
    const itemMultiplier = state.carrier.items;

    const draw = (kind) => {
      const chanceKey = kind === "consumable" ? "consumableChance" : "permanentChance";
      const countKey = kind === "consumable" ? "consumableCount" : "permanentCount";
      const baseChance = Number(table[chanceKey]) || 0;
      const chance = clamp(baseChance * itemMultiplier * state.generosity, 0, 1);
      if (!chance || rng() >= chance) return;
      const range = table[countKey] || [0, 0];
      let count = randInt(rng, range[0], range[1]);
      if (state.generosity >= 1.5 && rng() < state.generosity - 1) count += 1;
      for (let index2 = 0; index2 < count && items.length < 6; index2 += 1) {
        const chosen = pickRarity(rarity[kind], rng);
        const item = pickItem(index, state.rules, chosen, kind, used, rng);
        if (!item) continue;
        used.add(item.key);
        items.push({
          key: item.key,
          name: item.name,
          rarity: item.rarity || rarityLabel(chosen),
          category: item.category || "",
          attunement: Boolean(item.attunement),
          kind,
        });
      }
    };

    draw("consumable");
    draw("permanent");
    return items;
  }

  /* --------------------------------------------------------------- roll */

  function roll(state, seed, itemIndex) {
    const safeSeed = Number(seed) >>> 0;
    const rng = mulberry32(safeSeed);
    const coins = rollCoins(state, rng);
    const valuables = rollValuables(state, rng);
    const items = rollItems(state, rng, itemIndex || []);
    const coinGp = coins.reduce((sum, coin) => sum + coin.valueGp, 0);
    const valuableGp = valuables.reduce((sum, item) => sum + item.valueGp, 0);
    const coinCount = coins.reduce((sum, coin) => sum + coin.count, 0);

    return {
      seed: safeSeed,
      plan: state,
      coins,
      valuables,
      items,
      coinGp,
      valuableGp,
      totalGp: coinGp + valuableGp,
      coinWeightLb: coinCount / 50,
    };
  }

  /* --------------------------------------------------------------- copy */

  function groupValuables(valuables) {
    const groups = new Map();
    valuables.forEach((item) => {
      const key = item.valueGp;
      if (!groups.has(key)) groups.set(key, { valueGp: key, names: [] });
      groups.get(key).names.push(item.name);
    });
    return Array.from(groups.values()).sort((a, b) => a.valueGp - b.valueGp);
  }

  function format(drop) {
    const lines = [];
    if (drop.coins.length) {
      const coins = drop.coins
        .map((coin) => `${formatNumber(coin.count)} ${coin.unit}`)
        .join(" · ");
      lines.push(`Coins: ${coins} (about ${formatNumber(Math.round(drop.coinGp))} gp)`);
    }
    if (drop.valuables.length) {
      const groups = groupValuables(drop.valuables)
        .map(
          (group) =>
            `${group.names.length} × ${formatNumber(group.valueGp)} gp (${group.names.join(", ")})`
        )
        .join(" · ");
      lines.push(`Valuables: ${groups}`);
    }
    if (drop.items.length) {
      const items = drop.items
        .map((item) => {
          const meta = [item.rarity, item.category, item.attunement ? "attunement" : ""]
            .filter(Boolean)
            .join(", ");
          return meta ? `${item.name} (${meta})` : item.name;
        })
        .join("; ");
      lines.push(`Magic items: ${items}`);
    }
    if (!lines.length) lines.push("No treasure.");
    return lines.join("\n");
  }

  function shareOfLevel(state) {
    const encounters = Number(state.encountersPerLevel) || 6;
    return (state.parcelShare * state.difficultyWeight) / encounters;
  }

  function summary(state) {
    const percent = Math.max(1, Math.round(shareOfLevel(state) * 100));
    const parcel = state.parcel === "boss" ? "Boss hoard" : state.parcel === "purse" ? "Purse" : "Hoard";
    const label = state.parcel === "boss" ? "" : ` ${state.label || "fight"}`;
    return `${parcel} · level ${state.level}${label} · about ${percent}% of a level`;
  }

  function explain(state) {
    const carrier = state.carrier || { type: "default", coins: 1, note: "carried" };
    const percent = Math.max(1, Math.round(shareOfLevel(state) * 100));
    return [
      `${state.party} characters at level ${state.level}; the ${state.label || "encounter"} label sets a loot CR of ${state.lootCr}.`,
      `The parcel is about ${percent}% of a level's treasure, adjusted ×${state.generosity.toFixed(2)} for generosity.`,
      `Carrier: ${carrier.type} (${carrier.note}), ×${carrier.coins.toFixed(2)} coins and ×${carrier.items.toFixed(2)} item chance.`,
    ].join(" ");
  }

  return {
    PARCELS,
    plan,
    roll,
    format,
    summary,
    explain,
    suggestParcel,
    resolveParcel,
    carrierFor,
    shareOfLevel,
    levelRow,
    difficulty,
    mulberry32,
    seedFrom,
    _internal: { rollCoins, rollValuables, rollItems, groupValuables },
  };
});
