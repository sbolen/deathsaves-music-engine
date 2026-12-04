# Material Plane scene roadmap

Status: the first Material Plane batch and the Settlements batch are built; the
rest of this file is the backlog for future Material Plane expansions.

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

## Backlog

### Environments

- [ ] **Desert** — `desert`
  - Use: overland travel, exposure, empty horizons.
  - Palette: dry wind, sand hiss, camel bells, heat shimmer, sparse low drone.
  - Engine fit: `gust` pulse or a new `sand` variant; high air band, low reverb.
- [ ] **Swamp** — `swamp`
  - Use: marsh travel, ambush, slow dread.
  - Palette: frogs, insects, bubbles, low murk, distant lights.
  - Engine fit: `tide` or `woodland` pulse crossed with low `drone`; damp reverb.
- [ ] **Arctic** — `arctic`
  - Use: tundra travel, survival, whiteout.
  - Palette: ice cracks, wide wind, sub-bass cold, almost no movement.
  - Engine fit: `gust` plus `quake`-style ice cracks; very low air band.
- [ ] **Jungle** — `jungle`
  - Use: rainforest travel, hidden ruins, oppressive heat.
  - Palette: rain, insects, birds, distant drums, dense green air.
  - Engine fit: `woodland` pulse plus heavier rain air; faster LFOs.
- [ ] **Underdark** — `underdark`
  - Use: deep exploration, alien ecology, pressure.
  - Palette: deep sub, drips, alien chimes, distant creatures.
  - Engine fit: `dungeon`'s low bed but wider reverb and stranger bell degrees;
    must feel deeper and less human than `dungeon`.
- [ ] **Harbor** — `harbor`
  - Use: port arrival, docks, ship preparation.
  - Palette: water, gulls, bells, rope and timber, tavern bleed.
  - Engine fit: `sea` pulse with `marketplace` plucks; shorter reverb.

### Additional candidates

- [ ] **Coast / Cliffs** — `coast` — wind, surf, gulls, stone, salt.
- [ ] **Riverlands** — `riverlands` — moving water, birds, soft green drone.
- [ ] **Plains** — `plains` — wide wind, insects, distant thunder.
- [ ] **Crossroads** — `crossroads` — wind, cart creaks, distant bells, choices.
- [ ] **Prison** — `prison` — stone, iron, distant chains, damp echo.
- [ ] **Asylum** — `asylum` — clocks, whispers, distant doors, unstable tuning.
- [ ] **Canyon** — `canyon` — wind through rock, wide echoes, dry air.
- [ ] **Volcano** — `volcano` — low rumble, distant eruption, ash wind.

## Deferred / avoid for now

- **Generic graveyard or crypt** — too close to `dungeon` and `shadowfell`
  unless it has a specific hook.
- **Another fire/camp variant** — already well covered by `camp`, Elemental
  Fire, and Gehenna.
- **Ravenloft / Domains of Dread** — better as a separate Dread category than
  Material Plane.
- **Active siege or battle** — belongs in Encounters, not ambient Material
  travel.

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
