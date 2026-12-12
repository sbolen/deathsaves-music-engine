# Blog images

All post screenshots are captured from the built site (`make dist`, served with
`python3 -m http.server -d dist`) at a 1440×900 viewport, dark mode, 1.5× or 2×
device scale, then saved as JPEG. The campaign screenshots use a seeded
"Drowned Vault" session; no personal data is in any frame. The Bluesky image is
a screenshot of the public profile at `bsky.app/profile/deathsaves.rip`.

| File | Post | Source |
|---|---|---|
| `dm-expansion/conductor.jpg` | The whole night, not just the scene | Screenshot of `/campaign.html` |
| `dm-expansion/table-mode.jpg` | The whole night, not just the scene | Screenshot of `/runner.html` table mode |
| `dm-expansion/player-display.jpg` | The whole night, not just the scene | Screenshot of `/display.html` |
| `dm-expansion/builder.jpg` | The whole night, not just the scene | Screenshot of the notebook builder |
| `dm-expansion/share-page.jpg` | The whole night, not just the scene | Screenshot of a player-safe share page |
| `day-budget/campaign-day.jpg` | The day has a budget | Screenshot of the campaign Daily budget block |
| `day-budget/runner-day.jpg` | The day has a budget | Screenshot of the runner day panel |
| `loot/encounter-loot.jpg` | What the fight was carrying | Screenshot of the encounter builder loot panel |
| `loot/runner-loot.jpg` | What the fight was carrying | Screenshot of the runner loot panel |
| `homebrew/homebrew-library.jpg` | Bring your own monsters | Screenshot of the homebrew monster library |
| `homebrew/homebrew-statblock.jpg` | Bring your own monsters | Screenshot of a printed homebrew statblock |
| `discord-bot/sound-hero.jpg` | A DeathSaves bot for Discord | Screenshot of `/sound.html` |
| `crypt-air/scene-catalog.jpg` | Crypt Air and the quiet dungeon | Screenshot of `/sound.html?scene=crypt_air` |
| `avrae/order-of-battle.jpg` | The dice cue the scene | Screenshot of the runner order of battle |
| `loop/stems.jpg` | Why the loop has no seam | Screenshot of the stem mixer on `/sound.html` |
| `accessibility/palettes.jpg` | Accessibility first, accessibility always | Screenshot of the color section on `/colophon.html` |
| `blog-built/ledger.jpg` | How the blog was built | Screenshot of `/blog/` |
| `bluesky/profile.jpg` | Teaching the blog to announce itself | Screenshot of `bsky.app/profile/deathsaves.rip` (public profile) |
| `giving-back/site.jpg` | Giving back | Screenshot of the landing page `/` |

The lightbox lives in `blog/public/lightbox.js` and is loaded by
`blog/src/layouts/Post.astro`. It wraps every image in `.blog-prose` in a button
and opens the full-resolution file in a native `<dialog>` with the figure
caption and a click-to-zoom state.
