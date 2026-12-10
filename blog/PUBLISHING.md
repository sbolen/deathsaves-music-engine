# Writing and publishing with Obsidian

The blog is written in Markdown, so Obsidian can be the editor. The vault is the
content folder, not the repository root:

```
blog/src/content/blog
```

Opening that folder keeps templates, attachments, and drafts together, and keeps
`node_modules`, `dist`, and the rest of the code out of Obsidian.

## One-time setup

1. **Open the folder as a vault.** Obsidian → **Open folder as vault** → choose
   `blog/src/content/blog` (full path:
   `/Users/stephenbolen/Projects/DeathSaves.rip/deathsaves-music-engine/blog/src/content/blog`).
2. **Turn on the Templates core plugin.** Settings → **Core plugins** →
   **Templates**. The vault config already points it at `_templates`, so
   **Insert template** will find `Post.md`.
3. Leave **Settings → Files and links → Use [[Wikilinks]]** off. The vault config
   sets Markdown links, which is what Astro renders. Existing settings win if
   this vault already has its own `.obsidian` folder.
4. Attachments save to `attachments/`. That folder is part of the post's source,
   so it is committed with the post.

## Write a post

1. Create a new note. Name it the way you want the URL to read; the build
   slugifies it (`Bring Your Own Monsters.md` → `/blog/bring-your-own-monsters/`).
2. Run **Templates: Insert template** (`Cmd+P`) and choose `Post`. It inserts:

   ```yaml
   ---
   title: "{{title}}"
   description: "One sentence for the index, meta, and RSS."
   pubDate: 2026-12-07
   category: Devlog
   draft: true
   ---
   ```

3. Fill in the fields:
   - `title` — the headline.
   - `description` — one sentence; used on the index, in search results, and in
     RSS.
   - `pubDate` — `YYYY-MM-DD`. Rendered in UTC.
   - `category` — exactly one of `General`, `Devlog`, `Craft`, `Releases`,
     `Table`.
   - `draft` — keep `true` while writing. Drafts render in the dev server and
     are excluded from production, category pages, and RSS.
   - `scene` / `sceneTitle` — optional. A scene key such as `dungeon` adds the
     end-of-post chip that plays that scene in the mini player.
4. Write in standard Markdown. Headings, lists, tables, code blocks, blockquotes,
   and links all render.

## Voice

DeathSaves.rip is written by Stephen Bolen, solo. Use first person singular:
"I", "me", "my". Do not use the editorial "we" for the project or the maker.
Keep a plural "we" only when it is literally a group in the story (for example,
friends at a table), and make the group explicit when it could be mistaken for
the project voice.

## Preview

From the repository root:

```bash
cd blog
npm run dev
# http://localhost:4321/blog/
```

Drafts are visible here, with the real header, theme bar, and player. Stop the
server with `Ctrl+C`.

For a production-parity check (no drafts):

```bash
cd /Users/stephenbolen/Projects/DeathSaves.rip/deathsaves-music-engine
make blog
make html
python3 -m http.server -d dist 8000
# http://localhost:8000/blog/
```

## Publish

1. Set `draft: false` in the post's properties.
2. Commit and push:

   ```bash
   cd /Users/stephenbolen/Projects/DeathSaves.rip/deathsaves-music-engine
   git add blog/src/content/blog/<slug>.md blog/src/content/blog/attachments
   git commit -m "Post: <title>"
   git push
   ```

Pushing to `main` runs the Pages workflow: it type-checks the blog, builds it,
verifies the blog pages and feed, and deploys the same `dist/` as the rest of the
site. A category page and the RSS entry appear automatically.

It is fine to commit a draft. It will not appear on the site until `draft` is
`false`, but it is backed up and editable from any machine.

## Images

Drag an image into the note. Obsidian saves it under `attachments/` and inserts
a Markdown image:

```markdown
![Alt text](attachments/the-thing.png)
```

Astro resolves that relative path at build time, optimizes the image to WebP,
adds width and height, and hashes it under `/blog/_astro/`. Write real alt text;
the build keeps it.

Do not use Obsidian embeds (`![[image.png]]`); Astro does not understand wiki
syntax.

## What not to use from Obsidian

| Obsidian feature | What happens in Astro | Use instead |
| --- | --- | --- |
| `[[Wikilinks]]` | Renders as literal text | `[label](/blog/other-post/)` |
| `![[embeds]]` | Renders as literal text | `![alt](attachments/file.png)` |
| `%%comments%%` | Visible in the post | `<!-- comment -->` or delete |
| Callouts (`> [!note]`) | Renders as a blockquote with the marker | A plain blockquote or bold lead |
| Tags (`tags:`) | Ignored by the schema | `category` |
| Dataview, Canvas, Excalidraw | Not rendered | Plain Markdown or a screenshot |

## Renaming and URLs

The file name is the slug. Renaming a published note changes its URL, so decide
the name before publishing. Internal links should be root-absolute
(`/blog/other-post/`), not relative to the current note.

## Optional: publish from Obsidian

The community **Git** plugin can commit and push the vault on a schedule. If you
use it:

- Point it at this vault, so it only sees posts, attachments, templates, and the
  small `.obsidian` config — not the engine or `dist/`.
- Draft posts are safe to push; they are excluded from the production build.
- Set a commit message template such as `Post: {{date}}`.
- Do not commit `workspace*.json`; the repository ignores Obsidian's per-machine
  state already.

The terminal workflow above is still the clearer path when you want to read the
diff before publishing.

## Bluesky syndication

New posts are announced on Bluesky (@deathsaves.rip) automatically by a
Cloudflare Worker in `workers/bsky-syndicate/`. Nothing runs on a local machine,
so the announcement does not depend on a laptop being awake or a repo being
cloned.

```
Title - Description
🔗: https://deathsaves.rip/blog/slug/
```

- **Trigger:** the deployed RSS feed, every 30 minutes, so drafts and
  undeployed posts are never announced and a link can never 404.
- **Format limits:** 300 graphemes, the Bluesky cap. A long description is
  trimmed at a word boundary to keep the title and link intact.
- **Credential:** the app password is a Worker secret (`BSKY_APP_PASSWORD`),
  never in this repository and never on disk.
- **State:** a KV namespace records every announced URL; the record is written
  only after the post succeeds, so failures retry instead of being skipped. A
  run refuses to publish more than three links at once, which only happens if
  state is lost.
- **Inspect:** `GET https://deathsaves-bsky-syndicate.<subdomain>.workers.dev`
  reports feed health and anything pending without publishing.
  `npx wrangler tail` in the Worker directory streams live logs.

See `workers/bsky-syndicate/README.md` for deployment and rotation steps. To
stop announcements, revoke the app password at
`bsky.app/settings/app-passwords`; every run then fails authentication and posts
nothing.

## Troubleshooting

- **Build fails on frontmatter** — check `description` is not empty, `category`
  is one of the four values, and `pubDate` is `YYYY-MM-DD`.
- **Post missing in production** — `draft` is still `true`.
- **Image missing** — use a standard Markdown image with a path under
  `attachments/`, not a wiki embed.
- **Unexpected URL** — the filename was slugified; check the file name.
- **Template missing** — enable the Templates core plugin and confirm its folder
  is `_templates`.
