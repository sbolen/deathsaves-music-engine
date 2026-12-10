# Discord bot runbook — M4

This is the host-side runbook for the trial bot. It covers first deploy,
updates, the health and metrics endpoints, the six-hour soak, the host-migration
drill, backups, and rollback. The product shape lives in `DESIGN.md`; capacity
and provider choices live in `HOSTING.md`.

## What M4 adds

- **Startup preflight** — ffmpeg, a writable data volume, and one real scene
  decode must pass before the gateway logs in. A broken host fails at boot.
- **Readiness health** — `GET /health` returns 503 until the catalog, preflight,
  and gateway are all up, then 200. `GET /metrics` is a Prometheus scrape.
- **Structured logs** — JSON lines, guild and channel IDs hashed by default.
- **Rate limits** — one scene change per 3 s per guild, one stinger per second
  per guild and per user.
- **Voice reconnect supervisor** — one clean rejoin after a disconnect, then
  leave and log.
- **Pinned image** — GitHub Actions builds, smokes, and publishes
  `ghcr.io/sbolen/deathsaves-discord-bot` on every push that touches the bot.
- **Deploy script** — backs up the database, pulls, recreates, waits for health,
  and rolls back on failure.
- **Soak harness** — `npm run soak` exercises decode, the two-deck mixer, the
  stinger layer, and Opus encoding without a Discord token.

## Prerequisites

- A Linux host with Docker and the Compose plugin (see `HOSTING.md`; the trial
  target is the 6 GB RackNerd in Chicago).
- A Discord application and bot token, with the bot invited to the test
  servers. It needs **View Channel**, **Connect**, and **Speak** in the voice
  channel. The bot requests `Guilds`, `GuildVoiceStates`, `GuildMessages`, and
  the limited `MessageContent` intent. Avrae's bridge output is bot-authored
  and Discord strips bot content without it. Enable the limited intent on the
  app (under 100 servers); at 100+ it needs Discord approval.
- If the app flag is not enabled, the gateway closes with `4014`. Check
  `GET /applications/@me` (`GATEWAY_MESSAGE_CONTENT_LIMITED`, bit 19).
- Outbound HTTPS to `deathsaves.rip` (audio), Discord, and
  `api.avrae.io` (signature verification), plus Discord voice UDP egress.
  Do not block UDP.
- `DISCORD_TOKEN` and `DISCORD_APP_ID` in `.env`. Never commit `.env`.
- Access to the GHCR image. If the package is private, log in once with a token
  that has `read:packages`; a public package needs no login:
  `echo "$GHCR_TOKEN" | docker login ghcr.io -u sbolen --password-stdin`.

## First deploy

```bash
# On the host
git clone https://github.com/sbolen/deathsaves-music-engine.git
cd deathsaves-music-engine/discord-bot
cp .env.example .env
$EDITOR .env            # token, app id, and the dev guild IDs
docker compose pull     # or: docker compose up -d --build (first local build)
./deploy.sh
```

`deploy.sh` backs up the current database when a container already exists,
pulls the image, recreates the container, and waits up to 120 s for
`healthy`. If it never gets there, it prints the recent logs and retags the
previous image.

Watch the boot:

```bash
docker compose logs -f --tail=200 bot
```

You want, in order:

1. `catalog loaded` with the scene and stinger counts
2. `preflight ok` with the ffmpeg version and a decoded scene
3. `health server listening`
4. `ready` with the bot tag and guild count

Then check readiness from the host:

```bash
curl -fsS http://127.0.0.1:8080/health | jq
```

`ok`, `ready`, `gateway`, and `preflight` must all be `true`. The Docker
healthcheck uses the same endpoint; `docker compose ps` should say `healthy`.

Smoke the voice path in a test server:

```
/scene dungeon
/stinger nat20
/now
/volume 70
/avrae test
/avrae setup
/stop
```

For the Avrae bridge, run `/avrae setup`, install the server alias in Avrae as
a Dragonspeaker, then try `!ds stinger nat20` and `!ds scene combat` from
Avrae. Watch the logs for `avrae bridge command`; a rejection logs
`avrae bridge rejected` with the reason. `!ds sync` needs the combat alias in
`AVRAE.md`.

