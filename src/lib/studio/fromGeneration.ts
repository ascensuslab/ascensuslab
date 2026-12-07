// OS2 (2026-12-03, the owner: "old generations, if I open them in Studio, it's gonna open an old, ruined version of the old
// Studio … adapt them to be whatever the final model is"): an output made before the Studio of 2026-11-26 — the old Wan
// bar, a builtin:video / image-edit run, a Qwen 2.1 swap, a Playground run, a reel made outside the app and imported —
// read as the Studio's draft, so "Open in Studio" lands on today's Image or Video Studio like any try made there.
//   - a model run (params.run: model + inputs — every Atlas row, the imported reels' too) → that model, its prompt with the
//     composer's tags, the files it got in order, the settings it took;
//   - an old Wan bar row (params.wan + uploads) → Wan 3.0 Prime with the uploads in order, its prompt, its settings;
//   - a Qwen 2.1 swap (mode "swap") → Character swap with the swapped picture in its place and her as the character
//     (Qwen is not a Studio model any more; Character swap is what replaced it);
//   - an upscale → its upscaler with the source video and its settings;
//   - an old RunPod row (Krea i2i / t2i / grid / faceswap, Wan 2.2 "video") → the Studio's default model of its kind with
//     its picture(s) or clip and its prompt (those models are gone).
// The 2026-12-03 survey of every finished row found these shapes; an old carousel slide opens the Carousel engine
// (studio/fromRow.ts), a Studio try by its run (?open=).
// A fact the row does not hold stays empty — nothing is guessed. Pure: no fetch, no React.

import { swapHandoffHref } from "@/lib/characterSwap/video";
import { swapCarouselHref } from "@/lib/studio/swapHref";
import { CHARACTER_SWAP } from "@/lib/studio/characterSwap";
import { studioHref } from "@/lib/studio/studioHref";
import { STUDIO_DEFAULT_MODEL, kindOfUrl, type StudioDraft, type StudioPic, type StudioValue } from "@/lib/studio/play";
import { normalizeTags } from "@/lib/studio/tags";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const isValue = (v: unknown): v is StudioValue => typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v));
const URL_RE = /^https?:\/\//;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** the Wan 3.0 Prime reference model (the old bar's and the old builtin:video's) */
export const WAN_PRIME = "alibaba/wan-3.0-prime/reference-to-video";

/** a generations row as read here (the Feed's / History's row) */
export type GenRow = { id: string; mode?: string | null; model?: string | null; prompt?: string | null; params?: unknown; character_id?: string | null };
export type GenShape = "run" | "wanBar" | "swap" | "upscale" | "gpu";

const FROM = "From the run";
const LABELS: Readonly<Record<string, string>> = { video: "Reel", face: "Her face", body: "Her body", expressions: "Her expressions", outfit: "Outfit", head: "Her face" };
const pic = (url: string, kind: "image" | "video" | null, label: string): StudioPic => {
  const k = kind ?? kindOfUrl(url);
  return { url, kind: k, label: label || (k === "video" ? "Reel" : "Picture"), from: FROM };
};
/** each file once, in order */
const uniq = (pics: StudioPic[]): StudioPic[] => pics.filter((p, i) => pics.findIndex((x) => x.url === p.url) === i);

const paramsOf = (r: GenRow): Obj => (isObj(r.params) ? r.params : {});
const runOf = (p: Obj): Obj | null => (isObj(p.run) && str(p.run.model).includes("/") ? p.run : null);
const charOf = (r: GenRow, p: Obj): string | null => {
  const run = isObj(p.run) ? p.run : {};
  const id = str(r.character_id) || str(p.characterId) || str(run.characterId) || (Array.isArray(p.characterIds) ? str(p.characterIds[0]) : "");
  return UUID_RE.test(id) ? id.toLowerCase() : null;
};

