# Addendum 06 — batch history

I didn't pick either of your two options, because the system already answered this question once and the answer was "both, and they aren't duplicates."

## The reasoning

Studio has a **session run ledger** in a drawer *and* History exists for everything. Those aren't redundant — they're two different jobs:

- **Adjacent history** — the thing you just did, while you're still standing where you did it. Resume, check, reuse.
- **Archival history** — everything, searchable, when you're looking for something from three weeks ago.

Your founder asked "where do I see old batches?" **immediately after running his second batch** — i.e. standing in Bulk. That's a request for adjacent history. But "History becomes the one place all past work lives" is also correct, and giving it up would be wrong.

So Bulk gets a batch drawer that is *literally Studio's ledger drawer pattern*, and History later gets a Batches scope showing the same rows unbounded. **One row component, two mounts** — that should make your build smaller, not bigger.

Where the interim went wrong isn't the popover; it's that it showed no media. Every row here leads with result thumbnails.

## Files

```
screens/bulk-batches.html      Bulk with the drawer expanded
screens/bulk.html              updated — collapsed strip is now the default state
screens/history-batches.html   the Batches scope, same row unbounded (previews the History drop)
screens/lightbox-lean.html     your lean result lightbox, designed
screens/batch-monitor.html     updated — `Batches ▾` chip retained here
screens/batch-cancelled.html   updated — same
```

## The batch drawer

236px, collapsible, sticky header — same vocabulary as Studio's ledger so it needs no explaining. **Collapsed is the default in Bulk**: a 32px strip reading `Batches · 14 · 1 running · last run 12 min ago · expand ▸`. Staging a batch is what Bulk is for, so the grid keeps its space until you ask. The strip is always visible, which is what the popover failed at — the founder's question stops being askable.

Scope chips `This week / All` mirror the ledger's `Session / All history`.

### How a 500-image batch summarises at a glance

Left to right: **thumb strip** (5 results at 26×35 + a `+249` chip) · name or `batch 5a2d` with its input chips · **composition bar** · counts · cost · when · status · actions.

The composition bar is the answer to your question. It's the monitor's aggregate track shrunk to 140px: green done, ink running, red failed, and — for cancelled batches — a **hatched** remainder for work that will never happen. Same colour language as the monitor, so a user reads a batch row and a batch screen with one vocabulary. Under it, `87 of 254 · 12 failed` in mono.

That means the five statuses are legible **twice**: as a pill, and as a shape. Scanning fourteen rows you read the bars, not the words.

### Status treatments

`preparing` and `cancelled` are both grey pills — one hasn't started, one won't continue; neither is a failure. `running` is ink, `done` is green. A batch with failures shows the count in its bar label regardless of status, because a "done" batch with 12 failures is not the same object as a clean one. A `preparing` batch has no thumbs yet: five dashed slots and its total, so the row's shape is stable from the moment it's created.

### Empty state

`No batches yet · run one from Bulk · ⌘⏎` — shown in the History card's inspector for reference.

### The top-bar chip

**Dies in Bulk, survives in the Batch monitor.** In Bulk the drawer supersedes it — two paths to the same list is clutter. In the monitor there's no drawer and you're deep in one batch, so `Batches ▾` is the way back out. Both are drawn.

## History · batches scope

Included now so you can see the row reused rather than take my word for it. Scope switch `Generations | Batches | Describes`, search, status and template filters, a running total in the header, and rows **grouped by day** with per-day counts. Same row, taller: 8 thumbs at 29×39, one more input chip.

This is a preview, not the History drop — Generations and Describes scopes come with it.

## Lean lightbox — no veto, one change

Your read is right and it's the correct call: no meta rail, since a bulk result's params are the *batch's* params and repeating them 254 times is noise.

The one change: with the rail gone, its actions have nowhere to live, so **Pin / Reuse / Download move onto the top bar** as glass chips beside Close. The repeat cycler sits on the left next to the source id as `1 / 2`, and I've added `1–9` as a direct jump — with 6 repeats, cycling is four clicks to reach the last one.

Unfinished sources render as the **dimmed source image with the status word over it**, not an empty box. You already have the source; showing it tells the user which item they're on while it works.

Keyboard hint moves to a line above the filmstrip, since there's no footer to hold it.

## Video-frames mode — already designed

Worth flagging in case it crossed with your notes: this shipped in **ADDENDUM-05** as `screens/bulk-video-frames.html`. It's a 5-across frame-picker grid rather than your 3-across cells — scrubbing needs a target you can hit — plus `Scrub all to 00:00` and `Use middle frame` for batches too large to scrub by hand. If you've already built the 3-across version, mine supersedes it; if not, build from that file.

## Nothing outstanding from you

Next drop: Describe · History (full) · Login/signup · Credits.
