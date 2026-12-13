// SB1 (2026-12-13, Adam — OWNER ONLY, local branch feat/sheet-builder): the Sheet builder's PURE plan. Client-safe (types
// and words only): the panel, the server and the golden (scripts/sheet-builder-golden.mts) read it.
//
// The method proven on 2026-12-13 for Aria (docs: the run ids and verdicts of that day — Seedream 5.5 Edit, 4K):
//   · no angle is ever generated from scratch: each new step is ONE Seedream 5.5 Edit of the NEAREST validated picture
//     (@Image1), only the head angle, the camera angle or the pose changes;
//   · the rotation goes in small steps — face: front → three-quarter → profile; body: front → three-quarter → side → back;
//   · her validated face front (01) and three-quarter view always ride as identity references;
//   · the prompt = her identity card (a concrete face description, kept with her) + the step's fixed instruction;
//   · the opposite side (03 right profile, 10 body right side) is the validated left one MIRRORED — free;
//   · only 01 (face front) and 08 (body front) start from scratch / an upload, never here.
// Video (Seedance 360) comes at the very end and never as a source of angles — not this panel's job.

import { slotDef } from "@/lib/characterSlots";
import type { CharacterAsset, CharacterRole } from "@/lib/characters";

/** the one engine: Seedream 5.5 Edit at 4K 3:4 (≈ $0.06–0.07 a picture; the estimate route says the real figure) */
export const SHEET_MODEL = "bytedance/seedream-v5.5/edit";
export const SHEET_MODEL_NAME = "Seedream 5.5 Edit";
export const SHEET_SIZE = "2448*3264";
/** the most pictures one call takes (the model's own limit) */
export const SHEET_MAX_IMAGES = 10;
/** the identity card's limits */
export const CARD_FACE_MIN = 40;
export const CARD_FACE_MAX = 2000;
export const CARD_LOOK_MAX = 1200;

/** a step of the builder: a numbered slot ("01" … "18") or one of the two extras the method needs */
export type StepKey = string;
export type SheetStep = {
  key: StepKey;
  /** 1–18; null = an extra (stored as an extra labelled `label`) */
  slot: number | null;
  /** the slot's fixed name, or the extra's label when it is stored */
  label: string;
  /** "02 · Left profile" · "¾ · Three-quarter view" */
  title: string;
  /** made from scratch or uploaded (01, 08) — never generated here */
  start?: true;
  /** the step edited (@Image1) */
  source?: StepKey;
  /** more references the step needs validated (beside 01 and the three-quarter view, which always ride) */
  refs?: readonly StepKey[];
  /** the free horizontal mirror of a validated step */
  mirrorOf?: StepKey;
  /** false = the mirror is its only way (03, 10) */
  generate: boolean;
  /** the step's fixed instruction (what changes) */
  change: string;
};

/** the extras' keys and how a stored extra is recognised (its label) */
export const TQ = "tq";
export const BODY_TQ = "btq";
export const FACE_FRONT = "01";
const TQ_LABEL = "Three-quarter view";
const BODY_TQ_LABEL = "Body three-quarter";
const QUARTER_RE = /three[\s-]?quarters?|3\/4|¾/i;
const BODY_RE = /\bbody\b|full[\s-]?length/i;

const FACE_FRAME = "Framing: the same head-and-shoulders close-up as @Image1, from just above the top of her head down to her upper chest.";
const MILD = "The change is natural and mild, only a small step away from her relaxed neutral face; nothing exaggerated, no pout, no raised eyebrows, no wide eyes.";
const BODY_KEEP = "Keep her figure exactly as in @Image1, every proportion: her bust, her waist, her hips, her bottom and her thighs keep exactly their size and shape; do not slim her, do not make her bust or her hips smaller.";
const FULL_FRAME = "Full-length framing, from the top of her head to her feet, with some empty background above her head and below her feet.";

const nn = (n: number) => String(n).padStart(2, "0");
const slotStep = (n: number, s: Omit<SheetStep, "key" | "slot" | "label" | "title" | "generate"> & { generate?: boolean }): SheetStep => {
  const def = slotDef(n);
  return { key: nn(n), slot: n, label: def?.name ?? "", title: `${nn(n)} · ${def?.name ?? ""}`, generate: s.generate ?? !s.start, ...s };
};

/** The steps in the method's order: 01 and 08 first (uploads), then her three-quarter view, the face angles and
 *  expressions, then the body (three-quarter → side → back), the framings and the relaxed poses. The default
 *  instructions come from the 2026-12-13 Aria run (her outfit words left to her identity card). */
