# Discord bot hosting and capacity

Status: **trial hosting decided; M4 image and runbook shipped**. Prices checked
December 2026; re-check before committing. Design: `DESIGN.md`; operations:
`RUNBOOK.md`.

## Decision (2026-12-07)

**RackNerd 6 GB KVM, Chicago, $89.99/yr.** Target: **2–5 testers**.

The 4 GB would have been enough for the trial, but the 6 GB is the better buy
for growth: 6 vCPU instead of 3, 6 GB instead of 4 GB, 100 GB instead of 60 GB,
and 12 TB instead of 7 TB for $30/year more ($2.50/month). It is the value pick
in the lineup and the same node you would add more of at 1,000 users.

For the trial: one process, one node, in-memory state, no Redis, no sharding,
and no Discord App Verification (under 100 servers). Skip the 2 GB; a second
machine adds ops for no benefit at this size. If you want a staging
environment, run the bot locally against a test guild.

At 2–5 users the peak is 1–2 streams, a few GB of egress per month, and a
handful of percent of one core. The 6 GB box is mostly idle, which is the
point: the trial should test the bot, not the host. The extra headroom also
lets you load-test 50–100 synthetic streams before inviting more users.

One guild can hold only one active voice connection at a time. If the testers
play simultaneously, have each DM invite the bot to their **own** server, not
all share one server with multiple voice channels.

## What a "user" means here

One **DM running the bot in their own Discord server**, with one active voice
channel at a time. Players listening in that channel share the same stream and
add no egress. If several DMs share a server, the bot uses fewer connections
than users. Voice does not work in DMs, so a "user" is always a guild session.

The unit that costs money is the **active voice connection**, not the number of
people listening.

## Demand model

| Assumption | Value |
|---|---|
| Sessions per user per week | 2 |
| Session length | 3 hours |
| Total per user per week | 6 hours, all inside 6 pm–midnight Central |
| Weekly window | 42 hours (7 × 6) |
| Average concurrency in-window | 6 / 42 ≈ **14% of users** |
| Peak factor (games cluster 7:30–10:30 pm) | ~2× average |
| Planning peak | **30% of users** |
| Monthly stream-hours per user | 6 h/week × 4.33 ≈ **26 hours** |
| Egress at 96 kbps stereo | **43.2 MB per stream-hour** |
| Egress at 64 kbps stereo | **28.8 MB per stream-hour** |

Discord channels default to 64 kbps and cap at 96 kbps on an unboosted
server; the DM has to raise the channel to get 96. The tables below use 96
kbps, so egress is an **upper bound**. At the 64 kbps default, 1,000 users is
about 0.75 TB/month instead of 1.12 TB.

Planning numbers:

| Total users | Peak streams (30%) | Stream-hours / month | Egress / month @96k | CPU, with headroom | RAM | Shape |
|---:|---:|---:|---:|---:|---:|---|
| 1 | 1 | 26 | 1.1 GB | < 1 core | < 1 GB | anything |
| 10 | 3 | 260 | 11 GB | ~1 core | 1–2 GB | one small VPS |
| 100 | 30 | 2,600 | 112 GB | ~3–4 cores | 2–4 GB | one 4c/8GB |
| 1,000 | 300 | 26,000 | 1.12 TB | 10–15 cores | 8–16 GB | 4–5 nodes (6 GB) |

Rules of thumb behind the CPU and RAM columns:

- Opus encode plus mixing: roughly **1 modern core per 40–60 streams**. Plan
  1 per 25 so a crossfade, a burst of stingers, or a noisy neighbor does not
  show up as a dropout.
- **15–25 MB per active stream**, plus 1–2 GB of Node and process overhead, plus
  the shared PCM cache (about 11.5 MB per 60 s scene; 76 scenes ≈ 874 MB if all
  resident, so LRU 6–10 hot scenes per node).
- Shared-vCPU plans vary. Measure on the actual host with 10 simulated
  connections before trusting any table.

