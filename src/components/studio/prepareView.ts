// The Studio's preparation — the PURE part (slice ST1, 2026-10-17; moved from the M1 layer's
// src/components/playground/manualView.ts — opus5-changes/2026-10-17-studio/st1/BRIEF.md §2–§3). No React, no network:
// the Studio page (studioView.ts, useStudio.ts), the prepare route (src/lib/studio/prepare.ts) and
// scripts/studio-ui-golden.mts + scripts/workflows-routes-golden.mts read it.
//   - the two reference-to-video models the Video mode makes with, and their system workflows (STUDIO_MODELS; the golden
//     pins them to the built-ins): their citation order, their clip cap, their tokens per slot (CHANGES §3.2)
//   - the pictures per role: characters.pickAsset for the model (the picture tagged with the model, else "video", else
//     the ★ default) — wanJobBuild's rule and the workflow character node's, so Prepare's pictures are the slots'
//   - the slot menu's options (roleOptions — every picture of hers in the role, ★ = the default, the for_use tag)
//   - the outfit (Auto · Pick… · Own clothes · None — the Copy sheet's control; Auto = her ★ default outfit, else the Haiku
//     pick): what the workflow's character entry receives (outfitId: an id / a URL / null)
//   - Prepare: the request, the step it stops after (prepareStopOf), the paused run → the model's inputs, the notes, the
//     prepared block, a failure's words
// Carried over from M1 unchanged in behaviour: defaultPicks, roleOptions, forUseTag, the outfit helpers, prepareStopOf,
// preparedInputsOf / preparedNotesOf / preparedOf / preparedErrorOf, prepCost. Not carried (the Playground's media
// lists are gone from the hand-off): slotInfoOf, withReplaced, withOutfit, mergeValues, manualInputs, clipInForm,
// prepareMenuOf, preparedValues — the Studio's slots are its thumb rows (studioView.slotRowOf / slotMenuOf).

import { extraLabelOf, forUseOf, pickAsset, FOR_USE_ANY, type CharacterAsset, type CharacterRole, type CharacterWithAssets, type JobRole, type PickRule } from "@/lib/characters";
import { runShortId } from "@/lib/displayIds";
import { MAX_IMAGES as WAN_MAX_IMAGES, MAX_PROPS } from "@/lib/wan/compose";

// ── the two models (CHANGES §3.5: Wan 3.0 ∣ Seedance 2.5) ────────────────────────────────────────────────────────────
export type StudioKey = "wan" | "seedance";
/** the Video mode's picture slots (the job roles — the sheet roles are the Image mode's, AR1) and the outfit */
export type StudioRole = JobRole | "outfit";
/** the slots a prompt cites: the clip, her three pictures, the outfit, the voice (Seedance) */
export type TokenSlot = "clip" | StudioRole | "voice";
export type StudioModel = {
  key: StudioKey;
  /** the switch's word and every line's model name */
  label: string;
  /** the catalog id of the model the workflow's `video` step sends to */
  model: string;
  /** the system workflow that prepares for it and runs it */
  workflow: "builtin:video" | "builtin:seedance";
  /** the pictures in the workflow's citation order */
  order: readonly StudioRole[];
  /** the clip input's cap (the Measure step's maxSeconds — the golden pins it to the definition) */
  cap: number;
  /** the token each slot is cited by in the prompt (CHANGES §3.2; "" = not sent — Seedance's clip) */
  tokens: Readonly<Record<TokenSlot, string>>;
  /** EX2: the pictures one run takes — the model's schema (Wan's refers ≤ 10 images; Seedance's reference_images ≤ 30) */
  maxImages: number;
  /** EX2: her extras one run takes — Wan: together with the props (MAX_PROPS 6; to Wan an extra IS a prop, hers first);
   *  Seedance: after the outfit, ≤ the character step's 10 a person (its PERSON_EXTRAS_MAX; 4 + 10 < 30) */
  extrasMax: number;
};
export const STUDIO_MODELS: readonly StudioModel[] = [
  {
    key: "wan",
    label: "Wan 3.0",
    model: "alibaba/wan-3.0-prime/reference-to-video",
    workflow: "builtin:video",
    order: ["face", "body", "expressions", "outfit"],
    cap: 14,
    tokens: { clip: "@Video1", face: "@Image1", body: "@Image2", expressions: "@Image3", outfit: "@Image4", voice: "" },
    maxImages: WAN_MAX_IMAGES,
    extrasMax: MAX_PROPS,
  },
  {
    key: "seedance",
    label: "Seedance 2.5",
    model: "bytedance/seedance-2.5/reference-to-video",
    workflow: "builtin:seedance",
    order: ["face", "expressions", "body", "outfit"],
    cap: 30,
    tokens: { clip: "", face: "@Image 1", expressions: "@Image 2", body: "@Image 3", outfit: "@Image 4", voice: "@Audio 1" },
    maxImages: 30,
    extrasMax: 10,
  },
];
export const studioModelOf = (key: string | null | undefined): StudioModel | null => STUDIO_MODELS.find((m) => m.key === key) ?? null;
export const studioModelOfWorkflow = (ref: string | null | undefined): StudioModel | null =>
  STUDIO_MODELS.find((m) => m.workflow === ref || m.workflow === `builtin:${ref}`) ?? null;

