// OS2 (2026-12-03, Bartolic: "old generations, if I open them in Studio, it's gonna open an old, ruined version of the old
// Studio … adapt them to be visible in the new studio like a generation"): ANY finished generations row read as a Studio
// stamp — the model, the prompt, the pictures in their order, the settings — so "Open in Studio" puts it in the one Studio
// (/studio/images · /studio/videos) as a try of its own, whatever made it. PURE.
//
// The shapes (the 2026-12-03 survey of every completed row):
//   a model row       params.run { model, inputs, sent }  → that model; the prompt as sent; the inputs' files in order;
//                     the inputs' plain values as its settings (Playground, workflows, imports, reels, Studio steps)
//   a Wan bar row     params.wan + uploads + settings      → Wan 3.0 Prime; the prompt as submitted (trimmed); @Video1,
//                     @Image1… in the uploads' order; the bar's settings
//   a Qwen 2.1 swap   mode "swap" / params.swap            → the Image Studio's default model (Qwen 2.1 is not a Studio
//                     model): the photo, her head, expressions and body pictures; the prompt as sent
//   a carousel slide  params.carousel (no run)             → its model (Nano Banana 2): the photo; the slide's prompt
//   an upscale        mode "upscale" / params.upscale      → the BytePlus upscaler: the source video; its resolution
//   an old RunPod row mode i2i / t2i / grid / faceswap      → the Image Studio's default model with its picture(s); a
//                     mode "video" (sky)                   → Wan 3.0 Prime with its clip and picture
// A row with none of these → null (nothing to open).

import { DEFAULT_MODEL, STUDIO_DEFAULT_MODEL, kindOfUrl, type StudioPic, type StudioStamp, type StudioValue } from "@/lib/studio/play";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const isUrl = (v: unknown): v is string => typeof v === "string" && /^https?:\/\//.test(v);
const isValue = (v: unknown): v is StudioValue => typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v));

/** a generations row, the columns read here */
export type StampRow = { id: string; mode?: string | null; model?: string | null; prompt?: string | null; params?: unknown; character_id?: string | null };

const FROM = "From the generation";
const pic = (url: string, label: string, kind?: "image" | "video"): StudioPic => ({ url, kind: kind ?? kindOfUrl(url), label, from: FROM });
/** the old RunPod rows' stand-in prompts ("[faceswap] isabelle", "[video] 9s 704×1280") are no prompts */
const realPrompt = (t: unknown): string => (str(t).startsWith("[") ? "" : str(t));
const stamp = (model: string, prompt: string, pictures: StudioPic[], settings: Record<string, StudioValue>, characterId: string | null): StudioStamp => ({
  v: 1,
  model,
  prompt,
  pictures: pictures.filter((p, i) => pictures.findIndex((q) => q.url === p.url) === i),
  settings,
  characterId,
  template: null,
  edited: false,
});

/** a model's inputs → its files in order (lists and single URLs) and its plain values (the prompt left out) */
function splitInputs(inputs: Obj): { pictures: StudioPic[]; settings: Record<string, StudioValue> } {
  const pictures: StudioPic[] = [];
  const settings: Record<string, StudioValue> = {};
  for (const [k, v] of Object.entries(inputs)) {
    if (k === "prompt") continue;
    if (Array.isArray(v)) {
      for (const x of v) {
        const u = isObj(x) ? x.url : x;
        if (isUrl(u)) pictures.push(pic(u, "From the run"));
      }
    } else if (isUrl(v)) pictures.push(pic(v, "From the run"));
    else if (isValue(v)) settings[k] = v;
  }
  return { pictures, settings };
}

const UPLOAD_LABEL: Record<string, string> = { video: "The clip", face: "Her face", body: "Her body", outfit: "Outfit", prop: "Prop", background: "Background" };

