#!/usr/bin/env python3
"""Sync openly licensed 5e content from Open5e into static JSON.

The DeathSaves toolkit is a static site: no runtime API calls, no framework.
This script is the build step. It pulls SRD 5.2 (2024) and SRD 5.1 (2014) from
the Open5e v2 API, normalizes each resource, and writes compact JSON plus a
single search index into site/data/open5e/.

Only CC-BY-4.0 documents are synced. OGL-only sources are deliberately excluded
so the site only has to reproduce the Creative Commons attribution.

Usage:
    python3 scripts/sync_open5e.py
    python3 scripts/sync_open5e.py --docs srd-2024
    python3 scripts/sync_open5e.py --out /tmp/open5e --sleep 0.5
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

API = "https://api.open5e.com/v2"
FIXTURES = (
    "https://raw.githubusercontent.com/open5e/open5e-api/main/data/v2/"
    "wizards-of-the-coast/{doc}/ConditionDescription.json"
)
USER_AGENT = "DeathSavesToolkitSync/1.0 (+https://deathsaves.rip)"

SRD_52_ATTRIBUTION = (
    "This work includes material from the System Reference Document 5.2 "
    "(\u201cSRD 5.2\u201d) by Wizards of the Coast LLC, available at "
    "https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under the Creative "
    "Commons Attribution 4.0 International License, available at "
    "https://creativecommons.org/licenses/by/4.0/legalcode."
)
SRD_51_ATTRIBUTION = (
    "This work includes material taken from the System Reference Document 5.1 "
    "(\u201cSRD 5.1\u201d) by Wizards of the Coast LLC and available at "
    "https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 "
    "is licensed under the Creative Commons Attribution 4.0 International "
    "License available at https://creativecommons.org/licenses/by/4.0/legalcode."
)

DOCS = {
    "srd-2024": {
        "displayName": "5e 2024 Rules",
        "gamesystem": "5th Edition 2024",
        "license": "CC-BY-4.0",
        "attribution": SRD_52_ATTRIBUTION,
        "publisher": "Wizards of the Coast",
    },
    "srd-2014": {
        "displayName": "5e 2014 Rules",
        "gamesystem": "5th Edition 2014",
        "license": "CC-BY-4.0",
        "attribution": SRD_51_ATTRIBUTION,
        "publisher": "Wizards of the Coast",
    },
}

# Minimum expected result counts. A silent upstream regression should fail the
# build rather than ship an empty compendium.
MINIMUMS = {
    "creatures": 300,
    "spells": 300,
    "magicitems": 200,
    "items": 200,
    "classes": 12,
    "species": 5,
    "backgrounds": 1,
    "feats": 1,
    "rules": 50,
}

ACTION_ORDER = {
    "ACTION": 0,
    "BONUS_ACTION": 1,
    "REACTION": 2,
    "LEGENDARY_ACTION": 3,
    "MYTHIC_ACTION": 4,
    "LAIR_ACTION": 5,
}


# --------------------------------------------------------------------------
# HTTP


def get_json(url: str, *, sleep: float = 0.0) -> object:
    request = urllib.request.Request(
        url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"}
    )
    last_error: Exception | None = None
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                payload = json.load(response)
            if sleep:
                time.sleep(sleep)
            return payload
        except (urllib.error.URLError, TimeoutError) as error:
            last_error = error
            if attempt == 3:
                break
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"failed to fetch {url}: {last_error}")


def fetch_resource(resource: str, doc: str, *, sleep: float = 0.0) -> list[dict]:
    results: list[dict] = []
    page = 1
    while True:
        url = (
            f"{API}/{resource}/?document__key={doc}"
            f"&limit=1000&page={page}"
        )
        payload = get_json(url, sleep=sleep)
        batch = payload.get("results", []) if isinstance(payload, dict) else []
        results.extend(batch)
        if not batch or not payload.get("next"):
            break
        page += 1
        if page > 20:  # defensive: no resource is close to 20,000 entries
            raise RuntimeError(f"{resource}/{doc}: pagination did not terminate")
    return results


# --------------------------------------------------------------------------
# Normalizers


def _doc_key(record: dict) -> str:
    document = record.get("document")
    if isinstance(document, dict):
        return document.get("key", "")
    if isinstance(document, str):
        return document
    return record.get("doc", "")


def _doc_fields(record: dict, doc: str) -> dict:
    info = DOCS[doc]
    return {
        "doc": doc,
        "docName": info["displayName"],
        "license": info["license"],
        "publisher": info["publisher"],
    }


def _as_name(value) -> str:
    if isinstance(value, dict):
        return value.get("name", "") or value.get("key", "")
    if isinstance(value, str):
        return value
    return ""


def _as_names(values) -> list[str]:
    if not isinstance(values, list):
        return []
    return [name for name in (_as_name(value) for value in values) if name]


def _strip(value) -> str:
    return (value or "").strip() if isinstance(value, str) else ""


def _speed_text(record: dict) -> str:
    speed = record.get("speed_all") or record.get("speed") or {}
    if not isinstance(speed, dict):
        return ""
    unit = speed.get("unit", "feet")
    parts: list[str] = []
    walk = speed.get("walk")
    if walk:
        parts.append(f"{walk} ft.")
    for key, label in (
        ("fly", "fly"),
        ("swim", "swim"),
        ("climb", "climb"),
        ("burrow", "burrow"),
    ):
        value = speed.get(key)
        if value:
            parts.append(f"{label} {value} ft.")
    if speed.get("hover"):
        parts.append("hover")
    if not parts:
        return ""
    return ", ".join(parts) + ("" if unit == "feet" else f" ({unit})")


def _senses(record: dict) -> str:
    parts: list[str] = []
    for key, label in (
        ("darkvision_range", "Darkvision"),
        ("blindsight_range", "Blindsight"),
        ("tremorsense_range", "Tremorsense"),
        ("truesight_range", "Truesight"),
    ):
        value = record.get(key)
        if value:
            parts.append(f"{label} {value} ft.")
    passive = record.get("passive_perception")
    if passive:
        parts.append(f"Passive Perception {passive}")
    return ", ".join(parts)


def _cr_text(value) -> str:
    if value is None:
        return ""
    try:
        number = float(value)
    except (TypeError, ValueError):
        return str(value)
    if number == int(number):
        return str(int(number))
    fractions = {0.125: "1/8", 0.25: "1/4", 0.5: "1/2"}
    return fractions.get(number, str(number))


def normalize_creature(record: dict, doc: str) -> dict:
    actions = []
    for action in record.get("actions") or []:
        if not isinstance(action, dict):
            continue
        actions.append(
            {
                "name": _strip(action.get("name")),
                "desc": _strip(action.get("desc")),
                "type": action.get("action_type") or "ACTION",
                "order": action.get("order_in_statblock") or 0,
                "cost": action.get("legendary_action_cost"),
                "usage": action.get("usage_limits"),
            }
        )
    actions.sort(key=lambda item: (ACTION_ORDER.get(item["type"], 9), item["order"], item["name"]))
    traits = [
        {"name": _strip(t.get("name")), "desc": _strip(t.get("desc"))}
        for t in record.get("traits") or []
        if isinstance(t, dict)
    ]
    resist = record.get("resistances_and_immunities") or {}
    return {
        "key": record.get("key"),
        "name": _strip(record.get("name")),
        "type": "creature",
        **_doc_fields(record, doc),
        "creatureType": _as_name(record.get("type")),
        "size": _as_name(record.get("size")),
        "alignment": _strip(record.get("alignment")),
        "cr": record.get("challenge_rating"),
        "crText": _cr_text(record.get("challenge_rating")),
        "xp": record.get("experience_points"),
        "pb": record.get("proficiency_bonus"),
        "ac": record.get("armor_class"),
        "acDetail": _strip(record.get("armor_detail")),
        "hp": record.get("hit_points"),
        "hitDice": _strip(record.get("hit_dice")),
        "speed": _speed_text(record),
        "abilities": record.get("ability_scores") or {},
        "mods": record.get("modifiers") or {},
        "saves": record.get("saving_throws") or {},
        "skills": record.get("skill_bonuses") or {},
        "passivePerception": record.get("passive_perception"),
        "initiative": record.get("initiative_bonus"),
        "senses": _senses(record),
        "languages": _strip((record.get("languages") or {}).get("as_string")),
        "immunities": resist.get("damage_immunities_display") or "",
        "resistances": resist.get("damage_resistances_display") or "",
        "vulnerabilities": resist.get("damage_vulnerabilities_display") or "",
        "conditionImmunities": resist.get("condition_immunities_display") or "",
        "traits": traits,
        "actions": actions,
        "environments": _as_names(record.get("environments")),
        "creaturesets": _as_names(record.get("creaturesets")),
        "illustration": record.get("illustration") or None,
    }


def normalize_spell(record: dict, doc: str) -> dict:
    classes = [c.get("name", "") for c in record.get("classes") or [] if isinstance(c, dict)]
    return {
        "key": record.get("key"),
        "name": _strip(record.get("name")),
        "type": "spell",
        **_doc_fields(record, doc),
        "level": record.get("level"),
        "school": _as_name(record.get("school")),
        "classes": [c for c in classes if c],
        "castingTime": _strip(record.get("casting_time")),
        "range": _strip(record.get("range_text")),
        "duration": _strip(record.get("duration")),
        "concentration": bool(record.get("concentration")),
        "ritual": bool(record.get("ritual")),
        "verbal": bool(record.get("verbal")),
        "somatic": bool(record.get("somatic")),
        "material": bool(record.get("material")),
        "materialText": _strip(record.get("material_specified")),
        "targetType": _strip(record.get("target_type")),
        "savingThrow": _strip(record.get("saving_throw_ability")),
        "attackRoll": bool(record.get("attack_roll")),
        "damageRoll": _strip(record.get("damage_roll")),
        "damageTypes": _as_names(record.get("damage_types")),
        "desc": _strip(record.get("desc")),
        "higherLevel": _strip(record.get("higher_level")),
        "castingOptions": [
            {
                "type": option.get("type"),
                "damage": option.get("damage_roll"),
                "desc": _strip(option.get("desc")),
            }
            for option in record.get("casting_options") or []
            if isinstance(option, dict) and option.get("type") != "default"
        ],
    }


def normalize_magic_item(record: dict, doc: str) -> dict:
    rarity = record.get("rarity")
    return {
        "key": record.get("key"),
        "name": _strip(record.get("name")),
        "type": "magicitem",
        **_doc_fields(record, doc),
        "category": _as_name(record.get("category")),
        "rarity": _as_name(rarity),
        "rarityRank": rarity.get("rank") if isinstance(rarity, dict) else None,
        "attunement": bool(record.get("requires_attunement")),
        "attunementDetail": _strip(record.get("attunement_detail")),
        "desc": _strip(record.get("desc")),
        "weight": _strip(str(record.get("weight") or "")),
        "cost": _strip(str(record.get("cost") or "")),
    }


def normalize_item(record: dict, doc: str) -> dict:
    return {
        "key": record.get("key"),
        "name": _strip(record.get("name")),
        "type": "item",
        **_doc_fields(record, doc),
        "category": _as_name(record.get("category")),
        "size": _as_name(record.get("size")),
        "desc": _strip(record.get("desc")),
        "weight": _strip(str(record.get("weight") or "")),
        "weightUnit": record.get("weight_unit") or "lb",
        "cost": _strip(str(record.get("cost") or "")),
        "weapon": record.get("weapon") or None,
        "armor": record.get("armor") or None,
    }


def normalize_class(record: dict, doc: str) -> dict:
    features = []
    for feature in record.get("features") or []:
        if not isinstance(feature, dict):
            continue
        levels = [
            entry.get("level")
            for entry in feature.get("gained_at") or []
            if isinstance(entry, dict) and entry.get("level") is not None
        ]
        features.append(
            {
                "key": feature.get("key"),
                "name": _strip(feature.get("name")),
                "desc": _strip(feature.get("desc")),
                "level": min(levels) if levels else None,
                "featureType": feature.get("feature_type"),
            }
        )
    features.sort(key=lambda item: (item["level"] if item["level"] is not None else 99, item["name"]))
    subclass_of = record.get("subclass_of")
    return {
        "key": record.get("key"),
        "name": _strip(record.get("name")),
        "type": "class",
        **_doc_fields(record, doc),
        "hitDice": _strip(record.get("hit_dice")),
        "hitPoints": record.get("hit_points") or {},
        "savingThrows": _as_names(record.get("saving_throws")),
        "primaryAbilities": _as_names(record.get("primary_abilities")),
        "casterType": record.get("caster_type") or "",
        "subclassOf": _as_name(subclass_of) if subclass_of else "",
        "desc": _strip(record.get("desc")),
        "features": features,
    }


def normalize_species(record: dict, doc: str) -> dict:
    traits = [
        {
            "name": _strip(trait.get("name")),
            "desc": _strip(trait.get("desc")),
            "order": trait.get("order") or 0,
        }
        for trait in record.get("traits") or []
        if isinstance(trait, dict)
    ]
    traits.sort(key=lambda item: (item["order"], item["name"]))
    return {
        "key": record.get("key"),
        "name": _strip(record.get("name")),
        "type": "species",
        **_doc_fields(record, doc),
        "isSubspecies": bool(record.get("is_subspecies")),
        "traits": traits,
    }


def normalize_background(record: dict, doc: str) -> dict:
    return {
        "key": record.get("key"),
        "name": _strip(record.get("name")),
        "type": "background",
        **_doc_fields(record, doc),
        "desc": _strip(record.get("desc")),
        "benefits": [
            {
                "name": _strip(benefit.get("name")),
                "desc": _strip(benefit.get("desc")),
                "type": benefit.get("type") or "",
            }
            for benefit in record.get("benefits") or []
            if isinstance(benefit, dict)
        ],
    }


def normalize_feat(record: dict, doc: str) -> dict:
    return {
        "key": record.get("key"),
        "name": _strip(record.get("name")),
        "type": "feat",
        **_doc_fields(record, doc),
        "featType": _strip(record.get("type")),
        "prerequisite": _strip(record.get("prerequisite")),
        "desc": _strip(record.get("desc")),
        "benefits": [
            _strip(benefit.get("desc"))
            for benefit in record.get("benefits") or []
            if isinstance(benefit, dict)
        ],
    }


def normalize_rule(record: dict, doc: str) -> dict:
    return {
        "key": record.get("key"),
        "name": _strip(record.get("name")),
        "type": "rule",
        **_doc_fields(record, doc),
        "ruleset": record.get("ruleset") or "",
        "index": record.get("index") or 0,
        "desc": _strip(record.get("desc")),
    }


def fetch_conditions(doc: str, *, sleep: float = 0.0) -> list[dict]:
    url = FIXTURES.format(doc=doc)
    try:
        payload = get_json(url, sleep=sleep)
    except RuntimeError:
        print(f"  conditions: no fixture for {doc}, skipping", file=sys.stderr)
        return []
    conditions = []
    for entry in payload if isinstance(payload, list) else []:
        fields = entry.get("fields") or {}
        describes = _strip(fields.get("describes"))
        if not describes:
            continue
        conditions.append(
            {
                "key": entry.get("pk"),
                "name": describes.replace("-", " ").title(),
                "type": "condition",
                **_doc_fields({}, doc),
                "desc": _strip(fields.get("desc")),
                "conditionType": describes,
            }
        )
    conditions.sort(key=lambda item: item["name"])
    return conditions


NORMALIZERS = {
    "creatures": normalize_creature,
    "spells": normalize_spell,
    "magicitems": normalize_magic_item,
    "items": normalize_item,
    "classes": normalize_class,
    "species": normalize_species,
    "backgrounds": normalize_background,
    "feats": normalize_feat,
    "rules": normalize_rule,
}


# --------------------------------------------------------------------------
# Search


def search_text(entry: dict) -> str:
    kind = entry["type"]
    parts = [entry.get("name", ""), kind]
    if kind == "creature":
        parts.extend(
            [
                entry.get("creatureType", ""),
                entry.get("size", ""),
                f"cr {entry.get('crText', '')}",
                " ".join(entry.get("environments") or []),
                " ".join(trait.get("name", "") for trait in entry.get("traits") or []),
            ]
        )
    elif kind == "spell":
        parts.extend(
            [
                entry.get("school", ""),
                f"level {entry.get('level', '')}",
                " ".join(entry.get("classes") or []),
                entry.get("castingTime", ""),
            ]
        )
    elif kind == "magicitem":
        parts.extend([entry.get("category", ""), entry.get("rarity", ""), "magic item"])
    elif kind == "item":
        parts.extend([entry.get("category", ""), "equipment"])
    elif kind == "class":
        parts.extend([entry.get("subclassOf", ""), "class"])
    elif kind == "rule":
        parts.append(entry.get("ruleset", ""))
    elif kind == "condition":
        parts.append("condition")
    return " ".join(part for part in parts if part).lower()


def search_meta(entry: dict) -> str:
    kind = entry["type"]
    if kind == "creature":
        parts = [entry.get("size", ""), entry.get("creatureType", "")]
        meta = " ".join(part for part in parts if part)
        if entry.get("crText"):
            meta = f"{meta} · CR {entry['crText']}".strip()
        return meta
    if kind == "spell":
        level = entry.get("level")
        school = entry.get("school", "")
        if level in (0, "0"):
            return f"{school} cantrip".strip()
        return f"Level {level} {school}".strip()
    if kind == "magicitem":
        meta = f"{entry.get('rarity', '')} {entry.get('category', '')}".strip()
        if entry.get("attunement"):
            meta = f"{meta} · attunement".strip()
        return meta
    if kind == "item":
        return entry.get("category", "") or "Equipment"
    if kind == "class":
        return f"Subclass of {entry['subclassOf']}" if entry.get("subclassOf") else "Class"
    if kind == "feat":
        return f"{entry.get('featType', '')} feat".strip()
    if kind == "rule":
        ruleset = entry.get("ruleset") or ""
        label = ruleset.split("_", 1)[-1].replace("-", " ").strip()
        return label.title() if label else "Rule"
    return kind.title()


def build_search(entries_by_type: dict[str, list[dict]]) -> dict:
    rows = []
    for kind, entries in entries_by_type.items():
        for entry in entries:
            rows.append(
                {
                    "key": entry["key"],
                    "type": entry["type"],
                    "doc": entry["doc"],
                    "name": entry["name"],
                    "meta": search_meta(entry),
                    "text": search_text(entry),
                }
            )
    rows.sort(key=lambda row: (row["name"].lower(), row["type"], row["key"]))
    return {"generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "entries": rows}


def runner_creature(creature: dict) -> dict:
    """Trim a creature to the fields the Table Runner reads.

    The runner needs initiative, HP, condition immunities, audio hints, and the
    legendary/lair markers -- not the full statblock text. This index keeps the
    runner off the 1.3 MB creature snapshot.
    """
    mods = creature.get("mods") or {}
    abilities = creature.get("abilities") or {}
    dex = mods.get("dexterity")
    if dex is None:
        score = abilities.get("dexterity")
        dex = (int(score) - 10) // 2 if score is not None else 0
    actions = creature.get("actions") or []
    legendary = [
        action.get("name")
        for action in actions
        if action.get("type") == "LEGENDARY_ACTION" and action.get("name")
    ]
    blob = json.dumps([creature.get("traits") or [], actions]).lower()
    return {
        "key": creature.get("key"),
        "name": creature.get("name"),
        "doc": creature.get("doc"),
        "hp": creature.get("hp"),
        "dex": dex,
        "conditionImmunities": creature.get("conditionImmunities") or "",
        "creatureType": creature.get("creatureType") or "",
        "environments": creature.get("environments") or [],
        "cr": creature.get("cr"),
        "xp": creature.get("xp"),
        "legendary": legendary,
        "lair": "lair action" in blob,
    }


# --------------------------------------------------------------------------
# Main


def write_json(path: Path, payload: object) -> int:
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    path.write_text(text + "\n", encoding="utf-8")
    return len(text.encode("utf-8"))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--docs",
        default="srd-2024,srd-2014",
        help="comma-separated Open5e document keys (default: srd-2024,srd-2014)",
    )
    parser.add_argument(
        "--out",
        default=str(Path(__file__).resolve().parent.parent / "site" / "data" / "open5e"),
        help="output directory",
    )
    parser.add_argument("--sleep", type=float, default=0.15, help="seconds between API calls")
    args = parser.parse_args()

    docs = [doc.strip() for doc in args.docs.split(",") if doc.strip()]
    unknown = [doc for doc in docs if doc not in DOCS]
    if unknown:
        parser.error(f"unsupported document(s): {', '.join(unknown)}")

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    entries_by_type: dict[str, list[dict]] = {}
    counts: dict[str, dict[str, int]] = {doc: {} for doc in docs}
    sizes: dict[str, int] = {}

    for doc in docs:
        print(f"syncing {doc} ({DOCS[doc]['displayName']})", file=sys.stderr)
        for resource, normalizer in NORMALIZERS.items():
            records = fetch_resource(resource, doc, sleep=args.sleep)
            # A few endpoints (items, magicitems) currently ignore the
            # document__key filter, so enforce it here rather than trusting it.
            records = [record for record in records if _doc_key(record) == doc]
            entries = [normalizer(record, doc) for record in records if record.get("key")]
            entries.sort(key=lambda entry: entry["name"].lower())
            entries_by_type.setdefault(resource, []).extend(entries)
            counts[doc][resource] = len(entries)
            minimum = MINIMUMS.get(resource, 0)
            if len(entries) < minimum:
                raise SystemExit(
                    f"error: {doc}/{resource} returned {len(entries)} entries, "
                    f"expected at least {minimum}"
                )
            print(f"  {resource:12} {len(entries):5}", file=sys.stderr)

        conditions = fetch_conditions(doc, sleep=args.sleep)
        if len(conditions) < 5:
            raise SystemExit(
                f"error: {doc}/conditions returned {len(conditions)} entries; "
                "the ConditionDescription fixture may have moved"
            )
        entries_by_type.setdefault("conditions", []).extend(conditions)
        counts[doc]["conditions"] = len(conditions)
        print(f"  {'conditions':12} {len(conditions):5}", file=sys.stderr)

    for resource, entries in entries_by_type.items():
        entries.sort(key=lambda entry: (entry["name"].lower(), entry["key"]))
        sizes[resource] = write_json(out / f"{resource}.json", entries)

    search = build_search(entries_by_type)
    sizes["search"] = write_json(out / "search.json", search)

    runner_index = False
    if "creatures" in entries_by_type:
        runner = sorted(
            (runner_creature(creature) for creature in entries_by_type["creatures"]),
            key=lambda creature: creature["name"].lower(),
        )
        write_json(out / "creatures-runner.json", runner)
        runner_index = True

    manifest = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "generator": "scripts/sync_open5e.py",
        "source": "https://api.open5e.com/v2/",
        "sourceNote": "Data aggregated by Open5e (https://open5e.com).",
        "documents": [
            {
                "key": doc,
                **DOCS[doc],
            }
            for doc in docs
        ],
        "counts": counts,
        "files": {resource: f"{resource}.json" for resource in entries_by_type},
        "totalEntries": sum(len(entries) for entries in entries_by_type.values()),
        "bytes": sizes,
    }
    if runner_index:
        manifest["runnerIndex"] = "creatures-runner.json"
    write_json(out / "manifest.json", manifest)

    total_kb = sum(sizes.values()) / 1024
    print(
        f"wrote {manifest['totalEntries']} entries in {len(entries_by_type)} resources "
        f"to {out} ({total_kb:.0f} KiB)",
        file=sys.stderr,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
