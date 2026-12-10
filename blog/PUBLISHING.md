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
   pubDate: "{{date:YYYY-MM-DD}} {{time:HH:mm}}"
   category: Devlog
   draft: true
   ---
   ```

3. Fill in the fields:
   - `title` — the headline.
   - `description` — one sentence; used on the index, in search results, and in
     RSS.
   - `pubDate` — the publish time in St. Louis / US Central, written as
     `YYYY-MM-DD HH:MM` on a 24-hour clock (for example, `2026-12-09 19:39`).
     The site renders it as a 12-hour time with AM/PM and the local zone
     abbreviation (`CST` or `CDT`). A bare `YYYY-MM-DD` is midnight Central. If
     you write an ISO timestamp, include an explicit offset so it is not read
     as UTC.
   - `category` — exactly one of `General`, `Devlog`, `Craft`, `Releases`,
     `Table`.
   - `draft` — keep `true` while writing. Drafts render in the dev server and
     are excluded from production, category pages, and RSS.
   - `scene` / `sceneTitle` — the audio bed, chosen like everything else on the
     page: see [Pick a scene](#pick-a-scene). It adds the end-of-post chip that
     plays that scene in the mini player.
4. Write in standard Markdown. Headings, lists, tables, code blocks, blockquotes,
   and links all render.

## Pick a scene

Every post ends with a chip that plays "the scene this piece was written to",
so the scene is part of the piece. Vary it. Dungeon shows up five times in the
launch archive, which is exactly why it should stop being the default: two
posts in a row sharing one bed reads as an oversight.

```sh
cd blog
npm run scene
```

It prints a `scene:` key picked at random from the 77-scene manifest, skips the
scene used by the most recent published post, and prints the description as a
comment so you can tell whether it fits. Paste the key, delete the comments.

Treat it as a suggestion, not an oracle. If a scene obviously fights the piece
— a tavern bed under a post about a loop seam — roll again. A key only works if
`site/audio/<key>/mix.mp3` exists, which is why the picker reads the manifest
instead of inventing names. `sceneTitle` is optional; without it the chip
title-cases the key.

## Voice

DeathSaves.rip is written by Stephen Bolen, solo. First person singular:
"I", "me", "my". Never the editorial "we" for the project. A plural "we" is
fine when it is literally a group at a table — say which group.

The rest of this section exists because machine-sounding text fails in a
handful of predictable places. Each one has a fix. Apply them to posts,
descriptions, and Bluesky copy alike.

### Words that give it away

Delete the phrase and write the sentence.

| Don't | Do |
|---|---|
| It's worth noting that the loop is seamless. | The loop is seamless. |
| In today's fast-paced VTT landscape… | DMs run four-hour sessions. |
| This isn't just a tool. It's a philosophy. | Say what it is. |
| …fast, reliable, and secure. | Pick the one that matters and prove it. |
| delve, leverage, utilize, robust, seamless, unlock, elevate | look, use, use, works, no gap, start |
| Let's dive in. Here's what you need to know. | Start with the first real sentence. |
| At the end of the day / Ultimately | Delete. |
| revolutionary, game-changing, best-in-class | The number, or nothing. |

The rule of three is the most common tell: three adjectives, three clauses,
three examples. Keep one, or keep the two that differ.

### Hedges

"Maybe," "arguably," "somewhat," "quite," "very," "really," "fairly," "perhaps,"
"it seems." Each one costs the sentence its nerve. Delete it or commit to the
claim.

Hedge only where the fact is genuinely open, and say why: "I have not run this
past another table" beats "it arguably works well."

### Rhythm

The reference posts run long-bodied with short punches. Across five essays, the
median sentence is 19 words and a third run past 25. One in six lands under
eight. Short is the accent, not the baseline.

A decision gets a short sentence. A mechanism gets a long one. Paragraphs
average 33 words, and a third come in under twenty. One idea per paragraph. If a
sentence runs out of breath when read aloud, split it.

### The moves

These show up in all five reference posts. They are the handwriting.

- **Parentheticals.** One every ninety words. "(why, I have no idea - it was
  March!)" carries an aside the sentence did not earn. Cap around four per post.
- **Fragments as answers.** "Nope!" "Again, layers." "It rules." They land when
  the paragraph just asked something.
- **Direct address.** "If you're reading this, that could be you!" Once per
  post, near the end.
- **Name the bias.** "I hate that I spend this much on a Bezos company." Say the
  motive before the reader supplies one.
- **Quote the thing.** Paste the error, the email, the lyric, the price. Do not
  describe it from memory.
- **End on a kicker.** "Switching feels good after all these years." No summary
  paragraph. The reader just read it.

### Specificity or silence

Every claim carries a number, a name, a timestamp, an error string, or a file.
"The build is fast" is not a fact. "A blog-only deploy takes about four minutes;
a full audio render takes forty" is.

When the detail is missing, say so. "I did not measure it" is honest copy. A
plausible number is a lie with a decimal point. Never invent a benchmark, a
quote, a user, or a date.

### Verbs

Active, subject first: "The Worker posts the record," not "the record is posted
by the Worker." Cut "there is," "there are," and "it can be seen that."

Passive stays where the actor is irrelevant — "the password is stored as a
secret." That is the only reason to keep it.

### Structure

Open with the thing the reader came for. No throat-clearing, no "in this post I
will explain," no definition of a term everyone at the table already knows.

A section earns its heading. If it repeats the one above it, delete one.

End on the last new fact. A closing paragraph that restates the post tells the
reader you did not trust them with it.

### Reference posts

Match an existing piece before matching this list.

Internal, by mood:

- Craft, short and mechanical: `why-the-loop-has-no-seam.md`
- Status with honest limits: `a-deathsaves-bot-for-discord.md`
- Build story told in passes: `how-the-blog-was-built.md`

External, the same writer off the clock. This is the voice, not a house style:

- Grievance with receipts: https://stephenbolen.com/porting-away/
- List with commentary: https://stephenbolen.com/2024-subscription-audit/
- Procedure: https://stephenbolen.com/digital-housekeeping-gmail/
- Gear note: https://stephenbolen.com/ripping-vinyl/
- Enthusiasm: https://stephenbolen.com/madvillainy-at-20/

### Two house choices

**Punctuation.** The external posts use spaced hyphens, thirty-one of them to
three em dashes. The DeathSaves archive uses em dashes. Either works. Do not mix
both in one post.

**Profanity.** Allowed where it is the accurate word and the sentence earns it.
Not in product copy, the bio, or a Bluesky description.

### The pass before publishing

Ten minutes, in this order.

1. Delete the opening sentence of any paragraph that only sets up the next one.
2. Delete every hedge above.
3. Replace every abstraction with the example that produced it.
4. Read it aloud. Split anything long.
5. Cut the last paragraph if it restates the piece.
6. Grep for the tells.

```sh
cd blog
grep -nEi "delve|leverage|utiliz|robust|seamless|unlock|elevate|worth noting|in today'?s|at the end of the day|ultimately|dive in|game-chang|revolutionary|best-in-class" src/content/blog/<post>.md
grep -nEo "\b(maybe|arguably|somewhat|quite|very|really|fairly|perhaps)\b" src/content/blog/<post>.md
```

Keep a hit you can defend. "Robust" inside a quoted error message stays.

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

- **Trigger:** the deployed RSS feed, every thirty minutes, so drafts and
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
  is one of the four values, and `pubDate` is `YYYY-MM-DD` or
  `YYYY-MM-DD HH:MM` in US Central time.
- **Post missing in production** — `draft` is still `true`.
- **Image missing** — use a standard Markdown image with a path under
  `attachments/`, not a wiki embed.
- **Unexpected URL** — the filename was slugified; check the file name.
- **Template missing** — enable the Templates core plugin and confirm its folder
  is `_templates`.
