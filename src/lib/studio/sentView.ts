// EP2 (2026-12-13, docs/changes/2026-12-13-engine-prompt-ep1.md — the owner: "before generate it should also show what
// is going in the actual happywan model, the control the prompt the references everything on one popup screen … this
// kinda design should be also on regular models too … we have everything on one eye like what goes to the model"):
// what one Generate sends to the model, for the Studio's "Inputs" popup beside Generate — a plain model's call and an
// engine's alike: the model, what drives it (an engine's Control), every reference with its tag in the order the model
// gets them (one made during the run says so), the prompt word for word as the model reads its tags, the settings.
// PURE.

/** a reference the model gets: its tag as the tiles show it (img1, vid1, aud1; "" = none), the file, and — for one
 *  made during the run (a driver, a depth map) — what it will be (`made`); `url` is then the file it is made from */
export type SentRef = { tag: string; url: string; kind: "image" | "video" | "audio"; label?: string; made?: string };
export type SentRow = { label: string; value: string };
export type SentView = {
  /** the model's name ("HappyWan Reference-to-video") */
  model: string;
  /** an engine's Control (what drives the movement) and its preview clip */
  control: { label: string; says: string; preview: { src: string; poster: string } | { image: string } | null } | null;
  refs: SentRef[];
  /** the prompt as the model reads its tags (its own words only on the wire, lib/models/promptWire.ts) */
  prompt: string;
  /** a word of the prompt written in during the run ({scene}) and what goes there */
  later: { token: string; says: string }[];
  settings: SentRow[];
  /** a line under it all ("The clip goes to Neon only") */
  notes: string[];
};

const isUrl = (v: unknown): v is string => typeof v === "string" && /^https?:\/\//.test(v);
const AUDIO_RE = /\.(mp3|wav|m4a|aac|ogg|flac|opus)(\?|$)/i;
const VIDEO_RE = /\.(mp4|mov|webm|m4v|mkv)(\?|$)/i;
/** a file's kind from its field and its name ("reference_videos" / ".mp4" = video). Pure. */
export function kindOfSent(field: string, url: string): SentRef["kind"] {
  if (/audio|sound|voice/i.test(field) || AUDIO_RE.test(url)) return "audio";
  if (/video|clip|reel/i.test(field) || VIDEO_RE.test(url)) return "video";
  return "image";
}
/** a setting's value in words: On / Off, numbers as they are, text trimmed. Pure. */
export function sentValueOf(v: unknown): string {
  if (typeof v === "boolean") return v ? "On" : "Off";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  if (typeof v === "string") return v.trim();
  return "";
}
/** a setting's value as the popup shows it: a seed of -1 is a random one. Pure. */
export const settingValueOf = (name: string, v: unknown): string => (/^seed$/i.test(name) && Number(v) === -1 ? "Random" : sentValueOf(v));
/** "aspect_ratio" → "Aspect ratio" (a field the schema gives no label). Pure. */
export const fieldWords = (name: string): string => {
  const w = name.replace(/[_-]+/g, " ").trim();
  return w ? w[0].toUpperCase() + w.slice(1) : name;
};

/** a plain call's inputs as the popup reads them: `prompt` = the prompt; every url (or list of urls, or of { url }) = a
 *  reference, its tag from `tags` (url → "img1"); every other plain value = a setting, its label the schema's. Pure. */
export function sentOfInputs(o: {
  model: string;
  inputs: Record<string, unknown>;
  tags: ReadonlyMap<string, string>;
  /** the schema's fields (labels) */
  fields?: readonly { name: string; label?: string }[];
  /** a file's label ("Product · box") */
  labels?: ReadonlyMap<string, string>;
  control?: SentView["control"];
  later?: SentView["later"];
  notes?: string[];
}): SentView {
  const refs: SentRef[] = [];
  const settings: SentRow[] = [];
  let prompt = "";
  const label = (k: string) => o.fields?.find((f) => f.name === k)?.label?.trim() || fieldWords(k);
  for (const [k, v] of Object.entries(o.inputs)) {
    if (k === "prompt") {
      prompt = typeof v === "string" ? v : "";
      continue;
    }
    const urls = isUrl(v) ? [v] : Array.isArray(v) ? v.map((x) => (isUrl(x) ? x : x && typeof x === "object" && isUrl((x as { url?: unknown }).url) ? (x as { url: string }).url : null)) : null;
    if (urls && urls.length && urls.every((u): u is string => !!u)) {
      for (const url of urls) refs.push({ tag: o.tags.get(url) ?? "", url, kind: kindOfSent(k, url), ...(o.labels?.get(url) ? { label: o.labels.get(url) } : {}) });
      continue;
    }
    const value = settingValueOf(k, v);
    if (value) settings.push({ label: label(k), value });
  }
  // the pictures first, then the videos, then the sounds — each kind in the order sent (the tags count them apart)
  const order = { image: 0, video: 1, audio: 2 } as const;
  refs.sort((a, b) => order[a.kind] - order[b.kind]);
  return { model: o.model, control: o.control ?? null, refs, prompt, later: o.later ?? [], settings, notes: o.notes ?? [] };
}

/** the prompt in parts for the popup: plain text, and the words written in during the run (marked). Pure. */
export function promptParts(prompt: string, later: readonly { token: string }[]): { text: string; later: boolean }[] {
  const tokens = later.map((l) => l.token).filter(Boolean);
  if (!tokens.length) return prompt ? [{ text: prompt, later: false }] : [];
  const re = new RegExp(tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
  const out: { text: string; later: boolean }[] = [];
  let at = 0;
  for (const m of prompt.matchAll(re)) {
    if (m.index! > at) out.push({ text: prompt.slice(at, m.index), later: false });
    out.push({ text: m[0], later: true });
    at = m.index! + m[0].length;
  }
  if (at < prompt.length) out.push({ text: prompt.slice(at), later: false });
  return out;
}

/** the prompt's words ("212 words"). Pure. */
export const wordsOf = (s: string): number => (s.trim() ? s.trim().split(/\s+/).length : 0);
