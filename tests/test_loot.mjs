import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import Loot from "../site/loot.js";

const data = JSON.parse(readFileSync(new URL("../site/data/loot.json", import.meta.url)));

/* A small, committed fixture. The full item index is generated from the SRD
   snapshot and is intentionally not in git, so the unit tests must not need
   it; the build and browser checks cover the real catalog. */
const RARITY_RANK = {
  Common: 1,
  Uncommon: 2,
  Rare: 3,
  "Very Rare": 4,
  Legendary: 5,
  Artifact: 6,
};
const items = [];
function item(doc, rarity, category, name, attunement = false) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  items.push({
    key: `${doc}_${slug}`,
    name,
    doc,
    rarity,
    rarityRank: RARITY_RANK[rarity],
    category,
    attunement,
  });
}

for (const doc of ["srd-2014", "srd-2024"]) {
  item(doc, "Common", "Potion", "Potion of Climbing");
  item(doc, "Uncommon", "Potion", "Potion of Healing");
  item(doc, "Uncommon", "Wondrous Item", "Bag of Holding");
  item(doc, "Uncommon", "Wand", "Wand of Magic Detection", true);
  item(doc, "Rare", "Weapon", "Sword of Wounding", true);
  item(doc, "Rare", "Armor", "Armor of Resistance", true);
  item(doc, "Rare", "Potion", "Potion of Clairvoyance");
  item(doc, "Very Rare", "Weapon", "Greatsword of Sharpness", true);
  item(doc, "Very Rare", "Armor", "Demon Leather Armor", true);
  item(doc, "Very Rare", "Potion", "Potion of Flying");
  item(doc, "Legendary", "Weapon", "Holy Avenger", true);
  item(doc, "Legendary", "Wondrous Item", "Apparatus of the Crab");
  item(doc, "Artifact", "Wondrous Item", "Orb of Dragonkind");
}

const ghouls = [
  { key: "ghoul", name: "Ghoul", cr: 1, xp: 200, qty: 4, creatureType: "Undead" },
];

function plan(overrides = {}) {
  return Loot.plan(data, {
    rules: "2024",
    party: 4,
    level: 5,
    label: "Moderate",
    monsters: ghouls,
    parcel: "auto",
    generosity: 1,
    ...overrides,
  });
}

test("tier and budget rise with level", () => {
  let previous = 0;
  for (const level of [1, 2, 4, 5, 10, 11, 16, 17, 20]) {
    const state = plan({ level });
    assert.ok(state.budget > previous, `level ${level} should out-earn the previous tier`);
    previous = state.budget;
  }
  assert.equal(plan({ level: 1 }).tier, 1);
  assert.equal(plan({ level: 5 }).tier, 2);
  assert.equal(plan({ level: 11 }).tier, 3);
  assert.equal(plan({ level: 17 }).tier, 4);
});

test("the calibrated level-5 hoard is about one sixth of the level", () => {
  const state = plan({ level: 5, label: "Moderate", parcel: "hoard" });
  assert.equal(Math.round(state.budget), Math.round(3200 / 6));
  assert.equal(Loot.summary(state).includes("about 17% of a level"), true);
});

test("auto parcel follows the ruleset label, not just the level", () => {
  assert.equal(plan({ label: "Low" }).parcel, "purse");
  assert.equal(plan({ label: "Moderate" }).parcel, "hoard");
  assert.equal(plan({ label: "High" }).parcel, "hoard");
  assert.equal(plan({ rules: "2014", label: "Easy" }).parcel, "purse");
  assert.equal(plan({ rules: "2014", label: "Deadly" }).parcel, "boss");
});

test("a dragon or a legendary boss suggests a boss hoard", () => {
  const dragon = plan({
    level: 10,
    label: "Moderate",
    monsters: [{ name: "Young Red Dragon", cr: 10, xp: 5900, qty: 1, creatureType: "Dragon" }],
  });
  assert.equal(dragon.parcel, "boss");

  const legendary = plan({
    level: 10,
    label: "Moderate",
    monsters: [
      {
        name: "Lich",
        cr: 21,
        xp: 33000,
        qty: 1,
        creatureType: "Undead",
        legendary: ["Paralyzing Touch"],
      },
    ],
  });
  assert.equal(legendary.parcel, "boss");
});

