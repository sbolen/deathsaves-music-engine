# Discord App Verification — checklist

Verification is what turns the trial bot into a public listing. Discord
generally expects it once a bot reaches 100 servers; the trial can run below
that. Do not submit until the items below are true. This is the detailed
checklist for the M5 and pre-launch items in `BACKLOG.md`.

## Required public links

| Item | Status | Notes |
|---|---|---|
| Privacy policy URL | **live** | <https://deathsaves.rip/bot/privacy> |
| Terms of service URL | **live** | <https://deathsaves.rip/bot/terms> |
| Support server or support URL | open | GitHub issues today; a support server before the public listing. |

The two pages are built from `site/bot/privacy.html` and
`site/bot/terms.html`, with the Markdown in `PRIVACY.md` and `TERMS.md` as the
readable mirror. Keep the copy in sync; update the effective date when the
material terms change. A clean `/bot/privacy` and `/bot/terms` resolve through
Cloudflare Pages' pretty URLs.

## Bot profile

- [ ] Name, short description, and long description match the real product.
- [ ] Avatar and banner use the project's own assets, not third-party art.
- [ ] Command list is accurate: `/scene`, `/stinger`, `/volume`, `/now`,
      `/stop`, `/avrae`, `/help`.
- [ ] Intents are accurate: `Guilds`, `GuildVoiceStates`, `GuildMessages`, and
      the limited `MessageContent`. The last is required because Discord strips
      bot-authored content; request approval for it during verification at
      100+ servers. `GuildMembers` and presence stay off.
- [ ] The bot processes only messages authored by the allowlisted Avrae bot,
      verifies Avrae's signature, and does not store message text.
- [ ] The bot does not record, transcribe, or retain voice audio.
- [ ] Rate limits are in place (scene 1/3 s per server; stinger 1/s per server
      and per user).
- [ ] A data-retention statement exists (`PRIVACY.md`).
- [ ] The owner has 2FA enabled on the Discord account and the team.
- [ ] The application is not monetized in v1.

## Support server setup

- [ ] Create a dedicated server for the bot, separate from any personal server.
- [ ] Add `#welcome` (what the bot is and how to invite it), `#support`
      (questions), `#bug-reports` (the template from `TESTERS.md`), and
      `#changelog`.
- [ ] Create a permanent invite with no expiry and link it in `PRIVACY.md`,
      `TERMS.md`, `TESTERS.md`, and the application.
- [ ] Pin the privacy policy, terms, and the current command list in `#welcome`.
- [ ] Add a moderator or a second admin so the server does not depend on one
      account.

## Operational readiness

- [ ] A pinned image is published and the host runs it.
- [ ] `/health` is monitored and alerts on a sustained 503.
- [ ] The six-hour soak passed with no errors and a stable RSS curve.
- [ ] One host-migration drill is recorded in `RUNBOOK.md`.
- [ ] Nightly SQLite snapshots exist and one is stored off the host.
- [ ] The support server has a welcome channel and a bug-report channel.
- [ ] A rollback image tag is known.

## Application fields (draft)

**Short description:** Procedural tabletop ambience and stingers for your voice
channel. Loops for hours, no samples, no Content ID claims.

**Long description:** DeathSaves.rip plays loop-safe fantasy ambience inside
Discord. A DM runs `/scene dungeon`, the table talks over it for three hours,
and `/stinger nat20` lands when the dice do. An optional signed Avrae bridge
adds `!ds scene` and `!ds stinger` from inside Avrae. Every sound is synthesized
from oscillators and noise, so streams and recordings are not exposed to
Content ID claims. The bot stores only a server ID, the last channel, the last
scene, the server volume, and the Avrae bridge setting. It never records voice.
It requests the limited Message Content intent so it can read Avrae's
bot-authored bridge output; it processes only the allowlisted Avrae bot and
does not store message text. Commands: `/scene`, `/stinger`, `/volume`, `/now`,
`/stop`, `/avrae`, `/help`.

**Command list:** the seven commands above, with one-line descriptions.

**Privacy policy:** https://deathsaves.rip/bot/privacy

**Terms of service:** https://deathsaves.rip/bot/terms

**Support:** https://github.com/sbolen/deathsaves-music-engine/issues (support
server invite to be added before the public listing)

## Do not

- Do not claim user counts, reviews, benchmarks, or endorsements the project
  does not have.
- Do not add a privileged intent to make a feature easier; the current design
  does not need one.
- Do not submit with placeholder links.

## References

- Discord Developer Terms of Service
- Discord Community Guidelines
- Discord App Verification requirements in the Developer Portal

Last updated: 8 December 2026
