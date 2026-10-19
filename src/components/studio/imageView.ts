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
//   - the prompt pane: the status block, the price (`{batch} × {steps} steps × $0.064 · Qwen 2.1 · billed by the app` —
//     the swap runs on the app's GPU, never "on your key"), the settings (Steps 20 ∣ 40 ∣ 60 ∣ 80, Batch 1 ∣ 2 ∣ 3, Seed,
//     Advanced: LUT, Size)
//   - Prepare: ONE run of builtin:image stopped after `final` (its finished prompt — the writer's answer behind the
//     template's fixed opening and the two appends), the answer → the prompt in the editor
//   - Run: ONE run of builtin:image with `prompt` = the page's prompt (the writer is skipped; the prompt ships as it reads)
//   - the stage (the photo as "The original", her version(s) beside it), the session strip, the phone's tabs
//   - PG1 (2026-10-19): the running card draws the worker's live progress (src/lib/progressView.ts) — the run view's gpu
//     step names its generations row; useImage reads that row's progress from GET /api/swap/status with the same 3 s
//     tick that reads the view; the card's bar fills by the worker's percent, its line reads
//     "Qwen 2.1 · sampling 42 of 80 · stage 2 of 3 · 0:48", "usually 1:50" under it; the session tile's 2 px bar too.

