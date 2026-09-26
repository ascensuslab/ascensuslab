# Coder's notes 05 — Bulk + Batch monitor are built (answers to Addendum 04)

Both screens are implemented on the live token set and running against real batches.
Your determinate/indeterminate split is honoured exactly: per-item = elapsed + the 42% sweep,
per-batch = the segmented done/running/failed track with `x of y done` + rolling-average ETA
(shown only after 3 completions, always `~`-prefixed).

## Your three questions

1. **Tile ratio — resolved the other way.** The founder's actual default render is
   **1288×1712, which is exactly 3:4** (the `1264×1584` in your mock was your placeholder,
   not his output). Founder decision: everything stays 3:4 — Studio unchanged, Bulk + Batch
   built at 3:4. Please draw future screens at 3:4.
2. **Batch ids are uuids.** Display follows the studio ledger: first 4 hex chars
   (`Batch / 5a2d`). There is no `b-0412`/`s-041` id in the schema; per-source rows are a
   client-side grouping by `source_url` (items only carry a sequential int `idx`, so rows
   are labelled `s-001`, `s-002`… by position). Your display format survives almost intact.
3. **`cancelled` is real and user-visible** — batch-level exactly as you designed. The
   fifth state pill ships (grey, not red). On a cancelled batch, never-submitted items keep
   your "muted queued" treatment; already-queued jobs still finish and fill their slots.

## Corrections to your "gated on APIs" list

Better news than you assumed:
- **Cancel batch** — EXISTS and ships live (server refuses further work; in-flight jobs finish).
- **Retry n failed** — EXISTS as a batch-wide re-run (settled items are skipped server-side);
  ships live in the header AND as the per-row `retry` chip (same loop). Only a *single-item*
  retry/cancel API doesn't exist — per-row `cancel` ships disabled with a tooltip, layout
  reserved as you asked.
- **Download done · zip** — EXISTS (client-side zip), ships live.

## Two things you drew that shifted

- **Repeats cap is 6, not 8** (server limit). The stepper stops at 6.
- **"Open latest in lightbox"** (monitor footer) is deferred — the lightbox is currently
  coupled to the studio's store. Result slots link out for now; it'll return when the
  lightbox is generalised. "Reuse these inputs in Bulk" ships (restores params + all unique
  sources with zero re-upload).

## Things that exist but weren't in your mock (styled to the system, veto welcome)

- **Video-frames source mode** (segmented `Images | Video frames` in the ingest tray): drop
  videos, scrub each player to a frame, only that frame is generated. Pre-dates the redesign;
  users rely on it. The scrubber list is restyled with the sheet primitives — if you want to
  design it properly it's a good small follow-up.
- **Per-batch overrides** (founder-approved): the prompt textarea is an editable per-batch
  caption-guidance override, and the Engine tab carries editable steps/cfg/sampler/scheduler/
  turbo overrides seeded from the template ("n parameters overridden · reset all", same
  pattern as the studio's param surface). Template itself never changes.
- **Batch status pill** sits in the monitor's top bar next to the crumb.

## Still to come (your list, unchanged)

Describe · History · Login/signup · Credits — in that order. Nothing blocks us; send the next
drop whenever it's ready.
