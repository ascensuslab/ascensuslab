// The Studio · "Open in the Studio": take an output's exact inputs and prompt — skipping the analysis and preparing
// steps — and show them in the Studio.
// PURE (no React, no network): the Feed's lightbox, the phone details sheet, History and the Studio's hand-off read it;
// scripts/studio-ui-golden.mts pins it on three REAL rows (scripts/fixtures/studio/).
//   - studioTargetOf(row): which outputs open in the Studio, and where — a Qwen 2.1 swap → Image; a Wan 3.0 video (an old
//     bar row: params.job + params.uploads; a workflow's model row: params.run with the workflow stamp / its references)
//     → Video, one person only; a carousel slide (builtin:carousel) → the Image Studio's Carousel engine by its run (CB2,
//     2026-12-01: ?open=<run> — her picture, the positions, her face);
//     anything else (an upscale, Seedance, a raw run of another model, a row that holds no prompt) → null (the row hidden)
//   - imageFromRow / videoFromRow: the row (+ its run view when it has one) → the draft's fields,
//     EXACTLY what the model received: the same picture per slot (by URL — a picture no longer in her set still shows,
//     marked "from the run"), the same clothing / outfit or none, the extras / props with their labels, the settings
//     (the exact seed), the prompt byte for byte as sent (sentPromptOf). A fact the row does not hold is left empty and
//     said in a muted note — never a default filled in.
//   - the status line `Opened from run 4b6e · exactly as sent · Open the run` (openedLineOf): "exactly as sent" while the
//     prompt, the pictures and the settings are the row's; "edited since" after a change.
// The exact prompt per shape (the golden pins draft.prompt === the field):
//   Qwen swap row          → row.prompt (startSwapJob / runpodStart write the trimmed text that goes into node 496)
//   Wan workflow row       → params.run.sent.prompt (the body Atlas received; = params.run.inputs.prompt)
//   Wan bar row            → params.prompt, trimmed (startWanJob submits `override ?? composed.prompt.trim()`; the row keeps
//                            the composed text with its closing "\n")
//   an edit model's row    → params.run.sent.prompt (a builtin:image-edit run's model row — Nano Banana 2, Grok Imagine
//                            Image 2.0, GPT Image 2 → Image on that model: the pictures by the run's `roles` (its message
//                            step), the prompt, the model's settings)

