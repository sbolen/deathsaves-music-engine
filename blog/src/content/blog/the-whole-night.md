---
title: "The whole night, not just the scene"
description: "The DM expansion turns DeathSaves from an ambience player into a session conductor, a table display, a notebook, and a player-safe recap."
pubDate: "2026-12-11 22:20"
updated: "2026-12-13 15:16"
category: Releases
draft: false
scene: hope
sceneTitle: Hope
---

DeathSaves started as a way to set the room. Pick a scene, hear the room change. That is still the core, but the DM was doing the rest by hand: remembering the next beat, switching to combat, tracking who was bloodied, writing down what happened, and finding the recap before the next session.

The DM expansion closes that loop. It is a run of eleven merged slices, plus the Discord recap and loot commands. The product is no longer only a scene player. It is the DM’s score and stage manager: it knows what just happened, sets the room, and remembers the night.

## The conductor runs the night

A session now holds a run sheet: three to six beats, each with a title, scene, encounter link, cue, note, and minutes. **Start this session** opens the conductor: current beat, next beat, elapsed clock, progress, and Start, Back, Advance, Hold, Duck, and End.

Ending the session is a ritual, not a form. The app finalizes in-progress combats, queues the next session, and drafts a recap from the run sheet, fights, XP, loot, party, and notes. I edit the recap and choose which linked NPCs get a new **last seen** and which thread clocks advance. The record is a byproduct of running the night.

<figure>
  <img src="/blog/images/dm-expansion/conductor.jpg" alt="The session conductor showing the current beat, clock, next beat, mood controls, and run sheet" width="2160" height="1350" decoding="async">
  <figcaption>The session conductor: run sheet, clock, next-beat preview, mood controls, and the end-session recap. The beat, scene, cue, and note all live on the session.</figcaption>
</figure>

## The room has a display

Table mode is the runner without the rest of the page: full screen, wake lock, dark, large targets, and a tappable initiative order. The **Open player display** control opens a second window for the TV. It follows the runner over `BroadcastChannel("deathsaves.table")`. There is no backend and no account.

The display shows the scene, round, current turn, initiative order, player HP, and conditions. It does not receive DM notes, upcoming beats, raw statblocks, or monster HP. Players get exact HP for their own characters and only **Bloodied** or **Down** for monsters. The safe snapshot is a shared contract, not a second copy of runner state.

<figure>
  <img src="/blog/images/dm-expansion/table-mode.jpg" alt="Table mode with the current turn, large HP and condition targets, score controls, and the initiative order" width="2160" height="1350" decoding="async">
  <figcaption>Table mode: the current turn, large HP and condition targets, score controls, and a tappable order. Full screen, wake lock, dark, and no page chrome.</figcaption>
</figure>

<figure>
  <img src="/blog/images/dm-expansion/player-display.jpg" alt="The player display showing the scene, current turn, party HP, and initiative order without monster HP" width="2160" height="1350" decoding="async">
  <figcaption>The player display: scene, round, current turn, initiative, player HP, and conditions. Monster HP, DM notes, and upcoming beats never reach the TV.</figcaption>
</figure>

## The score behaves like a score

The mini player now has three controls that should have been there from the start.

**Duck** lowers the bed under the DM’s voice without changing the saved volume. A quick click toggles it; press and hold to duck only while the button is held. **Panic** fades to silence in about a quarter second. **Mood** adds a filter layer: Bright, Neutral, Muffled, Distant, or Tense. The scene files do not change. Three Web Audio filters and a small distance trim multiply the existing library.

The conductor and runner both expose the controls. `D` ducks, `P` panics, and `M` cycles the mood. The sound hub applies the same filter to the bed and stem mix.

## The speed layer

`Cmd/Ctrl-K` opens one palette over the compendium, scenes, stingers, and the current page’s actions. On the runner it can advance the turn, start a round, enter table mode, open the display, duck, panic, change the mood, or undo.

Undo is real. The runner keeps a bounded history of HP, temporary HP, conditions, turns, rounds, initiative, names, players, legendary and lair actions, sorting, and reset. `Cmd/Ctrl-Z` restores the last action. The palette exposes the same command with a label: *Undo 5 damage to Ghoul A*.

## The notebook remembers

The campaign notebook grew in five phases.

**Session memory** added tags, search, a read-only notebook view, and Markdown and JSON export. **Core notebook** added typed cards — people, places, factions, threads, notes — with links, backlinks, DM-only cards, and quick capture. **The automatic record** added the party ledger, loot ledger, combat history, end-session write-back, and the recap.

