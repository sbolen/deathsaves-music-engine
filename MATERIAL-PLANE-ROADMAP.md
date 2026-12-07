# Material Plane scene roadmap

Status: every queued Material Plane scene is built — the first batch,
Settlements, the wilderness batch, and the remaining wilds and civic spaces.
The only open items are the deferred ideas below.

Scene keys are snake_case and must stay unique in `deathsaves/scenes.py`.
Wilds, roads, and the core Material locations use `category="material"`.
Villages, halls, manors, and civic spaces use `category="settlement"` so the
site files them under the **Settlements** filter.

## Built — first batch

| Scene | Key | Use at the table | Sonic palette |
|---|---|---|---|
| Market Square | `marketplace` | Social hub, shopping, city arrival | Plucked strings, wood, cart creaks, footsteps, bright hum |
| Temple | `temple` | Ritual, refuge, aftermath | Choral swells, ritual bells, candle crackle, long stone reverb |
| Ancient Forest | `forest` | Travel, exploration, hidden paths | Bird calls, insects, branch creaks, low green drone |
| Open Sea | `open_sea` | Voyage, crossing, isolation | Tidal swells, hull creaks, rigging, gull cries, deep sub |
| Ruined City | `ruins` | Exploration, history, dread | Wind through broken stone, dust, distant bells, stone impacts |
| Mountain Pass | `mountain_pass` | Travel, exposure, high places | Thin wind, rockfall, stone bells, cold open air |

## Built — Settlements batch

These are filed under `category="settlement"` so the site gives them their own
**Settlements** filter.

| Scene | Key | Use at the table | Sonic palette |
|---|---|---|---|
| Village | `village` | Home base, downtime, pastoral rest | Sparse footsteps/carts, plucks, distant hour bell |
| Dwarven Forge Hall | `forge_hall` | Mountain halls, craft, industry | Forge hammers, iron, heat, low choral work songs |
| Elven Grove | `elven_grove` | Elven settlement, ceremony, refuge | Plucked harps, wind chimes, birdsong, bright air |
| Noble Manor | `manor` | Intrigue, dinner, infiltration | Hall clock, fire, distant strings, closed doors |
| Monastery | `monastery` | Training, refuge, quiet revelation | Low chant, single bell, mountain wind, cold stone |
| Mine | `mine` | Excavation, collapse, underground travel | Pick strikes, creaking timber, deep echoes, water |
| Sewers | `sewers` | Infiltration, pursuit, city underside | Water drips, filtered streets, dark tunnels |
| Battlefield Aftermath | `battlefield` | The quiet after a fight, not active combat | Wind, crows, distant thunder, low drone |

## Built — wilderness batch

Three Material wilds, appended together so they sit next to each other under the
**Material Plane** filter. Arctic adds the `ice` pulse (wide gust plus
crystalline cracks); desert reuses `gust` and swamp reuses `tide`.

| Scene | Key | Use at the table | Sonic palette |
|---|---|---|---|
| Desert | `desert` | Overland travel, exposure, empty horizons | Dune wind, sand hiss, sparse camel bells, low drone |
| Swamp | `swamp` | Marsh travel, ambush, slow dread | Water swells, drips, insects, low murk, damp reverb |
| Arctic | `arctic` | Tundra travel, survival, whiteout | Wide wind, cracking ice, sub-bass cold, almost no movement |

## Built — remaining locations

The rest of the queue, split by where the site files them. Eight are Material
wilds and roads; three are civic spaces under **Settlements**. Each gets its own
pulse voice built from the existing event and timbre vocabulary.

### Wilds and roads (material)

| Scene | Key | Use at the table | Sonic palette |
|---|---|---|---|
| Jungle | `jungle` | Rainforest travel, hidden ruins, heat | Rain sheets, insects, birds, a distant growl |
| Underdark | `underdark` | Deep exploration, alien ecology | Drips, crystal chimes, a distant growl, wide reverb |
| Coast | `coast` | Cliff travel, landfall, weather | Surf, gusting wind, gulls, loose stone |
| Riverlands | `riverlands` | River travel, crossings, river camps | Current, bubbles, reed birds, settling wood |
| Plains | `plains` | Grassland travel, visibility, weather | Wide wind, insects, distant thunder |
| Crossroads | `crossroads` | Meeting point, choice, ambush setup | Wind, cart, hooves, a village bell |
| Canyon | `canyon` | Tight travel, echoes, exposure | Wind, a returning whistle, loose rock, long reverb |
| Volcano | `volcano` | Hazard travel, lair approach, eruption | Rumble, ash wind, eruption, embers |

### Civic spaces (settlement)

| Scene | Key | Use at the table | Sonic palette |
|---|---|---|---|
| Harbor | `harbor` | Port arrival, docks, ship prep | Surf, hull, gulls, carts, rope, a bell |
| Prison | `prison` | Captivity, rescue, interrogation | Cell drips, chains, doors, whispers |
| Asylum | `asylum` | Investigation, horror, confinement | Clock ticks, doors, whispers, an unstable bell |

## Backlog

Nothing queued. The remaining ideas are deliberately deferred below; the
Material Plane roadmap is otherwise complete.

## Deferred / avoid for now

- **Generic graveyard or crypt** — too close to `dungeon` and `shadowfell`
  unless it has a specific hook.
- **Another fire/camp variant** — already well covered by `camp`, Elemental
  Fire, and Gehenna.
- **Ravenloft / Domains of Dread** — better as a separate Dread category than
  Material Plane.
- **Active siege or battle** — now covered by the Encounter scenes
  (`siege`, `skirmish`); keep Material ambient.

## Build checklist for each future scene

1. Add the `Scene` parameters in `deathsaves/scenes.py` with
   `category="material"` for wilds/roads or `category="settlement"` for civic
   spaces.
2. Reuse existing pulses/timbres where possible; add a new pulse only when the
   place has a genuinely distinct rhythm.
3. Add a character test to `tests/test_constraints.py` and include the scene in
   the loop-safe render list.
4. Run `.venv/bin/python -m unittest discover -v`.
5. Run `make site` and preview at `http://localhost:8000/`.
6. Get owner approval before commit/push/deploy.