// ── the pictures per role ────────────────────────────────────────────────────────────────────────────────────────────
/** a slot's picture: her asset (id + URL), or a file picked in the Library / uploaded (URL only) */
export type RolePick = {
  url: string; assetId: string | null; name: string | null; forUse: string; star: boolean; rule: PickRule | "picked";
  /** OS1: a picture an opened run sent that is no longer in her set — shown from its URL, labelled "from the run" */
  fromRun?: boolean;
};
/** a slot's picture; `null` = "No picture" — the slot emptied by hand (body / expressions, ST4): Prepare and Run send the
 *  role as null so the workflow's character step leaves it out (absent would give her the picker's picture) */
export type Picks = Partial<Record<CharacterRole, RolePick | null>>;
/** the Video mode's roles (Face · Body · Expressions); the Image mode's five are imageView.IMAGE_ROLES (AR1) */
export const ROLES: readonly JobRole[] = ["face", "body", "expressions"];
export const assetsOf = (c: CharacterWithAssets, role: CharacterRole): CharacterAsset[] =>
  [...(c.assets?.[role] ?? [])].sort((a, b) => a.sort - b.sort || (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
export const pickOfAsset = (a: CharacterAsset, rule: RolePick["rule"]): RolePick => ({ url: a.url, assetId: a.id, name: a.label ?? a.name ?? null, forUse: forUseOf(a), star: a.is_default, rule });
/** EX1: the picture in a slot as one of hers (its kind and an extra's label — by its id, else its URL); null = not
 *  hers (a Library / Upload pick, a picture from a run no longer in her set). A slot is a position: the kind may
 *  differ from the slot's. */
export function herAssetOf(c: CharacterWithAssets | null, p: RolePick | null | undefined): CharacterAsset | null {
  if (!c || !p) return null;
  const all = (["face", "body", "expressions", "extra"] as const).flatMap((k) => c.assets?.[k] ?? []);
  return (p.assetId ? all.find((a) => a.id === p.assetId) : undefined) ?? all.find((a) => a.url === p.url) ?? null;
}

/** the slots' defaults (CHANGES §3.2 "Which picture is selected first"): per role pickAsset's picture for the model
 *  (tagged with it → "video" → the ★ default) */
export function defaultPicks(c: CharacterWithAssets, modelId: string): Picks {
  const out: Picks = {};
  for (const role of ROLES) {
    const won = pickAsset(c, role, { model: modelId, kind: "video" });
    if (won) out[role] = pickOfAsset(won.asset, won.rule);
  }
  return out;
}

const ROLE_SHORT: Record<CharacterRole, string> = { face: "Face", body: "Body", expressions: "Expressions", extra: "Extra" };
export type RoleOption = { id: string; url: string; label: string; star: boolean; forUse: string; on: boolean };
/** the slot menu's pictures for a role: every picture of hers in the role (★ = the default; the for_use tag), the current
 *  one lit */
export function roleOptions(c: CharacterWithAssets | null, role: CharacterRole, currentUrl: string | null): RoleOption[] {
  if (!c) return [];
  return assetsOf(c, role).map((a, i) => ({
    id: a.id,
    url: a.url,
    label: a.label?.trim() || a.name?.trim() || `${ROLE_SHORT[role]} ${i + 1}`,
    star: a.is_default,
    forUse: forUseOf(a),
    on: !!currentUrl && a.url === currentUrl,
  }));
}
/** the tag an option shows: "any" as stored (the slot menu's meta reads "★ her default · any"), else the tag */
export const forUseTag = (forUse: string): string => (forUse && forUse.trim() ? forUse.trim() : FOR_USE_ANY);

// ── EX1 (2026-10-25): a slot is a POSITION — its menu lists every picture of hers ─────────────────────────────────
/** the kinds' group titles in a slot menu */
export const KIND_TITLES: Record<CharacterRole, string> = { face: "Face", body: "Body", expressions: "Expressions", extra: "Extras" };
const KIND_ORDER: readonly CharacterRole[] = ["face", "body", "expressions"];
export type SlotChoice = { key: string; url: string; assetId: string; kind: CharacterRole; name: string; meta: string; on: boolean; star: boolean; label: string | null };
export type SlotChoiceGroup = { kind: CharacterRole; title: string; rows: SlotChoice[] };
const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
/** a slot's menu (EX1 — opus5-changes/2026-10-25-extras/BRIEFS.md decision 2): ALL of her pictures, grouped — the slot's
 *  own kind first (★ first, then her order), the other two kinds (each ★ first), then her extras by label (A–Z, their
 *  order on ties; no ★). The picture in the slot is lit (by its id, else its URL). Empty groups are left out. Pure;
 *  both Studio modes read it (the Image mode since EX1, the Video mode in EX2). */
export function slotChoicesOf(c: CharacterWithAssets | null, slot: JobRole, cur: RolePick | null | undefined): SlotChoiceGroup[] {
  if (!c) return [];
  const on = (a: CharacterAsset) => !!cur && (cur.assetId ? cur.assetId === a.id : cur.url === a.url);
  const kinds: CharacterRole[] = [slot, ...KIND_ORDER.filter((k) => k !== slot), "extra"];
  const out: SlotChoiceGroup[] = [];
  for (const kind of kinds) {
    const all = assetsOf(c, kind);
    let list: CharacterAsset[];
    if (kind === "extra") list = [...all].sort((a, b) => collator.compare(extraLabelOf(a), extraLabelOf(b)));
    else {
      const star = all.find((a) => a.is_default) ?? null;
      list = star ? [star, ...all.filter((a) => a !== star)] : all;
    }
    if (!list.length) continue;
    out.push({
      kind,
      title: KIND_TITLES[kind],
      rows: list.map((a, i) => ({
        key: a.id,
        url: a.url,
        assetId: a.id,
        kind,
        name: kind === "extra" ? extraLabelOf(a) : a.label?.trim() || a.name?.trim() || `${ROLE_SHORT[kind]} ${i + 1}`,
        meta: kind === "extra" ? `extra · ${forUseTag(a.for_use ?? "")}` : `${a.is_default ? "★ her default · " : ""}${forUseTag(a.for_use ?? "")}`,
        on: on(a),
        star: kind !== "extra" && a.is_default,
        label: kind === "extra" ? extraLabelOf(a) : null,
      })),
    });
  }
  return out;
}
/** EX1: how many pictures she has in all (the menu's count) */
export const herPictureCount = (c: CharacterWithAssets | null): number => (c ? (["face", "body", "expressions", "extra"] as const).reduce((n, k) => n + (c.assets?.[k]?.length ?? 0), 0) : 0);

// ── the outfit (CHANGES §3.3: the Copy sheet's row, unchanged) ───────────────────────────────────────────────────────
export type OutfitLike = { id: string; url: string; name: string };
type PickLike = { kind: "reading" } | { kind: "picked"; outfit: OutfitLike } | { kind: "failed"; reason: string };
/** Auto's value: her ★ default outfit wins (no call); else the Haiku pick (the Copy sheet's — null = not asked yet) */
export function autoOutfitOf<P extends PickLike>(def: OutfitLike | null, pick: P | null): { kind: "default"; outfit: OutfitLike } | { kind: "pick"; pick: P | null } {
  return def ? { kind: "default", outfit: def } : { kind: "pick", pick };
}
/** the outfit picture Auto puts in the slot: her default, the landed pick, else none (a failed pick falls back to None) */
export function autoUrlOf(a: ReturnType<typeof autoOutfitOf>): string | null {
  if (a.kind === "default") return a.outfit.url;
  return a.pick?.kind === "picked" ? a.pick.outfit.url : null;
}
/** Auto asks for the pick (once) only when she has no default outfit and nothing was asked yet */
export const autoNeedsPickOf = (a: ReturnType<typeof autoOutfitOf>): boolean => a.kind === "pick" && !a.pick;

// ── Prepare (CHANGES §4.1) ───────────────────────────────────────────────────────────────────────────────────────────
export type PrepareBody = {
  workflow: StudioModel["workflow"];
  clip: string;
  character_id: string;
  /** a wardrobe id, the picture's URL, or null = no outfit (None / Own clothes) */
  outfit_id: string | null;
  /** her pictures per role: an asset id or a URL (the character node takes both); null = no picture of that role (ST4) */
  pictures: { face?: string; body?: string | null; expressions?: string | null };
  /** Seedance: the voice sample */
  voice?: string | null;
  /** → the workflow's `extra` input (the Note, CHANGES §3.4) */
  extra?: string;
  /** EX2: her extras (ids of her extra pictures) → the character entry's `extras` (Wan: the first props; Seedance: after
   *  the outfit) */
  extra_assets?: string[];
  /** Wan only (ST3 scope extension): the labelled props → `props`, the background's wardrobe id → `backgroundId` */
  props?: { url: string; label: string }[];
  background_id?: string;
  /** the run's id, chosen by the page (it polls the run's steps while Prepare waits; a second send is a 409) */
  id?: string;
  dry_run?: boolean;
};
/** the request Prepare sends (what is in the slots) */
export function prepareBodyOf(m: StudioModel, s: {
  clip: string; characterId: string; picks: Picks; outfitId: string | null; voice?: string | null; note?: string; id?: string;
  props?: readonly { url: string; label: string }[]; backgroundId?: string | null;
  /** EX2: her extras toggled on (Wan: ≤ 6 with the props, hers first; Seedance: ≤ its extrasMax) */
  herExtras?: readonly { assetId: string }[];
}): PrepareBody {
  const pictures: PrepareBody["pictures"] = {};
  for (const role of ROLES) {
    const p = s.picks[role];
    if (p) pictures[role] = p.assetId ?? p.url;
    else if (p === null && role !== "face") pictures[role] = null; // ST4: "No picture"
  }
  const note = (s.note ?? "").replace(/\s+/g, " ").trim();
  const her = (s.herExtras ?? []).slice(0, m.extrasMax).map((x) => x.assetId);
  const room = m.key === "wan" ? Math.max(0, MAX_PROPS - her.length) : 0;
  return {
    workflow: m.workflow,
    clip: s.clip,
    character_id: s.characterId,
    outfit_id: s.outfitId,
    pictures,
    ...(her.length ? { extra_assets: her } : {}),
    ...(m.key === "seedance" && s.voice ? { voice: s.voice } : {}),
    ...(note ? { extra: note } : {}),
    ...(m.key === "wan" && s.props?.length && room ? { props: s.props.slice(0, room).map((p) => ({ url: p.url, label: p.label.trim() })) } : {}),
    ...(m.key === "wan" && s.backgroundId ? { background_id: s.backgroundId } : {}),
    ...(s.id ? { id: s.id } : {}),
  };
}

/** the step the preparation stops after (the Image built-in → `final`, its finished prompt — ST3): the model step's input that comes LAST — the one every other input of it
 *  feeds or that waits on the most steps (the engine pauses as soon as the stop step is done, so a step that does not
 *  wait for the prompt — Wan's `settings` reads only the inputs and the clip's length — would pause before the prompt
 *  is written). Wan → `prompt`; Seedance → `settings` (it reads the checked, patched prompt). null = no model step. */
export function prepareStopOf(def: { steps: readonly { key: string; kind: string; with?: Record<string, unknown>; when?: unknown }[] }): string | null {
  const steps = def.steps;
  // the paid step: a catalog model (Wan, Seedance) or a GPU worker (the Image built-in's Qwen 2.1 swap — ST3)
  const video = steps.find((s) => s.kind === "model" || s.kind === "gpu");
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

// ── the answer ───────────────────────────────────────────────────────────────────────────────────────────────────────
export type PreparedStep = { key: string; title: string; cost: number };
export type Prepared = { run_id: string; steps: PreparedStep[]; cost_usd: number };
export type PrepareAnswer = {
  run_id: string;
  /** the two video workflows, or the Image built-ins (ST3: its answer's inputs are `{ prompt }`, its clip null; AR2: +
   *  builtin:image-edit, the same answer) */
  workflow: StudioModel["workflow"] | "builtin:image" | "builtin:image-edit";
  /** the model's inputs as the workflow would send them (by the model's input names: prompt, the settings, …) */
  inputs: Record<string, unknown>;
  notes: string[];
  prepared: Prepared;
  /** the clip the run measured (the trimmed copy when the clip was over the cap) — Run sends it again */
  clip: string | null;
};
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
export type ViewLike = {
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
export function preparedInputsOf(m: StudioModel, v: ViewLike): Record<string, unknown> {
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

export const PREPARE_NOTES = {
  clipNotSent: "The clip is not sent to Seedance 2.5 — Gemini watched it and wrote the prompt.",
  replaced: (role: string) => `The ${role} is the one the workflow picked.`,
  roles: { face: "face picture", body: "body picture", expressions: "expression sheet", outfit: "outfit" } as Record<StudioRole, string>,
} as const;
/** the notes under the prepared line (prepare-answer.md `notes`): the reel not sent to Seedance, a picture the workflow
 *  picked differently from the slot (the character step's references). The trim is said in the Clip section (CHANGES
 *  §3.1), not here. */
export function preparedNotesOf(m: StudioModel, v: ViewLike, sent: { pictures: PrepareBody["pictures"]; pictureUrls?: Partial<Record<CharacterRole, string>>; outfitUrl?: string | null }): string[] {
  const notes: string[] = [];
  if (m.key === "seedance") notes.push(PREPARE_NOTES.clipNotSent);
  const refs = outOf(v, "who").references;
  if (isObj(refs)) {
    for (const role of ROLES) {
      const r = refs[role];
      const url = isObj(r) && typeof r.url === "string" ? r.url : null;
      const want = sent.pictureUrls?.[role] ?? sent.pictures[role];
      // an asset id sent (not a URL) cannot be compared with the URL the step answers — only a URL is checked
      if (url && want && /^https?:/.test(want) && url !== want) notes.push(PREPARE_NOTES.replaced(PREPARE_NOTES.roles[role]));
    }
    const o = refs.outfit;
    const ourl = isObj(o) && typeof o.url === "string" ? o.url : null;
    if (sent.outfitUrl && ourl && ourl !== sent.outfitUrl) notes.push(PREPARE_NOTES.replaced(PREPARE_NOTES.roles.outfit));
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

/** "$0.0051" (Wan) · "$0.031" (Seedance) — a preparation's cost (prices.md "the run's actual cost"); null for a zero
 *  (never shown) */
export function prepCost(usd: number): string | null {
  if (!Number.isFinite(usd) || usd <= 0) return null;
  return usd >= 0.1 ? `$${usd.toFixed(2)}` : usd >= 0.01 ? `$${usd.toFixed(3)}` : `$${usd.toFixed(4)}`;
}
/** the prepared run's short id ("5e35") */
export const prepRunShort = (p: Prepared): string => runShortId(p.run_id);
