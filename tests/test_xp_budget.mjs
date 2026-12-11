import assert from "node:assert/strict";
import test from "node:test";
import XpBudget from "../site/xp-budget.js";

const bestiary = new Map([
  ["srd-2024_ghoul", { key: "srd-2024_ghoul", name: "Ghoul", cr: 1, xp: 200 }],
  ["srd-2024_wight", { key: "srd-2024_wight", name: "Wight", cr: 3, xp: 700 }],
]);

const ghouls = "srd-2024_ghoul~6";
const ghoulLink = `encounter.html?rules=2024&party=4&level=5&m=${ghouls}`;

test("2014 adventuring day is the 2014 DMG table times the party", () => {
  const day = XpBudget.dayBudget({ rules: "2014", level: 5, party: 4 });
  assert.equal(day.perCharacter, 3500);
  assert.equal(day.total, 14000);
  assert.match(day.label, /2014/);
});

test("2024 day is three high encounters per character", () => {
  const day = XpBudget.dayBudget({ rules: "2024", level: 5, party: 4 });
  assert.equal(XpBudget.XP_2024[5].high, 1100);
  assert.equal(day.perCharacter, 3300);
  assert.equal(day.total, 13200);
  assert.match(day.note, /no published daily table/i);
});

test("2014 multiplier follows count and party size", () => {
  assert.equal(XpBudget.multiplierFor(1, 4), 1);
  assert.equal(XpBudget.multiplierFor(2, 4), 1.5);
  assert.equal(XpBudget.multiplierFor(6, 4), 2);
  assert.equal(XpBudget.multiplierFor(7, 4), 2.5);
  assert.equal(XpBudget.multiplierFor(15, 4), 4);
  /* A party of two shifts one notch up; six or more shifts one down. */
  assert.equal(XpBudget.multiplierFor(6, 2), 2.5);
  assert.equal(XpBudget.multiplierFor(6, 6), 1.5);
});

test("2014 contribution is adjusted XP, 2024 contribution is base XP", () => {
  const old = XpBudget.buildEntry({
    rules: "2014",
    party: 4,
    level: 5,
    monsters: [{ key: "srd-2024_ghoul", qty: 6 }],
    lookup: bestiary,
  });
  assert.equal(old.entry.baseXp, 1200);
  assert.equal(old.entry.multiplier, 2);
  assert.equal(old.entry.xp, 2400);

  const current = XpBudget.buildEntry({
    rules: "2024",
    party: 4,
    level: 5,
    monsters: [{ key: "srd-2024_ghoul", qty: 6 }],
    lookup: bestiary,
  });
  assert.equal(current.entry.xp, 1200);
});

test("a pasted encounter link parses into rules, party, level, and monsters", () => {
  const link = XpBudget.parseLink(ghoulLink);
  assert.equal(link.rules, "2024");
  assert.equal(link.party, 4);
  assert.equal(link.level, 5);
  assert.deepEqual(link.monsters, [{ key: "srd-2024_ghoul", qty: 6 }]);
});

test("an absolute link and a bare query both parse", () => {
  assert.ok(
    XpBudget.parseLink(`https://deathsaves.rip/${ghoulLink}`)
  );
  assert.ok(XpBudget.parseLink(`?rules=2024&party=4&level=5&m=${ghouls}`));
  assert.ok(XpBudget.parseLink(`rules=2024&party=4&level=5&m=${ghouls}`));
});

test("a campaign code builds without a page path and round-trips", () => {
  const monsters = [{ key: "srd-2024_ghoul", qty: 6 }];
  const code = XpBudget.buildCode({ rules: "2024", party: 4, level: 5, monsters });
  assert.ok(code.startsWith("rules=2024&party=4&level=5&m="));
  assert.ok(!code.includes("encounter.html"));

  const link = XpBudget.parseLink(code);
  assert.equal(link.rules, "2024");
  assert.equal(link.party, 4);
  assert.equal(link.level, 5);
  assert.deepEqual(link.monsters, monsters);
  assert.equal(
    XpBudget.buildUrl({ rules: "2024", party: 4, level: 5, monsters }),
    `encounter.html?${code}`
  );
});

test("runner and builder links without a monster list are rejected", () => {
  assert.equal(XpBudget.parseLink("runner.html?rules=2024&party=4&level=5"), null);
  assert.equal(XpBudget.parseLink("encounter.html?rules=2024&party=4&level=5"), null);
  assert.equal(XpBudget.parseLink(""), null);
});

