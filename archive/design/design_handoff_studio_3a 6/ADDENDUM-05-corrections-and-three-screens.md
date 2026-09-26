# Addendum 05 — corrections applied, plus three screens you asked about

All five of your corrections are in. Two of them changed drawings, not just numbers.

## Ratio: settled at 3:4, everything reverted

Founder's call, and the bundle now matches it end to end — Studio, lightbox, Bulk, Batch, the size variants, `.rs-tile` in `components/sheet.css`, and the prose in `README.md` / `ADDENDUM-01` / `ADDENDUM-04`. **Nothing in this bundle says 4:5 any more.** Future screens will be drawn at 3:4.

One thing for the record, not a reopening: the 24 sample renders the founder handed me measure `1264×1584`. Those are what I mocked against, which is where 4:5 came from — not a placeholder I invented. If those files are representative of anything users actually produce, `object-fit: cover` in a 3:4 tile crops ~6% off their height. Harmless, and you should ship 3:4 regardless — just don't be surprised if a founder render looks slightly tighter in-grid than in the lightbox, which letterboxes with `contain`.

## Corrections applied

- **Repeats cap 6.** Stepper stops at 6; hint reads "Max 6."
- **Batch ids.** Crumb is `Batch / 5a2d`, full uuid short-form repeated in the sub-line. Per-source rows are `s-001`, `s-002`… by position, exactly your grouping.
- **`cancelled` shipped as the fifth state** — see the new screen below.
- **Live-vs-gated corrected.** Cancel batch, Retry n failed (header *and* per-row chip) and Download · zip are drawn as live. **Only per-row `cancel` is disabled**, at 42% with a tooltip naming why — layout reserved, as agreed.
- **"Open latest in lightbox" removed** from the monitor footer; replaced with a line telling users result slots link out. "Reuse these inputs in Bulk" stays.

## Three screens added

```
screens/bulk-video-frames.html   the second source mode, designed properly
screens/bulk-engine.html         the per-batch override surface
screens/batch-cancelled.html     the fifth state
```

### Bulk · video frames

No veto — it's a good feature and it deserved better than a restyled list. The ingest tray now leads with a segmented `Images | Video frames`, which makes the mode a *property of the batch* rather than a hidden consequence of what you dropped.

In video mode the grid becomes **5-across frame pickers** instead of 10-across thumbs, because scrubbing needs a target you can actually hit. Each card is the chosen frame at 3:4, a scrub track with a thin playhead, and a mono readout of `00:03.20 / 96 of 360`. The chosen frame number also sits on the media as a glass chip, so it survives when the card is scanned rather than read.

Two batch-level affordances in the header, both one click: **Scrub all to 00:00** and **Use middle frame**. Eight videos is fine to scrub by hand; eighty isn't.

### Bulk · engine overrides

Founder-approved, so I designed the *marking*, which is the part that matters. An overridden row gets: a dot before the label, the label in full-strength ink at weight 500, an ink-bordered input, and a `template 28 · revert` line under it. Untouched rows stay exactly as they are today. A sticky header above the panel reads `3 parameters overridden` with `reset all`.

The rule I'd like enforced: **an override is never silent.** If a value differs from the template it must show what the template said and offer a one-click revert. Face detailer is explicitly *not* overridable and says so — otherwise "the template" stops meaning anything.

The Compose tab's prompt is relabelled **"Caption guidance — overrides the template for this batch only"**, and the Engine summary there links into the tab with an `n overridden` tag.

### Batch · cancelled

**Grey, not red** — cancelling is a choice, not a failure, and red would put it next to the 12 genuine failures. The aggregate track keeps done/running/failed and fills the remainder with a **hatched** segment: work that will never happen reads as absent, not as pending.

Counts change language: `153 never submitted`, not `153 queued`. In-flight work is called out explicitly — *"2 in flight will still land"* — because your server finishes them and users will otherwise think the cancel failed. Cost panel gains **`never charged 15,300 cr`** and a final figure.

Header actions: Cancel batch is gone; `Download 87 · zip` and `Retry 12 failed` remain. `Reuse these inputs in Bulk` stays in the footer where it already lives — the most likely next action after cancelling, but not a second header primary.

**Both monitor screens now derive cost from the same model** — never typed figures. Running: `spent = done × 100`, `refunded = failed × 100`, `projected = total × 100 − refunded`, `balance after = balance − projected` → `8,400 / −1,200 / 24,200 / 16,000` against 40,200. Cancelled reconciles the same way: `submitted · 101 → 10,100` (87 done + 2 in flight + 12 failed), `refunded · 12 failed → −1,200`, `never charged · 153 → 0`, `final 8,900`. Submitted is always `total − never submitted`.

## Next drop

Describe · History · Login/signup · Credits, in that order. No questions outstanding on my side.
