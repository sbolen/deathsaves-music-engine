---
title: Bring your own monsters
description: "Homebrew statblocks now live in the encounter builder and the table runner. A practical walkthrough for DMs: build one, save it, sync it, and run it."
pubDate: "2026-12-07 12:42"
category: Table
draft: false
scene: temple
sceneTitle: Temple
---
The SRD is a deep bench, but it's not your campaign. The antagonist your players
have been circling for six sessions — the drowned knight, the clockwork
archivist, *the thing in the well* — probably does not have a statblock in it. So
you wrote one somewhere else: a notebook, a document, a sticky note on the
screen. The encounter builder could not see it, the XP math ignored it, and the
table runner had no idea it existed.

Homebrew monsters close that gap. A custom statblock is now a first-class
citizen in the encounter builder and the table runner. It searches like an SRD
monster, adds like one, prints like one, and shows up in initiative with its own
HP and Dexterity. This post is the practical version: what the fields do, where
the monster appears, how sync works, and what it still cannot do.

## What a homebrew monster is

One statblock you write yourself, stored beside your saved encounters. It is
not a rules engine and it is not a character sheet. It holds the numbers a DM
actually touches during a fight: name, size, type, challenge rating, AC, HP,
speed, the six ability scores, traits, and actions.

The data is local-first. It lives in your browser's `localStorage`, which means
it works offline and in a private window. If you never open a sync code, it
never leaves your machine. If you do open one, the same statblock is mirrored to
the site's database under the same code that already carries your campaign notes
and saved encounters, so your other device can use it.

## Build the statblock

Open **Encounter Builder**, find the **Homebrew monsters.** panel in the left
column, and choose **New monster**. The form is inline; there is no dialog to
lose.

Fill in the fields:

| Field | What it does |
|---|---|
| **Name** | The only required field. It is what search, the roster, the statblock, and the runner show. Up to 80 characters. |
| **Size** | Tiny through Gargantuan. Display only; it does not change the math. |
| **Type** | Free text: `Undead`, `Fiend`, `Clockwork`, `Ooze`. This drives the scene suggestion, so use a type the audio map knows. |
| **Challenge** | 0 through 30, including 1/8, 1/4, and 1/2. XP is derived from this, and XP drives the difficulty budget. |
| **AC / HP / Speed** | The three numbers you read aloud most often. AC 1–40, HP 1–5,000, speed as text (`30 ft.`, `10 ft., fly 60 ft.`). |
| **Ability scores** | STR through CHA, 1–40. Modifiers are calculated for you and shown on the statblock. |
| **Traits** | Repeatable name + description. Passives go here: *Unquiet*, *Pack Tactics*, *Magic Resistance*. |
| **Actions** | Repeatable name + description. Attacks and saves go here. Every action renders under **Actions** in the statblock. |

Choose **Save monster**. The panel adds it to the list with its size, type, CR,
AC, and HP, and the search box above starts matching it immediately.

<figure>
  <img src="/blog/images/homebrew/homebrew-library.jpg" alt="The Homebrew monsters panel listing The Drowned Knight and The Thing in the Well with their type, challenge rating, AC, and HP" width="966" height="592" decoding="async">
  <figcaption>Homebrew monsters in the builder: saved on this device, with size, type, CR, AC, and HP, and Add, Edit, and Delete on each row.</figcaption>
</figure>

A few limits worth knowing: 30 traits and 30 actions per monster, 4,000
characters per description, and 200 homebrew monsters per sync code. Those are
guardrails against a runaway paste, not a design statement.

## Use it in the encounter

Type the monster's name into **Add to the encounter.** It appears with a
`Medium Undead · CR 5 · 1,800 XP` line, the same as any SRD result. Click it to
add one, or use the **Add** action in the Homebrew panel.

Three things are worth calling out:

- **It works under both rulesets.** A homebrew monster is not tied to 2014 or
  2024. Switch the rules toggle and it stays in the roster instead of being
  dropped with the SRD monsters that lack a counterpart.