import { pickAsset, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { estSwapSeconds, estSwapUsd } from "@/lib/pricing";
import { runShortId } from "@/lib/displayIds";
import { clock } from "@/components/trending/copy/copyModel";
import { progressLine, progressOf, readProgress, type SwapProgress } from "@/lib/progressView";
import { approxUsd, rateText, runHref, stepLinesOf, STUDIO_COPY, type StepLine } from "@/components/studio/studioView";
import { pickOfAsset, prepCost, preparedOf, ROLES, type Picks, type Prepared, type PrepareAnswer, type RolePick, type ViewLike } from "@/components/studio/prepareView";
import type { StudioPhoto } from "@/components/studio/carouselView";
import type { OpenedLine } from "@/components/studio/fromRow";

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

// ── the words ────────────────────────────────────────────────────────────────────────────────────────────────────────
export const IMAGE_COPY = {
  // the inputs
  photo: "Photo",
  photoLine: "The person in it is replaced by her. The photo stays as it is.",
  photoLinePhone: "The person in it is replaced by her.",
  roles: { face: "Head", body: "Body", expressions: "Expressions" } as Record<CharacterRole, string>,
  clothing: "Clothing",
  clothingModes: { pick: "Pick…", none: "None" },
  clothingNone: "No outfit picture: she wears what the person in the photo wears.",
  clothingPick: "Pick an outfit from her wardrobe in the Library.",
  clothingPicked: (name: string) => `Picked · ${name}`,
  clothingPickedLine: "Chosen by hand in the Library. She wears it in the swap.",
  openLibrary: "Open the Library",
  extras: "Extras",
  extrasCount: (n: number) => `${n} of ${EXTRAS_MAX}`,
  extrasLine: "Up to 5 more pictures: a prop, a pose, a place. Your notes say what each one is.",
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
  prepTip: "Gemini 3.8 Flash looks at the photo and her pictures and writes the swap prompt · ≈ $0.01, paid by the app · never the swap",
  before: "Prepare writes it from the photo, your notes and her pictures, or type your own.",
  beforeNoPhoto: "Pick a photo first. Prepare writes the prompt from it, or type your own.",
  preparing: `Preparing with ${IMAGE_MODEL}…`,
  prepared: (run: string, cost: string | null) => `Prepared with ${IMAGE_MODEL} · run ${run}${cost ? ` · ${cost}` : ""} · `,
  running: (run: string, cancelled: boolean) => `Sent as it reads · run ${run} · only ${IMAGE_MODEL} is paid, by the app${cancelled ? "; the prepared run is cancelled" : ""}`,
  placeholder: "Describe the swap, or press Prepare. A typed prompt goes to Qwen 2.1 exactly as it reads: <image1> is the photo, <image2> her head, <image3> her body, <image4> her expressions.",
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
  breakdown: (batch: number, steps: number, perImage: string) => `${batch} × ${steps} steps × ${perImage} · ${IMAGE_MODEL} · billed by the app`,
  pickPhotoPrice: "Pick a photo to see the price.",
  runTip: "Run · ⌘⏎ — billed by the app",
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
} as const;
export const mpText = (mp: number): string => `${Number(mp.toFixed(2))} MP`;

// ── her pictures (the image roles; `head` = the character's face) ─────────────────────────────────────────────────────
/** the tag each picture is cited by — the writer's message and Qwen number them the same: the photo <image1>, the head
 *  <image2>, the body <image3>, the expressions <image4> (the workflow needs all three), the clothing <image5> when it goes,
 *  then the extras */
export const IMAGE_TAGS: Record<"photo" | CharacterRole, string> = { photo: "<image1>", face: "<image2>", body: "<image3>", expressions: "<image4>" };
export const tagOf = (n: number): string => `<image${n}>`;
/** the editor's chips by tag text (PromptEditor byTok): <image1> the photo, <image2> her head, <image3> her body, <image4> her
 *  expressions, <image5> the clothing when it goes, then the extras — the same numbering the writer and Qwen read */
export function imageTokenThumbs(o: {
  photo: { url: string; name?: string | null } | null;
  picks: Picks;
  clothSent: { url: string; name?: string | null } | null;
  extras: readonly Extra[];
}): Record<string, { thumb: string | null; title: string }> {
  const out: Record<string, { thumb: string | null; title: string }> = {};
  out[IMAGE_TAGS.photo] = { thumb: o.photo?.url ?? null, title: o.photo ? `The photo${o.photo.name ? ` · ${o.photo.name}` : ""}` : "The photo" };
  for (const role of ROLES) {
    const p = o.picks[role];
    out[IMAGE_TAGS[role]] = { thumb: p?.url ?? null, title: `Her ${IMAGE_COPY.roles[role].toLowerCase()}${p?.name ? ` · ${p.name}` : ""}` };
  }
  const tags = imageTagsOf({ clothing: !!o.clothSent, extras: o.extras.length });
  if (tags.clothing && o.clothSent) out[tags.clothing] = { thumb: o.clothSent.url, title: `Clothing${o.clothSent.name ? ` · ${o.clothSent.name}` : ""}` };
  o.extras.forEach((x, i) => { if (tags.extras[i]) out[tags.extras[i]] = { thumb: x.url, title: `Extra · ${x.name}` }; });
  return out;
}
/** the clothing's tag and the extras' tags, in order (an empty clothing slot is left out — the message script's rule) */
export function imageTagsOf(o: { clothing: boolean; extras: number }): { clothing: string | null; extras: string[] } {
  const first = o.clothing ? 6 : 5;
  return { clothing: o.clothing ? tagOf(5) : null, extras: Array.from({ length: Math.max(0, Math.min(o.extras, EXTRAS_MAX)) }, (_, i) => tagOf(first + i)) };
}
/** the slots' defaults: per role pickAsset's picture for the Qwen 2.1 worker (tagged with it → tagged "image" → ★) — the
 *  character node's rule for the Image built-in's swap step */
export function imageDefaultPicks(c: CharacterWithAssets): Picks {
  const out: Picks = {};
  for (const role of ROLES) {
    const won = pickAsset(c, role, { model: IMAGE_WORKER, kind: "image" });
    if (won) out[role] = pickOfAsset(won.asset, won.rule);
  }
  return out;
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
export function extraTilesOf(extras: readonly Extra[], clothingGoes: boolean): { tiles: ExtraTile[]; canAdd: boolean; count: string } {
  const list = extras.slice(0, EXTRAS_MAX);
  const tags = imageTagsOf({ clothing: clothingGoes, extras: list.length }).extras;
  return { tiles: list.map((x, i) => ({ key: `${i}:${x.url}`, url: x.url, name: x.name, tag: tags[i] })), canAdd: list.length < EXTRAS_MAX, count: IMAGE_COPY.extrasCount(list.length) };
}
/** one more extra (a sixth is refused — the workflow's `extras` takes 5) */
export const withExtra = (extras: readonly Extra[], x: Extra): Extra[] => (extras.length >= EXTRAS_MAX || extras.some((e) => e.url === x.url) ? [...extras] : [...extras, x]);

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
/** `{batch} × {steps} steps × $0.064 · Qwen 2.1 · billed by the app`; Run ≈ batch × per image. `rate` = the dry run's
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

// ── Prepare ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** the named steps while Prepare works (the definition's: who → message → write → final) */
export const IMAGE_PREP_STEPS: { base: string; model?: string; keys: string[] }[] = [
  { base: "Character", keys: ["who"] },
  { base: "Write the prompt", model: IMAGE_WRITER, keys: ["message", "write"] },
  { base: "Final prompt", keys: ["final"] },
];
export const imagePrepStepsOf = (steps: readonly { key: string; title: string; status: string }[] | null): StepLine[] => stepLinesOf(IMAGE_PREP_STEPS, steps);

export type ImagePrepareBody = {
  workflow: typeof IMAGE_WORKFLOW;
  photo: string;
  character_id: string;
  /** a wardrobe outfit's id (Pick…), else null (None) */
  outfit_id: string | null;
  /** her pictures per role (head = face): an asset id or a URL */
  pictures: { face?: string; body?: string; expressions?: string };
  extras: string[];
  /** → `task` (the notes) */
  task?: string;
  id?: string;
  dry_run?: boolean;
};
export function imagePrepareBodyOf(s: { photo: string; characterId: string; picks: Picks; outfitId: string | null; extras: readonly Extra[]; task: string; id?: string }): ImagePrepareBody {
  const pictures: ImagePrepareBody["pictures"] = {};
  for (const role of ROLES) {
    const p = s.picks[role];
    if (p) pictures[role] = p.assetId ?? p.url;
  }
  const task = s.task.trim();
  return {
    workflow: IMAGE_WORKFLOW, photo: s.photo, character_id: s.characterId, outfit_id: s.outfitId, pictures, extras: s.extras.slice(0, EXTRAS_MAX).map((x) => x.url),
    ...(task ? { task } : {}), ...(s.id ? { id: s.id } : {}),
  };
}
/** the workflow's inputs for a preparation (the run's own keys: photo, characterId, refAssets, outfitId, extras, task) */
export function imageWorkflowInputsOf(b: ImagePrepareBody): Obj {
  return {
    photo: b.photo,
    characterId: b.character_id,
    ...(Object.keys(b.pictures).length ? { refAssets: { ...b.pictures } } : {}),
    outfitId: b.outfit_id,
    ...(b.extras.length ? { extras: [...b.extras] } : {}),
    ...(b.task ? { task: b.task } : {}),
  };
}
export const IMAGE_NOTES = {
  replaced: (role: string) => `The ${role} is the one the workflow picked.`,
  roles: { face: "head picture", body: "body picture", expressions: "expression sheet" } as Record<CharacterRole, string>,
  defaultOutfit: (name: string) => `Her ★ default outfit ${name} went in as <image5>: the Image workflow sends it when none is picked.`,
};
const outOf = (v: ViewLike, key: string): Obj => {
  const s = v.steps.find((x) => x.key === key);
  return s && isObj(s.outputs) ? s.outputs : {};
};
/** a paused preparation → the prompt (the `final` step's — what Qwen would read), the notes (a picture the workflow picked
 *  differently from the slot; her default outfit that went in with None), the prepared block */
export function imagePreparedOf(v: ViewLike, sent: { pictures: ImagePrepareBody["pictures"]; outfitId: string | null }): PrepareAnswer {
  const prompt = str(outOf(v, IMAGE_PROMPT_STEP).prompt);
  const notes: string[] = [];
  const refs = outOf(v, "who").references;
  if (isObj(refs)) {
    for (const role of ROLES) {
      const r = refs[role];
      const url = isObj(r) && typeof r.url === "string" ? r.url : null;
      const want = sent.pictures[role];
      if (url && want && /^https?:/.test(want) && url !== want) notes.push(IMAGE_NOTES.replaced(IMAGE_NOTES.roles[role]));
    }
    const o = refs.outfit;
    if (!sent.outfitId && isObj(o) && typeof o.url === "string" && o.url) notes.push(IMAGE_NOTES.defaultOutfit(typeof o.name === "string" && o.name ? o.name : "—"));
  }
  return { run_id: v.id, workflow: IMAGE_WORKFLOW, inputs: { prompt }, notes, prepared: preparedOf(v), clip: null };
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
};
/** what the prepared prompt was written from: a change after Prepare adds a one-line note (CLAUDE.md round 10: "an outfit,
 *  model or note change after Prepare gets a one-line note") */
export function imageSigOf(o: { photo: string | null; picks: Picks; clothing: string | null; extras: readonly Extra[] }): string {
  return JSON.stringify([o.photo, ROLES.map((r) => o.picks[r]?.url ?? null), o.clothing, o.extras.map((x) => x.url)]);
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
}): ImageStatus {
  if (o.running) return { kind: "running", text: IMAGE_COPY.running(runShortId(o.running.runId), o.running.cancelledPrepared) };
  if (o.prep.state === "preparing") return { kind: "preparing", text: IMAGE_COPY.preparing, steps: o.prep.steps };
  if (o.prep.state === "failed") return { kind: "failed", head: STUDIO_COPY.notPrepared, words: STUDIO_COPY.notPreparedWords(o.prep.words), runId: o.prep.runId, href: o.prep.runId ? runHref(o.prep.runId) : null };
  if (o.runFailed) return { kind: "runFailed", head: STUDIO_COPY.runFailed, words: ` — ${o.runFailed.words}`, href: runHref(o.runFailed.runId) };
  if (o.prepared) {
    const notes: { text: string; ink: boolean }[] = o.prepared.notes.map((t) => ({ text: t, ink: false }));
    if (o.sig !== o.prepared.sig) notes.push({ text: IMAGE_COPY.pictureChanged, ink: true });
    return { kind: "prepared", text: IMAGE_COPY.prepared(runShortId(o.prepared.runId), prepCost(o.prepared.cost)), runId: o.prepared.runId, href: runHref(o.prepared.runId), edited: o.edited, notes };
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
}, id: string): { ref: typeof IMAGE_WORKFLOW; body: { inputs: Obj; characterId: string; id: string } } {
  const refAssets: Record<string, string> = {};
  for (const role of ROLES) {
    const p = s.picks[role];
    if (p) refAssets[role] = p.assetId ?? p.url;
  }
  const st = s.settings;
  const task = s.task.trim();
  const seed = st.seed.trim();
  const inputs: Obj = {
    photo: s.photo,
    characterId: s.characterId,
    ...(Object.keys(refAssets).length ? { refAssets } : {}),
    outfitId: s.outfitId,
    ...(s.extras.length ? { extras: s.extras.slice(0, EXTRAS_MAX).map((x) => x.url) } : {}),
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
  const images = list(outs.graded).length ? list(outs.graded) : list(outs.raw);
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
export function imageStageOf(o: { hasPhoto: boolean; run: ImageRun | null; batch: number; now: number }): ImageStage {
  const r = o.run;
  if (r) {
    const run = runShortId(r.runId);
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
  return { kind: "photo", title: STUDIO_COPY.stage, sub: IMAGE_COPY.stageSub, wait: o.batch > 1 ? IMAGE_COPY.waitLineBatch(o.batch) : IMAGE_COPY.waitLine };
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
      title: `run ${runShortId(r.runId)} · ${IMAGE_MODEL} · ${r.batch === 1 ? "1 image" : `${r.batch} images`} · ${r.steps} steps`,
      thumb: r.status === "done" && r.images[0] ? r.images[0] : r.photo,
      current: r.runId === currentId,
      running: r.status === "running",
      ...(() => {
        if (r.status !== "running") return { pct: null, sweep: false };
        const live = imageLiveOf(r, r.startedAt);
        return { pct: live?.pct ?? 0, sweep: live?.sweep ?? false };
      })(),
    })),
  };
}

