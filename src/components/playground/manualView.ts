// "Do manually" (slice M1, 2026-10-16 — Daniel: "we also need Do manually. It should put you into the Playground and
// input the video, input the images for the character … in the Playground you should be able to manually select those
// … you do the preparation step: select the workflow, Wan 3.0, and it does all of it, just it won't run the video").
// The PURE part — no React, no network: the lightbox's "Do manually…" popover, ModelPage.tsx / InputsPanel.tsx and
// scripts/models-page-golden.mts read it; the prepare route (src/lib/playground/prepare.ts) reads the answer mapping.
//   - the two reference-to-video models and their workflows (MANUAL_MODELS; the golden pins them to the built-ins)
//   - the hand-off address /playground/<model>?clip=<reel id>&character=<character id> and its reader
//   - the pictures per role: the rule of wanJobBuild.ts / the character node (characters.pickAsset for the model: the
//     picture tagged with the model, else "video", else the ★ default), in the WORKFLOW's order (Wan: face @Image1, body
//     @Image2, expressions @Image3, the outfit @Image4; Seedance: face, expressions, body, outfit)
//   - the form's values from the hand-off (the clip in the video slot, the pictures in the image slots)
//   - the per-slot picker's options (the role's pictures, ★ default, the alternatives with their for_use tag)
//   - the Prepare menu's enablement, the prepare request, the answer → the form's values, the notes, the prepared line

import { forUseOf, pickAsset, FOR_USE_ANY, type CharacterAsset, type CharacterRole, type CharacterWithAssets, type PickRule } from "@/lib/characters";
import { runShortId } from "@/lib/displayIds";
import { ITEM_ID_RE } from "@/lib/trending/shape";
import { valuesFrom, visibleFields, type FormValues } from "@/components/models/modelsView";
import type { FieldSpec } from "@/lib/models/types";

// ── the copy (the brief's words verbatim where it gives them) ────────────────────────────────────────────────────────
export const MANUAL_COPY = {
  /** the lightbox row (brief §1) */
  doManually: "Do manually…",
  doManuallyTip: "Open the Playground with this clip and her pictures — nothing is spent",
  popTitle: "Do manually",
  popSub: "Opens the Playground with the clip and her pictures. Nothing is spent.",
  character: "Character",
  model: "Model",
  open: "Open in the Playground",
  cancel: "Cancel",
  noCharacters: "No characters yet — add one on Characters first.",
  /** the page (brief §2) */
  preparingClip: "Preparing the clip…",
  clipFailed: (why: string) => `The clip could not be prepared: ${why}`,
  charGone: "That character is not one of yours any more.",
  head: "Do manually",
  outfit: "Outfit",
  outfitNone: "None",
  outfitOwn: "Own clothes",
  outfitDefault: "her default",
  outfitNoneText: "No outfit reference. The model follows the prompt.",
  outfitOwnText: "She keeps the clothes from the clip.",
  library: "Library…",
  upload: "Upload",
  note: "Note to the agent",
  notePlaceholder: "What should our copy do differently? Optional",
  prepare: "Prepare with…",
  prepareTip: "Runs the workflow's preparation into the form — never the video",
  switchFirst: "switch the model first",
  needClip: "put a clip in the video slot first",
  preparing: (wf: string) => `Preparing with ${wf}…`,
  prepared: (wf: string, run: string, cost: string | null) => `Prepared with ${wf} · run ${run}${cost ? ` · ${cost}` : ""}`,
  openRun: "Open the run",
  prepareFailed: (why: string) => `Not prepared — ${why}`,
  trimmed: (s: number) => `The clip was trimmed to ${s} s.`,
  clipNotSent: "The clip is not sent to Seedance 2.5 — Gemini watched it and wrote the prompt.",
  replaced: (role: string) => `The ${role} is the one the workflow picked.`,
  star: "★",
  starTip: "her default",
  theClip: "The clip",
  pickFor: (role: string) => `Change the ${role}`,
  roles: { face: "face picture", body: "body picture", expressions: "expression sheet", outfit: "outfit", video: "clip", audio: "voice sample", file: "file" },
  roleShort: { face: "Face", body: "Body", expressions: "Expressions", outfit: "Outfit", video: "Clip", audio: "Voice", file: "File" },
} as const;

