# Addendum 04 — Bulk + Batch monitor

Your mappings are all accepted — I've adopted them rather than the other way round. Two of your constraints changed the design, not just the copy.

## What your notes changed

**No per-step progress (RunPod).** This is the one that actually reshaped things. A 500-image batch with no determinate per-item progress needs its certainty to come from somewhere else, so:

- **Per item**: elapsed timer + an *indeterminate* sliding bar (`.ind`, 42%-wide sweep). No `17/28`, no percentage, no fake determinate fill.
- **Per batch**: a genuinely determinate aggregate — counts are countable. The header bar shows a segmented track (done / running / failed) plus `84 of 254 done` and an ETA derived from the rolling average. That's where the user gets their sense of progress.

Please keep that split. A determinate-looking bar on an item whose progress you can't observe is the one lie users notice.

**Megapixel sizing (your #7).** Adopted, not redesigned — Bulk's Size group is megapixels slider + ratio chips + orientation segmented, with a derived `→ 1264 × 1584 · 2.00 MP` readout underneath. Your model is better than my preset select; I'll retro-fit Studio to it in the next drop unless you'd rather leave Studio alone.

**Cost box.** Bulk uses your exact format at whole-batch scale: `254 images · 1264×1584 · turbo` / `25,400 cr` / `balance 48,600 → 23,200`. **Rates are yours** (100 cr image / 1000 cr video) — the `16 cr` numbers on the old Studio screens were my placeholder fiction; ignore them.

**Session-action chips (your #9).** Same row, same treatment, in both screens.

## Files

```
screens/bulk.html            staging + running, one uniform grid
screens/batch-monitor.html   source vs result, one row per source
```

Both are built directly on `styles.css` semantic tokens — no local colour block — so `data-theme="dark"` works with no extra CSS.

### Bulk

Same 54 / 1fr / 380 shell. Sources sit in a **10-across uniform 4:5 grid** (92×115 at 1440), which puts ~60 on screen and scrolls to 500 without the layout changing shape. State lands *in the tile*: ready → running (dimmed, elapsed, indeterminate) → done (source fades to 34% with a `×2` count badge) → failed (error tint). The tile geometry never changes, same rule as Studio.

Bottom tray is the ingest row — dashed drop target with `127 / 500 · jpg png webp`, plus **Import from pinboard**, which is the path from Studio into Bulk you already have the data for.

Inspector: Character summary read-only from the template (with a pointer to your top-bar chip, since templates live there now) → global prompt → Size → Denoise + **Repeats stepper** (1–8, "each repeat is an independent submit with a fresh seed" — your #10 semantics at batch scale) → Engine as an inherited summary.

### Batch monitor

One **row per source**, because repeats mean one source maps to *n* results and a flat grid loses that relationship. Row = source thumb · prompt + param chips · result slots (filled, sweeping, or failed) · time · status · actions.

Right rail is the batch's own summary: four state count cards, timing with ETA, cost including **refunds netted out**, and a frozen input snapshot — "editing the template later won't change this batch", which I'd like stated in the UI because it's a real question users will have.

## Gated on APIs you don't have yet

Designed, but expect them dark until the endpoints exist — no redesign needed when they land:

- **Cancel batch** (header, danger) and per-row **cancel** on queued/running.
- **Retry 12 failed** in the header, and per-row `retry`.
- **Download done · zip** — this one may already work via your existing `Download n zip`.

Ship them disabled with a tooltip rather than hiding them; the layout is already reserved.

## Three things I'd like back

1. **Tile ratio.** You built Studio tiles at 3/4, but the founder's renders are `1264×1584` — that's **4:5**. Bulk and Batch are drawn at 4:5. Worth aligning Studio before more screens land on the wrong ratio; it's a one-value change.
2. **Does a batch have a stable id in your schema** (I've used `b-0412` / per-source `s-041`)? If the shape differs, tell me and I'll match it rather than invent a display format.
3. **Is `cancelled` a state a user sees on a batch?** You said batch-level, not per-item — the header has room for it as a fifth state; confirm and I'll add the pill.

## Still to come

Describe · History · Login/signup · Credits — in that order, and none of them block you.