import { runShortId } from "@/lib/displayIds";
import { EXTRA_ROLE, allAssetsOf, extraLabelOf, type CharacterAsset, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { pickOfAsset, ROLES, type Picks, type RolePick } from "@/components/studio/prepareView";
import { modeHref, type Background, type Prop, type Settings, type StudioClip, type StudioMode } from "@/components/studio/studioView";
import type { Clothing, Extra, HerExtra, ImageSettings } from "@/components/studio/imageView";
import type { StudioPhoto } from "@/components/studio/carouselView";
import { editModelOf, type EditModelKey } from "@/lib/imageEdit/models";
import { isEditNote } from "@/lib/edit/edit";
import { STUDIO_PATH, isStudioNote, type StudioKind } from "@/lib/studio/play";
import { genShapeOf } from "@/lib/studio/fromGeneration";
import { carouselEngineHref } from "@/lib/studio/carouselEngine";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** a URL's file name (no query) */
export const fileNameOf = (u: string): string => (u.split("?")[0].split("/").pop() ?? "").trim();

// ── the words ────────────────────────────────────────────────────────────────────────────────────────────────────────
export const OPEN_COPY = {
  row: "Open in the Studio",
  hint: {
    image: "Opens Image with the photo, her pictures, the clothing, the extras, the settings and the prompt exactly as Qwen 2.1 got them. Nothing is spent until you press Run.",
    video: "Opens Wan 3.0 Prime with the clip, her pictures, the outfit, the props, the settings and the prompt exactly as Wan 3.0 Prime got them. Nothing is spent until you press Run.",
    carousel: "Opens Carousel with the photo, the plan and her face. The slides are made again, not the poses. Nothing is spent until you press Run.",
  } as Record<StudioMode, string>,
  /** an edit model's row */
  hintEdit: (model: string) => `Opens Image on ${model} with the photo, her pictures, the clothing, the extras, the settings and the prompt exactly as ${model} got them. Nothing is spent until you press Run.`,
  opening: (run: string) => `Opening run ${run}…`,
  /** the status line, before the mono id */
  openedFrom: "Opened from run ",
  exact: "exactly as sent",
  edited: "edited since",
  carouselLine: "the photo, the plan and her face · the slides are made again, not the poses",
  fromRun: "from the run",
  // the muted notes: a fact the row does not hold is SAID, never guessed
  noSeed: (model: string) => `The row does not record its seed: ${model} picked one, so Run picks a new one.`,
  noOutfit: "The row does not record its outfit.",
  noNote: "The row does not record its note.",
  stepsOutside: (n: number) => `The run used ${n} steps; the slider goes 40 to 80 and keeps ${n} until you move it.`,
  charGone: (name: string) => `${name || "Her character"} is not one of yours any more: the pictures still come from the run, but Run needs one of your characters.`,
  /** an older row's solo / full sheet went before the clothing; it opens as an extra, after it */
  sheetMoved: "Her sheet went before the clothing in this run; it now goes as an extra after it, so the prompt's numbers may not match.",
  // the refusals (the hand-off could not be mapped)
  notOpened: "Not opened",
  notFound: "That output is not in your History.",
  wrongMode: (mode: string) => `That output opens in ${mode}.`,
  cannot: "That output cannot be opened in the Studio: the row does not hold what was sent.",
  manyPeople: "That video has more than one person: the Studio makes one.",
} as const;
// the Video mode is Wan 3.0 — the mode is the model (the hint above too)
const MODE_WORD: Record<StudioMode, string> = { video: "Wan 3.0 Prime", image: "Image", carousel: "Carousel" };

// ── the rows ─────────────────────────────────────────────────────────────────────────────────────────────────────────
/** a generations row as the Studio reads it (the lightbox's Job carries the same fields) */
export type FromRow = { id: string; status?: string | null; mode?: string | null; model?: string | null; prompt?: string | null; params?: unknown; character_id?: string | null };
/** a workflow run's view, the parts read here (GET /api/workflows/runs/<id>) */
export type FromView = { id: string; workflow?: { slug?: string | null } | null; inputs?: unknown; steps?: unknown };
export type RowKind = "swap" | "wanBar" | "wanRun" | "carousel" | "edit";
export const WAN_MODEL = "alibaba/wan-3.0-prime/reference-to-video";
export const MODE_OF: Record<RowKind, StudioMode> = { swap: "image", wanBar: "video", wanRun: "video", carousel: "carousel", edit: "image" };
/** the built-in a workflow slug names ("builtin:video" / "video" → "video"), else null */
export const builtinOf = (slug: unknown): string | null => {
  const s = str(slug).replace(/^builtin:/, "");
  return ["video", "image", "carousel", "seedance", "upscale", "image-edit"].includes(s) ? s : null;
};
/** an edit model's row — its picture list (our files, the photo first) as the run sent it */
const editListOf = (run: Obj): string[] => {
  const inputs = isObj(run.inputs) ? run.inputs : {};
  const m = editModelOf(str(run.model));
  const list = m ? inputs[m.list] : undefined;
  return Array.isArray(list) ? list.filter((u): u is string => typeof u === "string" && !!u) : [];
};
const paramsOf = (r: FromRow): Obj => (isObj(r.params) ? r.params : {});
const workflowRunOf = (p: Obj): string | null => {
  const w = isObj(p.workflow) ? p.workflow : null;
  const id = w ? str(w.runId) : "";
  return UUID_RE.test(id) ? id.toLowerCase() : null;
};
/** a Wan bar row's / workflow row's people count (> 1 = not one the Studio makes) */
function peopleOf(p: Obj): number {
  const job = isObj(p.job) ? p.job : null;
  if (job && Array.isArray(job.characters)) return job.characters.length;
  const ids = Array.isArray(p.characterIds) ? p.characterIds.filter(Boolean).length : 0;
  return Math.max(1, ids);
}

/** the exact text the model got (see the header), null when the row holds none */
export function sentPromptOf(r: FromRow): string | null {
  const p = paramsOf(r);
  if (r.mode === "swap" || isObj(p.swap)) {
    const t = str(r.prompt);
    return t.trim() ? t : null;
  }
  const run = isObj(p.run) ? p.run : null;
  if (run) {
    const sent = isObj(run.sent) ? str(run.sent.prompt) : "";
    const ours = isObj(run.inputs) ? str(run.inputs.prompt) : "";
    const t = sent || ours;
    return t.trim() ? t : null;
  }
  if (p.wan) {
    const t = str(p.prompt).trim(); // the submit's .trim() (startWanJob)
    return t || null;
  }
  return null;
}

/** what kind of row it is for the Studio (null = not one it opens) */
export function rowKindOf(r: FromRow): RowKind | null {
  const p = paramsOf(r);
  if (isObj(p.carousel) || r.mode === "carousel") return isObj(p.carousel) && str(p.carousel.photoUrl) ? "carousel" : null;
  if (r.mode === "upscale" || isObj(p.upscale)) return null;
  if (r.mode === "swap" || isObj(p.swap)) {
    const sw = isObj(p.swap) ? p.swap : {};
    const refs = isObj(sw.refs) ? sw.refs : {};
    return str(sw.canvasUrl) && str(refs.head) && sentPromptOf(r) ? "swap" : null;
  }
  const run = isObj(p.run) ? p.run : null;
  if (run) {
    // an edit model's row a builtin:image-edit run made (the workflow stamp: its run view holds the pictures' roles)
    if (editModelOf(str(run.model)) && workflowRunOf(p) && sentPromptOf(r) && editListOf(run).length) return "edit";
    if (run.model !== WAN_MODEL || !sentPromptOf(r)) return null;
    const inputs = isObj(run.inputs) ? run.inputs : {};
    if (!Array.isArray(inputs.refers)) return null;
    // the roles come from the run's view (the workflow stamp) or the row's own references
    const refs = isObj(p.references) ? p.references : {};
    if (!workflowRunOf(p) && !(isObj(refs.face) && str(refs.face.url))) return null;
    return peopleOf(p) === 1 ? "wanRun" : null;
  }
  if (p.wan && isObj(p.job) && Array.isArray(p.uploads) && sentPromptOf(r)) return peopleOf(p) === 1 ? "wanBar" : null;
  return null;
}

export type StudioTarget = { mode: StudioMode; from: string; href: string; hint: string; label?: string };
/** BP9 (2026-11-26, Bartolic: "it still opens it in the old studio, we need to remove that"): a Blueprints try (its row's
 *  note "Blueprint · …") opened in Blueprints. BK1 (2026-12-01): the Blueprints page is gone — such a try opens in the
 *  Studio from its run (its model, the prompt as sent, its pictures), as a Studio try does */
export const BLUEPRINT_OPEN = {
  label: "Open in Studio",
  hint: "Opens the Studio with this try's model, the prompt exactly as sent and its pictures. Nothing is spent until you press Generate.",
} as const;
export function blueprintTargetOf(r: FromRow | null | undefined): StudioTarget | null {
  if (!r) return null;
  const p = paramsOf(r);
  const runId = workflowRunOf(p);
  // the origin: the row's note (every Blueprints try has it; the run itself also says params.source "blueprint")
  if (!runId || !str(p.note).startsWith("Blueprint · ")) return null;
  const href = `/studio/videos?open=${runId}${r.model ? `&model=${encodeURIComponent(r.model)}` : ""}`;
  return { mode: "video", from: runId, href, hint: BLUEPRINT_OPEN.hint, label: BLUEPRINT_OPEN.label };
}
/** ST1 (2026-11-26, Bartolic: "open in blueprints/open in studio depending on how a reel got generated"): a Studio try
 *  (its row's note "Studio · <model>") opens in the Studio with its model, prompt, pictures and settings */
export const STUDIO_OPEN = {
  label: "Open in Studio",
  hint: "Opens the Studio with this try's model, the prompt exactly as sent, its pictures and its settings. Nothing is spent until you press Generate.",
} as const;
export function studioPageTargetOf(r: FromRow | null | undefined): StudioTarget | null {
  if (!r) return null;
  const p = paramsOf(r);
  const runId = workflowRunOf(p);
  if (!runId || !isStudioNote(p.note)) return null;
  return { mode: "image", from: runId, href: `/studio?open=${runId}`, hint: STUDIO_OPEN.hint, label: STUDIO_OPEN.label };
}
/** an Edit try (its row's note "Edit · <model>"; the Edit page was removed by DT1, 2026-12-01) opens in the Image Studio:
 *  its stamp is the Studio's shape — the model, the pictures as sent (the marked copy first), the prompt, the settings */
export const EDIT_OPEN = {
  label: "Open in Studio",
  hint: "Opens the Image Studio with this try's model, its pictures as sent (the marked one first), the prompt exactly as sent and its settings. Nothing is spent until you press Generate.",
} as const;
export function editPageTargetOf(r: FromRow | null | undefined): StudioTarget | null {
  if (!r) return null;
  const p = paramsOf(r);
  const runId = workflowRunOf(p);
  if (!runId || !isEditNote(p.note)) return null;
  return { mode: "image", from: runId, href: `/studio/images?open=${runId}`, hint: EDIT_OPEN.hint, label: EDIT_OPEN.label };
}
/** where a result was made, when that page opens it again: Blueprints or the Studio (an old Edit try too) (null: none —
 *  an older row) */
export const madeInTargetOf = (r: FromRow | null | undefined): StudioTarget | null => blueprintTargetOf(r) ?? studioPageTargetOf(r) ?? editPageTargetOf(r);
/** /studio/<path>?from=<id> (the old mode's path — the old Studio's own reads; no link leads there any more) */
export const studioFromHref = (mode: StudioMode, from: string): string => `${modeHref(mode)}?from=${encodeURIComponent(from)}`;
/** OS2 (2026-12-03, the owner: "adapt them to be whatever the final model is"): an output made before the Studio of
 *  2026-11-26 opens in today's Image or Video Studio by its row or run (`?from=<id>`, lib/studio/fromGeneration.ts): a model
 *  run on its model, an old Wan bar video on Wan 3.0 Prime, a Qwen 2.1 swap on Character swap */
export const GENERATION_OPEN = {
  label: "Open in Studio",
  hint: "Opens the Studio with this output's model, the prompt as sent, its pictures and its settings. Nothing is spent until you press Generate.",
  swap: "Opens Character swap with the picture this swap reproduced and her. Nothing is spent until you press Generate.",
  carousel: "Opens the Image Studio's Carousel with this carousel's picture of her. The slides are made again. Nothing is spent until you press Generate.",
} as const;
/** /studio/images|videos?from=<row or run id> */
export const generationHref = (kind: StudioKind, from: string): string => `${STUDIO_PATH[kind]}?from=${encodeURIComponent(from.toLowerCase())}`;
/** which Studio an old row opens in (null: none — an audio or text run, an old GPU model with no Studio counterpart) */
function generationKindOf(r: FromRow): StudioKind | null {
  const shape = genShapeOf(r);
  if (shape === "swap") return "image";
  if (shape === "wanBar" || shape === "upscale") return "video";
  if (shape === "gpu") return r.mode === "video" ? "video" : "image";
  if (shape !== "run") return null;
  const run = paramsOf(r).run as Obj;
  const kind = str(run.kind);
  if (kind === "video" || kind === "image") return kind;
  if (kind) return null;
  // a run written before its kind was stamped: the model's id says it
  return /video|r2v|t2v|i2v/i.test(str(run.model)) ? "video" : "image";
}
/** the lightbox's / History's row: an output's row → the Studio's address, or null (hidden). A carousel slide a workflow
 *  made opens from its run (`workflowRef` = the run's workflow: its inputs hold the photo, the plan and her face). */
export function studioTargetOf(r: FromRow | null | undefined, o: { workflowRef?: string | null } = {}): StudioTarget | null {
  if (!r || !UUID_RE.test(r.id)) return null;
  const made = madeInTargetOf(r);
  if (made) return made;
  const p = paramsOf(r);
  const runId = workflowRunOf(p);
  // CB2 (2026-12-01): a carousel slide a workflow made (builtin:carousel) opens the Image Studio's Carousel engine from its
  // run (her picture, the positions, her face); OS2: an older slide row (no run) opens the Carousel with its picture of her
  if (builtinOf(o.workflowRef) === "carousel" || isObj(p.carousel) || r.mode === "carousel") {
    if (runId) return carouselTarget(runId);
    const photo = isObj(p.carousel) ? str(p.carousel.photoUrl) : "";
    return photo ? { mode: "image", from: r.id.toLowerCase(), href: carouselEngineHref(photo, r.character_id ?? null), hint: GENERATION_OPEN.carousel, label: GENERATION_OPEN.label } : null;
  }
  const kind = generationKindOf(r);
  if (!kind) return null;
  const hint = genShapeOf(r) === "swap" ? GENERATION_OPEN.swap : GENERATION_OPEN.hint;
  return { mode: kind, from: r.id.toLowerCase(), href: generationHref(kind, r.id), hint, label: GENERATION_OPEN.label };
}
/** CB2: the Carousel engine's words and address for a carousel run */
export const CAROUSEL_OPEN = {
  label: "Open in Studio",
  hint: "Opens the Image Studio's Carousel with this run's picture, her face and the positions. The slides are made again, not the poses. Nothing is spent until you press Generate.",
} as const;
const carouselTarget = (runId: string): StudioTarget => ({ mode: "image", from: runId.toLowerCase(), href: `/studio/images?open=${runId.toLowerCase()}`, hint: CAROUSEL_OPEN.hint, label: CAROUSEL_OPEN.label });
/** History's run row: a workflow run of a built-in the Studio makes, or a reel made outside the app and imported (one
 *  run, not a batch) → its address by the run id (OS2: the Studio finds the run's paid row and opens it on its model) */
export function studioTargetOfRun(o: { id: string; slug: string | null; batch: boolean }): StudioTarget | null {
  if (o.batch || !UUID_RE.test(o.id)) return null;
  const b = builtinOf(o.slug);
  // CB2: a builtin:carousel run opens the Image Studio's Carousel engine
  if (b === "carousel") return carouselTarget(o.id);
  const imported = str(o.slug).startsWith("import:");
  const kind: StudioKind | null = b === "image" || b === "image-edit" ? "image" : b === "video" || b === "seedance" || imported ? "video" : null;
  return kind ? { mode: kind, from: o.id.toLowerCase(), href: generationHref(kind, o.id), hint: GENERATION_OPEN.hint, label: GENERATION_OPEN.label } : null;
}

// ── the status line ──────────────────────────────────────────────────────────────────────────────────────────────────
/** what the page keeps of an opened row (the draft's `opened`) */
export type Opened = {
  /** the generations row (null: a carousel opened from its run) */
  rowId: string | null;
  /** the run it came from: the workflow run, else the row itself */
  runId: string;
  href: string;
  kind: RowKind;
  /** the prompt as opened (Video / Image) — "exactly as sent" while the editor still holds it */
  prompt: string;
  /** the pictures and settings as opened (openedSig*) */
  sig: string;
  notes: string[];
  characterName: string;
};
/** History's link for the run: a workflow run's view, else the row opened in the list (an old bar row has no run view) */
export const openedHrefOf = (runId: string, workflow: boolean): string => (workflow ? `/history/${encodeURIComponent(runId)}` : `/history?run=${encodeURIComponent(runId)}`);
export type OpenedLine = { lead: string; run: string; tail: string; exact: boolean; href: string; notes: string[] };
/** `Opened from run 4b6e · exactly as sent · ` + Open the run (Carousel: the photo, the plan and her face …) */
export function openedLineOf(o: Opened, now: { prompt?: string; sig: string }): OpenedLine {
  if (o.kind === "carousel") return { lead: OPEN_COPY.openedFrom, run: runShortId(o.runId), tail: ` · ${OPEN_COPY.carouselLine} · `, exact: true, href: o.href, notes: o.notes };
  const exact = (now.prompt ?? "") === o.prompt && now.sig === o.sig;
  return { lead: OPEN_COPY.openedFrom, run: runShortId(o.runId), tail: ` · ${exact ? OPEN_COPY.exact : OPEN_COPY.edited} · `, exact, href: o.href, notes: o.notes };
}
/** the Image mode's three slots (imageView.IMAGE_ROLES — not imported: imageView imports this file's types) */
const IMAGE_PICK_ROLES: readonly CharacterRole[] = ["face", "body", "expressions"];
/** on an edit model the model and its settings count too */
export const openedSigImage = (d: {
  photo: { url: string } | null; picks: Picks; clothing: Clothing; extras: readonly Extra[]; settings: ImageSettings;
  model?: string; edit?: Partial<Record<EditModelKey, Record<string, string | null>>>;
  /** her extras toggled on (absent / none = no extras in the signature) */
  herExtras?: readonly HerExtra[];
}): string => {
  const base: unknown[] = [d.photo?.url ?? null, IMAGE_PICK_ROLES.map((r) => d.picks[r]?.url ?? null), d.clothing.mode === "pick" ? (d.clothing.byHand?.url ?? null) : null, d.extras.map((x) => x.url), d.settings];
  if (d.herExtras?.length) base.push(d.herExtras.map((x) => x.url));
  const em = d.model && d.model !== "qwen" ? editModelOf(d.model) : null;
  return JSON.stringify(em ? [...base, em.key, d.edit?.[em.key] ?? {}] : base);
};
export const openedSigVideo = (d: {
  clip: { url: string } | null; picks: Picks; outfitUrl: string | null; background: Background | null; props: readonly Prop[]; settings: Settings;
  /** her extras toggled on (absent / none = no extras in the signature) */
  herExtras?: readonly HerExtra[];
}): string => {
  const base: unknown[] = [d.clip?.url ?? null, ROLES.map((r) => d.picks[r]?.url ?? null), d.outfitUrl, d.background?.url ?? null, d.props.map((p) => [p.url, p.label]), d.settings];
  if (d.herExtras?.length) base.push(d.herExtras.map((x) => x.url));
  return JSON.stringify(base);
};

// ── the pictures ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** a slot's picture from the row: hers when it is still in her set (by the row's asset id with the same URL, else by the
 *  URL — any kind of hers, a slot is a position), else the URL itself marked "from the run" — never a re-pick, never
 *  her ★ */
