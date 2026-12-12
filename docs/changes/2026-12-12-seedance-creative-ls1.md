# LS1 · Seedance creative: the Length slider (2026-12-12)

**Ask (Bartolic, 12-12):** "there is no time limit … for Seedance creative … keep the box, but just like a slider for the
time we want the video to be compressed into … it should be automatic on the video length, but then if we slide it down,
then Neon will summarize this video into like a more compact version." Before this he did it by hand: a note to Neon
("make this into a 15-second short") plus Duration 15 in Settings.

**What it is:** a **Length** row in the prompt block, under Appeal and Physics: the Studio's own range slider (DR1/AD1's
`RangeControl`, now exported from `InputsPanel`) with its **Auto** button and the number box.
- It IS Seedance 2.5's `duration` (the bar's `params.duration`): one value drives what Neon writes for and what Generate
  sends, so the Duration row left the folded Settings (and its Smart −1 with it: Neon writes a timeline to a number).
- **Auto** (the start, and the button) = the clip's length, on Seedance's scale (rounded, 4–30 s — Atlas schema
  checked 12-12: integer 4…30 or −1). A clip longer than 30 s starts at 30.
- The slider goes from 4 s up to the clip's length (never above it: it condenses, it does not stretch). Without a clip it
  spans Seedance's 4–30. A picked length stays when the clip changes, capped at the new clip's length.
- Pure: `scLengthOf` (`lib/studio/seedanceCreative.ts`).

**Neon condenses:** when the Length is more than a second shorter than the clip, the write run puts one line before
the owner's note in his "USER CREATIVE DIRECTION" block (`scLengthLine` / `withLengthLine`, `lib/seedanceCreative/model.ts`,
in `scPlanOf` — the worker reads the clip's length and the duration from the request it trusts, nothing from the bar):
"LENGTH: the source clip runs 90.0s, but the Seedance video is 15s. Condense the whole clip into a compact 15-second
version: keep its hook, its story and its key beats in their original order, shorten or merge the rest, keep its style
(one take or cuts) and spread the timeline over 0.0s – 15.0s. Do not just copy the first 15 seconds." His package files
are untouched (his system prompt already gets the target duration).

**Longer clips:** Neon now watches up to **120 s** (was 30 = Seedance's own cap), so a 90 s reel can become a 15 s short.
- `SC_CLIP_MAX_S` 120; the llm node's `LLM_MAX_SECONDS_CAP` 30 → 120 (a step still has to ask for more than 14 s).
- The clip place no longer cuts a reel on the way in (it used to land as its first 30 s; the server's cut takes 30 s at
  most). A clip over 120 s lands whole and Write says why it can't go.
- The write run asks for Trigger's `small-2x` (1 vCPU), as the swap video does: the llm node re-encodes a clip over 8 MB to
  720p before it goes, and a 1–2 min reel on the 0.5 vCPU default can outlast that encode's 180 s limit.
- The Write price already scales with the clip's seconds (≈ $0.17 for 90 s and 3 pictures).

**Golden:** `npm run seedance-creative:golden` 21/21 (L1 the slider's values, L2 the condense line and where it lands,
L3 bar → worker duration; W2/W3/S5 repinned to the 120 s cap).

**Not tested with a paid call:** the first real Write on a long clip is the check that OpenRouter takes the bigger inline
video (the node refuses over 48 MB after the re-encode, in words).

## LS2 · the tag under the Length (2026-12-12, same day)

**Ask (Bartolic, 15:06Z):** "When we change the length … this should warn us that this is not the actual length of the
video; this is the length that neon will try to summarize the video to." · "And this is only recommended to lower cost."

While Neon condenses the clip (the same rule as the write run's line, `isCondensed`: the Length more than a second
under the clip), a label tag sits under the Length row — **"Neon summarizes 90 s → 15 s"** — with its hover tip (the
Studio's HoverTips): "Not the clip's length · Your clip is 90 s. Neon summarizes it into 15 s and Seedance makes a 15 s
video. Only recommended to lower the cost." On Auto with a clip over 30 s the tag shows too, and its tip says why
(Seedance makes 30 s at most) without the cost line. Pure: `scCondenseOf`. Golden L4.
