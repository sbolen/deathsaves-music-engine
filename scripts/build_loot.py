#!/usr/bin/env python3
"""Build the DeathSaves loot table and a compact magic-item index.

The loot table is a house table, not a copy of any one book. Its per-level
budget is calibrated to the A5E SRD's Treasure by Level (CC BY 4.0), and its
per-encounter shares are cross-checked against PF2e's Treasure by Encounter
(ORC) and PF1's Treasure Values per Encounter (OGL 1.0a). Only game methods
and numbers are used; no closed 5e DMG tables are reproduced.

Run from deathsaves-music-engine/:
    python3 scripts/build_loot.py
"""

from __future__ import annotations

import csv
import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OPEN5E = ROOT / "site" / "data" / "open5e"
OUT = ROOT / "site" / "data"
PARTIALS = ROOT / "site" / "_partials"

# A5E SRD, Treasure by Level: gold acquired by one adventurer during a level.
# https://a5e.tools/rules/treasure (CC BY 4.0)
A5E_GP_PER_CHARACTER = {
    1: 50, 2: 150, 3: 500, 4: 600, 5: 800,
    6: 1000, 7: 1500, 8: 2000, 9: 3000, 10: 4000,
    11: 5000, 12: 6000, 13: 8000, 14: 10000, 15: 15000,
    16: 20000, 17: 30000, 18: 40000, 19: 50000, 20: 60000,
}

TREASURE_BY_LEVEL_SOURCE = {
    "name": "A5E System Reference Document (A5ESRD)",
    "section": "Treasure by Level / Random Treasure Tables",
    "license": "CC-BY-4.0",
    "url": "https://a5esrd.com/",
    "attribution": (
        "This work includes material taken from the A5E System Reference "
        "Document (A5ESRD) by EN Publishing and available at A5ESRD.com, "
        "based on Level Up: Advanced 5th Edition, available at "
        "www.levelup5e.com. The A5ESRD is licensed under the Creative Commons "
        "Attribution 4.0 International License available at "
        "https://creativecommons.org/licenses/by/4.0/legalcode."
    ),
}

TIERS = [
    # level_min, level_max, tier
    (1, 4, 1),
    (5, 10, 2),
    (11, 16, 3),
    (17, 20, 4),
]

# Difficulty weights. The labels come from the builder's two rulesets.
DIFFICULTY_WEIGHT = {
    "trivial": 0.50,
    "low": 0.75,
    "easy": 0.75,
    "moderate": 1.00,
    "medium": 1.00,
    "high": 1.35,
    "hard": 1.35,
    "deadly": 1.75,
}

PARCEL_SHARE = {"purse": 0.45, "hoard": 1.00, "boss": 1.50}
COIN_SHARE = {"purse": 0.85, "hoard": 0.70, "boss": 0.65}

# Coin mix by tier. Shares are by value, not by count.
COIN_MIX = {
    1: {"cp": 0.25, "sp": 0.50, "gp": 0.25, "pp": 0.00},
    2: {"cp": 0.00, "sp": 0.20, "gp": 0.65, "pp": 0.15},
    3: {"cp": 0.00, "sp": 0.05, "gp": 0.55, "pp": 0.40},
    4: {"cp": 0.00, "sp": 0.00, "gp": 0.25, "pp": 0.75},
}

VALUABLE_BANDS = {
    1: [10, 25, 50],
    2: [50, 100, 250],
    3: [250, 500, 1000],
    4: [1000, 2500, 5000],
}

# Original descriptors. Keep them generic; real mineral names are public.
VALUABLE_NAMES = {
    10: [
        "a chipped azurite",
        "a pair of carved bone dice",
        "a tarnished silver spoon",
        "a pouch of tiger's eye beads",
        "a brass locket with a faded portrait",
    ],
    25: [
        "a bloodstone ring",
        "a gilt wooden reliquary",
        "a bolt of embroidered silk",
        "a hand mirror in a painted frame",
        "a matched set of jet buttons",
    ],
    50: [
        "a moonstone pendant",
        "a silver-chased drinking horn",
        "a small ivory statuette",
        "a book of pressed herbs and hand-drawn maps",
        "a coral-handled knife",
    ],
    100: [
        "an amethyst-studded bracelet",
        "a brass astrolabe",
        "a framed miniature of a forgotten noble",
        "a cedar box of foreign spices",
        "a pearl-inlaid comb",
    ],
    250: [
        "a gold ring set with garnets",
        "a carved jade figurine",
        "a silver necklace with a sapphire drop",
        "a ceremonial bronze mask",
        "a tapestry of a hunting scene",
    ],
    500: [
        "a sapphire and silver brooch",
        "a gold-chased prayer book",
        "a life-sized falcon cast in bronze",
        "a set of ivory chess pieces",
        "an opal-inlaid dagger sheath",
    ],
    1000: [
        "a black opal",
        "a ruby the size of a thumb joint",
        "a gilded reliquary in the shape of a raven",
        "a crown of hammered electrum",
        "a dragon-scale cloak clasp",
    ],
    2500: [
        "a fire opal",
        "a platinum bracelet set with emeralds",
        "a masterwork painting in a gilded frame",
        "a jeweled music box",
        "a ceremonial mask of beaten gold",
    ],
    5000: [
        "a flawless diamond",
        "a ruby-and-gold crown",
        "a jeweled scepter",
        "a life-sized gold idol",
        "a necklace of matched black pearls",
    ],
}

