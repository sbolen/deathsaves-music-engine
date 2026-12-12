---
title: "Why the loop has no seam"
description: "The engine renders a phrase longer than the loop, then folds it across the seam. That is the whole trick."
pubDate: "2026-12-03 11:10"
category: Craft
draft: false
scene: dungeon
---

An ambience loop announces itself at the seam. The room tone resets, a
reverb tail gets cut, and everyone at the table hears the edit even if they
could not say what changed. The fix is not a longer fade. It is to stop
treating the loop as a clip that repeats.

The renderer writes more audio than the loop needs, then folds the excess back
over the head and truncates to the requested length. The crossfade region
contains the convolution tail, because a reverb that is still blooming at the
fold point will click no matter how smooth the amplitude curve is. Reverb comes
before the fold, not after it.

The modulators are chosen so their periods do not divide the loop cleanly. A
drone that breathes on a whole-number ratio to the loop length sounds
mechanical after two passes; periods that drift against the loop keep the ear
from finding the repeat.

Stems are rendered to the same rules individually, so a DM can pull the bells
down without exposing a seam in the remaining layers. And a test measures the
step across the loop point against the normal sample-to-sample step, so a
regression fails the build instead of shipping as a click.

<figure>
  <img src="/blog/images/loop/stems.jpg" alt="The Dungeon stem mixer with separate sliders for drone, air, bells, and pulse over a 30-second preview" width="1600" height="1127" decoding="async">
  <figcaption>The four stems of the Dungeon: drone, air, bells, and pulse. Each is loop-safe on its own, so pulling one down cannot expose a seam in the others.</figcaption>
</figure>