// ── the two models (brief §1: "the two reference-to-video models") ────────────────────────────────────────────────────
export type ManualKey = "wan" | "seedance";
export type ManualRole = CharacterRole | "outfit";
export type ManualModel = {
  key: ManualKey;
  /** the menu's word (brief §1 / §2) */
  label: string;
  /** the catalog id of the model the workflow's `video` step sends to */
  model: string;
  /** the system workflow that prepares for it */
  workflow: "builtin:video" | "builtin:seedance";
  /** the pictures in the workflow's citation order */
  order: readonly ManualRole[];
};
export const MANUAL_MODELS: readonly ManualModel[] = [
  { key: "wan", label: "Wan 3.0", model: "alibaba/wan-3.0-prime/reference-to-video", workflow: "builtin:video", order: ["face", "body", "expressions", "outfit"] },
  { key: "seedance", label: "Seedance 2.5", model: "bytedance/seedance-2.5/reference-to-video", workflow: "builtin:seedance", order: ["face", "expressions", "body", "outfit"] },
];
export const manualModelOf = (key: string | null | undefined): ManualModel | null => MANUAL_MODELS.find((m) => m.key === key) ?? null;
export const manualModelFor = (modelId: string | null | undefined): ManualModel | null => MANUAL_MODELS.find((m) => m.model === modelId) ?? null;
export const manualModelOfWorkflow = (ref: string | null | undefined): ManualModel | null =>
  MANUAL_MODELS.find((m) => m.workflow === ref || m.workflow === `builtin:${ref}`) ?? null;

// ── the hand-off address ─────────────────────────────────────────────────────────────────────────────────────────────
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** /playground/<model id>?clip=<reel id>&character=<character id> (the reel's id, not a URL — the server resolves it to
 *  our stored copy) */
export function manualHref(key: ManualKey, reelId: string, characterId: string): string {
  const m = manualModelOf(key) ?? MANUAL_MODELS[0];
  return `/playground/${m.model.split("/").map(encodeURIComponent).join("/")}?clip=${encodeURIComponent(reelId)}&character=${encodeURIComponent(characterId)}`;
}
export type ManualParams = { clip: string; character: string };
/** the page's query → the hand-off, or null (either missing or not well formed) */
export function readManualParams(search: string | URLSearchParams): ManualParams | null {
  const sp = typeof search === "string" ? new URLSearchParams(search) : search;
  const clip = (sp.get("clip") ?? "").trim();
  const character = (sp.get("character") ?? "").trim().toLowerCase();
  if (!clip || !ITEM_ID_RE.test(clip) || !UUID_RE.test(character)) return null;
  return { clip, character };
}

