# DeathSaves Discord bot

Slash-command ambience for a tabletop voice channel. Plays the 76 scenes and
49 stingers from `deathsaves.rip` with the same crossfade policy as the site.

Status: **M3 trial build** — scene playback, crossfade, stingers, and per-guild
volume work. Filter sweeps, stems, and campaign sync are not implemented.

## Commands

| Command | Behavior |
|---|---|
| `/scene <name>` | Join the caller's voice channel and play a scene, or crossfade to it. Autocomplete over the manifest. |
| `/stinger <name>` | Fire a one-shot over the current bed. Autocomplete by name, event, and category. |
| `/volume <0-100>` | Set the ambience bed level for the server. Stingers stay at full level. |
| `/now` | Show the current scene, elapsed time, and volume. |
| `/stop` | Stop and leave the voice channel. |

## How the audio works

- The manifest (`AUDIO_BASE_URL/manifest.json`) is the catalog. Nothing is
  duplicated in code.
- Each scene MP3 is downloaded once, decoded with ffmpeg to 48 kHz stereo
  PCM, trimmed to whole 20 ms frames, and cached in memory (LRU 8).
- One `GuildMixer` per guild owns two scene decks and a stinger layer. The
  player consumes one continuous PCM stream, so scene changes never stop the
  resource. Crossfades use the site's equal-power curves and
  `transitionPolicy()` (`src/transition.ts`).
- Stingers decode into a separate cache (LRU 32) and mix over the bed at 0.95.
  The bed dips to 0.85 while a stinger is active.
- Opus encoding uses `opusscript` for portability. Swap to `@discordjs/opus`
  when per-node stream count makes the CPU cost matter.
- SQLite (`node:sqlite`) stores the last scene/channel and the guild volume.
  On restart the bot rejoins a non-empty channel and resumes.

## Local development

```bash
npm install
cp .env.example .env   # fill DISCORD_TOKEN, DISCORD_APP_ID, GUILD_ID
npm run dev
```

`npm run typecheck` and `npm run build` are the checks. `npm start` runs the
compiled build with `.env`.

## Docker

```bash
docker compose build
docker compose up -d
docker compose logs -f --tail=200
```

The compose file binds the health endpoint to `127.0.0.1:8080` and mounts
`./data` for SQLite. The container runs as the `node` user.

## Environment

| Variable | Required | Default |
|---|---|---|
| `DISCORD_TOKEN` | yes | — |
| `DISCORD_APP_ID` | yes | — |
| `GUILD_ID` | no | primary dev guild |
| `GUILD_IDS` | no | comma-separated guilds for instant commands |
| `GLOBAL_COMMANDS` | no | `false`; set `true` for global commands |
| `AUDIO_BASE_URL` | no | `https://deathsaves.rip/audio/` |
| `DATA_DIR` | no | `./data` (`/app/data` in Docker) |
| `FFMPEG_PATH` | no | `ffmpeg` |
| `PORT` | no | `8080` |
| `LOG_LEVEL` | no | `info` |
| `IDLE_LEAVE_MS` | no | `300000` |

## Known gaps

- Filter sweep hints are logged but not applied; the crossfade itself matches
  the site.
- `/volume` is the bed level; stingers are mixed separately so a quiet bed
  does not hide a crit.
- No stems, per-listener mixes, recording, or campaign sync.
