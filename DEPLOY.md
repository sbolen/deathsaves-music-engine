# Deploying DeathSaves.rip on Cloudflare Pages

> **Current live setup:** the `deathsaves` Pages project exists and
> `https://deathsaves.rip` serves the site. The apex and `www` CNAMEs point to
> `deathsaves.pages.dev`; a zone Page Rule sends `www.deathsaves.rip/*` to the
> apex with a 301. The deployment was made with Wrangler OAuth. The GitHub
> Action builds and tests, but its deploy step stays skipped until
> `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are added as GitHub
> secrets.

The site is static: `dist/` is the publish directory. It is assembled from
`site/` by `scripts/build_site.py`, which inlines the shared header and footer
partials. The audio under `site/audio/` and the SRD snapshot under
`site/data/open5e/` are generated at build time by the engine, so the repo does
not store them. The blog under `/blog/` is a separate Astro project in `blog/`;
its static output is copied into `dist/blog/` during assembly.

The repository includes `.github/workflows/deploy-pages.yml`. On a push to
`main` (or a manual run) it:

1. installs Python, ffmpeg, and Node 26.14.0;
2. installs the blog dependencies and runs `astro check`;
3. runs the engine tests;
4. builds `site/audio` with `make site`;
5. builds `site/data/open5e` with `make toolkit-data`;
6. builds `blog/dist` with `make blog`;
7. assembles `dist/` with `make html` (which copies the blog into `dist/blog/`);
8. verifies the site, audio manifests, toolkit snapshot, blog pages, and feed;
9. uploads `dist/` as a workflow artifact;
10. deploys `dist/` to Cloudflare Pages with Wrangler, when the Cloudflare
    secrets are present.

Until the secrets exist, the workflow still builds and uploads the artifact,
but skips the deploy with a warning. That keeps forks and pull requests usable.

## 0. Current DNS state

`deathsaves.rip` is already on Cloudflare nameservers
(`lily.ns.cloudflare.com`, `ben.ns.cloudflare.com`). The apex and `www` have no
A/AAAA/CNAME records yet. Adding the Pages custom domain will create the
records; do not add a manual A record first.

## 1. Create the Pages project (one time)

Dashboard: **Workers & Pages → Create → Pages → Upload assets**. Name it
`deathsaves` and set the production branch to `main`.

Or from the CLI:

```bash
npx wrangler login
npx wrangler pages project create deathsaves --production-branch=main
```

Keep the name in sync with `wrangler.toml` and the Pages project. If
`deathsaves` is already taken on `pages.dev`, use `deathsaves-rip` and update
`wrangler.toml`; the custom domain is independent of the `pages.dev` subdomain.

## 2. Create a scoped API token

Cloudflare dashboard → **My Profile → API Tokens → Create Token → Create Custom
Token**.

- Permissions: **Account → Cloudflare Pages → Edit**.
- Account resources: include the account that owns `deathsaves.rip`.
- Zone resources: not required for the deploy; the custom domain is attached
  in the Pages dashboard.

Copy the token once. Do not commit it. The account ID is on the Workers & Pages
overview page, or run `npx wrangler whoami`.

## 3. Add GitHub secrets

```bash
gh secret set CLOUDFLARE_API_TOKEN --repo sbolen/deathsaves-music-engine
gh secret set CLOUDFLARE_ACCOUNT_ID --repo sbolen/deathsaves-music-engine
```

Or use **Settings → Secrets and variables → Actions → New repository secret**.
Use the exact names `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

## 4. Deploy

Push to `main`, or run **Actions → Deploy site to Cloudflare Pages → Run
workflow**. The first deployment gets a `*.pages.dev` URL. The workflow also
uploads a `deathsaves-site` artifact you can download and inspect.

## 5. Attach the custom domain

In the Pages project: **Custom domains → Set up a custom domain →
`deathsaves.rip`**. Because the zone is already on Cloudflare, Cloudflare adds
the necessary DNS record; wait for the domain to show **Active**.

Add `www.deathsaves.rip` as a custom domain too if you want the `www` host to
work. `site/_redirects` redirects `www` to the apex. If you prefer `www` as
canonical, reverse the two hosts in that file.

If the `www` custom domain stays pending with “CNAME record not set” even
though the CNAME exists, remove the `www` Pages custom domain and create a zone
Page Rule instead: `www.deathsaves.rip/*` → `https://deathsaves.rip/$1` with a
301. That is how the current deployment handles `www`.

## 6. Verify

```bash
curl -I https://deathsaves.rip
curl -I https://deathsaves.rip/audio/manifest.json
curl -I https://deathsaves.rip/audio/dungeon/mix.mp3
```

Expect `200`, `cache-control: no-cache` for the manifest, and
`cache-control: public, max-age=3600` for audio. Then open the site: scene
playback, the four-stem mixer, and the stinger buttons should all work.

## Local fallback

```bash
npx wrangler login
make blog-install
make deploy
# equivalent to: make dist && npx wrangler pages deploy dist --branch=main
```

`make deploy` builds the audio, the SRD data, and the blog, assembles `dist/`,
then deploys it. The project name comes from `wrangler.toml`.

