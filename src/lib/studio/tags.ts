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

// TG1 (2026-12-03 — the owner: "one specific design … @img and then the number … if there's like at image, it should be
// replaced automatically by this nice looking image tag … for copy pasting"): every way of writing a picture's place —
// as people, Claude and the models write it — read back as the composer's tag. Pasted text, a template's text and
// Claude's prompt go through it; typing has the @ menu, which finds "image", "picture"… as well (tagWordsOf).
const PIC_WORDS = "image|img|picture|pic|photo";
const VID_WORDS = "video|vid|clip";
/** (marker)(opening brackets)(picture word | video word)(separator)(number)(closing brackets) — not inside a longer word;
 *  the number is 1–2 digits and ends there ("image 1080p", "img 3:4", "image1.png", "IMG_1234" are not places) */
const ANY_TAG_RE = new RegExp(
  String.raw`(?<![\w@＠#])([@＠#][ \u00a0]?)?([[{<]{1,2})?(?:(${PIC_WORDS})|(${VID_WORDS}))([ \u00a0]?#[ \u00a0]?|[_-]|[ \u00a0])?(\d{1,2})(?![\w]|[.:/]\w|[,-]\d)([\]}>]{1,2})?`,
  "gi",
);
const SHUT: Record<string, string> = { "[": "]", "{": "}", "<": ">" };

/** a picture's place, however it is written, as the composer's tag: "image 1", "Image1", "@image 1", "img_2", "#img2",
 *  "[img1]", "{{image 1}}", "<image2>" (Qwen), "<IMAGE_0>" (Grok, counted from 0), "Image 2" (Seedream), "@Image2"
 *  (the video models), "picture 3", "pic 3", "photo 3" → "@img1"…; "video 1", "vid 1", "@Video1", "clip 1" → "@vid1".
 *  A tag's own brackets go; parentheses and anything unpaired stay ("(image 1)" → "(@img1)"). Idempotent. Pure. */
export function normalizeTags(text: string): string {
  return text.replace(ANY_TAG_RE, (_all, _mark: string | undefined, open: string | undefined, pic: string | undefined, vid: string | undefined, sep: string | undefined, n: string, close: string | undefined) => {
    const word = pic ?? vid ?? "";
    const grok = open === "<" && sep === "_" && word === word.toUpperCase();
    const tag = `@${vid ? "vid" : "img"}${Number(n) + (grok ? 1 : 0)}`;
    const shut = open ? [...open].reverse().map((c) => SHUT[c]).join("") : "";
    return open && close === shut ? tag : `${open ?? ""}${tag}${close ?? ""}`;
  });
}

/** the words that find a tag in the @ menu besides its own ("img2" → "image2", "picture2"…) */
export function tagWordsOf(tag: string): string[] {
  const m = /^(img|vid)(\d+)$/.exec(tag);
  if (!m) return [];
  const words = (m[1] === "vid" ? VID_WORDS : PIC_WORDS).split("|").filter((w) => w !== m[1]);
  return words.map((w) => `${w}${m[2]}`);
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