export function pickFromRow(c: CharacterWithAssets | null, role: CharacterRole, url: string, assetId: string | null): RolePick {
  const mine = c ? allAssetsOf(c) : [];
  const a = (assetId ? mine.find((x) => x.id === assetId && x.url === url) : undefined) ?? mine.find((x) => x.url === url);
  if (a) return pickOfAsset(a, "picked");
  return { url, assetId: null, name: fileNameOf(url) || null, forUse: "any", star: false, rule: "picked", fromRun: true };
}
const assetIdOf = (refs: Obj, role: CharacterRole): string | null => {
  const r = refs[role];
  return isObj(r) && typeof r.assetId === "string" ? r.assetId : typeof r === "string" ? r : null;
};

// ── Image (a Qwen 2.1 swap row) ──────────────────────────────────────────────────────────────────────────────────────
export type ImageFromRow = {
  photo: StudioPhoto; characterId: string | null; picks: Picks; clothing: Clothing; extras: Extra[]; task: string; prompt: string; settings: ImageSettings;
  /** her extras the row sent (toggled on), the rest of its extras in `extras` */
  herExtras: HerExtra[];
  opened: Opened;
};
/** a row's extras split — hers (by URL among her extras: the ids the row kept first, then any; an older row's solo /
 *  full sheet is an extra of hers now) toggled on, the rest as plain extras, in the row's order */
