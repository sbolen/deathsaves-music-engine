# DeathSaves Discord bot

Slash-command ambience for a tabletop voice channel. Plays the 77 scenes and
60 stingers from `deathsaves.rip` with the same crossfade policy as the site.

Status: **M4 trial build** — scene playback, crossfade, stingers, per-guild
volume, startup preflight, readiness health, metrics, rate limits, reconnect
supervision, a pinned container image, a soak harness, the signed Avrae bridge,
and player-safe `/recap` + `/loot` posts from share links. Filter sweeps, stems,
campaign sync, and public listing (M5) are not implemented; the current backlog
is in `../BACKLOG.md`.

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
| `/recap <share link>` | Post the player-safe recap from a DeathSaves share link. Add `private:true` to keep it ephemeral. |
| `/loot <share link>` | Post the claimed loot from a DeathSaves share link. |
| `/avrae setup` | Show the Avrae alias, bridge state, and channel. |
| `/avrae status` | Show bridge state, Avrae bot IDs, and DJ roles. |
| `/avrae mode on\|off` | Enable or disable the Avrae bridge. |
| `/avrae channel [channel]` | Restrict bridge commands to one text channel. |
| `/avrae test` | Fire a test stinger through the bridge path. |
| `/help` | Command list and a link to the site. |

Rate limits: one scene change per 3 seconds per server, one stinger per second
per server and per user. A blocked command replies ephemerally.

## Avrae bridge

Avrae can drive scenes and stingers without the DM leaving Avrae:

```text
!ds scene combat
!ds stinger nat20
!ds sync
!ds stop
```

The setup is a signed message bridge:

- Add `GuildMessages` and the limited `MessageContent` intent. Discord strips
  content from bot-authored messages, even when they mention the bot, so the
  bridge cannot work without it. The handler ignores every author except the
  allowlisted Avrae bot. Under 100 servers the limited flag works without
  review; at 100+ it needs Discord's approval.
- An Avrae server alias emits `<@BOT_ID> ds1 <signature> <command>`. The bot
  verifies the signature with `api.avrae.io/bot/signature/verify`, checks the
  guild, channel, age, replay ID, and invoking member, then runs the existing
  mixer.
- Signature verification is what separates a real alias invocation from
  `!echo`, which any member can use to write arbitrary text.
- Bridge commands require Manage Server or a `DJ` / `Deathsaves DJ` role.
  Change the role names with `AVRAE_DJ_ROLES`.
- `!ds sync` consumes a compact Avrae combat packet and fires deltas: combat
  start, boss phase, player down, monster down, healing, conditions, victory,
  and TPK. See `AVRAE.md` for the alias and the packet.

The bot is still slash-command-first for its own controls. The bridge is
optional and disabled per guild with `/avrae mode off`.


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
- SQLite (`node:sqlite`) stores the last scene/channel, the guild volume, and
  the Avrae bridge setting/channel. On restart the bot rejoins a non-empty
  channel and resumes.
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
npm test               # 46 unit tests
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
| `AVRAE_BOT_IDS` | no | `261302296103747584` |
| `AVRAE_BRIDGE_CHANNEL_ID` | no | any channel |
| `AVRAE_SIGNATURE_MAX_AGE_MS` | no | `60000` |
| `AVRAE_DJ_ROLES` | no | `DJ,Deathsaves DJ` |
| `AVRAE_VERIFY_URL` | no | `https://api.avrae.io/bot/signature/verify` |

## Known gaps

- Filter sweep hints are logged but not applied; the crossfade itself matches
  the site.
- `/volume` is the bed level; stingers are mixed separately so a quiet bed
  does not hide a crit.
- No stems, per-listener mixes, recording, or campaign sync.
- `!ds sync` is manual. Avrae aliases cannot advance Avrae's turn pointer, so
  the DM still runs `!i next` and then `!ds sync`. Zero-command automation would
  mean parsing Avrae's roll and combat embeds, which is a separate mode; it is
  not part of this build.
- No public listing yet: M5 needs testers, a support server, and Discord App
  Verification. The privacy policy and terms are live at
  <https://deathsaves.rip/bot/privacy> and <https://deathsaves.rip/bot/terms>;
  the tester and verification checklists are in `TESTERS.md` and
  `VERIFICATION.md`.
- The soak covers the audio path, not the gateway/UDP path; run it beside a
  real listening session.
