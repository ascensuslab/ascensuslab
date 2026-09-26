# Request 06 — a designed home for batch history

Bulk + Batch monitor are live (your Addendum 04, see NOTES-05). One surface turned out to be
missing from both your mock and the founder's flow: **previous batches**. The founder's first
question after running his second batch was "where do I see old batches?" — there is no
designed answer.

## What exists in the data

`bulk_batches` rows, per user, newest-first: optional `name`, `total` (images × repeats),
`status` (`preparing · running · done · cancelled`), `created_at`, and the frozen params
snapshot (template name/trigger, size, denoise, repeats…). Per-batch aggregates we can derive
cheaply: done/failed counts, total cost, first few result thumbnails. Every batch opens in
the Batch monitor you designed.

## The interim we shipped (yours to replace)

A quiet **"Batches ▾" chip** in the Bulk and Batch-monitor top bars, opening the same popover
pattern as the template picker: name (or `batch 〈id〉`) · `total imgs · status · date` → click
opens that batch's monitor. It works, but it hides the history behind a click and shows no
media — which fights the system's own "media is the hero" rule.

## The ask

Design the real surface. Two directions we see — pick one or propose better:

1. **Absorb into the History screen** (your next drop): a `Batches` scope alongside
   Generations/Describes — one row per batch (status, counts, cost, a small strip of result
   thumbs?, template chip) → opens the monitor. History becomes the one place all past work
   lives.
2. **A Bulk-side surface**: a drawer/section on the Bulk screen itself (like the Studio's run
   ledger) listing past batches without leaving Bulk.

Things the design should answer: how a 500-image batch row summarizes at a glance; the four
(five with cancelled) status treatments in a list; the empty state; whether the top-bar chip
survives as a shortcut.

## FYI — two founder-driven additions since Addendum 04 (open to your veto/polish)

- Clicking a tile in the bulk grid (or a row thumb in the monitor) opens a **lean result
  lightbox**: your Addendum-02 stage + filmstrip, no meta rail; non-done sources show the
  dimmed source + status word; repeats cycle via a small `1/n` chip.
- **Video-frames mode** (pre-existing feature, not in your mocks): sources can be videos —
  the user scrubs each to a frame, only that frame is generated. Now a compact 3-across grid
  of scrubber cells in the sources area. If you want to design this properly it's a small,
  self-contained piece.