CARRIERS = {
    "dragon": {"coins": 2.00, "items": 1.50, "note": "sleeps on the hoard"},
    "giant": {"coins": 1.50, "items": 1.25, "note": "lair wealth"},
    "fiend": {"coins": 1.25, "items": 1.25, "note": "offerings and trophies"},
    "celestial": {"coins": 1.25, "items": 1.25, "note": "offerings and relics"},
    "fey": {"coins": 1.25, "items": 1.25, "note": "keepsakes and bargains"},
    "humanoid": {"coins": 1.00, "items": 1.00, "note": "pockets and packs"},
    "undead": {"coins": 1.00, "items": 1.00, "note": "grave goods"},
    "aberration": {"coins": 1.00, "items": 1.00, "note": "strange collections"},
    "monstrosity": {"coins": 0.75, "items": 0.75, "note": "lair debris"},
    "beast": {"coins": 0.50, "items": 0.50, "note": "no pockets; lair debris only"},
    "elemental": {"coins": 0.50, "items": 0.75, "note": "what the plane left behind"},
    "construct": {"coins": 0.25, "items": 0.50, "note": "what it was set to guard"},
    "ooze": {"coins": 0.25, "items": 0.50, "note": "undigested remains"},
    "plant": {"coins": 0.25, "items": 0.50, "note": "what grew around it"},
    "default": {"coins": 1.00, "items": 1.00, "note": "carried"},
}

# Item chances by tier and parcel. Counts are inclusive [min, max].
ITEM_TABLE = {
    1: {
        "purse": {"consumableChance": 0.10, "consumableCount": [1, 1], "permanentChance": 0.00, "permanentCount": [0, 0]},
        "hoard": {"consumableChance": 0.55, "consumableCount": [1, 1], "permanentChance": 0.15, "permanentCount": [1, 1]},
        "boss":  {"consumableChance": 0.85, "consumableCount": [1, 2], "permanentChance": 0.45, "permanentCount": [1, 1]},
    },
    2: {
        "purse": {"consumableChance": 0.10, "consumableCount": [1, 1], "permanentChance": 0.00, "permanentCount": [0, 0]},
        "hoard": {"consumableChance": 0.60, "consumableCount": [1, 1], "permanentChance": 0.40, "permanentCount": [1, 1]},
        "boss":  {"consumableChance": 0.90, "consumableCount": [1, 2], "permanentChance": 0.70, "permanentCount": [1, 1]},
    },
    3: {
        "purse": {"consumableChance": 0.10, "consumableCount": [1, 1], "permanentChance": 0.00, "permanentCount": [0, 0]},
        "hoard": {"consumableChance": 0.65, "consumableCount": [1, 1], "permanentChance": 0.50, "permanentCount": [1, 1]},
        "boss":  {"consumableChance": 0.95, "consumableCount": [1, 2], "permanentChance": 0.80, "permanentCount": [1, 2]},
    },
    4: {
        "purse": {"consumableChance": 0.10, "consumableCount": [1, 1], "permanentChance": 0.00, "permanentCount": [0, 0]},
        "hoard": {"consumableChance": 0.70, "consumableCount": [1, 1], "permanentChance": 0.60, "permanentCount": [1, 1]},
        "boss":  {"consumableChance": 1.00, "consumableCount": [2, 2], "permanentChance": 0.90, "permanentCount": [1, 2]},
    },
}

