// The Studio · Image — the PURE view model (slice ST3, 2026-10-17 — opus5-changes/2026-10-17-studio/st3/BRIEF.md; Daniel:
// "instead of carousel there should be image, and for image there's Qwen 2.1, so we can manually do Qwen 2.1 swaps. Keep
// the carousel. Just add Qwen 2.1."). No designer round: Video's skeleton and panes (CHANGES §2–§5, §9) with the Image
// built-in's inputs (src/lib/workflows/builtins/image.ts). No React, no network: ImageMode / useImage, the prepare route
// (src/lib/studio/prepare.ts) and scripts/studio-ui-golden.mts (section S) read it. Every string a user sees is here (the
// design draws none of them; the Video mode's are the model).
//   - the inputs: the photo (Carousel's StudioPhoto, shared), her pictures per role — Head · Body · Expressions (the
//     workflow's image roles; `head` is the character's `face` role), the ★ default = pickAsset for the Qwen 2.1 worker
//     and kind "image" —, Clothing (Pick… · None), Extras (≤ 5, each labelled with the <imageN> the writer and Qwen read
//     it as), the notes (`task`), How it's made
//   - the prompt pane: the status block, the price (`{batch} × {steps} steps × $0.064 · Qwen 2.1 · your key` — PK1,
//     2026-10-30: the swap runs on the user's own RunPod key; it was "billed by the app"), the settings (Steps 20 ∣ 40 ∣ 60 ∣ 80, Batch 1 ∣ 2 ∣ 3, Seed,
//     Advanced: LUT, Size)
//   - Prepare: ONE run of builtin:image stopped after `final` (its finished prompt — the writer's answer behind the
//     template's fixed opening and the two appends), the answer → the prompt in the editor
//   - Run: ONE run of builtin:image with `prompt` = the page's prompt (the writer is skipped; the prompt ships as it reads)
//   - the stage (the photo as "The original", her version(s) beside it), the session strip, the phone's tabs
//   - AR1 (2026-10-24 — Daniel: "they are engraved in there … multiple choices … maybe for some model it's better to have
//     just one, just front view"): her references are a CHOICE — Face · Body · Expressions · Solo · Full, every version a
//     thumb, each role toggleable (the selected thumb clicked again = left out; the dashed tile / the menu's "Leave it
//     out"), ★ defaults preselected as before (face, body, expressions; the sheets start out); the Face cannot be left out
//     ("needed by Qwen 2.1"). Prepare and Run send every role explicitly (an id / a URL, or null = not sent); the
//     numbering follows what goes (imageSlotsOf — swapGraph.swapRefsOf's order), so the tags, the chips and the
//     writer's "Images, in order" agree; ≤ 10 pictures in all.
//   - AR2 (2026-10-24 — Daniel: "we should have Nano Banana, we should have Grok image, we should have ChatGPT image"):
//     a model switch — Qwen 2.1 (the worker, the default) · Nano Banana 2 · Grok Imagine Image 2.0 · GPT Image 2
//     (src/lib/imageEdit/models.ts — the edit models, on the user's key, one run of builtin:image-edit). The same form for
//     all four; per model: the Face is required only by Qwen, the pictures' cap is the model's (10 · 14 · 5 · 10), the
//     tags are its own naming (<imageN> · "1st" … · <IMAGE_0> …), the settings are its schema's (Steps / Batch / Seed /
//     Advanced only for Qwen), the price is the dry run's quote on the key ("quoted on your key" / "estimated").
//   - EX1 (2026-10-25 — opus5-changes/2026-10-25-extras/BRIEFS.md; Daniel: "in the character, there should be face, body,
//     expressions, and like extra … sometimes it can be face, sometimes it can be a full character sheet"): the three
//     slots are POSITIONS, not kinds — Face · Body · Expressions each hold ONE picture, any of hers (her full-sheet
//     extra in the Face slot), picked from a menu that lists all of her pictures (the slot's kind ★ first, the other
//     kinds, her extras by label — prepareView.slotChoicesOf), then "No picture" (not on the Face for Qwen 2.1:
//     "needed by Qwen 2.1"), Library…, Upload; AR1's toggles per version and the Solo / Full rows are gone. Her extras
//     are toggles in the Extras row (off by default, the label under each), sent by id (`extraAssets`) before the
//     hand-added extras, ≤ 5 together; the tags count them (imageSlotsOf — the same logic, her extras first).
//   - PG1 (2026-10-19): the running card draws the worker's live progress (src/lib/progressView.ts) — the run view's gpu
//     step names its generations row; useImage reads that row's progress from GET /api/swap/status with the same 3 s
//     tick that reads the view; the card's bar fills by the worker's percent, its line reads
//     "Qwen 2.1 · sampling 42 of 80 · stage 2 of 3 · 0:48", "usually 1:50" under it; the session tile's 2 px bar too.

import { EXTRA_ROLE, extraLabelOf, pickAsset, type CharacterAsset, type CharacterRole, type CharacterWithAssets, type JobRole } from "@/lib/characters";
import { estSwapSeconds, estSwapUsd } from "@/lib/pricing";
import { runShortId } from "@/lib/displayIds";
import { clock } from "@/components/trending/copy/copyModel";
import { progressLine, progressOf, readProgress, type SwapProgress } from "@/lib/progressView";
import { approxUsd, modelKeyRefusal, rateText, runHref, stepLinesOf, STUDIO_COPY, STUDIO_KEYS_HREF, type StepLine } from "@/components/studio/studioView";
import type { ProviderId } from "@/lib/providers";
import { assetsOf, herAssetOf, herPictureCount, pickOfAsset, prepCost, preparedOf, slotChoicesOf, type Picks, type Prepared, type PrepareAnswer, type RolePick, type SlotChoiceGroup, type ViewLike } from "@/components/studio/prepareView";
import type { StudioPhoto } from "@/components/studio/carouselView";
import type { OpenedLine } from "@/components/studio/fromRow";
import {
  EDIT_MODELS, IMAGE_EDIT_WORKFLOW, editSettingValue, editSettingsBody,
  type EditModel, type EditModelKey, type EditNaming, type EditOption,
} from "@/lib/imageEdit/models";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

// ── the workflow (the golden pins each to builtins/image.ts) ─────────────────────────────────────────────────────────
export const IMAGE_WORKFLOW = "builtin:image" as const;
/** the gpu step's worker — the pictures are picked for it (pickAsset: tagged with it → "image" → ★) */
export const IMAGE_WORKER = "qwen21-bfs";
/** the step Prepare stops after: the finished prompt (prepareView.prepareStopOf on the definition answers the same) */
export const IMAGE_STOP = "final";
/** the step whose answer is the finished prompt (its `prompt` output) */
export const IMAGE_PROMPT_STEP = "final";
export const IMAGE_MODEL = "Qwen 2.1";
export const IMAGE_WRITER = "Gemini 3.8 Flash";
/** the settings' ranges (the definition's inputs: steps 20/40/60/80 · default 80, batch 1–3, LUT 0–1 · 0.3, Size 0.25–2.5) */
export const STEP_OPTIONS = [20, 40, 60, 80] as const; // the definition's cells (the raw Image workflow)
/** the Studio's Steps control (Daniel, 2026-10-17: "steps need to be a slider between 40 and 80") */
export const STEP_RANGE = { min: 40, max: 80, step: 1 } as const;
export const BATCH_OPTIONS = [1, 2, 3] as const;
export const IMAGE_DEFAULTS = { steps: 80, batch: 1, lut: 0.3, megapixels: 1.4 } as const;
export const LUT_RANGE = { min: 0, max: 1, step: 0.05 } as const;
export const SIZE_RANGE = { min: 0.25, max: 2.5, step: 0.05 } as const;
export const EXTRAS_MAX = 5;
export const TASK_MAX = 2000;
/** AR1: every picture of one swap, the photo included (swapGraph SWAP_LIMITS.pictures — the writer's MAX_IMAGES) */
export const PICTURES_MAX = 10;
/** the Image mode's three slots (EX1: positions, not kinds), in <imageN> order after the photo (swapGraph.swapRefsOf) */
export const IMAGE_ROLES: readonly JobRole[] = ["face", "body", "expressions"];
/** EX1: one of her extras toggled on in the Extras row (sent by id, its label with it) */
export type HerExtra = { assetId: string; url: string; label: string };

