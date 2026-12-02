# MS1 · Character swap: Match is Body, Pose or both (2026-12-02)

**Asked (Bartolic):** "it shouldn't be a toggle, it should be selectable, like, I want both of these or not." Both with
Tries 1 = 2 pictures (one Body, one Pose); both with Tries 2 = 4.

**Built**
- The bar's Match row: Body and Pose are each on or off (same `bp-seg` look, `aria-pressed`); the last one stays on.
  The hint says "One Body and one Pose picture per try" when both are on.
- `SwapSettings.matches` (a set, MATCHES order, never empty); the draft keeps it as `matches: "body,pose"`. A draft or a
  stamp from before (one `match`) reads as that one match.
- A press = one run per picture **per match**, each with Tries takes (picture 1 Body, picture 1 Pose, picture 2 Body…).
  A run still has ONE match: its input, its stamp, its note ("Studio · Character swap · Body match"). Nothing changes in
  the workflow, the route or the worker.
- Generate counts and prices every run: pictures × matches × tries, `bulkSwapUsd(pictures, tries, matches)`.
- Results say which is which: a "Body" / "Pose" tag on each try tile, and "Body match" / "Pose match" in the try's head.
- Bulk: same, per dropped picture. The video swap is untouched (still Pose match only).

**Gates:** tsc 0, lint 0 errors, wan:golden 7/7, character-swap golden 246/246 (repins: P Match reads, S the opened
match + the bar's draft write, B the notes, K the bulk settings; new MS1 checks), character-swap-video 146/146,
system-runs 25/25. No logged-in walk from the cloud container (no env); the bar was rendered on its own and checked.

## MS2 (same day): tags only where they tell something
Bartolic on the strip: every tile said "Body" and one said "12". Now a run is stamped `swap.paired` when its press made
both matches, and only those tiles carry the Body / Pose tag (the try's head still names its match). The "12" was the
Carousel try's slide count (CB2): it now has a small stack mark and the title "12 slides".

## MS3 (same day): no tags on the strip, no popup on a tap
Bartolic: "i dont like this popup whenever i click on something, also like we dont need to have tags there its easily
visible if i just click on it". The try tiles carry no Body / Pose tag and no slide count (MS2's `paired` stamp is gone
with them); the try's head still names its match. A tap on a try (every engine, both Studios) shows it and puts its
inputs back silently: no toast, and a try whose inputs cannot be read is still shown. Use again / Again keep their toast.
