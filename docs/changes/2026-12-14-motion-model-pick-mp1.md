# MP1 · Motion control: pick HappyWan or HappyWan Prime (2026-12-14)

**Ask (Bartolic, 12-14 08:17Z).** After asking whether Motion control runs HappyWan or Prime and what 10 s costs: "ok make
sure i can select which one i want in motion control please".

**Checked first (main 2428a77).** Every press called `alibaba/happywan/reference-to-video` (the standard edition), never
Prime. Resolution was already a choice: the foot's Settings fold shows HappyWan's own schema rows, Resolution among them
(480p by default from `HW_STARTS`; 720p, 1080p and the ESR tiers selectable). A clip longer than the Control's cap is never
refused and never trimmed by hand: a Trending reel lands as its first 15 s (a copy), any reel's run keeps its first 10 s
(Skeleton) or 15 s (the other Controls), the reel tile says "its first N s drive the movement", and the video is as long
as that clip.

**Atlas (12-14, schema + readme + the free `/model/calculate` quote on the team key).** Prime takes the same body (the
same fields, the same 图1 / 视频1 prompt words); to switch, only `model` changes. Output per second 480p $0.0646 · 720p
$0.133 · 1080p $0.266 (HappyWan $0.045 · $0.09 · $0.18); the reference videos' seconds at 60 % of Prime's output rate
(HappyWan: 100 %). The quote with a 5.04 s reference video confirmed both: HappyWan 480p 10 s = $0.45 + $0.227, Prime =
$0.646 + $0.195. A 10 s reel + 10 s video: HappyWan 480p $0.90, 720p $1.80; Prime 480p $1.03, 720p $2.13 (what drives her
on top: the depth map $0.05, SAM 3 ≈ $0.10).

**Changed.**
- `HW_MODELS` (lib/happywan/model.ts): HappyWan (default, `inRate` 1) and HappyWan Prime (tag "Faster", `inRate` 0.6);
  `hwModelOf` (anything unknown = HappyWan), `hwModelName`, `hwInRateOf`, `hwModelTip`.
- The bar: a **Model** row under Control, the Studio's dropdown with the tag, a short hover with the 10 s 480p price
  (beside Generate it pushed Generate out of the 480 px bar, so the foot's "HappyWan" label there went). The draft keeps
  `model` only when it is Prime. The picked model's Atlas schema gives the Settings rows; its quote and input rate give
  the price (`hwUsdOf(…, inRate)`); the Inputs popup and Generate's hover name it.
- The run: input `model` (a select of the two ids, default HappyWan); the video step's `with.model` = `$inputs.model`, so
  the run's estimate (and a member's daily cap) prices the picked one; `readHwAsk` → `ask.model` → the recipe's one
  HappyWan call. A press from before MP1 has no `model` = HappyWan. The bar always sends `model`.
- `promptWire`: Prime gets HappyWan's 图 / 视频 / 音频 words on the wire (its schema says so; this also fixes the plain
  Prime Reference-to-video model in the Video Studio, which sent @Image1 as written).
- Live steps (lib/studio/runSteps.ts): the video step is named "HappyWan Prime" and opens "Open in HappyWan Prime" for a
  Prime run.

**Not changed.** The default (HappyWan, 480p, every Control), the prompt, the Engine menu's chip (HappyWan's). No paid run.
No trim tool (not asked).

**Gates.** tsc 0 · lint 0 errors · happywan:golden 44/44 (MP1 new; W1/S4 repinned for `$inputs.model` and the sent
`model`) · live-steps 19/19 (+ the Prime name) · wan:golden 7/7 · models, seedance, runs-ui, workflows builtins/routes,
studio-sounds green · feed-finals 69/70 and workflows-parity the same reds as main · build clean. Screens (stub page, not
committed) /mnt/project-files/motion-model-mp1/.