- **The difficulty math uses its CR.** XP comes from the standard
  challenge-rating table. In 2024 rules that raw XP is checked against the
  Low / Moderate / High budget; in 2014 rules the encounter multiplier applies
  as usual.
- **The audio suggestion reads its type.** `Undead`, `Fiend`, `Dragon`, and the
  other mapped types feed the scene and stinger suggestion. A homebrew monster
  at CR 15 or higher falls back to the boss lair bed and boss reveal stinger
  even if its type is unusual.

The printed statblock shows the numbers, traits, and actions you wrote, with a
**Homebrew** tag where an SRD monster would link to the compendium. There is no
compendium page for it, so the builder is the source of truth.

<figure>
  <img src="/blog/images/homebrew/homebrew-statblock.jpg" alt="A printed homebrew statblock for The Drowned Knight showing AC 17, HP 82, ability scores, the Unquiet trait, and two actions" width="1040" height="966" decoding="async">
  <figcaption>A homebrew statblock prints like an SRD one, with a <strong>Homebrew</strong> tag instead of a compendium link. The trait and both actions came from the form.</figcaption>
</figure>

## Run it at the table

Choose **Run this encounter** as usual. Each homebrew monster becomes a
combatant with:

- **Initiative from its Dexterity modifier**, rolled with the rest of the order.
- **Its own HP pool**, with the same damage, heal, temporary HP, Bloodied, and
  Down handling as an SRD creature.
- **The full condition list.** Conditions are not filtered by immunity, because
  the form does not ask for condition immunities yet.
- **A statblock card** you can open during the fight.

Two honest caveats. Legendary actions are not a separate field, so the runner's
legendary tracker stays empty for homebrew; write legendary options as actions
and track them by hand. The lair reminder does work if any trait or action text
contains the phrase “lair action” — for example, an action named **Lair
Actions** with the effects in its description. That is a text match, not a
structured field.

The runner keys its saved state by the encounter, not by the statblock. If you
edit a monster mid-fight, the combatants already at the table keep their current
HP; the new maximum applies the next time the encounter is built. For a clean
reset, clear the encounter or start it fresh.

## Keep it on every device

The sync model matches the rest of the campaign tools. Open a sync code on the
campaign page and the homebrew list is mirrored to the database under
SHA-256 of that code. The code itself never goes to the server; it arrives only
as a hash in a request header. Open the same code on a laptop and the phone, and
both devices merge to the newest copy of each monster.

Without a code, nothing is uploaded. The panel says so, and the only link it
offers is **Link a sync code**.

One privacy detail, stated plainly: the campaign blob is encrypted before it is
uploaded, but homebrew statblocks are stored as plain JSON, like saved
encounters. The trade is a list endpoint that needs no per-row decrypt. Do not
put secrets in a monster description.

If you share an encounter link that includes a homebrew monster, the other
person needs that monster on their device — same sync code, or their own copy —
or the roster will skip the key it cannot resolve. Share the statblock text
along with the link if you are sending it to another DM.

## Edit and delete

**Edit** reopens the form with the current values; saving updates the list, the
search index, and future encounters. The runtime HP of an encounter already in
progress is left alone.

**Delete** asks twice and then removes the monster from this device and, when a
code is open, from the cloud copy. Any saved encounter or URL that referenced
it will silently omit that monster the next time it loads. If a fight depends on
the statblock, keep the text in your notes before you delete it.

## What it does not do yet

This is the table-side slice, not a monster builder for publishing. It does not
have structured saves, skills, senses, languages, resistances, immunities, or
condition immunities. It does not model legendary or lair actions as data. It
does not appear in the compendium, and it does not import from or export to a
VTT yet.

What it does do is put the monster you actually wrote into the same search,
difficulty math, statblock, and initiative order as everything else. For the
campaign in front of you tonight, that is the part that matters.