// ── the models (AR2) ─────────────────────────────────────────────────────────────────────────────────────────────────
export type ImageModelKey = "qwen" | EditModelKey;
/** the two system workflows Image runs: Qwen 2.1 → builtin:image; the edit models → builtin:image-edit */
export type ImageWorkflow = typeof IMAGE_WORKFLOW | typeof IMAGE_EDIT_WORKFLOW;
export type ImageModelView = {
  key: ImageModelKey;
  label: string;
  /** the id the favourites hold (AR4: Qwen 2.1 is the app model `worker:qwen21-bfs`) — the seg's order only */
  favId: string;
  workflow: ImageWorkflow;
  /** the catalog model the edit runs (null = Qwen 2.1, the worker) */
  edit: EditModel | null;
  /** pictures in all, the photo included */
  max: number;
  /** how a prompt names the pictures (Qwen <imageN>; the edit models' own) */
  naming: "qwen" | EditNaming;
};
export const QWEN_FAV_ID = "worker:qwen21-bfs";
export const IMAGE_MODELS: readonly ImageModelView[] = [
  { key: "qwen", label: "Qwen 2.1", favId: QWEN_FAV_ID, workflow: "builtin:image", edit: null, max: 10, naming: "qwen" },
  ...EDIT_MODELS.map((m): ImageModelView => ({ key: m.key, label: m.label, favId: m.id, workflow: IMAGE_EDIT_WORKFLOW, edit: m, max: m.max, naming: m.naming })),
];
/** a stored / foreign key → the model (unknown → Qwen 2.1, the default) */
export const imageModelOf = (key: unknown): ImageModelView => IMAGE_MODELS.find((m) => m.key === key || (m.edit && m.edit.id === key)) ?? IMAGE_MODELS[0];
/** the face is required (Qwen 2.1's head swap is built on it); the edit models take any set */
export const faceRequired = (m: ImageModelView): boolean => m.edit === null;
/** the settings chosen per edit model ("" never: a value of the schema's options, or null = Auto — not sent) */
export type EditChoices = Partial<Record<EditModelKey, Record<string, string | null>>>;

// ── the words ────────────────────────────────────────────────────────────────────────────────────────────────────────
export const IMAGE_COPY = {
  // the inputs
  photo: "Photo",
  photoLine: "The person in it is replaced by her. The photo stays as it is.",
  photoLinePhone: "The person in it is replaced by her.",
  roles: { face: "Face", body: "Body", expressions: "Expressions", extra: "Extra" } as Record<CharacterRole, string>,
  /** AR1: the Face row's chip (Qwen 2.1's head swap is built on it) */
  faceNeeded: "needed by Qwen 2.1",
  faceNeededTip: "Qwen 2.1 swaps the head from this picture, so the face always goes.",
  /** AR1 / EX1: a slot with no picture (the dashed tile's tip, the menu's row) */
  leaveOut: "No picture",
  leaveOutMeta: "Nothing goes in; the pictures after it move up one.",
  leftOut: (role: string) => `${role}: no picture goes in · pick one`,
  /** EX1: a slot is a position — its tile opens the menu of all her pictures */
  slotTip: (name: string, slot: string) => `${name} · in the ${slot} slot · click for all her pictures`,
  /** EX1: under the slots, Qwen 2.1 only */
  qwenFaceNote: "A tight face picture works best in the first slot (Qwen 2.1 swaps the head).",
  /** EX1: her pictures in all (the slot menu's count) */
  ofHers: (n: number) => `${n} of hers`,
  /** EX1: the Extras row's toggles (her extras) */
  herExtraOn: (label: string, tag: string) => `${label} · goes in as ${tag} · click to leave it out`,
  herExtraOff: (label: string) => `${label} · click to send it`,
  herExtrasFull: "Five extras in all: leave one out to add another.",
  picturesFull: `${PICTURES_MAX} pictures in all, the photo included: leave one out to add another.`,
  clothing: "Clothing",
  clothingModes: { pick: "Pick", none: "None" }, // round 11 (RULE-actions): no "…"
  clothingNone: "No outfit picture: she wears what the person in the photo wears.",
  clothingPick: "Pick an outfit from her wardrobe in the Library.",
  clothingPicked: (name: string) => `Picked · ${name}`,
  clothingPickedLine: "Chosen by hand in the Library. She wears it in the swap.",
  openLibrary: "Open the Library",
  extras: "Extras",
  extrasCount: (n: number) => `${n} of ${EXTRAS_MAX}`,
  extrasLine: "Up to 5 more pictures: her extras, a prop, a pose, a place. Your notes say what each one is.",
  extrasFull: "Five extras: remove one to add another.",
  extrasAdd: "Add an extra picture",
  remove: (tag: string) => `Remove ${tag}`,
  notes: "Notes",
  notesPlaceholder: "What should change? e.g. same pose, her face and body; keep the background",
  how: "How it's made",
  how1: "Gemini 3.8 Flash writes the swap prompt from your notes and the pictures. Qwen 2.1 replaces the person in the photo with her.",
  size: (mp: number | null) => (mp === null ? `Comes out at ${IMAGE_DEFAULTS.megapixels} MP, the template's size, unless Size is set.` : `Comes out at ${mpText(mp)} (Advanced · Size).`),
  // the prompt pane
  prompt: "Prompt",
  prepPrice: "≈ $0.01",
  prepTip: "Gemini 3.8 Flash looks at the photo and her pictures and writes the swap prompt · ≈ $0.01 on your key · never the swap",
  before: "Prepare writes it from the photo, your notes and her pictures, or type your own.",
  beforeNoPhoto: "Pick a photo first. Prepare writes the prompt from it, or type your own.",
  preparing: `Preparing with ${IMAGE_MODEL}…`,
  prepared: (run: string, cost: string | null) => `Prepared with ${IMAGE_MODEL} · run ${run}${cost ? ` · ${cost}` : ""} · `,
  running: (run: string, cancelled: boolean) => `Sent as it reads · run ${run} · only ${IMAGE_MODEL} is paid, on your key${cancelled ? "; the prepared run is cancelled" : ""}`,
  /** AR1: the numbers follow what goes (imageSlotsOf) */
  placeholder: (said: string) => `Describe the swap, or press Prepare. A typed prompt goes to Qwen 2.1 exactly as it reads: ${said}.`,
  placeholderPhone: "Describe the swap, or tap Prepare.",
  placeholderNoPhoto: "The prompt lands here.",
  pictureChanged: "A picture changed since Prepare: the prompt still describes the old one. Prepare again, or edit it.",
  // the settings
  settings: "Settings",
  steps: "Steps",
  batch: "Batch",
  seed: "Seed",
  random: "random",
  advanced: "Advanced",
  lut: "LUT",
  sizeLabel: "Size",
  sizeTemplate: `${IMAGE_DEFAULTS.megapixels} MP · template`,
  sizeReset: "Template",
  // the price and Run
  breakdown: (batch: number, steps: number, perImage: string) => `${batch} × ${steps} steps × ${perImage} · ${IMAGE_MODEL} · your key`,
  pickPhotoPrice: "Pick a photo to see the price.",
  runTip: "Run · ⌘⏎ — on your key",
  // the stage
  stageSub: "The photo, until you run",
  runningSub: (run: string) => `run ${run} · ${IMAGE_MODEL}`,
  runningCard: `${IMAGE_MODEL} · running`,
  runningTime: (elapsed: string, usual: string) => `${elapsed} · usually ${usual}`,
  /** PG1: under the worker's own line */
  usually: (usual: string) => `usually ${usual}`,
  doneSub: (name: string, run: string, n: number, steps: number, cost: string | null) =>
    `${name ? `${name} · ` : ""}run ${run} · ${n === 1 ? "1 image" : `${n} images`} · ${steps} steps${cost ? ` · ${cost}` : ""}`,
  waitLine: "Her version lands next to it when you run.",
  waitLineBatch: (n: number) => `Her ${n} versions land next to it when you run.`,
  versionOf: (k: number, n: number) => (n > 1 ? `${k} of ${n}` : "Her version"),
  dropTitle: "Drop a photo here",
  dropLine: "or bring one in. Her version lands next to it after Run.",
  sources: ["Upload", "Library", "History", "Trending"] as const,
  pickerFoot: "The person in the photo is replaced by her. Nothing is spent until you press Run.",
  // §9 the phone
  ridesPhone: "The person in it is replaced by her.",
  // AR2 the model switch
  model: "Model",
  modelLine: {
    qwen: "Qwen 2.1 swaps the head in the photo on your GPU · on your key",
    nano: "Nano Banana 2 edits the photo with the pictures you pick · on your key",
    grok: "Grok Imagine Image 2.0 edits the photo with up to 4 pictures of hers · on your key",
    gpt: "GPT Image 2 edits the photo with the pictures you pick · on your key",
  } as Record<ImageModelKey, string>,
  modelLinePhone: { qwen: "Head swap · on your key", nano: "An edit · on your key", grok: "An edit, 5 pictures at most · on your key", gpt: "An edit · on your key" } as Record<ImageModelKey, string>,
  howEdit: (model: string) => `Gemini 3.8 Flash writes the prompt for ${model} from your notes and the pictures. ${model} edits the photo: the person in it becomes her.`,
  sizeEdit: "Its size and shape: the model's settings, under the prompt.",
  photoLineEdit: "The model edits it: the person in it becomes her.",
  prepTipEdit: (model: string) => `Gemini 3.8 Flash looks at the photo and her pictures and writes the prompt for ${model} · ≈ $0.01 on your key · never the edit`,
  preparingWith: (model: string) => `Preparing with ${model}…`,
  preparedWith: (model: string, run: string, cost: string | null) => `Prepared with ${model} · run ${run}${cost ? ` · ${cost}` : ""} · `,
  runningEdit: (model: string, run: string, cancelled: boolean) => `Sent as it reads · run ${run} · only ${model} is paid, on your key${cancelled ? "; the prepared run is cancelled" : ""}`,
  /** a prompt prepared for one model, the switch on another */
  writtenFor: (was: string, now: string) => `Prepared for ${was}: prepare again for ${now}, or run it as it reads.`,
  placeholderEdit: (model: string, said: string) => `Describe the edit, or press Prepare. A typed prompt goes to ${model} exactly as it reads: ${said}.`,
  placeholderPhoneEdit: "Describe the edit, or tap Prepare.",
  /** the edit models take every role as a choice; Qwen's face is locked */
  faceFree: "every picture is a choice",
  picturesFullOf: (max: number) => `${max} pictures in all, the photo included: leave one out to add another.`,
  overMax: (model: string, max: number, n: number) => `${model} takes ${max} pictures in all, the photo included: leave ${n - max} out.`,
  runTipEdit: "Run · ⌘⏎ — on your key",
  runningCardOf: (model: string) => `${model} · running`,
  runningSubOf: (run: string, model: string) => `run ${run} · ${model}`,
  doneSubEdit: (name: string, run: string, n: number, model: string, cost: string | null) =>
    `${name ? `${name} · ` : ""}run ${run} · ${n === 1 ? "1 image" : `${n} images`} · ${model}${cost ? ` · ${cost}` : ""}`,
  auto: "Auto",
  /** the price line of an edit model (AR2 — QP1's words) */
  editQuoted: (tier: string, model: string, total: string) => `${tier ? `${tier} · ` : ""}${model} · quoted on your key ${total}`,
  editListed: (tier: string, model: string, total: string) => `${tier ? `${tier} · ` : ""}${model} · ${total} · estimated`,
  /** Grok's schema: "Each input image is billed at $0.01" — the quote is asked without the pictures (they come from her) */
  perPicture: (n: number, rate: string) => ` + ${n} ${n === 1 ? "picture" : "pictures"} × ${rate}`,
} as const;
export const mpText = (mp: number): string => `${Number(mp.toFixed(2))} MP`;