function splitExtras(c: CharacterWithAssets | null, urls: readonly string[], ids: readonly string[]): { her: HerExtra[]; rest: Extra[] } {
  const mine: CharacterAsset[] = c ? allAssetsOf(c).filter((a) => a.role === EXTRA_ROLE) : [];
  const her: HerExtra[] = [];
  const rest: Extra[] = [];
  for (const u of urls) {
    const a = mine.find((x) => x.url === u && ids.includes(x.id)) ?? mine.find((x) => x.url === u) ?? null;
    if (a && !her.some((h) => h.assetId === a.id)) her.push({ assetId: a.id, url: a.url, label: extraLabelOf(a) });
    else rest.push({ url: u, name: fileNameOf(u) });
  }
  return { her, rest };
}
export function imageFromRow(r: FromRow, c: CharacterWithAssets | null): ImageFromRow | { error: string } {
  if (rowKindOf(r) !== "swap") return { error: rowKindOf(r) ? OPEN_COPY.wrongMode(MODE_WORD[MODE_OF[rowKindOf(r)!]]) : OPEN_COPY.cannot };
  const p = paramsOf(r);
  const sw = p.swap as Obj;
  const refs = isObj(sw.refs) ? sw.refs : {};
  const ids = isObj(sw.refAssets) ? sw.refAssets : {};
  const name = str(sw.characterName);
  const characterId = r.character_id ?? null;
  const wfRun = workflowRunOf(p);
  const runId = wfRun ?? r.id.toLowerCase();
  // the row's exact pictures, every slot — one the swap did not send stays out (null), editable from there
  const picks: Picks = {};
  const urls: Record<string, string> = { face: str(refs.head), body: str(refs.body), expressions: str(refs.expressions) };
  for (const role of IMAGE_PICK_ROLES) picks[role] = urls[role] ? pickFromRow(c, role, urls[role], typeof ids[role] === "string" ? (ids[role] as string) : null) : null;
  const cloth = str(refs.clothing);
  const clothing: Clothing = cloth ? { mode: "pick", byHand: { id: cloth, url: cloth, name: fileNameOf(cloth) } } : { mode: "none", byHand: null };
  // an older row's sheets (they went before the clothing) open as extras, first; her extras toggled on
  const sheets = [str(refs.solo), str(refs.full)].filter(Boolean);
  const rowExtras = [...sheets, ...(Array.isArray(refs.extras) ? refs.extras.filter((u): u is string => typeof u === "string" && !!u) : [])];
  const herIds = Array.isArray(ids.extras) ? (ids.extras as unknown[]).filter((x): x is string => typeof x === "string") : [];
  const { her: herExtras, rest: extras } = splitExtras(c, rowExtras, herIds);
  const notes: string[] = [];
  if (sheets.length && cloth) notes.push(OPEN_COPY.sheetMoved);
  const seed = num(sw.seed);
  if (seed === null) notes.push(OPEN_COPY.noSeed("Qwen 2.1"));
  const steps = num(sw.steps) ?? 80;
  if (steps < 40 || steps > 80) notes.push(OPEN_COPY.stepsOutside(steps));
  if (!c) notes.push(OPEN_COPY.charGone(name));
  const settings: ImageSettings = {
    steps, batch: num(sw.batch) ?? 1, seed: seed === null ? "" : String(Math.round(seed)), lut: num(sw.lutStrength) ?? 0.3, megapixels: num(sw.megapixels),
  };
  const prompt = sentPromptOf(r)!;
  const photo: StudioPhoto = { url: str(sw.canvasUrl), source: "history", id: null, title: c?.name ?? name, runId, characterId };
  const out = { photo, characterId, picks, clothing, extras, herExtras, task: str(sw.task), prompt, settings };
  return { ...out, opened: { rowId: r.id.toLowerCase(), runId, href: openedHrefOf(runId, !!wfRun), kind: "swap", prompt, sig: openedSigImage(out), notes, characterName: c?.name ?? name } };
}

