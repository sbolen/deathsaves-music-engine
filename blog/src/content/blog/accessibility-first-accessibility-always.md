---
title: Accessibility first, accessibility always
description: When I set out to design Death Saves, the most important thing to me was ensuring I cleared accessibility hurdles.
pubDate: 2026-12-10 08:56
category: Craft
draft: false
scene: forge_hall
sceneTitle: Forge Hall
---

DeathSaves.rip started out as a [dungeon ambience tool](/sound.html). The easy version of that design is a black page, gray text, and a 12px label whispering in the corner — the visual grammar of every horror game menu. I wanted the dark room. I did not want the part where the DM cannot read the initiative list from two feet away. We're all getting older, and I've got readers/cheaters scattered all over my house.

The palette came before the pages: a token file with pass/fail numbers attached. I treated accessibility as a constraint on the design. By the time a page existed, the palette had already passed or failed.

## The floor is 4.5:1

Normal text gets 4.5:1. Large text and UI graphics get 3:1. That is [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/), and it is the floor. AAA raises normal text to 7:1, which is where the palette either has headroom or does not. I did not pretend every accent could hit 7:1. I made the body copy do it and kept the accents above 4.5:1.

Every color resolves through a token. [Ten palettes](/colophon.html#color) cover a default orange and the nine classic D&D alignments; each has a dark and light variant. Light mode is not an inversion. The dark-mode link orange `#fd7e14` measures 6.60:1 on the dark panel; on the light page it would be 2.17:1. The light palette re-derives that accent to `#b84214`, which measures 4.63:1 against the darkest light stop.

<figure>
  <img src="/blog/images/accessibility/palettes.jpg" alt="The ten alignment palettes on the colophon, each showing a dark and a light swatch pair" width="1600" height="902" decoding="async">
  <figcaption>Ten palettes, each with a dark and light variant. Every color resolves through a token, and the light palette re-derives its accent instead of inverting the dark one.</figcaption>
</figure>

The measurement surface matters. In dark mode I check against the lightest panel the text can land on, `#1c1c22`, not the page gradient behind it. In light mode I check against the darkest page stop, `#e9ecef`. A label can pass on the page and fail on a tinted card, which is exactly what happened once.

| Role | Color on surface | Ratio | WCAG 2.2 |
| --- | --- | ---: | --- |
| Primary text, dark | `#e9ecef` on `#1c1c22` | 14.30:1 | AAA |
| Secondary text, dark | `#adb5bd` on `#1c1c22` | 8.17:1 | AAA |
| Faint text, dark | `#868e96` on `#1c1c22` | 5.11:1 | AA |
| Link / accent, dark | `#fd7e14` on `#1c1c22` | 6.60:1 | AA |
| Focus / highlight, dark | `#fcc419` on `#1c1c22` | 10.54:1 | AAA |
| Primary text, light | `#212529` on `#e9ecef` | 13.01:1 | AAA |
| Secondary text, light | `#343a40` on `#e9ecef` | 9.70:1 | AAA |
| Faint text, light | `#495057` on `#e9ecef` | 6.90:1 | AA |
| Link / accent, light | `#b84214` on `#e9ecef` | 4.63:1 | AA |
| Tinted ledger labels, light | token mix on tinted card | 5.01–6.41:1 | AA |
| Focus ring, light (sliders) | `--highlight` on panel | 5.09–5.38:1 | AA |
| Focus ring, dark (sliders) | `--highlight` on panel | 8.02–13.33:1 | AAA |

These are token measurements. They do not cover every page. AA is the floor I build to. AAA is where the palette has room, and I say so instead of rounding 6.6 up to 7.

## Type has a floor too

Contrast gets the attention. The type scale is the part people feel without naming. I set [four type floors](/colophon.html#typefaces) in `site/styles.css` and used them everywhere. The smallest is 12px, and it never carries a sentence.

| Role | Size | Line height | Used for |
| --- | --- | --- | --- |
| Micro | 0.75rem / 12px | 1.55 | Uppercase labels with 0.08em tracking |
| Label | 0.8125rem / 13px | 1.55 | Table headers, meta, nav |
| Small | 0.875rem / 14px | 1.55 | Captions, supporting copy, table cells |
| Copy | 1rem / 16px | 1.55 | Default body and controls |
| Blog body | 1.125rem / 18px | 1.65 | Post prose, capped at 68ch |
| H3 | 1.25rem / 20px | 1.3 | Subsections |
| H2 | 1.55rem / 24.8px | 1.2 | Sections |
| H1 | clamp(2.1rem, 5vw, 3.2rem) | 1.04 | Post titles, 33.6–51.2px |

WCAG does not set a minimum font size. The floors are a reading decision. A 12px uppercase label works because it is short and tracked open; a 12px paragraph does not, so I do not ship one. The blog body is 18px with 1.65 line-height and a 68ch measure. The post column stays at that width instead of stretching across a 1440px window.

## WCAG 2.2

I keep the mapping in the repo so a change can be checked against the reason it exists.

| Criterion | Level | What I did |
| --- | --- | --- |
| 1.4.3 Contrast (Minimum) | AA | 4.5:1 for normal text, 3:1 for large text and graphics; measured per token above |
| 1.4.6 Contrast (Enhanced) | AAA | Body and secondary text clear 7:1 in both modes; accents clear 4.5:1, not all 7:1 |
| 1.4.11 Non-text Contrast | AA | Focus rings, meters, and state marks clear 3:1; the ring measures 5.09:1 or better in light mode and 8.02:1 or better in dark |
| 2.4.7 Focus Visible | AA | A 2px ring on links, buttons, fields, sliders, and summaries; 2px offset on the site, 3px in the blog |
| 2.4.13 Focus Appearance | AAA | The ring is a 2px perimeter at more than 3:1 against the panel it sits on |
| 2.5.8 Target Size (Minimum) | AA | Range inputs are 28px tall; compact text buttons measure about 20px and pass through the 24px spacing exception, not by size |
| 1.4.10 Reflow | AA | No horizontal scroll from 320px to 1440px across the ten built pages; blog tables become a scroll region at 640px |
| 2.3.3 Animation from Interactions | AAA | `prefers-reduced-motion` removes movement and looping decoration while keeping color and opacity feedback |
| 2.2.2 Pause, Stop, Hide | A | Nothing autoplays; Play is always a press |
| 4.1.2 Name, Role, Value | AA | Visible labels are part of every accessible name; dynamic counts and save states announce through `aria-live` |
| 2.4.1 Bypass Blocks | A | A skip link to `#main` is the first focusable element |
| 1.3.1 Info and Relationships | A | Landmarks, one `h1` per page, and real table headers |

That table is a build checklist. It does not claim every page passes AAA. AA is the target. AAA is met where the numbers allow and gaps are written down.

## What broke anyway

The first audit found two P2s, both of which had passed my eye.

The home page's [ledger card](/#campaign) tints its surface with the active accent. Labels that passed on the page background fell below 4.5:1 on the card. The fix was to mix the label 85% toward `--text`; measured across all ten light palettes, the title now runs 5.01–5.29:1 and the state label 5.03–6.41:1. A token can be correct and still land on the wrong surface.

The [encounter builder](/encounter.html) forced a horizontal scrollbar at 320px. A grid child's intrinsic minimum width was wider than the viewport; `min-width: 0` let the panels shrink to their column. All ten built pages now fit 320px to 1440px without sideways scrolling.

The [sliders](/sound.html) had their own focus treatment. It was visible, but it was not the site's ring and it had not been measured against the panel. They now use the shared 2px `--highlight` outline. Rendered pixels put the ring at 5.09–5.38:1 in light mode and 8.02–13.33:1 in dark.

## What a score does not prove

On 8 December 2026 I ran a [technical audit](/colophon.html#accessibility) across the eight core pages and the two bot policy pages. WebKit through Playwright at 320, 390, 768, and 1440 CSS pixels; computed styles for contrast; rendered pixels for the slider ring; Lighthouse 13. It scored 20/20 with no open findings. Lighthouse reported 100 for accessibility, best practices, and SEO on all eight core pages and both bot policy pages.

The result is real. It is also narrower than it looks. No physical device. No screen reader session. The audit cannot tell me whether the [campaign hub](/campaign.html) makes sense when the [day budget](/blog/the-day-has-a-budget/) is read aloud, or whether a DM can find the [Add this fight](/runner.html) button at 11pm with a kid asleep in the next room. Those are the tests that matter, and I have not run them yet.

If you are building a dark page, measure the surface the text actually lands on. If it fails there, the gradient behind it did not save you.

I would rather write that down than let a Lighthouse 100 imply the work is finished. The markup has landmarks and names. The colors have numbers. The layout survives 320px. None of that is the same as a person finding the button.

The room can stay dark. The text just has to be readable when the dice come out -- we aren't getting any younger!
