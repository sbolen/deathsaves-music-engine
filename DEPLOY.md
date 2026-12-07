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
not store them.

The repository includes `.github/workflows/deploy-pages.yml`. On a push to
`main` (or a manual run) it:

1. installs Python and ffmpeg;
2. runs the engine tests;
3. builds `site/audio` with `make site`;
4. builds `site/data/open5e` with `make toolkit-data`;
5. assembles `dist/` with `make html`;
6. uploads `dist/` as a workflow artifact;
7. deploys `dist/` to Cloudflare Pages with Wrangler, when the Cloudflare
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
make dist
make deploy
# equivalent to: npx wrangler pages deploy dist --branch=main
```

`make deploy` builds the audio and SRD data, assembles `dist/`, then deploys it.
The project name comes from `wrangler.toml`.

## Caching and updates

`site/_headers` sets audio to a one-hour browser cache and keeps the manifests
uncached. A deploy updates the manifest immediately; an already-cached audio
file can take up to an hour to refresh. Hard-refresh if you are checking a
change. If you need instant invalidation, fingerprint the audio filenames in
`scripts/build_site_audio.sh` and update the manifest paths.

## Rollback

Pages project → **Deployments** → select a previous deployment → **Rollback**.

## Troubleshooting

- **Project not found**: create the Pages project (step 1) or correct `name` in
  `wrangler.toml`.
- **Authentication error**: the token needs **Cloudflare Pages: Edit**, and the
  account ID must match the account that owns the project.
- **`ffmpeg: command not found`**: the GitHub workflow installs it; local
  builds need `brew install ffmpeg` (macOS) or `apt-get install ffmpeg` (Linux).
- **`site/audio/manifest.json` missing**: run `make site`; `site/audio/` is
  generated and intentionally gitignored.
- **Custom domain stuck**: confirm the zone is active on Cloudflare and the
  Pages project is in the same account. The nameservers are already pointing at
  Cloudflare.


## Accounts: D1 and Email Sending

The campaign hub's optional accounts need two bindings, both declared in
`wrangler.toml`:

```
[[d1_databases]]
binding = "DB"
database_name = "deathsaves"
database_id = "..."

[[services]]
binding = "MAIL"
service = "deathsaves-mail"
```

Pages rejects a `send_email` binding in its configuration, so the internal
worker in `mail/worker.js` owns that binding and exposes only `POST /send` to
the Pages project. It has no public route or workers.dev hostname.

One-time setup (already done for the live project):

```
npx wrangler d1 create deathsaves
npx wrangler d1 execute deathsaves --remote --file schema.sql
npx wrangler email sending enable deathsaves.rip
npx wrangler deploy --config wrangler.mail.toml
```

`email sending enable` adds the `cf-bounce` MX/SPF, DKIM, and DMARC records.
The sign-in email is sent from `signin@deathsaves.rip`. The GitHub Action deploys
the mail worker first, then the Pages project, both with Wrangler 4. No new
secrets are needed. If the D1 id changes, update `wrangler.toml` and re-run the
schema before deploying.

For local work, apply the schema with `--local` and run
`npx wrangler pages dev dist --port 8788`; `.dev.vars` can set `DEV_LINKS=1`
so the magic link comes back in the response.
