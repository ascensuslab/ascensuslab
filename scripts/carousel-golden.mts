// Carousels golden (docs/CAROUSELS.md, opus5-changes/2026-10-04-carousel/PLAN.md) — the contract's pure
// parts, offline, no React, no network:
//   (1) the prompts are the doc's, byte for byte: mergedPrompt(big, moment, pro × 2) = the §1 fenced block,
//       BASE_FACE / BASE_HIDDEN = §2 / §2b, a now-only plan reads with ANALYSE alone; mergedPrompt's
//       singular / other orders = make_carousels.py's output (fixtures printed by the Python, 2026-10-04)
//   (2) buildSlidePrompt on the 026-1 reading + its poses.moment[0] = the doc's "Full example"
//   (3) the face rule: hidden → §2b, no reference; partial / full → §2 + the reference; the §3 paragraph
//       for a hidden photo with something held = build_single's output (rstrip dots, empty keep dropped)
//   (4) the slide plan (now capped at 2, the order given, <style>_<n>), readPlan's refusals, the estimate
//   (5) readCarouselParams round trip + junk, isCarouselRow, isDeclinedReason, faceLine
//   (6) the strict json_schema for the reading
//   (7)–(9) the server half (A2): the Nano Banana request body, startCarousel over a fake database and
//       stubbed fetches (no network, no paid call), the settle's retry / mirror key / clock, rowToJob
//   npm run carousel:golden        exit 0 = N/N OK; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  ANALYSE,
  BASE_FACE,
  BASE_HIDDEN,
  BASE_SCENE,
  BASE_SCENE_FACE,
  analysisJsonSchema,
  buildSlidePrompt,
  mergedPrompt,
  poseSentence,
  type Analysis,
  type Poses,
} from "@/lib/carousel/prompts";
import {
  CAROUSEL_STYLES,
  DECLINED_COPY,
  DEFAULT_PLAN,
  MAX_CAROUSEL_SLIDES,
  copyPlan,
  countFor,
  estCarouselReadUsd,
  estCarouselUsd,
  faceLine,
  isCarouselRow,
  isDeclinedReason,
  loosePlan,
  planSlides,
  planSummary,
  readCarouselParams,
  readCount,
  readPlan,
  slideCount,
  slideLabel,
  slideName,
  type CarouselParams,
} from "@/lib/carousel/types";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const doc = readFileSync(join(ROOT, "docs/CAROUSELS.md"), "utf8").split("\n");
/** The first fenced block after the line starting with `heading` — the fence lines stripped only. */
function block(heading: string): string {
  const h = doc.findIndex((l) => l.startsWith(heading));
  if (h < 0) throw new Error(`no heading ${heading}`);
  const open = doc.findIndex((l, i) => i > h && l.startsWith("```"));
  const close = doc.findIndex((l, i) => i > open && l.startsWith("```"));
  if (open < 0 || close < 0) throw new Error(`no fenced block after ${heading}`);
  return doc.slice(open + 1, close).join("\n");
}

// ---- (1) the prompts = the doc
{
  check("§1: mergedPrompt(big, moment, pro × 2) = the doc's §1 block", mergedPrompt(["big", "moment", "pro"], 2), block("## §1"));
  check("§2: BASE_FACE = the doc's §2 block", BASE_FACE, block("## §2 "));
  check("§2b: BASE_HIDDEN = the doc's §2b block", BASE_HIDDEN, block("### §2b"));
  check("§1: a now-only plan → ANALYSE alone", mergedPrompt([], 3), ANALYSE);
  check("§1: ANALYSE is the §1 block's first part", block("## §1").startsWith(ANALYSE + "\n\nAlso add the key \"poses\""), true);
  // make_carousels.py merged_prompt(["moment"], 3) and (["pro", "big"], 1), the part after ANALYSE
  check(
    "§1: one style → 'style', 3 per style (the Python's output)",
    mergedPrompt(["moment"], 3).slice(ANALYSE.length),
    "\n\nAlso add the key \"poses\" to the same JSON object: pose instructions for the new photos in 1 style, 3 per style (all must differ from each other and from the photo). Each is one sentence describing her body, arms, hands and head, specific enough to draw. Same rules as above: she stays in the same spot, the camera and framing stay, she keeps holding what she holds, and if her face is not visible she never turns toward the camera.\n- \"moment\": what she naturally does a few seconds later — a candid action, not a pose (e.g. laughs and looks down, fixes a strand of hair, glances at her phone screen, turns her head toward a sound, adjusts her top's strap)\n\"poses\": {\"moment\": [\"...\", \"...\", \"...\"]}",
  );
  check(
    "§1: the order given is kept (pro, big × 1; the Python's output)",
    mergedPrompt(["pro", "big"], 1).slice(ANALYSE.length),
    "\n\nAlso add the key \"poses\" to the same JSON object: pose instructions for the new photos in 2 styles, 1 per style (all must differ from each other and from the photo). Each is one sentence describing her body, arms, hands and head, specific enough to draw. Same rules as above: she stays in the same spot, the camera and framing stay, she keeps holding what she holds, and if her face is not visible she never turns toward the camera.\n- \"pro\": the next pose a confident model would strike for Instagram in this exact spot — posed, flattering, deliberate (e.g. hand on hip with shoulders angled, chin slightly down eyes up, weight on one leg with knee bent)\n- \"big\": a clearly visible pose change — different arm and hand positions, head turn or tilt, body angle or weight shift (e.g. free hand runs through her hair, head turned to look out of frame, hip pushed out, arm across her body)\n\"poses\": {\"pro\": [\"...\"], \"big\": [\"...\"]}",
  );
}

// ---- (1c) SC1 (2026-11-29): the scene styles = the doc's §1c / §2c / §2d blocks; a plan without them reads as before
{
  check("§1c: mergedPrompt(big, angle, spot, prop × 2) after ANALYSE = the doc's §1c block", mergedPrompt(["big", "angle", "spot", "prop"], 2).slice(ANALYSE.length + 2), block("## §1c"));
  check("§2c: BASE_SCENE_FACE = the doc's §2c block", BASE_SCENE_FACE, block("## §2c"));
  check("§2d: BASE_SCENE = the doc's §2d block", BASE_SCENE, block("### §2d"));
  check("§1c: the scene styles go after the pose styles, whatever the order given", mergedPrompt(["angle", "big"], 1).indexOf('- "big"') < mergedPrompt(["angle", "big"], 1).indexOf('- "angle"'), true);
  const a = { shot: "photo taken by someone else", face_visible: "hidden", face_notes: "turned away", holding: "phone", framing: "full body, mid distance", keep: ["hand on hip"], left_panel: "x", right_panel: "y" } as const;
  const sp = buildSlidePrompt(a as never, "Camera from directly above; she lies back in the tub.", "angle");
  check("§3c: a scene slide = §2c + the short paragraph, the face reference sent even when the face is hidden", [sp.useRef, sp.prompt],
    [true, BASE_SCENE_FACE + "\n\nImage 1: photo taken by someone else, full body, mid distance. Keep her outfit, hair, jewellery and the location exactly as in image 1. The new photo: Camera from directly above; she lies back in the tub."]);
  check("§3c: no face picture → §2d, no reference", buildSlidePrompt(a as never, "x", "spot", false).prompt.startsWith(BASE_SCENE + "\n\n"), true);
  check("§3: a pose slide is unchanged by the style argument", buildSlidePrompt(a as never, "x", "big").prompt, buildSlidePrompt(a as never, "x").prompt);
}

// ---- (2) the doc's full example (photo 026-1, slide "moment 1")
const sample = JSON.parse(
  readFileSync(join(ROOT, "design/loop/carousel/samples/final-8-slides-026-1/analysis.json"), "utf8"),
) as { analysis: Analysis; poses: Poses };
const A = sample.analysis;
{
  const sentence = poseSentence(A, sample.poses, "moment", 1);
  check("026-1: moment 1's sentence = poses.moment[0]", sentence, sample.poses.moment?.[0]);
  const out = buildSlidePrompt(A, sentence ?? "");
  check("026-1: buildSlidePrompt = the doc's Full example", out.prompt, block("### Full example"));
  check("026-1: face full → the reference goes", out.useRef, true);
  check("026-1: now 1 / now 2 = left_panel / right_panel", [poseSentence(A, {}, "now", 1), poseSentence(A, {}, "now", 2)], [A.left_panel, A.right_panel]);
  check("026-1: now 3 / a missing pose / an empty pose → null", [
    poseSentence(A, {}, "now", 3),
    poseSentence(A, sample.poses, "big", 3),
    poseSentence(A, {}, "pro", 1),
    poseSentence(A, { pro: ["  "] }, "pro", 1),
    poseSentence({ ...A, left_panel: "" }, {}, "now", 1),
  ], [null, null, null, null, null]);
  check("026-1: the doc's examples per style", [
    poseSentence(A, sample.poses, "now", 1),
    poseSentence(A, sample.poses, "moment", 1),
    poseSentence(A, sample.poses, "pro", 1),
    poseSentence(A, sample.poses, "big", 1),
  ], [
    "she relaxes her pout into a soft closed-mouth smile while keeping her chin on her arms",
    "She lowers her eyes and chuckles, head dropping slightly toward her arms.",
    "She props her chin in the palm of her right hand, elbow on the car surface, looking directly into the lens.",
    "She props her chin up in one palm with that elbow on the car ledge while her other arm rests flat, smiling warmly at the camera.",
  ]);
}

