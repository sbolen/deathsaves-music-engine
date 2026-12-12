---
title: "What the fight was carrying"
description: "The encounter builder now suggests loot by level and difficulty. Here is the table, how I calibrated it, and why it is not the DMG's treasure chapter."
pubDate: "2026-12-09 15:26"
category: Table
draft: false
scene: dungeon
sceneTitle: Dungeon
---

The encounter builder has been able to tell you how hard a fight is for a while. It could not tell you what the fight was carrying. A DM still had to open the Dungeon Master's Guide, find the right hoard band, roll the dice, and then decide whether a `2d6 × 100 gp` result made any sense for the room the party had just cleared.

I wanted a suggestion that matched the fight in front of me: the party's level, the encounter's difficulty, and the thing that was guarding the treasure. So I built one. It now lives in the encounter builder and the table runner, and the whole table is [published in the open](/loot.html).

This is the story of the numbers: where the budget came from, why I did not copy the 5e treasure chapter, and what the table deliberately does not do.

## Loot is a budget, not a slot machine

The first decision was not a number. It was a shape.

A flat d100 table gives every encounter the same chance at a dragon's hoard, which is how a level-5 party ends up with a legendary item and a level-15 party ends up with 40 gp and a used handkerchief. The DMG avoids that by tying the hoard to a challenge band. I wanted the same idea, but with a sharper dial: the fight's difficulty should move the number, not just the monsters' CR.

The second decision was to treat loot as a **share of a level**, not a pile that resets every encounter. A5E's open treasure chapter assumes a party finds roughly one to three hoards over a level. If every moderate fight drops a full hoard, the party is rich by level 4 and the DM spends the rest of the campaign inflating prices.

So the table has three parcel sizes:

- **Purse** — incidental treasure. Pockets, a strongbox, the guard's cut. The default for a low-stakes fight.
- **Hoard** — a proper haul, about one sixth of a level's treasure. The default for a real fight.
- **Boss hoard** — a lair or a milestone. The default for a deadly fight, a dragon, a legendary monster, or one monster far above the party.

Six moderate hoards, three boss hoards, or twelve low purses roughly make a level. The panel says which one it used and what percentage of a level it represents, so a DM can see the budget instead of guessing at it.

## The open sources

I could not use the 5e Dungeon Master's Guide's treasure tables. SRD 5.1 and 5.2 are CC-BY-4.0, and they include the magic items, but the individual treasure, hoard, gemstone, art-object, and Magic Item Table A–I material was left out. The site already ships the 5e SRD item catalog under that license; the treasure chapter is simply not in it.

The open replacements are good, though:

| Source | License | What it gave me |
|---|---|---|
| **A5E SRD — *Trials & Treasures*, "Treasure"** | CC-BY-4.0 | Treasure by level, random treasure tables by CR, incidental treasure, magic-item tables |
| **Pathfinder 2e — GM Core / Treasure Vault** | ORC | Treasure by level and treasure by encounter, split by threat |
| **Pathfinder 1e — Core Rulebook** | OGL 1.0a | Character wealth by level and GP per encounter by average party level |
| **Basic Fantasy RPG** | CC-BY-SA 4.0 | Classic treasure types and unguarded treasure by dungeon level |

A5E won because it is 5e-compatible, uses the same coin denominations, and is CC-BY-4.0 rather than share-alike. That matters for a site whose code is MIT and whose audio is CC0: I can publish the table and the data without turning the whole repository into a share-alike work.

I used A5E's per-character gold as the anchor. The per-encounter shares, the coin mixes, the item chances, the rarity ladder, and the carrier weights are DeathSaves values. I checked the shape against PF2e's per-encounter split and PF1's difficulty shifts, then tuned it so the absolute gold landed between the two Pathfinder curves. Pathfinder assumes a much steeper wealth curve than 5e; copying its percentages directly would have overpaid a 5e party.

## The table

