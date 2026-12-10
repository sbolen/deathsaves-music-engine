# Discord bot — tester guide (M5)

The goal of M5 is ten friendly DMs running the bot in their own servers, then
Discord App Verification and a public listing. This guide is for the first
cohort of two to five. The canonical backlog entry is in `BACKLOG.md`.

## Recruitment blurb

> I built a free Discord bot for tabletop ambience: `/scene dungeon` joins your
> voice channel and loops for the whole session, and `/stinger nat20` fires when
> the dice do. Every sound is synthesized, so there are no samples and nothing
> for Content ID to match. I am looking for two to five DMs to run it in a real
> session this month and tell me what breaks. No account, no paid tier, and it
> stores only the server's last scene and volume. Reply or DM me if you want an
> invite.

## What a tester needs

- A Discord server where they can invite bots and manage a voice channel.
- A voice channel the bot can join. It needs **View Channel**, **Connect**, and
  **Speak**. No Administrator permission.
- A table that will talk over ambience for a whole session.

## Invite the bot

The maintainer creates the invite from the Discord Developer Portal with the
`bot` and `applications.commands` scopes and the three voice permissions above.
Do not use an Administrator invite. _[Invite link to be added.]_

Once the bot is in the server, join a voice channel and run `/scene dungeon`.
The bot joins the channel, loops the scene, and replies with a confirmation.

## Commands to try

| Command | What to check |
|---|---|
| `/scene dungeon` | Bot joins, audio starts, confirmation names the scene. |
| `/scene tavern` | The first scene crossfades into the second, no hard cut. |
| `/stinger nat20` | The stinger fires over the bed; the bed dips slightly. |
| `/volume 60` | The bed gets quieter; a stinger still comes through. |
| `/now` | Shows the scene, elapsed time, and volume. |
| `/stop` | Audio stops and the bot leaves. |
| `/avrae setup` | Prints the signed alias and the bridge status. |
| `/avrae test` | Fires a stinger through the same path as the bridge. |
| `/help` | Lists the commands and the site link. |

Autocomplete should narrow as you type: scene names, descriptions, categories,
stinger names, and events all match.

If the server also uses Avrae, install the alias from `AVRAE.md` and try
`!ds scene combat`, `!ds stinger nat20`, and `!ds sync` at the start of a fight.
The DM needs Manage Server or a `DJ` role; a rejected command reacts with ❌ and
logs the reason.

## The six-hour session

The most useful test is a real session, not a five-minute check:

1. Start one scene at the top of the session and leave it running.
2. Change scenes at least twice during the night.
3. Fire a handful of stingers at real table moments.
4. Let the channel empty for more than five minutes once; the bot should leave.
5. Note any dropouts, clicks, or moments where the loop point is audible.
6. After the session, tell us roughly how long it ran and what the bot did.

The maintainer will also run a six-hour synthetic soak on the host. The two
tests cover different halves: the soak proves decode/mix/encode and memory, the
live session proves the gateway and voice transport.

## Known limitations

- No filter sweep on crossfades yet; the fade itself matches the site.
- No stems, per-listener mixes, recording, or campaign sync.
- One scene change every 3 seconds and one stinger per second, per server.
- The bot leaves an empty channel after five minutes.
- A host restart resumes the last scene only if a human is still in the channel.
- The DeathSaves.rip name is reserved; do not present the bot as your own app.

## Feedback we need

1. Did the scene loop disappear over a long session, or did you hear a seam?
2. Were the crossfades too slow, too fast, or right?
3. Was a stinger loud enough over the bed?
4. Did the bot ever leave, reconnect, or go silent unexpectedly?
5. What did you reach for that the bot did not have?

## Bug report template

```
When:
Server size / channel bitrate:
Command:
Expected:
Actual:
Did it recover (next command, reconnect)?
Anything in the last few log lines? (Do not paste the bot token.)
```

Open an issue at <https://github.com/sbolen/deathsaves-music-engine/issues> or
post in the support server once its invite is posted. Until then, the issue
tracker is the support channel.

## Privacy

The bot stores only a server ID, the last voice channel, the last scene, the
server volume, and the optional Avrae bridge setting/channel. It requests the
limited Message Content intent so it can read Avrae's bot-authored bridge
output; it processes only the allowlisted Avrae bot, does not store message
text, and never records voice audio. See
<https://deathsaves.rip/bot/privacy>.