## Caching and updates

`site/_headers` sets audio to a one-hour browser cache and keeps the manifests
uncached. A deploy updates the manifest immediately; an already-cached audio
file can take up to an hour to refresh. Hard-refresh if you are checking a
change. If you need instant invalidation, fingerprint the audio filenames in
`scripts/build_site_audio.sh` and update the manifest paths.

Blog HTML revalidates on every request (`public, max-age=0, must-revalidate`).
Hashed stylesheets under `/blog/_astro/` are immutable for a year, and
`/blog/rss.xml` caches for an hour. A new deploy that changes the stylesheet
hash is picked up immediately because the HTML is never cached stale.

## Rollback

Pages project → **Deployments** → select a previous deployment → **Rollback**.

The blog is part of the same `dist/` artifact, so a rollback restores or
removes `/blog/` with the rest of the site. There is no separate Worker,
binding, or deploy target to revert.

## Troubleshooting

- **Project not found**: create the Pages project (step 1) or correct `name` in
  `wrangler.toml`.
- **Authentication error**: the token needs **Cloudflare Pages: Edit**, and the
  account ID must match the account that owns the project.
- **`ffmpeg: command not found`**: the GitHub workflow installs it; local
  builds need `brew install ffmpeg` (macOS) or `apt-get install ffmpeg` (Linux).
- **Blog build fails with a Node error**: the blog needs Node >= 22.23.4
  (CI uses 26.14.0) and `make blog-install` (or `npm ci --prefix blog`) before
  `make blog`. CI pins Node and installs dependencies for you.
- **`site/audio/manifest.json` missing**: run `make site`; `site/audio/` is
  generated and intentionally gitignored.
- **Custom domain stuck**: confirm the zone is active on Cloudflare and the
  Pages project is in the same account. The nameservers are already pointing at
  Cloudflare.


## Sync codes: D1

The campaign hub syncs an encrypted blob through D1. The binding is declared in
`wrangler.toml`:

```
[[d1_databases]]
binding = "DB"
database_name = "deathsaves"
database_id = "b4fe056e-9628-45ec-92e1-d22c6930c66a"
```

One-time setup (already done for the live project):

```
npx wrangler d1 create deathsaves
npx wrangler d1 execute deathsaves --remote --file schema.sql
```

The GitHub `CLOUDFLARE_API_TOKEN` needs **Pages: Edit** and **D1: Edit**; the
workflow deploys Pages with Wrangler 4 and no Workers scripts. If the D1 id
changes, update `wrangler.toml` and re-run the schema before deploying.

For local work:

```
npx wrangler d1 execute deathsaves --local --file schema.sql
npx wrangler pages dev dist --port 8788 --d1 DB=b4fe056e-9628-45ec-92e1-d22c6930c66a
```

There is no email service, no Workers Scripts deploy, and no account system.
The Pages deployment replaces the project's binding set, so the D1 binding must
stay in `wrangler.toml`.

## Saved encounters and homebrew: same database

`/api/encounters` and `/api/encounters/:id` (`functions/api/encounters/`) store
named rosters and custom monsters in `saved_encounters`, in the same database
and under the same owner id as `sync_blobs` (SHA-256 of the sync code). The
`kind` column separates `encounter` from `homebrew`; no extra migration was
needed for homebrew. Apply the migration once per environment:

```
npx wrangler d1 execute deathsaves --local  --file migrations/0003-saved-encounters.sql
npx wrangler d1 execute deathsaves --remote --file migrations/0003-saved-encounters.sql
```

- The owner id arrives in the `x-ds-owner` header, never the URL, and the code
  itself never reaches the server.
- Payloads are stored as plain JSON, unlike the encrypted campaign blob: they
  are SRD-derived or DM-written data, and the list needs no per-row decrypt.
- `GET /api/encounters` defaults to `kind=encounter`; homebrew asks for
  `?kind=homebrew`. An id that exists under another kind reads as missing.
- Writes are capped at 200 rows per owner **per kind**, and a stale
  `updatedAt` returns `409 {code:"conflict"}`.
- Deploy the migration **before** the Pages build that ships the routes, or the
  endpoints return 500 on a missing table.

The routes and the browser module are covered offline by
`node --test tests/test_encounters_api.mjs` (`make test-api`); no Wrangler or
network needed.


## Deploy speed

The 14-minute audio render only depends on the engine, and the SRD snapshot
only changes upstream. The workflow caches both:

- `site/audio` keyed by the hash of `deathsaves/**`, `dungeon_ambience.py`,
  `scripts/build_site_audio.sh`, and `requirements.txt`;
- `site/data/open5e` keyed by `scripts/sync_open5e.py` plus the ISO week, so
  the snapshot refreshes weekly.

A push that touches only static files restores both caches, skips the engine
tests (the engine did not change), and finishes in about one to two minutes.
A push that changes the engine or audio script rebuilds the audio and runs the
tests, at roughly fifteen to twenty minutes. To force a fresh audio cache,
change the cache key's `audio-v1` prefix; to force a data refresh, change the
`open5e-v1` prefix or wait for the next week.