// ── her pictures (EX1: the Face · Body · Expressions slots are positions; her extras toggles) ─────────────────────────────
export const tagOf = (n: number): string => `<image${n}>`;
const ORDINAL_TAGS = ["1st", "2nd", "3rd"];
/** AR2: picture n (1-based) as the model's prompt names it — Qwen <image2>, a plain list "2nd" (the writer says "the
 *  second picture"), Grok <IMAGE_1> (its schema's own, 0-based) */
export function tagFor(naming: ImageModelView["naming"], n: number): string {
  if (naming === "grok") return `<IMAGE_${n - 1}>`;
  if (naming === "ordinal") return ORDINAL_TAGS[n - 1] ?? `${n}th`;
  return tagOf(n);
}
const ORDINAL_WORDS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth"];
/** what goes and its number (AR1 — the fixed order swapGraph.swapRefsOf keeps for what is present): the photo
 *  <image1>, then the Face, Body and Expressions slots that hold a picture, the clothing when it goes, the extras (EX1:
 *  hers first, then the hand-added — `extras` counts both) — numbered 1..N with no gaps. `room` = how many more pictures
 *  fit (≤ 10 in all, the photo included). `said` names a slot holding another kind of her picture by what it is
 *  (`her "Full sheet"`) when `c` is given. */
export type ImageSlots = {
  tags: Partial<Record<CharacterRole | "photo" | "clothing", string>>;
  extras: string[];
  count: number;
  room: number;
  /** the placeholder's words: "<image1> is the photo, <image2> her face, …" */
  said: string;
};
const SAID: Record<JobRole | "photo" | "clothing", string> = {
  photo: "the photo", face: "her face", body: "her body", expressions: "her expressions", clothing: "the clothing",
};
/** EX1: a slot's picture in words when it is another kind of hers (`her "Full sheet"`, `her body picture`), else null */
const CROSS_SAID: Record<CharacterRole, string> = { face: "her face picture", body: "her body picture", expressions: "her expression sheet", extra: "" };
function crossSaid(slot: JobRole, a: CharacterAsset | null): string | null {
  if (!a || a.role === slot) return null;
  return a.role === EXTRA_ROLE ? `her "${extraLabelOf(a)}"` : CROSS_SAID[a.role];
}
export function imageSlotsOf(o: { picks: Picks; clothing: boolean; extras: number; /** AR2: the model's naming and cap (Qwen's by default) */ naming?: ImageModelView["naming"]; max?: number; /** EX1: her, for the words of a slot holding another kind */ c?: CharacterWithAssets | null }): ImageSlots {
  const naming = o.naming ?? "qwen";
  const max = o.max ?? PICTURES_MAX;
  const tags: ImageSlots["tags"] = {};
  const said: string[] = [];
  let n = 0;
  // a plain list is named in words ("the first picture is the photo, the second her face"); the tokens as they read
  const word = (k: number) => (naming === "ordinal" ? (k === 1 ? "the first picture" : `the ${ORDINAL_WORDS[k - 1] ?? `${k}th`}`) : tagFor(naming, k));
  const put = (k: JobRole | "photo" | "clothing", what?: string | null) => {
    tags[k] = tagFor(naming, ++n);
    said.push(`${word(n)} ${n === 1 ? "is " : ""}${what ?? SAID[k]}`);
  };
  put("photo");
  for (const role of IMAGE_ROLES) if (o.picks[role]) put(role, o.c ? crossSaid(role, herAssetOf(o.c, o.picks[role])) : null);
  if (o.clothing) put("clothing");
  const first = n + 1;
  const extras = Array.from({ length: Math.max(0, Math.min(o.extras, EXTRAS_MAX, max - n)) }, () => tagFor(naming, ++n));
  if (extras.length) said.push(extras.length === 1 ? `${word(first)} the extra` : `${word(first)}–${naming === "ordinal" ? (ORDINAL_WORDS[n - 1] ?? `${n}th`) : extras[extras.length - 1]} the extras`);
  return { tags, extras, count: n, room: Math.max(0, max - n), said: said.join(", ") };
}
/** the editor's chips by tag text (PromptEditor byTok): the photo, her pictures that go, the clothing when it goes, the
 *  extras — the same numbering the writer and Qwen read (imageSlotsOf) */
export function imageTokenThumbs(o: {
  photo: { url: string; name?: string | null } | null;
  picks: Picks;
  clothSent: { url: string; name?: string | null } | null;
  extras: readonly Extra[];
  /** AR2: the model's naming — a plain list has no tokens in its prompt (no chips) */
  naming?: ImageModelView["naming"];
  max?: number;
  /** EX1: her extras toggled on (they come before the hand-added extras) */
  herExtras?: readonly HerExtra[];
  /** EX1: her, for a slot holding another kind of hers (the chip says what it is: `her "Full sheet" in the face slot`) */
  c?: CharacterWithAssets | null;
}): Record<string, { thumb: string | null; title: string }> {
  const out: Record<string, { thumb: string | null; title: string }> = {};
  if (o.naming === "ordinal") return out;
  const all = allExtrasOf(o.herExtras ?? [], o.extras);
  const t = imageSlotsOf({ picks: o.picks, clothing: !!o.clothSent, extras: all.length, naming: o.naming, max: o.max });
  out[t.tags.photo as string] = { thumb: o.photo?.url ?? null, title: o.photo ? `The photo${o.photo.name ? ` · ${o.photo.name}` : ""}` : "The photo" };
  for (const role of IMAGE_ROLES) {
    const p = o.picks[role];
    const tag = t.tags[role];
    if (!p || !tag) continue;
    const cross = o.c ? crossSaid(role, herAssetOf(o.c, p)) : null;
    out[tag] = { thumb: p.url, title: cross ? `${cross} in the ${IMAGE_COPY.roles[role].toLowerCase()} slot` : `Her ${IMAGE_COPY.roles[role].toLowerCase()}${p.name ? ` · ${p.name}` : ""}` };
  }
  if (t.tags.clothing && o.clothSent) out[t.tags.clothing] = { thumb: o.clothSent.url, title: `Clothing${o.clothSent.name ? ` · ${o.clothSent.name}` : ""}` };
  all.forEach((x, i) => { if (t.extras[i]) out[t.extras[i]] = { thumb: x.url, title: `Extra · ${x.name}` }; });
  return out;
}
/** EX1: every extra that goes, in order — hers (by label) first, then the hand-added (≤ 5 together) */
export const allExtrasOf = (her: readonly HerExtra[], extras: readonly Extra[]): Extra[] =>
  [...her.map((x) => ({ url: x.url, name: x.label })), ...extras].slice(0, EXTRAS_MAX);
/** the clothing's tag and the extras' tags, in order (an empty slot is left out — the message script's rule) */
export function imageTagsOf(o: { clothing: boolean; extras: number; picks: Picks; naming?: ImageModelView["naming"]; max?: number }): { clothing: string | null; extras: string[] } {
  const t = imageSlotsOf({ picks: o.picks, clothing: o.clothing, extras: o.extras, naming: o.naming, max: o.max });
  return { clothing: t.tags.clothing ?? null, extras: t.extras };
}
/** the slots' defaults: per slot pickAsset's picture of its kind for the Qwen 2.1 worker (tagged with it → tagged
 *  "image" → ★) — the character node's rule for the Image built-in's swap step */