export const SHEET_STEPS: readonly SheetStep[] = [
  slotStep(1, { start: true, change: "" }),
  slotStep(8, { start: true, change: "" }),
  {
    key: TQ, slot: null, label: TQ_LABEL, title: `¾ · ${TQ_LABEL}`, source: FACE_FRONT, generate: true,
    change:
      "Change only the angle of her head and shoulders: a three-quarter view, her head and shoulders turned about 45 degrees towards the left side of the picture; her eyes come back to look into the camera. " +
      `${FACE_FRAME} Calm, neutral, closed-mouth expression.`,
  },
  slotStep(2, {
    source: TQ,
    change:
      "Change only the angle of her head and shoulders: she turns further, to an exact side profile facing the left side of the picture, a full 90 degrees from the camera. " +
      "The camera sees the side of her face in pure profile: one eye only, seen from the side with its lashes; the line of her forehead, her nose bridge, the tip of her nose, her lips and her chin stand out against the background; her ear is partly behind her hair. " +
      "Framing: a head-and-shoulders close-up, from just above the top of her head down to her upper chest. Her hair falls down her back behind her shoulder. Calm, neutral, closed-mouth expression, looking straight ahead towards the left edge of the picture.",
  }),
  slotStep(3, { mirrorOf: "02", generate: false, change: "" }),
  slotStep(4, {
    source: FACE_FRONT,
    change:
      "Change only the camera angle: the camera is raised well above her eye level and points down at her face, so we see more of the top of her head and her forehead; her head is upright, not tilted to either side, and she looks up into the camera. " +
      "Seen from above, her forehead and the top of her head look slightly larger and her chin slightly smaller; her eyes, nose and lips keep exactly their shape. " +
      `${FACE_FRAME} Calm, soft, closed-mouth expression.`,
  }),
  slotStep(5, {
    source: FACE_FRONT,
    change:
      "Change only the camera angle: the camera is below her face, at the height of her chest, looking up at her; she looks slightly down into the camera. Seen from below, the underside of her chin and jaw shows and her face is slightly foreshortened; her head is not tilted to either side; her eyes, nose and lips keep exactly their shape. " +
      `${FACE_FRAME} Calm, soft, closed-mouth expression.`,
  }),
  slotStep(14, {
    source: FACE_FRONT,
    change: `Change one thing: a soft closed-lip smile, the corners of her mouth lifting slightly, her eyes relaxed and on the camera. ${MILD} ${FACE_FRAME}`,
  }),
  slotStep(15, {
    source: FACE_FRONT,
    change:
      "Change one thing: her head stays still and faces the camera, but she is not looking at the camera: her eyes glance sideways towards the left edge of the picture, the irises sitting in the left-hand corners of both eyes. Relaxed mouth, lips closed. " +
      `${MILD} ${FACE_FRAME}`,
  }),
  slotStep(16, {
    source: FACE_FRONT,
    mirrorOf: "15",
    change:
      "Change one thing: her head stays still and faces the camera, but she is not looking at the camera: her eyes glance sideways towards the right edge of the picture, the irises sitting in the right-hand corners of both eyes. Relaxed mouth, lips closed. " +
      `${MILD} ${FACE_FRAME}`,
  }),
  slotStep(17, {
    source: FACE_FRONT,
    change:
      "Change one thing: her head stays upright and level and still faces the camera, the chin not lowered; only her eyes look down towards the bottom edge of the picture, her upper eyelids lowered so that we see her lashes. Her brows stay smooth and relaxed, no frown; a calm, soft, peaceful face, lips closed and relaxed. " +
      FACE_FRAME,
  }),
  slotStep(18, {
    source: FACE_FRONT,
    change:
      "Change only her head and her gaze: her face still points almost at the camera, her chin lifted very slightly, and her eyes look up and away towards the upper left corner of the picture, not at the camera, with a soft, dreamy, closed-mouth expression. " +
      FACE_FRAME,
  }),
  {
    key: BODY_TQ, slot: null, label: BODY_TQ_LABEL, title: `¾ · ${BODY_TQ_LABEL}`, source: "08", generate: true,
    change:
      "Change only the direction she faces: she turns her whole body about 45 degrees towards the left side of the picture, a three-quarter view; her head follows her body and her eyes come back to look into the camera; both arms hang relaxed at her sides. " +
      `${BODY_KEEP} ${FULL_FRAME} Calm, neutral, closed-mouth expression.`,
  },
  slotStep(9, {
    source: BODY_TQ,
    refs: ["08"],
    change:
      "Change only the direction she faces: she now stands straight with her whole body turned a full 90 degrees so that she faces the left side of the picture. The camera sees her body exactly from the side: the side profile of her bust, belly, bottom and legs, both arms hanging relaxed at her sides. " +
      "Her head is in pure profile looking straight ahead towards the left edge of the picture: one eye only, her nose bridge, the tip of her nose, her lips and her chin; calm, neutral, closed-mouth expression. Her hair falls down her back. " +
      `${BODY_KEEP} ${FULL_FRAME}`,
  }),
  slotStep(10, { mirrorOf: "09", generate: false, change: "" }),
  slotStep(11, {
    source: "09",
    refs: ["08"],
    change:
      "Change only the direction she faces: she turns further, so that her back is to the camera: the camera sees her exactly from behind — the back of her head and her hair, her shoulders, her back, her bottom and the backs of her legs — both arms hanging relaxed at her sides; her face does not show. " +
      `${BODY_KEEP} ${FULL_FRAME}`,
  }),
  slotStep(6, {
    source: "08",
    change:
      "Change only the framing: a tight bust-up portrait seen from the front; the picture starts just above the top of her head and ends just under her bust; both breasts are fully in the picture and her waist is not. " +
      "Same pose, same light; her face looks into the camera. Do not make her bust smaller or flatter. Calm, neutral, closed-mouth expression.",
  }),
  slotStep(7, {
    source: "08",
    change:
      "Change only the framing: a half-body picture seen from the front, from just above the top of her head down to her hips. Same pose, same light; her face looks into the camera. Do not make her bust smaller or flatter. Calm, neutral, closed-mouth expression.",
  }),
  slotStep(12, {
    source: "08",
    change:
      "Change only her pose: a relaxed, natural stance, nothing stiff, no fashion pose — her weight on one leg, her right hand resting lightly on her hip, her other arm hanging loosely, a soft closed-lip smile, her head facing the camera and her eyes on the camera. " +
      `${BODY_KEEP} Same full-length framing as @Image1, from the top of her head to her feet.`,
  }),
  slotStep(13, {
    source: "12",
    change:
      "Change only her arms and her head: her hand leaves her hip and both arms now hang loosely and relaxed at her sides; she keeps her weight on one leg. She turns her head slightly towards the left side of the picture and looks away from the camera towards the left side of the picture, calm, soft, closed-mouth expression. " +
      `${BODY_KEEP} Same full-length framing as @Image1, from the top of her head to her feet.`,
  }),
];