// ── Image on an edit model (a builtin:image-edit run's model row) ────────────────────────────────────────────────────
export type EditFromRow = ImageFromRow & { model: EditModelKey; edit: Record<string, string | null> };
/** the roles a builtin:image-edit message step names (photo, the three slots, clothing, extra; an older row's solo /
 *  full read as extras) */
const EDIT_ROLES: readonly string[] = ["photo", "face", "body", "expressions", "solo", "full", "clothing", "extra"];
/** the row's pictures with their roles: the run's message step says them in order (`roles`, its list the same URLs);
 *  else the row's references (face / body / expressions / outfit by URL), the first picture the photo and any other one
 *  an extra */
function editRolesOf(list: readonly string[], p: Obj, view: FromView | null): string[] {
  const steps = view && Array.isArray(view.steps) ? (view.steps as Obj[]) : [];
  const ms = steps.filter((s) => s.key === "message" && isObj(s.outputs)).pop();
  const out = ms ? (ms.outputs as Obj) : null;
  const roles = out && Array.isArray(out.roles) ? (out.roles as unknown[]).map(str) : [];
  const sent = out ? [...(Array.isArray(out.images) ? out.images : []), ...(Array.isArray(out.image_urls) ? out.image_urls : [])].map(str) : [];
  if (roles.length === list.length && sent.length === list.length && sent.every((u, i) => u === list[i]) && roles.every((r) => EDIT_ROLES.includes(r))) return roles;
  const refs = isObj(p.references) ? p.references : {};
  const urlOf = (k: string) => (isObj(refs[k]) ? str((refs[k] as Obj).url) : "");
  return list.map((u, i) => {
    if (i === 0) return "photo";
    const role = (["face", "body", "expressions"] as const).find((k) => urlOf(k) === u);
    return role ?? (urlOf("outfit") === u ? "clothing" : "extra");
  });
}
export function editFromRow(r: FromRow, view: FromView | null, c: CharacterWithAssets | null): EditFromRow | { error: string } {
  const kind = rowKindOf(r);
  if (kind !== "edit") return { error: kind ? OPEN_COPY.wrongMode(MODE_WORD[MODE_OF[kind]]) : OPEN_COPY.cannot };
  const p = paramsOf(r);
  const run = p.run as Obj;
  const m = editModelOf(str(run.model))!;
  const list = editListOf(run);
  const roles = editRolesOf(list, p, view);
  const refs = isObj(p.references) ? p.references : {};
  const picks: Picks = {};
  for (const role of IMAGE_PICK_ROLES) {
    const k = roles.indexOf(role);
    // a role the run did not send stays out (null) — on an edit model the face too
    picks[role] = k >= 0 ? pickFromRow(c, role, list[k], assetIdOf(refs, role)) : null;
  }
  const ck = roles.indexOf("clothing");
  const outfitName = isObj(refs.outfit) ? str((refs.outfit as Obj).name) : "";
  const clothing: Clothing = ck >= 0 ? { mode: "pick", byHand: { id: list[ck], url: list[ck], name: outfitName || fileNameOf(list[ck]) } } : { mode: "none", byHand: null };
  // her extras (references.extras' ids, else by URL among hers; an older row's solo / full sheet too), the rest plain
  const sheetUrls = list.filter((_, i) => roles[i] === "solo" || roles[i] === "full");
  const herIds = Array.isArray(refs.extras) ? (refs.extras as unknown[]).flatMap((x) => (isObj(x) && typeof x.assetId === "string" ? [x.assetId] : [])) : [];
  const { her: herExtras, rest: extras } = splitExtras(c, [...sheetUrls, ...list.filter((_, i) => roles[i] === "extra")], herIds);
  const inputs = isObj(run.inputs) ? run.inputs : {};
  const edit: Record<string, string | null> = Object.fromEntries(m.settings.map((sp) => [sp.key, typeof inputs[sp.key] === "string" ? (inputs[sp.key] as string) : null]));
  const vin = view && isObj(view.inputs) ? view.inputs : null;
  const notes: string[] = [];
  const name = str(run.characterName);
  if (!c) notes.push(OPEN_COPY.charGone(name));
  if (!vin) notes.push(OPEN_COPY.noNote);
  const characterId = r.character_id ?? (str(run.characterId) || null);
  const wfRun = workflowRunOf(p)!;
  const prompt = sentPromptOf(r)!;
  const photo: StudioPhoto = { url: list[0], source: "history", id: null, title: c?.name ?? name, runId: wfRun, characterId };
  // the Qwen 2.1 settings are not the row's (an edit has none): its defaults stand, unchanged
  const settings: ImageSettings = { steps: 80, batch: 1, seed: "", lut: 0.3, megapixels: null };
  const out = { photo, characterId, picks, clothing, extras, herExtras, task: vin ? str(vin.task) : "", prompt, settings, model: m.key, edit };
  if (sheetUrls.length && ck >= 0) notes.push(OPEN_COPY.sheetMoved);
  const sig = openedSigImage({ ...out, edit: { [m.key]: edit } });
  return { ...out, opened: { rowId: r.id.toLowerCase(), runId: wfRun, href: openedHrefOf(wfRun, true), kind: "edit", prompt, sig, notes, characterName: c?.name ?? name } };
}

