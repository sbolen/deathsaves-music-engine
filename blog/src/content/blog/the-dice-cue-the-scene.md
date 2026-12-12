---
title: The dice cue the scene
description: A signed Avrae alias now lets the combat tracker fire DeathSaves scenes and stingers in the Discord bot.
pubDate: 2026-12-10 12:05
category: Table
draft: false
scene: eberron
sceneTitle: Eberron
---

The fight is already in Avrae. The sound is somewhere else.

A lot of DMs run initiative in Avrae. It knows the round, whose turn it is, who is bloodied, and which condition landed. The scene is a browser tab or a slash command. The moment a DM wants a soundscape or stinger to hit is the moment their hands are on the initiative tracker, which is exactly when switching surfaces costs the most.

The bridge is the fix: a signed Avrae alias emits a message the DeathSaves bot can verify, and the bot turns it into the same scene and stinger calls it already runs.

## What the alias does

The commands are small:

| Avrae command | What it does |
|---|---|
| `!ds scene eberron` | Join the caller's voice channel and crossfade to a scene. |
| `!ds stinger nat20` | Fire a one-shot over the current bed. |
| `!ds sync` | Read Avrae's combat state and fire the cues the fight just earned. |
| `!ds stop` | Stop playback and leave the voice channel. |

The bot still has its slash commands. The alias is the path for a DM who is already inside Avrae and does not want to leave the combat channel to change the bed.

## Setup

If you already have the bot in the server, the setup is four steps.

1. Run `/avrae setup` in Discord. It prints the alias with the DeathSaves bot ID already filled in.
2. In Avrae, as a member with the **Dragonspeaker** or **Server Aliaser** role, paste the simple alias:

   ```text
   !servalias ds echo <@BOT_ID> ds1 {{signature()}} %*%
   ```

   Replace `BOT_ID` with the number from `/avrae setup`. The `echo` prefix is deliberate: Avrae sends a command, and the bot accepts the display-name prefix that `echo` adds.
3. Give the DM who runs sound **Manage Server** or a role named `DJ` or `Deathsaves DJ`.
4. Join a voice channel, then run `!ds ping` and `!ds scene combat`. The bot finds the caller's voice channel from the signature's author ID.

The full alias adds `!ds sync`. It is longer because it reads `combat()` and returns a compact state packet. The copy-paste version is in [`discord-bot/AVRAE.md`](https://github.com/sbolen/deathsaves-music-engine/blob/main/discord-bot/AVRAE.md).

## What `!ds sync` reads

The alias sends one compact packet:

```json
{"r":3,"c":"Goblin 2","m":[["Aria",18,24,"","",[]],["Goblin 2",4,7,"humanoid","Goblin",["Prone"]]]}
```

The bot compares it with the previous packet and fires at most one stinger and one scene change:

| Change | Stinger | Scene |
|---|---|---|
| First sync, ordinary fight | `roll_for_initiative` | `combat` or a creature-type bed |
| First sync, supernatural boss with 100+ HP | `boss_reveal` | `boss_lair` |
| Boss crosses half HP | `villain_phase` | `boss_phase` |
| Player drops to 0 HP | `failed_death_save` | — |
| Monster drops to 0 HP | `finishing_blow` | — |
| Healing | `healing` | — |
| New condition | `afflicted` | — |
| All monsters down | `triumph` | `triumph` |
| All players down | `tpk` | `grief` |

Creature type chooses the bed. Undead goes to `shadowfell`, fiends to `nine_hells`, dragons to `boss_lair`, aberrations to `astral_sea`, constructs to `forge_hall`, fey to `feywild`, giants to `mountain_pass`, celestials to `mount_celestia`, and elementals to `elemental_fire`. Ordinary humanoids, beasts, monstrosities, oozes, and plants stay on `combat`.

<figure>
  <img src="/blog/images/avrae/order-of-battle.jpg" alt="The table runner showing the current turn, round, initiative order, hit points, and conditions for a goblin fight" width="1600" height="1000" decoding="async">
  <figcaption>The combat state in the runner: current turn, round, initiative order, HP, and conditions. The alias packs the same facts into one Discord message so the bot can compare packets.</figcaption>
</figure>

The alias caps the packet at 20 combatants so it fits one Discord message. Run `!ds sync` in the same channel as Avrae's combat. If `combat()` is empty, the alias crossfades to `tension` instead.

## What I tested

I ran the bridge in the Death Saves server. The log for a scene change from `combat` to `eberron` says `from: combat`, `fadeSeconds: 5`. A `nat20` stinger delivered 2.4 seconds of audio. The first sync in a fight returned `stinger:roll_for_initiative,scene:combat`; a later sync with no changed state returned `no-change`.

That is one table and two guilds. It is not a load test, and it is not a reliability claim.

## The limits I left in

`!ds sync` is manual. Avrae aliases cannot advance Avrae's turn pointer, so the DM still runs `!i next` and then `!ds sync` at the moments that matter: fight start, a death, a boss phase, the end. Running it after every turn is more noise than it is worth.

The bridge uses Discord's limited Message Content intent. Discord strips content from bot-authored messages, and Avrae's output is a bot message. The bot processes only the allowlisted Avrae bot; every other message is ignored. Under 100 servers the limited intent works without review. At 100+ servers it needs Discord's approval.

Boss detection is a heuristic: a supernatural creature with at least 100 maximum HP. A dragon qualifies; a goblin boss does not. The packet stops at 20 combatants. Stems stay a site feature because Discord carries one stereo stream.

The bot is still in its tester build. There is no public invite, App Directory listing, or signup — all of that is coming soon.

## Testers wanted

If you're a DM and running games on Discord with Avrae and want to give the DeathSaves bot a try, reach out on [Discord](https://discord.gg/MER576Vy8D) or [Bluesky](https://bsky.app/profile/deathsaves.rip). I'd love to have you in the first group of testers!