Invite the bot with the `applications.commands` and `bot` scopes. Global
commands can take a while to appear; set `GUILD_ID` or `GUILD_IDS` during the
trial for instant registration.

## Health and metrics

| Endpoint | Meaning |
|---|---|
| `/health` | Readiness. 200 only when the gateway is connected and preflight passed; 503 with `{ok:false}` otherwise. |
| `/ready` | Alias for `/health`. |
| `/metrics` | Prometheus text: readiness, gateway, guilds, sessions, uptime, RSS, heap, catalog counts, cache entries, and command/stinger/decode/reconnect/Avrae bridge counters. |

The compose file binds `127.0.0.1:8080`, so the endpoints are not public. Point
the host's uptime monitor at `http://127.0.0.1:8080/health` or put an
authenticated reverse proxy in front. Scrape `/metrics` with the same monitor
or a local Prometheus agent.

Useful gauges during a soak:

```bash
watch -n 5 'curl -s http://127.0.0.1:8080/metrics | grep -E "rss_bytes|sessions|scene_changes|decode_"'
```

## Logs

Logs are one JSON object per line. Guild and channel IDs are SHA-256 hashed to
10 hex characters by default so a pasted log does not identify a DM's server.
Set `LOG_HASH_IDS=false` only for private debugging. `LOG_LEVEL=debug` adds
per-request health lines.

Docker rotates the log at 10 MB × 5 files (configured in `docker-compose.yml`).
Follow it with:

```bash
docker compose logs -f --tail=200 bot
```

## The six-hour soak

The soak does not need a Discord token. It loads the deployed manifest, decodes
three real scenes and the natural-20 stinger, then consumes the mixer at the
real 50 frames/second pace, encoding Opus as it goes. It changes scenes every
90 s and fires a stinger every 5 min, and samples memory every minute.

Run the full soak on the trial host:

```bash
cd deathsaves-music-engine/discord-bot
SOAK_SECONDS=21600 SOAK_MAX_RSS_MB=1024 npm run soak
```

Or run it inside the published image, which carries the script and ffmpeg:

```bash
docker run --rm \
  -e SOAK_SECONDS=21600 \
  -e SOAK_MAX_RSS_MB=1024 \
  ghcr.io/sbolen/deathsaves-discord-bot:latest \
  node scripts/soak.mjs
```

At the same time, keep a real voice session open in a test server and listen
for dropouts. The soak proves the decode/mix/encode path and memory; only a
listening session proves the gateway and UDP path.

Pass criteria:

- `errors` is 0 and `ok` is true in the summary.
- `frameRatio` is at least 0.98 in realtime mode (timer drift, not audio loss).
- `maxRssMb` stays under the ceiling and the last sample is near the first
  after warmup. A steady climb across six hours is a leak, even below the
  ceiling.
- `/health` stays 200 and `/metrics` shows `deathsaves_bot_ready 1`
  throughout.
- No reconnect storm in the logs; one disconnect that recovers is fine.

CI runs a 300-second fast-mode smoke of the same harness in the image. The six
hours are a host check, not a CI check.

## Updates and planned cutover

CI publishes two tags for every push that touches the bot:

- `ghcr.io/sbolen/deathsaves-discord-bot:sha-<short-sha>`
- `ghcr.io/sbolen/deathsaves-discord-bot:latest` on `main`

Deploy a pinned build:

```bash
BOT_IMAGE=ghcr.io/sbolen/deathsaves-discord-bot:sha-abc1234 ./deploy.sh
```

A cutover drops audio for roughly 2–10 seconds: Discord allows one voice
connection per guild per bot, so the old process must leave before the new one
can join. Do it between sessions, and prefer a pinned `sha-` tag over `latest`
so a rollback is exact.

## Host-migration drill

Run this once before launch. The goal is to prove the bot is a replaceable
container, not a pet.

1. Provision the second host (Docker + Compose, SSH only).
2. Copy `.env` from the password manager, not from shell history.
3. On the old host, take a fresh snapshot with `./backup.sh` and copy the newest
   `backups/bot-*.sqlite` to the new host.