Two reality checks:

- If usage concentrates on one night (Sunday 8 pm), peak can exceed 30%.
  Size the 1,000-user deployment for **400 streams** and you will not rebuild
  it in a month.
- 64 kbps cuts egress by a third and is fine for ambience. Test it against
  96 kbps on a real table before optimizing for bandwidth; at these sizes
  compute is the larger cost anyway.

## Hosting options by tier

### Concrete option: RackNerd holiday plans

Five annual KVM plans are listed, all with full root, one IPv4, a 1 Gbps port,
and Docker support. Per RackNerd's FAQ, the specials renew at the same rate for
life.

| Plan | Specs | Price | Equivalent | $/vCPU/yr | Good for |
|---|---|---|---|---|---|
| 1 GB | 1 vCPU, 1 GB, 20 GB SSD, 3 TB/mo | $21.99/yr | **$1.83/mo** | $21.99 | one table, minimum viable |
| 2 GB | 2 vCPU, 2 GB, 35 GB SSD, 5 TB/mo | $35.99/yr | **$3.00/mo** | $18.00 | 1–10 users, staging |
| 4 GB | 3 vCPU, 4 GB, 60 GB SSD, 7 TB/mo | $59.99/yr | **$5.00/mo** | $20.00 | 100 users on one box |
| **6 GB** | **6 vCPU, 6 GB, 100 GB SSD, 12 TB/mo** | **$89.99/yr** | **$7.50/mo** | **$15.00** | 100 users with CPU headroom; 1,000-user node |
| 8 GB | 7 vCPU, 8 GB, 150 GB SSD, 20 TB/mo | $119.99/yr | **$10.00/mo** | $17.14 | 1,000-user node with RAM/bandwidth headroom |

The **6 GB is the value pick**: it doubles the 4 GB's vCPU count for 1.5× the
price, and it has the best cost per core in the lineup. The 4 GB and 8 GB are
also $15/GB/year; the 1 GB and 2 GB are the worst value per core but the
cheapest entry points.

**Hetzner reality check.** The numbers I quoted earlier were EU list prices,
and they are not a practical fallback right now. On Hetzner's own site every
Cost-Optimized plan (CX23 €5.99, CX33 €8.99, CX43 €16.49) is marked **"not
available"** today, the CPX plans show the same note, and the CX line is
EU-only. US locations are Regular Performance only and cost far more: CPX11
(2 vCPU / 2 GB / 1 TB) €17.99/mo, CPX21 (3 vCPU / 4 GB / 2 TB) €32.49/mo,
CPX31 (4 vCPU / 8 GB / 3 TB) €62.99/mo.
Against the RackNerd 6 GB at $7.50/mo with 6 vCPU / 6 GB / 12 TB, US Hetzner is
3–10× the price for less; the EU CX line is closer, but you cannot currently
provision it. Do not plan around the cheap Hetzner boxes unless you are in the
EU and can actually order one.

Bandwidth is a non-issue: 100 users need 112 GB/month, and even a 6 GB node
carrying 100 concurrent streams around the clock would use about 3.1 TB — inside
the 4 GB's 7 TB and well inside the 6 GB's 12 TB. The trade-offs are real,
though:

- **Shared vCPU on a budget host.** Derate the CPU column by 30–50% until you
  measure. The 6-vCPU plan is not six dedicated cores; noisy neighbors are
  possible, especially in the evening window when other tenants are busy.
- **Annual prepay, no meaningful SLA.** The specials renew at the same rate, so
  the price risk is low; the availability risk is not zero. Keep everything
  rebuildable from git and treat the VPS as replaceable.
- **Pick the location for the table.** For 6 pm–midnight Central, Chicago or
  Dallas is the right default; New York is fine for an Eastern audience. The
  bot's audio goes to Discord's voice server, so a US-central host keeps the
  path short.
