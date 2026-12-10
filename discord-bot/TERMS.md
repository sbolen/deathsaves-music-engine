# DeathSaves Discord bot — terms of service

**Effective 10 December 2026.** Published at
<https://deathsaves.rip/bot/terms>.

## The service

The DeathSaves Discord bot joins a Discord voice channel and plays
procedurally generated ambience and stingers. It is free, with no paid tier and
no monetization. The bot is offered as-is, without a service-level agreement.

The optional Avrae bridge lets a signed Avrae alias trigger scenes and stingers
from `!ds` commands. It is a convenience layer, not an Avrae feature or an
official integration.

## Acceptable use

Do not use the bot to:

- break Discord's Terms of Service or Community Guidelines;
- harass, record, or monitor people without their consent;
- probe, overload, or reverse-engineer the host;
- resell the bot or present it as your own service.

Use it in servers you are allowed to add bots to. Slash commands trust anyone
who can speak in the voice channel. The Avrae bridge is narrower: it accepts
commands only from a member with Manage Server or a configured DJ role, and
only after Avrae's signature verifies.

## Rate limits and fair use

Scene changes are limited to one per 3 seconds per server. Stingers are limited
to one per second per server and per user. The bot may refuse commands that
exceed these limits. Do not attempt to evade them.

## Availability and changes

The bot may be offline for maintenance, host moves, or Discord outages. Features
and commands may change. Planned host moves drop audio for a few seconds because
Discord allows one voice connection per server per bot.

## Data

The privacy policy describes the small server-level state the bot stores and how
to delete it. See `PRIVACY.md`.

## Liability

The bot is provided "as is" and "as available", without warranties of any kind.
To the maximum extent allowed by law, the maintainer is not liable for indirect,
incidental, or consequential damages arising from use of the bot. You are
responsible for the content you play in your server and for complying with
Discord's rules.

## Termination

Access may be removed from a server that abuses the bot or the host. You can stop
using the bot at any time by removing it from the server.

## License

The bot code is MIT-licensed. The rendered audio is CC0 1.0. The DeathSaves.rip
name and wordmark are not licensed as trademarks.

## Contact

Open an issue at <https://github.com/sbolen/deathsaves-music-engine/issues>.
A support server invite will be posted there when it opens.

Last updated: 10 December 2026
