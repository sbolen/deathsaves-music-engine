# DeathSaves Discord bot — design sketch

Status: **design sketched, trial host chosen**. Backlog entry:
`TOOLKIT-ROADMAP.md` → *Later — Discord bot*. Hosting and capacity:
`HOSTING.md`.

Trial: 2–5 testers on a RackNerd 4 GB in Chicago. Single process, in-memory
state, no sharding, no Redis.

## Thesis

DMs already run games inside Discord. The site's audio is the product; the bot
puts it in the room the table is already in, with no second screen and no
browser tab to remember. License-clean and loop-safe are the reasons a DM can
stream a whole session without a Content ID risk.

Success looks like: a DM types `/scene dungeon`, the bot joins the voice
channel, and the table talks over it for three hours. A crit gets
`/stinger nat20` without anyone leaving Discord.

This is the first distribution surface that is not the website. It should feel
like the same instrument, not a separate product.

## Scope — v1

One public bot. Slash commands only. Voice playback. No message content intent.

| Command | Behavior |
|---|---|
| `/scene <name>` | Join the caller's voice channel and play a scene, or crossfade to it. Autocomplete over all 46 scenes. |
| `/stop` | Stop playback and leave the channel. |
| `/stinger <name>` | Fire a one-shot over the bed. Autocomplete by event and name. |
| `/now` | Ephemeral reply: scene, transition state, volume, uptime. |
| `/volume <0-100>` | Per-guild bed level, applied in the mixer. |
| `/help` | Command list and a link to the site. |

Out of scope for v1: stems, per-listener mixes, recording, transcription,
YouTube or music requests, playlists, saved campaigns, a web dashboard, DMs
(voice does not work there), and per-user volume.

## Audio architecture

```
deathsaves.rip/audio (Pages/R2)
        │  download once per node, cache on disk
        ▼
   MP3 → ffmpeg decode → 48 kHz stereo PCM (60 s loop)
                              │
                 ┌────────────┴────────────┐
                 │ per-guild mixer          │
                 │   deck A ─┐              │
                 │   deck B ─┼ equal-power  │
                 │ stinger ──┘ crossfade    │
                 └────────────┬────────────┘
                              ▼
                    Opus 96 kbps stereo
                              ▼
                 @discordjs/voice → Discord UDP
```

### Decode once, loop in memory

The engine already renders a loop-safe file: it generates `length + 6 s` and
folds the tail over the head. In WAV that is sample-exact. MP3 adds encoder
delay and padding, so looping the MP3 file is where a seam would appear.

The bot should decode each scene **once per node** to a 48 kHz stereo PCM ring
and loop the ring. That removes the MP3 seam and the per-guild `ffmpeg`
process. A 60 s stereo scene is about 11.5 MB of 16-bit PCM; all 46 scenes is
about 530 MB, so keep an LRU of the 6–10 hot scenes per node.

A single `ffmpeg -stream_loop -1` per guild is acceptable for a 1–10 user
deployment, but it does not scale and it reintroduces the seam risk. Prefer the
shared ring from the start.

### Crossfades

Port `transitionPolicy()` and `equalPowerCurves()` from `site/app.js` rather
than inventing a second feel:

- fade 1.2–10 s, defaulting by intensity jump and `transition.fade_seconds`
- equal-power curves (cosine/sine), 64 steps
- distant-scene detection from pitch-class overlap and root delta
- optional filter sweep hint

The site's transition token becomes a per-guild token so a fast
`/scene` → `/scene` does not leave two fades running.

### Stingers

Decode the 49 stinger files at boot (each is 2–5 s, ~150 KB MP3). Mix one-shot
over the bed at 0.95, matching the site. The site does not duck the bed; the
bot can dip it 2–3 dB for the stinger duration, but A/B it before committing —
the stingers already have a 0.6 s fade-out.

Retriggering should be allowed, with a per-guild rate limit of about one
stinger per second.

### Output

- 48 kHz stereo Opus. Discord channels default to **64 kbps** and normal
  servers can raise them to **96 kbps**; boosts raise the ceiling further. The
  bot cannot exceed the channel's setting, so 64 kbps is the safe baseline and
  96 kbps is the upper bound for an unboosted server. Both are fine for
  ambience; 96 is the sweet spot when the DM has raised the channel.
- Use native `@discordjs/opus`; `opusscript` is a CPU-heavy fallback.
- Apply `/volume` in the mixer, not through Discord's per-user volume, so the
  setting is shared by the table.

## Discord integration

- **Library:** discord.js v14, `@discordjs/voice`, `@discordjs/opus`,
  `ffmpeg-static` (or a system ffmpeg in the container).
- **Intents:** `Guilds` and `GuildVoiceStates` only. No `MessageContent`, no
  `GuildMembers`, no presence. That keeps the bot out of privileged-intent
  review until 10,000 users, which this design should never need.
- **Commands:** register globally in production; use `GUILD_ID` for instant
  registration while developing. Discord returns at most 25 autocomplete
  choices per response, so filter all 46 scenes as the user types rather than
  trying to send the whole list.
- **Voice join:** require the caller to be in a voice channel; join it with
  `selfDeaf: true`. If the bot is connected elsewhere, move to the caller's
  channel. Check Connect and Speak permissions and surface a useful ephemeral
  error, not a silent failure.
- **Lifecycle:** one player and one connection per guild. Auto-leave after
  5 minutes with no humans in the channel. `/stop` leaves immediately. If the
  process restarts, v1 does not rejoin; v2 can persist `{guildId, channelId,
  scene, volume}` and resume.
- **Reconnects:** `@discordjs/voice` handles most reconnects; add a supervisor
  that rejoins once after a disconnect, then leaves and logs.
- **Rate limits:** queue or debounce scene changes per guild. Voice state
  updates are rate-limited and thrashing them disconnects people.