/** which old shape a row is (null: none the Studio can take — an upscale, an LLM call, a row without its inputs) */
export function genShapeOf(r: GenRow | null | undefined): GenShape | null {
  if (!r) return null;
  const p = paramsOf(r);
  if (isObj(p.carousel)) return null;
  if (r.mode === "upscale" || isObj(p.upscale)) return isObj(p.upscale) && URL_RE.test(str(p.upscale.sourceUrl)) && str(r.model).includes("/") ? "upscale" : null;
  if (r.mode === "swap" || isObj(p.swap)) return isObj(p.swap) && URL_RE.test(str(p.swap.canvasUrl)) ? "swap" : null;
  const run = runOf(p);
  if (run) return isObj(run.inputs) || isObj(run.sent) ? "run" : null;
  if (p.wan && Array.isArray(p.uploads)) return "wanBar";
  if (GPU_MODES.includes(str(r.mode)) && (URL_RE.test(str(p.imageUrl)) || URL_RE.test(str(p.videoUrl)) || realPrompt(r.prompt))) return "gpu";
  return null;
}
/** the old RunPod rows' modes (Krea pictures, Wan 2.2 videos) */
const GPU_MODES = ["i2i", "t2i", "grid", "faceswap", "video"];
/** their stand-in prompts ("[faceswap] isabelle", "[video] 9s 704×1280") are no prompts */
const realPrompt = (t: unknown): string => (str(t).startsWith("[") ? "" : str(t));

/** the model the row opens on (Character swap for a Qwen swap), null: none */
export function genModelOf(r: GenRow | null | undefined): string | null {
  const shape = genShapeOf(r);
  if (!shape || !r) return null;
  if (shape === "swap") return CHARACTER_SWAP;
  if (shape === "wanBar") return WAN_PRIME;
  if (shape === "upscale") return str(r.model);
  if (shape === "gpu") return r.mode === "video" ? STUDIO_DEFAULT_MODEL.video : STUDIO_DEFAULT_MODEL.image;
  return str((paramsOf(r).run as Obj).model);
}

/** a model run's files in the order it got them (our own copies: `inputs`, not the provider's `sent`) and its settings */
function readInputs(inputs: Obj): { prompt: string; pictures: StudioPic[]; settings: Record<string, StudioValue> } {
  const pictures: StudioPic[] = [];
  const settings: Record<string, StudioValue> = {};
  for (const [k, v] of Object.entries(inputs)) {
    if (k === "prompt" || k === "model") continue;
    if (Array.isArray(v)) {
      for (const x of v) {
        const url = str(isObj(x) ? x.url : x);
        if (!URL_RE.test(url)) continue;
        const type = isObj(x) && (x.type === "video" || x.type === "image") ? x.type : null;
        pictures.push(pic(url, type, isObj(x) ? str(x.label) : ""));
      }
    } else if (typeof v === "string" && URL_RE.test(v)) pictures.push(pic(v, null, ""));
    else if (isValue(v)) settings[k] = v;
  }
  return { prompt: str(inputs.prompt), pictures: uniq(pictures), settings };
}

/** the row as the Studio's draft over `base` (the page's own draft: its other models' settings, the tries count), null:
 *  not a row the Studio can take */