- **KVM and Docker are fine.** The plan can run the Node container, ffmpeg, and
  native Opus. One IPv4 is included; the ctrl firewall filters inbound traffic,
  which the bot does not need anyway.
- **No managed backups or snapshots in the promo.** Keep the Dockerfile, config,
  and deploy script in the repo; audio is re-downloaded from the site.

**Verdict:** for a single box that covers 1–100 users with room for a noisy
neighbor, buy the **6 GB at $89.99/yr**. If $30/year matters more than CPU
headroom, the **4 GB at $59.99/yr** is the floor I would buy — not the 2 GB.
The **2 GB at $35.99** is a good staging or failover box; the **1 GB at
$21.99** is viable for exactly one table, but it has no room to grow. Skip the
8 GB until you are buying for 1,000 users.

### 1 user

| Option | Cost | Notes |
|---|---|---|
| Raspberry Pi 4/5 or an always-on mini PC | $0 incremental | Best if one is already running. Power and home uptime are the real cost; NAT is fine because the bot only makes outbound connections. |
| RackNerd 1 GB | $1.83/mo ($21.99/yr) | The cheapest cloud option. Enough for one stream if the bot uses the shared PCM cache, not per-guild ffmpeg. |
| RackNerd 2 GB | $3/mo ($35.99/yr) | The safe single-table floor; doubles RAM, CPU, and transfer for $14/yr more. |
| Fly.io `shared-cpu-1x` 512 MB | $3.69/mo | 256 MB is too tight once Node, native Opus, and two PCM decks are in memory. 1 GB is $6.70. |
| Hetzner CX23 (EU only) | €5.99/mo | Only if you can actually provision it; the plan is currently "not available" and US locations do not offer the CX line. |
| Oracle Cloud Always Free | $0 | 4 Ampere cores / 24 GB if capacity is available. Availability and reclamation are the catch. |
| Discord bot hosts (PebbleHost, Sparked) | ~$3–6/mo | 1–2 GB RAM. Fine for one bot; less control over the container and ffmpeg. |

### 10 users

| Option | Cost | Notes |
|---|---|---|
| RackNerd 2 GB | $3/mo ($35.99/yr) | Three peak streams is a light load. |
| RackNerd 4 GB | $5/mo ($59.99/yr) | More headroom than needed, but the better long-term buy. |
| RackNerd 6 GB | $7.50/mo ($89.99/yr) | The value pick if you want one box to carry you to 100 users. |
| Hetzner CX23 (EU only) | €5.99/mo | Only if you can provision it; currently "not available" and not offered in the US. |
| Fly.io 1 GB | $6.70/mo | Simple deploys, no server maintenance. |
| DigitalOcean 1–2 GB | $6–12/mo | More expensive than RackNerd, good docs and regions. |

One instance. No sharding, no Redis, no load balancer.

### 100 users

| Option | Cost | Notes |
|---|---|---|
| RackNerd 4 GB | $5/mo ($59.99/yr) | 30 peak streams on 3 shared vCPU. Likely fine; load-test before trusting it. |
| RackNerd 6 GB | $7.50/mo ($89.99/yr) | The comfortable pick: 6 vCPU and 6 GB give real headroom for crossfades and noisy neighbors. |
| 2 × RackNerd 4 GB | $10/mo ($119.98/yr) | Rolling deploys and a failure story once people depend on it. |
| Hetzner CX33 (EU only) | €8.99/mo | 4 vCPU, 8 GB, 20 TB, if available. Currently "not available"; US CPX31 is €62.99/mo. |
| DigitalOcean 4c/8GB | $48/mo | Same shape as a CX33, far higher price than RackNerd. |
| Fly.io 2 GB shared | $13.39/mo | CPU may be tight at 30 streams; `performance-1x` at $33 is safer. |

112 GB of egress is inside every allowance here, including RackNerd's 7 TB.
The operational gate at this tier is Discord, not the host: **App Verification
is required to grow past 100 servers**, and the team owner has to verify
identity through Stripe. Start that before the bot is full. Verification keys
off guild count, not user count — 100 users in 100 servers is the line; 100
users in 20 servers is not.