export function imageDefaultPicks(c: CharacterWithAssets): Picks {
  const out: Picks = {};
  for (const role of IMAGE_ROLES) {
    const won = pickAsset(c, role, { model: IMAGE_WORKER, kind: "image" });
    out[role] = won ? pickOfAsset(won.asset, won.rule) : null;
  }
  return out;
}
/** AR1: what Prepare and Run send per slot — an asset id of hers, any kind (a URL for a Library / Upload pick), or null =
 *  not sent; the face is never null for Qwen (left out when there is none: the run refuses in Qwen's words) — AR2: for
 *  an edit model (`faceFree`) a face left out is null too */
export function refAssetsOf(picks: Picks, o: { faceFree?: boolean } = {}): Partial<Record<JobRole, string | null>> {
  const out: Partial<Record<JobRole, string | null>> = {};
  for (const role of IMAGE_ROLES) {
    const p = picks[role];
    if (p) out[role] = p.assetId ?? p.url;
    else if (role !== "face" || o.faceFree) out[role] = null;
  }
  return out;
}

// ── EX1: a slot is a POSITION — its tile (the picture in it) and its menu (all of her pictures) ────────────────────────
/** the thumb's width for a picture at 56 high: her kind's (face 40 · body 52 · sheet 84), an extra by its shape (40–84) */
export function slotThumbWidth(a: Pick<CharacterAsset, "role" | "width" | "height"> | null, slot: JobRole, phone = false): number {
  const base: Record<JobRole, number> = phone ? { face: 46, body: 60, expressions: 96 } : { face: 40, body: 52, expressions: 84 };
  if (!a) return base[slot];
  if (a.role !== EXTRA_ROLE) return base[a.role as JobRole];
  const h = phone ? 64 : 56;
  const ar = a.width && a.height ? a.width / a.height : 1;
  return Math.round(Math.min(phone ? 96 : 84, Math.max(phone ? 46 : 40, h * ar)));
}
export type ImageSlotRow = {
  role: JobRole; label: string; tag: string;
  /** the picture in the slot (null = the dashed "No picture" tile) */
  cur: { url: string; title: string; star: boolean; fromRun: boolean; width: number; widthPhone: number; /** an extra's label / another kind's name under the tile */ caption: string | null } | null;
  emptyTitle: string; more: string; moreLabel: string;
  /** the Face on Qwen 2.1: its chip, and no "No picture" */
  locked: boolean;
};
/** a slot's row (EX1): its label, its tag (only when a picture goes), the picture in it — one of hers of any kind (an
 *  extra shows its label under the tile, another kind its name: "Body"), a Library / Upload pick, or "from the run" —,
 *  else the dashed tile; `+N` = the rest of her pictures, Library…, Upload */
export function imageSlotRowOf(c: CharacterWithAssets | null, role: JobRole, cur: RolePick | null | undefined, tag: string, m: Pick<ImageModelView, "edit"> = IMAGE_MODELS[0]): ImageSlotRow {
  const label = IMAGE_COPY.roles[role];
  const a = herAssetOf(c, cur ?? null);
  const total = herPictureCount(c);
  const hidden = Math.max(0, total - (a ? 1 : 0));
  const name = a ? (a.role === EXTRA_ROLE ? extraLabelOf(a) : a.label?.trim() || a.name?.trim() || IMAGE_COPY.roles[a.role]) : (cur?.name ?? label);
  const caption = a ? (a.role === EXTRA_ROLE ? extraLabelOf(a) : a.role !== role ? IMAGE_COPY.roles[a.role] : null) : null;
  return {
    role, label, tag: cur ? tag : "",
    cur: cur ? {
      url: cur.url,
      title: cur.fromRun ? `${name} · ${STUDIO_COPY.fromRun}` : IMAGE_COPY.slotTip(name, label),
      star: !!a && a.role !== EXTRA_ROLE && a.is_default,
      fromRun: !!cur.fromRun,
      width: slotThumbWidth(a, role),
      widthPhone: slotThumbWidth(a, role, true),
      caption,
    } : null,
    emptyTitle: IMAGE_COPY.leftOut(label),
    more: STUDIO_COPY.more(hidden),
    moreLabel: STUDIO_COPY.moreLabel(hidden),
    locked: role === "face" && m.edit === null,
  };
}
export type ImageSlotMenu = {
  title: string; tag: string; count: string; groups: SlotChoiceGroup[];
  /** "No picture" (null on the Face for Qwen 2.1 — its head swap is built on it) */
  none: { label: string; meta: string; on: boolean } | null;
};
/** a slot's menu (EX1 — the Video mode's SlotMenuBody pattern): ALL her pictures grouped (prepareView.slotChoicesOf: the
 *  slot's kind ★ first, the other kinds, her extras by label), then No picture (not on Qwen 2.1's Face), Library…, Upload */
export function imageSlotMenuOf(c: CharacterWithAssets | null, role: JobRole, cur: RolePick | null | undefined, tag: string, m: Pick<ImageModelView, "edit"> = IMAGE_MODELS[0]): ImageSlotMenu {
  const locked = role === "face" && m.edit === null;
  return {
    title: IMAGE_COPY.roles[role],
    tag: cur ? tag : "",
    count: IMAGE_COPY.ofHers(herPictureCount(c)),
    groups: slotChoicesOf(c, role, cur),
    none: locked ? null : { label: IMAGE_COPY.leaveOut, meta: IMAGE_COPY.leaveOutMeta, on: !cur },
  };
}

// ── the clothing (Pick… · None) ─────────────────────────────────────────────────────────────────────────────────────
export type OutfitPick = { id: string; url: string; name: string };
export type Clothing = { mode: "pick" | "none"; byHand: OutfitPick | null };
export const CLOTHING_MODES: readonly Clothing["mode"][] = ["pick", "none"];
/** what goes in as the clothing picture: the picked outfit; with None, nothing — unless she has a ★ default outfit (the
 *  workflow's character step sends it when no outfitId reaches it: `absent = the character's default` — a null the run
 *  route drops, so None cannot reach it; told in the row and in a prepared note) */
export function clothingOf(cl: Clothing, def: OutfitPick | null): { sent: OutfitPick | null; outfitId: string | null; fromDefault: boolean } {
  if (cl.mode === "pick" && cl.byHand) return { sent: cl.byHand, outfitId: cl.byHand.id, fromDefault: false };
  return { sent: null, outfitId: null, fromDefault: false }; // Fable: None = no outfit picture (the run reader keeps the explicit null)
}
export function clothingLineOf(cl: Clothing, def: OutfitPick | null): { head: string | null; line: string; picture: OutfitPick | null } {
  if (cl.mode === "pick") {
    return cl.byHand ? { head: IMAGE_COPY.clothingPicked(cl.byHand.name), line: IMAGE_COPY.clothingPickedLine, picture: cl.byHand } : { head: null, line: IMAGE_COPY.clothingPick, picture: null };
  }
  return { head: null, line: IMAGE_COPY.clothingNone, picture: null }; // Fable: None sends outfitId null = none (presets.ts keeps the explicit null)
}

// ── the extras ───────────────────────────────────────────────────────────────────────────────────────────────────────
export type Extra = { url: string; name: string };
export type ExtraTile = { key: string; url: string; name: string; tag: string };
/** EX1: one of her extras as a toggle in the Extras row (off by default; its label under it; its tag when it goes) */
export type HerExtraToggle = { assetId: string; url: string; label: string; on: boolean; tag: string; title: string; width: number };
/** the Extras row (EX1): her extras as toggles (by label, A–Z — the slot menu's order), then the hand-added extras' tiles
 *  with the tags they are read as (after her pictures that go, the clothing and her extras that go); one more fits while
 *  there are fewer than 5 in all (hers + the others) and the model's picture cap leaves room (`full` = the words when it
 *  does not) */