test("carrier weight changes the purse without changing the fight", () => {
  const dragon = plan({
    label: "High",
    monsters: [{ name: "Dragon", cr: 10, xp: 5900, qty: 1, creatureType: "Dragon" }],
  });
  const ooze = plan({
    label: "High",
    monsters: [{ name: "Ooze", cr: 10, xp: 5900, qty: 1, creatureType: "Ooze" }],
  });
  assert.ok(dragon.budget > ooze.budget);
  assert.equal(dragon.carrier.coins, 2);
  assert.equal(ooze.carrier.coins, 0.25);
});

test("generosity scales the purse and is clamped", () => {
  const lean = plan({ generosity: 0.5 });
  const standard = plan({ generosity: 1 });
  const generous = plan({ generosity: 2 });
  assert.ok(lean.budget < standard.budget && standard.budget < generous.budget);
  assert.equal(plan({ generosity: 9 }).generosity, 2);
});

test("the same seed is stable and the encounter fingerprint changes the roll", () => {
  const state = plan();
  const seed = Loot.seedFrom(1, state);
  const first = Loot.format(Loot.roll(state, seed, items));
  const second = Loot.format(Loot.roll(state, seed, items));
  assert.equal(first, second);

  const other = plan({
    monsters: [{ name: "Ogre", cr: 2, xp: 450, qty: 2, creatureType: "Giant" }],
  });
  const otherSeed = Loot.seedFrom(1, other);
  assert.notEqual(seed, otherSeed);
  assert.notEqual(first, Loot.format(Loot.roll(other, otherSeed, items)));
});

test("loot never rolls an artifact and stays inside the active ruleset", () => {
  for (const rules of ["2014", "2024"]) {
    for (let seed = 0; seed < 100; seed += 1) {
      const state = plan({ rules, level: 20, label: "High", parcel: "boss" });
      const drop = Loot.roll(state, Loot.seedFrom(seed, state), items);
      for (const item of drop.items) {
        assert.notEqual(item.rarity, "Artifact");
        const source = items.find((entry) => entry.key === item.key);
        assert.ok(source, `${item.key} should exist`);
        assert.equal(source.doc, `srd-${rules}`);
      }
    }
  }
});

test("items are unique within a parcel", () => {
  for (let seed = 0; seed < 50; seed += 1) {
    const state = plan({ level: 17, label: "Deadly", parcel: "boss", generosity: 2 });
    const drop = Loot.roll(state, Loot.seedFrom(seed, state), items);
    const keys = drop.items.map((item) => item.key);
    assert.equal(new Set(keys).size, keys.length);
  }
});

test("coins and valuables add up to the monetary budget", () => {
  const state = plan({ level: 10, label: "Moderate", parcel: "hoard" });
  const drop = Loot.roll(state, 42, items);
  const monetary = drop.coinGp + drop.valuableGp;
  assert.ok(monetary > state.budget * 0.5);
  assert.ok(monetary < state.budget * 1.6);
  assert.equal(drop.coinWeightLb >= 0, true);
});

test("very rare items actually resolve at tier 4", () => {
  const seen = new Set();
  const state = plan({ level: 20, label: "Deadly", parcel: "boss", generosity: 2 });
  for (let seed = 0; seed < 200; seed += 1) {
    const drop = Loot.roll(state, Loot.seedFrom(seed, state), items);
    drop.items.forEach((item) => seen.add(item.rarity));
  }
  assert.ok(seen.has("Very Rare"), `expected a Very Rare item, saw ${Array.from(seen).join(", ")}`);
});

test("format names all three parts", () => {
  let drop = null;
  for (let seed = 0; seed < 20 && !drop; seed += 1) {
    const candidate = Loot.roll(
      plan({ level: 17, label: "Deadly", parcel: "boss", generosity: 2 }),
      seed,
      items
    );
    if (candidate.items.length) drop = candidate;
  }
  assert.ok(drop, "a boss parcel should roll magic items");
  const text = Loot.format(drop);
  assert.match(text, /Coins:/);
  assert.match(text, /Valuables:/);
  assert.match(text, /Magic items:/);
});

test("difficulty matches the builder tables for both rulesets", () => {
  assert.equal(
    Loot.difficulty({ rules: "2024", party: 4, level: 5, monsters: ghouls }).label,
    "Low"
  );
  assert.equal(
    Loot.difficulty({ rules: "2014", party: 4, level: 5, monsters: ghouls }).label,
    "Easy"
  );
});
