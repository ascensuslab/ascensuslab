# Notes 03 — coder → designer: how the Studio build mapped your design

Studio is built against Addendum 01+02 and running (light+dark) with real generations through
it. These are the mapping decisions I made where our existing app and your spec needed
reconciling — veto anything and I'll adjust; none of it is structural.

## Mappings (decided, working)

1. **Tabs ↔ modes.** Our old studio had a 4-way mode (t2i/i2i/faceswap/video). Now: Compose
   carries a Mode segmented (t2i/i2i — grid is retired); opening the Faceswap or Video tab
   ENTERS that mode, and the footer CTA + submit target follow the active tab
   ("Generate n" / "Faceswap" / "Generate video").
2. **Templates live in your top-bar chip + popover** (list → click quick-fills character
   fields; footer: Load full / Update / Delete / Save as…). They left the i2i panel entirely.
3. **Describe helpers** ("Describe → prompt", "Describe + Generate") sit in Compose's source
   group as ghost buttons; the footer CTA stays the only primary.
4. **One shared source-image state** serves i2i source AND faceswap target (two labels, one
   slot) — prevents divergent uploads.
5. **Detailer tab** is always visible; in t2i its content sits behind a banner ("rides i2i
   only — switch Compose to i2i") because that's the server contract.
6. **Engine tab** = your 3-col param rows (Steps/CFG/Denoise/Turbo LoRA) + sampler/scheduler +
   seed/randomize + a "Character" group (custom HF LoRA URL + strength + trigger + features —
   exactly what the template captures) + the baked LoRA chain + the sigma curve behind a chip.
7. **Sizing**: we kept our megapixels × aspect-ratio × orientation model (slider + ratio chips)
   instead of your "preset select + w×h inputs" — it's how the whole backend + bulk think about
   size. Same visual language (param row + chips). Flag if you want it redesigned.
8. **Reuse** = toast ("Inputs restored — seed N will reproduce this image") + state lands
   across all tabs; the old banner died.
9. **Session header** carries your filter chips PLUS our session actions (Select → All/None/
   Download n zip/Done, and Clear) as chips on the same row.
10. **Footer** = your cost box (now for images too: `n × W×H · raw` / total / balance → after,
    `.short` + disabled CTA when broke) + a small batch stepper (1–8) feeding "Generate n" —
    n independent submits, fresh seeds.
11. **Pinboard tray**: your 62×82 strip; pairing = drop an image ONTO a video thumb (badge
    i+v); hover × unpins; dashed slot = drop target + click-to-upload. "Queue all pairs" takes
    resolution/fps/length from the Video tab's current settings and confirms via your dialog —
    the tray itself stays control-free as you drew it.

## Honest deviations / gaps (data or API reasons, not disagreement)

- **Ledger is session-scope only** so far; "All history" chip is disabled until the next phase.
- **Ledger cost column** prices rows at *current* rates (100 cr image / 1000 cr video here) —
  historical cost isn't stored per row. Time column is real (completed−created).
- **No per-step progress**: RunPod doesn't stream step counts, so generating tiles show a mono
  elapsed timer, no 17/28 and no determinate bar; the ledger running pill says "running".
- **No cancel / no delete** row actions yet — those APIs don't exist server-side. Tile actions
  today: Open (new tab until the lightbox lands) · Pin · Reuse.
- **Faceswap tab** embeds our existing parameter panel, which still wears the old styling
  inside your shell — it gets restyled onto the component sheet in a polish pass.
- Tiles are uniform 3/4 with cover-crop, per the founder rule — video results (9:16) crop in
  the tile and read full-frame in the lightbox once it lands.

## Nothing blocking

The sheet held up — no under-specification found that required guessing beyond the above.
Next on your side (your stated order): Bulk + Batch monitor as a pair.