export function extraTilesOf(extras: readonly Extra[], clothingGoes: boolean, picks: Picks, m: Pick<ImageModelView, "naming" | "max"> = IMAGE_MODELS[0], her: { c?: CharacterWithAssets | null; on?: readonly HerExtra[] } = {}): {
  tiles: ExtraTile[]; toggles: HerExtraToggle[]; canAdd: boolean; count: string; full: string;
} {
  const on = (her.on ?? []).slice(0, EXTRAS_MAX);
  const list = extras.slice(0, Math.max(0, EXTRAS_MAX - on.length));
  const t = imageSlotsOf({ picks, clothing: clothingGoes, extras: on.length + list.length, naming: m.naming, max: m.max });
  const n = on.length + list.length;
  const canAdd = n < EXTRAS_MAX && t.room > 0;
  const mine = her.c ? [...assetsOf(her.c, EXTRA_ROLE)].sort((a, b) => extraLabelOf(a).localeCompare(extraLabelOf(b), "en", { sensitivity: "base", numeric: true })) : [];
  const toggles: HerExtraToggle[] = mine.map((a) => {
    const k = on.findIndex((x) => x.assetId === a.id);
    const tag = k >= 0 ? (t.extras[k] ?? "") : "";
    const label = extraLabelOf(a);
    // at least the hand-added extras' 56 (its <imageN> tag fits), wider for a sheet
    return { assetId: a.id, url: a.url, label, on: k >= 0, tag, title: k >= 0 ? IMAGE_COPY.herExtraOn(label, tag) : IMAGE_COPY.herExtraOff(label), width: Math.max(56, slotThumbWidth(a, "body")) };
  });
  return {
    tiles: list.map((x, i) => ({ key: `${i}:${x.url}`, url: x.url, name: x.name, tag: t.extras[on.length + i] ?? "" })),
    toggles,
    canAdd,
    count: IMAGE_COPY.extrasCount(n),
    full: n >= EXTRAS_MAX ? IMAGE_COPY.extrasFull : m.max === PICTURES_MAX ? IMAGE_COPY.picturesFull : IMAGE_COPY.picturesFullOf(m.max),
  };
}
/** one more extra (a sixth is refused — the workflow's `extras` takes 5; EX1: `herCount` of hers already go) */
export const withExtra = (extras: readonly Extra[], x: Extra, herCount = 0): Extra[] => (extras.length + herCount >= EXTRAS_MAX || extras.some((e) => e.url === x.url) ? [...extras] : [...extras, x]);
/** EX1: her extras with one toggled (on → off; off → on at the end, while fewer than 5 extras go in all); the rest kept */
export function toggledHerExtras(on: readonly HerExtra[], a: Pick<CharacterAsset, "id" | "url" | "label" | "name">, othersCount: number): HerExtra[] {
  if (on.some((x) => x.assetId === a.id)) return on.filter((x) => x.assetId !== a.id);
  if (on.length + othersCount >= EXTRAS_MAX) return [...on];
  return [...on, { assetId: a.id, url: a.url, label: extraLabelOf(a) }];
}

// ── the settings ─────────────────────────────────────────────────────────────────────────────────────────────────────
export type ImageSettings = { steps: number; batch: number; seed: string; lut: number; megapixels: number | null };
export const DEFAULT_IMAGE_SETTINGS: ImageSettings = { steps: IMAGE_DEFAULTS.steps, batch: IMAGE_DEFAULTS.batch, seed: "", lut: IMAGE_DEFAULTS.lut, megapixels: null };
const clampTo = (v: number, r: { min: number; max: number; step: number }) => {
  const x = Math.min(r.max, Math.max(r.min, Number.isFinite(v) ? v : r.min));
  return Math.round(Math.round(x / r.step) * r.step * 100) / 100;
};
/** a stored / foreign value → the settings (out-of-range values back in range; steps clamped to the slider's 40–80) */
export function looseImageSettings(v: unknown): ImageSettings {
  const o = isObj(v) ? v : {};
  const near = (n: number, opts: readonly number[]) => opts.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a), opts[0]);
  return {
    steps: typeof o.steps === "number" ? Math.round(clampTo(o.steps, STEP_RANGE)) : IMAGE_DEFAULTS.steps,
    batch: typeof o.batch === "number" ? near(Math.round(o.batch), BATCH_OPTIONS) : IMAGE_DEFAULTS.batch,
    seed: typeof o.seed === "string" ? o.seed.replace(/\D/g, "").slice(0, 10) : typeof o.seed === "number" && o.seed >= 0 ? String(Math.round(o.seed)) : "",
    lut: typeof o.lut === "number" ? clampTo(o.lut, LUT_RANGE) : IMAGE_DEFAULTS.lut,
    megapixels: typeof o.megapixels === "number" ? clampTo(o.megapixels, SIZE_RANGE) : null,
  };
}
export const lutText = (lut: number): string => lut.toFixed(2);
export const advancedEdited = (s: ImageSettings): boolean => s.lut !== IMAGE_DEFAULTS.lut || s.megapixels !== null;

// ── the price (pricing.ts: per image at the steps × the batch — the app's GPU) ─────────────────────────────────────
export type ImagePrice = { perImage: number; usd: number; breakdown: string; runPrice: string | null; seconds: number; usual: string };
/** `{batch} × {steps} steps × $0.064 · Qwen 2.1 · your key`; Run ≈ batch × per image. `rate` = the dry run's
 *  per image when it answered, else pricing.ts's estSwapUsd at the steps. No photo → "Pick a photo to see the price."; no
 *  prompt → "… · Run needs a prompt" */
export function imagePriceOf(o: { hasPhoto: boolean; hasPrompt: boolean; settings: ImageSettings; rate?: number | null }): ImagePrice {
  const { steps, batch } = o.settings;
  const perImage = o.rate && o.rate > 0 ? o.rate : estSwapUsd(steps, 1);
  const usd = perImage * batch;
  const seconds = estSwapSeconds(steps, batch);
  const usual = clock(seconds);
  if (!o.hasPhoto) return { perImage, usd, breakdown: IMAGE_COPY.pickPhotoPrice, runPrice: null, seconds, usual };
  const line = IMAGE_COPY.breakdown(batch, steps, rateText(perImage, false));
  return { perImage, usd, breakdown: o.hasPrompt ? line : line + STUDIO_COPY.needsPrompt, runPrice: approxUsd(usd), seconds, usual };
}
/** the dry run's estimate → the swap's price per image (the gpu step's usd over the batch); null = not known */
export function imageRateFromEstimate(est: { steps?: readonly { key?: unknown; kind?: unknown; usd?: unknown }[] } | null | undefined, batch: number): number | null {
  const s = (est?.steps ?? []).find((x) => x.kind === "gpu" || x.key === "swap");
  const usd = typeof s?.usd === "number" ? s.usd : 0;
  return batch > 0 && usd > 0 ? Math.round((usd / batch) * 1e6) / 1e6 : null;
}

// ── the edit models' settings and price (AR2) ────────────────────────────────────────────────────────────────────────
/** every picture that would go (the photo, her roles that go, the clothing, the extras) — uncapped: an edit model with a
 *  smaller cap than what is picked says how many to leave out (overMaxOf) */
export const picturesCountOf = (o: { picks: Picks; clothing: boolean; extras: number }): number =>
  1 + IMAGE_ROLES.filter((r) => !!o.picks[r]).length + (o.clothing ? 1 : 0) + Math.min(o.extras, EXTRAS_MAX); // EX1: `extras` = hers + the others
/** the model takes fewer pictures than are picked → the words (Prepare and Run wait), else null */
export function overMaxOf(m: ImageModelView, n: number): string | null {
  return n > m.max ? IMAGE_COPY.overMax(m.label, m.max, n) : null;
}
export type EditSettingRow = { key: string; label: string; value: string; current: string; options: readonly EditOption[]; edited: boolean };
const AUTO = "";
/** the model's settings as rows (Video's `sv-set` selects): the chosen value, else its default; "Auto" = no default (the
 *  model decides — nothing sent); `edited` = not the default (marked like Video's) */
export function editSettingRows(m: EditModel, chosen: Record<string, string | null> | null | undefined): EditSettingRow[] {
  return m.settings.map((spec) => {
    const v = editSettingValue(spec, chosen?.[spec.key]);
    const options = spec.default === null ? [{ value: AUTO, label: IMAGE_COPY.auto }, ...spec.options] : spec.options;
    const label = v === null ? IMAGE_COPY.auto : (spec.options.find((o) => o.value === v)?.label ?? v);
    return { key: spec.key, label: spec.label, value: label, current: v ?? AUTO, options, edited: v !== spec.default };
  });
}
/** a select's value → what the draft keeps ("" = Auto → null) */
export const editChoiceOf = (v: string): string | null => (v === AUTO ? null : v);
/** the words of the priced settings (not the ratio — it does not change the price): "1K" · "1K · Medium" · "1024 × 1024 · Medium" */
export function editTierOf(m: EditModel, chosen: Record<string, string | null> | null | undefined): string {
  return editSettingRows(m, chosen).filter((r) => r.key !== "aspect_ratio" && r.current !== AUTO).map((r) => r.value).join(" · ");
}
/** the dry run's model step → its price and whether it was quoted on the key (QP1); null = not known yet */
export type EditQuote = { usd: number; quoted: boolean; estimated: boolean };
export function editQuoteFromEstimate(est: { steps?: readonly { key?: unknown; kind?: unknown; usd?: unknown; text?: unknown; quoted?: unknown; partial?: unknown }[] } | null | undefined): EditQuote | null {
  const s = (est?.steps ?? []).find((x) => x.kind === "model");
  const usd = typeof s?.usd === "number" ? s.usd : 0;
  if (!s || !(usd > 0)) return null;
  const quoted = s.quoted === true;
  const text = typeof s.text === "string" ? s.text : "";
  return { usd: Math.round(usd * 1e6) / 1e6, quoted, estimated: quoted ? /quoted on your key ≈/.test(text) || s.partial === true : true };
}
/** "$0.03" (a quoted exact total — cents) */
const centsUsd = (usd: number): string | null => {
  const c = Math.round((Number.isFinite(usd) ? usd : 0) * 100);
  return c > 0 ? `$${(c / 100).toFixed(2)}` : null;
};
/** the edit model's price line and Run's figure (AR2, QP1's words): quoted → `1K · Nano Banana 2 · quoted on your key
 *  $0.028` (Run "$0.03"; token-billed → "≈"); before the dry run answers / not quoted → the price list's default tier
 *  `… · Nano Banana 2 · $0.028 · estimated`. Grok adds its per-picture charge in words (`+ 5 pictures × $0.01`). No
 *  photo → "Pick a photo to see the price."; no prompt → "… · Run needs a prompt" */