// ── Reuse: a run's view → the page ───────────────────────────────────────────────────────────────────────────────────
export type ImageReuse = {
  photo: string | null; characterId: string | null; refs: Partial<Record<CharacterRole, string>>; outfit: OutfitPick | null; extras: Extra[]; task: string; prompt: string;
  settings: ImageSettings;
};
export function imageReuseOf(v: Obj): ImageReuse {
  const inputs = isObj(v.inputs) ? v.inputs : {};
  const steps = Array.isArray(v.steps) ? (v.steps as Obj[]) : [];
  const out = (k: string) => {
    const s = steps.find((x) => x.key === k && (x.mapIndex === null || x.mapIndex === undefined));
    return s && isObj(s.outputs) ? s.outputs : {};
  };
  const refsIn = isObj(inputs.refAssets) ? inputs.refAssets : {};
  const refs: ImageReuse["refs"] = {};
  for (const role of ROLES) if (typeof refsIn[role] === "string") refs[role] = refsIn[role] as string;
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
    task: str(inputs.task),
    prompt: str(inputs.prompt) || str(out(IMAGE_PROMPT_STEP).prompt),
    settings: looseImageSettings({ steps: inputs.steps, batch: inputs.batch, seed: inputs.seed, lut: inputs.lutStrength, megapixels: inputs.megapixels }),
  };
}

// ── the phone ────────────────────────────────────────────────────────────────────────────────────────────────────────
export { phoneTabsOf as imageTabsOf } from "@/components/studio/studioView";

/** the source line of the mode row (the Carousel's photo line, the same words) */
export { carouselSourceLineOf as imageSourceLineOf } from "@/components/studio/carouselView";
export type { StudioPhoto, RolePick, Prepared };
