// The Studio's picture tags (Create · Studio, 2026-12-01 — the designer's handoff, section 3). In the composer a tag is
// positional: @img2 means whatever picture is second among the ticked ones NOW, @vid1 the first ticked reel — pictures and
// reels are counted apart. The prompt is kept with these tags (the draft, the run's stamp), and only at send time is each
// tag written the way the model reads it:
//   Qwen `<image2>` · Grok Imagine Image `<IMAGE_1>` (0-based) · Seedream "Image 2" · Nano Banana and GPT Image "image 2"
//   (by order, in words) · video models (Wan, Seedance) `@Image2` / `@Video1`.
// AU1 (2026-12-12): a sound is @aud1, @aud2… (counted apart, lib/studio/sounds.ts soundTagsOf) — `@Audio1` for a video
// model (Seedance's convention), "audio 1" elsewhere.
// Pure.

export type TagKind = "image" | "video" | "audio";
/** a tag as typed: @img1 / @vid1 / @aud1 (case-insensitive), not part of a longer word */
export const TAG_RE = /@(img|vid|aud)(\d{1,2})(?![\w])/gi;

/** each ticked picture's tag, in order ("img1", "img2", "vid1"…); left-out ones get "" */
export function tagsOf(pics: readonly { kind: "image" | "video"; off?: boolean }[]): string[] {
  let img = 0;
  let vid = 0;
  return pics.map((p) => (p.off ? "" : p.kind === "video" ? `vid${++vid}` : `img${++img}`));
}