// ---- (3) the face rule
{
  const hidden: Analysis = {
    shot: "mirror selfie",
    face_visible: "hidden",
    face_notes: "not visible, she faces the mirror away.",
    holding: "phone in right hand.",
    framing: "full body from behind, mid distance...",
    keep: ["hair over the left shoulder", "", "right hand on hip"],
    left_panel: "x",
    right_panel: "y",
    reveal_left: null,
    reveal_right: null,
  };
  const h = buildSlidePrompt(hidden, "her free hand moves to her hair; head tilts slightly left..");
  check("hidden: no reference", h.useRef, false);
  check("hidden: starts with §2b + a blank line", h.prompt.startsWith(BASE_HIDDEN + "\n\n"), true);
  check("hidden: 'stays hidden', no image 2", [h.prompt.includes("stays hidden"), h.prompt.includes("image 2")], [true, false]);
  // carousel_prompts.py build_single(dict(hidden, left_panel=sentence), 1), the part after the base
  check(
    "hidden: the §3 paragraph = build_single's (the Python's output)",
    h.prompt.slice(BASE_HIDDEN.length),
    "\n\nThis photo: mirror selfie, full body from behind, mid distance. In image 1 she holds: phone in right hand; she keeps holding it the same way. Keep these details from image 1: hair over the left shoulder; right hand on hip. Her face is not visible in image 1 (not visible, she faces the mirror away) and stays hidden: she does not turn toward the camera and no face is shown or invented. The change in this photo: her free hand moves to her hair; head tilts slightly left.",
  );
  for (const fv of ["partial", "full"] as const) {
    const p = buildSlidePrompt({ ...hidden, face_visible: fv }, "she smiles");
    check(`${fv}: the reference goes, §2`, [p.useRef, p.prompt.startsWith(BASE_FACE + "\n\n"), p.prompt.includes("stays hidden")], [true, true, false]);
    check(`${fv}: the face line`, p.prompt.includes("Her face in image 1: not visible, she faces the mirror away; show her face only as much as image 1 does."), true);
  }
  check("holding 'Nothing' / 'none' → no holds sentence", [
    buildSlidePrompt({ ...A, holding: "Nothing" }, "x").prompt.includes("she holds"),
    buildSlidePrompt({ ...A, holding: " none " }, "x").prompt.includes("she holds"),
  ], [false, false]);
  check("no keep → no keep sentence", buildSlidePrompt({ ...A, keep: [] }, "x").prompt.includes("Keep these details from image 1"), false);
  check("faceLine: the designer's strings", [faceLine("full"), faceLine("partial"), faceLine("hidden")], [
    "face reference sent · face fully visible",
    "face reference sent · face partly visible",
    "no face reference — face hidden",
  ]);
}

// ---- (4) the slide plan
{
  check("plan: the default → 8 in the script's order", planSlides(DEFAULT_PLAN).map(slideName), [
    "now_1", "now_2", "big_1", "big_2", "moment_1", "moment_2", "pro_1", "pro_2",
  ]);
  check("plan: DEFAULT_PLAN = all four × 2", DEFAULT_PLAN, { styles: ["now", "big", "moment", "pro"], perStyle: 2 });
  check("plan: CAROUSEL_STYLES order (SC1: + the scene styles)", CAROUSEL_STYLES, ["now", "big", "moment", "pro", "angle", "spot", "prop"]);
  check("plan: now × 6 → 2 (now is capped)", planSlides({ styles: ["now"], perStyle: 6 }).map(slideName), ["now_1", "now_2"]);
  check("plan: now × 1 → 1", slideCount({ styles: ["now"], perStyle: 1 }), 1);
  const pm = planSlides({ styles: ["pro", "moment"], perStyle: 6 }).map(slideName);
  check("plan: pro, moment × 6 → 12 in that order", pm, [
    "pro_1", "pro_2", "pro_3", "pro_4", "pro_5", "pro_6", "moment_1", "moment_2", "moment_3", "moment_4", "moment_5", "moment_6",
  ]);
  check("plan: the maximum = MAX_CAROUSEL_SLIDES", slideCount({ styles: [...CAROUSEL_STYLES], perStyle: 6 }), MAX_CAROUSEL_SLIDES);
  check("plan: duplicates / unknown styles dropped", planSlides({ styles: ["big", "big", "list" as never, "now"], perStyle: 1 }).map(slideName), ["big_1", "now_1"]);
  check("plan: slideLabel", slideLabel({ style: "moment", n: 1 }), "moment 1");
  check("readPlan: a good body (extra keys dropped)", readPlan({ styles: ["moment", "pro"], perStyle: 3, x: 1 }), { styles: ["moment", "pro"], perStyle: 3 });
  check("readPlan: refusals", [
    readPlan({ styles: [], perStyle: 2 }),
    readPlan({ styles: ["big", "big"], perStyle: 2 }),
    readPlan({ styles: ["list"], perStyle: 2 }),
    readPlan({ styles: ["big"], perStyle: 0 }),
    readPlan({ styles: ["big"], perStyle: 7 }),
    readPlan({ styles: ["big"], perStyle: 2.5 }),
    readPlan({ styles: ["big"], perStyle: "2" }),
    readPlan({ styles: "big", perStyle: 2 }),
    readPlan({ styles: ["now", "big", "moment", "pro", "now"], perStyle: 2 }),
    readPlan(null),
    readPlan([]),
  ], [null, null, null, null, null, null, null, null, null, null, null]);
  check("estimate: the default ≈ $0.224", near(estCarouselUsd(DEFAULT_PLAN), 0.224), true);
  check("estimate: 3 photos × the default ≈ $0.672", near(estCarouselUsd(DEFAULT_PLAN, 3), 0.672), true);
  check("estimate: the reading ≈ $0.004 / photo", [near(estCarouselReadUsd(), 0.004), near(estCarouselReadUsd(5), 0.02)], [true, true]);
}

// ---- (4b) one count per style (Slice D, 2026-10-05): counts[style] over perStyle, now ≤ 2
{
  const P = { styles: ["now", "moment", "pro"], perStyle: 2, counts: { moment: 4, pro: 1 } } as Parameters<typeof planSlides>[0];
  check("counts: now 2 · moment 4 · pro 1 → 7 slides in the plan's order", planSlides(P).map(slideName), [
    "now_1", "now_2", "moment_1", "moment_2", "moment_3", "moment_4", "pro_1",
  ]);
  check("counts: slideCount = 7, the estimate 7 × $0.028", [slideCount(P), near(estCarouselUsd(P), 0.196), near(estCarouselUsd(P, 3), 0.588)], [7, true, true]);
  check("counts: countFor — own count, else perStyle; big (not chosen) = perStyle", CAROUSEL_STYLES.map((s) => countFor(P, s)), [2, 2, 4, 1, 2, 2, 2]);
  check("counts: countFor caps now at 2 and clamps 1–6", [
    countFor({ styles: ["now"], perStyle: 2, counts: { now: 5 } }, "now"),
    countFor({ styles: ["big"], perStyle: 6, counts: { big: 9 } }, "big"),
    countFor({ styles: ["big"], perStyle: 6, counts: { big: 0 } }, "big"),
    countFor({ styles: ["now"], perStyle: 6 }, "now"),
  ], [2, 6, 1, 2]);
  check("counts: the reading asks for the max of the pose styles (4), not now's", readCount(P), 4);
  check("counts: readCount — no counts = perStyle; now-only = perStyle; now's count never counts", [
    readCount(DEFAULT_PLAN),
    readCount({ styles: ["now"], perStyle: 5, counts: { now: 1 } }),
    readCount({ styles: ["now", "big"], perStyle: 1, counts: { now: 2 } }),
    readCount({ styles: ["big", "pro"], perStyle: 3, counts: { big: 6, moment: 6 } }),
  ], [2, 5, 1, 6]);
  check("counts: the max plan is still MAX_CAROUSEL_SLIDES", slideCount({ styles: [...CAROUSEL_STYLES], perStyle: 1, counts: { now: 2, big: 6, moment: 6, pro: 6, angle: 6, spot: 6, prop: 6 } }), MAX_CAROUSEL_SLIDES);
  check("counts: readPlan keeps valid counts (a style not chosen allowed)", readPlan({ styles: ["now", "moment", "pro"], perStyle: 2, counts: { moment: 4, pro: 1, big: 3 } }),
    { styles: ["now", "moment", "pro"], perStyle: 2, counts: { moment: 4, pro: 1, big: 3 } });
  check("counts: readPlan — absent / null / {} → the old shape", [
    readPlan({ styles: ["big"], perStyle: 2 }), readPlan({ styles: ["big"], perStyle: 2, counts: null }), readPlan({ styles: ["big"], perStyle: 2, counts: {} }),
  ], [{ styles: ["big"], perStyle: 2 }, { styles: ["big"], perStyle: 2 }, { styles: ["big"], perStyle: 2 }]);
  check("counts: readPlan refusals (unknown key, 0, 7, 2.5, a string, an array)", [
    readPlan({ styles: ["big"], perStyle: 2, counts: { list: 2 } }),
    readPlan({ styles: ["big"], perStyle: 2, counts: { big: 0 } }),
    readPlan({ styles: ["big"], perStyle: 2, counts: { big: 7 } }),
    readPlan({ styles: ["big"], perStyle: 2, counts: { big: 2.5 } }),
    readPlan({ styles: ["big"], perStyle: 2, counts: { big: "2" } }),
    readPlan({ styles: ["big"], perStyle: 2, counts: [2] }),
  ], [null, null, null, null, null, null]);
  check("counts: copyPlan keeps counts (a copy), drops an empty one", [copyPlan(P), copyPlan({ styles: ["big"], perStyle: 2, counts: {} }), copyPlan(P).counts !== P.counts],
    [{ styles: ["now", "moment", "pro"], perStyle: 2, counts: { moment: 4, pro: 1 } }, { styles: ["big"], perStyle: 2 }, true]);
  check("counts: loosePlan (a draft / seed) — canonical order, rounded into 1–6, unknown keys dropped; old drafts as before", [
    loosePlan({ styles: ["pro", "now"], perStyle: 2.4, counts: { pro: 9.2, list: 3, now: 0 } }),
    loosePlan({ styles: ["big"], perStyle: 3 }),
    loosePlan(null),
  ], [{ styles: ["now", "pro"], perStyle: 2, counts: { now: 1, pro: 6 } }, { styles: ["big"], perStyle: 3 }, { styles: ["now", "big", "moment", "pro"], perStyle: 2 }]);
  check("counts: planSummary — one shared count", [
    planSummary(DEFAULT_PLAN),
    planSummary({ styles: ["now", "big", "moment", "pro"], perStyle: 3 }),
    planSummary({ styles: ["now"], perStyle: 6 }),
    planSummary({ styles: ["big", "pro"], perStyle: 2, counts: { big: 4, pro: 4 } }),
    planSummary({ styles: ["now", "big"], perStyle: 2, counts: { big: 1, now: 1 } }),
    planSummary({ styles: [], perStyle: 2 }),
  ], ["now · big · moment · pro × 2", "now · big · moment · pro × 3", "now × 2", "big · pro × 4", "now · big × 1", "no style picked"]);
  check("counts: planSummary — different counts, one per style", [
    planSummary({ styles: ["now", "big", "moment", "pro"], perStyle: 2, counts: { big: 1, moment: 4, pro: 3 } }),
    planSummary(P),
    planSummary({ styles: ["now", "big"], perStyle: 3, counts: { now: 1 } }),
  ], ["now 2 · big 1 · moment 4 · pro 3", "now 2 · moment 4 · pro 1", "now 1 · big 3"]);
  const rp = readCarouselParams({ carousel: { id: "c1", idx: 3, style: "moment", n: 1, plan: P } });
  check("counts: readCarouselParams keeps the plan's counts", rp?.plan, P);
}