// ── Video (a Wan 3.0 row: an old bar row, or a workflow's model row) ────────────────────────────────────────────────
type Upload = { role: string; url: string; label?: string; index?: number; char?: number | null; name?: string };
export type VideoFromRow = {
  model: "wan"; clip: StudioClip; characterId: string | null; picks: Picks; outfit: { mode: "pick" | "none"; byHand: { id: string; url: string; name: string } | null };
  background: Background | null; props: Prop[]; note: string; prompt: string; settings: Settings; opened: Opened;
  /** the row's first props that are her extras (toggled on, in the row's order); the rest stay `props` */
  herExtras: HerExtra[];
};
/** a Wan row's props split — the LEADING ones that are her Extras pictures (by the ids its run's character entry named,
 *  else by URL) open as her extras toggled on; from the first that is not, every prop stays a prop (labelled as sent) —
 *  so the @ numbering opens exactly as the row ran (her extras are the first props: the who step's rule) */
function splitWanProps(c: CharacterWithAssets | null, props: readonly Prop[], ids: readonly string[]): { her: HerExtra[]; rest: Prop[] } {
  const mine: CharacterAsset[] = c ? allAssetsOf(c).filter((a) => a.role === EXTRA_ROLE) : [];
  const her: HerExtra[] = [];
  let k = 0;
  for (; k < props.length; k++) {
    const p = props[k];
    const a = mine.find((x) => x.url === p.url && ids.includes(x.id)) ?? mine.find((x) => x.url === p.url) ?? null;
    if (!a || her.some((h) => h.assetId === a.id)) break;
    her.push({ assetId: a.id, url: a.url, label: extraLabelOf(a) });
  }
  return { her, rest: props.slice(k) };
}
const uploadOf = (v: unknown): Upload | null => {
  if (!isObj(v) || typeof v.url !== "string" || !v.url || typeof v.role !== "string") return null;
  return { role: v.role, url: v.url, ...(typeof v.label === "string" ? { label: v.label } : {}), ...(typeof v.index === "number" ? { index: v.index } : {}), char: typeof v.char === "number" ? v.char : null };
};
/** a workflow row's refers → the uploads with their roles: the run view's prompt step (the job's own @ order, exact) when
 *  its pictures are the refers sent; else the row's references — any picture none of them names is the background
 *  (compose's order: face, body, expressions, outfit, background, props) */