### 1,000 users

| Option | Cost | Notes |
|---|---|---|
| 4 × RackNerd 6 GB | $30/mo ($359.96/yr) | 300 streams at 75 per node; the safe starting layout. |
| 5 × RackNerd 6 GB | $37.50/mo ($449.95/yr) | 400 streams at 80 per node. |
| 3 × RackNerd 6 GB | $22.50/mo ($269.97/yr) | Only if the load test holds 100 streams per node with headroom. |
| 3 × RackNerd 8 GB | $30/mo ($359.97/yr) | 300 streams at 100 per node; 7 vCPU each, fewer nodes. |
| 5–6 × RackNerd 4 GB | $25–30/mo ($300–360/yr) | More nodes, more failure granularity, weaker per node. |
| Hetzner EU CX fleet (if available) | ~€27/mo for 3 × CX33 | Only if you can provision it. The CX line is EU-only and currently unavailable; do not count on it. |
| Fly.io | ~$200–400/mo | Convenience premium at this scale. |
| Cloudflare Containers | ~$500+/mo | See below; not cost-competitive for always-on voice. |

The 1.12 TB of monthly egress fits inside every option. With 4 × RackNerd 6 GB
it is about 280 GB per node per month, far below the 12 TB allowance. On Fly it
is about $22/mo; on Cloudflare Containers about $2.50 over the included 1 TB.
Egress is not the problem at any tier; always-on CPU and ops time are.

At 1,000 users, distribute guilds with Discord sharding:

- Run 4 shards (or 8) even though the minimum at 1,000 guilds is 1, and put one
  shard process per node. Each shard owns its guilds and their voice connections.
- Discord routes commands and events to the owning shard, so no custom hash ring
  is needed for voice. A shared Redis is only for state that must survive a guild
  moving between shards (scene, channel, volume).
- The 2,500-guild number is the minimum shard threshold, not a ceiling. Extra
  shards are how you scale voice across nodes before you reach it.

Budget **5–10 hours a month** for deploys, alerts, reconnect bugs, and Discord
changes. That is the real cost of this tier, not the servers.

## Hyperscaler check: AWS and Google Cloud

Both can run the bot, but this workload is a bad match for their pricing
models: a long-lived outbound Gateway websocket, a long-lived UDP voice
connection, steady low CPU, and about 1 TB/month of egress at 1,000 users.
That is a commodity VPS workload, and the hyperscalers charge for it
accordingly.

### AWS

| Option | Specs | Price | Fit |
|---|---|---|---|
| Lightsail 1 GB | 2 vCPU, 1 GB, 40 GB, 2 TB | $7/mo | 1–10 users; the simplest AWS entry |
| Lightsail 2 GB | 2 vCPU, 2 GB, 60 GB, 3 TB | $12/mo | 10–50 users |
| Lightsail 4 GB | 2 vCPU, 4 GB, 80 GB, 4 TB | $24/mo | 100 users, if 2 shared vCPU holds ~30 streams |
| Lightsail 8 GB | 2 vCPU, 8 GB, 160 GB, 5 TB | $44/mo | ~35–40 streams per node; eight or more for 1,000 users |
| EC2 `t4g.medium` | 2 vCPU, 4 GB | ~$25/mo + EBS + egress | 100 users; more control than Lightsail |
| EC2 `t4g.large` | 2 vCPU, 8 GB | ~$49/mo + EBS + egress | ~35–40 streams per node; eight or more for 1,000 users |
| Fargate | 0.25 vCPU, 0.5 GB | ~$9/mo + egress | 1–10 users only; no persistent disk, more moving parts |
| Fargate | 1 vCPU, 2 GB | ~$36/mo + egress | Not competitive at steady state |