test("named monsters resolve from the lookup and generics from the CR table", () => {
  const named = XpBudget.parseEncounterLink(
    `encounter.html?rules=2024&party=4&level=5&m=${ghouls}`,
    bestiary
  );
  assert.equal(named.entry.name, "Ghoul ×6");
  assert.equal(named.entry.xp, 1200);

  const generic = XpBudget.parseEncounterLink(
    "encounter.html?rules=2024&party=4&level=5&m=cr:5~1",
    bestiary
  );
  assert.equal(generic.entry.name, "CR 5 monster ×1");
  assert.equal(generic.entry.xp, 1800);
});

test("an unknown monster is an error, not a silent drop", () => {
  const result = XpBudget.parseEncounterLink(
    "encounter.html?rules=2024&party=4&level=5&m=homebrew_thing~1",
    bestiary
  );
  assert.ok(result.error);
  assert.match(result.error, /not in the bestiary/i);
});

test("the dedupe key ignores monster order and quantity spelling", () => {
  const a = XpBudget.parseLink(
    "encounter.html?rules=2024&party=4&level=5&m=srd-2024_ghoul~6,srd-2024_wight~2"
  );
  const b = XpBudget.parseLink(
    "encounter.html?rules=2024&party=4&level=5&m=srd-2024_wight~2,srd-2024_ghoul~6"
  );
  assert.equal(a.key, b.key);
});

test("encounter keys accept the runner's Map as well as an array", () => {
  const fromMap = XpBudget.encounterKey({
    rules: "2024",
    party: 4,
    level: 5,
    monsters: new Map([["srd-2024_wight", 2], ["srd-2024_ghoul", 6]]),
  });
  const fromArray = XpBudget.encounterKey({
    rules: "2024",
    party: 4,
    level: 5,
    monsters: [
      { key: "srd-2024_ghoul", qty: 6 },
      { key: "srd-2024_wight", qty: 2 },
    ],
  });
  assert.equal(fromMap, fromArray);
  assert.equal(fromMap, "2024|4|5|srd-2024_ghoul~6,srd-2024_wight~2");
});

test("day summary counts used, left, over, and the bar ratio", () => {
  const day = XpBudget.dayBudget({ rules: "2014", level: 5, party: 4 });
  const under = XpBudget.daySummary([{ xp: 2400 }, { xp: 1400 }], day);
  assert.equal(under.used, 3800);
  assert.equal(under.left, 10200);
  assert.equal(under.over, 0);
  assert.equal(under.ratio, 3800 / 14000);

  const over = XpBudget.daySummary([{ xp: 14000 }, { xp: 1200 }], day);
  assert.equal(over.over, 1200);
  assert.equal(over.left, 0);
  assert.equal(over.ratio, 1);
});

test("fight tones follow the day's edition thresholds", () => {
  const old = XpBudget.dayBudget({ rules: "2014", level: 5, party: 4 });
  assert.equal(XpBudget.toneForXp(2400, old), "is-moderate");
  assert.equal(XpBudget.toneForXp(3200, old), "is-high");
  assert.equal(XpBudget.toneForXp(4500, old), "is-deadly");

  const current = XpBudget.dayBudget({ rules: "2024", level: 5, party: 4 });
  assert.equal(XpBudget.toneForXp(1200, current), "is-low");
  assert.equal(XpBudget.toneForXp(3000, current), "is-moderate");
  assert.equal(XpBudget.toneForXp(3500, current), "is-high");
  assert.equal(XpBudget.toneForXp(5000, current), "is-high");
});

test("the meter key labels follow the day's edition", () => {
  assert.deepEqual(
    XpBudget.difficultyLegend("2014").map((entry) => entry.label),
    ["Easy", "Medium", "Hard", "Deadly"]
  );
  assert.deepEqual(
    XpBudget.difficultyLegend("2024").map((entry) => entry.label),
    ["Low", "Moderate", "High"]
  );
});

test("untyped monster quantities clamp to the builder's range", () => {
  const entry = XpBudget.buildEntry({
    rules: "2024",
    party: 99,
    level: 99,
    monsters: [{ key: "srd-2024_ghoul", qty: 999 }],
    lookup: bestiary,
  });
  assert.equal(entry.entry.party, 10);
  assert.equal(entry.entry.level, 20);
  assert.equal(entry.entry.count, 99);
});