function rolesOfRefers(refers: Upload[], p: Obj, view: FromView | null): Upload[] | null {
  const steps = view && Array.isArray(view.steps) ? (view.steps as Obj[]) : [];
  const ps = steps.filter((s) => s.key === "prompt" && isObj(s.outputs)).pop();
  const ups = ps && Array.isArray((ps.outputs as Obj).uploads) ? ((ps.outputs as Obj).uploads as unknown[]).map(uploadOf).filter((u): u is Upload => !!u && u.role !== "video") : [];
  if (ups.length && ups.length === refers.length && ups.every((u, i) => u.url === refers[i].url)) return ups;
  const refs = isObj(p.references) ? p.references : {};
  const urlOf = (k: string) => (isObj(refs[k]) ? str((refs[k] as Obj).url) : "");
  const props = Array.isArray(refs.props) ? (refs.props as unknown[]).filter(isObj) : [];
  const out: Upload[] = [];
  let bg = false;
  for (const r of refers) {
    const role = (["face", "body", "expressions", "outfit"] as const).find((k) => urlOf(k) === r.url);
    if (role) out.push({ role, url: r.url, char: 0 });
    else {
      const k = props.findIndex((x) => x.url === r.url);
      if (k >= 0) out.push({ role: "prop", url: r.url, label: str(props[k].label), index: k, char: null });
      else if (!bg) {
        bg = true;
        out.push({ role: "background", url: r.url, char: null });
      } else return null; // two pictures nothing names: not mappable
    }
  }
  return out;
}
export function videoFromRow(r: FromRow, view: FromView | null, c: CharacterWithAssets | null): VideoFromRow | { error: string } {
  const kind = rowKindOf(r);
  if (kind !== "wanBar" && kind !== "wanRun") {
    if (kind) return { error: OPEN_COPY.wrongMode(MODE_WORD[MODE_OF[kind]]) };
    const p = paramsOf(r);
    return { error: (p.wan || isObj(p.run)) && peopleOf(p) > 1 ? OPEN_COPY.manyPeople : OPEN_COPY.cannot };
  }
  const p = paramsOf(r);
  const notes: string[] = [];
  let clipUrl = "";
  let clipSeconds = 0;
  let ups: Upload[] = [];
  let st: Obj = {};
  let note = "";
  const refs = isObj(p.references) ? p.references : {};
  const job = isObj(p.job) ? p.job : {};
  const ch0 = Array.isArray(job.characters) && isObj(job.characters[0]) ? (job.characters[0] as Obj) : {};
  if (kind === "wanBar") {
    const all = (p.uploads as unknown[]).map(uploadOf).filter((u): u is Upload => !!u);
    clipUrl = all.find((u) => u.role === "video")?.url ?? (isObj(job.clip) ? str(job.clip.url) : str(job.clip));
    clipSeconds = isObj(job.clip) ? (num(job.clip.seconds) ?? 0) : 0;
    ups = all.filter((u) => u.role !== "video");
    st = isObj(p.settings) ? p.settings : {};
    note = str(job.user);
  } else {
    const run = p.run as Obj;
    const inputs = isObj(run.inputs) ? run.inputs : {};
    const refers = (inputs.refers as unknown[]).filter(isObj).map((x) => ({ role: str(x.type), url: str(x.url) }));
    clipUrl = refers.find((x) => x.role === "video")?.url ?? "";
    const mapped = rolesOfRefers(refers.filter((x) => x.role === "image").map((x) => ({ role: "image", url: x.url })), p, view);
    if (!mapped) return { error: OPEN_COPY.cannot };
    ups = mapped;
    st = inputs;
    const vin = view && isObj(view.inputs) ? view.inputs : null;
    if (vin) note = str(vin.extra);
    else notes.push(OPEN_COPY.noNote);
  }
  if (!clipUrl || !ups.some((u) => u.role === "face")) return { error: OPEN_COPY.cannot };
  const characterId = r.character_id ?? (str(p.characterId) || (isObj(p.run) ? str((p.run as Obj).characterId) : "") || null);
  const name = str(ch0.name) || (isObj(p.run) ? str((p.run as Obj).characterName) : "");
  const picks: Picks = {};
  for (const role of ROLES) {
    const u = ups.find((x) => x.role === role);
    // a role the row did not send = "No picture" (the face is always there — checked above)
    picks[role] = u ? pickFromRow(c, role, u.url, assetIdOf(refs, role)) : null;
  }
  const ou = ups.find((u) => u.role === "outfit");
  const outfitName = (isObj(refs.outfit) ? str((refs.outfit as Obj).name) : "") || (isObj(ch0.outfit) ? str((ch0.outfit as Obj).name) : "");
  const outfit: VideoFromRow["outfit"] = ou ? { mode: "pick", byHand: { id: ou.url, url: ou.url, name: outfitName || fileNameOf(ou.url) } } : { mode: "none", byHand: null };
  const bu = ups.find((u) => u.role === "background");
  const bgName = isObj(job.background) ? str((job.background as Obj).name) : "";
  const background: Background | null = bu ? { id: bu.url, url: bu.url, name: bgName || fileNameOf(bu.url) } : null;
  const jobProps = Array.isArray(job.props) ? (job.props as unknown[]).filter(isObj) : [];
  const sentProps: Prop[] = ups
    .filter((u) => u.role === "prop")
    .map((u, i) => ({ url: u.url, label: u.label ?? "", name: str(jobProps[u.index ?? i]?.name) || fileNameOf(u.url) }));
  // the leading props that are her extras (the run's character entry names them by id) → her extras, toggled on
  const vin0 = view && isObj(view.inputs) && Array.isArray(view.inputs.characters) && isObj(view.inputs.characters[0]) ? (view.inputs.characters[0] as Obj) : {};
  const herIds = Array.isArray(vin0.extras) ? (vin0.extras as unknown[]).filter((x): x is string => typeof x === "string") : [];
  const { her: herExtras, rest: props } = splitWanProps(c, sentProps, herIds);
  const seed = num(st.seed);
  if (seed === null) notes.push(OPEN_COPY.noSeed("Wan 3.0 Prime"));
  if (!c) notes.push(OPEN_COPY.charGone(name));
  const duration = num(st.duration);
  const settings: Settings = {
    resolution: str(st.resolution).toLowerCase() || "480p",
    duration: duration !== null && duration > 0 ? Math.round(duration) : "auto",
    ratio: str(st.ratio) || "adaptive",
    audio: typeof st.audio === "boolean" ? st.audio : true,
    seed: seed === null ? "" : String(Math.round(seed)),
  };
  const wfRun = workflowRunOf(p);
  const runId = wfRun ?? r.id.toLowerCase();
  const clip: StudioClip = { url: clipUrl, seconds: clipSeconds, poster: null, source: "history", runId };
  const prompt = sentPromptOf(r)!;
  const out = { model: "wan" as const, clip, characterId, picks, outfit, background, props, herExtras, note, prompt, settings };
  const sig = openedSigVideo({ clip, picks, outfitUrl: ou?.url ?? null, background, props, settings, herExtras });
  return { ...out, opened: { rowId: r.id.toLowerCase(), runId, href: openedHrefOf(runId, !!wfRun), kind, prompt, sig, notes, characterName: c?.name ?? name } };
}


/** a run view → the row of its paid step (the model / gpu step's generation — the newest attempt), else null */
export function paidRowOfView(view: FromView): string | null {
  const steps = Array.isArray(view.steps) ? (view.steps as Obj[]) : [];
  const paid = steps.filter((s) => (s.kind === "model" || s.kind === "gpu") && typeof s.generationId === "string" && s.generationId);
  const done = paid.filter((s) => s.status === "done");
  const s = (done.length ? done : paid).pop();
  return s ? (s.generationId as string) : null;
}