export function editPriceOf(o: { m: EditModel; chosen: Record<string, string | null> | null | undefined; hasPhoto: boolean; hasPrompt: boolean; pictures: number; quote: EditQuote | null }): ImagePrice & { quoted: boolean; tip: string } {
  const m = o.m;
  const per = o.quote ? o.quote.usd : m.listUsd;
  const extra = m.perPictureUsd ? m.perPictureUsd * o.pictures : 0;
  const usd = Math.round((per + extra) * 1e6) / 1e6;
  const quoted = !!o.quote?.quoted;
  const approx = !quoted || o.quote!.estimated || (!o.quote && m.listEstimated);
  const base = { perImage: per, usd, seconds: 0, usual: "" };
  if (!o.hasPhoto) return { ...base, breakdown: IMAGE_COPY.pickPhotoPrice, runPrice: null, quoted, tip: IMAGE_COPY.runTipEdit };
  const tier = editTierOf(m, o.chosen);
  const each = quoted && !o.quote!.estimated ? rateText(per, false) : `≈ ${rateText(per, false)}`;
  let line = quoted ? IMAGE_COPY.editQuoted(tier, m.label, each) : IMAGE_COPY.editListed(tier, m.label, m.listEstimated ? `≈ ${rateText(per, false)}` : rateText(per, false));
  if (extra > 0) line += IMAGE_COPY.perPicture(o.pictures, rateText(m.perPictureUsd!, false));
  const runPrice = approx ? approxUsd(usd) : centsUsd(usd);
  const tip = quoted ? (o.quote!.estimated ? STUDIO_COPY.estimatedTip : STUDIO_COPY.quotedTip) : IMAGE_COPY.runTipEdit;
  return { ...base, breakdown: o.hasPrompt ? line : line + STUDIO_COPY.needsPrompt, runPrice, quoted, tip };
}
/** the refusal under an edit model (it runs on the user's key): no key → Connect it on Settings; over the balance → Top up
 *  (studioView.refusalOf's words) */
export function editRefusalOf(label: string, o: { hasKey: boolean; balance: { usd: number; text: string } | null; usd: number; missing?: readonly ProviderId[] }): { kind: "nokey" | "balance"; text: string; action: string; href: string } | null {
  if (!o.hasKey) return { kind: "nokey", text: STUDIO_COPY.noKey(label), action: STUDIO_COPY.connect, href: STUDIO_KEYS_HREF };
  // PK1: the prompt writer's key; round 11 (SR2 follow-up): the model is named, never the provider
  const other = modelKeyRefusal(label, o.missing);
  if (other) return { kind: other.kind, text: other.text, action: other.action, href: other.href };
  const price = approxUsd(o.usd);
  if (o.balance && price && o.usd > o.balance.usd + 1e-9) return { kind: "balance", text: STUDIO_COPY.overBalance(o.balance.text, price), action: STUDIO_COPY.topUp, href: STUDIO_KEYS_HREF };
  return null;
}

// ── Prepare ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** the named steps while Prepare works (the definition's: who → message → write → final) */
export const IMAGE_PREP_STEPS: { base: string; model?: string; keys: string[] }[] = [
  { base: "Character", keys: ["who"] },
  { base: "Write the prompt", model: IMAGE_WRITER, keys: ["message", "write"] },
  { base: "Final prompt", keys: ["final"] },
];
export const imagePrepStepsOf = (steps: readonly { key: string; title: string; status: string }[] | null): StepLine[] => stepLinesOf(IMAGE_PREP_STEPS, steps);

export type ImagePrepareBody = {
  /** AR2: builtin:image (Qwen 2.1) or builtin:image-edit (an edit model) */
  workflow: ImageWorkflow;
  /** builtin:image-edit: the edit model's catalog id and its settings */
  model?: string;
  settings?: Record<string, string>;
  photo: string;
  character_id: string;
  /** a wardrobe outfit's id (Pick…), else null (None) */
  outfit_id: string | null;
  /** her picture per slot: an asset id of hers (any kind — EX1) or a URL; null = not sent (AR1 — every slot but the face) */
  pictures: Partial<Record<JobRole, string | null>>;
  /** EX1: her extras by id (→ `extraAssets`), before `extras` */
  extra_assets?: string[];
  extras: string[];
  /** → `task` (the notes) */
  task?: string;
  id?: string;
  dry_run?: boolean;
};
export function imagePrepareBodyOf(s: { photo: string; characterId: string; picks: Picks; outfitId: string | null; extras: readonly Extra[]; task: string; id?: string; /** AR2 */ model?: ImageModelKey; edit?: EditChoices; /** EX1 */ herExtras?: readonly HerExtra[] }): ImagePrepareBody {
  const m = imageModelOf(s.model ?? "qwen");
  const pictures: ImagePrepareBody["pictures"] = refAssetsOf(s.picks, { faceFree: !faceRequired(m) });
  const task = s.task.trim();
  const her = (s.herExtras ?? []).slice(0, EXTRAS_MAX).map((x) => x.assetId);
  return {
    workflow: m.workflow, photo: s.photo, character_id: s.characterId, outfit_id: s.outfitId, pictures, ...(her.length ? { extra_assets: her } : {}),
    extras: s.extras.slice(0, Math.max(0, EXTRAS_MAX - her.length)).map((x) => x.url),
    ...(task ? { task } : {}), ...(s.id ? { id: s.id } : {}),
    ...(m.edit ? { model: m.edit.id, settings: editSettingsBody(m.edit, s.edit?.[m.edit.key]) } : {}),
  };
}
/** the workflow's inputs for a preparation (the run's own keys: photo, characterId, refAssets, outfitId, extras, task;
 *  AR2: + model, settings for builtin:image-edit) */
export function imageWorkflowInputsOf(b: ImagePrepareBody): Obj {
  return {
    photo: b.photo,
    characterId: b.character_id,
    ...(Object.keys(b.pictures).length ? { refAssets: { ...b.pictures } } : {}),
    ...(b.extra_assets?.length ? { extraAssets: [...b.extra_assets] } : {}),
    outfitId: b.outfit_id,
    ...(b.extras.length ? { extras: [...b.extras] } : {}),
    ...(b.task ? { task: b.task } : {}),
    ...(b.workflow === IMAGE_EDIT_WORKFLOW && b.model ? { model: b.model, settings: { ...(b.settings ?? {}) } } : {}),
  };
}
export const IMAGE_NOTES = {
  replaced: (role: string) => `The ${role} is the one the workflow picked.`,
  roles: { face: "face picture", body: "body picture", expressions: "expression sheet", extra: "extra" } as Record<CharacterRole, string>,
  defaultOutfit: (name: string) => `Her ★ default outfit ${name} went in as <image5>: the Image workflow sends it when none is picked.`,
};
const outOf = (v: ViewLike, key: string): Obj => {
  const s = v.steps.find((x) => x.key === key);
  return s && isObj(s.outputs) ? s.outputs : {};
};
/** a paused preparation → the prompt (the `final` step's — what Qwen would read), the notes (a picture the workflow picked
 *  differently from the slot; her default outfit that went in with None), the prepared block */
export function imagePreparedOf(v: ViewLike, sent: { pictures: ImagePrepareBody["pictures"]; outfitId: string | null }, workflow: ImageWorkflow = IMAGE_WORKFLOW): PrepareAnswer {
  const prompt = str(outOf(v, IMAGE_PROMPT_STEP).prompt);
  const notes: string[] = [];
  const refs = outOf(v, "who").references;
  if (isObj(refs)) {
    for (const role of IMAGE_ROLES) {
      const r = refs[role];
      const url = isObj(r) && typeof r.url === "string" ? r.url : null;
      const want = sent.pictures[role];
      if (url && want && /^https?:/.test(want) && url !== want) notes.push(IMAGE_NOTES.replaced(IMAGE_NOTES.roles[role]));
    }
    const o = refs.outfit;
    if (!sent.outfitId && isObj(o) && typeof o.url === "string" && o.url) notes.push(IMAGE_NOTES.defaultOutfit(typeof o.name === "string" && o.name ? o.name : "—"));
  }
  return { run_id: v.id, workflow, inputs: { prompt }, notes, prepared: preparedOf(v), clip: null };
}

// ── the status block ─────────────────────────────────────────────────────────────────────────────────────────────────
export type ImagePrepared = {
  runId: string;
  /** the prompt as Prepare wrote it (the edits are marked against it; Revert puts it back) */
  text: string;
  cost: number;
  notes: string[];
  /** the pictures it was written from (photo, the three roles, the clothing, the extras) — a change adds the note */
  sig: string;
  cancelled?: boolean;
  /** AR2: the model it was written for (absent = Qwen 2.1, a draft from before) */
  model?: ImageModelKey;
};
/** what the prepared prompt was written from: a change after Prepare adds a one-line note (CLAUDE.md round 10: "an outfit,
 *  model or note change after Prepare gets a one-line note") */