# Rarity weights. Keep consumables a step lower than permanent items.
RARITY = {
    1: {
        "consumable": {"common": 0.50, "uncommon": 0.50, "rare": 0.00, "veryRare": 0.00, "legendary": 0.00},
        "permanent":  {"common": 0.00, "uncommon": 0.95, "rare": 0.05, "veryRare": 0.00, "legendary": 0.00},
    },
    2: {
        "consumable": {"common": 0.00, "uncommon": 0.90, "rare": 0.10, "veryRare": 0.00, "legendary": 0.00},
        "permanent":  {"common": 0.00, "uncommon": 0.70, "rare": 0.30, "veryRare": 0.00, "legendary": 0.00},
    },
    3: {
        "consumable": {"common": 0.00, "uncommon": 0.60, "rare": 0.40, "veryRare": 0.00, "legendary": 0.00},
        "permanent":  {"common": 0.00, "uncommon": 0.00, "rare": 0.75, "veryRare": 0.25, "legendary": 0.00},
    },
    4: {
        "consumable": {"common": 0.00, "uncommon": 0.00, "rare": 0.80, "veryRare": 0.20, "legendary": 0.00},
        "permanent":  {"common": 0.00, "uncommon": 0.00, "rare": 0.00, "veryRare": 0.85, "legendary": 0.15},
    },
}

LOOT_CR_OFFSET = {
    "trivial": -2,
    "low": -1,
    "easy": -1,
    "moderate": 0,
    "medium": 0,
    "high": 1,
    "hard": 1,
    "deadly": 2,
}


def tier_for(level: int) -> int:
    for low, high, tier in TIERS:
        if low <= level <= high:
            return tier
    return 4


def build_levels() -> list[dict]:
    levels = []
    for level in range(1, 21):
        tier = tier_for(level)
        party_wealth = A5E_GP_PER_CHARACTER[level] * 4
        levels.append(
            {
                "level": level,
                "tier": tier,
                "partyWealth": party_wealth,
                "hoardValue": round(party_wealth / 6, 1),
                "coins": COIN_MIX[tier],
                "valuableBands": VALUABLE_BANDS[tier],
                "items": ITEM_TABLE[tier],
                "rarity": RARITY[tier],
            }
        )
    return levels


def build_loot_table() -> dict:
    return {
        "version": 1,
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": {
            "name": "DeathSaves loot table",
            "method": (
                "House table calibrated to the A5E SRD Treasure by Level and "
                "Random Treasure Tables, cross-checked against Pathfinder 2e's "
                "Treasure by Encounter and Pathfinder 1e's Treasure Values per "
                "Encounter. No closed 5e DMG tables are reproduced."
            ),
            "references": [
                TREASURE_BY_LEVEL_SOURCE,
                {
                    "name": "Pathfinder 2e GM Core / Treasure Vault",
                    "section": "Treasure by Level; Treasure by Encounter",
                    "license": "ORC",
                    "url": "https://2e.aonprd.com/Rules.aspx?ID=581",
                },
                {
                    "name": "Pathfinder 1e Core Rulebook",
                    "section": "Placing Treasure (Tables 12-4, 12-5)",
                    "license": "OGL-1.0a",
                    "url": "https://aonprd.com/Rules.aspx?ID=254",
                },
            ],
            "attribution": TREASURE_BY_LEVEL_SOURCE["attribution"],
        },
        "calibration": {
            "partySize": 4,
            "encountersPerLevel": 6,
            "parcelShare": PARCEL_SHARE,
            "coinShare": COIN_SHARE,
            "difficultyWeight": DIFFICULTY_WEIGHT,
            "generosity": {"min": 0.5, "max": 2.0, "step": 0.25, "default": 1.0},
        },
        "parcels": {
            "purse": {
                "label": "Purse",
                "note": "Incidental treasure: pockets, a strongbox, the guard's cut.",
            },
            "hoard": {
                "label": "Hoard",
                "note": "A proper haul: about one sixth of a level's treasure.",
            },
            "boss": {
                "label": "Boss hoard",
                "note": "A lair or a milestone fight: about one third of a level.",
            },
        },
        "levels": build_levels(),
        "valuableNames": VALUABLE_NAMES,
        "carriers": CARRIERS,
    }


def number(value) -> str:
    value = float(value)
    if value.is_integer():
        return f"{value:,.0f}"
    return f"{value:,.1f}"


def whole(value) -> str:
    return f"{round(float(value)):,}"