4. Stop the old container **before** starting the new one:
   `docker compose stop bot` on the old host.
5. On the new host, create the container and volume, copy the snapshot in, then
   start it:
   ```bash
   docker compose create bot
   docker compose cp ./backups/bot-<stamp>.sqlite bot:/app/data/bot.sqlite
   docker compose start bot
   ```
   Watch for `preflight ok` and `ready`.
6. In a test server, run `/now` and confirm the persisted scene and volume.
   Start a scene and listen.
7. Move the uptime monitor, then decommission the old host.
8. Record the date, the measured audio gap, and anything that needed manual
   steps in this file.

If a guild was mid-scene, the saved row restores it only when the channel still
has a human in it. Empty channels are skipped by design.

## Backups and restore

State lives in the `bot-data` named volume. `./backup.sh` runs `VACUUM INTO`
inside the running container, which writes a consistent snapshot without
stopping playback, then copies it to `./backups` on the host. Both copies are
pruned after 14 days.

```bash
# Nightly at 04:15 on the host
15 4 * * * cd /srv/deathsaves-bot && ./backup.sh >> backup.log 2>&1
```

Restore:

```bash
docker compose stop bot
docker compose cp ./backups/bot-2026-12-08T04-15-00-000Z.sqlite bot:/app/data/bot.sqlite
docker compose start bot
```

`docker compose cp` needs the container to exist; run `docker compose create
bot` first if it was removed. Copy one snapshot off the host (R2/S3 or another
machine) before launch. The database is small; losing the host should cost a
`/scene`, not the table state.

## Rollback

`deploy.sh` retags the previous image and recreates the container when the new
one never becomes healthy. To roll back manually:

```bash
BOT_IMAGE=ghcr.io/sbolen/deathsaves-discord-bot:sha-<previous> ./deploy.sh
```

To stop the bot without deleting state:

```bash
docker compose stop bot
```

## Troubleshooting

| Symptom | Check |
|---|---|
| `ffmpeg is not runnable` at boot | The image installs ffmpeg; a bare-metal run needs `FFMPEG_PATH`. |
| `manifest 404` | `AUDIO_BASE_URL` must end at the directory that holds `manifest.json`. |
| `/health` stays 503 | `gateway` or `preflight` is false in the JSON; read the boot logs. |
| `Invalid token` | `DISCORD_TOKEN` in `.env`; recreate the container after editing. |
| Bot joins but is silent | Connect/Speak permissions, channel bitrate, UDP egress, and `docker stats` for CPU. |
| `EADDRINUSE` on 8080 | Another process owns the health port; change `PORT` and the compose mapping. |
| Crash loop | `docker compose logs --tail=200 bot`; the process exits on a fatal preflight or login error by design. |
| Scene changes feel ignored | The 3 s per-guild rate limit; `/now` confirms the current scene. |
| Stinger is quiet | `/volume` is the bed level; stingers mix separately at full level. |
| `!ds` does nothing | Check `/avrae status`; the bridge may be off, the channel restricted, the member missing a DJ role, or the alias not installed. Set `LOG_LEVEL=debug` and look for `avrae bridge candidate unparsed`; `contentLength: 0` means the app lacks the limited Message Content intent. |
| Gateway closes with `4014` | The app flag for `MessageContent` is off; enable the limited intent or remove the intent from the code. |
| `!ds` gets ❌ | Read `avrae bridge rejected` in the logs; common reasons are `bad-signature`, `no-voice`, `unknown-scene`, and `rate-limited`. |
| Signature verification fails | The host needs HTTPS to `api.avrae.io`; check DNS and the clock. |

## Before a public listing

The privacy policy and terms are live at
<https://deathsaves.rip/bot/privacy> and <https://deathsaves.rip/bot/terms>.
M5 still needs a support server, 2–5 then 10 DMs, and Discord App Verification
at 100 guilds. The tester and verification checklists live in `TESTERS.md` and
`VERIFICATION.md`; `PRIVACY.md` and `TERMS.md` mirror the published pages.