const BY_KEY: ReadonlyMap<StepKey, SheetStep> = new Map(SHEET_STEPS.map((s) => [s.key, s]));
export const stepOf = (key: unknown): SheetStep | null => (typeof key === "string" ? BY_KEY.get(key) ?? null : null);

/** what @Image1 is, by the step it comes from — the prompt's first sentence */
const SOURCE_WORDS: Readonly<Record<StepKey, string>> = {
  "01": "a close-up photograph of this young woman's face, seen from the front",
  [TQ]: "a photograph of this young woman seen in three-quarter view, turned towards the left side of the picture",
  "08": "a full-length photograph of this young woman standing, seen from the front",
  [BODY_TQ]: "a full-length photograph of this young woman standing, her body turned partly towards the left side of the picture",
  "09": "a full-length photograph of this young woman standing, her whole body turned to face the left side of the picture",
  "12": "a full-length photograph of this young woman standing relaxed, her hand on her hip",
};

// ── her pictures → the steps' pictures ──────────────────────────────────────────────────────────────────────────────
export type StepPicture = Pick<CharacterAsset, "id" | "url" | "width" | "height">;
type Assets = Partial<Record<CharacterRole, readonly CharacterAsset[]>>;

/** the extra a step reads: the first (by sort, then stored) extra in no slot whose label says three-quarter — with
 *  "body" for the body's, without for the face's */
function extraFor(key: StepKey, assets: Assets): CharacterAsset | null {
  const body = key === BODY_TQ;
  const list = [...(assets.extra ?? [])]
    .filter((a) => (a.slot ?? null) === null && QUARTER_RE.test(a.label ?? "") && BODY_RE.test(a.label ?? "") === body)
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
  return list[0] ?? null;
}