For a standard party of four. Party wealth is the level's total; hoard, boss, and purse are the base parcel values before the difficulty and carrier weights.

| Level | Party wealth | Hoard | Boss | Purse |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 200 | 33 | 50 | 15 |
| 2 | 600 | 100 | 150 | 45 |
| 3 | 2,000 | 333 | 500 | 150 |
| 4 | 2,400 | 400 | 600 | 180 |
| 5 | 3,200 | 533 | 800 | 240 |
| 6 | 4,000 | 667 | 1,000 | 300 |
| 7 | 6,000 | 1,000 | 1,500 | 450 |
| 8 | 8,000 | 1,333 | 2,000 | 600 |
| 9 | 12,000 | 2,000 | 3,000 | 900 |
| 10 | 16,000 | 2,667 | 4,000 | 1,200 |
| 11 | 20,000 | 3,333 | 5,000 | 1,500 |
| 12 | 24,000 | 4,000 | 6,000 | 1,800 |
| 13 | 32,000 | 5,333 | 8,000 | 2,400 |
| 14 | 40,000 | 6,667 | 10,000 | 3,000 |
| 15 | 60,000 | 10,000 | 15,000 | 4,500 |
| 16 | 80,000 | 13,333 | 20,000 | 6,000 |
| 17 | 120,000 | 20,000 | 30,000 | 9,000 |
| 18 | 160,000 | 26,667 | 40,000 | 12,000 |
| 19 | 200,000 | 33,333 | 50,000 | 15,000 |
| 20 | 240,000 | 40,000 | 60,000 | 18,000 |

The budget is:

```
budget = partyWealth
       × (party / 4) / 6
       × parcelShare
       × difficultyWeight
       × carrier.coins
       × generosity
```

`parcelShare` is 0.45 for a purse, 1 for a hoard, and 1.5 for a boss. The difficulty weight is 0.50 for Trivial, 0.75 for Low or Easy, 1.00 for Moderate or Medium, 1.35 for High or Hard, and 1.75 for Deadly. A bigger party scales the frame linearly; a smaller one gets a little help from the same multiplier.

The numbers in the table are not a promise. The panel rolls dice inside the budget: one jitter for the purse, one for the valuables, and a seeded draw for each item. Two moderate fights at the same level will not produce the same parcel.

## What is actually in the parcel

The purse splits by value. A hoard is 70% coins and 30% valuables. A purse is 85/15; a boss is 65/35. The coin mix shifts by tier: copper and silver at levels 1–4, silver and gold at 5–10, gold and platinum at 11–16, and platinum at 17–20. The remaining value becomes gems and art objects from a small authored list, so the result reads like a find instead of a line of accounting.

Magic items are drawn separately from the 5e SRD catalog. The table gives each tier a consumable chance, a permanent chance, and a rarity ladder:

| Tier | Purse | Hoard | Boss |
|---|---|---|---|
| 1–4 | 10% one consumable | 55% consumable · 15% permanent | 85% 1–2 consumables · 45% permanent |
| 5–10 | 10% one consumable | 60% consumable · 40% permanent | 90% 1–2 consumables · 70% permanent |
| 11–16 | 10% one consumable | 65% consumable · 50% permanent | 95% 1–2 consumables · 80% 1–2 permanents |
| 17–20 | 10% one consumable | 70% consumable · 60% permanent | 100% 2 consumables · 90% 1–2 permanents |

| Tier | Consumable rarity | Permanent rarity |
|---|---|---|
| 1–4 | Common 50 · Uncommon 50 | Uncommon 95 · Rare 5 |
| 5–10 | Uncommon 90 · Rare 10 | Uncommon 70 · Rare 30 |
| 11–16 | Uncommon 60 · Rare 40 | Rare 75 · Very Rare 25 |
| 17–20 | Rare 80 · Very Rare 20 | Very Rare 85 · Legendary 15 |

Artifacts are excluded. Every item links to its compendium entry, so a DM can read the statblock before deciding whether it belongs in the room.

