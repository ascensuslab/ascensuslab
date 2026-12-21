// Character swap golden (CSW1, 2026-12-01; CSW6 the same day: the owner's two templates, her look, the room-only
// depth map) — offline, free, pure: the Image Studio's Character swap.
//   O  the outline validates against the REAL registry (src/lib/workflows/system.ts), { id: null, slug, version 2 } maps to
//      its recipe, every llm and paid step retries once, only the swaps are left out on failure, the models (Neon,
//      Depth Anything V2, SAM 3, Seedream 5.5 Edit), the room step is the media node's room op
//   T  the templates' texts = docs/character-swap/A-pose-match.md and B-body-match.md, byte for byte: A's system prompt,
//      B's (= A's + "\n\n" + the BODY block), the BODY block, the user message; each character's HEADER / HEADER_R and the
//      FOOTERs assembled from her seed look; B's prompt for Aria = the real assembled prompt of room-batch15
//      (scripts/fixtures/character-swap/aria-2-R-prompt.txt); A's for Aria = the carousel tutorial's prompt
//   L  her look: read, checked, Aria's for a field she has none of; the seeds by name
//   W  the words in the recipe: a paragraph given is used as given; a prompt written by hand replaces the whole prompt;
//      one take per try; no match = the reel's words (a version-1 run, the video swap)
//   R  the recipe on a fake runtime: Body = depth → mask (SAM 3, "woman") → room → describe (Neon: picture, bust, body,
//      B's system) → … → swaps with [room-only map, face, bust, body], png; Pose = depth → describe (picture only) →
//      swaps with [depth map, …], mask and room skipped; Swap again reuses depth / mask / room / paragraph; a version-1
//      outline runs as Pose
//   D  the room-only depth map (roomDepth.ts) on raw pixels: an empty mask changes nothing; her widened area is filled
//      from the room (a flat room stays flat, a gradient room is continued), the far side untouched, the band blended
//   B  the request a press sends (swapBody): inputs (match, look), her two body pictures, the size, the stamp
//   V  a run read back as a try: four steps (Pose) or five (Body: Room only), their lines and prices, Neon's line with
//      the match and Aria's-look note, running / failed / reused, the progress, what Neon saw
//   C  a changed step: the Next row's words and price, what Swap again reuses (mask and room-only map too), Try it again,
//      the marked words, Write again sends Neon's call as it was
//   P  prices and sizes: Body ≈ $0.065 · $0.12 · $0.23, Pose ≈ $0.059 · $0.11 · $0.22 (PR1); Seedream's size per quality and shape
//   S  the page's seams: a swap try opens again as Character swap with its picture, her and settings (match too); the
//      route opens with the session gate and has its Activity words; the Studio drops the numbered headings and the
//      line under the prompt; the character settings writer keeps, checks and clears her look
//   H  the Prompt tool (the owner, 11:44Z): one built-in, "Swap · Body match" = the recipe's own Neon call (neonFields),
//      its inputs in order (the picture, her bust, her body) and why Write is off; the slice-2 built-ins gone (a copy of
//      one hidden, the account's own kept); the tool is "Prompt"; the Engine menu lists Tools after the models (12-01 12:57Z)
//   DT the Draw tool (DT1, the owner 13:04Z): a fifth tool "Draw" (Free, Save), pickable in the Image Studio, listed in
//      the Video Studio; its draft (the picture and its marks) and its tries read back (kept in the browser like
//      Keyframe's, whose key is unchanged); the bar is the drawing surface (MarkCanvas, markedFile — the removed Edit
//      page's, now draw/); its try's Next row (lib/studio/marks.ts: scripts/draw-golden.mts)
//   CB the Carousel engine (CB2, 2026-12-01 — the Nano Banana carousel; CB1's swap-per-slide checks replaced): its id (not
//      a Character swap) and menu row and pane, the positions (CR1's seven, DEFAULT_PLAN), the plan body, the bar's state
//      kept, the blocked words, the price, the press (ONE builtin:carousel run, CR1's inputs, the Studio's stamp), a CB1
//      run still a Character swap try, Again, the slides in plan order, the zip's names, the hand-offs (Trending →
//      Character swap), the /studio/carousel redirect, the top bar, History's Open in Studio
//   npm run character-swap:golden        exit 0 = all passed; otherwise the failures, exit 1
import { definition, POSE_WRITER, SWAP_DEPTH, SWAP_MODEL, SWAP_NEON, SWAP_SAM } from "@/lib/characterSwap/definition";
import { hasCircle, herKneeUp } from "@/lib/characterSwap/herBody";
import { ARIA_SWAP_LOOK, NO_SWAP_LOOK, LOOK_KEYS, SEED_LOOKS, checkLook, descriptionOf, lookOf, pressLook, readStoredLook } from "@/lib/characterSwap/look";
import {
  BODY_BLOCK, PC_POSE_BLOCK, PREVIS_PROMPT, SAM_FIELDS, SYSTEM_POSE, USER_MESSAGE, bodyFooter, bodyHeader, neonFields, neonSystem, pcFooter, pcPromptFor, pcWriterSystem, poseFooter, poseHeader, swapPromptFor,
  MATCH_DEFAULT,
} from "@/lib/characterSwap/templates";
import { ROOM, distanceSquared, roomDepth } from "@/lib/characterSwap/roomDepth";
import { systemWorkflow } from "@/lib/workflows/system";
import { registry } from "@/lib/workflows/nodes";
import { MEDIA_OPS } from "@/lib/workflows/nodes/media";
import { RECIPES, recipeForNewRun } from "@/lib/recipes";
import { characterSwap, paragraphOf, previsFields, previsSizeOf, promptOf, seedreamFormat, seedreamParams, swapCallFields, swapCheck } from "@/lib/recipes/characterSwap";
import { ARIA_LOOK, NEON_MOTION, swapPrompt } from "@/lib/reels/prompts";
import { motionAgainDefinition } from "@/lib/characterSwap/video";
import { definition as videoSwapDefinition } from "@/lib/characterSwap/videoDefinition";
import { CAROUSEL_SWAP } from "@/lib/tutorials/carouselSwap";
import {
  NO_LOOK_NOTE, CHARACTER_SWAP, herThree, markedRuns, readSwapSettings, readSwapStamp, swapBlocked, swapBody, swapChange, swapPressUsd, swapMatchesUsd, swapSettingsValue, SWAP_CONTROLS, swapControlOf, matchesOfControl, controlNameOf,
  swapOutfitsIn, swapNoteFor, swapNoteSet, SWAP_NOTE_MAX, swapRetry, swapReuse, swapSettingsLine, swapSize, swapTryOf, usd, writeAgainAskedDefinition, writeAgainDefinition, swapPressBodies, SWAP_STOP_AFTER, SWAP_PRICES,
  swapParamsOf, swapWithParam, swapLegacySize, swapSentView, SWAP_PHOTO_TOKEN, SWAP_OWN_FIELDS, swapLikeFrom, seedreamEditUsd, swapSizedUsd,
  swapModelDraftOf, swapSettingRows, swapSentLabels, swapMakerOf, swapWithMaker, swapTakeUsd,
  SWAP_LIKE_SIZES, swapLikeSizeOf, swapLikeFromOf, swapLikeLine, seedreamSizeName, swapHandLine,
} from "@/lib/studio/characterSwap";
import { MAKERS, makerForRun, makerOf } from "@/lib/describeGenerate/generators";
import { moveItem } from "@/lib/studio/moveItem";
import { tagsIn } from "@/lib/studio/tags";
import { readCharacterFields } from "@/lib/charactersServer";
import type { RunView, StepView, WorkflowDefinition } from "@/lib/workflows/types";
import { LIKE_PICTURE, nearestShape, newDraft, openedDraft, ratioOf } from "@/lib/studio/play";
import { APP_WORDS } from "@/lib/activityWords";
import { existsSync, readFileSync } from "node:fs";
import { KREA2_ENGINE, KREA2_NAME, KREA2_WORDS, krea2PressUsd } from "@/lib/studio/krea2Engine";
import { QWEN21_ENGINE, QWEN21_NAME, QWEN21_WORDS, qwen21Body, qwen21MissingKey, qwen21PicsOf, qwen21PressUsd, readQwen21Settings } from "@/lib/studio/qwen21Engine";
import { definition as qwen21Def } from "@/lib/qwen21/definition";
import { swapSteps } from "@/lib/studio/outputLightbox";
import { rawWordOf } from "@/components/lightbox/lightboxModel";
import { BFS_FULLBODY_TEMPLATE } from "@/lib/swap/bfsFullbodyTemplate";
import { composeSystem } from "@/lib/swapPrompt";
import { fillTemplate, listedTemplates, migrateHelperDraft, newHelperDraft, readHelperTemplate, templateInputs } from "@/lib/studio/helper";
import { EDIT_WORDS } from "@/lib/studio/edit";
import { FRAME_TRIES_MAX, TOOL_KEYS, TOOL_NAME, TOOL_PRICE, TOOL_VERB, isBrowserTool, readFrameTries, toolId, toolKeyOf } from "@/lib/studio/tools";
import { DRAW_TRIES_MAX, NEW_DRAW, drawOn, drawPic, isDrawTry, marksWord, readDrawDraft, readDrawTries } from "@/lib/studio/draw";

let pass = 0;
const fails: string[] = [];
const ok = (cond: unknown, what: string) => (cond ? pass++ : fails.push(what));
const throws = (fn: () => unknown, re: RegExp, what: string) => {
  try {
    fn();
    fails.push(`${what}: did not throw`);
  } catch (e) {
    ok(re.test(e instanceof Error ? e.message : String(e)), `${what}: ${e instanceof Error ? e.message : e}`);
  }
};

// ── O ──
const wf = systemWorkflow(definition);
const keys = wf.definition.steps.map((s) => s.key);
ok(JSON.stringify(keys) === JSON.stringify(["depth", "mask", "room", "skeleton", "previs", "describe", "paragraph", "swapPrompt", "swaps", "swapCheck"]), `O the steps: ${keys.join(", ")}`);
ok(wf.id === null && wf.slug === "character-swap" && wf.version === 3 && wf.name === "Pose control", "O { id: null, slug: character-swap, version 3, PC1 named Pose control }");
ok(recipeForNewRun(wf) === RECIPES["character-swap"] && RECIPES["character-swap"] === characterSwap, "O recipeForNewRun maps the outline to its recipe");
for (const s of wf.definition.steps) {
  const node = registry[s.kind];
  ok(!!node, `O ${s.key}: a known kind (${s.kind})`);
  if (s.kind === "llm" || node?.paid) ok(s.retry?.on === "transient" && s.retry?.times === 1, `O ${s.key}: retry once`);
  ok((s.onError === "skip") === (s.key === "swaps"), `O ${s.key}: onError ${s.onError ?? "fail"}`);
}
const stepOf = (k: string) => wf.definition.steps.find((s) => s.key === k);
const modelOf = (k: string) => stepOf(k)?.with.model;
ok(modelOf("describe") === POSE_WRITER && modelOf("depth") === SWAP_DEPTH && modelOf("mask") === SWAP_SAM && modelOf("swaps") === SWAP_MODEL && modelOf("previs") === SWAP_MODEL && stepOf("skeleton")?.kind === "media" && stepOf("skeleton")?.with.op === "still", "O PC1 Gemini, Depth Anything V2, SAM 3, the skeleton (media still), Previs + swaps on Seedream 5.5 Edit");
ok(POSE_WRITER === "google/gemini-3.8-flash" && SWAP_NEON === "deepseek/deepseek-v4.1-flash-1017" && SWAP_MODEL === "bytedance/seedream-v5.5/edit" && SWAP_SAM === "meta/sam-3/image-segmentation", "O the models' ids (PC1: Pose control's writer Gemini 3.8 Flash; the picture reader stays the video swap's)");
ok(stepOf("room")?.kind === "media" && stepOf("room")?.with.op === "room" && (MEDIA_OPS as readonly string[]).includes("room"), "O Room only = the media node's room op");
ok(wf.definition.inputs.find((i) => i.key === "match")?.default === "pose" && MATCH_DEFAULT === "pose", "O Match defaults to Pose (MD1, 12-02)");

// ── T: the templates = the .md files ──
const section = (md: string, title: string): string => {
  const lines = md.split("\n");
  const i = lines.indexOf(`## ${title}`);
  if (i < 0 || lines[i + 1] !== "```text") throw new Error(`no section "${title}"`);
  return lines.slice(i + 2, lines.indexOf("```", i + 2)).join("\n");
};
const A = readFileSync("docs/character-swap/A-pose-match.md", "utf8");
const B = readFileSync("docs/character-swap/B-body-match.md", "utf8");
ok(SYSTEM_POSE === section(A, "SYSTEM PROMPT (Neon)"), "T A's system prompt, byte for byte");
ok(BODY_BLOCK === section(B, "BODY block (appended to the system prompt)"), "T the BODY block, byte for byte");
ok(neonSystem("body") === section(B, "SYSTEM PROMPT (Neon) — full, including the BODY block at the end"), "T B's system prompt = A's + \\n\\n + BODY, byte for byte");
ok(neonSystem("pose") === SYSTEM_POSE, "T Pose's system prompt is A's");
ok(USER_MESSAGE === section(A, "USER MESSAGE (Neon)") && USER_MESSAGE === section(B, "USER MESSAGE (Neon)"), "T the user message (A = B), byte for byte");
// the seeded looks = the templates' HEADERs without " with a middle parting" (the owner, 12-01 12:12Z)
const unparted = (x: string) => x.replace(/ with a middle parting/g, "");
for (const c of ["aria", "isa", "elena", "katzu"] as const) {
  const l = lookOf(SEED_LOOKS[c]);
  ok(poseHeader(l) === unparted(section(A, `HEADER — ${c}`)), `T A's HEADER — ${c}, without the middle parting`);
  ok(bodyHeader(l) === unparted(section(B, `HEADER_R — ${c} (trailing space)`)), `T B's HEADER_R — ${c}, without the middle parting`);
  ok(poseFooter(l) === section(A, "FOOTER (leading space)") && bodyFooter(l) === section(B, "FOOTER (leading space)"), `T the FOOTERs with ${c}'s look`);
}
const realR = readFileSync("scripts/fixtures/character-swap/aria-2-R-prompt.txt", "utf8");
const realText = realR.slice(bodyHeader(ARIA_SWAP_LOOK).length + "The photo: ".length, realR.length - bodyFooter(ARIA_SWAP_LOOK).length);
ok(realR.startsWith(bodyHeader(ARIA_SWAP_LOOK) + "The photo: ") && swapPromptFor("body", ARIA_SWAP_LOOK, ` ${realText}\n`) === realR, "T B's prompt for Aria = room-batch15's real prompt, byte for byte");
const tut = CAROUSEL_SWAP.steps as unknown as { key: string; prompt?: string; outputs: { kind: string; text?: string }[] }[];
const tutPara = (tut.find((s) => s.key === "describe")!.outputs.find((o) => o.kind === "text") as { text?: string } | undefined)?.text ?? "";
const tutSwap = tut.find((s) => s.key === "swap") as { prompt?: string };
ok(tutPara.length > 200 && swapPromptFor("pose", ARIA_SWAP_LOOK, tutPara) === tutSwap.prompt, "T A's prompt with Aria's look = the carousel tutorial's prompt");
ok(swapPromptFor("pose", ARIA_SWAP_LOOK, tutPara) === swapPrompt(ARIA_LOOK, tutPara), "T … = the reel's swapPrompt for Aria (the reel's words unchanged)");
{
  const nb = neonFields("body", "P", ["B1", "B2"]);
  const parts = nb.parts as Record<string, unknown>[];
  ok(nb.model === SWAP_NEON && nb.max_tokens === 12000 && nb.temperature === 1 && nb.reasoning === undefined && nb.system === neonSystem("body"), "T Neon: max_tokens 12000, no reasoning flag, B's system");
  ok(JSON.stringify(parts) === JSON.stringify([{ file: "P", kind: "image", image: { edge: 4096 } }, { file: "B1", kind: "image", image: { edge: 4096 } }, { file: "B2", kind: "image", image: { edge: 4096 } }, { text: USER_MESSAGE }]), "T Neon (Body) sees the picture, her bust, her body, then the user message");
  const np = neonFields("pose", "P", ["B1", "B2"]);
  ok(JSON.stringify(np.parts) === JSON.stringify([{ file: "P", kind: "image", image: { edge: 4096 } }, { text: USER_MESSAGE }]) && np.system === SYSTEM_POSE, "T Neon (Pose) sees the picture alone");
  ok(JSON.stringify(SAM_FIELDS) === JSON.stringify({ prompt: "woman", max_masks: 1, apply_mask: false, output_format: "png" }), "T SAM 3's fields = sam.py's");
  // PC6: Pose control's writer (a model given) gets the pose block after its instructions; the video swap's has none
  const pw = neonFields("skeleton", "P", [], { model: POSE_WRITER });
  ok(pw.system === `${SYSTEM_POSE}\n\n${PC_POSE_BLOCK}` && pcWriterSystem("previs") === pw.system && neonFields("pose", "P", [], { model: POSE_WRITER }).system === pw.system, "T PC6 Pose control's writer: its instructions, then the pose block (every Control)");
  ok(np.system === SYSTEM_POSE && !String(nb.system).includes(PC_POSE_BLOCK), "T PC6 the video swap's writer has no pose block");
  ok(/^POSE\. /.test(PC_POSE_BLOCK) && /hips/.test(PC_POSE_BLOCK) && /butt/.test(PC_POSE_BLOCK) && /never its size or shape/.test(PC_POSE_BLOCK) && /real camera capture/.test(PC_POSE_BLOCK) && !/\$\{|`/.test(PC_POSE_BLOCK), "T PC6 the block: the pose part by part, never her size, the real camera kept");
}

// ── L: her look ──
ok(readStoredLook(null) === null && readStoredLook({ hair: "  ", x: "y" }) === null, "L no look");
ok(JSON.stringify(readStoredLook({ hair: " red ", figure: 3 })) === JSON.stringify({ hair: "red" }), "L a stored look: its text fields, trimmed");
ok(lookOf({ hair: "red" }).hair === "red" && lookOf({ hair: "red" }).body === NO_SWAP_LOOK.body && lookOf(null).clothes === NO_SWAP_LOOK.clothes && lookOf(null).hair === "", "L a field she has none of is neutral, never Aria's");
ok(!/Her hair is|dark black|very large/.test(bodyHeader(lookOf(null)) + poseHeader(lookOf(null))) && !/dark black/.test(bodyHeader(lookOf(SEED_LOOKS.elena))), "L no look: no hair line, no Aria words");
ok(checkLook({ hair: "red", age: "" }).ok && JSON.stringify((checkLook({ hair: "red", age: "" }) as { look: unknown }).look) === JSON.stringify({ hair: "red" }), "L checked: empty fields left out");
ok((checkLook({ hair: "", body: " " }) as { look: unknown }).look === null, "L all empty = null (clears it)");
ok(!checkLook({ eyes: "blue" }).ok && !checkLook({ hair: 3 }).ok && !checkLook("x").ok && !checkLook({ hair: "x".repeat(601) }).ok, "L refused: an unknown field, not text, not an object, too long");
ok(LOOK_KEYS.length === 8 && JSON.stringify(Object.keys(SEED_LOOKS)) === JSON.stringify(["aria", "isa", "elena", "katzu"]), "L eight fields; four seeds");
ok(SEED_LOOKS.isa.describe === undefined && SEED_LOOKS.aria.describe === unparted(ARIA_LOOK.describe) && SEED_LOOKS.aria.hairVideo === unparted(ARIA_LOOK.hairVideo), "L the reel-only fields are seeded for Aria alone (without the middle parting)");
ok(Object.values(SEED_LOOKS).every((l) => !/parting/i.test(JSON.stringify(l))) && /middle parting/.test(ARIA_SWAP_LOOK.hair), "L no seeded look says \"middle parting\"; Aria's fallback words still do");
const seedScript = readFileSync("scripts/seed-character-looks.mts", "utf8");
ok(/const apply = args\.includes\("--apply"\)/.test(seedScript) && /settings: \{ \.\.\.settings, look: SEED_LOOKS\[seed\] \}/.test(seedScript) && !/\.rpc\(|alter table/i.test(seedScript), "L the seed script: a dry run unless --apply, only settings.look, no DDL");

// ── W ──
ok(JSON.stringify(promptOf({ paragraph: "x", takes: 4 }).takes) === "[1,2,3,4]" && JSON.stringify(promptOf({ paragraph: "x", takes: 9 }).takes) === "[1,2,3,4]", "W one take per try, at most 4");
ok(promptOf({ paragraph: "x", prompt: "  My own prompt. " }).prompt === "My own prompt.", "W a prompt written by hand replaces the whole prompt");
ok(promptOf({ paragraph: tutPara, look: ARIA_LOOK }).prompt === swapPrompt(ARIA_LOOK, tutPara) && promptOf({ match: "pose", look: ARIA_SWAP_LOOK, paragraph: tutPara }).prompt === swapPromptFor("pose", ARIA_SWAP_LOOK, tutPara), "W no match = the reel's words (a version-1 run, the video swap); a match = its template");
ok(promptOf({ match: "body", look: SEED_LOOKS.isa, paragraph: "Words." }).prompt === `${bodyHeader(lookOf(SEED_LOOKS.isa))}The photo: Words.${bodyFooter(lookOf(SEED_LOOKS.isa))}`, "W Body with her look");
ok(paragraphOf({ given: " Kept words. ", text: "" }).paragraph === "Kept words." && paragraphOf({ given: "k" }).from === "given", "W a paragraph given is used as given");
ok(paragraphOf({ prompt: "p" }).from === "prompt", "W a whole prompt needs no paragraph");
ok(paragraphOf({ text: tutPara }).paragraph === tutPara.trim(), "W Neon's paragraph passes the reel's check");
throws(() => paragraphOf({ text: "too short" }), /too short/, "W a short paragraph");
ok(swapCheck({ urls: [null, "u"] }).count === 1, "W a refused try is left out");
throws(() => swapCheck({ urls: [null] }), /swap failed/, "W no try came back");
throws(() => swapCheck({ urls: [null, null] }), /Every try/, "W no try of two came back");

// ── R: the recipe on a fake runtime ──
type Call = { kind: string; key: string; fields?: Record<string, unknown>; items?: unknown };
async function press(inputs: Record<string, unknown>, outline: WorkflowDefinition = wf.definition): Promise<{ calls: Call[]; out: Record<string, unknown> }> {
  const calls: Call[] = [];
  const out = await characterSwap.run({
    runId: "r",
    outline,
    input: (k) => inputs[k],
    node: async (key, fields) => {
      calls.push({ kind: "node", key, fields });
      const at = { depth: "d.png", mask: "m.png", room: "room.png", skeleton: "sk.png", previs: "pv.png" }[key];
      return at ? { url: `https://storage.ascensuslab.com/${at}` } : { text: tutPara };
    },
    code: async (key, fn, fields) => {
      calls.push({ kind: "code", key, fields });
      return fn(fields);
    },
    map: async (key, items, fieldsOf) => {
      const list = items as number[];
      const f = list.map((x, i) => (fieldsOf as (x: number, i: number) => Record<string, unknown>)(x, i));
      calls.push({ kind: "map", key, items: list, fields: f[0] });
      return { url: list.map((n) => `https://storage.ascensuslab.com/s${n}.png`) };
    },
    skip: async (key) => {
      calls.push({ kind: "skip", key });
    },
  });
  return { calls, out };
}
const S = (p: string) => `https://storage.ascensuslab.com/${p}`;
const seq = (calls: Call[]) => calls.map((c) => `${c.kind}:${c.key}`).join(" ");
const base = { place: S("p.jpg"), face: "F", bodyRefs: ["B1", "B2"], size: "1776*2368", takes: 2, characterId: "c", match: "body" };
{
  const { calls, out } = await press(base);
  ok(seq(calls) === "node:depth node:mask node:room skip:skeleton skip:previs node:describe code:paragraph code:swapPrompt map:swaps code:swapCheck", `R Body: ${seq(calls)}`);
  const mask = calls.find((c) => c.key === "mask")!;
  ok(JSON.stringify(mask.fields) === JSON.stringify({ model: SWAP_SAM, image: base.place, ...SAM_FIELDS }), "R SAM 3 on the picture, \"woman\", one mask, png");
  const room = calls.find((c) => c.key === "room")!;
  ok(JSON.stringify(room.fields) === JSON.stringify({ op: "room", depth: S("d.png"), mask: S("m.png") }), "R Room only from the depth map and the mask");
  const d = calls.find((c) => c.key === "describe")!;
  ok(JSON.stringify(d.fields) === JSON.stringify(neonFields("body", base.place, ["B1", "B2"], { model: POSE_WRITER, note: "" })), "R the writer (PC1: Gemini 3.8 Flash): B's system, the picture, her bust and body, the user message");
  const m = calls.find((c) => c.key === "swaps")!;
  ok(JSON.stringify(m.items) === "[1,2]", "R one swap per try");
  ok(JSON.stringify(m.fields?.reference_images) === JSON.stringify([S("room.png"), "F", "B1", "B2"]), "R Seedream gets [room-only map, face, bust, body]");
  ok(m.fields?.size === "1776*2368" && m.fields?.model === SWAP_MODEL && m.fields?.characterId === "c" && m.fields?.output_format === "png", "R the size, the model, her, png");
  // PC7: Pose control's Blurred depth map (Room only's map) has Pose control's opening, not B's (B stays the video swap's)
  ok(m.fields?.prompt === pcPromptFor("body", NO_SWAP_LOOK, tutPara) && String(m.fields?.prompt).startsWith("Image 1 is a depth map of the photo to make (brighter = closer) with her place blurred out, filled from the room around her.") && String(m.fields?.prompt).endsWith(pcFooter(NO_SWAP_LOOK)), "R PC7 the Blurred depth map prompt: Pose control's opening, Neon's paragraph, the realism ending (no look: neutral)");
  const withFit = pcPromptFor("body", NO_SWAP_LOOK, "Words.", { words: "a red dress", n: 5 }, false);
  ok(withFit.includes("Image 5 is her outfit: she wears exactly this outfit (a red dress)") && withFit.includes("The photo: Words.") && !withFit.includes("white circle") && swapPromptFor("body", NO_SWAP_LOOK, "Words.").startsWith(bodyHeader(NO_SWAP_LOOK)),
    "R PC7 Blurred depth map takes the outfit line like the other Controls, no circle on her plain body picture; B stays the video swap's");
  ok(Array.isArray(out.swaps) && (out.swaps as unknown[]).length === 2 && out.depth === S("d.png") && out.room === S("room.png") && out.mask === S("m.png"), "R the outputs");
}
{
  const { calls } = await press({ ...base, match: "pose", look: SEED_LOOKS.elena });
  ok(seq(calls) === "node:depth skip:mask skip:room skip:skeleton skip:previs node:describe code:paragraph code:swapPrompt map:swaps code:swapCheck", `R Pose: ${seq(calls)}`);
  const m = calls.find((c) => c.key === "swaps")!;
  ok(JSON.stringify(m.fields?.reference_images) === JSON.stringify([S("d.png"), "F", "B1", "B2"]) && m.fields?.prompt === pcPromptFor("pose", lookOf(SEED_LOOKS.elena), tutPara), "R Pose (Depth map): [depth map, …] and Pose control's prompt with her look (PC1)");
  ok(JSON.stringify(calls.find((c) => c.key === "describe")!.fields) === JSON.stringify(neonFields("pose", base.place, ["B1", "B2"], { model: POSE_WRITER, note: "" })), "R Pose: the writer sees the picture alone");
}
{
  // NG1: her bust-up and body front (no white circle) — the run's prompt says nothing of a circle
  const { calls } = await press({ ...base, match: "pose", look: SEED_LOOKS.elena, circle: false });
  const m = calls.find((c) => c.key === "swaps")!;
  ok(m.fields?.prompt === pcPromptFor("pose", lookOf(SEED_LOOKS.elena), tutPara, null, false) && !String(m.fields?.prompt).includes("circle") && calls.find((c) => c.key === "swapPrompt")!.fields?.circle === false,
    "R NG1 circle: false → Pose control's prompt without the white circle");
}
{
  const { calls } = await press({ ...base, takes: 1, depth: S("old.png"), mask: S("om.png"), room: S("oroom.png"), paragraph: "Changed words." });
  ok(seq(calls) === "skip:depth skip:mask skip:room skip:skeleton skip:previs skip:describe code:paragraph code:swapPrompt map:swaps code:swapCheck", `R Swap again (Body): ${seq(calls)}`);
  const m = calls.find((c) => c.key === "swaps")!;
  ok((m.fields?.reference_images as string[])[0] === S("oroom.png") && String(m.fields?.prompt).includes("The photo: Changed words."), "R the reused room-only map, the changed paragraph");
}
{
  const { calls } = await press({ ...base, takes: 1, mask: S("om.png"), room: S("oroom.png"), paragraph: "P words." });
  ok(seq(calls) === "node:depth skip:mask node:room skip:skeleton skip:previs skip:describe code:paragraph code:swapPrompt map:swaps code:swapCheck", `R the depth map again: the mask reused, the room made again (${seq(calls)})`);
  ok(JSON.stringify(calls.find((c) => c.key === "room")!.fields) === JSON.stringify({ op: "room", depth: S("d.png"), mask: S("om.png") }), "R … from the new depth map and the kept mask");
}
{
  const v1 = { ...wf.definition, version: 1, steps: wf.definition.steps.filter((s) => s.key !== "mask" && s.key !== "room") };
  const { calls } = await press({ ...base, match: undefined }, v1 as WorkflowDefinition);
  ok(seq(calls) === "node:depth skip:skeleton skip:previs node:describe code:paragraph code:swapPrompt map:swaps code:swapCheck", `R a version-1 run carries on as Pose (${seq(calls)})`);
  ok(calls.find((c) => c.key === "swaps")!.fields?.prompt === pcPromptFor("pose", NO_SWAP_LOOK, tutPara), "R … with Depth map's words (PC1)");
}
// PC1 (2026-12-14, Pose control): Skeleton = SAM 3's mask → the media node's still op on the picture; Previs = Seedream
// 5.5 Edit with the picture alone and PREVIS_PROMPT; each Control's own opening; the outfit after her body picture; the
// Note to the writer; an outline without the Control's step carries on as Depth map
{
  const { calls, out } = await press({ ...base, match: "skeleton" });
  // PC5 repin (the owner: "just a depth map and blurred … remove the black thing"): depth → mask → the still op blurs her
  // area of the depth map and draws the skeleton on it; Room only's fill (the room step) is not used
  ok(seq(calls) === "node:depth node:mask skip:room node:skeleton skip:previs node:describe code:paragraph code:swapPrompt map:swaps code:swapCheck", `R PC5 Blurred depth map + skeleton: ${seq(calls)}`);
  ok(JSON.stringify(calls.find((c) => c.key === "skeleton")!.fields) === JSON.stringify({ op: "still", image: base.place, mask: S("m.png"), base: S("d.png"), grow: 10 }), "R PC5 the still op on the picture, SAM 3's mask and the depth map (her area of it blurred, the skeleton drawn on it), grown 10 px");
  const m = calls.find((c) => c.key === "swaps")!;
  ok((m.fields?.reference_images as string[])[0] === S("sk.png") && m.fields?.prompt === pcPromptFor("skeleton", NO_SWAP_LOOK, tutPara) && String(m.fields?.prompt).startsWith("Image 1 is a depth map of the photo to make (brighter = closer) with her body blurred and her pose drawn on it as a skeleton"), "R PC4 Seedream gets the blurred depth map + skeleton first and its opening");
  ok(out.depth === S("sk.png") && out.mask === S("m.png") && out.room === null, "R PC1 Skeleton: the map and the mask kept for Swap again");
}
{
  const { calls, out } = await press({ ...base, match: "previs", look: SEED_LOOKS.isa });
  ok(seq(calls) === "skip:depth skip:mask skip:room skip:skeleton node:previs node:describe code:paragraph code:swapPrompt map:swaps code:swapCheck", `R PC1 Previs: ${seq(calls)}`);
  // PC4 (the owner: "1k"): the Previs at Seedream's 1K preset nearest the swap's shape
  ok(previsFields("P", "1776*2368", null).size === "864*1152" && previsSizeOf("1584*2816") === "800*1424" && previsSizeOf("2048*2048") === "1024*1024" && previsSizeOf("2496*1664") === "1248*832" && previsSizeOf("3136*1344") === "1568*672" && previsSizeOf("x") === "1024*1024" && previsSizeOf(undefined) === "1024*1024",
    "R PC4 the Previs at 1K in the swap's shape (3:4 → 864*1152, 9:16 → 800*1424, 1:1, 3:2, 21:9; unread = square)");
  ok(JSON.stringify(calls.find((c) => c.key === "previs")!.fields) === JSON.stringify(previsFields(base.place, base.size, "c")) && previsFields(1, 2, 3).prompt === PREVIS_PROMPT && JSON.stringify(previsFields("P", "s", null).reference_images) === '["P"]',
    "R PC1 Previs: Seedream 5.5 Edit with the picture alone, the previs prompt, the swap's size");
  const m = calls.find((c) => c.key === "swaps")!;
  ok(JSON.stringify(m.fields?.reference_images) === JSON.stringify([S("pv.png"), "F", "B1", "B2"]) && m.fields?.prompt === pcPromptFor("previs", lookOf(SEED_LOOKS.isa), tutPara) && out.depth === S("pv.png"), "R PC1 Previs: [previs, face, bust, body] and Previs's opening");
}
{
  const { calls } = await press({ ...base, match: "previs", takes: 1, depth: S("oldpv.png"), paragraph: "Kept." });
  ok(seq(calls) === "skip:depth skip:mask skip:room skip:skeleton skip:previs skip:describe code:paragraph code:swapPrompt map:swaps code:swapCheck" && (calls.find((c) => c.key === "swaps")!.fields?.reference_images as string[])[0] === S("oldpv.png"), "R PC1 Swap again on Previs reuses its map");
}
{
  const { calls } = await press({ ...base, match: "pose", outfit: S("o.png"), outfitWords: "Red ruched mini dress", note: "  she   smiles at the camera " });
  const m = calls.find((c) => c.key === "swaps")!;
  ok(JSON.stringify(m.fields?.reference_images) === JSON.stringify([S("d.png"), "F", "B1", "B2", S("o.png")]) &&
    m.fields?.prompt === pcPromptFor("pose", NO_SWAP_LOOK, tutPara, { words: "Red ruched mini dress", n: 5 }) && String(m.fields?.prompt).includes("Image 5 is her outfit: she wears exactly this outfit (Red ruched mini dress)"),
    "R PC1 the outfit: Seedream's fifth picture, the prompt names image 5 and its Library words");
  const d = calls.find((c) => c.key === "describe")!.fields!;
  const asked = ((d.parts as { text?: string }[]).find((x) => x.text)?.text) ?? "";
  ok(d.model === "google/gemini-3.8-flash" && asked.startsWith(USER_MESSAGE) && asked.endsWith("the note wins, but still never describe her face, hair, skin, ethnicity, age or body): she smiles at the camera"),
    "R PC1 the writer is Gemini 3.8 Flash, told the Note (one line) after its user message");
  const files = (d.parts as { file?: string }[]).filter((x) => x.file).map((x) => x.file);
  ok(JSON.stringify(files) === JSON.stringify([base.place, S("o.png")]) && asked.includes("The last picture you are shown is the outfit she must wear instead of the outfit in the photo (the image model gets it as Image 5).") && JSON.stringify(d) === JSON.stringify(neonFields("pose", base.place, ["B1", "B2"], { model: POSE_WRITER, note: "she smiles at the camera", outfit: { url: S("o.png"), n: 5 } })),
    "R PC2 the writer sees the outfit last and writes it instead of the photo's clothes (Describe & generate's clothing line)");
}
{
  const v2 = { ...wf.definition, version: 2, steps: wf.definition.steps.filter((s) => s.key !== "skeleton" && s.key !== "previs") };
  const { calls } = await press({ ...base, match: "skeleton" }, v2 as WorkflowDefinition);
  ok(seq(calls) === "node:depth skip:mask skip:room node:describe code:paragraph code:swapPrompt map:swaps code:swapCheck", `R PC1 a version-2 run asked for Skeleton carries on as Depth map (${seq(calls)})`);
}