// ---- (5) the row params
{
  const full: CarouselParams = {
    id: "c0c0c0c0-0000-4000-8000-000000000001",
    idx: 5,
    of: 8,
    style: "moment",
    n: 1,
    plan: { styles: ["now", "big", "moment", "pro"], perStyle: 2 },
    photoUrl: "https://storage.realstagram.ai/u/p.jpg",
    characterName: "Elena",
    faceAssetId: "a0a0a0a0-0000-4000-8000-000000000001",
    faceVisible: "full",
    shot: "photo taken by someone else",
    sentence: "She lowers her eyes and chuckles, head dropping slightly toward her arms.",
    useRef: true,
    retried: 1,
    inputs: { photo: "https://atlas.example/p.jpg", face: "https://atlas.example/f.png" },
    analysis: { shot: A.shot, face_visible: A.face_visible, face_notes: A.face_notes, holding: A.holding, framing: A.framing, keep: A.keep },
    keep: A.keep,
  };
  check("params: a full row round-trips", readCarouselParams({ carousel: full, atlasUsd: 0.028 }), full);
  const pending = {
    id: full.id, idx: 1, of: 8, style: "now", n: 1, plan: full.plan, photoUrl: full.photoUrl, characterName: "Elena",
    faceAssetId: full.faceAssetId, faceVisible: null, shot: null, sentence: null, useRef: null, retried: 0,
  };
  check("params: a pending row (null until the reading) round-trips", readCarouselParams({ carousel: pending }), pending);
  check("params: defaults (of ≥ idx, n 1, the default plan, retried 0)", readCarouselParams({ carousel: { id: "x", idx: 3, style: "pro", retried: -1, plan: { styles: [] } } }), {
    id: "x", idx: 3, of: 3, style: "pro", n: 1, plan: DEFAULT_PLAN, photoUrl: "", characterName: "", faceAssetId: null,
    faceVisible: null, shot: null, sentence: null, useRef: null, retried: 0,
  });
  check("params: junk → null", [
    readCarouselParams(null),
    readCarouselParams("x"),
    readCarouselParams({}),
    readCarouselParams({ carousel: "x" }),
    readCarouselParams({ carousel: [] }),
    readCarouselParams({ carousel: { foo: 1 } }),
    readCarouselParams({ carousel: { id: "", idx: 1, style: "now" } }),
    readCarouselParams({ carousel: { id: "x", idx: 0, style: "now" } }),
    readCarouselParams({ carousel: { id: "x", idx: 1, style: "list" } }),
    readCarouselParams({ upscale: { engine: "byteplus" } }),
  ], [null, null, null, null, null, null, null, null, null, null]);
  check("params: a bad inputs / analysis is dropped", readCarouselParams({ carousel: { ...pending, inputs: { face: "f" }, analysis: { face_visible: "maybe" } } }), pending);
  check("isCarouselRow: by mode, by params, neither", [
    isCarouselRow({ mode: "carousel" }),
    isCarouselRow({ mode: null, params: { carousel: pending } }),
    isCarouselRow({ mode: "upscale", params: { upscale: {} } }),
    isCarouselRow({}),
  ], [true, true, false, false]);
  check("declined: Atlas's content-filter wording", isDeclinedReason("Content violates platform security policy and has been blocked"), true);
  check("declined: other reasons", [isDeclinedReason("timeout"), isDeclinedReason(null), isDeclinedReason(""), isDeclinedReason("NSFW content detected")], [false, false, false, true]);
  check("declined: the copy", DECLINED_COPY, "The image provider won't edit this one. Retrying usually clears it.");
}

// ---- (6) the reading's strict json_schema
{
  type Obj = { type: unknown; additionalProperties?: unknown; required: string[]; properties: Record<string, Obj & { enum?: unknown }> };
  const s = analysisJsonSchema(["moment"], 2) as Obj;
  const keys = ["shot", "face_visible", "face_notes", "holding", "framing", "keep", "left_panel", "right_panel", "reveal_left", "reveal_right", "poses"];
  check("schema: every key, all required, strict", [Object.keys(s.properties), s.required, s.additionalProperties], [keys, keys, false]);
  check("schema: poses has exactly the chosen styles", [Object.keys(s.properties.poses.properties), s.properties.poses.required, s.properties.poses.additionalProperties], [["moment"], ["moment"], false]);
  check("schema: poses.moment is an array of strings", s.properties.poses.properties.moment, { type: "array", items: { type: "string" } });
  check("schema: reveal_* nullable, face_visible an enum", [s.properties.reveal_left.type, s.properties.reveal_right.type, s.properties.face_visible.enum], [["string", "null"], ["string", "null"], ["full", "partial", "hidden"]]);
  const none = analysisJsonSchema([], 2) as Obj;
  check("schema: a now-only reading has no poses", [Object.keys(none.properties).includes("poses"), none.required.includes("poses")], [false, false]);
  const all = analysisJsonSchema(["big", "moment", "pro"], 2) as Obj;
  check("schema: three styles", all.properties.poses.required, ["big", "moment", "pro"]);
}