/** the row as a Studio stamp (see the header); null = not one the Studio opens */
export function stampOfRow(r: StampRow): StudioStamp | null {
  const p = isObj(r.params) ? r.params : {};
  const her = str(p.characterId) || str(r.character_id) || null;

  // a model row (the run's own model: what it was sent)
  const run = isObj(p.run) ? p.run : null;
  if (run && str(run.model)) {
    const inputs = isObj(run.inputs) ? run.inputs : {};
    const sent = isObj(run.sent) ? str(run.sent.prompt) : "";
    const { pictures, settings } = splitInputs(inputs);
    return stamp(str(run.model), sent || str(inputs.prompt), pictures, settings, her);
  }

  // a Wan bar row (the old Video Studio's bar)
  if (p.wan && Array.isArray(p.uploads)) {
    const pictures = (p.uploads as unknown[]).flatMap((u) => {
      if (!isObj(u) || !isUrl(u.url)) return [];
      const role = str(u.role);
      return [pic(u.url, UPLOAD_LABEL[role] ?? (role || "From the run"), role === "video" ? "video" : undefined)];
    });
    const settings: Record<string, StudioValue> = {};
    if (isObj(p.settings)) for (const [k, v] of Object.entries(p.settings)) if (isValue(v)) settings[k] = v;
    return stamp(STUDIO_DEFAULT_MODEL.video, str(p.prompt).trim(), pictures, settings, her);
  }

  // a Qwen 2.1 swap (RunPod): the Image Studio's model takes the same pictures
  if (r.mode === "swap" || isObj(p.swap)) {
    const sw = isObj(p.swap) ? p.swap : {};
    const refs = isObj(sw.refs) ? sw.refs : {};
    const pictures: StudioPic[] = [];
    if (isUrl(sw.canvasUrl)) pictures.push(pic(sw.canvasUrl, "The photo"));
    for (const [k, label] of [["head", "Her face"], ["expressions", "Her expressions"], ["body", "Her body"]] as const) if (isUrl(refs[k])) pictures.push(pic(refs[k], label));
    if (!pictures.length) return null;
    return stamp(DEFAULT_MODEL, str(r.prompt), pictures, {}, her);
  }

  // a carousel slide with no run (the old Carousel page)
  if (isObj(p.carousel)) {
    const c = p.carousel;
    if (!isUrl(c.photoUrl)) return null;
    return stamp(str(r.model) || DEFAULT_MODEL, str(r.prompt), [pic(c.photoUrl, "The photo")], {}, her);
  }

  // an upscale (the source video)
  if (r.mode === "upscale" || isObj(p.upscale)) {
    const u = isObj(p.upscale) ? p.upscale : {};
    if (!isUrl(u.sourceUrl)) return null;
    const settings: Record<string, StudioValue> = {};
    if (isValue(u.resolution)) settings.resolution = u.resolution;
    if (isValue(u.fps)) settings.fps = u.fps;
    return stamp(str(r.model) || "byteplus/video/upscaler", "", [pic(u.sourceUrl, "The video", "video")], settings, her);
  }

  // the old RunPod rows (Krea / Wan 2.2 on our GPUs): the Studio's default model with the same picture(s)
  if (r.mode === "video") {
    const pictures: StudioPic[] = [];
    if (isUrl(p.videoUrl)) pictures.push(pic(p.videoUrl, "The clip", "video"));
    if (isUrl(p.imageUrl)) pictures.push(pic(p.imageUrl, "The picture"));
    return pictures.length ? stamp(STUDIO_DEFAULT_MODEL.video, realPrompt(r.prompt), pictures, {}, her) : null;
  }
  if (r.mode === "i2i" || r.mode === "t2i" || r.mode === "grid" || r.mode === "faceswap") {
    const pictures: StudioPic[] = [];
    if (isUrl(p.imageUrl)) pictures.push(pic(p.imageUrl, "The picture"));
    const cells = isObj(p.grid) && Array.isArray(p.grid.cells) ? p.grid.cells : [];
    for (const c of cells) if (isObj(c) && isUrl(c.value)) pictures.push(pic(c.value, "Grid cell"));
    const prompt = realPrompt(r.prompt);
    return pictures.length || prompt ? stamp(DEFAULT_MODEL, prompt, pictures, {}, her) : null;
  }
  return null;
}
