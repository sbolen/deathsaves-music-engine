# bsky-syndicate

Announces new DeathSaves.rip blog posts on Bluesky ([@deathsaves.rip](https://bsky.app/profile/deathsaves.rip)). Runs entirely on Cloudflare — nothing on a laptop has to be awake.

The deployed RSS feed (`https://deathsaves.rip/blog/rss.xml`) is the only trigger. It lists posts that are live and not drafts, so an announced link can never 404, and no local build is involved.

## Posted format

```
Title - Description
🔗: https://deathsaves.rip/blog/slug/
```

Bluesky caps a post at 300 graphemes. A long description is trimmed at a word boundary and closed with `…`; the title and the link are always kept. The URL is emitted as a richtext link facet so it is clickable.

## How a run works

1. Cron fires (`*/30 * * * *`).
2. Fetch the RSS feed and parse `title`, `description`, `link`.
3. For each item, look up `seen:<url>` in KV.
4. Unseen items are posted oldest-first, then recorded in KV.
5. If more than three items are unseen, the run refuses and fails loudly: that only happens when state was lost, and a silent 8-post dump is worse than an error.

A URL is recorded **after** the post succeeds, so a failed post is retried on the next tick instead of being skipped.

## KV budget

The free plan allows 100,000 KV reads and 1,000 KV writes per day; the daily counters reset at 00:00 UTC. Each run reads one key per feed item, so the schedule and the feed size set the read cost. Writes are the binding limit: `meta:lastRun` is the only key a quiet blog touches, and it is refreshed at most once an hour rather than on every tick.

At a thirty-minute schedule and today's ten-item feed that is about 530 reads and 24 writes a day. At a one-minute schedule it was about 15,800 reads and 1,440 writes — over the 1,000-write cap, which makes writes fail for the rest of the UTC day. If a write fails after a post succeeds, the post is live but unrecorded and repeats on the next run, so the schedule must stay well under the cap.

## Endpoints

The Worker is reachable at `https://deathsaves-bsky-syndicate.<subdomain>.workers.dev`.

`GET /` is read-only and never publishes:

```json
{ "ok": true, "feedItems": 8, "tracked": 8, "unseen": [], "lastRun": { "at": "...", "posted": 0 } }
```

`GET /?dry=1` adds the exact text that would be posted for each unseen item. `GET /?auth=1` mints a session to prove the stored app password still works and returns the handle and DID (never a token). There is no public trigger endpoint; the schedule is the only writer.

## Configuration

| Binding | Kind | Purpose |
| --- | --- | --- |
| `STATE` | KV | `seen:<url>` per announced post, `meta:lastRun` |
| `BSKY_APP_PASSWORD` | secret | App password for `@deathsaves.rip` |
| `BSKY_HANDLE` | var | `deathsaves.rip` |
| `BSKY_PDS` | var | The account's PDS, from its DID document |
| `FEED_URL` | var | The blog RSS feed |

`BSKY_PDS` must match the `#atproto_pds` endpoint in the account's DID document (`https://plc.directory/<did>`). If the account ever migrates PDS, this value changes with it.

## Commands

```sh
# inspect
npx wrangler tail
npx wrangler secret list

# rotate the app password (prompts, or pipe a file)
npx wrangler secret put BSKY_APP_PASSWORD < /path/to/password

# seed state so existing posts are not announced
npx wrangler kv bulk put seed.json --namespace-id c229a0b713504bf18137e7923a03e8f5 --remote

# deploy
npx wrangler deploy
```

`seed.json` is an array of `{ "key": "seen:<url>", "value": "{...}" }` entries.

## Stopping it

Revoke the app password at [bsky.app/settings/app-passwords](https://bsky.app/settings/app-passwords). Every run then fails authentication and posts nothing. To remove the schedule as well, set `triggers.crons` to `[]` and deploy.

Note that cron changes take up to 15 minutes to propagate to Cloudflare's global network, and invocations are missed until propagation completes.