## State

- In memory: `Map<guildId, { channelId, scene, volume, decks, startedAt }>`.
- Optional SQLite for per-guild defaults and restart resume. No Postgres.
- Multi-node needs a guild → node map with consistent hashing, or a small
  Redis. Do not let two nodes join the same guild.
- Store only guild, channel, and scene IDs. No user data. Publish a privacy
  policy and a retention window (7–30 days of logs) before going public.

## Catalog

Read the deployed `manifest.json` at boot — the same contract the site uses.
Do not duplicate the 46 scene names or 49 stinger names in bot code.

- Scene: `name`, `description`, `category`, `game_state`, `intensity`,
  `transition`, `mix`.
- Stinger: `name`, `category`, `event`, `description`, `duration_seconds`,
  `file_mp3`.

The audio base URL is configurable (`AUDIO_BASE_URL`, default
`https://deathsaves.rip/audio/`) so the bot can move to R2 or a bundle without
a code change. `site/audio/` and `dist/` are generated and gitignored; the bot
fetches from the deployed site.

## Proposed layout

```
discord-bot/
  DESIGN.md
  HOSTING.md
  package.json
  tsconfig.json
  Dockerfile
  src/
    index.ts              # gateway client, command registration, health
    config.ts             # env, audio base URL, defaults
    commands/
      scene.ts
      stinger.ts
      stop.ts
      now.ts
      volume.ts
      help.ts
    audio/
      catalog.ts          # manifest load, lookup, autocomplete
      decode.ts           # ffmpeg → PCM, LRU cache
      transition.ts       # port of site/app.js transitionPolicy
      mixer.ts            # decks, equal-power fade, stinger layer, ducking
      encoder.ts          # Opus frames into @discordjs/voice
    guild/
      session.ts          # per-guild join/leave, player supervisor, timers
  test/
    transition.test.ts
    mixer.test.ts
    catalog.test.ts
```

## Stack decisions

| Decision | Choice | Why |
|---|---|---|
| Runtime | Node 22 + TypeScript | discord.js and voice are Node-native; one language |
| Bot library | discord.js v14 | Stable slash-command and voice support |
| Audio | Shared PCM ring + native Opus | No per-guild ffmpeg, no MP3 seam, scales |
| Catalog | Site manifest | One source of truth; no duplicated scene list |
| Crossfade | Port `site/app.js` policy | The bot should sound like the site |
| State | In memory, SQLite optional | No database until multi-node |
| Hosting | See `HOSTING.md` | VPS or Fly; not Workers |
| License | MIT bot code, CC0 audio | Matches the project split |

## Failure modes

- **No ffmpeg / decoder failure:** fail at boot with a clear error, not
  mid-session. Decode a known scene as a startup check.
- **Channel deleted or bot kicked:** tear down the session and clear the map.
- **Voice disconnect:** one automatic rejoin, then leave and log.
- **Memory pressure:** cap the PCM LRU and reject new scenes with an ephemeral
  message instead of OOM-killing the process.
- **Rapid commands:** per-guild transition token; the last `/scene` wins.
- **Empty channel:** leave after the idle timeout, even if a scene is playing.

## Observability

- Structured logs: guild ID (hashed in public logs), scene, transition,
  stinger, errors.
- `/health` HTTP endpoint for the host's uptime check.
- Metrics: active guilds, active streams, CPU, RSS, decode cache hit rate,
  reconnects, stinger rate.
- Alert on gateway disconnect > 1 minute, voice error rate, and RSS > 80% of
  the container limit.

## Safety and abuse

- Slash commands only; the bot never reads message content.
- Rate limit per guild and per user (scene change ~1 per 3 s, stinger ~1 per
  second).
- Check channel permissions before joining.
- Optional DJ role in v2; v1 trusts anyone who can speak in the channel.
- No recording, no transcription, no audio retention.
- Token only in environment variables.
- Public bot needs a privacy policy, terms, a support server, and Discord App
  Verification at 100 guilds.

## Licensing

- Bot code: MIT, matching the project.
- Audio: CC0 1.0, already true.
- Do not use the DeathSaves.rip name or wordmark as a Discord app name without
  the same reservation the project applies elsewhere.
- Follow the Discord Developer Terms and Policy. No monetization in v1.

## Milestones

| Milestone | Work | Estimate |
|---|---|---|
| M0 | This design + hosting decision | done |
| M1 | Bot skeleton, `/scene`, join, loop one scene, `/stop` | 1–2 days |
| M2 | Catalog autocomplete, two-deck crossfade, `/now` | 2–3 days |
| M3 | `/stinger`, `/volume`, rate limits | 1–2 days |
| M4 | Docker, health, logs, deploy, 6-hour soak test | 1–2 days |
| M5 | 10 friendly DMs, fixes, verification, public listing | ongoing |

Roughly 1–2 weeks part-time to M4. The slash commands are a day; the mixer and
the soak test are the real work.

## Open questions

- One public bot, or a private bot per community? (Start public, one bot.)
- Bundle the audio in the image, or fetch from the site? (Fetch first; bundle
  only if egress or cold-start latency says so.)
- Require a DJ role? (v2; v1 trusts the voice channel.)
- Resume playback after a restart? (v2, with SQLite.)
- Add `/scene random` and `/scene list`? (Cheap; decide after M2.)
- Cloudflare Containers vs a VPS? (`HOSTING.md` recommends VPS/Fly on cost;
  verify UDP egress before choosing Containers.)

## Non-goals

- Stems or per-listener stem mixing. Discord carries one stereo stream.
- Recording, transcription, or logging voice audio.
- YouTube, Spotify, or a general music bot.
- Syncing campaign state with the site (possible later, separate design).
- A web dashboard or mobile app.
