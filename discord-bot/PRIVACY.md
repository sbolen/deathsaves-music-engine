# DeathSaves Discord bot — privacy policy

**Effective 10 December 2026.** Published at
<https://deathsaves.rip/bot/privacy>.

The DeathSaves Discord bot plays procedurally generated tabletop ambience in a
Discord voice channel. This policy covers the bot, not the `deathsaves.rip`
website.

## What the bot stores

The bot keeps a small amount of server-level state so a scene can resume after
a restart:

| Data | Purpose | Retention |
|---|---|---|
| Guild (server) ID | Key the row | Until overwritten or deleted |
| Voice channel ID | Rejoin the same channel | Until the next scene or `/stop` |
| Last scene name | Resume playback | Until the next scene or `/stop` |
| Guild volume | Remember `/volume` | Until changed or deleted |
| Avrae bridge on/off | Remember `/avrae mode` | Until changed or deleted |
| Avrae bridge channel | Restrict bridge commands to one channel | Until changed or deleted |
| Updated timestamp | Order the resume list | Updated on each scene change |

The bot does **not** store user IDs, usernames, message archives, voice audio,
transcripts, or listening history. Rate-limit keys live in memory only and are
not written to disk.

`/recap` and `/loot` accept a DeathSaves share link. The bot hashes the token
locally, fetches the player-safe payload from `deathsaves.rip`, posts it, and
discards the token and payload. It does not store share tokens, recap content,
or command history.

The bot requests Discord's limited **Message Content** intent. Discord strips
content from bot-authored messages, and Avrae's bridge output is bot-authored,
so the bridge cannot work without it. The bot processes only messages authored
by the allowlisted Avrae bot in the configured bridge channel; every other
message is discarded before parsing. It verifies Avrae's signature with
`api.avrae.io`, then discards the message text and signature. It does not store
message content.

Under 100 servers the limited intent works without review. At 100+ servers the
privileged intent needs Discord's approval as part of App Verification.

## Logs

The host writes structured JSON logs for operations: boot, scene changes,
stingers, errors, and voice state. Guild and channel IDs are SHA-256 hashed by
default so a shared log does not identify a server. The host rotates logs at
10 MB × 5 files. Logs are not sent to a third party.

## Where data lives

State is a SQLite file on the bot host. Audio is fetched from
`deathsaves.rip`; the request contains no user data. The bot does not sell,
rent, or share data. It does not use analytics or advertising.

## Deletion

- `/stop` clears the active session for that server.
- Removing the bot from a server stops future collection. The last session row
  may remain until it is overwritten or deleted.
- To delete a server's stored row and volume, contact the maintainer from the
  support server or open an issue at
  <https://github.com/sbolen/deathsaves-music-engine/issues>.
- Host backups are pruned after 14 days, so a deleted row disappears from
  backups within that window.

## Children

The bot is not directed at children under 13 (or the minimum age in your
country) and does not knowingly collect their data. Discord's own age rules
apply.

## Changes

Material changes will be posted in the support server and reflected in the
date below. Continuing to use the bot after a change means you accept the
updated policy.

## Contact

Open an issue at <https://github.com/sbolen/deathsaves-music-engine/issues>.
A support server invite will be posted there when it opens.

Last updated: 10 December 2026
