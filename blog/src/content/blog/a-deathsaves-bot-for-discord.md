---
title: "A DeathSaves bot for Discord"
description: "The scenes and stingers now run as slash commands inside a Discord voice channel. I am testing with a handful of tables first, and there is no public rollout yet."
pubDate: "2026-12-07 18:43"
category: Devlog
draft: false
scene: dungeon
sceneTitle: Dungeon
---

Most tables already have a Discord call open before the first die hits the
table. The ambience has usually been somewhere else: a browser tab, a music
bot, a playlist someone remembered to start. Switching apps to change a scene
is a small annoyance that happens at exactly the wrong moment.

So I built the thing I wanted at my own table: a DeathSaves bot that joins
the voice channel and plays the same scenes and stingers, with slash commands
instead of a second screen. It is real, it is running, and it is **not open to
the public yet**. This post is the status, the shape of the test, and the honest
list of what still is not done.

## What it does

The bot is installed in a Discord server, joins the voice channel you are in,
and plays the rendered DeathSaves audio. The commands are deliberately small:

| Command | What it does |
|---|---|
| `/scene <name>` | Join your voice channel and play a scene, or crossfade to a new one. Autocomplete covers all 78 scenes. |
| `/stinger <name>` | Fire a one-shot over the current bed. Autocomplete covers all 60 stingers by name, event, and category. |
| `/volume <0-100>` | Set the ambience bed level for the server. Stingers stay audible when the bed is turned down. |
| `/now` | Show the current scene, how long it has been playing, and the volume. |
| `/stop` | Stop playback and leave the voice channel. |

A scene change is a crossfade, not a cut. The bot uses the same transition
policy as the site: intensity jumps shorten or lengthen the fade, same-game-state
changes get a shorter blend, and distant keys get more time. The stinger layer
mixes over the bed and ducks it slightly while a hit is playing.

## Why Discord, and why not a music bot

Discord is where the table already is. The value is not that it can play audio;
plenty of bots can. The value is that the audio is the same procedural,
loop-safe, sample-free catalog as the site. There is no third-party track to
trigger a Content ID claim, no sample library, and no model. A DM can stream a
session without worrying about the audio rights of the thing underneath it.

It is also not a general music bot. It does not accept YouTube links, search
Spotify, or queue requests. It plays the DeathSaves catalog. That constraint is
the product.

<figure>
  <img src="/blog/images/discord-bot/sound-hero.jpg" alt="The DeathSaves sound hub showing the scene and stinger counts, four loop-safe stems each, and zero samples" width="1600" height="1000" decoding="async">
  <figcaption>The catalog the bot reads: the same scenes and stingers the site plays, four loop-safe stems each, synthesized from oscillators and noise with no samples and no models.</figcaption>
</figure>

## How the audio gets there

The bot reads the same `manifest.json` the site uses, so the scene list is not
duplicated in bot code. Each scene MP3 is downloaded once, decoded with ffmpeg
to 48 kHz stereo PCM, trimmed to whole 20 ms frames, and cached in memory.

One mixer runs per server. It owns two scene decks and a stinger layer, and the
Discord player consumes a single continuous PCM stream. Scene changes happen
inside that stream: the outgoing deck fades down while the incoming deck fades
up, using the site's equal-power curves. The player never stops between scenes,
so there is no silence gap to cover with a fake transition.

Stingers take the same path into a separate cache and are mixed on top of the
bed. The first fire of a stinger decodes it; later fires are instant. The bot
speaks Opus to Discord through the voice connection and keeps its state in a
small SQLite file: last scene, channel, and per-server volume.

## What I have actually run

The trial build is deployed on a small VPS in Chicago and has been tested in one
server. In that test:

- A voice join reached ready in about 100 ms.
- A new scene decoded in roughly 1.2–1.5 seconds while the previous scene kept
  playing.
- A single active stream used around 8% of one CPU and under 90 MB of memory.
- Scene crossfades, stinger playback, and `/volume` all behaved as intended.

That is one table and one stream. It is not a load test, and it is not a
reliability claim. The next step is a small group of real tables.

## What is not ready

This is the part that matters if you are reading this hoping for an invite.

- **There is no public invite link, App Directory listing, or signup.** The bot
  is installed only in servers I am actively testing.
- **One server can have one active voice connection at a time.** If two groups
  want to play at once, they need separate Discord servers. That is a Discord
  constraint, not a bug I can fade around.
- **Stems are not carried into Discord.** The bot plays one stereo mix per
  server. Per-listener stem mixing is a browser feature.
- **The optional filter sweep from the site is not applied yet.** The crossfade
  matches; the filter hint is logged but not heard.
- **No recording, transcription, campaign sync, or request queue.**
- **No public privacy policy, terms, or support process yet.** Those arrive
  before a public launch, along with Discord App Verification if the bot
  approaches 100 servers.
- **No date for a public rollout.** I am not announcing availability. I am
  announcing that testing is starting.

## The test plan

The first group is intentionally small: **2–5 tables**, each in its own server
if they might play at the same time. The goal is not growth. It is to find the
things a single test cannot: how the loop feels after an hour, whether the
stinger level sits under a DM's voice, whether a scene change lands at the
right moment in play, and what breaks when someone joins late or the bot
reconnects.

Tentative timeline, and these are targets rather than promises:

| Window | What happens |
|---|---|
| Week of December 8 | First 2–5 tables get access, one or two sessions each. Feedback on join time, loop, crossfade, stinger level, volume, and any dropouts. |
| Week of December 15 | Fix what the first sessions expose. Run a six-hour soak and a host-migration drill. No new testers during this window. |
| Late December | Decide whether the next step is a slightly wider invitation or more fixes. |
| January | If the bot holds up, start the public-readiness work: privacy policy, terms, support, and Discord App Verification if needed. |

If you are one of the tables already in the conversation, you will get a link
directly. There is no waiting list to join yet.

## What “ready” means

Ready does not mean every feature on the site. It means a DM can run a normal
session without thinking about the bot: it joins quickly, the loop disappears,
scene changes land, a crit gets a stinger, and a restart does not require
re-running everything. It also means I can explain what data it stores, who
can use it, and what happens when it fails.

Until then, the site remains the dependable way to play the scenes. The bot is
the next surface, and it is being tested one table at a time.