**The builder** adds authored, seeded tables for NPCs, factions, threads, locations, and encounter twists. Same seed, same draft. A generated NPC arrives with a role, want, voice, tell, secret, and the DM-only flag already set. A faction arrives with a clock. A rumor arrives with a truth. The draft opens in the normal editor, so nothing enters the notebook until I save it.

<figure>
  <img src="/blog/images/dm-expansion/builder.jpg" alt="The notebook builder previewing a generated rumor and truth with reroll and open-as-card actions" width="1686" height="747" decoding="async">
  <figcaption>The notebook builder: seeded NPC, faction, thread, location, and twist drafts; preview, reroll, then open as an editable card. Rumor, truth, stakes, and next step arrive together.</figcaption>
</figure>

## The notebook leaves the table safely

The shareable layer is the part players actually see. **Share player view** creates a capability link. The raw token lives in the URL fragment; the server stores only its SHA-256 hash. The payload contains played sessions and recaps, the party, non-secret cards, safe fields, and claimed loot. It drops session notes, secret cards, `npc.secret`, `thread.truth`, planned beats, and unclaimed loot.

The link opens a read-only page with print styling. **Revoke link** deletes the row. Handouts have letter, notice, rumor, and menu templates, a live preview, copy, and clean print CSS. **Restore JSON** brings a campaign or a whole library back from an export.

<figure>
  <img src="/blog/images/dm-expansion/share-page.jpg" alt="A read-only player-safe share page showing the party, a session recap, and safe notebook cards" width="2160" height="1350" decoding="async">
  <figcaption>The shareable layer: a read-only player-safe page with party, played-session recaps, safe notebook cards, and claimed loot; print styling, revoke, handout templates, and JSON restore.</figcaption>
</figure>

The same share link now feeds Discord: `/recap` posts the player-safe recap, and `/loot` posts the claimed loot. The bot accepts a DeathSaves share URL or token, rejects foreign hosts, hashes the token locally, fetches the payload, posts it, and discards both. It stores neither.

## Bring your own notebook

The last phase is about not locking anyone in. **Import Markdown** reads one file per card. YAML frontmatter sets the type, name, tags, and DM-only flag; the folder name (`NPCs/`, `Places/`, `Threads/`) is the fallback type; inline `#tags` join the card’s tags. Obsidian wiki links and internal `.md` links become real notebook links. The import previews every card and session before anything saves, and a downloadable template shows the shape. A DeathSaves Markdown export still points at **Restore JSON** for a lossless round-trip.

The notebook is also in the command palette now. `Cmd/Ctrl-K` searches cards and sessions beside the compendium and scenes; selecting one opens the card, or deep-links to it from another page. Sync changed too: the encrypted library still moves as one blob, but a pull or a conflict merges per card, per session, per loot row, and per combat by its own timestamp. Two devices can edit different parts of the same campaign without one replacing the other.

That is the coexistence promise: bring the notebook you already keep, find it from the same search box, and keep it when the next device arrives.

## What did not change

No models. No samples. No account. Local-first, with the same optional sync code.

The share links are the one new public surface. They store a player-safe payload in D1 under a hashed capability token, and revocation is immediate. The audio is still synthesized, the scenes are still loop-safe, and the code is still MIT with the rendered audio under CC0.

## What I tested

The site suite is 124 JavaScript tests. The Discord bot is 59 tests. The browser smoke suite is 88 checks across WebKit and Firefox. I checked the conductor, table mode, the player display, the mood filters, the palette and undo, the builder, the share page, Markdown import and cross-search, handout print mode, JSON restore, and the Discord helpers in Chrome.

That is still one table and a test harness. It is not a claim about every projector, every iPad, or every Discord server.

## Where to start

Open [the campaign hub](/campaign.html), start a session, and build the run sheet. Run the first fight in [the table runner](/runner.html), open the player display, and turn on table mode. At the end, finish the session and share the player view with the group.

The next reach surface is still a choice: a Foundry module, remote room codes, or a convention one-shot kit. The privacy notice now covers browser storage, the encrypted sync blob, plaintext saved encounters and homebrew, share links, encounter codes in URLs, Cloudflare logs, the Ko-fi widget, retention, and deletion. The loop is complete enough to show now, and that is the point of this release: the scene sets the room, but the session is the product.
