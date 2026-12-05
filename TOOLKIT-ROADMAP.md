# DeathSaves Toolkit roadmap

Status: **v2 encounter builder shipped** (local; compendium deployed). This
file records the product shape, the decisions behind it, and the next slices.

The toolkit turns DeathSaves.rip from an ambience player into a table-side D&D
console. The differentiator is not another SRD wiki; it is the link between
rules content and sound. Every monster, spell, and condition can suggest the
scene and stinger that fit it.

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Default ruleset | **SRD 5.2 (2024)**, toggle to 5.1 (2014) | Current D&D, newest SRD, both CC-BY-4.0 |
| First slice | **Compendium + search** | Proves the data pipeline and browse UX before tools |
| Data strategy | **Build-time snapshot** | Fast, offline-capable, no runtime dependency, kind to Open5e |
| Content scope | **CC-BY-4.0 documents only** | Avoid OGL 1.0a Section 15 compliance for v1 |
| Framework | **None** | Matches the existing static site; no page build step |
| Color | **OpenColor, contrast-checked** | One palette family per meaning; shades chosen per mode |

## Architecture

```
Open5e v2 API  ──▶  scripts/sync_open5e.py  ──▶  site/data/open5e/*.json
                                                        │
site/toolkit.html  + toolkit.js  + toolkit.css   ◀───────┤
site/encounter.html + encounter.js + encounter.css ◀─────┘
        │
        └──▶ site/audio/manifest.json + site/data/audio-map.json
```

- `scripts/sync_open5e.py` fetches SRD 5.2 and 5.1, normalizes each resource,
  writes one JSON file per resource, and builds `search.json`.
- The sync enforces minimum counts. An upstream regression fails the build
  instead of shipping an empty compendium.
- The API currently ignores `document__key` on `items` and `magicitems`, so the
  script filters those records itself.
- 5e conditions are not exposed by the v2 `conditions` endpoint (it contains
  A5E conditions). The script reads the `ConditionDescription` fixtures from
  the Open5e repository instead.
- The browser never calls Open5e. `site/data/open5e/manifest.json` is the
  contract; the page loads one resource file at a time.
- `site/data/audio-map.json` is hand-curated editorial data: creature type and
  environment to scenes, spell school to stinger, condition to stinger.
- `?scene=<key>` on the home page opens the player with that scene selected.
  The toolkit uses it for "Suggested audio".

### File map

| Path | Role |
|---|---|
| `scripts/sync_open5e.py` | Fetch, normalize, validate, emit JSON + search index |
| `site/toolkit.html` | Page shell, controls, legal section |
| `site/toolkit.js` | Router, filters, renderers, audio previews |
| `site/toolkit.css` | Master-detail layout and statblock styles |
| `site/encounter.html` | Encounter shell: party, search, roster, summary |
| `site/encounter.js` | XP math, URL state, statblocks, audio suggestions |
| `site/encounter.css` | Builder layout, difficulty meter, print styles |
| `site/legal.js` | Shared Sources & Licenses cards from the manifest |
| `site/data/open5e/manifest.json` | Documents, counts, licenses, filenames |
| `site/data/open5e/search.json` | One row per entry: key, type, doc, name, meta, text |
| `site/data/open5e/*.json` | One normalized array per resource |
| `site/data/audio-map.json` | Curated sound suggestions |

## Licensing

Only CC-BY-4.0 content is synced. The verbatim WotC attribution statements are
stored in the manifest and rendered in the toolkit's legal section. The SRD
content is **not** covered by the project's MIT license; see `LICENSING.md`.

Do not add OGL-only documents (Kobold Press, Monstrous Menagerie, etc.) without
implementing OGL 1.0a Section 15 notices. A5E's Adventurer's Guide, Dungeon
Delver's Guide, and Gate Pass Gazette are dual-licensed, but mixing A5E
mechanics into a 5e toolkit is a product decision, not a free addition.

Every page that uses the snapshot must render the full **Sources & Licenses**
block from `site/legal.js` and `data/open5e/manifest.json`, not a one-line
credit. The toolkit and encounter builder both do; keep it that way.

## Shipped — v1 compendium

- [x] Open5e sync with SRD 5.2 + 5.1 (3,419 entries)
- [x] Monsters, spells, magic items, equipment, rules, conditions, classes,
      species, backgrounds, feats
- [x] Client-side search over one compact index, `/` and `⌘K` shortcuts
- [x] Type chips and source filter with live counts
- [x] Deep links: `toolkit.html#/creature/srd-2024_aboleth`
- [x] Statblock, spell, item, rule, class, species, background, feat, and
      condition renderers
- [x] Markdown including tables and dice notation
- [x] Per-entry source and license badges
- [x] Curated audio suggestions with in-page previews and `?scene=` deep links
- [x] Verbatim CC-BY-4.0 attribution
- [x] Build step in `.github/workflows/deploy-pages.yml`

## Shipped — v2 encounter builder

- [x] Party size and level inputs
- [x] XP budget and difficulty for 2024 (Low / Moderate / High) and 2014
      (Easy / Medium / Hard / Deadly), clearly labeled
- [x] 2014 monster-count multiplier with the under-3 / 6+ party adjustment
- [x] Add monsters from the compendium to a local encounter
- [x] Roster with quantity controls and per-monster XP
- [x] Combined statblock view and print stylesheet
- [x] Scene and stinger recommendation from the encounter's mix
- [x] Share an encounter in the URL (no backend)
- [x] `localStorage` persistence and ruleset remapping by monster name
- [x] `Add to encounter` links from the compendium and `Full statblock` links
      back from the builder

## Next — v3 table runner

- [ ] Initiative order with dexterity tiebreak
- [ ] HP, temporary HP, and condition pips
- [ ] Round counter and lair/legendary action reminders
- [ ] Stinger hotkeys wired to the existing library
- [ ] `localStorage` persistence per encounter
- [ ] Optional service worker for offline table use

## Later — v4 integrations

- [ ] Saved encounters and homebrew (Cloudflare D1 + a small Worker)
- [ ] Optional cached proxy to Open5e for content newer than the snapshot
- [ ] Import/export for Foundry and other VTTs
- [ ] Character sheet links (public sheets only; no D&D Beyond internal APIs)

## Non-goals

- Reproducing D&D Beyond character sheets or its undocumented Maps API.
- A full rules engine. The toolkit is a reference and a table aid, not a
  rules adjudicator.
- Shipping OGL-only content without the corresponding license compliance.