def write_csv(loot: dict) -> Path:
    path = OUT / "loot.csv"
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(
            [
                "level",
                "tier",
                "party_wealth_gp",
                "hoard_gp",
                "boss_gp",
                "purse_gp",
                "weight_trivial",
                "weight_low",
                "weight_moderate",
                "weight_high",
                "weight_deadly",
                "coin_cp",
                "coin_sp",
                "coin_gp",
                "coin_pp",
                "hoard_consumable_chance",
                "hoard_permanent_chance",
                "boss_consumable_chance",
                "boss_permanent_chance",
                "purse_consumable_chance",
                "purse_permanent_chance",
                "consumable_common",
                "consumable_uncommon",
                "consumable_rare",
                "consumable_very_rare",
                "consumable_legendary",
                "permanent_common",
                "permanent_uncommon",
                "permanent_rare",
                "permanent_very_rare",
                "permanent_legendary",
            ]
        )
        weights = loot["calibration"]["difficultyWeight"]
        for row in loot["levels"]:
            hoard = row["hoardValue"]
            coins = row["coins"]
            hoard_items = row["items"]["hoard"]
            boss_items = row["items"]["boss"]
            purse_items = row["items"]["purse"]
            rarity = row["rarity"]
            writer.writerow(
                [
                    row["level"],
                    row["tier"],
                    row["partyWealth"],
                    round(hoard, 1),
                    round(hoard * 1.5, 1),
                    round(hoard * 0.45, 1),
                    weights["trivial"],
                    weights["low"],
                    weights["moderate"],
                    weights["high"],
                    weights["deadly"],
                    coins["cp"],
                    coins["sp"],
                    coins["gp"],
                    coins["pp"],
                    hoard_items["consumableChance"],
                    hoard_items["permanentChance"],
                    boss_items["consumableChance"],
                    boss_items["permanentChance"],
                    purse_items["consumableChance"],
                    purse_items["permanentChance"],
                    rarity["consumable"]["common"],
                    rarity["consumable"]["uncommon"],
                    rarity["consumable"]["rare"],
                    rarity["consumable"]["veryRare"],
                    rarity["consumable"]["legendary"],
                    rarity["permanent"]["common"],
                    rarity["permanent"]["uncommon"],
                    rarity["permanent"]["rare"],
                    rarity["permanent"]["veryRare"],
                    rarity["permanent"]["legendary"],
                ]
            )
    return path


def write_table_partial(loot: dict) -> Path:
    path = PARTIALS / "loot-table.html"
    rows = []
    for row in loot["levels"]:
        hoard = row["hoardValue"]
        rows.append(
            "      <tr>"
            f"<td>{row['level']}</td>"
            f"<td>{number(row['partyWealth'])}</td>"
            f"<td>{whole(hoard)}</td>"
            f"<td>{whole(hoard * 1.5)}</td>"
            f"<td>{whole(hoard * 0.45)}</td>"
            "</tr>"
        )
    path.write_text("\n".join(rows) + "\n", encoding="utf-8")
    return path


def build_item_index() -> list[dict]:
    path = OPEN5E / "magicitems.json"
    items = json.loads(path.read_text())
    keep = {"key", "name", "doc", "rarity", "rarityRank", "category", "attunement"}
    compact = []
    for item in items:
        if item.get("rarity") == "Artifact":
            continue
        entry = {key: item.get(key) for key in keep}
        entry["attunement"] = bool(entry.get("attunement"))
        compact.append(entry)
    compact.sort(key=lambda entry: (entry["doc"], entry["rarityRank"], entry["name"]))
    return compact


def main() -> None:
    loot = build_loot_table()
    loot_path = OUT / "loot.json"
    loot_path.write_text(json.dumps(loot, indent=2) + "\n")

    index = build_item_index()
    index_path = OPEN5E / "loot-items.json"
    index_path.write_text(json.dumps(index, separators=(",", ":")) + "\n")

    csv_path = write_csv(loot)
    partial_path = write_table_partial(loot)

    print(f"wrote {loot_path.relative_to(ROOT)} ({loot_path.stat().st_size:,} bytes)")
    print(f"wrote {index_path.relative_to(ROOT)} ({index_path.stat().st_size:,} bytes, {len(index)} items)")
    print(f"wrote {csv_path.relative_to(ROOT)} ({csv_path.stat().st_size:,} bytes)")
    print(f"wrote {partial_path.relative_to(ROOT)} ({partial_path.stat().st_size:,} bytes)")

    print("\nCalibration check (party of 4, standard generosity):")
    print("  Lvl  Party wealth   Hoard      Boss       Purse")
    for row in loot["levels"]:
        print(
            f"  {row['level']:>2}  {row['partyWealth']:>11,}  "
            f"{row['hoardValue']:>8,.1f}  {row['hoardValue']*1.5:>9,.1f}  "
            f"{row['hoardValue']*PARCEL_SHARE['purse']:>8,.1f}"
        )


if __name__ == "__main__":
    main()
