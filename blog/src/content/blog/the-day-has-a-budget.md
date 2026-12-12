---
title: The day has a budget
description: "A session is now a day: a list of fights and one daily XP bar, shared by the campaign hub and the table runner."
pubDate: "2026-12-09 17:14"
category: Table
draft: false
scene: underdark
sceneTitle: Underdark
---

The encounter builder has been able to price a fight for a while. It could tell me whether six ghouls were a Low, Moderate, or High encounter for a party of four at level 5. It could not answer the question [Jonathan, our DM](https://quinternia.com/), asks between sessions: how much of the adventuring day is left?

The campaign hub had the same blind spot. A session held one encounter link, which meant a day with three fights had no home unless I wrote them into the notes. The number that ties those fights together is the daily XP budget, so I built that: a session is now a day.

Jonathan, this feature is for you.
## One session is one day

A day is the unit the Dungeon Master's Guide budgets in. A session is the container a table actually plans around. They are close enough that treating them as the same thing keeps the model small: add a session, give it a scene, and fill its day.

Each session now keeps a list of fights and a `budget` of rules, party size, and level. Old sessions are migrated on read: the single encounter link becomes the first fight in the list. The legacy field is still written so older readers keep working, and the whole campaign is still one encrypted row under one sync code. There is no new key in local storage and no new endpoint.

## The 2014 bar is official. The 2024 bar says what it is.

For 2014, the day uses the Adventuring Day XP table from the DMG: XP per character, multiplied by the party. Level 5 is 3,500 XP per character, so four characters get 14,000 XP for the day. A fight spends adjusted XP, which is why six ghouls cost 2,400 rather than their 1,200 base XP — the 2014 multiplier still applies inside the fight.

For 2024, there is no published daily table. I did not invent one and present it as official. The bar is labelled **three high encounters**, because that is exactly what it is: three times the high budget for the level and party. At level 5 with four characters, the high budget is 4,400 XP, so the day is 13,200 XP and one high fight is one third of the bar. A 2024 fight spends base XP, not adjusted XP.

The basis is stated under the bar, and the labels change with it: Easy, Medium, Hard, and Deadly for 2014; Low, Moderate, and High for 2024. If a fight uses a different edition or level than the day, a quiet note says so rather than silently repricing it.

## What it looks like

In the campaign hub, the old encounter-link field is now a **Daily budget** block between Scene and Notes. It shows the basis, the big `used / total` line, what is left or how far over, and a stacked meter with one segment per fight. A small key names the colours. Below that are the fights themselves — name, monsters, edition, level, contribution, **Run**, and **Remove** — and a field to paste another encounter link. Each card in The arc gets a thin version of the same meter, so the campaign reads as a run of days.

<figure>
  <img src="/blog/images/day-budget/campaign-day.jpg" alt="The campaign hub Daily budget block showing 3,600 of 14,000 XP used, 10,400 XP left, and two ghoul fights in the day" width="1492" height="1298" decoding="async">
  <figcaption>The Daily budget block between Scene and Notes: the basis, the big used / total line, the stacked meter, and each fight with its own Run and Remove. The arc cards carry a thin version of the same meter.</figcaption>
</figure>

In the table runner, the same ledger is the first panel in the side rail. The fight currently on the table appears as a dashed pending segment if it is not in the day yet, with the line I actually need mid-session: *This fight adds 2,100 XP → 5,700 XP, 8,300 XP left.* **Add this fight** writes it to the active session's day; once it is there, the panel shows a green **In the day** state and the same fight can be removed from the list.

<figure>
  <img src="/blog/images/day-budget/runner-day.jpg" alt="The table runner day panel showing 3,600 of 14,000 XP used and a pending wight pair that would add 2,100 XP" width="740" height="952" decoding="async">
  <figcaption>The runner's day panel with a pending wight pair: <em>This fight adds 2,100 XP → 5,700 XP, 8,300 XP left.</em> Add this fight writes it to the active session's day.</figcaption>
</figure>

Nothing flips automatically when combat ends. The ledger is bookkeeping, not a battle log: you choose when a fight counts. That is deliberate. A fight the party ran from still spent the XP, and a fight they skipped should not.

## Using it

1. Open [the campaign hub](/campaign.html) and pick the session you are planning. If it has no day yet, the default basis is 2024, four characters, level 5.
2. Press **Change** to set the day's rules, party size, and level. The basis is saved with the session, and a new session inherits it from the last one.
3. Paste an encounter link into **Add an encounter** and press Enter. The link is priced from the bestiary and added to the meter. Duplicate fights are matched by their roster, so the same link cannot count twice.
4. At the table, run a fight from the fight's **Run** link, or open [the table runner](/runner.html) directly. If the fight is not in the day, the day panel offers **Add this fight**; if it is, it shows **In the day**.

A worked example at level 5 with four characters under 2014 rules: six ghouls contribute 2,400 XP, three ghouls contribute 1,200, and the day reads `3,600 / 14,000 XP` with 10,400 left. A pending wight pair adds 2,100, which would take the day to 5,700 and leave 8,300. Add it, and the campaign day is already correct when I go back.

## The seams I left visible

- **Mixed bases are allowed but named.** Changing the day's rules does not rewrite fights that are already in it. Each fight keeps the XP it was priced at, and the note tells you when the day and a fight disagree.
- **Homebrew comes from the runner.** The campaign prices links from the shipped bestiary, so an unknown monster is rejected with a pointer to the runner, where the homebrew index is loaded. Add it there and it lands in the day with its XP.
- **Generic CR slots are budget-only.** A link with `cr:5` slots is priced for the day, but the runner still needs named monsters to build combatants. The row says so.
- **Over budget stays quiet.** The remaining line and a hairline marker turn to the danger tone; the panel does not turn red. A day can go over without the tool lecturing.

## What it is not

It is not a combat tracker, a session log, or a second campaign store. It does not know whether a fight was won, and it does not sync anywhere new. It is one more number attached to the campaign you already have: the day's XP, spent fight by fight, shared by the planner and the table.

The builder, the runner, and the campaign now read the same tables from one file, so the 2014 multiplier and the 2024 budget cannot drift apart between pages. If you want the longer version of the rules, the changelog entry is on [the About page](/about.html); if you want to see the bar move, open [the campaign hub](/campaign.html) and start with the example.