AWS egress: the first 100 GB/month is free, then **$0.09/GB** to 10 TB. That
is about $1/month at 100 users and **about $92/month at 1,000 users**. EC2 adds
EBS (about $2.40/month for 30 GB gp3). Lightsail includes 1–5 TB per instance,
so a multi-node Lightsail layout can absorb the 1.12 TB without overage.

### Google Cloud

| Option | Specs | Price | Fit |
|---|---|---|---|
| Compute Engine `e2-micro` | 2 shared vCPU, 1 GB | **$0** in the Always Free tier (us-west1, us-central1, us-east1) | One table; 1 GB egress included, then $0.12/GB |
| Compute Engine `e2-medium` | 2 vCPU, 4 GB | ~$25/mo + disk + egress | 100 users |
| Compute Engine `e2-standard-2` | 2 vCPU, 8 GB | ~$49/mo + disk + egress | ~35–40 streams per node; eight or more for 1,000 users |
| Cloud Run worker pool | 1 vCPU, 512 MB, always on | ~$60/mo + egress | Worse than a VM; UDP voice needs a VPC path |

GCP egress is the expensive part: Premium tier is **$0.12/GB** after 1 GB free
(~$13/month at 100 users, **~$134/month at 1,000**). Standard tier is $0.085/GB
after 200 GB free (~$0 at 100 users, ~$78/month at 1,000). Either way it dwarfs
the RackNerd bill.

### Serverless is the wrong shape

- **Cloud Run services** are request-driven and their ambient networking does
  not support UDP; a Discord voice connection is not an HTTP request.
- **Cloud Run worker pools** are the closest fit — always-on background CPU,
  no public endpoint — but you pay for a vCPU around the clock (~$60/vCPU-month)
  and still have to route UDP through a VPC.
- **Fargate** supports UDP with `awsvpc`, but it has no persistent storage and
  costs more than EC2 at 24/7 utilization. **App Runner** is request-driven and
  not suitable.

### Verdict

| Users | RackNerd | AWS Lightsail | AWS EC2 | GCP |
|---:|---|---|---|---|
| 1 | $1.83/mo | $7/mo | ~$15/mo | **$0** (e2-micro free tier) |
| 100 | $5–7.50/mo | $24/mo | ~$28/mo | ~$40/mo |
| 1,000 | $30–37.50/mo | ~$350/mo | ~$500/mo | ~$550/mo |

Hyperscalers make sense if you need an SLA, IAM, compliance, consolidated
billing, or a global footprint. For a free, open-source tabletop ambience bot,
they are about **3–5× the cost at 100 users and 10–17× at 1,000** on the
conservative CPU model. The one exception is GCP's Always Free `e2-micro` for
a single table; it is the best free option after Oracle's Always Free tier.

## Cloudflare Containers

Tempting because the site is already on Cloudflare, and Containers can run
long-lived processes (Workers cannot hold the Gateway websocket). The pricing
is the problem for an always-on voice bot:

- CPU: $0.000020 per vCPU-second ≈ **$52 per vCPU-month**.
- Memory: $0.0000025 per GiB-second ≈ **$6.48 per GiB-month**.
- Egress: $0.025/GB in North America/Europe, 1 TB included.

So the smallest useful container (0.25 vCPU, 1 GiB) is roughly **$19/mo**, and
8 vCPU + 16 GiB is roughly **$520/mo**. That is fine for 1–10 users if stack
cohesion is worth the premium; it is not the right host at 100+.

Also verify **UDP egress** to Discord voice before choosing it. Discord voice
uses UDP for audio; if the platform blocks or restricts it, the connection may
fail or fall back to TCP with worse behavior. Scale-to-zero is also not an
option: the gateway connection has to stay up.

## Cost summary