export function imageSigOf(o: { photo: string | null; picks: Picks; clothing: string | null; extras: readonly Extra[]; /** EX1 */ herExtras?: readonly HerExtra[] }): string {
  const base: unknown[] = [o.photo, IMAGE_ROLES.map((r) => o.picks[r]?.url ?? null), o.clothing, o.extras.map((x) => x.url)];
  return JSON.stringify(o.herExtras?.length ? [...base, o.herExtras.map((x) => x.url)] : base);
}
/** Prepare's phase (Video's PrepPhase without a model: the Image mode has one) */
export type ImagePrepPhase = { state: "idle" } | { state: "preparing"; runId: string; steps: StepLine[] } | { state: "failed"; words: string; runId: string | null };
export type ImageStatus =
  | { kind: "before"; text: string }
  | { kind: "preparing"; text: string; steps: StepLine[] }
  | { kind: "prepared"; text: string; runId: string; href: string; edited: boolean; notes: { text: string; ink: boolean }[] }
  | { kind: "failed"; head: string; words: string; runId: string | null; href: string | null }
  | { kind: "running"; text: string }
  | { kind: "runFailed"; head: string; words: string; href: string }
  /** OS1: opened from a run (fromRow.openedLineOf) */
  | { kind: "opened"; line: OpenedLine };
export function imageStatusOf(o: {
  hasPhoto: boolean;
  prep: ImagePrepPhase;
  prepared: ImagePrepared | null;
  edited: boolean;
  sig: string;
  running: { runId: string; cancelledPrepared: boolean } | null;
  runFailed: { runId: string; words: string } | null;
  /** OS1: the opened run's line — after a preparation's, before the "before" words */
  opened?: OpenedLine | null;
  /** AR2: the model on the switch (absent = Qwen 2.1) */
  model?: ImageModelKey;
}): ImageStatus {
  const m = imageModelOf(o.model ?? "qwen");
  const edit = !!m.edit;
  if (o.running) return { kind: "running", text: edit ? IMAGE_COPY.runningEdit(m.label, runShortId(o.running.runId), o.running.cancelledPrepared) : IMAGE_COPY.running(runShortId(o.running.runId), o.running.cancelledPrepared) };
  if (o.prep.state === "preparing") return { kind: "preparing", text: edit ? IMAGE_COPY.preparingWith(m.label) : IMAGE_COPY.preparing, steps: o.prep.steps };
  if (o.prep.state === "failed") return { kind: "failed", head: STUDIO_COPY.notPrepared, words: STUDIO_COPY.notPreparedWords(o.prep.words), runId: o.prep.runId, href: o.prep.runId ? runHref(o.prep.runId) : null };
  if (o.runFailed) return { kind: "runFailed", head: STUDIO_COPY.runFailed, words: ` — ${o.runFailed.words}`, href: runHref(o.runFailed.runId) };
  if (o.prepared) {
    const notes: { text: string; ink: boolean }[] = o.prepared.notes.map((t) => ({ text: t, ink: false }));
    if (o.sig !== o.prepared.sig) notes.push({ text: IMAGE_COPY.pictureChanged, ink: true });
    const was = imageModelOf(o.prepared.model ?? "qwen");
    if (was.key !== m.key) notes.push({ text: IMAGE_COPY.writtenFor(was.label, m.label), ink: true });
    const text = was.edit ? IMAGE_COPY.preparedWith(was.label, runShortId(o.prepared.runId), prepCost(o.prepared.cost)) : IMAGE_COPY.prepared(runShortId(o.prepared.runId), prepCost(o.prepared.cost));
    return { kind: "prepared", text, runId: o.prepared.runId, href: runHref(o.prepared.runId), edited: o.edited, notes };
  }
  if (o.opened) return { kind: "opened", line: o.opened };
  return { kind: "before", text: o.hasPhoto ? IMAGE_COPY.before : IMAGE_COPY.beforeNoPhoto };
}

// ── what Run sends ───────────────────────────────────────────────────────────────────────────────────────────────────
/** ONE run of builtin:image: the photo, her (characterId + refAssets — asset ids or URLs), the clothing (`outfitId`: the
 *  picked outfit's id, null for None), the extras, the notes as `task`, `prompt` = the page's prompt EXACTLY (it skips the
 *  writer and ships as it reads), steps, batch, the seed when typed, LUT / Size when set; the page's run id */
export function imageRunBodyOf(s: {
  photo: string; characterId: string; picks: Picks; outfitId: string | null; extras: readonly Extra[]; task: string; prompt: string; settings: ImageSettings;
  /** AR2: the model on the switch (absent = Qwen 2.1) and the edit models' settings */
  model?: ImageModelKey; edit?: EditChoices;
  /** EX1: her extras toggled on (by id, before the extras) */
  herExtras?: readonly HerExtra[];
}, id: string): { ref: ImageWorkflow; body: { inputs: Obj; characterId: string; id: string } } {
  const m = imageModelOf(s.model ?? "qwen");
  const refAssets = refAssetsOf(s.picks, { faceFree: !faceRequired(m) }); // AR1: every slot explicit — null = not sent
  const task = s.task.trim();
  const her = (s.herExtras ?? []).slice(0, EXTRAS_MAX).map((x) => x.assetId);
  const hand = s.extras.slice(0, Math.max(0, EXTRAS_MAX - her.length)).map((x) => x.url);
  if (m.edit) {
    // AR2: ONE run of builtin:image-edit — the same pictures and words, the model and its settings (no steps / batch / seed)
    const inputs: Obj = {
      photo: s.photo,
      characterId: s.characterId,
      refAssets,
      ...(her.length ? { extraAssets: her } : {}),
      outfitId: s.outfitId,
      ...(hand.length ? { extras: hand } : {}),
      ...(task ? { task } : {}),
      prompt: s.prompt,
      model: m.edit.id,
      settings: editSettingsBody(m.edit, s.edit?.[m.edit.key]),
    };
    return { ref: IMAGE_EDIT_WORKFLOW, body: { inputs, characterId: s.characterId, id } };
  }
  const st = s.settings;
  const seed = st.seed.trim();
  const inputs: Obj = {
    photo: s.photo,
    characterId: s.characterId,
    ...(Object.keys(refAssets).length ? { refAssets } : {}),
    ...(her.length ? { extraAssets: her } : {}),
    outfitId: s.outfitId,
    ...(hand.length ? { extras: hand } : {}),
    ...(task ? { task } : {}),
    prompt: s.prompt,
    steps: st.steps,
    batch: st.batch,
    ...(/^\d{1,10}$/.test(seed) ? { seed: Number(seed) } : {}),
    ...(st.lut !== IMAGE_DEFAULTS.lut ? { lutStrength: st.lut } : {}),
    ...(st.megapixels !== null ? { megapixels: st.megapixels } : {}),
  };
  return { ref: IMAGE_WORKFLOW, body: { inputs, characterId: s.characterId, id } };
}

// ── the stage ────────────────────────────────────────────────────────────────────────────────────────────────────────
export type ImageRun = {
  runId: string;
  status: "running" | "done" | "failed";
  startedAt: number;
  /** the graded pictures (done) — the Feed shows all of a swap's */
  images: string[];
  error: string | null;
  characterName: string;
  steps: number;
  batch: number;
  /** the run's own cost when it has one, else the estimate */
  usd: number;
  photo: string | null;
  /** the swap row's live progress while it runs (useImage reads it — PG1); absent / null = nothing heard yet */
  progress?: SwapProgress | null;
  /** AR2: the model it ran on (absent = Qwen 2.1) */
  model?: ImageModelKey;
};
/** a run view's running gpu step → its generations row id (the row the worker's progress lands on), else null */
export function gpuRowOf(v: Obj): string | null {
  const steps = Array.isArray(v.steps) ? (v.steps as Obj[]) : [];
  const s = steps.find((x) => x.kind === "gpu" && x.status === "running" && typeof x.generationId === "string" && !!x.generationId);
  return s ? (s.generationId as string) : null;
}
/** a status answer's row → the run's progress (null = in flight, nothing heard yet) */
export const progressFromStatus = (row: { progress?: unknown } | null | undefined): SwapProgress | null => readProgress(row?.progress);
/** a running card's live part: the bar's number (null = no bar yet — the row is not known), the shimmer, the line */
export type ImageLive = { pct: number | null; sweep: boolean; line: string };
/** the running card's live part (see the header): no progress yet → the bar at 0 and the line as before Run's row */
export function imageLiveOf(r: Pick<ImageRun, "progress" | "startedAt">, now: number): ImageLive | null {
  if (!r.progress) return null;
  const v = progressOf(r.progress, { now, startedAt: r.startedAt });
  return { pct: v.pct, sweep: v.sweep, line: progressLine(IMAGE_MODEL, v) };
}
/** a run view → the stage's fields (the workflow's outputs `graded`; the cost the run recorded; a failed step's words) */
export function imageRunFromView(v: Obj): Partial<ImageRun> {
  const status = String(v.status ?? "");
  const outs = isObj(v.outputs) ? v.outputs : {};
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((u): u is string => typeof u === "string" && !!u) : typeof x === "string" && x ? [x] : []);
  // Qwen 2.1's `graded` (else `raw`); AR2: an edit model's `images` (else `image`)
  const images = list(outs.graded).length ? list(outs.graded) : list(outs.raw).length ? list(outs.raw) : list(outs.images).length ? list(outs.images) : list(outs.image);
  const cost = isObj(v.cost) ? (Number(v.cost.paidUsd) || 0) + (Number(v.cost.llmUsd) || 0) : 0;
  const failedStep = Array.isArray(v.steps) ? (v.steps as Obj[]).find((s) => s.status === "failed") : undefined;
  if (status === "done") return { status: "done", images, ...(cost > 0 ? { usd: cost } : {}) };
  if (status === "failed" || status === "cancelled") return { status: "failed", error: String(failedStep?.error ?? v.error ?? status) };
  return { status: "running" };
}
export type ImageStage =
  | { kind: "drop" }
  | { kind: "photo"; title: string; sub: string; wait: string }
  | { kind: "running"; title: string; sub: string; card: string; time: string; n: number; /** PG1: the bar's number (0 until the worker speaks) + the shimmer */ pct: number; sweep: boolean }
  | { kind: "done"; title: string; sub: string; images: string[] }
  | { kind: "failed"; title: string; sub: string; words: string };
