// The Studio's picture tags (Create · Studio, 2026-12-01 — the designer's handoff, section 3). In the composer a tag is
// positional: @img2 means whatever picture is second among the ticked ones NOW, @vid1 the first ticked reel — pictures and
// reels are counted apart. The prompt is kept with these tags (the draft, the run's stamp), and only at send time is each
// tag written the way the model reads it:
//   Qwen `<image2>` · Grok Imagine Image `<IMAGE_1>` (0-based) · Seedream "Image 2" · Nano Banana and GPT Image "image 2"
//   (by order, in words) · video models (Wan, Seedance) `@Image2` / `@Video1`.
// Pure.

export type TagKind = "image" | "video";
/** a tag as typed: @img1 / @vid1 (case-insensitive), not part of a longer word */
export const TAG_RE = /@(img|vid)(\d{1,2})(?![\w])/gi;

/** each ticked picture's tag, in order ("img1", "img2", "vid1"…); left-out ones get "" */
export function tagsOf(pics: readonly { kind: TagKind; off?: boolean }[]): string[] {
  let img = 0;
  let vid = 0;
  return pics.map((p) => (p.off ? "" : p.kind === "video" ? `vid${++vid}` : `img${++img}`));
}

type Style = (kind: TagKind, n: number) => string;
const STYLES: { test: RegExp; style: Style }[] = [
  { test: /qwen/i, style: (k, n) => (k === "video" ? `<video${n}>` : `<image${n}>`) },
  { test: /grok/i, style: (k, n) => (k === "video" ? `<VIDEO_${n - 1}>` : `<IMAGE_${n - 1}>`) },
  { test: /seedream/i, style: (k, n) => `${k === "video" ? "Video" : "Image"} ${n}` },
  { test: /nano-banana|gpt-image|openai\//i, style: (k, n) => `${k === "video" ? "video" : "image"} ${n}` },
];
const VIDEO_STYLE: Style = (k, n) => `@${k === "video" ? "Video" : "Image"}${n}`;
const IMAGE_STYLE: Style = (k, n) => `${k === "video" ? "video" : "image"} ${n}`;

/** how a model reads a picture's place: its own style, else a video model's @Image1 / @Video1, else "image 1" */
export function tagStyleOf(modelId: string, studio: TagKind): Style {
  return STYLES.find((s) => s.test.test(modelId))?.style ?? (studio === "video" ? VIDEO_STYLE : IMAGE_STYLE);
}

/** the prompt as the model gets it: every @imgN / @vidN written the model's way */
export function toModelPrompt(prompt: string, modelId: string, studio: TagKind): string {
  const style = tagStyleOf(modelId, studio);
  return prompt.replace(TAG_RE, (_m, k: string, n: string) => style(k.toLowerCase() === "vid" ? "video" : "image", Number(n)));
}

/** an older prompt's @Image1 / @Video1 (the Studio before 2026-12-01) as the composer's tags */
export const fromOldTags = (prompt: string): string =>
  prompt.replace(/@(Image|Video)(\d{1,2})(?![\w])/g, (_m, k: string, n: string) => `@${k === "Video" ? "vid" : "img"}${n}`);

/** the tags a prompt uses that no ticked picture answers ("@img5" with four ticked) */
export function missingTags(prompt: string, tags: readonly string[]): string[] {
  const have = new Set(tags.filter(Boolean));
  const out: string[] = [];
  for (const m of prompt.matchAll(TAG_RE)) {
    const t = `${m[1].toLowerCase()}${Number(m[2])}`;
    if (!have.has(t) && !out.includes(t)) out.push(t);
  }
  return out;
}
