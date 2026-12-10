# DeathSaves Discord bot

Slash-command ambience for a tabletop voice channel. Plays the 77 scenes and
49 stingers from `deathsaves.rip` with the same crossfade policy as the site.

Status: **M4 trial build** — scene playback, crossfade, stingers, per-guild
volume, startup preflight, readiness health, metrics, rate limits, reconnect
supervision, a pinned container image, and a soak harness. Filter sweeps,
stems, campaign sync, and public listing (M5) are not implemented; the current
backlog is in `../BACKLOG.md`.

See `RUNBOOK.md` for the host deploy, six-hour soak, migration drill, backups,
and rollback. `DESIGN.md` holds the product shape and `HOSTING.md` the capacity
plan.

## Commands

| Command | Behavior |
|---|---|
| `/scene <name>` | Join the caller's voice channel and play a scene, or crossfade to it. Autocomplete over the manifest. |
| `/stinger <name>` | Fire a one-shot over the current bed. Autocomplete by name, event, and category. |
| `/volume <0-100>` | Set the ambience bed level for the server. Stingers stay at full level. |
| `/now` | Show the current scene, elapsed time, and volume. |
| `/stop` | Stop and leave the voice channel. |
| `/help` | Command list and a link to the site. |

Rate limits: one scene change per 3 seconds per server, one stinger per second
per server and per user. A blocked command replies ephemerally.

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
- Startup preflight checks ffmpeg, the writable data volume, and one real scene
  decode before the gateway logs in. A broken host fails at boot.
- A disconnect gets one clean rejoin, then the bot leaves and logs.

## Health, metrics, and logs

```bash
curl -s http://127.0.0.1:8080/health | jq
curl -s http://127.0.0.1:8080/metrics
```

`/health` is a readiness probe: 503 until catalog, preflight, and gateway are
ready, then 200. `/metrics` is Prometheus text (guilds, sessions, RSS, cache
entries, command/stinger/decode/reconnect counters). The Docker healthcheck
uses `/health`.

Logs are JSON lines. Guild and channel IDs are hashed by default; set
`LOG_HASH_IDS=false` for private debugging.

## Local development

```bash
npm install
cp .env.example .env   # fill DISCORD_TOKEN, DISCORD_APP_ID, GUILD_ID
npm run dev
```

Checks:

```bash
npm run typecheck      # src
npm run typecheck:test # src + test
npm test               # 24 unit tests
npm run check          # all of the above
npm run build          # dist/
```

A synthetic soak exercises the decode, mixer, and Opus path without a Discord
token:

```bash
SOAK_SECONDS=120 npm run soak                 # two real-time minutes
SOAK_FAST=1 SOAK_SECONDS=300 npm run soak     # frame-count smoke
SOAK_SECONDS=21600 SOAK_MAX_RSS_MB=1024 npm run soak   # the six-hour host soak
```

## Docker and deploy

```bash
docker compose build
docker compose up -d
docker compose logs -f --tail=200
./deploy.sh            # pull, recreate, wait for health, roll back on failure
./backup.sh            # consistent SQLite snapshot into ./backups/
```

The compose file binds the health endpoint to `127.0.0.1:8080`, keeps SQLite in
the `bot-data` named volume, rotates logs at 10 MB × 5, and gives the container
30 s to stop. The image is published to GHCR by
`.github/workflows/discord-bot.yml` as
`ghcr.io/sbolen/deathsaves-discord-bot:sha-<sha>` and `:latest`.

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
| `HEALTH_HOST` | no | `0.0.0.0` |
| `LOG_LEVEL` | no | `info` |
| `LOG_HASH_IDS` | no | `true`; set `false` for raw IDs in private logs |
| `PREFLIGHT_SCENE` | no | the first catalog scene |
| `IDLE_LEAVE_MS` | no | `300000` |
| `SCENE_RATE_MS` | no | `3000` |
| `STINGER_RATE_MS` | no | `1000` |

## Known gaps

- Filter sweep hints are logged but not applied; the crossfade itself matches
  the site.
- `/volume` is the bed level; stingers are mixed separately so a quiet bed
  does not hide a crit.
- No stems, per-listener mixes, recording, or campaign sync.
- No public listing yet: M5 needs testers, a support server, and Discord App
  Verification. The privacy policy and terms are live at
  <https://deathsaves.rip/bot/privacy> and <https://deathsaves.rip/bot/terms>;
  the tester and verification checklists are in `TESTERS.md` and
  `VERIFICATION.md`.
- The soak covers the audio path, not the gateway/UDP path; run it beside a
  real listening session.