The last multiplier is the carrier. A dragon sleeps on its wealth; an ooze does not. The table weights the result by each monster's XP share: dragon ×2.00 coins and ×1.50 item chance, giant ×1.50 / ×1.25, fiend, celestial, and fey ×1.25, humanoid, undead, and aberration ×1.00, monstrosity ×0.75, beast ×0.50, elemental ×0.50 / ×0.75, and construct, ooze, or plant ×0.25 / ×0.50.

The generosity control is the final dial: 0.5× to 2.0× in 0.25 steps. It multiplies the purse and the item chance, and at 1.5× and above it can add one extra item. It is deliberately not part of the seed, so turning it up scales the same parcel instead of rerolling it.

## What it looks like at the table

In the encounter builder, the loot panel sits under Difficulty. It reads the party, the level, the monsters, and the difficulty label, then updates as the roster changes. **Auto** picks the parcel: Low and Easy fights get a purse, Moderate through Hard get a hoard, and Deadly or a dragon or legendary monster gets a boss hoard. The four buttons let a DM overrule it.

<figure>
  <img src="/blog/images/loot/encounter-loot.jpg" alt="The encounter builder loot panel showing a hoard with 500 sp, 164 gp, 4 pp, a gemstone bracelet, and a Feather Token" width="1132" height="826" decoding="async">
  <figcaption>The loot panel in the encounter builder: a hoard for six ghouls. The parcel shows coins, valuables, magic items, the generosity dial, and a <em>Why this?</em> disclosure.</figcaption>
</figure>

The panel shows the coins, the valuables, and the magic items. **Roll again** changes the seed. **Copy** puts the whole parcel on the clipboard in a form that fits a session note. The block prints with the encounter. The seed and the parcel travel in the URL and the saved record, so a shared link opens the same parcel on another device.

The runner shows the same suggestion first in its side column. It has the same controls and an **Awarded** checkbox that persists with the encounter. That checkbox is the small piece I use most: it turns the suggestion into a record of what the party actually took.

<figure>
  <img src="/blog/images/loot/runner-loot.jpg" alt="The table runner suggested loot panel showing a hoard, its coins and item, the generosity dial, and the Awarded checkbox" width="740" height="994" decoding="async">
  <figcaption>The runner shows the same parcel in its side column, with the same controls and the <strong>Awarded</strong> checkbox that turns the suggestion into a record of what the party took.</figcaption>
</figure>

Every panel has a **Why this?** disclosure. It names the loot CR, the percentage of a level, the carrier, and the multipliers, then links to the [full table](/loot.html). I wanted the math to be visible. A suggestion that cannot explain itself is just another random table.

## What it is not

It is not the DMG's treasure chapter, and it does not pretend to be. A5E's economy is a little richer than 5e's, the table uses its own item weights, and the result is a suggestion rather than a wealth audit. If a campaign wants a leaner or more monty feel, the generosity control is the honest place to say so.

It also does not price magic items. The 5e SRD has no item prices; the table gives the item, not a gold value. That is deliberate. A price list would need its own source, its own licensing note, and its own argument about whether a `+1` sword should cost 500 gp or 5,000.

The one thing I will not do is reproduce the closed 5e tables. The SRD is the floor, and the open 5e-compatible games are the rest of the room.

## Take it with you

The table is published at [deathsaves.rip/loot.html](/loot.html) with a [CSV](/data/loot.csv) and the [full JSON](/data/loot.json). The JSON includes the item chances, rarity weights, carriers, and coin mixes. The table, CSV, and JSON are CC-BY-4.0; the item text is the 5e SRD under CC-BY-4.0.

If you use it, I would like to know where it breaks. The interesting feedback is not "this is too much gold" in the abstract; it is "my level-7 party cleaned out a keep and the purse felt wrong," or "the dragon hoard is right but the item rarity is too high." Those are the notes that make the next calibration better.

Build a fight, look at the loot, and tell me what the room was actually carrying.