/** every step's validated picture (null = none yet): a slot's = the picture in that slot; an extra's = extraFor */
export function picturesOf(assets: Assets): Map<StepKey, CharacterAsset | null> {
  const all = Object.values(assets).flatMap((l) => l ?? []);
  const out = new Map<StepKey, CharacterAsset | null>();
  for (const s of SHEET_STEPS) out.set(s.key, s.slot !== null ? all.find((a) => a.slot === s.slot) ?? null : extraFor(s.key, assets));
  return out;
}

// ── what is stored with her (characters.settings.sheet — no migration) ─────────────────────────────────────────────
export type SheetCard = { face: string; look: string };
export type SheetCandidate = {
  kind: "run" | "mirror";
  /** the run's id (a Generate) */
  runId?: string;
  /** the picture on our storage, under her folder — null while the run is making it */
  url: string | null;
  state: "making" | "made" | "failed";
  error?: string;
  /** the step it was made from (the source, or the mirrored step) */
  from: StepKey;
  at: string;
};
export type SheetState = { card: SheetCard; candidates: Record<StepKey, SheetCandidate> };
export const EMPTY_SHEET: SheetState = { card: { face: "", look: "" }, candidates: {} };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** settings.sheet as stored → its shape (anything unreadable dropped). Pure. */
export function readSheetState(v: unknown): SheetState {
  if (!isObj(v)) return { card: { face: "", look: "" }, candidates: {} };
  const card = isObj(v.card) ? { face: str(v.card.face).slice(0, CARD_FACE_MAX), look: str(v.card.look).slice(0, CARD_LOOK_MAX) } : { face: "", look: "" };
  const candidates: Record<StepKey, SheetCandidate> = {};
  if (isObj(v.candidates)) {
    for (const [k, c] of Object.entries(v.candidates)) {
      const step = stepOf(k);
      if (!step || step.start || !isObj(c)) continue;
      const kind = c.kind === "mirror" ? "mirror" : c.kind === "run" ? "run" : null;
      const state = c.state === "made" || c.state === "failed" || c.state === "making" ? c.state : null;
      if (!kind || !state || !stepOf(c.from)) continue;
      if (kind === "run" && !str(c.runId)) continue;
      const url = str(c.url) || null;
      if (state === "made" && !url) continue;
      candidates[k] = {
        kind, url, state, from: str(c.from), at: str(c.at),
        ...(kind === "run" ? { runId: str(c.runId) } : {}),
        ...(state === "failed" && str(c.error) ? { error: str(c.error).slice(0, 300) } : {}),
      };
    }
  }
  return { card, candidates };
}

/** an identity card as a body gives it → the card, or the words that refuse it. Pure. */
export function checkCard(v: unknown): { ok: true; card: SheetCard } | { ok: false; error: string } {
  if (!isObj(v)) return { ok: false, error: "Send the identity card: { face, look }." };
  if (typeof v.face !== "string" || (v.look !== undefined && v.look !== null && typeof v.look !== "string")) return { ok: false, error: "The card's face and look are text." };
  const face = v.face.trim();
  const look = typeof v.look === "string" ? v.look.trim() : "";
  if (face.length > CARD_FACE_MAX) return { ok: false, error: `Her face description is at most ${CARD_FACE_MAX} characters.` };
  if (look.length > CARD_LOOK_MAX) return { ok: false, error: `The look line is at most ${CARD_LOOK_MAX} characters.` };
  return { ok: true, card: { face, look } };
}

// ── a step's state and its Generate ─────────────────────────────────────────────────────────────────────────────────
export type StepStatus = "empty" | "validated" | "candidate";
export type StepView = {
  step: SheetStep;
  status: StepStatus;
  picture: CharacterAsset | null;
  candidate: SheetCandidate | null;
  /** the pictures a Generate would send, in @ order (source first); empty when it cannot run */
  images: { key: StepKey; picture: CharacterAsset }[];
  /** why Generate is off (null = it can run; also null for a step with no Generate) */
  blocked: string | null;
  /** the mirror's source when it is validated (null = no mirror, or its source not validated yet) */
  mirrorFrom: CharacterAsset | null;
};

/** the keys of the pictures a step sends, in @ order: the source, its own refs, then her three-quarter view and her face
 *  front (each once). Pure. */