export function imageStageOf(o: { hasPhoto: boolean; run: ImageRun | null; batch: number; now: number; /** AR2: an edit model on the switch (one picture, no batch) */ edit?: boolean }): ImageStage {
  const r = o.run;
  if (r) {
    const run = runShortId(r.runId);
    const em = imageModelOf(r.model ?? "qwen");
    if (em.edit) {
      // AR2: an edit model sends no progress — the time words only (no "usually": nothing measured yet)
      if (r.status === "running") return { kind: "running", title: STUDIO_COPY.stage, sub: IMAGE_COPY.runningSubOf(run, em.label), card: IMAGE_COPY.runningCardOf(em.label), time: clock((o.now - r.startedAt) / 1000), n: 1, pct: 0, sweep: false };
      if (r.status === "done") {
        const cost = r.usd > 0 ? rateText(r.usd, false) : null;
        return { kind: "done", title: STUDIO_COPY.sideBySide, sub: IMAGE_COPY.doneSubEdit(r.characterName, run, r.images.length, em.label, cost), images: r.images };
      }
      return { kind: "failed", title: STUDIO_COPY.stage, sub: IMAGE_COPY.runningSubOf(run, em.label), words: r.error ?? "" };
    }
    if (r.status === "running") {
      const usual = clock(estSwapSeconds(r.steps, r.batch));
      const live = imageLiveOf(r, o.now);
      // the worker has spoken: its words + the clock on the card, "usually …" under them; before: the card as it was
      if (live) return { kind: "running", title: STUDIO_COPY.stage, sub: IMAGE_COPY.runningSub(run), card: live.line, time: IMAGE_COPY.usually(usual), n: r.batch, pct: live.pct ?? 0, sweep: live.sweep };
      return { kind: "running", title: STUDIO_COPY.stage, sub: IMAGE_COPY.runningSub(run), card: IMAGE_COPY.runningCard, time: IMAGE_COPY.runningTime(clock((o.now - r.startedAt) / 1000), usual), n: r.batch, pct: 0, sweep: false };
    }
    if (r.status === "done") {
      const cost = r.usd > 0 ? rateText(r.usd, false) : null;
      return { kind: "done", title: STUDIO_COPY.sideBySide, sub: IMAGE_COPY.doneSub(r.characterName, run, r.images.length, r.steps, cost), images: r.images };
    }
    return { kind: "failed", title: STUDIO_COPY.stage, sub: IMAGE_COPY.runningSub(run), words: r.error ?? "" };
  }
  if (!o.hasPhoto) return { kind: "drop" };
  return { kind: "photo", title: STUDIO_COPY.stage, sub: IMAGE_COPY.stageSub, wait: o.batch > 1 && !o.edit ? IMAGE_COPY.waitLineBatch(o.batch) : IMAGE_COPY.waitLine };
}
export type ImageSessionTile = { runId: string; title: string; thumb: string | null; current: boolean; running: boolean; /** PG1: a running tile's bar (0 until the worker speaks); null = not running */ pct: number | null; sweep: boolean };
/** the session strip: the runs started here this visit, newest first — a swap run = its first image (the photo until then) */
export function imageSessionOf(runs: readonly ImageRun[], currentId: string | null): { head: string; tiles: ImageSessionTile[] } {
  const sorted = [...runs].sort((a, b) => b.startedAt - a.startedAt);
  const running = sorted.filter((r) => r.status === "running").length;
  return {
    head: STUDIO_COPY.session(sorted.length, running),
    tiles: sorted.map((r) => ({
      runId: r.runId,
      title: imageModelOf(r.model ?? "qwen").edit
        ? `run ${runShortId(r.runId)} · ${imageModelOf(r.model).label} · 1 image`
        : `run ${runShortId(r.runId)} · ${IMAGE_MODEL} · ${r.batch === 1 ? "1 image" : `${r.batch} images`} · ${r.steps} steps`,
      thumb: r.status === "done" && r.images[0] ? r.images[0] : r.photo,
      current: r.runId === currentId,
      running: r.status === "running",
      ...(() => {
        if (r.status !== "running") return { pct: null, sweep: false };
        if (imageModelOf(r.model ?? "qwen").edit) return { pct: 0, sweep: true }; // AR2: no progress from an edit model
        const live = imageLiveOf(r, r.startedAt);
        return { pct: live?.pct ?? 0, sweep: live?.sweep ?? false };
      })(),
    })),
  };
}

// ── Reuse: a run's view → the page ───────────────────────────────────────────────────────────────────────────────────
export type ImageReuse = {
  /** AR1: a slot the run left out = null; a slot the run's inputs do not name = absent (her default) */
  photo: string | null; characterId: string | null; refs: Partial<Record<JobRole, string | null>>; outfit: OutfitPick | null; extras: Extra[]; task: string; prompt: string;
  /** EX1: her extras the run sent (their ids, in order) */
  herExtras: string[];
  settings: ImageSettings;
  /** AR2: the model it ran on and, for an edit model, its settings */
  model: ImageModelKey;
  edit: Record<string, string | null> | null;
};
export function imageReuseOf(v: Obj): ImageReuse {
  const inputs = isObj(v.inputs) ? v.inputs : {};
  const steps = Array.isArray(v.steps) ? (v.steps as Obj[]) : [];
  const out = (k: string) => {
    const s = steps.find((x) => x.key === k && (x.mapIndex === null || x.mapIndex === undefined));
    return s && isObj(s.outputs) ? s.outputs : {};
  };
  const refsIn = isObj(inputs.refAssets) ? inputs.refAssets : {};
  const m = typeof inputs.model === "string" ? imageModelOf(inputs.model) : IMAGE_MODELS[0];
  const refs: ImageReuse["refs"] = {};
  for (const role of IMAGE_ROLES) {
    if (typeof refsIn[role] === "string") refs[role] = refsIn[role] as string;
    else if (refsIn[role] === null && (role !== "face" || m.edit)) refs[role] = null;
  }
  const setIn = isObj(inputs.settings) ? inputs.settings : {};
  const edit = m.edit ? Object.fromEntries(m.edit.settings.map((sp) => [sp.key, typeof setIn[sp.key] === "string" ? (setIn[sp.key] as string) : null])) : null;
  const who = out("who").references;
  const o = isObj(who) && isObj(who.outfit) ? who.outfit : null;
  const outfitId = typeof inputs.outfitId === "string" ? inputs.outfitId : null;
  const extras = Array.isArray(inputs.extras) ? (inputs.extras as unknown[]).filter((u): u is string => typeof u === "string").map((u) => ({ url: u, name: (u.split("/").pop() ?? "").split("?")[0] })) : [];
  return {
    photo: str(inputs.photo) || null,
    characterId: str(inputs.characterId) || null,
    refs,
    outfit: outfitId ? { id: outfitId, url: o && typeof o.url === "string" ? o.url : "", name: o && typeof o.name === "string" ? o.name : IMAGE_COPY.clothing } : null,
    extras,
    herExtras: Array.isArray(inputs.extraAssets) ? (inputs.extraAssets as unknown[]).filter((x): x is string => typeof x === "string" && !!x) : [],
    task: str(inputs.task),
    prompt: str(inputs.prompt) || str(out(IMAGE_PROMPT_STEP).prompt),
    settings: looseImageSettings({ steps: inputs.steps, batch: inputs.batch, seed: inputs.seed, lut: inputs.lutStrength, megapixels: inputs.megapixels }),
    model: m.key,
    edit,
  };
}

// ── the phone ────────────────────────────────────────────────────────────────────────────────────────────────────────
export { phoneTabsOf as imageTabsOf } from "@/components/studio/studioView";

/** the source line of the mode row (the Carousel's photo line, the same words) */
export { carouselSourceLineOf as imageSourceLineOf } from "@/components/studio/carouselView";
export type { StudioPhoto, RolePick, Prepared };
