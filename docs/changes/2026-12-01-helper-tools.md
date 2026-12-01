# CS3 · Create · Studio: Keyframe, Cut-out and Depth in the helper box (2026-12-01)

Bartolic (owner), on slice 2: "we will be adding more tools to the helper box too". Slice 3 of the designer's handoff
(`design/2026-12-01-creation-brief/handoff/studio/`, README 4b–4d, boards CB-H1 / CB-H2). Built in the cloud, on the PR's
branch, not merged without Bartolic's go.

**The box is a list of four tools now**: Prompt · Keyframe · Cut-out · Depth (`HELPER_TOOLS` in `helper/HelperBox.tsx`;
each entry draws its panel and its two folded lines from the box's state, `helper/useHelperBox.ts`). The open/folded
state and the tool shown are kept in the browser. A tool filled from elsewhere (Try this example, a result's inputs, a
call opened from History) opens the box on itself.

**Keyframe** (4b). A reel in (dropped, or picked in the library sheet; ⇄ on the frame swaps it). The frame big (144×256),
the time to a tenth ("0:04.0 / 0:08"), one frame back · play · one frame on (← / →, Shift for 10 frames), the filmstrip
with its playhead (drag along it; a dot where each still was taken; `components/ui/useFilmstrip.ts`, shared with the old
Blueprints frame picker). **Take this frame** asks our server for that frame at full size (`POST /api/blueprints/frame`:
ffmpeg, a lossless PNG on our storage — free) and puts it in the tray (54×96, its time on it; the last 12 kept). **+** on
a still adds it to the composer as the next picture (it then shows its tag, img5); a drag puts it anywhere a picture goes.

**Cut-out** (4c) and **Depth** (4d) are one pattern (`helper/useImageTool.ts`, `helper/ImageTool.tsx`): the model chip,
the picture in (196×348, numbered 1; a drop replaces it) and what came out beside it (green Ready; a checkerboard under the
cut-out), the button with its price ("Remove the background again · $0.02", "Make the depth map · $0.002"). + on the
result adds it to the composer (then its tag, img1, shows on it). Cut-out offers Bria RMBG 2.0 (default, $0.02) and
Midjourney V8.2 ($0.086); Depth offers Depth Anything V2 ($0.002), the reel recipe's own depth model. A run is the
model's one-step workflow on the person's Atlas key (the Playground's own definition, the model's settings at their
defaults), stamped `params.studio = { v: 1, page: "helper", tool, model, input }`: in History, kept out of the Studio
feed; opened from History, it comes back in its tool with its picture and its result.

**Not built: BiRefNet** ("our server, free" on the board). There is no such server: it would be a new Python task on the
worker (Trigger.dev) with the model's weights, i.e. new infrastructure and its cost. Cut-out runs on Bria RMBG 2.0 via
Atlas until Bartolic decides.

**One black button**: the shown tool's (Take this frame, Remove the background, Make the depth map) while the composer's
prompt is empty; once a cut-out or depth map is ready, its + is the next step and the button goes quiet; Generate as soon
as the prompt has text.

**Shared pieces.** `helper/calls.ts` (start a one-step run on a provider key — the key dialog on 428 — and poll it),
`helper/store.ts` (the browser store), `lib/studio/helperTools.ts` (pure: the tools, their models, drafts, stamps, the
tray), `mediaInputs` in `lib/blueprints/model.ts` (a model's picture fields filled from files, shared with the Studio's
own inputs), `buildToolInputs` and `useEstimate` in `components/studio/play/shared.tsx`.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · studio:play-golden 115/115 (+5: a tool's stamp and draft read back,
the defaults, the tray's last 12, the time to a tenth) · blueprints:golden 34/34 · build clean. Walk (a fake signed-in
user, everything mocked, nothing paid): 1440 light + dark and 390 for Keyframe (with, without a reel; one frame on, Take
this frame, + to the composer → img5), Cut-out (ready, its model menu, empty, folded), Depth (to run, ready); 0 console
errors from the page.

**Next.** 4 — Blueprint mode (Image | Video | Blueprint) replaces the old `/blueprints` page. 5 — the magnifying glass and
the Blueprints dialog, with the first blueprints: the depth-map swap, the room-only swap (SAM 3 cuts the source girl out
of the depth map) and the Aria reel.