type Style = (kind: TagKind, n: number) => string;
/** a sound's place where a model has no style of its own for one: "audio 1" */
const audioWords = (n: number) => `audio ${n}`;
const STYLES: { test: RegExp; style: Style }[] = [
  { test: /qwen/i, style: (k, n) => (k === "audio" ? audioWords(n) : k === "video" ? `<video${n}>` : `<image${n}>`) },
  { test: /grok/i, style: (k, n) => (k === "audio" ? audioWords(n) : k === "video" ? `<VIDEO_${n - 1}>` : `<IMAGE_${n - 1}>`) },
  { test: /seedream/i, style: (k, n) => (k === "audio" ? audioWords(n) : `${k === "video" ? "Video" : "Image"} ${n}`) },
  { test: /nano-banana|gpt-image|openai\//i, style: (k, n) => (k === "audio" ? audioWords(n) : `${k === "video" ? "video" : "image"} ${n}`) },
];
const VIDEO_STYLE: Style = (k, n) => `@${k === "audio" ? "Audio" : k === "video" ? "Video" : "Image"}${n}`;
const IMAGE_STYLE: Style = (k, n) => `${k === "audio" ? "audio" : k === "video" ? "video" : "image"} ${n}`;

/** how a model reads a picture's place: its own style, else a video model's @Image1 / @Video1 / @Audio1, else "image 1" */
export function tagStyleOf(modelId: string, studio: "image" | "video"): Style {
  return STYLES.find((s) => s.test.test(modelId))?.style ?? (studio === "video" ? VIDEO_STYLE : IMAGE_STYLE);
}

const kindOfTag = (k: string): TagKind => (k.toLowerCase() === "vid" ? "video" : k.toLowerCase() === "aud" ? "audio" : "image");

/** the prompt as the model gets it: every @imgN / @vidN / @audN written the model's way */
export function toModelPrompt(prompt: string, modelId: string, studio: "image" | "video"): string {
  const style = tagStyleOf(modelId, studio);
  return prompt.replace(TAG_RE, (_m, k: string, n: string) => style(kindOfTag(k), Number(n)));
}

// TG1 (2026-12-03 — the owner: "one specific design … @img and then the number … if there's like at image, it should be
// replaced automatically by this nice looking image tag … for copy pasting"): every way of writing a picture's place —
// as people, Claude and the models write it — read back as the composer's tag. Pasted text, a template's text and
// Claude's prompt go through it; typing has the @ menu, which finds "image", "picture"… as well (tagWordsOf).
const PIC_WORDS = "image|img|picture|pic|photo";
const VID_WORDS = "video|vid|clip";
/** AU1: a sound's words ("sound" and "voice" stay prose: "a sound 2 seconds long" is not a tag) */
const AUD_WORDS = "audio|aud";
/** (marker)(opening brackets)(picture word | video word)(separator)(number)(closing brackets) — not inside a longer word;
 *  the number is 1–2 digits and ends there ("image 1080p", "img 3:4", "image1.png", "IMG_1234" are not places) */
const ANY_TAG_RE = new RegExp(
  String.raw`(?<![\w@＠#])([@＠#][ \u00a0]?)?([[{<]{1,2})?(?:(${PIC_WORDS})|(${VID_WORDS})|(${AUD_WORDS}))([ \u00a0]?#[ \u00a0]?|[_-]|[ \u00a0])?(\d{1,2})(?![\w]|[.:/]\w|[,-]\d)([\]}>]{1,2})?`,
  "gi",
);
const SHUT: Record<string, string> = { "[": "]", "{": "}", "<": ">" };

/** a picture's place, however it is written, as the composer's tag: "image 1", "Image1", "@image 1", "img_2", "#img2",
 *  "[img1]", "{{image 1}}", "<image2>" (Qwen), "<IMAGE_0>" (Grok, counted from 0), "Image 2" (Seedream), "@Image2"
 *  (the video models), "picture 3", "pic 3", "photo 3" → "@img1"…; "video 1", "vid 1", "@Video1", "clip 1" → "@vid1";
 *  "audio 1", "@Audio1", "aud 1" → "@aud1".
 *  A tag's own brackets go; parentheses and anything unpaired stay ("(image 1)" → "(@img1)"). Idempotent. Pure. */
export function normalizeTags(text: string): string {
  return text.replace(ANY_TAG_RE, (_all, _mark: string | undefined, open: string | undefined, pic: string | undefined, vid: string | undefined, aud: string | undefined, sep: string | undefined, n: string, close: string | undefined) => {
    const word = pic ?? vid ?? aud ?? "";
    const grok = !aud && open === "<" && sep === "_" && word === word.toUpperCase();
    const tag = `@${vid ? "vid" : aud ? "aud" : "img"}${Number(n) + (grok ? 1 : 0)}`;
    const shut = open ? [...open].reverse().map((c) => SHUT[c]).join("") : "";
    return open && close === shut ? tag : `${open ?? ""}${tag}${close ?? ""}`;
  });
}

/** LS3d (2026-12-13, the owner: "is it possible we also have like image tags in this?"): every place `normalizeTags`
 *  reads as a tag, where it stands in `text` — `at`…`end` — the tag ("img1", "vid2", "aud1") and the brackets it keeps
 *  around it ("(…)" stays, an unpaired "[" stays). Pure. */
export function tagsIn(text: string): { at: number; end: number; tag: string; before: string; after: string }[] {
  const out: { at: number; end: number; tag: string; before: string; after: string }[] = [];
  for (const m of text.matchAll(ANY_TAG_RE)) {
    const norm = normalizeTags(m[0]);
    const t = /@(img|vid|aud)(\d+)/.exec(norm);
    if (!t) continue;
    out.push({ at: m.index ?? 0, end: (m.index ?? 0) + m[0].length, tag: `${t[1]}${t[2]}`, before: norm.slice(0, t.index), after: norm.slice(t.index + t[0].length) });
  }
  return out;
}

/** the words that find a tag in the @ menu besides its own ("img2" → "image2", "picture2"…) */
export function tagWordsOf(tag: string): string[] {
  const m = /^(img|vid|aud)(\d+)$/.exec(tag);
  if (!m) return [];
  const words = (m[1] === "vid" ? VID_WORDS : m[1] === "aud" ? AUD_WORDS : PIC_WORDS).split("|").filter((w) => w !== m[1]);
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

/** EP1 (2026-12-13): an engine's token for a reference ("@Image1", "@Video2", "@img1") as the tiles and the @ menu show
 *  it ("img1", "vid2"); "" = none. Pure. */
export const appTagOf = (token: string | null | undefined): string => {
  const m = /^@(img|vid|aud)(\d{1,2})$/i.exec(normalizeTags((token ?? "").trim()));
  return m ? `${m[1].toLowerCase()}${Number(m[2])}` : "";
};