// ── the pictures per role ────────────────────────────────────────────────────────────────────────────────────────────
export type RolePick = { url: string; assetId: string | null; name: string | null; forUse: string; star: boolean; rule: PickRule | "picked" };
export type Picks = Partial<Record<CharacterRole, RolePick>>;
const ROLES: readonly CharacterRole[] = ["face", "body", "expressions"];
const assetsOf = (c: CharacterWithAssets, role: CharacterRole): CharacterAsset[] =>
  [...(c.assets?.[role] ?? [])].sort((a, b) => a.sort - b.sort || (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
const pickOfAsset = (a: CharacterAsset, rule: RolePick["rule"]): RolePick => ({ url: a.url, assetId: a.id, name: a.label ?? a.name ?? null, forUse: forUseOf(a), star: a.is_default, rule });

/** the slots' defaults: per role pickAsset's picture for the model (tagged with it → "video" → the ★ default) — the rule
 *  of wanJobBuild.ts and the workflow character node, so Prepare's pictures are the slots' */
export function defaultPicks(c: CharacterWithAssets, modelId: string): Picks {
  const out: Picks = {};
  for (const role of ROLES) {
    const won = pickAsset(c, role, { model: modelId, kind: "video" });
    if (won) out[role] = pickOfAsset(won.asset, won.rule);
  }
  return out;
}

export type RoleOption = { id: string; url: string; label: string; star: boolean; forUse: string; on: boolean };
/** the per-slot picker's pictures for a role: every picture of hers in the role (★ = the default; the alternatives with
 *  their for_use tag when it is not "any"), the current one lit */
export function roleOptions(c: CharacterWithAssets | null, role: CharacterRole, currentUrl: string | null): RoleOption[] {
  if (!c) return [];
  return assetsOf(c, role).map((a, i) => ({
    id: a.id,
    url: a.url,
    label: a.label?.trim() || a.name?.trim() || `${MANUAL_COPY.roleShort[role]} ${i + 1}`,
    star: a.is_default,
    forUse: forUseOf(a),
    on: !!currentUrl && a.url === currentUrl,
  }));
}
/** the tag an option shows: none for "any"; else the tag as stored ("video", "image", a model id) */
export const forUseTag = (forUse: string): string | null => (forUse && forUse !== FOR_USE_ANY ? forUse : null);

/** which of her roles a URL is (a picture of hers, else the outfit's picture, else none) */
export function roleOfUrl(c: CharacterWithAssets | null, outfitUrl: string | null, url: string): ManualRole | null {
  if (c) for (const role of ROLES) if (assetsOf(c, role).some((a) => a.url === url)) return role;
  if (outfitUrl && url === outfitUrl) return "outfit";
  return null;
}

// ── the outfit (brief §2 "Outfit": the wardrobe picker, None, Own clothes; default = her default outfit) ──────────────
export type OutfitPick =
  | { mode: "default" }
  | { mode: "pick"; id: string | null; url: string; name: string | null }
  | { mode: "none" }
  | { mode: "own" };
type OutfitLike = { id: string; url: string; name: string | null };
/** the outfit's picture and id as a job wears it: default = her default outfit (none when she has none); a pick = that
 *  one; None / Own clothes = no outfit picture (the engine's outfitId null — copyModel.runItemOf's rule) */
export function outfitOf(c: Pick<CharacterWithAssets, "default_outfit"> | null, o: OutfitPick): OutfitLike | null {
  if (o.mode === "pick") return { id: o.id ?? "", url: o.url, name: o.name };
  if (o.mode === "default") {
    const d = c?.default_outfit ?? null;
    return d ? { id: d.id, url: d.url, name: d.name } : null;
  }
  return null;
}
/** the prepare request's outfit_id: a wardrobe id, the picture's URL (an upload), or null (None / Own clothes / none) */
export function outfitIdOf(c: Pick<CharacterWithAssets, "default_outfit"> | null, o: OutfitPick): string | null {
  const it = outfitOf(c, o);
  return it ? it.id || it.url : null;
}

/** the pictures in the workflow's order (a role without a picture is left out) */
export function picturesInOrder(m: ManualModel, picks: Picks, outfitUrl: string | null): { role: ManualRole; url: string }[] {
  const out: { role: ManualRole; url: string }[] = [];
  for (const role of m.order) {
    const url = role === "outfit" ? outfitUrl : picks[role]?.url;
    if (url) out.push({ role, url });
  }
  return out;
}

/** the model's inputs from the hand-off (by the model's own input names): Wan's mixed `refers` (the pictures in @Image
 *  order, then the clip — the prompt script's order); Seedance's three lists (the clip in its video slot, as the brief
 *  asks; Prepare takes it out — the workflow never sends the reel) */
export function manualInputs(m: ManualModel, refs: { clip: string | null; images: readonly string[]; audio?: string | null }): Record<string, unknown> {
  if (m.key === "wan") {
    return { refers: [...refs.images.map((url) => ({ url, type: "image" })), ...(refs.clip ? [{ url: refs.clip, type: "video" }] : [])] };
  }
  return { reference_images: [...refs.images], reference_videos: refs.clip ? [refs.clip] : [], reference_audios: refs.audio ? [refs.audio] : [] };
}

/** `inputs` written over the form: only the fields the inputs name change (valuesFrom's reading of them); the rest stay */
export function mergeValues(fields: readonly FieldSpec[], cur: FormValues, inputs: Record<string, unknown>, also: readonly string[] = []): FormValues {
  const from = valuesFrom(fields, inputs);
  const out: FormValues = { ...cur };
  for (const f of visibleFields(fields)) if (f.name in inputs || also.includes(f.name)) out[f.name] = from[f.name];
  return out;
}

/** the media slot fields of the model (the video slot holds the clip): their names, for the media lists Prepare rewrites */
export const MEDIA_FIELDS: Record<ManualKey, readonly string[]> = { wan: ["refers"], seedance: ["reference_images", "reference_videos", "reference_audios"] };

/** the clip in the form now: the video slot's first file (Wan: refers' first video; Seedance: reference_videos[0]) */
export function clipInForm(m: ManualModel, values: FormValues): string | null {
  const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);
  if (m.key === "wan") return list(values.refers).find((u) => /\.(mp4|mov|webm|m4v|mkv)$/i.test(u.split(/[?#]/)[0])) ?? null;
  return list(values.reference_videos)[0] ?? null;
}

// ── Prepare (brief §2 "Prepare with…") ───────────────────────────────────────────────────────────────────────────────
export type PrepareItem = { key: ManualKey; label: string; workflow: ManualModel["workflow"]; enabled: boolean; hint: string | null };
/** the menu: Wan 3.0 · Seedance 2.5 — only the workflow whose model is the page's model is enabled; the other is greyed
 *  with "switch the model first" */
export function prepareMenuOf(pageModel: string | null | undefined): PrepareItem[] {
  return MANUAL_MODELS.map((m) => {
    const enabled = m.model === pageModel;
    return { key: m.key, label: m.label, workflow: m.workflow, enabled, hint: enabled ? null : MANUAL_COPY.switchFirst };
  });
}

export type PrepareBody = {
  workflow: ManualModel["workflow"];
  clip: string;
  character_id: string;
  /** a wardrobe id, the picture's URL, or null = no outfit (None / Own clothes) */
  outfit_id: string | null;
  pictures: { face?: string; body?: string; expressions?: string };
  /** Seedance: the voice sample (the audio slot's file) */
  voice?: string | null;
  /** → the workflow's `extra` input (the Copy sheet's "Note to the agent" — copyModel.runItemOf) */
  extra?: string;
  dry_run?: boolean;
};
/** the request Prepare sends (what is in the slots) */
export function prepareBodyOf(m: ManualModel, s: { clip: string; characterId: string; picks: Picks; outfitId: string | null; voice?: string | null; note?: string }): PrepareBody {
  const pictures: PrepareBody["pictures"] = {};
  for (const role of ROLES) if (s.picks[role]?.url) pictures[role] = s.picks[role]!.url;
  const note = (s.note ?? "").replace(/\s+/g, " ").trim();
  return {
    workflow: m.workflow,
    clip: s.clip,
    character_id: s.characterId,
    outfit_id: s.outfitId,
    pictures,
    ...(m.key === "seedance" && s.voice ? { voice: s.voice } : {}),
    ...(note ? { extra: note } : {}),
  };
}

/** the step the preparation stops after: the model step's input that comes LAST — the one every other input of it
 *  feeds or that waits on the most steps (the engine pauses as soon as the stop step is done, so a step that does not
 *  wait for the prompt — Wan's `settings` reads only the inputs and the clip's length — would pause before the prompt
 *  is written). Wan → `prompt`; Seedance → `settings` (it reads the checked, patched prompt). null = no model step. */
export function prepareStopOf(def: { steps: readonly { key: string; kind: string; with?: Record<string, unknown>; when?: unknown }[] }): string | null {
  const steps = def.steps;
  const video = steps.find((s) => s.kind === "model");
  if (!video) return null;
  const refsOf = (s: (typeof steps)[number]): Set<string> => {
    const out = new Set<string>();
    const walk = (v: unknown, depth = 0): void => {
      if (typeof v === "string") {
        const m = /^\$steps\.([A-Za-z0-9_-]+)/.exec(v);
        if (m) out.add(m[1]);
      } else if (depth < 8 && v && typeof v === "object") for (const x of Array.isArray(v) ? v : Object.values(v)) walk(x, depth + 1);
    };
    walk(s.with);
    walk(s.when);
    return out;
  };
  const deps = new Map(steps.map((s) => [s.key, refsOf(s)]));
  const ancestors = (key: string, seen = new Set<string>()): Set<string> => {
    for (const d of deps.get(key) ?? []) if (!seen.has(d)) {
      seen.add(d);
      ancestors(d, seen);
    }
    return seen;
  };
  const direct = [...(deps.get(video.key) ?? [])];
  let best: string | null = null;
  let size = -1;
  for (const k of direct) {
    const n = ancestors(k).size;
    if (n > size || (n === size && best !== null && steps.findIndex((s) => s.key === k) > steps.findIndex((s) => s.key === best))) [best, size] = [k, n];
  }
  return best;
}

// ── the answer → the form ────────────────────────────────────────────────────────────────────────────────────────────
export type PreparedStep = { key: string; title: string; cost: number };
export type Prepared = { run_id: string; steps: PreparedStep[]; cost_usd: number };
export type PrepareAnswer = {
  run_id: string;
  workflow: ManualModel["workflow"];
  /** the model's inputs as the workflow would send them (by the model's input names) */
  inputs: Record<string, unknown>;
  notes: string[];
  prepared: Prepared;
};
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
type ViewLike = {
  id: string;
  status: string;
  error?: string | null;
  inputs?: Obj;
  cost?: { llmUsd?: number; paidUsd?: number };
  steps: { key: string; title: string; status: string; usd?: number; error?: string | null; outputs?: Obj | null }[];
};
const outOf = (v: ViewLike, key: string): Obj => {
  const s = v.steps.find((x) => x.key === key);
  return s && isObj(s.outputs) ? s.outputs : {};
};
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);

/** a paused run's step outputs → the model's inputs as its `video` step would send them (the definitions' wiring: Wan —
 *  prompt.promptWire, prompt.refers, settings.settings; Seedance — settings.prompt, settings.images / audios,
 *  settings.settings; the reel never goes to Seedance, so its video list is empty) */
export function preparedInputsOf(m: ManualModel, v: ViewLike): Record<string, unknown> {
  const st = outOf(v, "settings");
  const set = isObj(st.settings) ? st.settings : {};
  if (m.key === "wan") {
    const p = outOf(v, "prompt");
    const refers = Array.isArray(p.refers) ? p.refers.filter((r): r is Obj => isObj(r) && typeof r.url === "string").map((r) => ({ url: r.url as string, type: typeof r.type === "string" ? r.type : "image" })) : [];
    const out: Obj = { prompt: typeof p.promptWire === "string" ? p.promptWire : typeof p.prompt === "string" ? p.prompt : "", refers };
    for (const k of ["resolution", "duration", "ratio", "audio", "enable_thinking", "seed"]) if (set[k] !== undefined && set[k] !== null) out[k] = set[k];
    return out;
  }
  const out: Obj = {
    prompt: typeof st.prompt === "string" ? st.prompt : "",
    reference_images: strList(st.images),
    reference_videos: [],
    reference_audios: strList(st.audios),
  };
  for (const k of ["resolution", "duration", "ratio", "generate_audio", "watermark", "output_format"]) if (set[k] !== undefined && set[k] !== null) out[k] = set[k];
  return out;
}

/** the small notes under the line: the clip trimmed (the measured length differs from the one sent), the reel not sent
 *  to Seedance, a picture the workflow picked differently from the slot (the character step's references) */
export function preparedNotesOf(m: ManualModel, v: ViewLike, sent: { clip: string | null; pictures: PrepareBody["pictures"]; outfitUrl?: string | null }): string[] {
  const notes: string[] = [];
  const ran = typeof v.inputs?.clip === "string" ? (v.inputs.clip as string) : null;
  if (sent.clip && ran && ran !== sent.clip) {
    const s = outOf(v, "measure").seconds;
    notes.push(MANUAL_COPY.trimmed(typeof s === "number" && s > 0 ? Math.round(s) : m.key === "wan" ? 14 : 30));
  }
  if (m.key === "seedance") notes.push(MANUAL_COPY.clipNotSent);
  const refs = outOf(v, "who").references;
  if (isObj(refs)) {
    for (const role of ROLES) {
      const r = refs[role];
      const url = isObj(r) && typeof r.url === "string" ? r.url : null;
      if (url && sent.pictures[role] && url !== sent.pictures[role]) notes.push(MANUAL_COPY.replaced(MANUAL_COPY.roles[role]));
    }
    const o = refs.outfit;
    const ourl = isObj(o) && typeof o.url === "string" ? o.url : null;
    if (sent.outfitUrl && ourl && ourl !== sent.outfitUrl) notes.push(MANUAL_COPY.replaced(MANUAL_COPY.roles.outfit));
  }
  return notes;
}

/** the prepared block: the run, the steps that ran (their cost), the preparation's spend (the Gemini calls). A step's
 *  cost is its own usd, else its answer's `usd` — Wan's "Who is who" carries its cost onto the video's row (usdOnRow:
 *  the step and the run read $0 until the video is made), so the answer's own number is the one that was spent. */
export function preparedOf(v: ViewLike): Prepared {
  const costOf = (s: ViewLike["steps"][number]) => {
    const own = Math.max(0, Number(s.usd) || 0);
    const ans = s.outputs && typeof s.outputs.usd === "number" && Number.isFinite(s.outputs.usd) ? Math.max(0, s.outputs.usd) : 0;
    return own > 0 ? own : ans;
  };
  const steps = v.steps.filter((s) => s.status === "done").map((s) => ({ key: s.key, title: s.title, cost: costOf(s) }));
  const sum = steps.reduce((a, s) => a + s.cost, 0);
  const run = Math.max(0, (Number(v.cost?.llmUsd) || 0) + (Number(v.cost?.paidUsd) || 0));
  return { run_id: v.id, steps, cost_usd: Math.round(Math.max(sum, run) * 1e6) / 1e6 };
}

/** a failed preparation's words: the failed step's title and its words, else the run's */
export function preparedErrorOf(v: ViewLike): string {
  const f = v.steps.find((s) => s.status === "failed");
  if (f) return `${f.title}: ${f.error ?? "failed"}`;
  return v.error ?? (v.status === "cancelled" ? "the run was cancelled" : "the run did not get to the prompt");
}

/** "$0.0049" — a preparation's cost; null for a zero (never shown) */
export function prepCost(usd: number): string | null {
  if (!Number.isFinite(usd) || usd <= 0) return null;
  return usd >= 0.1 ? `$${usd.toFixed(2)}` : `$${usd.toFixed(4)}`;
}
/** "Prepared with Wan 3.0 · run 5e35 · $0.0049" */
export function preparedLine(m: ManualModel, p: Prepared): string {
  return MANUAL_COPY.prepared(m.label, runShortId(p.run_id), prepCost(p.cost_usd));
}
export const runHref = (id: string): string => `/history?run=${encodeURIComponent(id)}`;

/** the answer → the form's values: the prompt, the settings and the references written over the current values (the
 *  seed set back to Random when the workflow sends none) */
export function preparedValues(fields: readonly FieldSpec[], cur: FormValues, a: Pick<PrepareAnswer, "inputs">): FormValues {
  const hasSeed = fields.some((f) => f.name === "seed");
  return mergeValues(fields, cur, a.inputs, hasSeed && !("seed" in a.inputs) ? ["seed"] : []);
}

// ── the per-slot picker (brief §2 "Per-slot picker") ─────────────────────────────────────────────────────────────────
export type SlotRole = ManualRole | "video" | "audio" | "file";
export type SlotOption = { key: string; url: string; label: string; star: boolean; tag: string | null; on: boolean };
/** one slot's picker: its role, the name of the file in it, the options (the role's pictures; the clip), Library… and
 *  Upload (the Library holds pictures: a picture slot only) */
export type SlotInfo = { role: SlotRole; label: string; name: string; options: SlotOption[]; library: boolean; upload: boolean };
/** a file's name from its URL ("…/face-2.png" → "face-2.png") */
export const fileNameOf = (url: string): string => {
  const last = url.split(/[?#]/)[0].split("/").pop() ?? "";
  try {
    return decodeURIComponent(last) || url;
  } catch {
    return last || url;
  }
};
export type SlotContext = {
  character: CharacterWithAssets | null;
  /** the role each picture in the form fills (the hand-off's, then every pick's) */
  roleByUrl: Readonly<Record<string, ManualRole>>;
  /** the names of the outfits the form holds (by picture URL) */
  outfitNames?: Readonly<Record<string, string>>;
  /** the reel's clip (and its handle) */
  clip: { url: string; handle: string } | null;
};
export function slotInfoOf(ctx: SlotContext, item: { url: string; kind: "image" | "video" | "audio" | "any" }): SlotInfo {
  if (item.kind === "video") {
    const options: SlotOption[] = ctx.clip ? [{ key: "clip", url: ctx.clip.url, label: `${MANUAL_COPY.theClip} · ${ctx.clip.handle}`, star: false, tag: null, on: ctx.clip.url === item.url }] : [];
    return { role: "video", label: MANUAL_COPY.roleShort.video, name: ctx.clip && ctx.clip.url === item.url ? ctx.clip.handle : fileNameOf(item.url), options, library: false, upload: true };
  }
  if (item.kind === "audio") return { role: "audio", label: MANUAL_COPY.roleShort.audio, name: fileNameOf(item.url), options: [], library: false, upload: true };
  const role: SlotRole = ctx.roleByUrl[item.url] ?? roleOfUrl(ctx.character, null, item.url) ?? "file";
  if (role === "face" || role === "body" || role === "expressions") {
    const opts = roleOptions(ctx.character, role, item.url);
    const options = opts.map((o) => ({ key: o.id, url: o.url, label: o.label, star: o.star, tag: forUseTag(o.forUse), on: o.on }));
    const on = options.find((o) => o.on);
    return { role, label: MANUAL_COPY.roleShort[role], name: on?.label ?? fileNameOf(item.url), options, library: true, upload: true };
  }
  if (role === "outfit") return { role, label: MANUAL_COPY.roleShort.outfit, name: ctx.outfitNames?.[item.url] ?? fileNameOf(item.url), options: [], library: true, upload: true };
  return { role: "file", label: MANUAL_COPY.roleShort.file, name: fileNameOf(item.url), options: [], library: item.kind === "image", upload: true };
}

/** a media list with the file at `index` replaced (a single slot: the value itself) */
export function withReplaced(many: boolean, cur: unknown, index: number, url: string): string | string[] {
  if (!many) return url;
  const list = Array.isArray(cur) ? cur.filter((x): x is string => typeof x === "string") : [];
  return list.map((u, i) => (i === index ? url : u));
}
/** the image list with the outfit's picture put in its place (the role order's last: after face / body / expressions) or
 *  taken out (url null); `old` = the outfit picture the list holds now */
export function withOutfit(cur: unknown, old: string | null, url: string | null, roleByUrl: Readonly<Record<string, ManualRole>>): string[] {
  const list = Array.isArray(cur) ? cur.filter((x): x is string => typeof x === "string") : [];
  const without = old ? list.filter((u) => u !== old) : list;
  if (!url) return without;
  if (old && list.includes(old)) return list.map((u) => (u === old ? url : u));
  // after the last of her pictures (face / body / expressions), else before everything else
  let at = -1;
  without.forEach((u, i) => {
    const r = roleByUrl[u];
    if (r === "face" || r === "body" || r === "expressions") at = i;
  });
  return [...without.slice(0, at + 1), url, ...without.slice(at + 1)];
}

// ── the Outfit row's Auto (Daniel 2026-10-16: "there should be add outfit automatically here too") ──────────────────
type PickLike = { kind: "reading" } | { kind: "picked"; outfit: { id: string; url: string; name: string } } | { kind: "failed"; reason: string };
/** Auto's value: her ★ default outfit wins (no call); else the Haiku pick (the Copy sheet's — null = not asked yet) */
export function autoOutfitOf<P extends PickLike>(def: { id: string; url: string; name: string } | null, pick: P | null): { kind: "default"; outfit: { id: string; url: string; name: string } } | { kind: "pick"; pick: P | null } {
  return def ? { kind: "default", outfit: def } : { kind: "pick", pick };
}
/** the outfit picture Auto puts in the form: her default, the landed pick, else none (a failed pick falls back to None) */
export function autoUrlOf(a: ReturnType<typeof autoOutfitOf>): string | null {
  if (a.kind === "default") return a.outfit.url;
  return a.pick?.kind === "picked" ? a.pick.outfit.url : null;
}
/** Auto asks for the pick (once) only when she has no default outfit and nothing was asked yet */
export const autoNeedsPickOf = (a: ReturnType<typeof autoOutfitOf>): boolean => a.kind === "pick" && !a.pick;