// ═════════════════════════════════════════════════════════════════════════════
// The server half (A2, 2026-10-04) — offline: every fetch answered by a stub (a call nobody stubbed
// fails the test), the database an in-memory fake of supabase-js's builder (upscale-bulk-golden's),
// the key a throwaway-encrypted stub. No Atlas call, no Gemini call, no R2 write is ever made.
//   (7) nanoEditRequestBody = the doc's Settings row (key order), webhook_url last
//   (8) startCarousel: refusals in order before any write; the rows; the reading's call shape; the face
//       rule (1 vs 2 images); ONE generateImage per slide; the stamp; a key refusal; the reading's
//       refusal; fewer poses; a stamp that fails; a replayed id; the same photo in flight
//   (9) settle: atlasMirrorKey, isWanRow on a pending slide, the content filter's retry (once, racing
//       webhook vs reconcile), a non-filter failure, an expired input re-uploaded, the manual retry,
//       the resubmit clock; rowToJob / mergeRows; Costs' isWanRow
process.env.ATLAS_KEY_SECRET = "carousel-golden-throwaway-secret";
process.env.OPENROUTER_API_KEY = "golden-stub-not-a-key";
delete process.env.ATLAS_WEBHOOK_BASE_URL;
delete process.env.CLOUDFLARE_R2_PUBLIC_URL;
{
  const { createCipheriv, createHash, randomBytes, randomUUID } = await import("node:crypto");
  const sharp = (await import("sharp")).default;
  const { nanoEditRequestBody } = await import("@/lib/atlas");
  const { startCarousel } = await import("@/lib/carousel/start");
  const { retryCarouselSlide } = await import("@/lib/carousel/retry");
  const { atlasMirrorKey, isWanRow, settleWanGeneration, atlasClockStart } = await import("@/lib/wanSettle");
  const { rowToJob, mergeRows, isCarouselJob } = await import("@/lib/jobs");
  const spend = await import("@/lib/useSpend");
  type Obj = Record<string, unknown>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Any = any;
  const ok = (name: string, cond: boolean, detail?: unknown) => {
    if (cond) pass++;
    else {
      fail++;
      console.log(`FAIL ${name}${detail === undefined ? "" : `\n  ${JSON.stringify(detail)}`}`);
    }
  };

  // ── (7) the request body = the doc's Settings row ─────────────────────────
  {
    const row = doc.find((l) => l.startsWith("| Nano Banana request |")) ?? "";
    const obj = /`\{(.*)\}`/.exec(row)?.[1] ?? "";
    const parts: string[] = [];
    let depth = 0;
    let cur = "";
    for (const ch of obj) {
      if (ch === "[") depth++;
      if (ch === "]") depth--;
      if (ch === "," && depth === 0) {
        parts.push(cur.trim());
        cur = "";
      } else cur += ch;
    }
    parts.push(cur.trim());
    const docKeys = parts.map((p) => p.split(":")[0].trim());
    const literal: Obj = {};
    for (const p of parts) {
      const at = p.indexOf(":");
      if (at < 0) continue;
      const v = p.slice(at + 1).trim();
      if (!v.startsWith("[")) literal[p.slice(0, at).trim()] = JSON.parse(v);
    }
    const body = nanoEditRequestBody("P", ["u1", "u2"]);
    check("(7) body: the doc's keys, in the doc's order", Object.keys(body), docKeys);
    check("(7) body: the doc's fixed values", Object.fromEntries(Object.keys(literal).map((k) => [k, body[k]])), literal);
    check("(7) body: prompt + images as given", [body.prompt, body.images], ["P", ["u1", "u2"]]);
    check("(7) body: the exact object", body, {
      model: "google/nano-banana-2/edit-developer", prompt: "P", images: ["u1", "u2"], resolution: "1k", aspect_ratio: "3:4", seed: -1,
      top_p: 0.95, temperature: 1, thinking_level: "default", enable_sync_mode: false, enable_web_search: false, enable_base64_output: false,
    });
    const hooked = nanoEditRequestBody("P", ["u1"], "https://www.realstagram.ai/api/webhooks/atlas");
    check("(7) body: webhook_url last when given", Object.keys(hooked).at(-1), "webhook_url");
    check("(7) body: no webhook_url key without one", "webhook_url" in body, false);
  }

  // ── the fetch stub ─────────────────────────────────────────────────────────
  const S = "https://storage.realstagram.ai";
  const UID = "11111111-1111-4111-8111-111111111111";
  const OTHER = "99999999-9999-4999-8999-999999999999";
  const CHAR = "22222222-2222-4222-8222-222222222222";
  const CHAR_NOFACE = "33333333-3333-4333-8333-333333333333";
  const FACE1 = "55555555-5555-4555-8555-555555555555";
  const FACE2 = "66666666-6666-4666-8666-666666666666";
  const BODY1 = "77777777-7777-4777-8777-777777777777";
  const KEY_ID = "44444444-4444-4444-8444-444444444444";
  const PHOTO = `${S}/uploads/${UID}/photo-026.jpg`;
  const FACE_URL = `${S}/characters/${UID}/${CHAR}/refs/face-bottom2.png`;
  const FACE2_URL = `${S}/characters/${UID}/${CHAR}/refs/face-2.png`;
  const OR_URL = "https://openrouter.ai/api/v1/chat/completions";
  const GEN_URL = "https://api.atlascloud.ai/api/v1/model/generateImage";
  const UP_URL = "https://api.atlascloud.ai/api/v1/model/uploadMedia";
  const PRED_URL = "https://api.atlascloud.ai/api/v1/model/prediction/";
  const photoBytes = await sharp({ create: { width: 2000, height: 1500, channels: 3, background: { r: 200, g: 120, b: 90 } } }).jpeg().toBuffer();
  const faceBytes = await sharp({ create: { width: 240, height: 130, channels: 3, background: { r: 210, g: 213, b: 215 } } }).png().toBuffer();
  const files: Record<string, { bytes: Buffer; type: string }> = {
    [PHOTO]: { bytes: photoBytes, type: "image/jpeg" },
    [FACE_URL]: { bytes: faceBytes, type: "image/png" },
    [FACE2_URL]: { bytes: faceBytes, type: "image/png" },
  };
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  let orCalls: Obj[] = [];
  let gens: Obj[] = [];
  let uploads = 0;
  let storageGets = 0;
  let orAnswer: () => Response = () => json(200, {});
  let genAnswer: (n: number) => Response = (n) => json(200, { data: { id: `pred-${n}` } });
  const preds: Record<string, Obj> = {};
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === OR_URL) {
      orCalls.push(JSON.parse(String(init?.body)));
      return orAnswer();
    }
    if (url === GEN_URL) {
      gens.push(JSON.parse(String(init?.body)));
      return genAnswer(gens.length);
    }
    if (url === UP_URL) {
      uploads++;
      return json(200, { data: { download_url: `https://atlas.example/u/${uploads}` } });
    }
    if (url.startsWith(PRED_URL)) {
      const id = decodeURIComponent(url.slice(PRED_URL.length));
      const d = preds[id] ?? { status: "processing" };
      return json(d.status === "failed" ? 400 : 200, { data: d });
    }
    const f = files[url];
    if (f) {
      storageGets++;
      return new Response(new Uint8Array(f.bytes), { status: 200, headers: { "content-type": f.type, "content-length": String(f.bytes.length) } });
    }
    throw new Error(`unstubbed fetch: ${init?.method ?? "GET"} ${url}`);
  }) as typeof fetch;
  const atlasCalls = () => gens.length + uploads;

  // the reader's answers
  const reading = (over: Obj = {}, poses: Obj = {
    big: ["big one", "big two"], moment: ["moment one", "moment two"], pro: ["pro one", "pro two"],
  }) => ({
    shot: "mirror selfie", face_visible: "partial", face_notes: "phone covers chin.", holding: "phone in right hand",
    framing: "close arm's-length selfie, head to chest", keep: ["phone held up", "hair over the left shoulder"],
    left_panel: "free hand moves to her hair", right_panel: "head tilts slightly left", reveal_left: null, reveal_right: null,
    poses, ...over,
  });
  const orOk = (data: unknown) => () =>
    json(200, { model: "google/gemini-3.8-flash", choices: [{ finish_reason: "stop", message: { content: JSON.stringify(data) } }], usage: { cost: 0.0042, prompt_tokens: 1, completion_tokens: 1 } });

  // ── the fake database (upscale-bulk-golden's, + range) ─────────────────────
  type Row = Obj;
  function valueAt(r: Row, col: string): unknown {
    const parts = col.split(/(->>|->)/);
    let v: unknown = r[parts[0]];
    let text = false;
    for (let i = 1; i < parts.length; i += 2) {
      text = parts[i] === "->>";
      v = v && typeof v === "object" ? (v as Obj)[parts[i + 1]] : undefined;
    }
    if (v === undefined) return null;
    if (text && v !== null && typeof v !== "string") return typeof v === "object" ? JSON.stringify(v) : String(v);
    return v;
  }
  type Filter = (r: Row) => boolean;
  class FakeDb {
    tables: Record<string, Row[]> = { generations: [], provider_keys: [], characters: [], character_assets: [] };
    writes = 0;
    clock = Date.now();
    failUpdate: (table: string, patch: Obj) => boolean = () => false;
    from(table: string) {
      return new FakeQuery(this, table);
    }
  }
  class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
    private op: "select" | "insert" | "update" | "delete" = "select";
    private filters: Filter[] = [];
    private payload: Obj | Obj[] = {};
    private want: "many" | "single" | "maybe" = "many";
    private rng: [number, number] | null = null;
    private lim = Infinity;
    constructor(private db: FakeDb, private table: string) {}
    select() { return this; }
    eq(c: string, v: unknown) { this.filters.push((r) => { const x = valueAt(r, c); return x === v || (typeof v === "string" && x !== null && String(x) === v); }); return this; }
    in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(valueAt(r, c))); return this; }
    is(c: string, v: unknown) { this.filters.push((r) => (valueAt(r, c) ?? null) === v); return this; }
    order() { return this; }
    limit(n: number) { this.lim = n; return this; }
    range(a: number, b: number) { this.rng = [a, b]; return this; }
    single() { this.want = "single"; return this; }
    maybeSingle() { this.want = "maybe"; return this; }
    insert(row: Obj | Obj[]) { this.op = "insert"; this.payload = row; return this; }
    update(patch: Obj) { this.op = "update"; this.payload = patch; return this; }
    delete() { this.op = "delete"; return this; }
    then<A, B>(okf?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
      return new Promise<{ data: unknown; error: unknown }>((res) => setImmediate(() => res(this.run()))).then(okf, no);
    }
    private run(): { data: unknown; error: unknown } {
      const t = (this.db.tables[this.table] ??= []);
      const clone = <T,>(r: T): T => JSON.parse(JSON.stringify(r)) as T;
      if (this.op === "insert") {
        const rows = Array.isArray(this.payload) ? this.payload : [this.payload];
        if (rows.some((p) => p.id && t.some((r) => r.id === p.id))) return { data: null, error: { code: "23505", message: "duplicate key" } };
        this.db.writes++;
        const made = rows.map((p) => {
          this.db.clock += 1;
          const row = { id: randomUUID(), provider_job_id: null, image_urls: null, error: null, completed_at: null, created_at: new Date(this.db.clock).toISOString(), ...clone(p) };
          t.push(row);
          return row;
        });
        return { data: this.want === "many" ? made.map(clone) : clone(made[0]), error: null };
      }
      const hit = t.filter((r) => this.filters.every((f) => f(r)));
      if (this.op === "update") {
        if (this.db.failUpdate(this.table, this.payload as Obj)) return { data: null, error: { message: "stub: the database said no" } };
        if (hit.length) this.db.writes++;
        for (const r of hit) Object.assign(r, clone(this.payload));
        return { data: hit.map(clone), error: null };
      }
      if (this.op === "delete") {
        if (hit.length) this.db.writes++;
        this.db.tables[this.table] = t.filter((r) => !hit.includes(r));
        return { data: hit.map(clone), error: null };
      }
      let out = hit.map(clone);
      if (this.rng) out = out.slice(this.rng[0], this.rng[1] + 1);
      out = out.slice(0, this.lim);
      if (this.want === "many") return { data: out, error: null };
      if (this.want === "single" && out.length !== 1) return { data: null, error: { message: `${out.length} rows` } };
      return { data: out[0] ?? null, error: null };
    }
  }
  function keyRow(userId: string, id: string, plain: string): Row {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.ATLAS_KEY_SECRET!).digest(), iv);
    const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
    return { id, user_id: userId, provider: "atlas", name: "Test key", key_last4: plain.slice(-4), active: true, created_at: "2026-09-01T00:00:00Z", deleted_at: null,
      key_ciphertext: `v1:${Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64")}` };
  }
  const T0 = "2026-10-01T00:00:00Z";
  const asset = (id: string, role: string, url: string, is_default: boolean, sort: number) =>
    ({ id, user_id: UID, character_id: CHAR, role, url, name: null, width: null, height: null, is_default, sort, created_at: T0 });
  const freshDb = (withKey = true) => {
    const db = new FakeDb();
    if (withKey) db.tables.provider_keys.push(keyRow(UID, KEY_ID, "stub-key-carousel-1234"));
    const ch = (id: string, name: string) => ({ id, user_id: UID, name, gender: "female", template_id: null, notes: "", extra: "", settings: {},
      default_outfit_id: null, created_at: T0, updated_at: T0, avatar_url: null });
    db.tables.characters.push(ch(CHAR, "Elena"), ch(CHAR_NOFACE, "Mia"));
    db.tables.character_assets.push(
      asset(FACE1, "face", FACE_URL, true, 0),
      asset(FACE2, "face", FACE2_URL, false, 1),
      asset(BODY1, "body", `${S}/characters/${UID}/${CHAR}/refs/body.png`, true, 0),
    );
    return db;
  };
  const admin = (db: FakeDb) => db as unknown as Parameters<typeof startCarousel>[0];
  const ids = (n: number) => Array.from({ length: n }, () => randomUUID());
  const ALL = { styles: ["now", "big", "moment", "pro"], perStyle: 2 };
  const bodyOf = (over: Obj = {}) => ({ ids: ids(8), photoUrl: PHOTO, characterId: CHAR, ...ALL, ...over });
  const reset = () => {
    orCalls = [];
    gens = [];
    uploads = 0;
    storageGets = 0;
    orAnswer = orOk(reading());
    genAnswer = (n) => json(200, { data: { id: `pred-${n}` } });
  };
  const gensOf = (db: FakeDb) => db.tables.generations;

  // ── (8a) refusals, in order, before any write ──────────────────────────────
  {
    const cases: [string, Obj | null | string, number, string | RegExp, (() => void)?, (() => void)?][] = [
      ["not an object", "x", 400, /Send the carousel/],
      ["an unknown style", bodyOf({ styles: ["list"] }), 400, /Pick 1–7/],
      ["perStyle 7", bodyOf({ perStyle: 7 }), 400, /Pick 1–7/],
      ["duplicate styles", bodyOf({ styles: ["big", "big"] }), 400, /Pick 1–7/],
      ["ids ≠ the plan's count", bodyOf({ ids: ids(7) }), 400, /one unique id/],
      ["a repeated id", (() => { const x = ids(8); x[7] = x[0]; return bodyOf({ ids: x }); })(), 400, /one unique id/],
      ["another user's photo (before the character)", bodyOf({ photoUrl: `${S}/uploads/${OTHER}/p.jpg`, characterId: OTHER }), 400, /own files/],
      ["a foreign URL", bodyOf({ photoUrl: "https://evil.example/p.jpg" }), 400, /own files/],
      ["a video", bodyOf({ photoUrl: `${S}/uploads/${UID}/clip.mp4` }), 400, /picture, not a video/],
      ["an unknown character (before the key)", bodyOf({ characterId: OTHER }), 404, /character was not found/, () => {}, () => {}],
      ["a face picture of another role", bodyOf({ faceAssetId: BODY1 }), 400, "That face picture isn't Elena's."],
      ["a face picture that is not hers", bodyOf({ faceAssetId: OTHER }), 400, "That face picture isn't Elena's."],
      ["a character with no face", bodyOf({ characterId: CHAR_NOFACE }), 400, "Mia has no face picture yet."],
    ];
    for (const [name, body, status, words] of cases) {
      reset();
      const db = freshDb(name.includes("before the key") ? false : true);
      const r = await startCarousel(admin(db), UID, { body });
      const err = r.ok ? "" : r.error;
      ok(`(8a) refusal: ${name} → ${status}`, !r.ok && r.status === status && (typeof words === "string" ? err === words : words.test(err)), r);
      ok(`(8a) refusal: ${name} — nothing written, nothing sent`, db.writes === 0 && gensOf(db).length === 0 && atlasCalls() === 0 && orCalls.length === 0);
    }
    reset();
    let db = freshDb(false);
    let r = await startCarousel(admin(db), UID, { body: bodyOf() });
    ok("(8a) refusal: no key → 428 no_atlas_key", !r.ok && r.status === 428 && r.error === "no_atlas_key" && db.writes === 0, r);
    reset();
    db = freshDb(false);
    delete process.env.OPENROUTER_API_KEY;
    r = await startCarousel(admin(db), UID, { body: bodyOf() });
    ok("(8a) refusal: the key comes before the reader's config (428)", !r.ok && r.status === 428, r);
    db = freshDb();
    r = await startCarousel(admin(db), UID, { body: bodyOf() });
    ok("(8a) refusal: no OPENROUTER_API_KEY → 500, nothing written", !r.ok && r.status === 500 && /not configured/.test(r.error) && db.writes === 0, r);
    process.env.OPENROUTER_API_KEY = "golden-stub-not-a-key";
    // the same photo + character in flight
    db = freshDb();
    gensOf(db).push({ id: randomUUID(), user_id: UID, mode: "carousel", status: "processing", character_id: CHAR, provider_job_id: "atlas:x",
      created_at: new Date().toISOString(), params: { carousel: { id: "c-old", idx: 1, style: "big", photoUrl: PHOTO } } });
    r = await startCarousel(admin(db), UID, { body: bodyOf() });
    ok("(8a) refusal: the same photo + character in flight → 409, nothing written", !r.ok && r.status === 409 && /already being made into a carousel of Elena/.test(r.error) && db.writes === 0 && atlasCalls() === 0, r);
    // a stale one (an orphan past 15 min) does not hold the photo; another character's does not either
    gensOf(db)[0].provider_job_id = null;
    gensOf(db)[0].created_at = new Date(Date.now() - 16 * 60_000).toISOString();
    gensOf(db).push({ id: randomUUID(), user_id: UID, mode: "carousel", status: "processing", character_id: CHAR_NOFACE, provider_job_id: "atlas:y",
      created_at: new Date().toISOString(), params: { carousel: { id: "c-mia", idx: 1, style: "big", photoUrl: PHOTO } } });
    r = await startCarousel(admin(db), UID, { body: bodyOf() });
    ok("(8a) an orphaned carousel / another character's do not hold the photo", r.ok, r);
  }

  // ── (8b) the happy path: all four × 2, the face partly visible ─────────────
  {
    reset();
    const db = freshDb();
    const inserted: Obj[] = [];
    const origFrom = db.from.bind(db);
    db.from = (table: string) => {
      const q = origFrom(table) as Any;
      const ins = q.insert.bind(q);
      q.insert = (rows: Obj | Obj[]) => {
        if (table === "generations") inserted.push(...JSON.parse(JSON.stringify(Array.isArray(rows) ? rows : [rows])));
        return ins(rows);
      };
      return q;
    };
    const body = bodyOf();
    const r = await startCarousel(admin(db), UID, { body });
    ok("(8b) ok", r.ok, r);
    if (!r.ok) throw new Error("the happy path failed; stopping");
    const order = ["now_1", "now_2", "big_1", "big_2", "moment_1", "moment_2", "pro_1", "pro_2"];
    check("(8b) answer: generationIds = the ids, in order", r.generationIds, body.ids);
    check("(8b) answer: usd = 8 × $0.028", r.usd, 0.224);
    check("(8b) inserted: ONE insert of 8 rows under the ids", inserted.map((x) => x.id), body.ids);
    const c0 = inserted.map((x) => (x.params as Any).carousel);
    check("(8b) inserted: idx / of / style / n in the plan's order", c0.map((c: Any) => `${c.idx}/${c.of} ${c.style}_${c.n}`), order.map((n, i) => `${i + 1}/8 ${n}`));
    ok("(8b) inserted: one carousel id, pending, prompt \"\", the row constants", inserted.every((x) =>
      (x.params as Any).carousel.id === r.carouselId && x.status === "pending" && x.prompt === "" && x.mode === "carousel" && x.endpoint === "atlas" &&
      x.model === "google/nano-banana-2/edit-developer" && x.sampler_backend === "atlas" && x.character_id === CHAR && x.atlas_key_id === KEY_ID &&
      x.r2_prefix === `characters/${UID}/${CHAR}/carousels/${r.carouselId}` && !("batch_id" in x)), inserted[0]);
    check("(8b) inserted: the reading's fields null, progress 'reading photo', the BYOK stamps", (() => {
      const p = inserted[0].params as Any;
      return [p.carousel.faceVisible, p.carousel.shot, p.carousel.sentence, p.carousel.useRef, p.carousel.retried, p.carousel.photoUrl, p.carousel.characterName,
        p.carousel.faceAssetId, p.carousel.plan, p.progress, p.atlasUsd, p.atlasKey, p.creditCost, "bulk" in p];
    })(), [null, null, null, null, 0, PHOTO, "Elena", FACE1, ALL, { phase: "reading photo" }, 0.028, { id: KEY_ID, name: "Test key", last4: "1234" }, 0, false]);
    // the reading's call
    check("(8b) reading: ONE Gemini call", orCalls.length, 1);
    const call = orCalls[0] as Any;
    check("(8b) reading: model, temperature 0.4, no reasoning", [call.model, call.temperature, "reasoning" in call], ["google/gemini-3.8-flash", 0.4, false]);
    check("(8b) reading: strict json_schema carousel_reading = analysisJsonSchema(big, moment, pro)", call.response_format,
      { type: "json_schema", json_schema: { name: "carousel_reading", strict: true, schema: analysisJsonSchema(["big", "moment", "pro"], 2) } });
    check("(8b) reading: one user message — the merged prompt, then the photo", [call.messages.length, call.messages[0].role, call.messages[0].content.map((x: Any) => x.type)], [1, "user", ["text", "image_url"]]);
    check("(8b) reading: the text = mergedPrompt(big, moment, pro × 2)", call.messages[0].content[0].text, mergedPrompt(["big", "moment", "pro"], 2));
    const durl: string = call.messages[0].content[1].image_url.url;
    const meta = await sharp(Buffer.from(durl.slice(durl.indexOf(",") + 1), "base64")).metadata();
    check("(8b) reading: a JPEG data URL, long side 1536 (2000×1500 in)", [durl.startsWith("data:image/jpeg;base64,"), meta.width, meta.height], [true, 1536, 1152]);
    // the uploads + submits
    check("(8b) uploads: the photo once + the face once (face partial)", uploads, 2);
    check("(8b) submits: ONE generateImage per slide", gens.length, 8);
    const rows = body.ids.map((id) => gensOf(db).find((x) => x.id === id)!);
    const A1 = reading() as unknown as Analysis;
    const sentence = (i: number) => {
      const [style, n] = order[i].split("_");
      return poseSentence(A1, (reading() as Any).poses, style as Any, Number(n))!;
    };
    const prompts = rows.map((_, i) => buildSlidePrompt(A1, sentence(i)).prompt);
    check("(8b) rows: prompt = buildSlidePrompt(reading, the slide's sentence)", rows.map((x) => x.prompt), prompts);
    const sent = new Map(gens.map((g) => [g.prompt, g]));
    ok("(8b) submits: body = nanoEditRequestBody(prompt, [photo, face]) for each slide", prompts.every((p) =>
      JSON.stringify(sent.get(p)) === JSON.stringify(nanoEditRequestBody(p, ["https://atlas.example/u/1", "https://atlas.example/u/2"]))), gens[0]);
    ok("(8b) stamps: atlas:<id>, processing, a distinct prediction per row", rows.every((x) => x.status === "processing" && /^atlas:pred-\d$/.test(String(x.provider_job_id))) &&
      new Set(rows.map((x) => x.provider_job_id)).size === 8, rows.map((x) => [x.status, x.provider_job_id]));
    const p1 = rows[0].params as Any;
    check("(8b) rows: params filled — faceVisible / shot / sentence / useRef / inputs / analysis / keep, progress dropped", [
      p1.carousel.faceVisible, p1.carousel.shot, p1.carousel.sentence, p1.carousel.useRef, p1.carousel.inputs, p1.carousel.analysis, p1.carousel.keep, "progress" in p1,
    ], ["partial", "mirror selfie", "free hand moves to her hair", true, { photo: "https://atlas.example/u/1", face: "https://atlas.example/u/2" },
      { shot: "mirror selfie", face_visible: "partial", face_notes: "phone covers chin.", holding: "phone in right hand", framing: "close arm's-length selfie, head to chest", keep: ["phone held up", "hair over the left shoulder"] },
      ["phone held up", "hair over the left shoulder"], false]);
    check("(8b) rows: analysisUsd on slide 1 only", rows.map((x) => (x.params as Any).analysisUsd ?? null), [0.0042, null, null, null, null, null, null, null]);
    check("(8b) rows: readCarouselParams round-trips the filled params", readCarouselParams(p1)?.sentence, "free hand moves to her hair");
    check("(8b) jobs: 8, kind image, carousel idx 1…8, generating", r.jobs.map((j) => [j.kind, j.carousel?.idx, j.status, isCarouselJob(j)]),
      order.map((_, i) => ["image", i + 1, "generating", true]));
    // the same photo again while this one runs
    reset();
    const again = await startCarousel(admin(db), UID, { body: bodyOf() });
    ok("(8b) the same photo + character again while it runs → 409", !again.ok && again.status === 409 && atlasCalls() === 0, again);
    // a replayed POST (the same ids)
    const db2 = freshDb();
    const b2 = bodyOf();
    reset();
    await startCarousel(admin(db2), UID, { body: b2 });
    gensOf(db2).forEach((x) => (x.status = "completed")); // that one is done
    reset();
    const replay = await startCarousel(admin(db2), UID, { body: b2 });
    ok("(8b) a replayed POST (ids taken) → 409, nothing more written or sent", !replay.ok && replay.status === 409 && gensOf(db2).length === 8 && atlasCalls() === 0 && orCalls.length === 0, replay);
  }

  // ── (8c) the face rule, a now-only plan, the bulk link ─────────────────────
  {
    reset();
    orAnswer = orOk(reading({ face_visible: "hidden", face_notes: "not visible, she faces the mirror away" }));
    const db = freshDb();
    const r = await startCarousel(admin(db), UID, { body: bodyOf({ faceAssetId: FACE2 }) });
    ok("(8c) hidden: ok", r.ok, r);
    check("(8c) hidden: the photo uploaded, NO face reference", uploads, 1);
    ok("(8c) hidden: every submit carries ONE image", gens.length === 8 && gens.every((g) => JSON.stringify(g.images) === JSON.stringify(["https://atlas.example/u/1"])), gens.map((g) => g.images));
    ok("(8c) hidden: base §2b, useRef false, no inputs.face", gensOf(db).every((x) => String(x.prompt).startsWith(BASE_HIDDEN + "\n\n") &&
      (x.params as Any).carousel.useRef === false && !("face" in (x.params as Any).carousel.inputs) && (x.params as Any).carousel.faceAssetId === FACE2));
    reset();
    orAnswer = orOk(reading({ face_visible: "full" }));
    const db2 = freshDb();
    const r2 = await startCarousel(admin(db2), UID, { body: bodyOf({ ids: ids(2), styles: ["now"], perStyle: 6 }), bulk: { batchId: "b-1", itemId: "i-1", idx: 3 } });
    ok("(8c) now-only (capped at 2) + bulk: ok", r2.ok, r2);
    check("(8c) now-only: the reading is ANALYSE alone, no poses in the schema", [(orCalls[0] as Any).messages[0].content[0].text === ANALYSE,
      "poses" in (orCalls[0] as Any).response_format.json_schema.schema.properties], [true, false]);
    check("(8c) full: 2 uploads, 2 images per submit, base §2", [uploads, gens.map((g) => (g.images as string[]).length), gensOf(db2).every((x) => String(x.prompt).startsWith(BASE_FACE))], [2, [2, 2], true]);
    ok("(8c) bulk: batch_id + params.bulk on every slide row", gensOf(db2).every((x) => x.batch_id === "b-1" && JSON.stringify((x.params as Any).bulk) === JSON.stringify({ batchId: "b-1", itemId: "i-1", idx: 3 })));
    ok("(8c) now 1 / now 2 = left_panel / right_panel", gensOf(db2).map((x) => (x.params as Any).carousel.sentence).join("|") === "free hand moves to her hair|head tilts slightly left");
  }

  // ── (8d) failures: the key refused, the reading refused, fewer poses, a stamp, a bad shape ──
  {
    reset();
    genAnswer = () => json(401, { error: "unauthorized" });
    const db = freshDb();
    const r = await startCarousel(admin(db), UID, { body: bodyOf() });
    const words = 'The key "Test key" was refused (HTTP 401); nothing was generated. Check it under Settings › Keys.';
    ok("(8d) key refused: 502 with the key words", !r.ok && r.status === 502 && r.error === words && (r.generationIds?.length ?? 0) === 8, r);
    ok("(8d) key refused: at most the first 4 (in flight together) were sent; nothing after", gens.length <= 4 && gens.length >= 1, gens.length);
    ok("(8d) key refused: every slide failed with the words, none processing", gensOf(db).every((x) => x.status === "failed" && x.error === words && !x.provider_job_id));
    // one refusal among successes: the rest not sent yet fail too, the sent ones stay
    reset();
    genAnswer = (n) => (n === 3 ? json(403, {}) : json(200, { data: { id: `pred-${n}` } }));
    const dbb = freshDb();
    const rb = await startCarousel(admin(dbb), UID, { body: bodyOf() });
    const st = gensOf(dbb).map((x) => x.status);
    ok("(8d) key refused mid-way: the sent slides stay processing, the unsent ones fail, nothing sent after", rb.ok &&
      st.filter((s) => s === "processing").length === gens.length - 1 && st.filter((s) => s === "failed").length === 8 - (gens.length - 1) && gens.length <= 6, { st, sent: gens.length });

    reset();
    orAnswer = () => json(200, { choices: [{ finish_reason: "content_filter", message: { content: "" } }] });
    const db2 = freshDb();
    const r2 = await startCarousel(admin(db2), UID, { body: bodyOf() });
    ok("(8d) reading refused: 422, every row failed 'Couldn't read the photo: …', ZERO Atlas calls", !r2.ok && r2.status === 422 && r2.generationIds?.length === 8 &&
      gensOf(db2).every((x) => x.status === "failed" && String(x.error).startsWith("Couldn't read the photo: ") && !("progress" in (x.params as Any))) && atlasCalls() === 0, r2);
    check("(8d) reading refused: no retry on a refusal", orCalls.length, 1);

    reset();
    let n = 0;
    orAnswer = () => (++n === 1 ? json(503, { error: { message: "overloaded", code: 503 } }) : orOk(reading())());
    const db2b = freshDb();
    const r2b = await startCarousel(admin(db2b), UID, { body: bodyOf() });
    ok("(8d) reading: one retry on a transient 503, then on", r2b.ok && orCalls.length === 2, { r2b, calls: orCalls.length });

    reset();
    orAnswer = orOk(reading({ face_visible: "maybe" }));
    const db2c = freshDb();
    const r2c = await startCarousel(admin(db2c), UID, { body: bodyOf() });
    ok("(8d) reading: a bad shape (face_visible) → 502, all failed, nothing sent", !r2c.ok && r2c.status === 502 && /wrong shape/.test(r2c.error) && atlasCalls() === 0 && gensOf(db2c).every((x) => x.status === "failed"), r2c);
    reset();
    orAnswer = orOk(reading({}, { big: ["a", "b"], moment: "x", pro: ["p", "q"] }));
    const r2d = await startCarousel(admin(freshDb()), UID, { body: bodyOf() });
    ok("(8d) reading: poses.moment not a list → 502", !r2d.ok && r2d.status === 502 && atlasCalls() === 0, r2d);

    reset();
    orAnswer = orOk(reading({}, { big: ["big one", "big two"], moment: ["moment one"], pro: ["pro one", "pro two"] }));
    const db3 = freshDb();
    const r3 = await startCarousel(admin(db3), UID, { body: bodyOf() });
    const m2 = gensOf(db3).find((x) => (x.params as Any).carousel.style === "moment" && (x.params as Any).carousel.n === 2)!;
    ok("(8d) fewer poses: only moment_2 fails, with the words; 7 sent", r3.ok && gens.length === 7 && m2.status === "failed" && m2.error === "The reader gave 1 poses for moment" &&
      gensOf(db3).filter((x) => x.status === "processing").length === 7, { st: gensOf(db3).map((x) => [x.status, x.error]) });

    reset();
    const db3b = freshDb();
    const r3b = await startCarousel(admin(db3b), UID, { body: bodyOf(), deadlineMs: Date.now() + 20_000 });
    ok("(8d) past the deadline: the unsent slides fail 'The server stopped before the slide was sent', nothing sent", !r3b.ok && r3b.status === 502 &&
      gensOf(db3b).every((x) => x.status === "failed" && x.error === "The server stopped before the slide was sent") && atlasCalls() === 0, r3b);

    reset();
    const db4 = freshDb();
    db4.failUpdate = (t, patch) => t === "generations" && "provider_job_id" in patch && String(patch.provider_job_id).startsWith("atlas:");
    const r4 = await startCarousel(admin(db4), UID, { body: bodyOf({ ids: ids(2), styles: ["big"], perStyle: 2 }) });
    ok("(8d) a stamp that fails (twice): the rows are NOT failed — pending, no id, the prompt kept; the answer ok", r4.ok && gens.length === 2 &&
      gensOf(db4).every((x) => x.status === "pending" && x.provider_job_id === null && !x.error && String(x.prompt).length > 100), gensOf(db4).map((x) => [x.status, x.error]));
  }

  // ── (8e) one count per style (Slice D): now 2 · moment 4 · pro 1 → 7 slides, ONE reading asking 4 ──
  {
    const PLAN_D = { styles: ["now", "moment", "pro"], perStyle: 2, counts: { moment: 4, pro: 1 } };
    reset();
    const refused = await startCarousel(admin(freshDb()), UID, { body: bodyOf({ ...PLAN_D, ids: ids(8) }) });
    ok("(8e) ids ≠ the counted plan's 7 → 400, nothing sent", !refused.ok && refused.status === 400 && /one unique id/.test(refused.error) && atlasCalls() === 0, refused);
    reset();
    const bad = await startCarousel(admin(freshDb()), UID, { body: bodyOf({ ...PLAN_D, ids: ids(7), counts: { moment: 7 } }) });
    ok("(8e) a count of 7 → 400 'Pick 1–7…'", !bad.ok && bad.status === 400 && /Pick 1–7/.test(bad.error), bad);
    reset();
    const four = { moment: ["m1", "m2", "m3", "m4"], pro: ["p1", "p2", "p3", "p4"] };
    orAnswer = orOk(reading({}, four));
    const db = freshDb();
    const body = bodyOf({ ...PLAN_D, ids: ids(7) });
    const r = await startCarousel(admin(db), UID, { body });
    ok("(8e) ok", r.ok, r);
    const rows = body.ids.map((id) => gensOf(db).find((x) => x.id === id)!);
    const cs = rows.map((x) => (x.params as Any).carousel);
    check("(8e) rows: 7 in the plan's order, idx / of", cs.map((c: Any) => `${c.idx}/${c.of} ${c.style}_${c.n}`),
      ["now_1", "now_2", "moment_1", "moment_2", "moment_3", "moment_4", "pro_1"].map((n, i) => `${i + 1}/7 ${n}`));
    check("(8e) reading: ONE Gemini call", orCalls.length, 1);
    const call = orCalls[0] as Any;
    check("(8e) reading: asks for 4 poses per style (the max) — mergedPrompt(moment, pro × 4)", call.messages[0].content[0].text, mergedPrompt(["moment", "pro"], 4));
    check("(8e) reading: the schema for moment, pro × 4", call.response_format.json_schema.schema, analysisJsonSchema(["moment", "pro"], 4));
    check("(8e) sentences: now = the panels, moment = its first 4, pro = its first 1 only", cs.map((c: Any) => c.sentence),
      ["free hand moves to her hair", "head tilts slightly left", "m1", "m2", "m3", "m4", "p1"]);
    check("(8e) submits: 7, every row processing", [gens.length, rows.every((x) => x.status === "processing")], [7, true]);
    check("(8e) params.carousel.plan stores the counts", cs.map((c: Any) => JSON.stringify(c.plan)), Array(7).fill(JSON.stringify(PLAN_D)));
    check("(8e) answer: usd = 7 × $0.028, jobs carry the plan", [r.ok && r.usd, r.ok && r.jobs[0].carousel?.plan], [0.196, PLAN_D]);
  }

  // ── (9) settle ─────────────────────────────────────────────────────────────
  {
    const slideRow = (over: Obj = {}, carousel: Obj = {}): Obj => ({
      id: randomUUID(), user_id: UID, mode: "carousel", status: "processing", provider_job_id: "atlas:p1", prompt: "THE PROMPT", error: null,
      image_urls: null, completed_at: null, character_id: CHAR, atlas_key_id: KEY_ID, r2_prefix: `characters/${UID}/${CHAR}/carousels/c9`,
      created_at: new Date(Date.now() - 60_000).toISOString(),
      params: { carousel: { id: "c9", idx: 3, of: 8, style: "moment", n: 1, photoUrl: PHOTO, faceAssetId: FACE1, useRef: true, faceVisible: "partial",
        retried: 0, inputs: { photo: "https://atlas.example/in/photo", face: "https://atlas.example/in/face" }, ...carousel },
        atlasUsd: 0.028, atlasKey: { id: KEY_ID, name: "Test key", last4: "1234" }, creditCost: 0 },
      ...over,
    });
    const settle = (db: FakeDb, row: Obj, source: "webhook" | "reconcile" = "reconcile") =>
      settleWanGeneration(admin(db), JSON.parse(JSON.stringify(row)), undefined, { source });
    const BLOCKED = "Content violates platform security policy and has been blocked";

    const r0 = slideRow();
    check("(9) atlasMirrorKey: a slide → <r2_prefix>/<style>_<n>.jpg", atlasMirrorKey(r0 as Any), `characters/${UID}/${CHAR}/carousels/c9/moment_1.jpg`);
    check("(9) atlasMirrorKey: a Wan row unchanged", atlasMirrorKey({ id: "g", user_id: UID, r2_prefix: "x/y", params: { wan: true } }), "x/y/output_0.mp4");
    check("(9) isWanRow: a pending slide with no id yet; a row with neither", [isWanRow({ provider_job_id: null, params: { carousel: { id: "c", idx: 1, style: "big" } } }), isWanRow({ provider_job_id: null, params: {} })], [true, false]);
    check("(9) Costs' isWanRow: a carousel slide (by params, by mode) is BYOK", [spend.isWanRow({ params: r0.params as Obj }), spend.isWanRow({ mode: "carousel", params: {} }), spend.rowUsd({ mode: "carousel", prompt: "", image_urls: null, params: { carousel: { id: "c", idx: 1, style: "big" }, analysisUsd: 0.004 } })], [true, true, 0.004]);

    // the content filter → sent once more
    reset();
    let db = freshDb();
    gensOf(db).push(r0);
    preds.p1 = { status: "failed", error: BLOCKED };
    let out = await settle(db, r0);
    const g = gensOf(db)[0] as Any;
    ok("(9) filter: 'inflight', ONE more generateImage — the same prompt, the stored inputs", out === "inflight" && gens.length === 1 &&
      JSON.stringify(gens[0]) === JSON.stringify(nanoEditRequestBody("THE PROMPT", ["https://atlas.example/in/photo", "https://atlas.example/in/face"])), { out, gens });
    ok("(9) filter: the row stays processing on a fresh id, error null, retried 1, resubmittedAt set", g.status === "processing" && g.provider_job_id === "atlas:pred-1" &&
      g.error === null && g.params.carousel.retried === 1 && typeof g.params.resubmittedAt === "string", g);
    // the second block → failed with the reason
    preds["pred-1"] = { status: "failed", error: BLOCKED };
    out = await settle(db, gensOf(db)[0]);
    ok("(9) filter twice: failed with Atlas's reason, nothing more sent", out === "failed" && gensOf(db)[0].status === "failed" && gensOf(db)[0].error === BLOCKED && gens.length === 1, { out, row: gensOf(db)[0] });

    // a non-filter failure never retries
    reset();
    db = freshDb();
    const r1 = slideRow({ provider_job_id: "atlas:p2" });
    gensOf(db).push(r1);
    preds.p2 = { status: "failed", error: "timeout at the provider" };
    out = await settle(db, r1);
    ok("(9) a non-filter failure: failed, no generateImage", out === "failed" && gens.length === 0 && gensOf(db)[0].error === "timeout at the provider", out);
    // a slide already retried once: no second automatic retry
    reset();
    db = freshDb();
    const r1b = slideRow({ provider_job_id: "atlas:p1" }, { retried: 1 });
    gensOf(db).push(r1b);
    out = await settle(db, r1b);
    ok("(9) retried already: the filter's failure fails it, nothing sent", out === "failed" && gens.length === 0, out);

    // webhook vs reconcile racing on the same failed prediction: sent ONCE
    reset();
    db = freshDb();
    const r2 = slideRow({ provider_job_id: "atlas:p3" });
    const snap = JSON.parse(JSON.stringify(r2)) as Obj; // what a late settle read before the resend
    gensOf(db).push(r2);
    preds.p3 = { status: "failed", error: BLOCKED };
    const both = await Promise.all([settle(db, r2, "webhook"), settle(db, r2, "reconcile"), settle(db, r2, "reconcile")]);
    ok("(9) race (webhook + 2 reconciles): ONE generateImage, all 'inflight', the row on the new id, retried 1", gens.length === 1 && both.every((x) => x === "inflight") &&
      gensOf(db)[0].provider_job_id === "atlas:pred-1" && (gensOf(db)[0].params as Any).carousel.retried === 1 && gensOf(db)[0].status === "processing", { both, n: gens.length, row: gensOf(db)[0] });
    // a late settle still holding the OLD prediction and params cannot fail the resent row
    await settleWanGeneration(admin(db), snap as Any, { state: "failed", error: "late" }, { source: "webhook" });
    ok("(9) a stale settle (old id, old params) cannot fail or complete the resent row", gensOf(db)[0].status === "processing" &&
      gensOf(db)[0].provider_job_id === "atlas:pred-1" && gensOf(db)[0].error === null, gensOf(db)[0]);

    // an expired input: Atlas says 400 → re-uploaded from our storage once, sent again
    reset();
    db = freshDb();
    const r3 = slideRow({ provider_job_id: "atlas:p4" });
    gensOf(db).push(r3);
    preds.p4 = { status: "failed", error: BLOCKED };
    genAnswer = (n) => (n === 1 ? json(400, { error: "image url expired" }) : json(200, { data: { id: `pred-${n}` } }));
    out = await settle(db, r3);
    const g3 = gensOf(db)[0] as Any;
    ok("(9) expired input: re-fetched (photo + face) from our storage, re-uploaded, sent twice in all, the new inputs stored", out === "inflight" && gens.length === 2 && storageGets === 2 &&
      uploads === 2 && JSON.stringify(gens[1].images) === JSON.stringify(["https://atlas.example/u/1", "https://atlas.example/u/2"]) &&
      JSON.stringify(g3.params.carousel.inputs) === JSON.stringify({ photo: "https://atlas.example/u/1", face: "https://atlas.example/u/2" }) && g3.provider_job_id === "atlas:pred-2", { out, n: gens.length, storageGets, uploads, g3 });

    // the resubmit clock: a slide sent again an hour after its carousel is not an orphan / past 45 min
    const old = new Date(Date.now() - 60 * 60_000).toISOString();
    const fresh = new Date(Date.now() - 60_000).toISOString();
    check("(9) atlasClockStart: resubmittedAt when later, else created_at", [atlasClockStart({ created_at: old, params: { resubmittedAt: fresh } }) === Date.parse(fresh),
      atlasClockStart({ created_at: fresh, params: { resubmittedAt: old } }) === Date.parse(fresh), atlasClockStart({ created_at: old, params: {} }) === Date.parse(old)], [true, true, true]);
    reset();
    db = freshDb();
    const r4 = slideRow({ provider_job_id: null, created_at: old }, {});
    (r4.params as Any).resubmittedAt = fresh;
    gensOf(db).push(r4);
    ok("(9) the orphan rule counts from the resubmit", (await settle(db, r4)) === "inflight" && gensOf(db)[0].status === "processing");
    const r4b = slideRow({ provider_job_id: null, created_at: old, status: "pending" });
    gensOf(db).push(r4b);
    ok("(9) a slide that never got an id 60 min after its carousel: failed by the orphan rule", (await settle(db, r4b)) === "failed");

    // the manual retry
    reset();
    db = freshDb();
    const r5 = slideRow({ status: "failed", error: BLOCKED, completed_at: fresh, provider_job_id: "atlas:p5" }, { retried: 1 });
    (r5.params as Any).settledBy = "webhook";
    gensOf(db).push(r5);
    let m = await retryCarouselSlide(admin(db), UID, { id: r5.id as string }, { source: "manual" });
    const g5 = gensOf(db)[0] as Any;
    ok("(9) manual: a failed slide → processing on a fresh id, error null, completed_at null, retried 2, one generateImage", m.ok && gens.length === 1 && g5.status === "processing" &&
      g5.error === null && g5.completed_at === null && g5.provider_job_id === "atlas:pred-1" && g5.params.carousel.retried === 2 && !("settledBy" in g5.params) && m.ok && m.job.status === "generating" && m.job.carousel?.idx === 3, { m, g5 });
    m = await retryCarouselSlide(admin(db), UID, { id: r5.id as string }, { source: "manual" });
    ok("(9) manual: 409 while it is in flight, nothing sent", !m.ok && m.status === 409 && gens.length === 1, m);
    m = await retryCarouselSlide(admin(db), OTHER, { id: r5.id as string }, { source: "manual" });
    ok("(9) manual: another user's slide → 404", !m.ok && m.status === 404, m);
    const db6 = freshDb(false);
    const r6 = slideRow({ status: "failed" });
    gensOf(db6).push(r6);
    m = await retryCarouselSlide(admin(db6), UID, { id: r6.id as string }, { source: "manual" });
    ok("(9) manual: no key → 428, the row untouched", !m.ok && m.status === 428 && gensOf(db6)[0].status === "failed", m);
    const db7 = freshDb();
    const r7 = slideRow({ status: "failed", prompt: "" });
    gensOf(db7).push(r7);
    m = await retryCarouselSlide(admin(db7), UID, { id: r7.id as string }, { source: "manual" });
    ok("(9) manual: a slide that never got a prompt → 400, untouched", !m.ok && m.status === 400 && gensOf(db7)[0].status === "failed", m);
    reset();
    const db8 = freshDb();
    const r8 = slideRow({ status: "failed" });
    gensOf(db8).push(r8);
    genAnswer = () => json(401, {});
    m = await retryCarouselSlide(admin(db8), UID, { id: r8.id as string }, { source: "manual" });
    ok("(9) manual: the key refused → 502, the row failed again with the key words", !m.ok && m.status === 502 && gensOf(db8)[0].status === "failed" && /^The key "Test key" was refused \(HTTP 401\)/.test(String(gensOf(db8)[0].error)), m);

    // rowToJob / mergeRows
    const job = rowToJob(gensOf(db)[0] as Any);
    check("(9) rowToJob: kind image, carousel read, isCarouselJob, 896×1200 when the params say so", [job.kind, job.carousel?.style, isCarouselJob(job), rowToJob({ ...(gensOf(db)[0] as Any), params: { ...(gensOf(db)[0] as Any).params, width: 896, height: 1200 } }).width], ["image", "moment", true, 896]);
    const upd = mergeRows([job], [{ ...(gensOf(db)[0] as Any), params: null, status: "completed", image_urls: ["https://storage.realstagram.ai/x/moment_1.jpg"], completed_at: new Date().toISOString() }]);
    check("(9) mergeRows: a params-less UPDATE keeps the card's carousel", [upd[0].carousel?.idx, upd[0].kind, upd[0].status, upd[0].images], [3, "image", "done", ["https://storage.realstagram.ai/x/moment_1.jpg"]]);
    check("(9) rowToJob: a non-carousel row has no carousel / kind", (() => { const j = rowToJob({ id: "x", provider_job_id: null, status: "completed", prompt: "", mode: "swap", params: { swap: {} }, image_urls: [], error: null, created_at: T0 }); return ["carousel" in j, "kind" in j]; })(), [false, false]);
  }
}

const total = pass + fail;
console.log(fail ? `${pass}/${total} OK — ${fail} failed` : `${pass}/${total} OK`);
process.exit(fail ? 1 : 0);