export function imageKeysOf(step: SheetStep): StepKey[] {
  if (!step.source) return [];
  const out: StepKey[] = [];
  for (const k of [step.source, ...(step.refs ?? []), TQ, FACE_FRONT]) if (k !== step.key && !out.includes(k)) out.push(k);
  return out.slice(0, SHEET_MAX_IMAGES);
}

/** every step's view, in the method's order. Pure. */
export function stepViews(assets: Assets, state: SheetState): StepView[] {
  const pics = picturesOf(assets);
  const cardOk = state.card.face.trim().length >= CARD_FACE_MIN;
  return SHEET_STEPS.map((step) => {
    const picture = pics.get(step.key) ?? null;
    const candidate = state.candidates[step.key] ?? null;
    const status: StepStatus = candidate ? "candidate" : picture ? "validated" : "empty";
    const mirrorFrom = step.mirrorOf ? pics.get(step.mirrorOf) ?? null : null;
    let blocked: string | null = null;
    let images: StepView["images"] = [];
    if (step.generate && step.source) {
      const keys = imageKeysOf(step);
      const missing = keys.filter((k) => !pics.get(k));
      if (missing.length) blocked = `Validate ${missing.map((k) => stepOf(k)?.title ?? k).join(", ")} first.`;
      else if (!cardOk) blocked = `Write her identity card first (her face, at least ${CARD_FACE_MIN} characters).`;
      else images = keys.map((k) => ({ key: k, picture: pics.get(k) as CharacterAsset }));
    }
    return { step, status, picture, candidate, images, blocked, mirrorFrom };
  });
}

/** "@Image2" · "@Image2 and @Image3" · "@Image2, @Image3 and @Image4" */
const tags = (from: number, to: number): string => {
  const t = Array.from({ length: to - from + 1 }, (_, i) => `@Image${from + i}`);
  return t.length <= 1 ? t.join("") : `${t.slice(0, -1).join(", ")} and ${t[t.length - 1]}`;
};

/** The prompt of a step's Generate: what @Image1 is, who the other pictures are, her identity card, what stays, the
 *  step's change, the closing words. Pure. */
export function promptOf(step: SheetStep, card: SheetCard, imageCount: number): string {
  const what = step.source ? SOURCE_WORDS[step.source] ?? "a photograph of this young woman" : "a photograph of this young woman";
  const others =
    imageCount >= 3
      ? `${tags(2, imageCount)} are other photographs of her: her face must stay exactly that face, seen from the new angle.`
      : imageCount === 2
        ? "@Image2 is another photograph of her: her face must stay exactly that face, seen from the new angle."
        : "";
  const face = card.face.trim().replace(/\s+/g, " ");
  const look = card.look.trim().replace(/\s+/g, " ");
  return [
    `Edit @Image1, ${what}.`,
    others,
    `It is the very same woman, with exactly her face: ${face.replace(/[.\s]+$/, "")}.`,
    look,
    "Keep everything else exactly as in @Image1: the same outfit, the same plain studio background, the same soft even studio light, the same skin tone, the same hair.",
    step.change,
    "A real photograph with natural skin texture and fine pores, real hair in separate strands, sharp focus, true-to-life colour. She is an adult woman. No text, no watermark, no border, one single picture of one woman.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** the model's own inputs for a step's Generate (Seedream 5.5 Edit: the pictures in `reference_images`, the prompt, the
 *  4K size, png) — what /api/models/estimate prices and the run's step sends. Pure. */
export function editInputs(urls: readonly string[], prompt: string): Record<string, unknown> {
  return { reference_images: [...urls], prompt, size: SHEET_SIZE, output_format: "png" };
}

/** The run-definition body of a step's Generate: ONE Seedream 5.5 Edit step about her (its output lands in her folder),
 *  no retry (each call is a click of the owner's). `id` = the run's id, made by the caller. Pure. */
export function runBodyOf(step: SheetStep, characterId: string, id: string, urls: readonly string[], prompt: string): {
  id: string; definition: Record<string, unknown>; inputs: Record<string, never>; note: string; characterId: string;
} {
  const name = `Sheet builder · ${step.title}`;
  return {
    id,
    definition: {
      name,
      version: 1,
      inputs: [],
      steps: [{ key: "edit", kind: "model", title: `${SHEET_MODEL_NAME} · 4K`, with: { model: SHEET_MODEL, ...editInputs(urls, prompt), characterId }, timeoutS: 1800 }],
      outputs: [{ key: "image", from: "$steps.edit.outputs.image" }],
    },
    inputs: {},
    note: name,
    characterId,
  };
}