// ── D: the room-only depth map ──
{
  const w = 40, h = 60, N = w * h;
  const flat = new Uint8Array(N).fill(100);
  const none = new Uint8Array(N);
  ok(JSON.stringify(Array.from(roomDepth(flat, none, w, h))) === JSON.stringify(Array.from(flat)), "D an empty mask changes nothing");
  // her: a bright block (closer) in the middle of a flat room
  const mask = new Uint8Array(N), depth = new Uint8Array(N).fill(100);
  for (let y = 20; y < 40; y++) {
    for (let x = 15; x < 25; x++) {
      mask[y * w + x] = 255;
      depth[y * w + x] = 230;
    }
  }
  const out = roomDepth(depth, mask, w, h);
  let maxIn = 0;
  for (let y = 20; y < 40; y++) for (let x = 15; x < 25; x++) maxIn = Math.max(maxIn, Math.abs(out[y * w + x] - 100));
  ok(maxIn <= 1, `D her area takes the room's depth (a flat room stays flat; off by ${maxIn})`);
  ok(out[0] === 100 && out[N - 1] === 100, "D the far side is untouched");
  // a gradient room (nearer at the bottom): the fill continues it
  const grad = new Uint8Array(N), g = (y: number) => Math.round(40 + (y * 180) / (h - 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) grad[y * w + x] = mask[y * w + x] ? 250 : g(y);
  const og = roomDepth(grad, mask, w, h);
  const mid = og[30 * w + 20], top = og[22 * w + 20], bot = og[38 * w + 20];
  ok(top < mid && mid < bot && Math.abs(mid - g(30)) <= 12, `D a gradient room is continued under her (${top} < ${mid} < ${bot}, the room ${g(30)})`);
  // the widening: a pixel just outside her (≤ 2.5 % of the long side) is filled too, one beyond the band is the map's
  const ring = new Uint8Array(N).fill(100), m1 = new Uint8Array(N);
  m1[30 * w + 20] = 255;
  ring[30 * w + 20] = 250;
  ring[30 * w + 21] = 250; // her halo in the depth map, inside the widening (1 px < 1.5 px)
  const o1 = roomDepth(ring, m1, w, h);
  ok(o1[30 * w + 21] === 100 && o1[30 * w + 20] === 100, "D her halo, within the widening, is filled too");
  ok(ROOM.dilate === 0.025 && ROOM.feather === 0.01, "D 2.5 % widening, 1 % blend band");
  const d2 = distanceSquared(m1, w, h);
  ok(d2[30 * w + 20] === 0 && d2[30 * w + 23] === 9 && d2[33 * w + 24] === 25, "D the distance is Euclidean (3 → 9, a 3-4-5 → 25)");
  ok(distanceSquared(new Uint8Array(4), 2, 2)[0] >= 1e19, "D no mask: every pixel far");
  throws(() => roomDepth(flat, new Uint8Array(3), w, h), /needs/, "D the sizes must agree");
}

// ── B ──
const place = { url: S("p.jpg"), kind: "image" as const, label: "Frame 0:04.00", from: "Trending" };
const her = { face: "F", bust: "B1", body: "B2" };
const body = swapBody({ id: "11111111-1111-4111-8111-111111111111", place, characterId: "c", her, size: "1776*2368", tries: 4, settings: { quality: "2K", shape: "picture", match: "body" } });
ok(JSON.stringify(body.inputs) === JSON.stringify({ place: place.url, characterId: "c", face: "F", bodyRefs: ["B1", "B2"], match: "body", size: "1776*2368", takes: 4 }), "B the inputs (Match = Body)");
ok(body.studio.model === CHARACTER_SWAP && body.studio.pictures[0].url === place.url && body.studio.settings.quality === "2K" && body.studio.settings.match === "body" && body.studio.swap.tries === 4, "B the stamp, the match in its settings");
ok(body.note === "Studio · Pose control · Body match", "B the note names the run's match (PC1: the engine is Pose control)");
const pc = swapBody({ id: "1", place, characterId: "c", her, size: "s", tries: 1, settings: { quality: "2K", shape: "picture", match: "skeleton", note: " she smiles ", outfit: { url: "https://storage.ascensuslab.com/o.png", label: "Red ruched mini dress · Outfit" } } });
{
  // PC1: the Note and the Library outfit go with the run (its words before " · "), stamped so Use again puts them back
  ok(pc.inputs.match === "skeleton" && pc.inputs.outfit === "https://storage.ascensuslab.com/o.png" && pc.inputs.outfitWords === "Red ruched mini dress" && pc.inputs.note === "she smiles" && pc.note === "Studio · Pose control · Skeleton",
    "B PC1 Skeleton with an outfit and a Note: the run's inputs");
  const back = readSwapSettings(pc.studio.settings);
  ok(back.note === "she smiles" && back.outfits[place.url]?.url === "https://storage.ascensuslab.com/o.png" && back.outfits[place.url].label === "Red ruched mini dress · Outfit" && Object.keys(back.outfits).length === 1 && JSON.stringify(back.matches) === '["skeleton"]',
    "B PC1 the stamp reads back the Control, the Note and (PC2) the outfit under its picture");
  ok(JSON.stringify(readSwapSettings({ outfits: `${place.url}\tjavascript:x\tX` }).outfits) === "{}" && readSwapSettings({ note: 5 as unknown as string }).note === "", "B PC1 a kept outfit is a web picture; a Note is words");
  // PC2: the outfit per picture (Describe & generate's clothing): kept by the picture's url, each run sends its picture's own
  const two = { quality: "2K" as const, shape: "picture" as const, matches: ["pose" as const], stop: false, params: {}, note: "n", outfits: { [S("a.jpg")]: { url: S("oa.png"), label: "A · Outfit" } }, notes: {} };
  ok(JSON.stringify(readSwapSettings(swapSettingsValue(two)).outfits) === JSON.stringify(two.outfits) && JSON.stringify(swapOutfitsIn(two, [{ url: S("b.jpg") }])) === "{}", "B PC2 the outfits round-trip; only the pictures still in the bar keep theirs");
  const pb = swapPressBodies([{ place: { url: S("a.jpg"), kind: "image", label: "", from: "" }, size: "s" }, { place: { url: S("b.jpg"), kind: "image", label: "", from: "" }, size: "s" }], { characterId: "c", her, tries: 1, settings: two }, () => "x");
  ok(pb[0].inputs.outfit === S("oa.png") && pb[0].inputs.outfitWords === "A" && pb[1].inputs.outfit === undefined && pb.every((b) => b.inputs.note === "n"), "B PC2 bulk: each picture its own outfit (none = its own clothes), the one Note to every run");
  // PC3 (the owner: "each note goes for a specific image, even in the bulk"): in bulk a Note per picture, by its url
  const A = S("a.jpg"), Bp = S("b.jpg"), C = S("c.jpg");
  const pics = [{ url: A }, { url: Bp }];
  const own = swapNoteSet(two, pics, Bp, "smile at the camera");
  ok(swapNoteFor(own, A) === "n" && swapNoteFor(own, Bp) === "smile at the camera" && own.note === "n", "B PC3 bulk: a row's note is its picture's own; the others keep the one box's");
  const blank = swapNoteSet(own, pics, A, "");
  ok(swapNoteFor(blank, A) === "" && swapNoteFor(blank, Bp) === "smile at the camera", "B PC3 bulk: a row emptied = no note for that picture (not the one box's)");
  ok(JSON.stringify(readSwapSettings(swapSettingsValue(blank)).notes) === JSON.stringify(blank.notes) && readSwapSettings(swapSettingsValue(two)).notes && Object.keys(readSwapSettings(swapSettingsValue(two)).notes).length === 0, "B PC3 the pictures' notes round-trip (none kept = none)");
  ok(JSON.stringify(readSwapSettings({ notes: JSON.stringify({ "javascript:x": "a", [A]: 5 }) }).notes) === "{}" && JSON.stringify(readSwapSettings({ notes: "{not json" }).notes) === "{}" && readSwapSettings({ notes: JSON.stringify({ [A]: "x".repeat(900) }) }).notes[A].length === SWAP_NOTE_MAX, "B PC3 a kept note is words under a web picture, cut to the Note's length; a bad value = none");
  const nb = swapPressBodies([{ place: { url: A, kind: "image", label: "", from: "" }, size: "s" }, { place: { url: Bp, kind: "image", label: "", from: "" }, size: "s" }], { characterId: "c", her, tries: 1, settings: blank }, () => "x");
  ok(nb[0].inputs.note === undefined && nb[1].inputs.note === "smile at the camera" && nb[1].studio.settings.note === "smile at the camera", "B PC3 bulk: each run is told only its own picture's note (and stamps it)");
  const one = swapNoteSet(own, [{ url: Bp }], Bp, "look away");
  ok(one.note === "look away" && !(Bp in one.notes) && !(A in one.notes) && swapNoteFor(one, Bp) === "look away", "B PC3 one picture: the one box (that picture follows it again; pictures gone drop their notes)");
  const added = swapNoteSet(one, [{ url: Bp }, { url: C }], C, "sitting");
  ok(swapNoteFor(added, Bp) === "look away" && swapNoteFor(added, C) === "sitting", "B PC3 a picture added: the first keeps the note typed so far");
  ok(swapNoteSet(two, [], null, "early").note === "early", "B PC3 no picture yet: the one box");
}
const withLook = swapBody({ id: "2", place, characterId: "c", her, size: "s", tries: 1, settings: { quality: "2K", shape: "picture", match: "pose" }, look: SEED_LOOKS.isa });
ok(withLook.inputs.match === "pose" && JSON.stringify(withLook.inputs.look) === JSON.stringify(SEED_LOOKS.isa), "B her look and Pose go with the press");
const again = swapBody({ id: "1", place, characterId: "c", her, size: "s", tries: 1, settings: { quality: "2K", shape: "9:16", match: "body" }, reuse: { depth: "D", mask: "M", room: "R", paragraph: "P" }, from: { runId: "r0", take: 2, no: 6 } });
ok(again.inputs.depth === "D" && again.inputs.mask === "M" && again.inputs.room === "R" && again.inputs.paragraph === "P" && again.inputs.prompt === undefined, "B Swap again: what it reuses");
ok(JSON.stringify(readSwapStamp(again.studio)) === JSON.stringify({ tries: 1, from: { runId: "r0", take: 2, no: 6 }, reused: ["depth", "mask", "room", "paragraph"] }), "B the stamp read back");
ok(again.note === "Studio · Pose control · Body match · again from try 6", "B Swap again's note");
ok(readSwapStamp({ model: "x" }) === null, "B a plain try has no swap stamp");
ok(swapBlocked(null, "c", her, "Aria") === "Add the picture to reproduce" && swapBlocked(place, null, her, "Aria") === "Pick her", "B Generate off: no picture, no her");
ok(swapBlocked(place, "c", { ...her, body: null }, "Aria") === "Add her body picture: a click on its place opens Her photos" && swapBlocked(place, "c", her, "Aria") === null, "B her pictures (CSW8 repin: a missing one is picked in its place — she has none, or the bar took it out)");
const asset = (url: string, d: boolean, sort: number) => ({ url, is_default: d, sort }) as never;
// NG1 (the owner 12-15: no default shows her grey bikini pair): her bust-up 06 and her body front 08, else her body ★
ok(JSON.stringify(herThree({ assets: { face: [asset("f", true, 0)], body: [asset("b2", false, 1), asset("b1", true, 2)], expressions: [] } as never })) === JSON.stringify({ face: "f", bust: null, body: "b1" }), "B/NG1 her three: face ★; no bust-up 06 = no bust; no 08 = her body ★");
const greyPair = [{ id: "g1", url: "gb", is_default: false, sort: 0, label: "Body, no face, clothes grey" }, { id: "g2", url: "gt", is_default: false, sort: 1, label: "Bust, clothes grey" }];
const withSlots = { assets: { face: [asset("f", true, 0)], body: [asset("b1", true, 2), { url: "b8", is_default: false, sort: 1, slot: 8 }], expressions: [], extra: [...greyPair, { id: "s6", url: "b6", is_default: false, sort: 2, slot: 6, label: "Bust-up" }] } } as never;
ok(JSON.stringify(herThree(withSlots)) === JSON.stringify({ face: "f", bust: "b6", body: "b8" }) && JSON.stringify(herThree({ assets: { face: [asset("f", true, 0)], body: [], expressions: [], extra: greyPair } } as never)) === JSON.stringify({ face: "f", bust: null, body: null }),
  "B/NG1 her three: her bust-up 06 and body front 08, never her grey pair (even when it is all she has)");
// KU1 (the owner 12-15: "I want the default to be the knee-up instead of the full body for the third image"): her
// knee-up 07 first, then her body front 08; Qwen 2.1's body the same knee-up unless a body picture is tagged for it
const withKnee = { assets: { ...(withSlots as { assets: object }).assets, extra: [...(withSlots as { assets: { extra: object[] } }).assets.extra, { id: "s7", url: "b7", is_default: false, sort: 3, slot: 7, label: "Half body" }] } } as never;
ok(JSON.stringify(herThree(withKnee)) === JSON.stringify({ face: "f", bust: "b6", body: "b7" }) && JSON.stringify(herThree(withSlots)) === JSON.stringify({ face: "f", bust: "b6", body: "b8" }) &&
  herKneeUp(withKnee)?.id === "s7" && herKneeUp(withSlots) === null && !hasCircle(withKnee, "b7"),
  "KU1 her three: her knee-up 07, else her body front 08; the knee-up has no white circle");
{
  const q = (body: object[], extra: object[]) => ({ id: "c", name: "Q", assets: { face: [{ id: "f1", url: "f", is_default: true, sort: 0 }], body, expressions: [{ id: "x1", url: "x", is_default: true, sort: 0 }], extra } }) as never;
  const b8 = { id: "b8", url: "b8", is_default: true, sort: 0, slot: 8 };
  const k7 = { id: "s7", url: "b7", is_default: false, sort: 3, slot: 7, label: "Half body" };
  const roles = (c: never) => qwen21PicsOf(c).map((p) => `${p.role}:${p.asset.id}`).join(" ");
  ok(roles(q([b8], [k7])) === "face:f1 body:s7 expressions:x1" && roles(q([b8], [])) === "face:f1 body:b8 expressions:x1" &&
    roles(q([b8, { id: "bq", url: "bq", is_default: false, sort: 1, for_use: "qwen21-bfs" }], [k7])) === "face:f1 body:bq expressions:x1" &&
    roles(q([], [k7])) === "face:f1 body:s7 expressions:x1",
    "KU1 Qwen 2.1: face · her knee-up 07 (else her body ★) · expressions; a body picture tagged for Qwen 2.1 wins");
}
ok(hasCircle(withSlots, "gb") && !hasCircle(withSlots, "b8") && !hasCircle(withSlots, null) && !hasCircle(null, "gb"), "NG1 the white circle: only her grey body picture has it");
ok(swapBody({ id: "1", place, characterId: "c", her, size: "s", tries: 1, settings: { quality: "2K", shape: "9:16", match: "pose" }, circle: false }).inputs.circle === false &&
  !("circle" in swapBody({ id: "1", place, characterId: "c", her, size: "s", tries: 1, settings: { quality: "2K", shape: "9:16", match: "pose" }, circle: true }).inputs) &&
  !("circle" in swapBody({ id: "1", place, characterId: "c", her, size: "s", tries: 1, settings: { quality: "2K", shape: "9:16", match: "pose" } }).inputs),
  "NG1 the press says circle: false when her body picture has none (absent = it has, as every run before NG1)");
for (const m of ["pose", "skeleton", "previs"] as const) {
  const withC = promptOf({ match: m, look: SEED_LOOKS.isa, paragraph: "Words.", pc: true }).prompt as string;
  const noC = promptOf({ match: m, look: SEED_LOOKS.isa, paragraph: "Words.", pc: true, circle: false }).prompt as string;
  ok(withC === pcPromptFor(m, lookOf(SEED_LOOKS.isa), "Words.") && withC.includes("and the white circle only hides a face") && withC === promptOf({ match: m, look: SEED_LOOKS.isa, paragraph: "Words.", pc: true, circle: null }).prompt &&
    noC === pcPromptFor(m, lookOf(SEED_LOOKS.isa), "Words.", null, false) && !noC.includes("circle") && noC.includes("the clothes in them are never worn and never appear. ") && noC === withC.replace(/; [^;]*?, and the white circle only hides a face\./, "; the clothes in them are never worn and never appear."),
    `NG1 ${m}: no white circle in the words when her body picture has none; the clothes in her pictures still never appear`);
}

// ── V ──
const sv = (o: Partial<StepView> & Pick<StepView, "key" | "status">): StepView => ({ kind: "model", title: "", attempt: 1, mapIndex: null, generationId: null, generationIds: null, usd: 0, error: null, startedAt: null, finishedAt: null, outputs: null, ...o });
const run = (status: RunView["status"], steps: StepView[], inputs: Record<string, unknown> = body.inputs): Pick<RunView, "status" | "steps" | "inputs" | "error"> => ({ status, steps, inputs, error: null });
const sentNeon = neonFields("body", place.url, ["B1", "B2"]);
{
  const t = swapTryOf(run("running", [sv({ key: "mask", status: "done", outputs: { url: "M" } }), sv({ key: "skeleton", status: "running" })], { ...pc.inputs, bodyRefs: ["B1", "B2"] }), 1, place);
  ok(t.match === "skeleton" && t.steps[1].name === "Blurred depth map + skeleton" && t.steps[1].state === "running" && /^Running$/.test(t.steps[1].line) && JSON.stringify(t.sentNames) === JSON.stringify(["The skeleton", "Her face", "Her bust", "Her body", "Her outfit"]) && t.sent[4] === "https://storage.ascensuslab.com/o.png",
    "V PC1 a Skeleton try: its map's step named for the Control, running from SAM 3's mask on; the outfit is Seedream's fifth picture, named");
  ok(t.steps[2].line.startsWith("Gemini 3.8 Flash · Skeleton match") || t.steps[2].line === "Waiting", `V PC1 the writer's row names Gemini (${t.steps[2].line})`);
}
const doneSteps = [
  sv({ key: "depth", status: "done", usd: 0.002, outputs: { url: "D" } }),
  sv({ key: "mask", status: "done", usd: 0.0055, outputs: { url: "M" } }),
  sv({ key: "room", kind: "media", status: "done", outputs: { url: "R" } }),
  sv({ key: "describe", kind: "llm", status: "done", usd: 0.0536, outputs: { text: tutPara }, inputs: sentNeon }),
  sv({ key: "paragraph", kind: "script", status: "done", outputs: { paragraph: tutPara } }),
  sv({ key: "swapPrompt", kind: "script", status: "done", outputs: { prompt: "PROMPT" } }),
  sv({ key: "swaps", status: "done" }),
  sv({ key: "swaps", status: "done", mapIndex: 0, usd: 0.0536, outputs: { url: "S1" }, inputs: { reference_images: ["R", "F", "B1", "B2"], prompt: "PROMPT" } }),
  sv({ key: "swaps", status: "failed", mapIndex: 1, error: "The provider declined the picture." }),
];
const t1 = swapTryOf(run("done", doneSteps), 1, place);
ok(t1.status === "done" && t1.result === "S1" && t1.progress === 1 && t1.match === "body", "V a finished Body match try");
ok(t1.steps.map((x) => x.name).join(" · ") === "To reproduce · Depth map · Room only · Meta prompt · Swap", `V the five steps: ${t1.steps.map((x) => x.name).join(" · ")}`);
ok(t1.steps[0].line === "A frame from Trending" && t1.steps[1].line === "Depth Anything V2 · $0.002" && t1.steps[2].line === "SAM 3 · $0.0055" && t1.steps[2].url === "R" && t1.steps[4].line === "Seedream 5.5 Edit · $0.054", `V the lines: ${t1.steps.map((x) => x.line).join(" | ")}`);
ok(t1.steps[3].line === "DeepSeek V4.1 Flash · Body match · ≈ $0.054" && t1.steps[3].note === NO_LOOK_NOTE && NO_LOOK_NOTE === "(No look words: set hers on her page)", `V Neon's line: ${t1.steps[3].line} / ${t1.steps[3].note}`);
ok(Math.abs(t1.total - (0.002 + 0.0055 + 0.0536 + 0.0536)) < 1e-9 && usd(t1.total) === "$0.11", "V the total");
ok(JSON.stringify(t1.sent) === JSON.stringify(["R", "F", "B1", "B2"]) && t1.prompt === "PROMPT" && t1.asked === USER_MESSAGE && t1.system === neonSystem("body") && t1.mask === "M", "V what was sent and asked");
ok(JSON.stringify(t1.neonSaw) === JSON.stringify([place.url, "B1", "B2"]) && t1.neon === sentNeon, "V the pictures Neon saw; its call as sent");
ok(swapTryOf(run("done", doneSteps, { ...body.inputs, look: SEED_LOOKS.isa }), 1, place).steps[3].note === null, "V her own look: no note");
const t2 = swapTryOf(run("done", doneSteps), 2, place);
ok(t2.status === "failed" && t2.failed?.step.key === "swap" && t2.failed.reason === "Seedream 5.5 Edit failed: The provider declined the picture.", "V the other try failed, with its reason");
const running = swapTryOf(run("running", [sv({ key: "depth", status: "done", outputs: { url: "D" } }), sv({ key: "mask", status: "running" })]), 1, place);
ok(running.status === "running" && running.steps[2].state === "running" && running.steps[3].state === "waiting" && Math.abs(running.progress - 1 / 4) < 1e-9, "V running: SAM 3's amber dot on Room only, Neon waits, a quarter done");
ok(JSON.stringify(running.sent) === JSON.stringify(["", "F", "B1", "B2"]), "V running: the room-only map not made yet, her pictures keep their numbers 2–4");
const samFail = swapTryOf({ ...run("failed", [sv({ key: "depth", status: "done", outputs: { url: "D" } }), sv({ key: "mask", status: "failed", error: "No object matched." })]), error: "No object matched." }, 1, place);
ok(samFail.failed?.step.key === "room" && samFail.steps[2].line === "No object matched.", "V SAM 3 failed: Room only, with its words");
const reused = swapTryOf(run("running", [sv({ key: "depth", status: "skipped" }), sv({ key: "mask", status: "skipped" }), sv({ key: "room", status: "skipped" }), sv({ key: "describe", status: "skipped" })], { ...again.inputs }), 1, place);
ok(reused.steps[1].state === "reused" && reused.steps[1].url === "D" && reused.steps[2].state === "reused" && reused.steps[2].url === "R" && reused.steps[3].state === "reused" && reused.steps[3].line === "Gemini 3.8 Flash · Body match · reused" && reused.paragraph === "P", "V Swap again's reused steps (PC1: Pose control's writer)");
const dead = swapTryOf({ ...run("failed", [sv({ key: "depth", status: "failed", error: "No Atlas key." })]), error: "No Atlas key." }, 1, place);
ok(dead.status === "failed" && dead.failed?.step.key === "depth" && dead.steps[3].state === "failed", "V a run that failed early");
ok(swapTryOf(run("running", []), 1, { label: "Try 4", from: "Seedream" }).steps[0].line === "Try 4", "V To reproduce: a try");
// a Pose try, and a run of version 1 (no match: Pose; Neon's call had no system prompt — the template's stands in)
// PR1: a step whose call names no model reads as today's reader; one that names Gemini 4 Neon reads as Neon
ok(swapTryOf(run("done", doneSteps.map((x) => (x.key === "describe" ? { ...x, inputs: { ...sentNeon, model: "google/gemini-4-neon" } } : x))), 1, place).steps[3].line === "Gemini 4 Neon · Body match · ≈ $0.054", "V a try written by Neon before PR1 still says Neon");
const pose = swapTryOf(run("done", [doneSteps[0], sv({ key: "describe", kind: "llm", status: "done", usd: 0.043, outputs: { text: tutPara }, inputs: { parts: [{ text: "OLD" }, { file: place.url }] } }), ...doneSteps.slice(4)], { ...body.inputs, match: undefined }), 1, place);
ok(pose.match === "pose" && pose.steps.length === 4 && pose.steps[2].line === "DeepSeek V4.1 Flash · ≈ $0.043" && pose.steps[2].note === null && JSON.stringify(pose.neon) === JSON.stringify(neonFields("pose", place.url, ["B1", "B2"], { model: POSE_WRITER, note: "" })), "V a version-1 try: Pose's steps, its Neon row as before (no match named, no note); Write again sends Pose control's call (PC1)");

// ── C ──
ok(swapChange({}, t1) === null && swapChange({ paragraph: `${tutPara} ` }, t1) === null, "C nothing changed");
// MP1 repin: the step's blocks are Looks at · Meta prompt · Result — what Neon wrote is the meta prompt's result
ok(swapChange({ paragraph: "New words." }, t1)?.line === "The meta prompt's result changed. Only the swap runs again." && swapChange({ paragraph: "x" }, t1)?.usd === 0.054, "C the paragraph (the meta prompt's result)");
ok(swapChange({ prompt: "Mine." }, t1)?.line === "The prompt changed. Only the swap runs again.", "C the prompt");
ok(Math.abs(swapChange({ depthAgain: true }, t1)!.usd - 0.056) < 1e-9 && /room-only map/.test(swapChange({ depthAgain: true }, t1)!.line) && !/room-only/.test(swapChange({ depthAgain: true }, pose)!.line), "C the depth map again (Body: the room-only map too)");
ok(JSON.stringify(swapReuse({ paragraph: "New." }, t1)) === JSON.stringify({ depth: "D", mask: "M", room: "R", paragraph: "New." }), "C Swap again reuses the depth map, the mask and the room-only map, sends the new words");
ok(JSON.stringify(swapReuse({ prompt: "Mine." }, t1)) === JSON.stringify({ depth: "D", mask: "M", room: "R", prompt: "Mine." }), "C a prompt by hand");
ok(JSON.stringify(swapReuse({ depthAgain: true }, t1)) === JSON.stringify({ mask: "M", paragraph: tutPara.trim() }), "C the depth map made again: the mask kept, the room made again");
ok(JSON.stringify(swapReuse({ paragraph: "New." }, pose)) === JSON.stringify({ depth: "D", paragraph: "New." }), "C Pose: the depth map");
// SA1 · Swap again with nothing changed: the same pictures and prompt, a new take (the swap alone)
{
  const sa = swapChange({ again: true }, t1)!;
  ok(sa.button === "Swap again" && sa.usd === SWAP_PRICES.swap && sa.line === "The same pictures and prompt, a new take. Only the swap runs again.", `SA1 Swap again as it is: ${sa.line}`);
  const ra = swapReuse({ again: true }, t1);
  ok(ra.depth === "D" && ra.room === "R" && ra.mask === "M" && ra.paragraph === tutPara.trim() && !ra.prompt && JSON.stringify(ra.refs) === JSON.stringify(t1.sent.filter(Boolean)), "SA1 it reuses the maps and the paragraph and sends the try's own pictures");
  const hand = { ...t1, steps: t1.steps.map((x) => (x.key === "paragraph" ? { ...x, line: "Not used: the prompt was written by hand" } : x)) };
  ok(swapReuse({ again: true }, hand).prompt === t1.prompt.trim() && !swapReuse({ again: true }, hand).paragraph, "SA1 a hand-written prompt goes again as it is");
}
{
  const r = swapRetry(samFail);
  ok(JSON.stringify(r.reuse) === JSON.stringify({ depth: "D" }) && Math.abs(r.usd - (0.0055 + 0.003 + 0.054)) < 1e-9, "C Try it again after SAM 3 failed: the depth map kept, the rest runs");
  ok(JSON.stringify(swapRetry(t2).reuse) === JSON.stringify({ depth: "D", mask: "M", room: "R", paragraph: tutPara }) && swapRetry(t2).usd === 0.054, "C Try it again after the swap failed: only the swap");
}
{
  const def = writeAgainDefinition(t1.neon);
  ok(def.steps.length === 1 && def.steps[0].kind === "llm" && JSON.stringify(def.steps[0].with) === JSON.stringify(sentNeon), "C Write again sends Neon's call as it was");
  // a Template picked (CSW3's menu on Neon's paragraph): only what Neon is asked changes; the match's system prompt,
  // its pictures (Body: the picture, her bust, her body) and its settings stay
  const tpl = writeAgainDefinition(t1.neon, "Describe the outfit only.").steps[0].with as Record<string, unknown>;
  ok(JSON.stringify(tpl) === JSON.stringify({ ...sentNeon, parts: [...(sentNeon.parts as unknown[]).slice(0, -1), { text: "Describe the outfit only." }] }) && tpl.system === neonSystem("body"), "C Write again with a Template: the asked words replaced, the match's instructions and pictures kept");
  ok(JSON.stringify(writeAgainDefinition(t1.neon, "  ").steps[0].with) === JSON.stringify(sentNeon), "C … an empty Template asks what the try asked");
  // MP1 (2026-12-02): Write with this — the meta prompt edited on the try: its instructions go too; the pictures stay
  const own = writeAgainDefinition(t1.neon, "Ask this.", "Be brief.").steps[0].with as Record<string, unknown>;
  ok(JSON.stringify(own) === JSON.stringify({ ...sentNeon, system: "Be brief.", parts: [...(sentNeon.parts as unknown[]).slice(0, -1), { text: "Ask this." }] }), "C Write with this: the edited instructions and ask sent, the match's pictures and settings kept");
  ok(JSON.stringify(writeAgainDefinition(t1.neon, null, null).steps[0].with) === JSON.stringify(sentNeon) && !("system" in (writeAgainDefinition(t1.neon, null, " ").steps[0].with as Record<string, unknown>)), "C … instructions not edited = as sent; emptied = none");
  const reelDef = writeAgainAskedDefinition("Asked.", "K", "Rules.").steps[0].with as Record<string, unknown>;
  ok(reelDef.system === "Rules." && JSON.stringify(reelDef.parts) === JSON.stringify([{ text: "Asked." }, { file: "K", kind: "image" }]) && !("system" in (writeAgainAskedDefinition("Asked.", "K").steps[0].with as Record<string, unknown>)), "C the reel's Write with this: instructions only when typed");
}
ok(JSON.stringify(markedRuns("she wears a loose grey hoodie today", "she wears a loose black cotton hoodie today")) === JSON.stringify([{ text: "she wears a loose ", changed: false }, { text: "black cotton", changed: true }, { text: " hoodie today", changed: false }]), "C the marked words");

// ── P ──
// PR1 (12-03): the meta prompt on DeepSeek V4.1 Flash ≈ $0.003 (Neon's was ≈ $0.05); PC1 (12-14): Pose control's writer is
// Gemini 3.8 Flash ≈ $0.009; Skeleton = SAM 3 (the drawing is free), Previs = one Seedream call ≈ $0.043
// PC4 repin (the owner: "1k"): Previs at 1K = $0.028 (Atlas's quote); Blurred depth map + skeleton = depth + SAM 3
ok(SWAP_PRICES.writer === 0.009 && SWAP_PRICES.previs === 0.028, "P PC1 the writer's and (PC4: 1K) Previs's prices");
ok(usd(swapPressUsd(1, "body")) === "$0.071" && usd(swapPressUsd(2, "body")) === "$0.12" && usd(swapPressUsd(4, "body")) === "$0.23", "P Body ≈ $0.071 · $0.12 · $0.23");
ok(usd(swapPressUsd(1, "pose")) === "$0.065" && usd(swapPressUsd(2, "pose")) === "$0.12" && usd(swapPressUsd(4, "pose")) === "$0.23", "P Depth map ≈ $0.065 · $0.12 · $0.23");
ok(usd(swapPressUsd(1, "skeleton")) === "$0.071" && Math.abs(swapPressUsd(1, "skeleton") - swapPressUsd(1, "body")) < 1e-9 && usd(swapPressUsd(1, "previs")) === "$0.091" && usd(swapPressUsd(4, "previs")) === "$0.25", "P PC4 Blurred depth map + skeleton ≈ $0.071 (as Room only: depth + SAM 3), Previs at 1K ≈ $0.091 · $0.25");
ok(Math.abs(swapPressUsd(1, "body") - swapPressUsd(1, "pose") - 0.0055) < 1e-9, "P Body = Pose + SAM 3's $0.0055");
ok(usd(0.054) === "$0.054" && usd(0.002) === "$0.002" && usd(0.05) === "$0.05" && usd(0.0055) === "$0.0055", "P the step prices");
const opts = ["2048*2048", "1776*2368", "1584*2816", "1024*1024", "896*1184", "4096*4096", "3552*4736"].map((v) => ({ value: v, label: v }));
ok(swapSize(opts, { quality: "2K", shape: "3:4" }) === "1776*2368" && swapSize(opts, { quality: "2K", shape: "9:16" }) === "1584*2816" && swapSize(opts, { quality: "1K", shape: "1:1" }) === "1024*1024", "P the size per quality and shape");
ok(swapSize(opts, { quality: "2K", shape: "picture" }, { w: 1080, h: 1920 }) === "1584*2816" && swapSize(opts, { quality: "2K", shape: "picture" }, null) === null, "P the picture's shape");
ok(swapSize(opts, { quality: "4K", shape: "9:16" }) === null, "P a shape the quality does not offer");
ok(swapSettingsLine(readSwapSettings(undefined)) === "2K · the picture's shape" && swapSettingsLine(readSwapSettings({ quality: "4K", shape: "1:1" })) === "4K · 1:1", "P the folded line");
ok(JSON.stringify(readSwapSettings(undefined).matches) === '["pose"]' && JSON.stringify(readSwapSettings({ match: "body" }).matches) === '["body"]' && JSON.stringify(readSwapSettings({ match: "x" }).matches) === '["pose"]', "P Match: Pose unless Body was picked (MD1; a draft or stamp of one match)");
ok(JSON.stringify(readSwapSettings({ matches: "pose,body" }).matches) === '["pose"]' && JSON.stringify(readSwapSettings({ matches: "body" }).matches) === '["body"]' && JSON.stringify(readSwapSettings({ matches: "", match: "pose" }).matches) === '["pose"]' && JSON.stringify(readSwapSettings(swapSettingsValue({ quality: "1K", shape: "1:1", matches: ["body"], stop: true, params: {}, note: "", outfits: {}, notes: {} }))) === JSON.stringify({ quality: "1K", shape: "1:1", matches: ["body"], stop: true, params: {}, note: "", outfits: {}, notes: {}, maker: "", likeSize: "2K" }), "P CS2 one match (no Both): a draft kept with both opens on Pose, the default; the draft's value round-trips");
// CS2 (12-13, the owner: "Instead of match body pose, do … the same thing we did with motion control where we show the
// preview of how it looks"): the match is picked by ONE Control — Depth map = Pose, Room only = Body; no Both (the owner
// 12-13: "just do either not both option")
// PC1 (12-14, the owner: "we will have these 3 modes"; "for image, you can show all of the three examples"): Depth map ·
// Skeleton · Previs, each previewing his three benchmark pictures over their maps; Room only is no longer offered
// PC7 (12-16, the owner: "add back the old pose control which was just depth map blurred", "put it in the pose control
// like the other 3 … in the dropdown"; "show only one image example not 3 … on a 9:16 image like we have for motion
// control"): four Controls, Room only back as Blurred depth map; every preview = one 9:16 picture beside its map, 560 × 498
// as Motion control's, the same picture for all four
ok(JSON.stringify(SWAP_CONTROLS.map((c) => [c.value, c.label, c.preview.image])) === JSON.stringify([["pose", "Depth map", "/previews/character-swap/depth.jpg"], ["body", "Blurred depth map", "/previews/character-swap/blurred.jpg"], ["skeleton", "Blurred depth map + skeleton", "/previews/character-swap/skeleton.jpg"], ["previs", "Previs", "/previews/character-swap/previs.jpg"]]) &&
  SWAP_CONTROLS.every((c) => existsSync(`public${c.preview.image}`)) && !existsSync("public/previews/character-swap/both.jpg") && !existsSync("public/previews/character-swap/room.jpg"), "P PC7 Control: Depth map · Blurred depth map · Blurred depth map + skeleton · Previs, each with its preview picture in public/");
{
  // a JPEG's size from its SOF marker (no image library in the golden)
  const jpegSize = (file: string): [number, number] | null => {
    const b = readFileSync(file);
    for (let i = 2; i + 9 < b.length; ) {
      if (b[i] !== 0xff) return null;
      const mk = b[i + 1], len = b.readUInt16BE(i + 2);
      if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + len;
    }
    return null;
  };
  const sizes = SWAP_CONTROLS.map((c) => jpegSize(`public${c.preview.image}`));
  ok(sizes.every((z) => z?.[0] === 560 && z?.[1] === 498) && JSON.stringify(jpegSize("public/previews/motion-control/depth.jpg")) === "[560,498]", `P PC7 every Control preview is Motion control's 560 × 498 (one 9:16 picture beside its map): ${JSON.stringify(sizes)}`);
}
ok(swapControlOf(["pose"]) === "pose" && swapControlOf(["body"]) === "body" && swapControlOf(["skeleton"]) === "skeleton" && swapControlOf(["previs"]) === "previs" && swapControlOf(["body", "pose"]) === "pose" &&
  JSON.stringify(matchesOfControl("pose")) === '["pose"]' && JSON.stringify(matchesOfControl("body")) === '["body"]' && JSON.stringify(matchesOfControl("skeleton")) === '["skeleton"]' && JSON.stringify(matchesOfControl("previs")) === '["previs"]' && JSON.stringify(matchesOfControl("both")) === '["pose"]' && JSON.stringify(matchesOfControl("x")) === '["pose"]' &&
  controlNameOf("body") === "Blurred depth map" && controlNameOf("pose") === "Depth map" && controlNameOf("skeleton") === "Blurred depth map + skeleton" && controlNameOf("previs") === "Previs", "P PC7 the Control is the match underneath (round trip; Both or an unknown pick = Depth map, the default; Room only's old tries read as Blurred depth map)");
{
  const bar = readFileSync("src/components/studio/play/swap/SwapBar.tsx", "utf8");
  ok(/<Menu wide label="What the model follows" value=\{swapControlOf\(settings\.matches\)\} options=\{CONTROL_OPTIONS\} onPick=\{\(v\) => onSettings\(\{ \.\.\.settings, matches: matchesOfControl\(v\) \}\)\} \/>/.test(bar) &&
    !/toggleMatch|matchInfo\(true\)|SWAP_MATCHES/.test(bar.slice(bar.indexOf("export function SwapFoot"))), "P CS2 the foot's first row: Control, the Studio's dropdown with previews (no Body · Pose buttons, no ⓘ, no hint line)");
  const bits = readFileSync("src/components/blueprints/bits.tsx", "utf8");
  ok(/"image" in shown \?/.test(bits) && /<img src=\{shown\.image\} alt="" \/>/.test(bits), "P CS2 the Menu's preview takes a still picture as well as a clip");
  // MJ1 (12-16, "a lot of stuttering here"): the list never waits on a picture — one <img> kept (its src changes), the
  // options' pictures fetched as it opens, a picture as tall as a clip before it is in (the list stays on its side)
  const css = readFileSync("src/components/blueprints/blueprints.css", "utf8");
  ok(!/<img key=\{shown\.image\}/.test(bits) && /useEffect\(\(\) => \{\n\s+if \(!open \|\| !pictures\) return;\n\s+for \(const src of pictures\.split\("\\n"\)\) new Image\(\)\.src = src;/.test(bits) &&
    css.includes(".bp-mprev video,.bp-mprev img{display:block;height:249px;width:auto;max-width:100%;object-fit:contain;") && !/\.bp-mprev img\{height:auto/.test(css),
    "P MJ1 the Control list's preview: one picture element, its pictures fetched on open, a fixed height (no jump under / over its button)");
}
// CS3 (12-13, the owner's card pick "Motion control's foot + one refs list", and "you can see them, you can copy them …
// but you shouldn't be able to edit a specific step"): Seedream's own Settings from its Atlas schema, sent with each run;
// the Inputs popup; the try view only
{
  const sv = swapSettingsValue({ ...readSwapSettings(undefined), params: { size: "match", output_format: "jpeg", background: "opaque" } });
  ok(sv["p.size"] === "match" && sv["p.output_format"] === "jpeg" && JSON.stringify(readSwapSettings(sv).params) === JSON.stringify({ size: "match", output_format: "jpeg", background: "opaque" }) &&
    JSON.stringify(readSwapSettings({ "p.prompt": "x", "p.reference_images": "y", "p.background": "" }).params) === "{}", "CS3 Seedream's rows kept as p.<name> (never the engine's own fields); the draft round-trips");
  const w = swapWithParam(readSwapSettings(undefined), "output_format", "jpeg");
  ok(w.params.output_format === "jpeg" && JSON.stringify(swapWithParam(w, "output_format", null).params) === "{}", "CS3 a row set by hand, and back to its start");
  ok(JSON.stringify(swapParamsOf({ size: "2048*2048", output_format: "jpeg", background: "auto", prompt: "p", reference_images: "r", enable_sync_mode: false, seed: 3, x: "" })) === JSON.stringify({ output_format: "jpeg", background: "auto", seed: 3 }),
    "CS3 the run's params: Seedream's rows as sent, less the size and what the engine fills");
  ok(SWAP_OWN_FIELDS.includes("prompt") && SWAP_OWN_FIELDS.includes("reference_images"), "CS3 the prompt and the pictures are the engine's, never a Settings row");
  const opts = [{ value: "1728*2304", label: "a" }, { value: "1536*2730", label: "b" }, { value: "2048*2048", label: "c" }];
  ok(swapLegacySize(opts, { quality: "2K", shape: "picture", params: {} }) === null && swapLegacySize(opts, { quality: "2K", shape: "9:16", params: { size: "match" } }) === null &&
    swapLegacySize(opts, { quality: "2K", shape: "1:1", params: {} }) === swapSize(opts, { quality: "2K", shape: "1:1" }), "CS3 a draft from before keeps the shape its old rows asked for; the picture's shape = Like picture 1");
  const placeP = { url: "https://storage.ascensuslab.com/p.jpg", kind: "image" as const, label: "", from: "" };
  const b3 = swapBody({ id: "r3", place: placeP, characterId: "c", her: { face: "F", bust: "B", body: "D" }, size: "1536*2730", sent: { output_format: "jpeg" }, tries: 1, settings: { quality: "2K", shape: "picture", match: "pose", params: { size: "match", output_format: "jpeg" } } });
  ok(JSON.stringify(b3.inputs.params) === JSON.stringify({ output_format: "jpeg" }) && b3.inputs.size === "1536*2730" && b3.studio.settings["p.size"] === "match" && b3.studio.settings["p.output_format"] === "jpeg" &&
    !("params" in swapBody({ id: "r4", place: placeP, characterId: "c", her: { face: "F", bust: null, body: null }, size: "2048*2048", tries: 1, settings: { quality: "2K", shape: "picture", match: "pose" } }).inputs),
    "CS3 the run gets Seedream's rows as sent (params); the stamp keeps the bar's own (Like picture 1 stays so for Use again)");
  ok(definition.inputs.some((i) => i.key === "params" && i.type === "json" && !i.required), "CS3 the workflow takes params (optional)");
  ok(JSON.stringify(seedreamParams({ output_format: "jpeg", background: "opaque", prompt: "x", reference_images: ["y"], size: "1*1", "Bad Key": 1, seed: 7 })) === JSON.stringify({ background: "opaque", seed: 7 }) &&
    seedreamFormat({ output_format: "jpeg" }) === "jpeg" && seedreamFormat({ output_format: "gif" }) === "png" && seedreamFormat(undefined) === "png", "CS3 the recipe passes the bar's rows to Seedream under what it fills; the output format png or jpeg, else png");
  const recipeSrc = readFileSync("src/lib/recipes/characterSwap.ts", "utf8");
  ok(/\.\.\.seedreamParams\(r\.params\), reference_images: r\.refs,/.test(recipeSrc) && /output_format: seedreamFormat\(r\.params\),/.test(recipeSrc), "CS3 the swap step: the rows first, the engine's own fields over them (PM1: swapCallFields, Seedream 5.5 Edit's branch)");
  const v = swapSentView({ place: placeP.url, her: { face: "F", bust: "B", body: null }, match: "skeleton", look: null, sent: { size: "1536*2730", output_format: "jpeg", prompt: "x" }, count: 2 });
  ok(v.model === "Seedream 5.5 Edit" && v.control?.label === "Blurred depth map + skeleton" && v.control.preview !== null && "image" in v.control.preview &&
    JSON.stringify(v.refs.map((r) => [r.tag, r.url, !!r.made])) === JSON.stringify([["img1", placeP.url, true], ["img2", "F", false], ["img3", "B", false]]) &&
    v.prompt.includes(SWAP_PHOTO_TOKEN) && v.prompt.startsWith("Image 1 is a depth map of the photo to make (brighter = closer) with her body blurred and her pose drawn on it as a skeleton") && v.later[0]?.token === SWAP_PHOTO_TOKEN && /^Gemini 3\.8 Flash reads the picture and writes/.test(v.later[0].says) && v.settings.some((r) => r.value === "jpeg") && !v.settings.some((r) => r.value === "x") && v.notes.length === 1,
    "CS3 the Inputs popup: Seedream, the Control's map made in the run, her pictures in Seedream's order, Pose control's prompt with Gemini's words to come, the settings");
  // PC1: the outfit from her Library is the last picture, the prompt names it; the Note is said to the writer
  const vo = swapSentView({ place: placeP.url, her: { face: "F", bust: "B", body: "B2" }, match: "previs", look: null, outfit: { url: "O", label: "Red ruched mini dress · Outfit" }, note: "she smiles", sent: {}, count: 1 });
  ok(JSON.stringify(vo.refs.map((r) => [r.tag, r.url])) === JSON.stringify([["img1", placeP.url], ["img2", "F"], ["img3", "B"], ["img4", "B2"], ["img5", "O"]]) &&
    vo.prompt.includes("Image 5 is her outfit: she wears exactly this outfit (Red ruched mini dress), ") && /and your note and writes/.test(vo.later[0].says),
    "CS3 PC1 the Inputs popup with an outfit (image 5, its Library words) and a Note");
  const barS = readFileSync("src/components/studio/play/swap/SwapBar.tsx", "utf8");
  const footS = barS.slice(barS.indexOf("export function SwapFoot"));
  ok(/<PromptFoot/.test(footS) && /sent=\{s\.sentView\}/.test(footS) && /onValue: \(name, v\) => onSettings\(swapWithParam\(settings, name, v\)\)/.test(footS) && !/TickBox|Stop before the swap|SizeSettings/.test(footS),
    "CS3 the foot is the plain model's (PromptFoot): Control on top, Seedream's Settings, the Inputs popup; no Stop before the swap");
  const tryS = readFileSync("src/components/studio/play/swap/SwapTry.tsx", "utf8");
  const runS = tryS.slice(tryS.indexOf("function SwapRunTry"), tryS.indexOf("export default function SwapTry"));
  // Q21 REPIN (2026-12-14): Qwen 2.1's try is the same live list, with its RunPod progress on the running step
  ok(/if \(!krea2On\) return <SwapRunTry p=\{p\} t=\{t\} gpuLine=\{qwen21On \? gpuLiveLabel : null\} \/>;/.test(tryS) && /name: "Full prompt"/.test(runS) && /"Description"/.test(runS) && /<LiveSteps/.test(runS) && !/<Words|MetaPromptStep|SwapPromptView|setEdit|depthAgain/.test(runS),
    "CS3 a Character swap try: its steps as they happen in the shared LiveSteps, view and copy only (no step edited, no Write with this, no Again)");
  const lsS = readFileSync("src/components/studio/play/steps/LiveSteps.tsx", "utf8");
  ok(!/characterSwap|swap\//i.test(lsS.replace(/^\/\/.*$/gm, "")) && /export type \{[^}]*\bLiveStep\b[^}]*\} from "@\/lib\/studio\/liveSteps"/.test(lsS) && /export type LiveStep = \{/.test(readFileSync("src/lib/studio/liveSteps.ts", "utf8")) && /navigator\.clipboard\.writeText/.test(lsS) && !/<textarea|onChange=/.test(lsS),
    "LS1 the shared list: no engine imports, Copy, nothing editable");
  ok(/export function tookOf\(/.test(readFileSync("src/lib/studio/liveSteps.ts", "utf8")) && /<Elapsed since=\{started\} \/>/.test(lsS) && /m\.kind === "video" \? <span className="pl">/.test(lsS), "LS1 a running step's live time, a finished one's time taken; a video's play mark");
  // Like picture 1 at Seedream's 2K tier; the press priced by each picture's size (Atlas readme 12-13: $0.02 / $0.035 / $0.079 + $0.008 a picture sent)
  const sizesAll = [{ value: "1536*2730", label: "" }, { value: "2160*3840", label: "" }, { value: "1080*1920", label: "" }];
  ok(JSON.stringify(swapLikeFrom(sizesAll).map((o) => o.value)) === JSON.stringify(["1536*2730", "1080*1920"]) && swapLikeFrom([{ value: "2160*3840" }]).length === 1,
    "CS3 Like picture 1 picks among the 2K tier and below (the max tier only by hand)");
  ok(Math.abs(seedreamEditUsd("1536*2730") - 0.067) < 1e-9 && Math.abs(seedreamEditUsd("2160*3840") - 0.111) < 1e-9 && Math.abs(seedreamEditUsd("1080*1920", 3) - 0.044) < 1e-9 && Math.abs(seedreamEditUsd(null) - 0.067) < 1e-9,
    "CS3 Seedream's price by the size's tier and the pictures sent");
  ok(Math.abs(swapSizedUsd(["1536*2730", "2160*3840"], 2, "body") - (2 * (SWAP_PRICES.writer + SWAP_PRICES.depth + SWAP_PRICES.sam) + 2 * 0.067 + 2 * 0.111)) < 1e-9, "CS3 a press's price: each picture at its own size, Tries each");
}

// LS3d · where a text names its references (lib/studio/tags.ts tagsIn: what normalizeTags reads as a tag, and where)
{
  const tx = "Image 1 is a depth map. Image 2 is her face, (image 3) her bust; @Image4 her body; image 1080p; [img2 dances like @Video1";
  const got = tagsIn(tx).map((t) => [tx.slice(t.at, t.end), t.tag, t.before, t.after]);
  ok(JSON.stringify(got) === JSON.stringify([["Image 1", "img1", "", ""], ["Image 2", "img2", "", ""], ["image 3", "img3", "", ""], ["@Image4", "img4", "", ""], ["[img2", "img2", "[", ""], ["@Video1", "vid1", "", ""]]), `LS3d tagsIn: ${JSON.stringify(got)}`);
  ok(tagsIn("<IMAGE_0> and <image_1>").map((t) => t.tag).join() === "img1,img1" && tagsIn("Images 3 and 4").length === 0, "LS3d tagsIn reads Grok's count from 0 as normalizeTags does; plain prose stays");
}

// CS4 · the last step = the model with everything it got; Open in Seedream 5.5 Edit = the plain model's draft (nothing runs)
{
  const callIn = { model: SWAP_MODEL, reference_images: ["R", "F", "B1", "B2"], prompt: "PROMPT", size: "1536*2730", output_format: "jpeg", background: "opaque", characterId: "c1", enable_sync_mode: false };
  const withCall = doneSteps.map((x) => (x.key === "swaps" && x.mapIndex === 0 ? { ...x, inputs: callIn } : x));
  const tc = swapTryOf(run("done", withCall), 1, place);
  ok(JSON.stringify(tc.makerSettings) === JSON.stringify({ size: "1536*2730", output_format: "jpeg", background: "opaque" }), `CS4 Seedream's settings as the call got them (no pictures, prompt, model, character, sync): ${JSON.stringify(tc.makerSettings)}`);
  const before = swapTryOf(run("running", [sv({ key: "depth", status: "done", outputs: { url: "D" } })], { ...body.inputs, size: "1080*1920", params: { background: "auto", prompt: "x" } }), 1, place);
  ok(JSON.stringify(before.makerSettings) === JSON.stringify({ size: "1080*1920", background: "auto" }), `CS4 before the call: the settings the run was asked for: ${JSON.stringify(before.makerSettings)}`);
  ok(JSON.stringify(swapSettingRows(tc.makerSettings).map((r) => r.label)) === JSON.stringify(["Size", "Output format", "Background"]) && swapSettingRows({ prompt: "p", characterId: "c" }).length === 0, `CS4 the settings as rows: ${JSON.stringify(swapSettingRows(tc.makerSettings))}`);
  const d = swapModelDraftOf(tc, { ...newDraft(), model: CHARACTER_SWAP, template: { id: "t", name: "T" } });
  ok(!!d && d.model === SWAP_MODEL && d.prompt === "PROMPT" && JSON.stringify(d.pictures.map((x) => [x.url, x.label])) === JSON.stringify([["R", "The blurred depth map"], ["F", "Her face"], ["B1", "Her bust"], ["B2", "Her body"]]) && JSON.stringify(d.settings[SWAP_MODEL]) === JSON.stringify(tc.makerSettings) && d.template === null,
    "CS4 Open in Seedream 5.5 Edit: the plain model, the full prompt, the four pictures in order, its settings, no template");
  ok(swapModelDraftOf({ ...tc, prompt: "" }, newDraft()) === null && swapModelDraftOf({ ...tc, sent: ["", "", "", ""] }, newDraft()) === null, "CS4 nothing to open before the prompt is written");
  ok(tc.metaName === `For ${controlNameOf(tc.match)}` && tc.metaName === "For Blurred depth map" && tc.sentNames[0] === "The blurred depth map", `DS1 the Meta prompt step names the Control it was written for, the pictures keep their names: ${tc.metaName} / ${tc.sentNames[0]}`);
  ok(swapSentLabels("pose")[0] === "The depth map" && /export const sentLabels = swapSentLabels;/.test(readFileSync("src/components/studio/play/swap/MetaPromptStep.tsx", "utf8")), "CS4 one list of the picture names");
  const runS4 = readFileSync("src/components/studio/play/swap/SwapTry.tsx", "utf8");
  ok(/text: swap\.state === "waiting" \? null : t\.prompt \|\| null,\s*textLabel: "Prompt",\s*rows: swap\.state === "waiting" \? undefined : swapSettingRows\(t\.makerSettings\)/.test(runS4) && /swap\.state === "waiting" \? \[\] : sentMedia/.test(runS4),
    "CS4 the Seedream step shows its pictures, prompt and settings once it starts");
  // Q21 REPIN (2026-12-14): no Open in for a Qwen 2.1 try (Qwen 2.1 is not a plain model of the catalog)
  ok(/main: true,/.test(runS4) && /open: p\.onOpenModel && !qwen && t\.prompt && sentMedia\.length \? \{ label: `Open in \$\{t\.maker\}`/.test(runS4) && /onOpen=\{\(key\) => \(key === "swap" && !qwen \? p\.onOpenModel\?\.\(t\) : undefined\)\}/.test(runS4),
    "CS4 the Seedream step stands out (main) with Open in Seedream 5.5 Edit once its prompt is written");
  const ls3b = readFileSync("src/components/studio/play/steps/LiveSteps.tsx", "utf8");
  ok(/<BigText [^>]*media=\{s\.refs \?\? media\}/.test(ls3b) && /className="ls-bigrefs"/.test(ls3b) && /\$\{m\.kind === "video" \? "vid" : "img"\}\$\{\+\+seen\[m\.kind\]\}/.test(ls3b),
    "LS3b Show prompt shows the references the step used, numbered img1 … / vid1 … (the composer's tag form)");
  ok(/<TaggedWords text=\{text\} refs=\{refs\}/.test(ls3b) && /className="ls-chip"/.test(ls3b), "LS3d the big view's words show each reference as a tag chip");
  const playS4 = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  ok(/onOpenModel=\{\(t\) => swapOpenModel\(t, shownNo\)\}/.test(playS4) && /const d = swapModelDraftOf\(t, draft\);[\s\S]{0,400}setDraftState\(d\)/.test(playS4), "CS4 the page puts the call in its bar (setDraftState), nothing pressed");
}
// SS1 · Stop before the swap; the Swap step's pictures changed
{
  const stopped = swapPressBodies([{ place, size: "2048*2048" }], { characterId: "c", her: { face: "F", bust: "B", body: "D" }, tries: 1, settings: { quality: "2K", shape: "picture", matches: ["body"], stop: true, params: {}, note: "", outfits: {}, notes: {} } }, () => "s1")[0];
  ok(stopped.stopAfter === SWAP_STOP_AFTER && SWAP_STOP_AFTER === "swapPrompt" && definition.steps.some((x) => x.key === SWAP_STOP_AFTER) && stopped.studio.settings.stop === true && readSwapSettings(undefined).stop === false, "SS1 Stop before the swap: the run pauses after the swap prompt (a step of the outline); off by default");
  const tv = { paragraph: "P", prompt: "Q", match: "body" as const, sent: ["R", "F", "B", "D"], mask: "M", steps: [{ key: "depth", url: "DM" }, { key: "room", url: "R" }] } as unknown as Parameters<typeof swapReuse>[1] & Parameters<typeof swapChange>[1];
  ok(swapChange({ refs: ["R", "F", "B", "D"] }, tv) === null && swapChange({ refs: ["R", "F", "D"] }, tv)?.line === "The pictures changed. Only the swap runs again." && swapChange({ refs: ["F", "R", "B", "D"], prompt: "Q2" }, tv)?.usd === SWAP_PRICES.swap,
    "SS1 the pictures removed, replaced or moved: Swap again runs the swap alone");
  ok(JSON.stringify(swapReuse({ refs: ["R", "X", "B"] }, tv).refs) === '["R","X","B"]' && swapReuse({ refs: ["R", "F", "B", "D"] }, tv).refs === undefined && swapReuse({ refs: ["X"], depthAgain: true }, tv).refs === undefined,
    "SS1 Swap again sends the changed pictures as they are (not when the depth map is made again)");
  const sb = swapBody({ id: "a", place, characterId: "c", her: { face: "F", bust: "B", body: "D" }, size: "1*1", tries: 1, settings: { quality: "2K", shape: "picture", match: "body" }, reuse: { refs: ["R", "X"] } });
  ok(JSON.stringify(sb.inputs.refs) === '["R","X"]' && JSON.stringify(sb.studio.swap.reused) === '["refs"]' && definition.inputs.some((x) => x.key === "refs"), "SS1 the body carries them as `refs`, an input of the outline");
  ok(JSON.stringify(moveItem([1, 2, 3, 4], 0, 2)) === "[2,3,1,4]" && JSON.stringify(moveItem([1, 2, 3], 2, 0)) === "[3,1,2]" && JSON.stringify(moveItem([1, 2], 5, 0)) === "[1,2]", "SS1 the inputs row: a tile moved");
}
ok(Math.abs(swapMatchesUsd(2, ["body", "pose"]) - swapPressUsd(2, "body") - swapPressUsd(2, "pose")) < 1e-9, "P MS1 both = a Body run and a Pose run, priced together");

// ── S ──
const opened = openedDraft({ studio: withLook.studio, inputs: withLook.inputs, model: null, characterId: null }, { ...newDraft(), prompt: "kept?" });
ok(opened?.model === CHARACTER_SWAP && opened.pictures.length === 1 && opened.pictures[0].url === place.url && opened.characterId === "c" &&
  readSwapSettings(opened.settings[CHARACTER_SWAP]).quality === "2K" && JSON.stringify(readSwapSettings(opened.settings[CHARACTER_SWAP]).matches) === '["pose"]' && opened.prompt === "", "S a swap try opens again: Character swap, its picture, her, its settings and its match");
const route = readFileSync("src/app/api/studio/swap/route.ts", "utf8");
ok(/export const maxDuration = 300;/.test(route) && /const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return refusal;/.test(route) &&
  /runSystemRoute\(req, systemWorkflow\(definition\), CHARACTER_SWAP, \{ requireUser: async \(\) => user \}\)/.test(route), "S the route: the session gate, then the run route's order on the system workflow");
ok(APP_WORDS["POST /api/studio/swap"] === "Started a Character swap", "S the route's Activity words");
const page = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
ok(!/className="st-no"/.test(page) && /aria-label="Engine and character"/.test(page) && /<PromptFoot[\s\S]{0,1200}placeholder: "Write the prompt\. Type @ to tag a picture\."/.test(page) && /<TagPrompt\b/.test(readFileSync("src/components/studio/play/composer/PromptFoot.tsx", "utf8")) /* CSW3 repin: the plain prompt is TagPrompt (chips, no hint line); EP1 repin: inside the shared foot (composer/PromptFoot), its placeholder given by the page */, "S the bar: no numbered headings, the blocks named, no line under the prompt, its placeholder");
ok(/\[CHARACTER_SWAP\]: swapSettingsValue\(x\)/.test(page), "S the bar keeps the Match set in the draft's settings (MS1 repin)");
{
  const f = readCharacterFields({ settings: { ratio: "9:16", look: { hair: " red ", age: "" } } }, false) as { settings?: { look?: unknown; ratio?: unknown } };
  ok(JSON.stringify(f.settings?.look) === JSON.stringify({ hair: "red" }), "S the settings writer takes her look, checked");
  ok((readCharacterFields({ settings: { look: null } }, false) as { settings?: { look?: unknown } }).settings?.look === null, "S … null clears it");
  ok((readCharacterFields({ settings: { ratio: "9:16" } }, false) as { settings?: { look?: unknown } }).settings?.look === undefined, "S … absent keeps the stored one");
  ok("error" in readCharacterFields({ settings: { look: { eyes: "x" } } }, false), "S … an unknown field is refused");
  const server = readFileSync("src/lib/charactersServer.ts", "utf8");
  ok(/fields\.settings\.look === undefined && stored\.look \? \{ look: stored\.look \}/.test(server), "S a write without her look keeps the stored one");
}
const charPage = readFileSync("src/components/characters/CharacterPage.tsx", "utf8");
ok(/<HerLook key=\{c\.id\} c=\{c\} phone=\{phone\} onSaved=\{settle\} \/>/.test(charPage), "S the character page shows Her look");

// ── H ──
{
  // TM1 repin (the owner, 12-03: "template was supposed to be the feature for manual stuff, not the automatic engine
  // stuff"): no built-ins; the list is the account's own; a kept row of a former built-in is not listed
  const retired = readHelperTemplate("11111111-1111-4111-8111-000000000001", "Describe the frame (edited)", { builtin: "describe-frame", text: "Edited." }, null);
  const own = readHelperTemplate("11111111-1111-4111-8111-000000000002", "Mine", { text: "My own words @1." }, null);
  const marker = readHelperTemplate("11111111-1111-4111-8111-000000000003", "Read the reel", { builtin: "read-reel", hidden: true, text: "" }, null);
  const copy = readHelperTemplate("11111111-1111-4111-8111-000000000004", "Describe", { builtin: "describe-instructions", text: "Edited instructions." }, null);
  ok(JSON.stringify(listedTemplates([retired, own, marker, copy]).map((t) => t.name)) === JSON.stringify(["Mine"]) && copy.hidden === true, "H TM1: only the account's own templates are listed; a copy of a former built-in is kept, not listed");
  ok(newHelperDraft().templateId === null && newHelperDraft().text === "", "H TM1: the Prompt tool starts with no template");
  const oldDraft = { ...newHelperDraft(), templateId: "builtin:swap-body-instructions", text: neonSystem("body") };
  ok(migrateHelperDraft(oldDraft).templateId === null && migrateHelperDraft(oldDraft).text === "", "H TM1: a kept draft on a former built-in loses it");
  ok(fillTemplate(neonSystem("body"), { look: "x", note: "" }) === neonSystem("body") && fillTemplate(neonSystem("pose"), { look: "x", note: "" }) === neonSystem("pose") && fillTemplate(USER_MESSAGE, { look: "x", note: "" }) === USER_MESSAGE, "H the engine's instructions go as written (no slots)");
  // a hand-written template that takes her bust and body
  const tb = { needs: [{ label: "The picture to reproduce", optional: false, kind: "image" as const }, { label: "Her bust", optional: false, kind: "image" as const, from: "bust" as const }, { label: "Her body", optional: false, kind: "image" as const, from: "body" as const }] };
  const her = { name: "Aria", bust: "B1", body: "B2" };
  const pics = [{ url: place.url, kind: "image" as const }];
  const got = templateInputs(tb, pics, her);
  ok(JSON.stringify(got.list.map((x) => `${x.n} · ${x.label} · ${x.url}`)) === JSON.stringify([`1 · The picture to reproduce · ${place.url}`, "2 · Her bust · B1", "3 · Her body · B2"]) && got.missing === null, "H the picture from the tool's pictures, her bust and body from her");
  ok(templateInputs(tb, [], her).missing === "Add the picture to reproduce" && templateInputs(tb, [{ ...pics[0], off: true }], her).missing === "Add the picture to reproduce", "H no picture (or unticked): Write off, with the reason");
  ok(templateInputs(tb, pics, { ...her, body: null }).missing === "Aria has no body picture yet (Characters)" && templateInputs(tb, pics, { name: null, bust: null, body: null }).missing === "Pick her: her pictures come from the character", "H her pictures missing: Write off, with the reason");
  ok(TOOL_NAME.neon === "Prompt", "H the tool is called Prompt");
  // MO2: Write with this on the Motion prompt, unchanged = the run's own motion call on the clip; an Ask goes after
  const runMotion = videoSwapDefinition.steps.find((x) => x.key === "motion")!.with as Record<string, unknown>;
  const again = motionAgainDefinition(NEON_MOTION, "", "https://s/clip.mp4").steps[0].with as Record<string, unknown>;
  ok(JSON.stringify(again) === JSON.stringify({ ...runMotion, parts: [{ text: NEON_MOTION }, { file: "https://s/clip.mp4", kind: "video" }] }) &&
    JSON.stringify((motionAgainDefinition("I", "A", "c").steps[0].with as { parts: unknown }).parts) === JSON.stringify([{ text: "I" }, { text: "A" }, { file: "c", kind: "video" }]),
    "MO2 the motion's Write with this: the run's own call on the clip (the Instructions, then an Ask when written)");
  const picker = readFileSync("src/components/studio/play/EnginePicker.tsx", "utf8");
  // the owner, 12-01 12:57Z: "put the models before the tools" (CSW6's tools-first undone)
  ok(!/\{customSec\}\s*\{toolSec\}/.test(picker) && /versionRow\(inUse, true\) : null\}\s*\{toolSec\}/.test(picker) && /found\.map\(\(v\) => versionRow\(v, true\)\)\}\s*\{toolSec\}/.test(picker) && /rest\.map\(familyRow\)\}\s*\{toolSec\}/.test(picker), "H the Engine menu: Custom, the models, then Tools (the short list, a search, the full menu)");
}

// CSW8 repin (the bar's block): Character swap's pictures are the plain model's panel in fixed places — the picture,
// her face, bust, body (no 9:16 place, no her-three column)
const pics = readFileSync("src/components/studio/play/swap/SwapPics.tsx", "utf8");
ok(/<SwapPics\b/.test(page) && !/SwapBlock|SwapVideoBlock|cs-her/.test(page + readFileSync("src/components/studio/play/swap/SwapBar.tsx", "utf8")) &&
  /<SlotsPanel label=/.test(pics) && /const HER_KEYS = \["face", "bust", "body"\] as const;/.test(pics) && /`Drop the \$\{what\} to reproduce`/.test(pics), "S the bar: the pictures panel in fixed places (the picture, her face, bust, body; BK1 repin: the empty place sits in the \"Drop more\" ternary)");
ok(/onBack: swapped\[k\] !== undefined/.test(pics) && /onRemove: \(\) => onHerSet\(k, null\)/.test(pics) && /aimed: true/.test(pics) && /key: "her:add"/.test(pics) && !/empty: name/.test(pics), "S her three: replaced or taken out for this bar (↶ puts hers back), a drop on her tile replaces it; HFD3: a plain list, one plain add place (no place named for what is expected)");

// DT1 · the Draw tool
{
  ok(TOOL_KEYS.length === 6 && TOOL_KEYS[4] === "draw" && toolKeyOf("tool:draw") === "draw" && toolId("draw") === "tool:draw" && toolKeyOf("tool:drawing") === null, "DT Draw is the fifth tool (Edit, ED1, the sixth), engine id tool:draw");
  ok(TOOL_NAME.draw === "Draw" && TOOL_VERB.draw === "Save" && TOOL_PRICE.draw === 0, "DT its name, its button Save, free");
  ok(isBrowserTool("draw") && isBrowserTool("keyframe") && !isBrowserTool("cutout") && !isBrowserTool("depth") && !isBrowserTool("neon") && !isBrowserTool(null), "DT Draw and Keyframe make no run: their tries are kept in the browser");
  const custom = readFileSync("src/components/studio/play/engineCustom.tsx", "utf8");
  ok(/\{ id: toolId\("neon"\)[^\n]*\n\s*\{ id: toolId\("draw"\), name: TOOL_NAME\.draw, tag: "Shapes and marks on a picture", price: "Free", icon: ToolIcon\.draw\(14\), custom: false, ready, why \}/.test(custom), "DT the Engine menu's Tools: Draw after Prompt, \"Shapes and marks on a picture\", Free, pickable in the Image Studio only");
  const U = "https://storage.ascensuslab.com/uploads/u/p.jpg";
  const box = { t: "rect", c: "#ff2d2d", s: "m", x1: 10, y1: 10, x2: 90, y2: 80 };
  const kept = readDrawDraft({ v: 1, input: { url: U, kind: "image", label: "Slide 1 of 7", from: "Trending" }, marks: [box, { t: "rect", c: "red" }, { t: "text", c: "#000000", s: "l", x: 5, y: 5, text: "Hi" }] });
  ok(kept.input?.url === U && kept.input.kind === "image" && kept.marks.length === 2 && kept.marks[0].t === "rect" && kept.marks[1].t === "text", "DT the draft read back: the picture and its good marks");
  ok(JSON.stringify(readDrawDraft({ input: { url: "nope" }, marks: [box] })) === JSON.stringify(NEW_DRAW) && JSON.stringify(readDrawDraft(null)) === JSON.stringify(NEW_DRAW), "DT no picture, no marks");
  ok(drawOn(kept, { url: U, kind: "image", label: "x", from: "y" }).marks.length === 2 && drawOn(kept, { url: U + "2", kind: "image", label: "", from: "" }).marks.length === 0 && drawOn(kept, null).input === null, "DT the same picture keeps its marks, a new one starts clean, Remove empties it");
  const good = { id: "draw:1", at: 5, url: U, from: { url: U, label: "Slide 1 of 7", from: "Trending" }, marks: 5 };
  const tries = readDrawTries([good, { ...good, id: "frame:1" }, { ...good, url: "x" }, { ...good, from: null }, "x"]);
  ok(tries.length === 1 && tries[0].marks === 5 && isDrawTry("draw:1") && !isDrawTry("frame:1"), "DT its tries read back, anything else dropped");
  ok(readDrawTries(Array.from({ length: 50 }, (_, i) => ({ ...good, id: `draw:${i}` }))).length === DRAW_TRIES_MAX && DRAW_TRIES_MAX === FRAME_TRIES_MAX, "DT 40 kept at most, as Keyframe's");
  const dp = drawPic(good, 7);
  ok(dp.url === U && dp.kind === "image" && dp.label === "Drawn" && dp.from === "Try 7" && drawPic(good, null).from === "Draw" && marksWord(1) === "1 mark" && marksWord(5) === "5 marks", "DT a drawn picture as a picture for the bar (no Frame tag)");
  const tools = readFileSync("src/components/studio/play/tools/useTools.ts", "utf8");
  const useDraw = readFileSync("src/components/studio/play/draw/useDraw.ts", "utf8");
  ok(/const FRAMES_KEY = \(k: StudioKind\) => `studio-tools:frames:v1:\$\{k\}`;/.test(tools) && readFrameTries([{ id: "frame:1", at: 1, url: U, reel: { url: U, label: "", from: "" }, time: 4, length: 8 }]).length === 1, "DT Keyframe's stored key and frames read as before");
  ok(/`studio-tools:draw:v1:\$\{k\}`/.test(useDraw) && /`studio-tools:draws:v1:\$\{k\}`/.test(useDraw) && /readKept\(DRAFT_KEY\(studio\), who\)/.test(useDraw), "DT Draw's draft and tries kept per Studio and account (CSW7), keys of its own");
  ok(/uploadFile\(await markedFile\(input\.url, marks\), \{ library: false \}\)/.test(useDraw) && /accepts: pictureAccepts\(\)/.test(useDraw) && /key === "draw"\s*\? draw\.place/.test(tools) && /if \(key === "draw"\) return void draw\.save\(\);/.test(tools), "DT Save = the marked copy at full size, uploaded (free); its place is a picture place (a reel: the frame picker)");
  const block = readFileSync("src/components/studio/play/draw/DrawBlock.tsx", "utf8");
  ok(/import MarkCanvas, \{ type Placed \} from "\.\/MarkCanvas";/.test(block) && /<MarkCanvas\b/.test(block) && /<DrawBlock draw=\{t\.draw\}/.test(readFileSync("src/components/studio/play/tools/ToolBar.tsx", "utf8")), "DT the bar is the drawing surface (moved from the removed Edit page, draw/MarkCanvas.tsx)");
  const tryView = readFileSync("src/components/studio/play/tools/ToolTry.tsx", "utf8");
  ok(["Use in Character swap", "Use as a picture", "Cut-out", "Depth map", "Make a video", "Draw on it again"].every((w) => tryView.includes(`"${w}"`)) && /t\.openTool\("draw", dp\)/.test(tryView), "DT a Draw try's Next row");
  ok(/\.\.\.tools\.frameTries, \.\.\.tools\.draw\.tries, \.\.\.tools\.edit\.tries\]/.test(page), "DT Draw's tries are numbered with the rest (ED1: and Edit's)");
}


// ── BK1 (2026-12-01, the owner: "same goes for char swap in image studio, it should also be a bulk mode for that"):
// several pictures, one run per picture (its takes = Tries), each its own size ──
{
  const bk = await import("@/lib/studio/characterSwap");
  const p1 = { ...place, url: S("s1.jpg"), label: "Slide 1/4" };
  const p2 = { ...place, url: S("s2.jpg"), label: "Slide 2/4" };
  const p3 = { ...place, url: S("s3.jpg"), label: "Slide 3/4" };
  const p4 = { ...place, url: S("s4.jpg"), label: "Slide 4/4" };
  const draftPics = [p1, { url: S("v.mp4"), kind: "video" as const, label: "", from: "" }, { ...p2, off: true as const }, p2, p3, p4];
  ok(JSON.stringify(bk.swapPlaces({ pictures: draftPics }).map((p) => p.url)) === JSON.stringify([p1.url, p2.url, p3.url, p4.url]), "K the pictures in the place: every picture in use, in order (a reel and a left-out one are not)");
  let n = 0;
  const sizes = ["1776*2368", "1536*2730", "2048*2048", "1776*2368"];
  const settings = { quality: "2K" as const, shape: "picture" as const, matches: ["body" as const], stop: false, params: {}, note: "", outfits: {}, notes: {} };
  const bodies = bk.swapPressBodies([p1, p2, p3, p4].map((p, i) => ({ place: p, size: sizes[i] })), { characterId: "c", her, tries: 2, settings }, () => `id-${++n}`);
  ok(bodies.length === 4 && JSON.stringify(bodies.map((b) => b.inputs.place)) === JSON.stringify([p1.url, p2.url, p3.url, p4.url]), `K a bulk press: one run per picture, in order (4 carousel slides = 4 runs; ${bodies.length})`);
  ok(bodies.every((b) => b.inputs.takes === 2 && b.studio.swap.tries === 2) && new Set(bodies.map((b) => b.id)).size === 4, "K each run makes Tries takes (each take its own try in the strip), each its own run id");
  ok(JSON.stringify(bodies.map((b) => b.inputs.size)) === JSON.stringify(sizes), "K the picture's shape is each picture's own: each run its own Seedream size");
  ok(bodies.every((b) => b.studio.pictures.length === 1 && b.studio.pictures[0].url === b.inputs.place), "K each run's stamp holds its ONE picture (Use again / a tap puts that one back)");
  ok(JSON.stringify(bodies[1]) === JSON.stringify(swapBody({ id: "id-2", place: p2, characterId: "c", her, size: sizes[1], tries: 2, settings: { quality: "2K", shape: "picture", match: "body" } })), "K a bulk body is the one-picture body (the same route, the same workflow)");
  ok(Math.abs(bk.bulkSwapUsd(4, 2, ["body"]) - 4 * swapPressUsd(2, "body")) < 1e-9 && usd(bk.bulkSwapUsd(4, 1, ["body"])) === "$0.28" && usd(bk.bulkSwapUsd(4, 2, ["pose"])) === "$0.48", "K the price: the press's price per picture, summed (4 × Body 1 try ≈ $0.28; 4 × Pose 2 tries ≈ $0.48)");
  n = 0;
  const both = bk.swapPressBodies([p1, p2].map((p, i) => ({ place: p, size: sizes[i] })), { characterId: "c", her, tries: 2, settings: { ...settings, matches: ["body", "pose"] } }, () => `b-${++n}`);
  ok(JSON.stringify(both.map((b) => [b.inputs.place, b.inputs.match, b.studio.settings.match, b.inputs.takes])) === JSON.stringify([[p1.url, "body", "body", 2], [p1.url, "pose", "pose", 2], [p2.url, "body", "body", 2], [p2.url, "pose", "pose", 2]]), "K MS1 both: a Body run and a Pose run per picture, each with Tries takes (2 pictures × 2 matches × 2 tries = 8)");
  ok(Math.abs(bk.bulkSwapUsd(2, 2, ["body", "pose"]) - 2 * (swapPressUsd(2, "body") + swapPressUsd(2, "pose"))) < 1e-9, "K MS1 both: the press's price sums every run");
  ok(bk.SWAP_BULK_MAX === 20 && bk.bulkFull("pictures") === "Pose control takes at most 20 pictures at once. Remove one first.", "K the cap: 20 pictures a press; over it the drop is refused with that sentence");
  ok(bk.countOf(4, "picture") === "4 pictures" && bk.generateWords(8) === "Generate 8", "K the count \"4 pictures\"; Generate 8 (4 pictures × 2 tries; GN1: never a Sending lock)");
  const pressSrc = readFileSync("src/components/studio/play/swap/useSwapPress.ts", "utf8");
  // CS3: each picture's size comes from Seedream's own Shape row (Like picture 1 = that picture's shape), as a plain model's
  ok(/sentSettings\(model\.fields, set, sizeOf\(place\.url\), undefined, "image"\)/.test(pressSrc) && /if \(!have\.has\(pic\.url\) && have\.size >= SWAP_BULK_MAX\)/.test(pressSrc), "K the press reads each picture's size (CS3: Seedream's Shape row); a drop over the cap is refused");
  ok(/id: SWAP_PLACE, order: 0, accepts: pictureAccepts\(\), put: \(p\) => void swap\.receive\(p, setPlace\), many: true, room: swap\.room/.test(page) && /\[\.\.\.d\.pictures\.filter\(\(p\) => p\.url !== pic\.url\), picUsed\(pic, true\)\]/.test(page),
    "K the picture place takes several (ST1's Put N in the bar lands them all): a drop ADDS after the others");
  const bar = readFileSync("src/components/studio/play/source/useBar.tsx", "utf8");
  // HR1 REPIN (2026-12-12, PR 364): reels where only pictures go (`framed`) take the first alone (the frame picker asks for one)
  ok(/const room = first\.place\?\.many && !framed \? first\.place\.room\?\.\(\) : undefined;/.test(bar) && /items\.slice\(0, Math\.max\(0, room\.left\)\)/.test(bar), "K Put N in the bar lands as many as the place has room for, and says the rest stayed out");
  ok(/key: `place:\$\{pic\.url\}`/.test(pics) && /Drop more \$\{what\}s/.test(pics) && /count: items\.length \? countOf\(items\.length, what\) : null/.test(pics) && /onTag: frame \? onFrame\(pic\) : null/.test(pics),
    "K the panel: a tile per picture (its Frame tag picks another frame), then \"Drop more pictures\" with the count, then her three");
  // the strip pages back (a bulk press fills the first page fast) and ?open= puts an older run in the strip
  // OP9 A2 repin: the strip's query moved into lib/studio/stripRead.ts (the server's open read runs it too)
  const runsSrc = readFileSync("src/lib/studio/stripRead.ts", "utf8");
  ok(/if \(before\) q = q\.lt\("created_at", before\);/.test(runsSrc) && /full: rows\.length === STRIP_LIMIT/.test(runsSrc) && /\{runs\.more \? \(\s*<button type="button" className="bp-try st-older" onClick=\{runs\.older\}/.test(page),
    "K the strip's Show older reads the next page before the oldest read (keyset on created_at)");
  const { tryOfRun } = await import("@/components/studio/play/useStudioRuns");
  const opened = tryOfRun("r1", "2026-11-01T10:00:00Z", { studio: { model: CHARACTER_SWAP, swap: { tries: 2 } } as never });
  ok(/setOpened\(t\.model \? t : \{ \.\.\.t, model: d\.model \}\);/.test(page) && page.includes("addTryRef.current({ ...opened, session: to, visit: visitOf(") /* OP8 D4: through a ref; OP9 A1 repin: after the sessions, into its own session */ && opened.id === "r1" && opened.at === Date.parse("2026-11-01T10:00:00Z") && opened.model === CHARACTER_SWAP,
    "K ?open=<run> puts that run in the strip as a try (its stamp's model; the opened draft's when it has none)");
}
// ── CB2 (2026-12-01, the owner: "It was supposed to be Nanobanana 2.0 dev with my specific prompts"; "after the swap, you
// put that picture in the carousel, and then in the carousel you select different positions"; "For now, just put those
// that we had before"): the Carousel engine = the Nano Banana carousel (builtin:carousel), one picture → her positions ──
{
  const cs = await import("@/lib/studio/characterSwap");
  const ce = await import("@/lib/studio/carouselEngine");
  const ct = await import("@/lib/carousel/types");
  const { tryOfRun } = await import("@/components/studio/play/useStudioRuns");
  const { customRows } = await import("@/components/studio/play/engineCustom");
  const { carouselDraftOf, withCarousel, carouselIn } = await import("@/components/studio/play/carousel/useCarousel");
  const { destOf, STRIP_GROUPS, STRIP_TABS } = await import("@/components/shell/dest");
  const { studioTargetOf, studioTargetOfRun } = await import("@/components/studio/fromRow");
  const { manualRowOf } = await import("@/components/trending/copy/DoManually");
  const { definition: carouselDef } = await import("@/lib/workflows/builtins/carousel");
  const { SETTINGS: CAROUSEL_SETTINGS } = await import("@/lib/recipes/carousel");
  const RUN = "8d2a0000-0000-4000-8000-0000000000aa";
  // the engine: its own id, NOT a Character swap any more
  ok(cs.CAROUSEL_ENGINE === "custom:carousel" && cs.isCarouselEngine(cs.CAROUSEL_ENGINE) && !cs.isCharacterSwap(cs.CAROUSEL_ENGINE) && cs.isCharacterSwap(CHARACTER_SWAP) && !cs.isCarouselEngine(CHARACTER_SWAP),
    "CB the engine: custom:carousel is the Carousel, isCharacterSwap(custom:carousel) is false again");
  const rows = customRows("image");
  // TT1 REPIN (2026-12-14, the owner: "whats testing should be lower so whats not testing is shows higher on custom
  // engines"): the finished engines first (Pose control, Describe & generate, Qwen 2.1), then the Testing ones (Carousel, Krea 2)
  ok(JSON.stringify(rows.map((r) => [r.id, r.name, r.tag, r.price, !!r.testing])) === JSON.stringify([[CHARACTER_SWAP, "Pose control", "Her, in your picture", `≈ ${usd(swapPressUsd(1))}`, false], ["custom:describe", "Describe & generate", "A new picture of her from yours", `≈ ${usd(0.009 + 0.054)}`, false],
    // Q21 REPIN (2026-12-14): Qwen 2.1 (its name, tag and price: the writer + one 80-step try)
    [QWEN21_ENGINE, QWEN21_NAME, QWEN21_WORDS.tag, `≈ ${usd(qwen21PressUsd(1))}`, false],
    ["custom:carousel", "Carousel", "Her positions from one picture", "≈ $0.028 a slide", true],
    // REPIN (12-12): K2 11414bb6 (12-06) Krea 2 (its own name, tag and price)
    [KREA2_ENGINE, KREA2_NAME, KREA2_WORDS.tag, `≈ ${usd(krea2PressUsd(1))}`, true],
    // ED2 (2026-12-21, the owner: "i want custom engine editor instead"): Edit (the Lightbox's editor) is a Custom row, id tool:edit, Free;
    // ED4 REPIN (2026-12-21, the owner: "show it at the bottom of custom engines always"): always last, after the Testing ones
    ["tool:edit", "Edit", EDIT_WORDS.tag, "Free", false]]) &&
    rows[rows.length - 1].tile === "edit" && rows.slice(0, -1).every((r) => !r.tile) &&
    customRows("video").every((r) => r.id !== "custom:carousel"),
    "CB the Engine menu's Custom: Carousel, \"Her positions from one picture\", ≈ $0.028 a slide; the Image Studio's only; TT1: Carousel and Krea 2 Testing, after the finished ones");
  // TT1: the Video Studio's Custom — Motion control first, then Dubbing + Lip-sync and Seedance creative, both Testing (the
  // Voice engine keeps its place and tag off the RealVoice gate too); the row shows the pickers' .nt tag beside the name
  const { TESTING_ENGINES, toolRows } = await import("@/components/studio/play/engineCustom");
  const vrow = (voice: boolean) => customRows("video", { voice }).map((r) => [r.id, !!r.testing, r.ready]);
  const ecSrc = readFileSync("src/components/studio/play/engineCustom.tsx", "utf8");
  ok(JSON.stringify(vrow(true)) === JSON.stringify([["custom:happywan-video", false, true], ["custom:voice-video", true, true], ["custom:seedance-creative-video", true, true]]) &&
    JSON.stringify(vrow(false)) === JSON.stringify([["custom:happywan-video", false, true], ["custom:voice-video", true, false], ["custom:seedance-creative-video", true, true]]) &&
    JSON.stringify([...TESTING_ENGINES].sort()) === JSON.stringify(["custom:carousel", "custom:krea2", "custom:seedance-creative-video", "custom:voice-video"]) &&
    /\{row\.testing \? <span className="nt">Testing<\/span> : null\}/.test(ecSrc) && toolRows().every((r) => !r.testing),
    "TT1 Testing: Carousel, Krea 2, Dubbing + Lip-sync, Seedance creative wear the .nt tag and sit after the finished engines; tools untouched");
  const pane = readFileSync("src/components/studio/play/engineCustom.tsx", "utf8");
  ok(ce.CAROUSEL_WORDS.paneLine === "Put in a picture of her: a Character swap result or one of her pictures." && /export function CarouselDetail\(\)/.test(pane) && /The reading · once/.test(pane) && /One edit per slide/.test(pane) &&
    /The Grid · one picture, cut in four/.test(pane) && /\{CAROUSEL_SLIDE_MODEL\} · 4K · 3:4/.test(pane) && /12 slides by default/.test(pane),
    "CB its pane: the picture it takes, the read once (≈ $0.004) and one Nano Banana 2 edit per slide; CB4: the Grid, one 4K picture cut in four ($0.056 a grid); 12 by default");
  // CB4 (2026-12-02, the owner: "the Carousel engine's positions are exactly Now, Big, Moment, Pro + Grid"): her pose's
  // four in CR1's order and words, then the Grid (× 1); Angle · Spot · Prop not offered; the default 4 × 2 + 1 grid = 12
  const p0 = ce.DEFAULT_PLAN_STATE;
  ok(JSON.stringify(ce.positionsOf(p0).map((x) => [x.style, x.name, x.on, x.n, x.count, x.grid])) ===
    JSON.stringify([["now", "Now", true, 2, "2", false], ["big", "Big", true, 2, "2", false], ["moment", "Moment", true, 2, "2", false], ["pro", "Pro", true, 2, "2", false], ["grid", "Grid", true, 1, "× 1", true]]) &&
    ce.positionsOf(p0)[4].meaning === "Four new views of the same place, from one 4K picture." && ce.positionsOf(p0)[4].need === null &&
    JSON.stringify(ce.planOf(p0)) === JSON.stringify(ct.DEFAULT_PLAN) && ce.gridsOf(p0) === 1 && ce.slideCountOf(p0) === 12 && ce.CAROUSEL_WORDS.reset === "Default · 4 × 2 + Grid",
    "CB4 the positions: now · big · moment · pro × 2 (on), then the Grid × 1 (on) — the plan DEFAULT_PLAN + one grid, 12 slides; \"Default · 4 × 2 + Grid\"");
  ok(JSON.stringify(ce.ENGINE_STYLES) === JSON.stringify(["now", "big", "moment", "pro"]) && ce.positionsOf(p0).every((x) => !["angle", "spot", "prop"].includes(x.style)) &&
    ce.STYLE_COPY.angle.name === "Angle" && ce.STYLE_COPY.spot.name === "Spot" && ce.STYLE_COPY.prop.name === "Prop" && ce.slideTag("angle", 1) === "Angle 1",
    "CB4 Angle, Spot and Prop are not offered (their names kept for the old runs' slides)");
  let p1 = ce.stepPlan(ce.stepPlan(p0, "pro", 1), "now", 1);
  p1 = ce.stepPlan(p1, "grid", 1);
  ok(JSON.stringify(ce.planOf(p1)) === JSON.stringify({ styles: ["now", "big", "moment", "pro"], perStyle: 2, counts: { pro: 3 } }) && ce.gridsOf(p1) === 2 && ce.slideCountOf(p1) === 17 && p1.counts.now === 2 &&
    ce.positionsOf(p1)[4].count === "× 2" && ce.slideCountOf(ce.togglePlan(p1, "grid")) === 9 && ce.gridsOf(ce.togglePlan(p1, "grid")) === 0,
    "CB the plan body: pro 3 → { styles …, perStyle 2, counts { pro: 3 } }; CB4 + a second grid → 9 + 2 × 4 = 17 slides (the Grid off → 9); now stays ≤ 2");
  const alone = CB_ALL_OFF(ce);
  ok(ce.stepPlan(p0, "big", -1).counts.big === 1 && ce.stepPlan(ce.stepPlan(p0, "big", -1), "big", -1).counts.big === 1 && ce.planOf(alone) === null && ce.slideCountOf(alone) === 4 &&
    ce.slideCountOf(ce.togglePlan(alone, "grid")) === 0 && ce.positionsOf(p0)[0].canInc === false &&
    ce.stepPlan(p0, "grid", -1).grids === 1 && ce.stepPlan(ce.stepPlan(ce.stepPlan(p0, "grid", 1), "grid", 1), "grid", 1).grids === 3 && !ce.positionsOf(ce.stepPlan(ce.stepPlan(p0, "grid", 1), "grid", 1))[4].canInc,
    "CB the counts: 1–6 (now ≤ 2), grids 1–3; every style off = no plan (the Grid alone: 4 slides; off too: none)");
  // the page keeps it under its engine id (values only), so the other engines' pictures stay
  const pic = { url: "https://storage.ascensuslab.com/u/x/her.jpg", kind: "image" as const, label: "Try 4", from: "Character swap" };
  const st = { pictures: [pic], plan: p1, face: "f-2" };
  const kept = ce.carouselSettingsOf(st);
  ok(Object.values(kept).every((v) => ["string", "number", "boolean"].includes(typeof v)) && JSON.stringify(ce.carouselStateOf(kept)) === JSON.stringify(st) &&
    JSON.stringify(ce.carouselStateOf(undefined)) === JSON.stringify(ce.emptyCarousel()) && kept.grid === true && kept.grids === 2,
    "CB the bar's state kept in the page as values (her picture, the positions, her face; CB4 the Grid and its grids) and read back the same");
  const before = ce.carouselStateOf({ styles: "now,angle,spot", now: 1, angle: 4 });
  ok(JSON.stringify(before.plan) === JSON.stringify({ on: { now: true, big: false, moment: false, pro: false }, counts: { now: 1, big: 2, moment: 2, pro: 2 }, grid: true, grids: 1, own: {} }),
    "CB4 a page kept before CB4: the scene styles dropped, the Grid at its default (on, × 1); CB5b no positions of her own");
  // her bust picture (the Grid's third): NG1 her bust-up 06, never her grey “Bust, clothes grey” extra; without it the Grid's row says so
  const extras = { assets: { extra: [{ id: "x-1", url: "https://s/x/left.png", label: "Left side" }, { id: "x-2", url: "https://s/x/bust.png", label: " bust, Clothes grey " }, { id: "x-3", url: "https://s/x/bustup.png", label: "Bust-up", slot: 6 }] } };
  ok(JSON.stringify(ce.bustOf(extras)) === JSON.stringify({ id: "x-3", url: "https://s/x/bustup.png" }) && ce.bustOf({ assets: { extra: extras.assets.extra.slice(0, 2) } }) === null && ce.bustOf({ assets: { extra: [] } }) === null && ce.bustOf(null) === null &&
    ce.positionsOf(p0, false)[4].need === "Needs her Bust-up picture (06)" && ce.positionsOf(ce.togglePlan(p0, "grid"), false)[4].need === null,
    "CB4/NG1 her bust picture: her bust-up 06 (her grey extra is never it); the Grid on without it → its row says so");
  const d0 = { ...newDraft(), pictures: [{ ...pic, url: "https://storage.ascensuslab.com/u/x/other.jpg" }] };
  const d1 = withCarousel(d0, (s) => ({ ...s, pictures: [pic] }));
  ok(carouselIn(d1).pictures[0]?.url === pic.url && d1.pictures.length === 1 && d1.pictures[0].url.endsWith("other.jpg"), "CB her picture is the Carousel's own place (the page's other pictures stay)");
  // CB7 (2026-12-16, the owner: "it should just be able to do more at once, and then each one is a separate generation"):
  // up to 20 of her pictures, one run each, each exactly the run that picture alone makes
  {
    const p2 = { url: "https://storage.ascensuslab.com/u/x/two.jpg", kind: "image" as const, label: "Try 5", from: "Saved" };
    const p3 = { url: "https://storage.ascensuslab.com/u/x/three.jpg", kind: "image" as const, label: "", from: "Trending" };
    const three = { pictures: [pic, p2, p3], plan: p1, face: "f-2" };
    const kept3 = ce.carouselSettingsOf(three);
    ok(kept.picture === pic.url && !("morePictures" in kept) && kept3.picture === pic.url && typeof kept3.morePictures === "string" &&
      JSON.stringify(ce.carouselStateOf(kept3)) === JSON.stringify(three) && Object.values(kept3).every((v) => ["string", "number", "boolean"].includes(typeof v)),
      "CB7 several pictures kept in the page: the first in today's keys, the rest in morePictures (one picture = today's keys only), read back the same");
    const messy = ce.carouselStateOf({ ...kept3, morePictures: JSON.stringify([{ url: pic.url }, { url: "javascript:x" }, { url: p2.url, label: "Try 5", from: "Saved" }, { url: p2.url }, 7]) });
    ok(JSON.stringify(messy.pictures.map((x) => x.url)) === JSON.stringify([pic.url, p2.url]) && ce.carouselStateOf({ morePictures: JSON.stringify([{ url: p2.url }]) }).pictures.length === 0 &&
      ce.carouselStateOf({ ...kept3, morePictures: "not json" }).pictures.length === 1,
      "CB7 the page's pictures read safely: twice the same once, a bad url dropped, no first picture = none, bad JSON = the first alone");
    const many = Array.from({ length: 20 }, (_, i) => ({ url: `https://storage.ascensuslab.com/u/x/${i}.jpg`, kind: "image" as const, label: "", from: "" }));
    ok(ce.CAROUSEL_MAX === 20 && JSON.stringify(ce.withPicture([pic], p2)) === JSON.stringify([pic, p2]) && JSON.stringify(ce.withPicture([pic, p2], { ...p2, label: "again" })) === JSON.stringify([pic, p2]) &&
      ce.withPicture(many, p2) === null && ce.withPicture(many, many[3])?.length === 20 &&
      ce.carouselStateOf(ce.carouselSettingsOf({ pictures: [...many, p2], plan: p1, face: null })).pictures.length === 20,
      "CB7 a drop ADDS after the others; one already in stays where it is; at 20 a new one is refused (none past 20 kept)");
    let n = 0;
    const base = { characterId: "c-1", faceAssetId: "f-2", plan: ce.planOf(p1)!, grids: 1, bust: "x-3" };
    const bodies = ce.carouselPressBodies([pic, p2, p3], base, () => `run-${++n}`);
    ok(bodies.length === 3 && bodies.every((b, i) => JSON.stringify(b) === JSON.stringify(ce.carouselRunBody({ ...base, picture: [pic, p2, p3][i] }, `run-${i + 1}`))) &&
      bodies.map((b) => b.body.inputs.photo).join() === [pic.url, p2.url, p3.url].join() && ce.carouselPressBodies([pic], base, () => "one")[0].body.id === "one",
      "CB7 one press with 3 pictures = 3 runs of builtin:carousel, in order, each exactly its picture's own run (its own id)");
    const sv = ce.carouselSentView({ photo: pic.url, face: "u2", bust: null, slides: 8, grids: 0, names: { reader: "Gemini 3.8 Flash", slides: "Nano Banana 2", grid: "Nano Banana 2", slideQuality: "1K", gridQuality: "4K" }, pictures: 3 });
    ok(ce.CAROUSEL_WORDS.bulkCount(1, 12) === "12 slides" && ce.CAROUSEL_WORDS.bulkCount(4, 12) === "4 carousels · 48 slides" && ce.CAROUSEL_WORDS.countEach(12, 4) === "12 slides each" &&
      ce.CAROUSEL_WORDS.countEach(12, 1) === "12 slides" && ce.CAROUSEL_WORDS.moreCount(4) === "4 of 20" && sv.refs[0].label === "Her picture · 1 of 3, one carousel each" &&
      ce.carouselSentView({ photo: pic.url, face: null, bust: null, slides: 8, grids: 0, names: { reader: "G", slides: "N", grid: "N", slideQuality: "1K", gridQuality: "4K" } }).refs[0].label === "Her picture",
      "CB7 the words: the foot's \"4 carousels · 48 slides\", the Positions' \"12 slides each\", the add place's \"4 of 20\", the Inputs popup's first picture");
  }
  // blocked words
  ok(ce.carouselBlocked({ characterId: null, picture: pic, face: "f", slides: 8 }) === "Pick her first" && ce.carouselBlocked({ characterId: "c", picture: null, face: "f", slides: 8 }) === "Put her picture in first" &&
    ce.carouselBlocked({ characterId: "c", picture: pic, face: null, slides: 8 }) === "She has no face picture: add one on her page" && ce.carouselBlocked({ characterId: "c", picture: pic, face: "f", slides: 0 }) === "Pick at least one position" &&
    ce.carouselBlocked({ characterId: "c", picture: pic, face: "f", slides: 8 }) === null &&
    ce.carouselBlocked({ characterId: "c", picture: pic, face: "f", slides: 12, grids: 1, bust: null }) === "The Grid needs her Bust-up picture (06): add it on her page, or turn the Grid off" &&
    ce.carouselBlocked({ characterId: "c", picture: pic, face: "f", slides: 12, grids: 1, bust: "x-2" }) === null && ce.carouselBlocked({ characterId: "c", picture: pic, face: "f", slides: 8, grids: 0, bust: null }) === null,
    "CB Generate blocked, with its words: no her, no picture, no face, no position; CB4 a grid without her bust picture");
  // the price: the dry run's rate, else $0.028 a slide + the read ≈ $0.004
  ok(Math.abs(ce.carouselPriceOf({ n: 8 }).usd - (8 * 0.028 + 0.004)) < 1e-9 && usd(ce.carouselPriceOf({ n: 8 }).usd) === "$0.23" && Math.abs(ce.carouselPriceOf({ n: 8, rate: 0.03 }).usd - 0.244) < 1e-9 &&
    ce.slideRateFromEstimate({ steps: [{ key: "read", usd: 0.004 }, { key: "edit", kind: "model", usd: 0.224 }] }, 8) === 0.028,
    "CB the price: 8 slides ≈ $0.23 (8 × $0.028 + the read); the dry run's per-slide rate when it answers");
  const pd = ce.carouselPriceOf({ n: 8, grids: 1 });
  const est = { steps: [{ key: "read", usd: 0.004 }, { key: "edit", kind: "model", usd: 0.224 }, { key: "gridRead", usd: 0.004 }, { key: "grid", kind: "model", usd: 0.112 }] };
  ok(Math.abs(pd.usd - (8 * 0.028 + 0.004 + 0.056 + 0.004)) < 1e-9 && usd(pd.usd) === "$0.29" && pd.gridRate === 0.056 &&
    pd.tip === "8 slides × $0.028 on your Atlas key, plus the read ≈ $0.004 (Gemini 3.8 Flash); 1 grid × $0.056 at 4K (four slides each), plus its read ≈ $0.004" &&
    Math.abs(ce.carouselPriceOf({ n: 0, grids: 2 }).usd - (2 * 0.056 + 0.004)) < 1e-9 && ce.gridRateFromEstimate(est, 2) === 0.056 && ce.slideRateFromEstimate(est, 8) === 0.028 &&
    Math.abs(ce.carouselPriceOf({ n: 8, grids: 1, gridRate: 0.06 }).usd - (0.228 + 0.064)) < 1e-9,
    "CB4 the price: the default 8 + 1 grid ≈ $0.29 (+ $0.056 at 4K + its read); the Grid alone, 2 grids ≈ $0.12 (no slides' read); the dry run's grid rate when it answers");
  // the face: ★ first, the chosen one when still hers
  const faces = [{ id: "f-1", url: "u1", is_default: false, sort: 0 }, { id: "f-2", url: "u2", is_default: true, sort: 1 }];
  ok(ce.faceIdOf(faces, null) === "f-2" && ce.faceIdOf(faces, "f-1") === "f-1" && ce.faceIdOf(faces, "gone") === "f-2" && ce.faceIdOf([], null) === null && ce.faceThumbsOf(faces, null)[0].id === "f-2",
    "CB her face: her ★ default unless another of hers is picked; ★ first");
  // the press: ONE builtin:carousel run, CR1's four inputs, the Studio's stamp
  const plan1 = ce.planOf(p1)!;
  const { ref, body } = ce.carouselRunBody({ picture: pic, characterId: "c-1", faceAssetId: "f-2", plan: plan1 }, RUN);
  ok(ref === "builtin:carousel" && JSON.stringify(body.inputs) === JSON.stringify({ photo: pic.url, characterId: "c-1", faceAssetId: "f-2", plan: plan1 }) && body.characterId === "c-1" && body.id === RUN && body.note === "Studio · Carousel",
    "CB a press (no grid): ONE run of builtin:carousel with CR1's four inputs { photo, characterId, faceAssetId, plan }");
  ok(JSON.stringify(body.studio) === JSON.stringify({ v: 1, model: "custom:carousel", prompt: "", pictures: [pic], settings: { plan: plan1 }, characterId: "c-1", template: null, edited: false }) && !("swap" in body.studio),
    "CB the stamp: params.studio { model custom:carousel, the picture, settings { plan } } — no swap part");
  const g2 = ce.carouselRunBody({ picture: pic, characterId: "c-1", faceAssetId: "f-2", plan: plan1, grids: 2, bust: "x-2" }, RUN);
  const g0 = ce.carouselRunBody({ picture: pic, characterId: "c-1", faceAssetId: "f-2", plan: null, grids: 1, bust: "x-2" }, RUN);
  ok(JSON.stringify(g2.body.inputs) === JSON.stringify({ photo: pic.url, characterId: "c-1", faceAssetId: "f-2", plan: plan1, grid: 2, bust: "x-2" }) &&
    JSON.stringify((g2.body.studio as Record<string, unknown>).settings) === JSON.stringify({ plan: plan1, grid: 2 }) &&
    JSON.stringify(g0.body.inputs) === JSON.stringify({ photo: pic.url, characterId: "c-1", faceAssetId: "f-2", plan: { styles: [], perStyle: 2 }, grid: 1, bust: "x-2" }) &&
    carouselDef.inputs.find((i) => i.key === "grid")?.default === 0,
    "CB4 a press with grids: + { grid: n, bust: her bust extra's id } (settings.grid too); the Grid alone sends a plan with no style (the slides' steps skipped); the workflow's grid defaults to 0");
  ok(CAROUSEL_SETTINGS.slideModel === "google/nano-banana-2/edit-developer" && CAROUSEL_SETTINGS.resolution === "1k" && CAROUSEL_SETTINGS.aspectRatio === "3:4" &&
    carouselDef.steps.find((s) => s.key === "edit")?.with?.model === "google/nano-banana-2/edit-developer",
    "CB the recipe and the outline untouched: Nano Banana 2 edit-developer, 1k, 3:4");
  const route = readFileSync("src/app/api/workflows/_lib/handlers.ts", "utf8");
  ok(/const meta: RunStartMeta = \{ source: "studio", \.\.\.\(isObj\(stCtx\) \? \{ studio: stCtx \} : \{\}\) \};\n    return startRun\(d, user, admin, \{ body, ref, find: \(\) => findWorkflow\(d, admin, user\.id, ref\), meta \}\);/.test(route),
    "CB the existing run route keeps the Studio's page (params.studio) — no new route");
  // the stamp read back: a Carousel try; a CB1 run (custom:carousel WITH a swap part) is a Character swap try
  ok(ce.isCarouselRun(body.studio) && !ce.isCarouselRun({ model: "custom:carousel", swap: { tries: 1 } }) && !ce.isCarouselRun({ model: CHARACTER_SWAP }) && !ce.isCarouselRun(null),
    "CB isCarouselRun: the Carousel's model with no swap part");
  const tNew = tryOfRun(RUN, "2026-12-01T23:30:00Z", { studio: body.studio as never });
  const cb1 = { v: 1, model: "custom:carousel", prompt: "", pictures: [pic], settings: {}, characterId: "c", template: null, edited: false, swap: { tries: 2 }, carousel: { set: RUN, slide: 2, of: 3 } };
  const tOld = tryOfRun("r-cb1", "2026-12-01T15:40:00Z", { studio: cb1 as never });
  ok(tNew.model === "custom:carousel" && tNew.takes === undefined && tOld.model === CHARACTER_SWAP && tOld.takes === 2 && !("set" in tOld),
    "CB a Carousel run is ONE try; a CB1 run (swap-stamped) reads as a Character swap try with its takes");
  // a run back in the bar (Again, a tap, ?open=, History's Open in Studio)
  const back = carouselDraftOf(newDraft(), { inputs: body.inputs, studio: body.studio });
  ok(!!back && back.model === "custom:carousel" && back.characterId === "c-1" && JSON.stringify(carouselIn(back)) === JSON.stringify({ pictures: [{ ...pic }], plan: { ...p1, grid: false, grids: 1 }, face: "f-2" }) &&
    carouselDraftOf(newDraft(), { inputs: { photo: "" } }) === null,
    "CB Again: the same picture, positions and face back in the bar, on the Carousel engine (CB4: a run with no grid → the Grid off)");
  const unstamped = carouselDraftOf(newDraft(), { inputs: { photo: pic.url, characterId: "c-9", plan: { styles: ["pro"], perStyle: 4 } } });
  ok(!!unstamped && carouselIn(unstamped).plan.on.pro && !carouselIn(unstamped).plan.on.now && carouselIn(unstamped).plan.counts.pro === 4 && carouselIn(unstamped).pictures[0]?.label === "From the run" &&
    !carouselIn(unstamped).plan.grid,
    "CB an older carousel run (no stamp) opens too: its picture and plan from its inputs (CB4: no grid in it → the Grid off)");
  const backG = carouselDraftOf(newDraft(), { inputs: g2.body.inputs, studio: g2.body.studio });
  const backAlone = carouselDraftOf(newDraft(), { inputs: g0.body.inputs, studio: g0.body.studio });
  const backScene = carouselDraftOf(newDraft(), { inputs: { photo: pic.url, characterId: "c-9", plan: { styles: ["pro", "angle", "prop"], perStyle: 3 } } });
  ok(!!backG && JSON.stringify(carouselIn(backG).plan) === JSON.stringify(p1) && !!backAlone && JSON.stringify(carouselIn(backAlone).plan.on) === JSON.stringify({ now: false, big: false, moment: false, pro: false }) &&
    carouselIn(backAlone).plan.grid && carouselIn(backAlone).plan.grids === 1 && !!backScene && JSON.stringify(carouselIn(backScene).plan.on) === JSON.stringify({ now: false, big: false, moment: false, pro: true }) &&
    carouselIn(backScene).plan.counts.pro === 3,
    "CB4 Again: a run with grids → the Grid × n back; the Grid alone → no style on; an older run with Angle / Prop → only her pose's positions back");
  // the run read back: slides in plan order, each tagged by its position; states
  const plannedSlides = [{ style: "now", n: 1, sentence: "s1" }, { style: "pro", n: 2, sentence: "s2" }, { style: "angle", n: 1, sentence: "s3" }];
  const view = {
    status: "running", inputs: body.inputs, error: null,
    steps: [
      { key: "read", status: "done", mapIndex: null }, { key: "plan", status: "done", mapIndex: null, outputs: { slides: plannedSlides } },
      { key: "edit", status: "done", mapIndex: 2, outputs: { image: "https://s/x/c.PNG?v=1" } }, { key: "edit", status: "running", mapIndex: 1 },
      { key: "edit", status: "failed", mapIndex: 0, error: "content policy: declined" },
    ],
  };
  const rv = ce.carouselRunOf(view);
  ok(JSON.stringify(rv.slides.map((s) => [s.tag, s.state, s.url])) === JSON.stringify([["Now 1", "declined", null], ["Pro 2", "making", null], ["Angle 1", "made", "https://s/x/c.PNG?v=1"]]) && rv.made === 1 && rv.status === "running" && rv.read === "done",
    "CB the slides in plan order (the plan step, the edit map by mapIndex), tagged \"Now 1\" · \"Pro 2\"; made / making / declined");
  const early = ce.carouselRunOf({ status: "running", inputs: body.inputs, steps: [{ key: "read", status: "running", mapIndex: null }] });
  ok(early.slides.length === 9 && early.slides.every((s) => s.state === "waiting") && early.read === "reading" && early.slides[8].tag === "Pro 3",
    "CB before the plan step: the plan's slots, waiting, in order");
  // CB4: the grids' slides after the styles' — "Grid 1 · 1/4" …, made from the split's urls (in panel order), their sentences
  // the grid reading's shots; before the split: the grid's map item (making), the branch's first words (failed)
  const shots = ["a one", "a two", "a three", "a four"];
  const cut = ["https://s/x/g-1-1.png", "https://s/x/g-1-2.png", "https://s/x/g-1-3.png", "https://s/x/g-1-4.png", null, null, null, null];
  const gView = (grid: unknown[], split: Record<string, unknown> | null, more: Record<string, unknown>[] = [], status = "done") => ce.carouselRunOf({
    status, inputs: g2.body.inputs, error: null,
    steps: [
      { key: "read", status: "done", mapIndex: null }, { key: "plan", status: "done", mapIndex: null, outputs: { slides: [{ style: "now", n: 1, sentence: "s1" }] } },
      { key: "edit", status: "done", mapIndex: 0, outputs: { image: "https://s/x/n1.png" } },
      { key: "gridPlan", status: "done", mapIndex: null, outputs: { reading: { shots }, prompt: "p", grids: [] } }, ...more,
      ...(grid as Record<string, unknown>[]), ...(split ? [{ key: "split", mapIndex: null, ...split }] : []),
    ],
  });
  const gDone = gView([{ key: "grid", status: "done", mapIndex: 0, outputs: { image: "https://s/x/grid1.png" } }, { key: "grid", status: "failed", mapIndex: 1, error: "content policy: declined" }],
    { status: "done", outputs: { urls: cut } });
  ok(JSON.stringify(gDone.slides.map((s) => [s.tag, s.state, s.url, s.sentence])) === JSON.stringify([
    ["Now 1", "made", "https://s/x/n1.png", "s1"],
    ["Grid 1 · 1/4", "made", cut[0], "a one"], ["Grid 1 · 2/4", "made", cut[1], "a two"], ["Grid 1 · 3/4", "made", cut[2], "a three"], ["Grid 1 · 4/4", "made", cut[3], "a four"],
    ["Grid 2 · 1/4", "declined", null, "a one"], ["Grid 2 · 2/4", "declined", null, "a two"], ["Grid 2 · 3/4", "declined", null, "a three"], ["Grid 2 · 4/4", "declined", null, "a four"],
  ]) && gDone.made === 5 && gDone.grids === 2 && gDone.slides[1].grid?.n === 1 && gDone.slides[8].grid?.panel === 4,
    "CB4 the run read back: each grid's four slides after the styles', \"Grid 1 · 1/4\" … in panel order, the split's files, the reading's shots as sentences; a declined grid's four declined");
  const gMaking = gView([{ key: "grid", status: "running", mapIndex: 0 }], null, [], "running");
  const gCut = gView([{ key: "grid", status: "done", mapIndex: 0, outputs: { image: "https://s/x/grid1.png" } }], { status: "running" }, [], "running");
  const gNoBust = gView([], null, [{ key: "gridReading", status: "skipped", mapIndex: null, error: "The grid needs her “Bust, clothes grey” picture: add it to her extras on her page." }]);
  ok(gMaking.slides.slice(1).every((s) => s.state === s.state) && gMaking.slides[1].state === "making" && gMaking.slides[5].state === "waiting" && ce.slideWords(gMaking.slides[1], gMaking.read) === "Nano Banana 2 is making its 4K grid" &&
    gCut.slides[1].state === "making" && gNoBust.slides[1].state === "failed" && /^Not made: The grid needs her “Bust, clothes grey” picture/.test(ce.slideWords(gNoBust.slides[1], gNoBust.read)) && gNoBust.slides[0].state === "made",
    "CB4 a grid being made or cut → its slides making (\"Nano Banana 2 is making its 4K grid\"); the branch refused (no bust) → its slides not made, with the words; the styles' slides stay");
  const gAlone = ce.carouselRunOf({ status: "running", inputs: g0.body.inputs, steps: [{ key: "read", status: "skipped", mapIndex: null }, { key: "gridRead", status: "running", mapIndex: null }] });
  ok(gAlone.plan === null && gAlone.slides.length === 4 && gAlone.read === "reading" && gAlone.slides.every((s) => s.state === "waiting" && s.grid?.reading) &&
    ce.slideWords(gAlone.slides[0], gAlone.read) === "Gemini 3.8 Flash is reading the picture for the grid",
    "CB4 the Grid alone: its reading is the run's (reading), four slides waiting");
  ok(JSON.stringify(ce.carouselZipFiles("https://s/x/her.JPG", gDone.slides).map((f) => f.name)) === JSON.stringify(["00-original.jpg", "slide-01.png", "slide-02.png", "slide-03.png", "slide-04.png", "slide-05.png"]),
    "CB4 the zip: the grids' slides after the styles', numbered on (slide-02 … slide-05), the cut PNGs as stored");
  // the zip: her picture first, then the made slides in plan order (the original files)
  ok(JSON.stringify(ce.carouselZipFiles("https://s/x/her.JPG", [{ state: "made", url: "https://s/x/a.jpg" }, { state: "failed", url: null }, { state: "made", url: "https://s/x/c.PNG?v=1" }])) ===
    JSON.stringify([{ url: "https://s/x/her.JPG", name: "00-original.jpg" }, { url: "https://s/x/a.jpg", name: "slide-01.jpg" }, { url: "https://s/x/c.PNG?v=1", name: "slide-02.png" }]),
    "CB Download carousel: 00-original, slide-01.jpg, slide-02.png — in plan order, each file's own extension (never re-encoded)");
  const tryC = readFileSync("src/components/studio/play/carousel/CarouselTry.tsx", "utf8");
  // PS1 repin (2026-12-17): a Carousel try is one slide (every slide its own tile) — its Download is that slide's file as
  // stored; the session's Select still zips several (StudioPlay downloadFiles)
  ok(/<DownloadButton url=\{url\} \/>/.test(tryC) && !/zipFiles/.test(tryC), "CB / PS1 the try's Download = its slide's file as stored (no zip of its own; Select's zips several)");
  // the hand-offs: a Trending carousel → Character swap (swap first); /studio/carousel → 307
  const own = (u: string) => u.startsWith("https://storage.ascensuslab.com/");
  ok(ce.swapCarouselHref("-100:77", "c-elena") === "/studio?engine=character-swap&carousel=-100%3A77&for=c-elena&kind=image" && ce.swapCarouselHref("-100:77#3") === "/studio?engine=character-swap&carousel=-100%3A77&kind=image" &&
    ce.handedCarousel("-100:77#2") === "-100:77" && ce.handedCarousel("bad id!") === null,
    "CB a Trending carousel's \"make it with her\" → Character swap with the post's slides in order (swap first)");
  ok(manualRowOf({ kind: "photo", id: "-100:77", index: 1 }, { id: "c-elena", name: "Elena" }).href === "/studio?engine=character-swap&carousel=-100%3A77&for=c-elena&kind=image",
    "CB Trending's Do manually on a post: the Character swap hand-off");
  ok(ce.carouselRedirectOf({ photo: "trending:-100:77#2", for: "4f7c1e2a-0000-4000-8000-000000000001" }, own) === "/studio?engine=character-swap&carousel=-100%3A77&for=4f7c1e2a-0000-4000-8000-000000000001&kind=image" &&
    ce.carouselRedirectOf({ photo: `upload:${encodeURIComponent(pic.url)}` }, own) === `/studio?engine=carousel&photo=${encodeURIComponent(pic.url)}&kind=image` &&
    ce.carouselRedirectOf({ photo: "upload:https://evil.example/x.jpg" }, own) === "/studio?engine=carousel&kind=image" &&
    ce.carouselRedirectOf({ photo: "history:abc" }, own) === "/studio?engine=carousel&kind=image" && ce.carouselRedirectOf({}, own) === "/studio?engine=carousel&kind=image",
    "CB /studio/carousel → 307: a Trending post → Character swap's hand-off; our own upload → the Carousel's place; anything else → the Carousel engine");
  const redirectSrc = readFileSync("src/app/(app)/studio/carousel/page.tsx", "utf8");
  ok(/redirect\(carouselRedirectOf\(await searchParams, isOwnStorageUrl\)\);/.test(redirectSrc) && !/CarouselMode/.test(redirectSrc), "CB the page is the redirect only");
  const copied = ce.slidesOfCopy([{ url: "u1", kind: "image" }, { url: "v", kind: "video" }, { url: "u2", kind: "image" }, { url: "", kind: "image" }], 20);
  ok(JSON.stringify(copied.pics.map((p) => [p.url, p.label])) === JSON.stringify([["u1", "Slide 1/2"], ["u2", "Slide 2/2"]]) && copied.left === 0 &&
    ce.slidesOfCopy(Array.from({ length: 22 }, (_, i) => ({ url: `u${i}`, kind: "image" })), 20).left === 2,
    "CB a post brought over for Character swap: its pictures in order (videos left out), at most 20 (the rest counted)");
  // the page's seams
  const pageC = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  // REPIN (12-12): the ?engine= chain goes on after Describe (K2 11414bb6 krea2, VE1 77003bec voice, SC1 05e0ed9e
  // seedance-creative) — carousel still picks the Carousel, and the chain still ends in null
  ok(/eng === "carousel" \? CAROUSEL_ENGINE : eng === "describe" \? DESCRIBE_ENGINE : (?:eng === "[a-z0-9-]+" \? [A-Z0-9_]+_ENGINE : )*null;/.test(pageC) && /carouselId = engine === CHARACTER_SWAP \? handedCarousel\(q\.get\("carousel"\)\) : null;/.test(pageC) &&
    /if \(!wantCarousel \|\| !swapOn\) return;/.test(pageC) && /model: CHARACTER_SWAP, pictures: pics\.map\(\(p\) => picUsed\(p, true\)\)/.test(pageC),
    "CB the unified Studio: ?engine=carousel picks it; ?engine=character-swap&carousel= copies the post into Character swap's place in order");
  // HC1 REPIN (2026-12-16): the engines' presses are one path (the character check first) — the Carousel still presses its own
  ok(/: carouselOn \? carousel : /.test(pageC) && /if \(!engine\.blocked\) \{\s*if \(!\(await herCheckOk\(\)\)\) return;\s*side\.showOutput\(\);\s*\}\s*return void engine\.generate\(\);/.test(pageC) &&
    !/onUseInCarousel|toCarousel\(|Make a video with Wan 3\.0 Prime/.test(pageC) &&
    /v\.workflow\.slug === "carousel" \|\| isCarouselRun\(v\.studio\)/.test(pageC),
    "CB the page: Generate runs the Carousel's press; no Next row on a picture try (the owner 12-02: \"nobody will use this\"); ?open= of a carousel run");
  const pressS = readFileSync("src/components/studio/play/swap/useSwapPress.ts", "utf8");
  ok(!/carouselPressBodies|CAROUSEL_ENGINE/.test(pressS) && /const kept = readSwapSettings\(draft\?\.settings\[CHARACTER_SWAP\]\);\s*\/\/[^\n]*\n\s*const settings = \{ \.\.\.kept, matches: \[swapControlOf\(kept\.matches\)\], stop: false \};/.test(pressS), "CB CB1's swap-per-slide press is gone from Character swap");
  // the top bar, History / the lightbox
  ok(!STRIP_TABS.some((t) => t.href === "/studio/carousel") && JSON.stringify(STRIP_GROUPS.map((g) => g.label)) === JSON.stringify(["Trending Hub", "Studio", "Media", "Playground", "Tutorials"]) && destOf("/studio/carousel") === "studio",
    // TU3 REPIN (2026-12-15): Tutorials is the fifth top tab, after the Playground
    "CB the top bar: Trending Hub · Studio · Media · Playground · Tutorials; /studio/carousel lights Studio");
  const byRun = studioTargetOfRun({ id: RUN, slug: "builtin:carousel", batch: false });
  const byRow = studioTargetOf({ id: "8d2a0000-0000-4000-8000-0000000000ab", params: { workflow: { runId: RUN } } } as never, { workflowRef: "builtin:carousel" });
  ok(byRun?.href === `/studio?open=${RUN}&kind=image` && byRow?.href === `/studio?open=${RUN}&kind=image` && byRun?.label === "Open in Studio",
    "CB History / the lightbox: a builtin:carousel run or slide opens the Image Studio's Carousel (?open=<run>)");
}
// ── CB5a (2026-12-02, the owner: "I can't see the process, can't know what the reference was even used, if it was used
// correctly"): a Carousel try's steps read from the run as stored; one prompt changed and made again ──
{
  const cs = await import("@/lib/studio/carouselSteps");
  const { carouselRunOf } = await import("@/lib/studio/carouselEngine");
  const { triesOfRows } = await import("@/components/studio/play/useStudioRuns");
  const { isCarouselRun } = await import("@/lib/studio/carouselEngine");
  const RUN = "0000a0a0-0000-4000-8000-0000000000cc";
  const PHOTO = "https://storage.ascensuslab.com/u/her.jpg", FACE = "https://storage.ascensuslab.com/u/face.jpg", BUST = "https://storage.ascensuslab.com/u/bust.jpg";
  const PLAN = { styles: ["now", "big"], perStyle: 2 };
  const st = (key: string, status: string, o: Record<string, unknown> = {}) => ({ key, kind: "x", title: key, status, attempt: 1, mapIndex: null, usd: 0, error: null, inputs: null, outputs: null, ...o });
  const ASKED = "You prepare an AI image edit. … (the reading prompt as built)";
  const ANSWER = { shot: "mirror selfie", face_visible: "partial", face_notes: "phone covers her chin", holding: "phone in right hand", framing: "head to knees", keep: ["white tank top", "hair over the left shoulder"],
    left_panel: "her free hand moves to her hair", right_panel: "head tilts left", reveal_left: null, reveal_right: null, poses: { big: ["She turns to the window.", "Both hands in her hair."] } };
  const slideCall = (i: number) => ({ model: "google/nano-banana-2/edit-developer", prompt: `PROMPT ${i}`, images: [PHOTO, FACE], resolution: "1k", aspect_ratio: "3:4" });
  const poseView = {
    id: RUN, status: "done", error: null, inputs: { photo: PHOTO, characterId: "c1", faceAssetId: "f1", plan: PLAN },
    steps: [
      st("who", "done", { outputs: { job: { characters: [{ face: { url: FACE } }] } } }),
      st("reading", "done", { outputs: { text: ASKED, parts: [{ text: ASKED }, { file: PHOTO, kind: "image", image: { edge: 1536 } }] } }),
      st("read", "done", { inputs: { parts: [{ text: ASKED }, { file: PHOTO, kind: "image", image: { edge: 1536 } }] }, outputs: { json: ANSWER, usd: 0.0041 } }),
      st("plan", "done", { outputs: { slides: [0, 1, 2, 3].map((i) => ({ style: i < 2 ? "now" : "big", n: (i % 2) + 1, sentence: `S${i}`, prompt: `PLANNED ${i}`, images: [PHOTO, FACE] })) } }),
      st("edit", "done"),
      ...[0, 1, 2, 3].map((i) => st("edit", i === 3 ? "failed" : "done", { mapIndex: i, usd: 0.028, inputs: i === 3 ? null : slideCall(i), outputs: i === 3 ? null : { image: `https://storage.ascensuslab.com/u/s${i}.jpg` }, error: i === 3 ? "content policy: declined" : null })),
    ],
  };
  const v = cs.carouselStepsOf(poseView);
  ok(JSON.stringify(v.steps.map((s) => s.name)) === JSON.stringify(["To reproduce", "Meta prompt", "Prompts", "Slides"]), "CB5a a pose-only run: To reproduce · Meta prompt · Prompts · Slides");
  ok(v.steps[1].line === "Gemini 3.8 Flash · $0.004" && v.steps[3].line === "Nano Banana 2 · 3/4 · 1K · $0.11" && v.steps[2].line === "4 · one per slide · free",
    `CB5a the rows' lines: the model, the count, the price from the rows (${v.steps.map((s) => s.line).join(" | ")})`);
  ok(v.read?.asked === ASKED && JSON.stringify(v.read?.pics) === JSON.stringify([{ url: PHOTO, label: "Her picture" }]), "CB5a Meta prompt: the words and the picture Gemini was sent, read from the step's parts");
  ok(v.slides[0].prompt === "PROMPT 0" && JSON.stringify(v.slides[0].pics.map((p) => p.label)) === JSON.stringify(["Her picture", "Her face"]) && v.slides[3].prompt === "PLANNED 3",
    "CB5a a slide's prompt and pictures: the edit's own inputs (as sent), else the plan's (not sent yet / not claimed)");
  const words = cs.slidesReadingWords(ANSWER as never, PLAN.styles);
  ok(JSON.stringify(words?.facts.map((f) => f.k)) === JSON.stringify(["The shot", "Framing", "Her face", "She holds"]) && words?.facts[2].v === "Shows partly — phone covers her chin"
    && JSON.stringify(words?.keep) === JSON.stringify(ANSWER.keep) && JSON.stringify(words?.lines.map((l) => l.tag)) === JSON.stringify(["Now 1", "Now 2", "Big 1", "Big 2"]),
    "CB5a Gemini's answer in plain words: the shot, the framing, her face, what she holds, what must stay, per position its sentence");
  ok(JSON.stringify(cs.slidesReadingWords(ANSWER as never, ["big"])?.lines.map((l) => l.tag)) === JSON.stringify(["Big 1", "Big 2"]), "CB5a Now's two panels only when Now is in the plan");

  // a grid run: the grid's branch, her bust among the grid's pictures
  const GA = { shot: "photo taken by someone else", place: "bedroom", framing: "three-quarter body", keep: ["white tank top"], shots: ["a", "b", "c", "d"] };
  const gridView = {
    ...poseView, inputs: { ...poseView.inputs, grid: 1, bust: "b1" },
    steps: [
      ...poseView.steps,
      st("gridRefs", "done", { outputs: { extras: [{ url: BUST, label: "Bust, clothes grey" }] } }),
      st("gridReading", "done", { outputs: { text: "READER", parts: [{ text: "READER" }, { file: PHOTO, kind: "image" }], images: [PHOTO, FACE, BUST] } }),
      st("gridRead", "done", { inputs: { parts: [{ text: "READER" }, { file: PHOTO, kind: "image" }] }, outputs: { json: GA, usd: 0.004 } }),
      st("gridPlan", "done", { outputs: { prompt: "GRID PROMPT", reading: GA, grids: [{ n: 1, prompt: "GRID PROMPT", images: [PHOTO, FACE, BUST] }] } }),
      st("grid", "done"),
      st("grid", "done", { mapIndex: 0, usd: 0.056, inputs: { model: "google/nano-banana-2/edit-developer", prompt: "GRID PROMPT", images: [PHOTO, FACE, BUST], resolution: "4k" }, outputs: { image: "https://storage.ascensuslab.com/u/grid.png" } }),
      st("split", "done", { outputs: { urls: [1, 2, 3, 4].map((k) => `https://storage.ascensuslab.com/u/cut-${k}.png`) } }),
    ],
  };
  const g = cs.carouselStepsOf(gridView);
  ok(JSON.stringify(g.steps.map((s) => s.name)) === JSON.stringify(["To reproduce", "Meta prompt", "Prompts", "Slides", "Grid meta prompt", "Grid", "Cut into 4"]),
    "CB5a a grid run: + Grid meta prompt · Grid · Cut into 4");
  ok(JSON.stringify(g.grids[0].pics) === JSON.stringify([{ url: PHOTO, label: "Her picture" }, { url: FACE, label: "Her face" }, { url: BUST, label: "Her bust · grey" }]) && g.grids[0].prompt === "GRID PROMPT"
    && g.steps[5].line === "Nano Banana 2 · 4K · $0.056" && g.steps[6].line === "4 slides · free" && g.cut.length === 4,
    "CB5a the Grid's call: her picture, her face and her bust · grey, in the order sent; its prompt as sent; 4K; the cut");
  ok(JSON.stringify(cs.gridReadingWords(GA as never)?.lines.map((l) => l.tag)) === JSON.stringify(["Top left", "Top right", "Bottom left", "Bottom right"]), "CB5a the grid's reading: the four shots by panel");
  const alone = cs.carouselStepsOf({ ...gridView, inputs: { ...gridView.inputs, plan: { styles: [], perStyle: 2 } } });
  ok(JSON.stringify(alone.steps.map((s) => s.key)) === JSON.stringify(["source", "gridRead", "grid", "split"]), "CB5a the Grid alone: no slides' steps");
  const noBust = cs.carouselStepsOf({ ...gridView, steps: [...poseView.steps, st("gridRefs", "done"), st("gridReading", "skipped", { error: "The grid needs her “Bust, clothes grey” picture: add it to her extras on her page." })] });
  ok(noBust.steps[4].state === "failed" && /Bust, clothes grey/.test(noBust.steps[4].line), "CB5a no bust picture: Grid meta prompt says why");

  // CB6 (2026-12-14): the try shows these as Motion control's live step list: each step's ✓, what it got, its words
  const live = cs.carouselLiveSteps(poseView);
  ok(JSON.stringify(live.steps.map((s) => s.key)) === JSON.stringify(["readAsk", "read", "s0", "s1", "s2", "s3"])
    && live.steps[0].text === ASKED && live.steps[0].textLabel === "Meta prompt" && live.steps[1].name === "Her positions" && live.steps[1].state === "done",
    "CB6 the live steps: the meta prompt as sent, her positions as read, one step per slide");
  const s0 = live.steps[2], s3 = live.steps[5];
  ok(s0.main === true && s0.text === "PROMPT 0" && s0.textLabel === "Prompt" && JSON.stringify(s0.refs?.map((m) => m.url)) === JSON.stringify([PHOTO, FACE])
    && s0.media?.at(-1)?.url === "https://storage.ascensuslab.com/u/s0.jpg" && /^Open in /.test(s0.open?.label ?? "") && s0.usd === 0.028,
    "CB6 a slide: the main step, its prompt as sent, the pictures it got then what it made, its price, Open in its model");
  ok(s3.state === "failed" && s3.error === "content policy: declined" && !s3.open && live.made.has("https://storage.ascensuslab.com/u/s0.jpg") && !live.made.has(PHOTO),
    "CB6 a failed slide says why and has no Open in; made = the slides it made (not her picture)");
  const opened = cs.carouselCallOpen(poseView, "s1");
  ok(opened?.model === "google/nano-banana-2/edit-developer" && !cs.carouselCallOpen(poseView, "s3") && !cs.carouselCallOpen(poseView, "x9"),
    "CB6 Open in: the slide's own call (its model, prompt, pictures), none for a slide that never went out");
  const gl = cs.carouselLiveSteps(gridView);
  ok(JSON.stringify(gl.steps.map((s) => s.key).slice(6)) === JSON.stringify(["gridReadAsk", "gridRead", "g0", "split"]) && gl.steps.at(-1)?.media?.length === 4
    && gl.made.has("https://storage.ascensuslab.com/u/cut-1.png") && gl.steps[8].refs?.length === 3,
    "CB6 a grid run: + the grid's meta prompt, its four shots, the Grid (her picture, face, bust), the cut's four slides");
  ok(!Object.keys(cs).some((k) => /remake|takes|InPlace/i.test(k)), "CB6 Make this slide again / grid again are gone (none was ever made)");
  ok(triesOfRows([{ id: "t1", created_at: "2026-12-02T03:00:00Z", params: { studio: { model: "custom:carousel" } } }]).length === 1 && isCarouselRun({ model: "custom:carousel" }) && !!carouselRunOf,
    "CB6 a carousel run is a try of its own");
}
function CB_ALL_OFF(ce: typeof import("@/lib/studio/carouselEngine")) {
  let p = ce.DEFAULT_PLAN_STATE;
  for (const s of ["now", "big", "moment", "pro"] as const) p = ce.togglePlan(p, s);
  return p;
}
// HD1 (2026-12-11): her one description — fixed structure + one sentence; the old boxes seed it; a switch turns it off
{
  const d = "long auburn hair, very large natural bust";
  const st = readStoredLook({ hair: "long, straight and auburn, exactly as in image 2", figure: "her bust", description: d, off: ["krea2", "x"] });
  ok(st?.description === d && JSON.stringify(st?.off) === '["krea2"]', "HD1 the description and the switches read back (an unknown switch dropped)");
  ok(
    bodyHeader(lookOf({ description: d })) ===
      "Image 1 is a depth map of the room only (brighter = closer): the room follows its shapes, and she is placed in it exactly as the text describes, in its pose, framing and camera angle. Image 2 is her face, 1 to 1, and the only face reference. Image 3 is her bust and image 4 is her body from all sides: her shoulders, bust, waist, hips and thighs come only from them, and the clothes in them are never worn and never appear. Her description: long auburn hair, very large natural bust. ",
    "HD1 Body match header with a description: fixed structure, her description as one sentence, no old box words",
  );
  ok(bodyHeader(lookOf(SEED_LOOKS.elena)).includes("Her hair is long, straight and auburn copper-brown") && !bodyHeader(lookOf(SEED_LOOKS.elena)).includes("Her description"), "HD1 an old run's look (no description) writes as before");
  ok(descriptionOf({ hair: "long and black, exactly as in image 2" }, "huge bust") === "Her hair is long and black. huge bust.", "HD1 the old words seed the description");
  // SW1: no old boxes (a description, or no look) → the opening names image 3 her bust, image 4 her body from all sides, no circle
  ok(
    poseHeader(lookOf(null)) ===
      "Image 1 is a depth map of the photo to make (brighter = closer): she follows its pose, framing, camera angle and silhouette exactly, and the room follows its shapes. Image 2 is her face, 1 to 1, and the only face reference. Image 3 is her bust and image 4 is her body from all sides; they give only her body shape, and the clothes in them are never worn and never appear. The photo: ",
    "SW1 Pose match header with no look: what is sent, no white circle",
  );
  ok(!/white circle/.test(bodyHeader(lookOf({ description: d })) + poseHeader(lookOf({ description: d })) + bodyHeader(lookOf(null))) && /white circle/.test(bodyHeader(lookOf(SEED_LOOKS.elena))), "SW1 the circle only in old-box runs");
  ok(pressLook(st, "swap")?.description === d && pressLook(st, "krea2") === null && pressLook(null, "swap") === null, "HD1 a press sends the description alone, none when switched off or empty");
}
// wave 4 A6 (2026-12-12): a description she EMPTIED and saved stays empty — it was dropped on save, so the old boxes'
// words (her hair, Krea 2's details) came back as "her description" on the page and in every press
{
  const old = { hair: "long and black, exactly as in image 2", figure: "her bust" };
  const cleared = readStoredLook({ ...old, description: "" });
  ok(cleared?.description === "" && cleared?.hair === "long and black, exactly as in image 2", "A6 an emptied description is kept as empty (the old boxes' words stay stored)");
  ok(descriptionOf(cleared, "huge bust") === "" && pressLook(cleared, "swap", "huge bust") === null && pressLook(cleared, "krea2", "huge bust") === null, "A6 emptied: no description on her page, none in a Character swap or Krea 2 press");
  const sent = checkLook({ ...old, description: "  " });
  ok(sent.ok && sent.look?.description === "", "A6 the save's check keeps the emptied description (blank = empty)");
  ok(descriptionOf(readStoredLook(old), "huge bust") === "Her hair is long and black. huge bust.", "A6 a character never saved since HD1 (no description at all) is still seeded by the old words");
  const herLook = readFileSync("src/components/characters/HerLook.tsx", "utf8");
  ok(/description: draft\.description\.trim\(\),/.test(herLook) && !/description: draft\.description\.trim\(\) \|\| undefined/.test(herLook), "A6 HerLook's Save sends the emptied description as \"\" (not left out)");
}
// Q21 (2026-12-14) · Qwen 2.1 in the Image Studio: the request (her pictures by id, Steps, Tries as takes, Stop before
// generating), the key check (OpenRouter + a RunPod key with a qwen21-bfs endpoint), a try read back (no depth map)
{
  const q = qwen21Body({ id: "q1", place, characterId: "c", pics: [{ role: "face", asset: { id: "A1", url: "F" } }, { role: "expressions", asset: { id: "A3", url: "E" } }], tries: 2, settings: { stop: true, steps: 40 } });
  ok(JSON.stringify(q.inputs) === JSON.stringify({ place: place.url, characterId: "c", refAssets: { face: "A1", expressions: "A3" }, steps: 40, takes: 2 }) && q.stopAfter === "swapPrompt" && q.studio.model === QWEN21_ENGINE && q.studio.swap.tries === 2 && q.note === "Studio · Qwen 2.1 · Frame 0:04.00",
    `Q21 the request: her pictures by id, the steps, the tries as takes, a stop after the prompt: ${JSON.stringify(q.inputs)}`);
  const qa = qwen21Body({ id: "q2", place, characterId: "c", pics: [], tries: 1, settings: { stop: true, steps: 80 }, reuse: { prompt: "P" }, from: { runId: "r", take: 1, no: 3 } });
  ok(qa.inputs.prompt === "P" && !("paragraph" in qa.inputs) && qa.stopAfter === undefined && JSON.stringify(qa.studio.swap.reused) === JSON.stringify(["prompt"]), "Q21 Again with the finished prompt: it goes as it is, no stop");
  const keys = (open: boolean, rp: boolean, ep: boolean) => ({ openrouter: { keys: open ? [{ active: true }] : [] }, runpod: { keys: rp ? [{ active: true, extra: { endpoints: ep ? { "qwen21-bfs": "e" } : { krea2: "k" } } }] : [] } }) as never;
  ok(qwen21MissingKey(keys(false, true, true))?.provider === "openrouter" && qwen21MissingKey(keys(true, false, false))?.provider === "runpod" && /no Qwen 2\.1 endpoint/.test(qwen21MissingKey(keys(true, true, false))?.words ?? "") && qwen21MissingKey(keys(true, true, true)) === null && qwen21MissingKey(null) === null,
    "Q21 the key check: OpenRouter, a RunPod key, its qwen21-bfs endpoint (a Krea 2 endpoint alone is not enough)");
  ok(qwen21Def.steps.some((x) => x.kind === "gpu" && (x.with as Record<string, unknown>)?.worker === "qwen21-bfs") && qwen21Def.steps.map((x) => x.key).join() === "who,message,describe,paragraph,swapPrompt,swaps,swapCheck",
    "Q21 the outline: who · message · describe · paragraph · swapPrompt · swaps (qwen21-bfs) · swapCheck");
  const gpuIn = { worker: "qwen21-bfs", canvas: place.url, head: "F", body: "B", expressions: "E", extras: ["X"], prompt: "FULL", steps: 40, batch: 1 };
  const qSteps = [
    sv({ key: "who", status: "done", outputs: { job: { characters: [{ face: { url: "F" }, body: { url: "B" }, expressions: { url: "E" } }] } } }),
    sv({ key: "describe", status: "done", usd: 0.0087, inputs: { model: "google/gemini-3.8-flash", system: "SHEET", parts: [{ file: place.url, kind: "image" }, { text: "ASK" }] }, outputs: { text: "WORDS" } }),
    sv({ key: "paragraph", status: "done", outputs: { paragraph: "WORDS" } }),
    sv({ key: "swapPrompt", status: "done", outputs: { prompt: "FULL" } }),
    sv({ key: "swaps", status: "done", kind: "gpu", mapIndex: 0, usd: 0.032, inputs: gpuIn, outputs: { image: "OUT", seed: 7 } }),
  ];
  const qt = swapTryOf(run("done", qSteps, q.inputs), 1, place, { qwen21: true });
  ok(qt.kind === "qwen21" && qt.status === "done" && qt.result === "OUT" && !qt.steps.some((x) => x.key === "depth" || x.key === "room") && qt.steps[0].name === "Original" && qt.steps[qt.steps.length - 1].name === QWEN21_NAME && qt.maker === QWEN21_NAME && qt.makerId === "",
    `Q21 a try read back: Original · Meta prompt · Qwen 2.1, no depth map, no Open in (${qt.steps.map((x) => x.name).join(" · ")})`);
  ok(JSON.stringify(qt.sent) === JSON.stringify(["F", "B", "E", "X"]) && JSON.stringify(qt.sentNames) === JSON.stringify(["Her face", "Her body", "Her expressions", "Extra"]) && qt.reader === "Gemini 3.8 Flash" && qt.prompt === "FULL" && JSON.stringify(qt.makerSettings) === JSON.stringify({ steps: 40, seed: 7 }) && Math.abs(qt.total - (0.0087 + 0.032)) < 1e-9,
    `Q21 what went to Qwen 2.1 (her pictures by name), the writer, the full prompt, steps + seed, the cost: ${JSON.stringify([qt.sent, qt.makerSettings, qt.total])}`);
  // LT2 (2026-12-18, the owner: "we are getting 2 pics from the qwen 2.1 … one has LUT in it and one not? we need to be
  // able to see both pics"): the GPU step's raw decode is the try's No LUT picture, and its Lightbox walks both
  ok(qt.noLut === null, "LT2 a Qwen 2.1 try whose GPU step gave no raw has no No LUT picture");
  const qRaw = qSteps.map((x) => (x.key === "swaps" ? { ...x, outputs: { image: "OUT", graded: ["OUT"], raw: ["RAW"], seed: 7 } } : x));
  const ql = swapTryOf(run("done", qRaw, q.inputs), 1, place, { qwen21: true });
  const qItems = swapSteps(ql).filter((x) => x.url);
  ok(ql.result === "OUT" && ql.noLut === "RAW" && qItems.map((x) => `${x.name}=${x.url}`).slice(0, 3).join(" | ") === `Original=${place.url} | ${QWEN21_NAME} · With LUT=OUT | ${QWEN21_NAME} · No LUT=RAW` && qItems[2].original === place.url && qItems[2].made === true,
    `LT2 the try keeps both pictures (With LUT = output, No LUT = raw), both in its Lightbox, the No LUT one made from the photo: ${qItems.map((x) => x.name).join(" · ")}`);
  const qRun = swapTryOf(run("running", qRaw.slice(0, 1), q.inputs), 1, place, { qwen21: true });
  const notQ = swapTryOf(run("done", qRaw, q.inputs), 1, place, { describe: true });
  ok(qRun.noLut === null && notQ.noLut === undefined && !swapSteps(notQ).some((x) => / · (With|No) LUT$/.test(x.name)),
    "LT2 a running Qwen 2.1 try has no No LUT picture yet; another engine's try never has one (its steps keep their names)");
  ok(rawWordOf({ lut: 0.3 }) === "No LUT" && rawWordOf({ lut: null }) === "Raw" && rawWordOf({}) === "Raw",
    "LT2 the Lightbox toggle reads No LUT on a Qwen 2.1 picture (a known LUT strength), Raw otherwise (Krea 2, old swaps)");
  const { lutVersionOf } = await import("@/lib/mcp/appRun");
  ok(lutVersionOf("https://s/x/swaps/g/output_0.png", [{ url: "https://s/x/swaps/g/output_0.png", prefix: "output" }], 0.3) === "with LUT 0.3" &&
    lutVersionOf("https://s/x/swaps/g/raw_0.png", null, 0.3) === "no LUT" && lutVersionOf("https://s/x/swaps/g/output_1.png", [], null) === "with LUT" &&
    lutVersionOf("https://s/x/a.png", [], 0.3) === null,
    "LT2 the connector's get_run names a Qwen 2.1 file's version: with LUT (its strength) / no LUT, by the worker's list else the file name");
  const qr = swapTryOf(run("running", qSteps.slice(0, 1), q.inputs), 1, place, { qwen21: true });
  ok(qr.status === "running" && JSON.stringify(qr.sent) === JSON.stringify(["F", "B", "E"]) && qr.reader === "Gemini 3.8 Flash", "Q21 before the GPU step: her pictures as the character step picked them, the writer named");
  ok(swapRetry({ ...qt, steps: qt.steps.map((x) => (x.key === "swap" ? { ...x, state: "failed" as const } : x)) }).reuse.paragraph === "WORDS", "Q21 Try again after a failed GPU job reuses Gemini's words (only Qwen 2.1 runs again)");

  // Q21o (2026-12-15, the owner: "Qwen had an option to change clothing too … can we add that back?"): the old Image
  // Studio's Clothing, back as Pose control's outfit slot under each photo — the writer sees it after her pictures, the
  // worker gets it as its clothing picture; none = the photo's clothes stay
  const outfit = { url: S("outfit.png"), label: "Red dress · casual" };
  const qo = qwen21Body({ id: "q3", place, characterId: "c", pics: [{ role: "face", asset: { id: "A1", url: "F" } }], tries: 1, settings: { stop: false, steps: 80 }, outfit });
  ok(qo.inputs.outfit === outfit.url && !("outfit" in q.inputs) && JSON.stringify(readQwen21Settings(qo.studio.settings).outfits) === JSON.stringify({ [place.url]: outfit }) && !("outfits" in q.studio.settings),
    `Q21o the request: the photo's outfit as \`outfit\`, kept under its photo in the stamp (none = no outfit, nothing kept): ${JSON.stringify([qo.inputs.outfit, qo.studio.settings.outfits])}`);
  const rt = readQwen21Settings({ steps: 40, outfits: `${place.url}\t${outfit.url}\t${outfit.label}\nnot a url\tx\ty` });
  ok(rt.steps === 40 && JSON.stringify(rt.outfits) === JSON.stringify({ [place.url]: outfit }) && JSON.stringify(readQwen21Settings({}).outfits) === "{}", "Q21o the outfits round-trip in the draft (Pose control's lines; a broken line dropped)");
  const inKey = (k: string) => qwen21Def.inputs.find((x) => x.key === k);
  const withOf = (k: string) => (qwen21Def.steps.find((x) => x.key === k)?.with ?? {}) as Record<string, unknown>;
  ok(qwen21Def.version === 2 && inKey("outfit")?.type === "image" && inKey("outfit")?.required === false && withOf("message").outfit === "$inputs.outfit" && withOf("swaps").clothing === "$inputs.outfit",
    "Q21o the outline v2: an optional outfit input, to the writer's message (outfit) and to the worker (clothing)");
  const recipeSrc = readFileSync("src/lib/recipes/qwen21.ts", "utf8");
  ok(/photo: place, face, body, expressions, outfit,/.test(recipeSrc) && /clothing: outfit,/.test(recipeSrc), "Q21o the recipe sends the outfit to the writer's message and to the worker as clothing");
  const sheet = composeSystem(BFS_FULLBODY_TEMPLATE).system;
  const imageWriterMessage = (await import("@/lib/workflows/builtins/scripts/image/message.js")).default as (i: Record<string, unknown>) => unknown;
  const wm = imageWriterMessage({ photo: "P", face: "F", body: "B", expressions: "E", outfit: "O", sheet }) as { parts: { file?: string; text?: string }[]; system: string; extras: string[] };
  const wm0 = imageWriterMessage({ photo: "P", face: "F", body: "B", expressions: "E", sheet }) as { parts: { file?: string; text?: string }[]; system: string };
  ok(JSON.stringify(wm.parts.filter((x) => x.file).map((x) => x.file)) === JSON.stringify(["P", "F", "B", "E", "O"]) && wm.parts.some((x) => x.text === "<image5>") && /<image4> onward: ADDITIONAL references/.test(wm.system) && JSON.stringify(wm.extras) === "[]"
    && JSON.stringify(wm0.parts.filter((x) => x.file).map((x) => x.file)) === JSON.stringify(["P", "F", "B", "E"]) && wm0.system === sheet,
    "Q21o the writer sees the outfit as <image5> after her expressions (the sheet's ADDITIONAL line: a garment to dress her in); without one the sheet is the template's, byte for byte");
  const qoSteps = qSteps.map((x) => (x.key === "swaps" ? { ...x, inputs: { ...gpuIn, clothing: outfit.url } } : x));
  const qot = swapTryOf(run("done", qoSteps, qo.inputs), 1, place, { qwen21: true });
  ok(JSON.stringify(qot.sent) === JSON.stringify(["F", "B", "E", outfit.url, "X"]) && JSON.stringify(qot.sentNames) === JSON.stringify(["Her face", "Her body", "Her expressions", "Her outfit", "Extra"]),
    `Q21o a try shows her outfit after her pictures, as the worker got it: ${JSON.stringify(qot.sentNames)}`);
  const qor = swapTryOf(run("running", qSteps.slice(0, 1), qo.inputs), 1, place, { qwen21: true });
  ok(JSON.stringify(qor.sent) === JSON.stringify(["F", "B", "E", outfit.url]), "Q21o before the GPU step: the run's outfit after her pictures");
  const barSrc = readFileSync("src/components/studio/play/qwen21/Qwen21Bar.tsx", "utf8");
  const playSrc = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  const pressSrc = readFileSync("src/components/studio/play/qwen21/useQwen21Press.ts", "utf8");
  ok(/under: outfitSlot\(outfit, slot\.pic\.url\)/.test(barSrc) && /<Qwen21Block[\s\S]*?outfit=\{outfitSlots\}/.test(playSrc) && /qwen21On\s*\?\s*\{ places: qwen21\.places, outfits: qwen21\.outfits, set: qwen21\.setOutfits/.test(playSrc)
    && /outfit: outfits\[place\.url\] \?\? null/.test(pressSrc) && /swapOutfitOf\(i\.outfit,/.test(pressSrc),
    "Q21o the bar: Pose control's outfit slot under each photo (the same aimed place), each photo's run sends its own; Again sends the try's own");
}
// ── PM1 (2026-12-14, the owner: "make the pose control be able to take more models … GPT, Nano, Grok … the favorites"):
//    the swap's model is picked; Seedream 5.5 Edit (none picked) keeps exactly its fields ──
{
  ok(swapMakerOf("") === "" && swapMakerOf(SWAP_MODEL) === "" && swapMakerOf("openai/gpt-image-2.6-flare/edit") === "openai/gpt-image-2.6-flare/edit" && swapMakerOf("bad id") === "" && swapMakerOf(3) === "", "PM1 the picked model as kept: Seedream or none = \"\", an Atlas id kept, anything else dropped");
  const s0 = readSwapSettings({ "p.background": "auto" });
  const s1 = swapWithMaker(s0, "google/nano-banana-2/edit-developer");
  ok(s1.maker === "google/nano-banana-2/edit-developer" && JSON.stringify(s1.params) === "{}" && swapWithMaker(s1, "google/nano-banana-2/edit-developer") === s1 && swapWithMaker(s1, SWAP_MODEL).maker === "", "PM1 another model picked: the old model's hand-set rows go; the same pick changes nothing; Seedream = none");
  ok(readSwapSettings(swapSettingsValue(s1)).maker === s1.maker && !("maker" in swapSettingsValue(s0)) && readSwapSettings({}).maker === "", "PM1 the pick round-trips in the draft (none = not written)");
  const req = { id: "r", place: { url: S("p.jpg"), kind: "image" as const, label: "", from: "" }, characterId: "c", her: { face: "F", bust: "B1", body: "B2" }, size: "3:4", tries: 1, settings: { quality: "2K" as const, shape: "picture" as const, match: "skeleton" as const } };
  const b1 = swapBody({ ...req, maker: { id: "google/nano-banana-2/edit-developer", name: "Nano Banana 2 Dev", spec: "" } });
  ok(b1.inputs.maker === "google/nano-banana-2/edit-developer" && b1.inputs.makerName === "Nano Banana 2 Dev" && !("makerSpec" in b1.inputs) && b1.studio.settings.maker === "google/nano-banana-2/edit-developer", "PM1 the run carries the model, its name (and its fields when read from its schema); the stamp keeps the pick");
  const b0 = swapBody(req);
  ok(!("maker" in b0.inputs) && !("makerName" in b0.inputs) && !("maker" in b0.studio.settings), "PM1 Seedream 5.5 Edit (none picked): the run's inputs as before");
  ok(["maker", "makerName", "makerSpec"].every((k) => definition.inputs.some((i) => i.key === k && !i.required)), "PM1 the outline takes maker · makerName · makerSpec (optional)");
  // the call
  const r = { refs: ["MAP", "F", "B1", "B2"], prompt: "P", size: "1776*2368", params: { background: "auto", output_format: "jpeg" }, characterId: "c" };
  ok(JSON.stringify(swapCallFields(makerOf(SWAP_MODEL), r)) === JSON.stringify({ model: SWAP_MODEL, background: "auto", reference_images: ["MAP", "F", "B1", "B2"], prompt: "P", size: "1776*2368", output_format: "jpeg", characterId: "c" }), "PM1 Seedream 5.5 Edit's call: exactly its fields of before (rows, pictures, prompt, size, format, her)");
  const gpt = swapCallFields(makerOf("openai/gpt-image-2.6-flare/edit"), { ...r, size: "1024x1536", params: { quality: "high", n: 4, images: "x" } });
  ok(JSON.stringify(gpt) === JSON.stringify({ model: "openai/gpt-image-2.6-flare/edit", images: ["MAP", "F", "B1", "B2"], prompt: "P", size: "1024x1536", quality: "high", moderation: "low", output_format: "png", characterId: "c" }), `PM1 GPT Image: its pictures field, its W*H size, its fixed fields under the bar's rows, never a count: ${JSON.stringify(gpt)}`);
  const nano = swapCallFields(makerOf("google/nano-banana-2/edit-developer"), { ...r, size: "3:4", params: { aspect_ratio: "3:4", resolution: "2k" } });
  ok(JSON.stringify(nano) === JSON.stringify({ model: "google/nano-banana-2/edit-developer", images: ["MAP", "F", "B1", "B2"], prompt: "P", aspect_ratio: "3:4", resolution: "2k", characterId: "c" }), `PM1 Nano Banana: no size field, its ratio and resolution from its rows: ${JSON.stringify(nano)}`);
  const read = makerForRun("acme/new-model/edit", "image_urls|6|ratio");
  const other = swapCallFields(read, { ...r, size: "3:4", params: { aspect_ratio: "3:4", image_urls: "x", num_images: 2 } });
  ok(JSON.stringify(other) === JSON.stringify({ model: "acme/new-model/edit", image_urls: ["MAP", "F", "B1", "B2"], prompt: "P", aspect_ratio: "3:4", characterId: "c" }), `PM1 a model read from its schema (makerSpec): its own pictures field; no count: ${JSON.stringify(other)}`);
  ok(previsSizeOf("3:4") === "864*1152" && previsSizeOf("16:9") === "1424*800" && previsSizeOf("1024x1536") === "832*1248", "PM1 the Previs map follows another model's ratio or W*H at 1K");
  // the price
  ok(swapTakeUsd(null, "1776*2368", 4) === seedreamEditUsd("1776*2368", 4) && swapTakeUsd(makerOf(SWAP_MODEL), "1776*2368", 4) === seedreamEditUsd("1776*2368", 4), "PM1 Seedream's take: its own price as before");
  ok(swapTakeUsd(makerOf("google/nano-banana-2/edit-developer"), "3:4", 4, { resolution: "2k" }) === 0.042 && swapTakeUsd(makerOf("google/nano-banana-2/edit-developer"), "3:4", 4, { resolution: "4k" }) === 0.056 && swapTakeUsd(makerOf("openai/gpt-image-2.6-flare/edit"), "1024x1536", 4) > 0, "PM1 another model's take: its price at its resolution (Describe & generate's table)");
  ok(MAKERS.some((m) => m.id.startsWith("xai/grok")) && makerOf("xai/grok-imagine-image-2.0-developer/edit").max === 3, "PM1 Grok Image 2.0 Dev takes 3 pictures: Pose control (map + face + bust + body) is refused with it (makerRefused)");
  // the recipe
  const { calls } = await press({ ...base, match: "pose", maker: "google/nano-banana-2/edit-developer", makerName: "Nano Banana 2 Dev", size: "3:4", params: { aspect_ratio: "3:4", resolution: "2k" } });
  const m = calls.find((c) => c.key === "swaps")!;
  ok(m.fields?.model === "google/nano-banana-2/edit-developer" && JSON.stringify(m.fields?.images) === JSON.stringify([S("d.png"), "F", "B1", "B2"]) && m.fields?.aspect_ratio === "3:4" && m.fields?.resolution === "2k" && !("size" in (m.fields ?? {})) && !("reference_images" in (m.fields ?? {})), `PM1 the run calls the picked model with its own fields: ${JSON.stringify(m.fields)}`);
  const bar = readFileSync("src/components/studio/play/swap/SwapBar.tsx", "utf8");
  ok(/<EnginePicker kind="image" modelsOnly task="image-to-image" label="Generate with" value=\{s\.makerId \|\| SWAP_MODEL\} onPick=\{\(id\) => onSettings\(swapWithMaker\(settings, id\)\)\} \/>/.test(bar) && /label: `\$\{s\.makerName\} settings`/.test(bar), "PM1 the bar: Generate with under Control (Describe & generate's picker: ★ favourites first), the picked model's Settings");
}
// ── PL1 (2026-12-14, the owner on the 2K / 1.5K / 1K test: "should be choosable like picture should also abide by 1.5k
//    or 1k"): Like picture 1 at 2K (as before), 1.5K or 1K, in each picture's own shape ──
{
  ok(JSON.stringify(SWAP_LIKE_SIZES) === '["4K","2K","1.5K","1K"]' && swapLikeSizeOf("1.5K") === "1.5K" && swapLikeSizeOf("4K") === "4K" && swapLikeSizeOf("3K") === "2K" && swapLikeSizeOf(undefined) === "2K", "PL1 · PL2 the sizes: 4K · 2K (the default) · 1.5K · 1K; anything else = 2K");
  const k = readSwapSettings({ likeSize: "1.5K" });
  ok(k.likeSize === "1.5K" && readSwapSettings(swapSettingsValue(k)).likeSize === "1.5K" && !("likeSize" in swapSettingsValue(readSwapSettings({}))) && readSwapSettings({}).likeSize === "2K", "PL1 the pick round-trips in the draft (2K = not written)");
  // Seedream 5.5 Edit's own sizes (its Atlas schema, 2026-12-14): 1.5K is among them though the Studio's rows hide it (SZ1b)
  const seed = ["2880*2880", "3264*2448", "2448*3264", "3840*2160", "2160*3840", "3504*2336", "2336*3504", "4368*1872", "2048*2048", "2368*1776", "1776*2368", "2816*1584", "1584*2816", "2496*1664", "1664*2496", "3136*1344", "1536*1536", "1792*1344", "1344*1792", "2048*1152", "1152*2048", "1872*1248", "1248*1872", "2352*1008", "1024*1024", "1152*864", "864*1152", "1424*800", "800*1424", "1248*832", "832*1248", "1568*672"].map((v) => ({ value: v, label: v }));
  const at = (size: "4K" | "2K" | "1.5K" | "1K", w: number, h: number) => nearestShape(swapLikeFromOf(size)(seed), w, h)?.value;
  ok(at("2K", 1080, 1440) === "1776*2368" && at("1.5K", 1080, 1440) === "1344*1792" && at("1K", 1080, 1440) === "864*1152", "PL1 a 3:4 picture: 2K 1776×2368 · 1.5K 1344×1792 · 1K 864×1152");
  ok(at("2K", 1080, 1920) === "1584*2816" && at("1.5K", 1080, 1920) === "1152*2048" && at("1K", 1080, 1920) === "800*1424" && at("1.5K", 1000, 1000) === "1536*1536" && at("1K", 1600, 1067) === "1248*832", "PL1 each picture's own shape at the size picked (9:16, 1:1, 3:2)");
  ok(Math.abs(seedreamEditUsd("1344*1792", 4) - 0.052) < 1e-9 && Math.abs(seedreamEditUsd("864*1152", 4) - 0.052) < 1e-9 && Math.abs(seedreamEditUsd("1776*2368", 4) - 0.067) < 1e-9, "PL1 the price follows the size (4 pictures: 1.5K and 1K $0.052 list, 2K $0.067: Atlas's own quote)");
  const req = { id: "r", place: { url: S("p.jpg"), kind: "image" as const, label: "", from: "" }, characterId: "c", her: { face: "F", bust: "B1", body: "B2" }, size: "1344*1792", tries: 1, settings: { quality: "2K" as const, shape: "picture" as const, match: "skeleton" as const, likeSize: "1.5K" as const } };
  const b = swapBody(req);
  ok(b.inputs.size === "1344*1792" && b.studio.settings.likeSize === "1.5K" && readSwapSettings(b.studio.settings as Record<string, string>).likeSize === "1.5K" && !("likeSize" in swapBody({ ...req, settings: { ...req.settings, likeSize: "2K" as const } }).studio.settings), "PL1 a run is sent at that size and stamped with it (Use again puts it back; 2K = not stamped)");
  const press = swapPressBodies([{ place: req.place, size: "864*1152" }], { characterId: "c", her: req.her, tries: 1, settings: { ...readSwapSettings({}), likeSize: "1K" } }, () => "x");
  ok(press[0].studio.settings.likeSize === "1K" && press[0].inputs.size === "864*1152", "PL1 the press carries the pick to each run");
  ok(swapLikeLine("Picture 1 · PNG", "1.5K") === "Picture 1 · 1.5K · PNG" && swapLikeLine("Picture 1", "1K") === "Picture 1 · 1K" && swapLikeLine("Picture 1 · PNG", null) === "Picture 1 · PNG" && swapLikeLine("3:4 · PNG", "2K") === "3:4 · PNG", "PL1 the folded line says Like picture 1's size");
  const bar = readFileSync("src/components/studio/play/swap/SwapBar.tsx", "utf8");
  const pressS = readFileSync("src/components/studio/play/swap/useSwapPress.ts", "utf8");
  const pick = readFileSync("src/components/studio/play/ShapePicker.tsx", "utf8");
  ok(/likeSize: s\.makerId \? undefined : \{ value: swapLikeSizeOf\(settings\.likeSize\), options: SWAP_LIKE_SIZES/.test(bar) && /likeFrom: s\.makerId \? undefined : swapLikeFromOf\(swapLikeSizeOf\(settings\.likeSize\)\)/.test(bar), "PL1 the bar: the Size row under Like picture 1 on Seedream only (another model's resolution row says its own)");
  ok(/swapLikeFrom\(\(\(f\?\.options \?\? \[\]\) as Opt\[\]\), likeSize\)/.test(pressS) && !/offeredSizeField/.test(pressS) && /likeFrom\(\(field\.options \?\? opts\) as Opt\[\]\)/.test(pick), "PL1 Like picture 1 picks among the model's own sizes (1.5K included), in the press and in the Shape row alike");
  ok(LIKE_PICTURE === "match" && /\{like && likeSize \? \(/.test(pick), "PL1 the Size row shows only while Like picture 1 is on");
  // ── PL2 (the owner: "doesnt show 1.5k" on a 3:4 picked by hand, then "why does picture not have 4k then?") ──
  ok(seedreamSizeName("2448*3264") === "4K" && seedreamSizeName("1776*2368") === "2K" && seedreamSizeName("1344*1792") === "1.5K" && seedreamSizeName("864*1152") === "1K" && seedreamSizeName("2880*2880") === "4K" && seedreamSizeName("auto") === "", "PL2 Seedream's sizes by their own tier: 4K · 2K · 1.5K · 1K");
  const byShape = new Map<string, Set<string>>();
  for (const o of seed) { const [w, h] = o.value.split("*").map(Number); const r = ratioOf(w, h); byShape.set(r, (byShape.get(r) ?? new Set()).add(seedreamSizeName(o.value))); }
  ok(byShape.size === 8 && [...byShape.values()].every((n) => n.size === 4), "PL2 every one of Seedream's 8 shapes offers 4K · 2K · 1.5K · 1K, each name once");
  ok(at("4K", 1080, 1440) === "2448*3264" && at("4K", 1080, 1920) === "2160*3840" && Math.abs(seedreamEditUsd("2448*3264", 4) - 0.111) < 1e-9, "PL2 Like picture 1 at 4K: Seedream's largest in the picture's shape ($0.111 list with 4 pictures)");
  ok(swapHandLine("3:4 · png · auto", "1344*1792") === "1.5K · 3:4 · png · auto" && swapHandLine("3:4", "1344*1792") === "1.5K · 3:4" && swapHandLine("4K · 3:4 · png", "2448*3264") === "4K · 3:4 · png" && swapHandLine("3:4 · png", null) === "3:4 · png", "PL2 the folded line names a 1.5K picked by hand");
  ok(/ownSizes: s\.makerId \|\| !s\.sizeOptions \? undefined : \{ options: s\.sizeOptions, nameOf: seedreamSizeName \}/.test(bar) && /: handSize \? handSize/.test(pressS) && /sizeOptions: seedream \? options : null/.test(pressS), "PL2 the bar offers Seedream's own sizes in a shape picked by hand, and the press sends the one picked as it is");
  ok(/const opts: Opt\[\] = ownSizes \? \[\.\.\.ownSizes\.options\] : \(offered\.options \?\? \[\]\);/.test(pick) && /const cur = own \?\? offeredSizeValue\(/.test(pick), "PL2 the Shape row: the model's own sizes, a picked one stands as picked");
}
if (fails.length) {
  console.error(`character-swap golden: ${fails.length} failed, ${pass} passed`);
  for (const f of fails) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`character-swap golden: ${pass}/${pass} passed`);