export function draftOfGeneration(r: GenRow, base: StudioDraft): StudioDraft | null {
  const shape = genShapeOf(r);
  if (!shape) return null;
  const p = paramsOf(r);
  const characterId = charOf(r, p) ?? base.characterId;
  const at = (model: string, prompt: string, pictures: StudioPic[], settings: Record<string, StudioValue>): StudioDraft => ({
    ...base,
    model,
    prompt: normalizeTags(prompt.trim()),
    pictures,
    settings: { ...base.settings, [model]: settings },
    characterId,
    template: null,
  });
  if (shape === "swap") {
    // Character swap: the picture to reproduce in its place; her face, bust and body follow the character
    const sw = p.swap as Obj;
    return at(CHARACTER_SWAP, "", [pic(str(sw.canvasUrl), "image", "Picture to reproduce")], base.settings[CHARACTER_SWAP] ?? {});
  }
  if (shape === "wanBar") {
    const pics = (p.uploads as unknown[]).filter(isObj).filter((u) => URL_RE.test(str(u.url)));
    const pictures = uniq(pics.map((u) => pic(str(u.url), u.role === "video" ? "video" : kindOfUrl(str(u.url)), LABELS[str(u.role)] ?? str(u.label))));
    const settings: Record<string, StudioValue> = {};
    if (isObj(p.settings)) for (const [k, v] of Object.entries(p.settings)) if (isValue(v)) settings[k] = v;
    if (typeof p.seed === "number") settings.seed = p.seed;
    return at(WAN_PRIME, str(p.prompt), pictures, settings);
  }
  if (shape === "upscale") {
    const u = p.upscale as Obj;
    const settings: Record<string, StudioValue> = {};
    for (const k of ["resolution", "fps"]) if (isValue(u[k])) settings[k] = u[k] as StudioValue;
    return at(str(r.model), "", [pic(str(u.sourceUrl), "video", "The video")], settings);
  }
  if (shape === "gpu") {
    const video = r.mode === "video";
    const pictures: StudioPic[] = [];
    if (URL_RE.test(str(p.videoUrl))) pictures.push(pic(str(p.videoUrl), "video", "The clip"));
    if (URL_RE.test(str(p.imageUrl))) pictures.push(pic(str(p.imageUrl), "image", "The picture"));
    const cells = isObj(p.grid) && Array.isArray(p.grid.cells) ? p.grid.cells : [];
    for (const c of cells) if (isObj(c) && URL_RE.test(str(c.value))) pictures.push(pic(str(c.value), "image", "Grid cell"));
    const model = video ? STUDIO_DEFAULT_MODEL.video : STUDIO_DEFAULT_MODEL.image;
    return at(model, realPrompt(r.prompt), uniq(pictures), base.settings[model] ?? {});
  }
  const run = p.run as Obj;
  const model = str(run.model);
  // our own copies first; a row that kept only the sent body still opens (its files are the provider's)
  const read = readInputs(isObj(run.inputs) ? run.inputs : (run.sent as Obj));
  const sentPrompt = isObj(run.sent) ? str(run.sent.prompt) : "";
  return at(model, sentPrompt || read.prompt, read.pictures, read.settings);
}

/** the workflow run a row belongs to (its strip try), null: a row made outside a workflow */
export function genRunOf(r: GenRow): string | null {
  const p = paramsOf(r);
  const id = isObj(p.workflow) ? str(p.workflow.runId) : "";
  return UUID_RE.test(id) ? id.toLowerCase() : null;
}

/** an old Studio mode's address (/studio/wan · seedance · image + its query, `get` reads one key) → today's Studio:
 *  ?from=<id> opens that output on today's model; ?reel= / ?reels= (Trending ids) go to the Video Studio's Character swap
 *  with ?for=; ?photo=trending:<id> goes to the Image Studio's Character swap with that post; else the mode's Studio. Pure. */
export function legacyStudioTarget(path: string, get: (k: string) => string | null): string {
  const kind = path === "image" ? "image" : "video";
  const forId = (get("for") ?? "").trim().toLowerCase();
  const her = UUID_RE.test(forId) ? forId : null;
  const from = (get("from") ?? "").trim().toLowerCase();
  if (UUID_RE.test(from)) return studioHref(kind, `from=${from}`);
  const reels = [...(get("reels") ?? "").split(","), get("reel") ?? ""].map((x) => x.trim()).filter((x) => /^[A-Za-z0-9_:.-]{1,120}$/.test(x));
  if (reels.length) return swapHandoffHref([...new Set(reels)], her);
  const photo = (get("photo") ?? "").trim();
  if (photo.startsWith("trending:")) return swapCarouselHref(photo.slice("trending:".length), her);
  return studioHref(kind);
}
