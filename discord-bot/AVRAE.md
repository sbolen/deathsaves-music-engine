# Avrae bridge

The DeathSaves bot can be driven from Avrae with a small signed alias. The DM
stays in Avrae, and the bot turns combat state into scenes and stingers.

This is a **mention bridge**, not a privileged message reader. Avrae aliases are
sandboxed: they cannot make HTTP requests, call another bot, or advance Avrae's
turn pointer. They can emit text, read `combat()` and `character()`, and
generate a signed `signature()`. That is enough.

## How it works

```
!ds scene combat
        │  Avrae server alias
        ▼
<@DEATHSAVES_BOT_ID> ds1 <signature> scene combat
        │
        ▼
DeathSaves bot
  verify signature at api.avrae.io
  check guild, channel, age, replay ID
  check Manage Server or DJ role
  find the caller's voice channel
  run the existing scene/stinger mixer
```

Discord strips content from bot-authored messages, even when they mention the
bot. Avrae's bridge output is bot-authored, so the bot requests the limited
**Message Content** intent (`GATEWAY_MESSAGE_CONTENT_LIMITED`) in addition to
`GuildMessages`. It processes only messages authored by the allowlisted Avrae
bot, and ignores every other author immediately. Message text is not stored.

Under 100 servers the limited flag works without review. At 100+ servers the
privileged intent needs Discord's approval as part of App Verification.

The signature check matters because Avrae's `!echo` lets any member emit
arbitrary text. A message that merely looks like the bridge is rejected; only a
real alias invocation produces a valid signature.

## Setup

1. Invite Avrae and the DeathSaves bot to the server.
2. Run `/avrae setup` in the server. It prints the alias with the correct bot
   ID, plus the current bridge channel.
3. In Avrae, as a member with the **Dragonspeaker** or **Server Aliaser** role,
   paste the alias. If `ds` is already taken, rename it and use that name for
   the commands below. The simple version supports the remote controls:

   ```text
   !servalias ds echo <@DEATHSAVES_BOT_ID> ds1 {{signature()}} %*%
   ```

   The full version adds `!ds sync`. Replace `DEATHSAVES_BOT_ID` with the
   number from `/avrae setup`:

   ```text
   !servalias ds <drac2>
   args = &ARGS&
   if args and args[0].lower() == "sync":
       c = combat()
       if not c:
           return "echo <@DEATHSAVES_BOT_ID> ds1 " + signature() + " scene tension"
       rows = []
       for cb in c.combatants[:20]:
           rows.append([cb.name, int(cb.hp or 0), int(cb.max_hp or 0), cb.creature_type or "", cb.monster_name or "", [e.name for e in cb.effects]])
       payload = dump_json({"r": c.round_num, "c": c.current.name if c.current else "", "m": rows})
       return "echo <@DEATHSAVES_BOT_ID> ds1 " + signature() + " sync " + payload
   joined = " ".join(args)
   return "echo <@DEATHSAVES_BOT_ID> ds1 " + signature() + " " + joined
   </drac2>
   ```

   The alias returns an `echo` command because Avrae sends a returned command,
   not a bare string. The `echo` prefix (`Stephen:`) is accepted by the bot.

4. Give the DM who runs sound either **Manage Server** or a role named `DJ` or
   `Deathsaves DJ`. Change the role names with `AVRAE_DJ_ROLES`.
5. Restrict the bridge to a private DM channel if you want to keep the command
   noise out of the table channel:

   ```text
   /avrae channel #dm-sounds
   ```

6. Test it from Avrae:

   ```text
   !ds ping
   !ds stinger nat20
   !ds scene combat
   ```

## Commands

| Avrae command | Result |
|---|---|
| `!ds scene <name>` | Join the caller's voice channel and play or crossfade to a scene. |
| `!ds stinger <name>` | Fire a stinger over the current bed. |
| `!ds sync` | Read Avrae's combat state and fire the appropriate cues. |
| `!ds stop` | Stop and leave the voice channel. |
| `!ds now` | Post a short now-playing reply. |
| `!ds ping` | Confirm the bridge is alive. |

Names are the manifest keys, e.g. `combat`, `boss_lair`, `shadowfell`,
`nat20`, `failed_death_save`, `villain_phase`.

## What `!ds sync` detects

`!ds sync` sends a compact packet:

```json
{"r":3,"c":"Goblin 2","m":[["Aria",18,24,"","",[]],["Goblin 2",4,7,"humanoid","Goblin",["Prone"]]]}
```

Run `!ds sync` in the same channel as Avrae's combat. If `combat()` is empty,
the alias crossfades to the Tension scene instead of sending a packet.

The alias caps the packet at 20 combatants so it fits a Discord message. The
bot compares it with the previous packet and fires at most one stinger and one
scene change:

| Change | Stinger | Scene |
|---|---|---|
| First sync, ordinary fight | `roll_for_initiative` | `combat` or a creature-type bed |
| First sync, supernatural boss (100+ HP) | `boss_reveal` | `boss_lair` |
| Boss crosses half HP | `villain_phase` | `boss_phase` |
| Player drops to 0 HP | `failed_death_save` | — |
| Monster drops to 0 HP | `finishing_blow` | — |
| Healing | `healing` | — |
| New condition | `afflicted` | — |
| All monsters down | `triumph` | `triumph` |
| All players down | `tpk` | `grief` |
| Round resets / new combat | `roll_for_initiative` | `combat` or a creature-type bed |

Creature type chooses the bed: undead → `shadowfell`, fiend → `nine_hells`,
dragon → `boss_lair`, aberration → `astral_sea`, construct → `forge_hall`,
fey → `feywild`, giant → `mountain_pass`, celestial → `mount_celestia`,
elemental → `elemental_fire`. Ordinary humanoids, beasts, monstrosities, oozes,
and plants stay on `combat`.

`!ds sync` is manual. Avrae aliases cannot advance Avrae's turn pointer, so
`!i next` is still Avrae's job. Run `!ds sync` at meaningful moments: fight
start, a big hit, a death, a boss phase, the end. Running it after every turn
is more noise than it is worth.

## Permissions and privacy

- The bot stores only the guild's bridge on/off setting and optional bridge
  channel. It does not store message text, signatures, or user IDs.
- The signature's `author_id` is used once to check the caller's role and find
  their voice channel. It is not persisted.
- Recent invocation IDs are kept in memory for ten minutes to reject replays.
- `/avrae mode off` disables the bridge for the guild.
- The bot requests the limited `MessageContent` intent so it can read Avrae's
  output. It does not request `GuildMembers` or presence. Only allowlisted
  Avrae messages are processed; all other message content is discarded.

## Limitations

- No zero-command automation. The bridge processes signed `!ds` messages; it
  does not parse arbitrary Avrae rolls or embeds.
- No Avrae API token is required or accepted for the public bot.
- Discord carries one stereo stream, so stems remain a site/VTT feature.
- The bridge is an independent integration, not an official Avrae feature.
