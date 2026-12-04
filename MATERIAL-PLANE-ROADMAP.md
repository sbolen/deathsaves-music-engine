# Material Plane scene roadmap

Status: the first focused batch is built; the rest of this file is the backlog
for future Material Plane expansions.

Scene keys are snake_case and must stay unique in `deathsaves/scenes.py`.
All Material Plane scenes use `category="material"` so the site files them under
the **Material Plane** filter.

## Built — first batch

| Scene | Key | Use at the table | Sonic palette |
|---|---|---|---|
| Market Square | `marketplace` | Social hub, shopping, city arrival | Plucked strings, wood, cart creaks, footsteps, bright hum |
| Temple | `temple` | Ritual, refuge, aftermath | Choral swells, ritual bells, candle crackle, long stone reverb |
| Ancient Forest | `forest` | Travel, exploration, hidden paths | Bird calls, insects, branch creaks, low green drone |
| Open Sea | `open_sea` | Voyage, crossing, isolation | Tidal swells, hull creaks, rigging, gull cries, deep sub |
| Ruined City | `ruins` | Exploration, history, dread | Wind through broken stone, dust, distant bells, stone impacts |
| Mountain Pass | `mountain_pass` | Travel, exposure, high places | Thin wind, rockfall, stone bells, cold open air |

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

### Settlements and civic spaces

- [ ] **Village** — `village`
  - Use: home base, downtime, pastoral rest.
  - Palette: animals, windmill, hearth, distant bell.
  - Engine fit: `stomp`/`wood` pulse, `pluck` or `chime` figures.
- [ ] **Dwarven Forge Hall** — `forge_hall`
  - Use: mountain halls, craft, industry.
  - Palette: hammers, anvil, deep chant, stone.
  - Engine fit: `forge` pulse plus `iron`/`stone` timbres and low chant-like drone.
- [ ] **Elven Grove** — `elven_grove`
  - Use: elven settlement, ceremony, refuge.
  - Palette: harps, wind chimes, forest air, soft voices.
  - Engine fit: `choir` or `strings` figures, `woodland` pulse, high chimes.
- [ ] **Noble Manor** — `manor`
  - Use: intrigue, dinner, infiltration.
  - Palette: fire, clock, distant strings, footsteps, heavy doors.
  - Engine fit: `clockwork`/`stomp` pulse, low `strings`; dry reverb.
- [ ] **Monastery** — `monastery`
  - Use: training, refuge, quiet revelation.
  - Palette: chanting, bells, mountain wind, stone.
  - Engine fit: `choir` figures, `ritual` pulse, cold stone reverb.
- [ ] **Mine** — `mine`
  - Use: excavation, collapse, underground travel.
  - Palette: picks, creaking timber, deep echoes, distant water.
  - Engine fit: `forge`/`quake` pulse, `stone` bells, tight low band.
- [ ] **Sewers** — `sewers`
  - Use: infiltration, pursuit, city underside.
  - Palette: water drips, tunnels, distant rats, filtered street bleed.
  - Engine fit: `tide`/`whisper` pulse, `bone` or `stone` impacts; wet reverb.
- [ ] **Battlefield Aftermath** — `battlefield`
  - Use: the quiet after a fight, not active combat.
  - Palette: wind, crows, distant thunder, low drone, settling debris.
  - Engine fit: `whisper`/`gust` pulse with `raven` events; no war drums.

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
   `category="material"`.
2. Reuse existing pulses/timbres where possible; add a new pulse only when the
   place has a genuinely distinct rhythm.
3. Add a character test to `tests/test_constraints.py` and include the scene in
   the loop-safe render list.
4. Run `.venv/bin/python -m unittest discover -v`.
5. Run `make site` and preview at `http://localhost:8000/`.
6. Get owner approval before commit/push/deploy.
