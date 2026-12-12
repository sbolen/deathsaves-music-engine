---
title: "Teaching the blog to announce itself"
description: "Every new post now goes out on Bluesky by itself, from a Cloudflare Worker watching the RSS feed. Two false starts and the 300-grapheme problem."
pubDate: "2026-12-09 19:39"
category: Devlog
draft: false
scene: limbo
sceneTitle: Limbo
---

The Bluesky account had never posted anything. The first thing that went out
was four words and a stage direction: *taps microphone* Is this thing on?

That was the easy part. The ask was that every new blog post announce itself, in
a fixed shape:

```
Title - Description
🔗: https://deathsaves.rip/blog/slug/
```

No queue, no dashboard: publish a post and the announcement follows.

## A post is a record

Bluesky has no "post" endpoint, and no single server owns your content. A post
is a record in your repository, and writing one takes two calls: start a session
with your handle and an app password, then write the record. The record holds
the text, a language tag, and a timestamp. The response hands back a URI worth
keeping, because that is the post's address.

Two details cost me a round trip. The API takes JSON and says so when you send
it something else. And writes go to your PDS, the server that actually holds
your repository, which you look up in your DID document instead of assuming it
is bsky.social. Mine is not. Worth checking once, then storing.

The app password is not the account password. It is generated under Settings,
it can be revoked on its own, and it cannot change account settings. That last
part matters when the credential is going to live somewhere you do not look.

Session tokens are short-lived, so the Worker starts a fresh one on every run.
Twice an hour, that is nothing.

## 300 graphemes and a link that works

The limit is 300 graphemes. Not characters, not bytes. An emoji is one, a
family emoji full of invisible joiners is still one, and a URL is as long as it
looks. So the builder counts graphemes, not string length.

The text is stored as plain text, which means the URL is not automatically a
link. A link is a separate annotation pointing at a byte range inside the text.
The 🔗 in front of the URL is several bytes wide, so a range computed by
character count lands a few characters into the URL and points at nothing. It is
the kind of bug that looks like a broken link rather than a misplaced one.

The formatter keeps the title and the link, then trims the description at a word
boundary. Current posts land between 136 and 254 graphemes, so the trim has not
fired yet. I wrote the test before I needed it.

## Watch the deployed feed, not the folder

Watching the content folder is tempting and wrong. Drafts live in the same
folder, marked as drafts, and are filtered out at build time. Watch the folder
and you announce a link that might not exist for another hour. Or ever.

The RSS feed is built from the same posts, excludes drafts, and only exists
after a deploy. If the feed has it, a reader can reach it. The cost is latency:
an announcement can trail a deploy by up to one interval. For a blog, that is
exactly what you want when a deploy breaks.

<figure>
  <img src="/blog/images/bluesky/profile.jpg" alt="The DeathSaves Bluesky profile showing the newest announcement posts in the title, description, and link format" width="1200" height="1640" decoding="async">
  <figcaption>The account the Worker posts to: title, description, and a link, in the fixed shape. The feed is the queue; the profile is the receipt.</figcaption>
</figure>

## Version one lived on my laptop

A single Node script with no dependencies, keeping state in a JSON file in my
home directory. The password was a plain text file on the Desktop. (Yes, really.) It
moved behind `600` and got deleted the moment it was not needed.

A scheduled job ran it every thirty minutes. It worked. The first thing it
announced was *Crypt Air and the quiet dungeon*, and the link came out clickable
on the first try, which felt better than it should have.

Then the obvious problem: the schedule only fires while my laptop is awake. A
blog announcement that depends on my machine is a bug with extra steps. Worse,
once a cloud version existed there would be two posters, two state files, and
one feed. That is not a duplicate risk you manage with timing. It is one you
delete.

## Version two: a Worker that does not need me

The site is a Cloudflare Pages project, and Pages cannot run a scheduled job.
(That is the whole reason for a second Worker.) Same account, same logic,
different floor to stand on.

- A cron trigger every thirty minutes.
- A KV namespace, one key per URL, written only after the post succeeds.
- One secret for the app password, uploaded from a file and never printed.
- Three plain settings: handle, server, and feed.

The HTTP handler cannot publish. It reports how many posts it can see and how
many are pending, can show the exact text it would send, and can start a session
to prove the password still works without returning the token. The schedule is
the only writer, so a curious crawler cannot post on my behalf.

## The eight-minute panic

Deployed, waited, checked. Nothing had run. The logs showed the requests I had
made by hand and zero scheduled runs. So I built a throwaway Worker with a
one-line scheduled handler. Also silent.

Then I stopped poking and read the page. (The answer had been in the
documentation the entire time.) Cron changes take several minutes to propagate,
up to fifteen, and runs are missed until they do. The first real tick landed 10
minutes 38 seconds after registration and correctly reported that it had posted
nothing, because the existing articles had already been written into KV. The
probe had done nothing wrong. It was early.

## Refusals

It will not post more than three links in one run. If the state is ever wiped,
that limit turns a timeline flood into a loud failure.

It will not backfill. The eight published posts were recorded before the first
tick, so the first thing the machine announces is the next thing I write.

And it will not record a URL before the post succeeds, so a failure retries on
the next tick instead of vanishing.

## What it does not do

No threads, no images (so no alt text to forget), no backoff beyond the next
tick, no queue, no approval step. If two runs are missed, the following one
posts everything still unseen and nothing is lost, because the feed is the
queue and the state is the receipt.

It does not write the post you are reading, either. That part is still me.

If you got here from Bluesky, the machinery announced it, which means the thing
described above ran at least once without anyone touching it. That was the whole
point.