| Users | Cheapest sane | Comfortable | Main non-host cost |
|---:|---|---|---|
| 1 | $1.83/mo (RackNerd 1 GB) | $3/mo (RackNerd 2 GB) | none |
| 10 | $3/mo (RackNerd 2 GB) | $7.50/mo (RackNerd 6 GB) | none |
| 100 | $5/mo (RackNerd 4 GB) | $7.50–10/mo (RackNerd 6 GB, or 2 × 4 GB) | Discord verification + support |
| 1,000 | $30/mo (4 × RackNerd 6 GB, 300 streams) | $37.50/mo (5 × 6 GB, 400 streams) | 5–10 h/mo ops, verification, support |

## Recommended path

1. **Trial (2–5 testers):** the chosen RackNerd **6 GB** in Chicago. Docker,
   in-memory state, no sharding, no Redis. Ship M1–M4 and run a 6-hour soak.
   Have each tester invite the bot to their own server; one guild can only hold
   one active voice connection at a time.
2. **100 users:** keep the 6 GB; one node handles ~30 peak streams. Add a
   second 6 GB and run **two shards** when you need rolling deploys/failure
   coverage, or when peak streams pass 50–60 (usually 150–250 users). Start App
   Verification at 100 guilds.
3. **1,000 users:** four 6 GB nodes for the 300-stream case, five for the
   400-stream planning case, running four to eight shards plus Redis for shared
   state. Three 8 GB nodes are the alternative if you prefer fewer boxes. Decide
   after the load test, not before. Keep the audio on the site/CDN so the bot
   nodes stay stateless.

Do the load test before buying the fleet: run N synthetic voice connections on
one node and watch CPU steal and RSS. If a 6 GB node holds 75–100 streams with
headroom, four nodes cover 300. If it holds 50, you need six nodes; at that
point re-evaluate a larger provider, but note that Hetzner's US plans are not
cheaper than RackNerd's promo.

## Scale-up triggers

Upgrade on measured headroom and risk, not on total user count. The unit that
matters is **concurrent voice connections**, not registered users.

| Signal | Trigger | Action |
|---|---|---|
| Peak streams per node | > 50–60 | Add a shard and a node |
| CPU | > 60% sustained for a week, or steal > 10% | Add a node; if chronic, change hosts |
| RSS | > 70% of 6 GB | Cap the PCM cache; then add a node |
| Voice quality | Dropouts, stutters, rising reconnect rate | Investigate first; adding CPU may hide a bug |
| Guild count | 2,500 | More shards (you are already sharded) |
| Single-host failure | Would take down paying users | Warm standby |
| Deploy | Cannot deploy without a gap | Second node + rolling shard restarts |

| Stage | Users / guilds | Layout | Move on when |
|---|---|---|---|
| Trial | 2–5 | 1 × 6 GB, 1 shard | You have feedback, not traffic |
| Growth | 50–200 | 1 × 6 GB, 1 shard; measure | 50–60 peak streams, or CPU > 60% |
| Redundant | 150–300 | 2 × 6 GB, 2 shards | 120–150 peak streams |
| Scaled | 300–600 | 3–4 × 6 GB, 3–4 shards | 200–250 peak streams |
| Large | 600–1,000 | 4–5 × 6 GB, 4–8 shards + Redis | 300–400 streams or 2,500 guilds |
| Service | 2,500+ | 8+ shards, SLA provider, on-call | Operational decision |

Three rules:

- **Scale out, not up.** Two 6 GB nodes beat one 12 GB box for reliability and
  rolling deploys. A bigger box only makes sense after you have measured
  per-node density and want fewer shards.
- **The first upgrade is a second 6 GB node**, around 150–250 users or when peak
  streams pass 50–60 — not at 100 users, where you are at roughly 30 streams.
- **The first reliability upgrade is a warm standby**; add it when an outage
  would be unacceptable, not before 100 users.

Change providers when a single host outage is unacceptable, when CPU steal is
chronic, or when support/SLA/region becomes a requirement. Specs alone are not
a reason to migrate.

## Closing note

The hosting choice is reversible at every tier. The hard-to-reverse decisions
are the audio mixer design and the public-bot obligations, so settle those
first.
