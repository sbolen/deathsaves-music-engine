---
title: "Crypt Air and the quiet dungeon"
description: "Four new voices, a rebuilt Dungeon, and the lesson that a dungeon bed has to leave room for the DM."
pubDate: "2026-12-09 14:40"
category: Craft
draft: false
scene: crypt_air
sceneTitle: Crypt Air
---

I am writing this with Crypt Air playing. It is a low drone, cold stone air, and
one bell a minute. If I stop typing, I can hear the room. That is the whole point.

Crypt Air is a new scene, and it exists because the first version of the Dungeon
was too busy. That version was a good demonstration of the engine and a bad bed
for a DM. It had bowed metal, low brass, reed, flute, bone bells, a heartbeat,
water, a chain, settling stone, and a gong. Every layer was sparse on its own.
Together they filled the low-mid and kept the ear moving from one event to the
next. A DM describing a crawl had to talk over it.

So I did the uncomfortable thing and auditioned three quieter directions:
Crypt Air, Dripping Dark, and Something Breathing. The result is two scenes. The
Dungeon is now **Something Breathing** — a quiet heartbeat every eighteen
seconds, one low reed note every minute, and water between the beats. **Crypt
Air** is its own room tone: a drone, cold air, and one distant stone bell every
minute, with no pulse at all.

The lesson was not "use fewer instruments." It was that density is part of the
scene, not a flex. The engine's job is to leave space.

## Four new voices

The palette grew by four sustained voices. They are still built from
oscillators and noise, still sample-free, and still pure functions of time, so
they stream and loop like everything else.

| Voice | What it is | Where it fits |
|---|---|---|
| Bowed metal / waterphone | Inharmonic partials with independent amplitude drift and a bow-noise layer | Underdark, Shadowfell, deep water, dread |
| Flute | Fundamental, two weak harmonics, band-limited breath, a chiff, slow vibrato | Grief, wonder, a single corridor line |
| Reed | Harmonic stack with formants around 520 Hz and 1.15 kHz, plus breath | Dungeon, swamp, forge, mystery |
| Low brass | Dark harmonic stack, slow attack, a small pitch sag | Temple, forge, siege, boss |

The honest notes:

- **Bowed metal** is the most distinctive and the easiest to overuse. The
  independent drift is what makes it feel alive instead of like a detuned bell.
  It also puts energy right where a drone already lives, so it works best as a
  slow swell, not a bed.
- **Flute** is the most melodic of the four. That makes it useful for a single
  line and dangerous as a continuous layer. It is the voice most likely to pull
  attention away from the DM, so it stays low, rare, and quiet.
- **Reed** has the best texture-to-risk ratio. The formants keep it from
  collapsing into a plain saw, and a low reed can fill the 150–600 Hz gap
  without becoming a lead.
- **Low brass** is a low ensemble swell, not a fanfare. Keep it under roughly
  1.5 kHz and let it move slowly; it makes a room feel bigger without adding
  another bright thing to the speech band.

## How a scene uses them

A scene does not call the voices directly. It chooses a figure kind and a small
arrangement. The new `ensemble` figure takes two kinds of layers:

- **Swells** — slow overlapping chords from bowed metal, low brass, or choir.
- **Lines** — sparse phrases from reed or flute.

Each layer carries a voice, a set of notes, a period, a duration, and a gain.
The Dungeon uses one reed line. Underdark uses bowed metal, low brass, and reed.
Shadowfell uses bowed metal, a low choir, and reed. Temple uses choir, low brass,
and bowed metal. Forge Hall uses choir, low brass, and a reed work song. Same
voices, four different rooms.

The pulse stem carries the environment. The new recipes are deliberately
different weights: `crawl` is water, stone, and a distant chain; `crawl_heart`
adds a slow heartbeat; `none` is a silent pulse for a scene that is only room
tone. The older `catacomb` recipe is still there for the dense version. A scene
picks one.

## What the Dungeon is now

The Dungeon is still D2 Phrygian, still a 60-second loop, and still four
loop-safe stems. What changed is the arrangement:

- drone and air;
- one low reed note every 56 seconds;
- a quiet heartbeat every eighteen seconds;
- irregular water drips between the beats;
- no gong, no chain, no four-voice wall.

The 2–8 kHz share sits around −43 dB, well under the drone, so a voice can sit
on top without EQ. The four stems still work for a VTT or the site's crossfader:
pull the pulse down and it becomes emptier; pull the reed down and it becomes
almost pure room.

## Crypt Air

Crypt Air is the other end of the scale. It is a low drone, cold air, and one
fixed stone bell at the halfway point of the loop. The pulse stem is silent on
purpose. A four-stem scene with an empty stem is a valid scene when the room is
the event.

<figure>
  <img src="/blog/images/crypt-air/scene-catalog.jpg" alt="The sound hub scene catalog with Crypt Air highlighted and the mini player showing the 60-second Crypt Air loop" width="1600" height="1000" decoding="async">
  <figcaption>Crypt Air in the scene catalog: a low drone, cold air, and one stone bell a minute. The mini player is already running the 60-second loop.</figcaption>
</figure>

It is for the door, the corridor, the listen check, the moment before anything
happens. It is also the scene I am listening to while I write this. It is the
sound of a room that is not trying to be music.

## The honest part

The first version of the Dungeon was not wrong as a demo. It was wrong for the
table. I kept the dense palette in the four revisited scenes and in the stems,
because it is a useful tool; I just stopped making it the default.

The constraints have not moved. The audio is synthesized from oscillators and
noise, with no samples and no models. Rendered audio is CC0; the code is MIT.
Every scene is a seamless 60-second loop with four stems. The test suite is at
40 tests, including the loop seam, the speech-band rolloff, the stem sum, and
byte-identical re-renders.

The test I care about most is simpler: can the DM talk over it? Crypt Air is the
clearest yes. The Dungeon is the version that still has a pulse but knows when to
stop.

Listen to [Crypt Air](/sound.html?scene=crypt_air), then the
[Dungeon](/sound.html?scene=dungeon). If the room feels emptier, that is the
work. If you want the machinery behind the loop, the earlier post on
[why the loop has no seam](/blog/why-the-loop-has-no-seam/) is the place to
start.
