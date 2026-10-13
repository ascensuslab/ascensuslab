// Attachments + sight for the in-app agent — the PURE part (Hairline A3 follow-up, Daniel 2026-10-13: "I just need the
// attachment functionality. Haiku accepts attachments, and for videos he should know to take frames and analyze if I ask
// him to."). Client-safe: the composer's limits and words, the message's attachment shape and its server check, the
// short id a file goes by, the video line the model reads, the frame times view_frames takes. docs/AGENT.md
// "Attachments and sight". scripts/agent-core-golden.mts pins it.
import { isOwnStorageUrl } from "@/lib/media";

export type AttachmentKind = "image" | "video";
/** What a message carries per file (the file is on OUR storage already — the browser uploaded it first). */
export type Attachment = { url: string; kind: AttachmentKind; name: string; bytes: number; seconds?: number };

export const ATTACH_MAX = 4;
export const IMAGE_MAX_BYTES = 25 * 1024 * 1024;
export const VIDEO_MAX_BYTES = 500 * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"] as const;
export const IMAGE_EXT_RE = /\.(jpe?g|png|webp)$/i;
export const VIDEO_EXT_RE = /\.(mp4|mov|webm)$/i;
/** the file picker's accept list */
export const ATTACH_ACCEPT = [...IMAGE_TYPES, ...VIDEO_TYPES, ".jpg", ".jpeg", ".png", ".webp", ".mp4", ".mov", ".webm"].join(",");

/** view_frames' caps (the follow-up brief: 8 frames a call, 24 a turn) and sizes */
export const FRAMES_DEFAULT = 4;
export const FRAMES_PER_CALL = 8;
export const FRAMES_PER_TURN = 24;
/** a picture sent to the model: ≤ 1024 px on the long edge; a frame: ≤ 768 px */
export const IMAGE_EDGE = 1024;
export const FRAME_EDGE = 768;

export const ATTACH_WORDS = {
  tooMany: `Up to ${ATTACH_MAX} files per message.`,
  notMedia: (name: string) => `${name} is not a picture (jpg, png, webp) or a video (mp4, mov, webm).`,
  imageTooBig: (name: string) => `${name} is over 25 MB — pictures up to 25 MB.`,
  videoTooBig: (name: string) => `${name} is over 500 MB — videos up to 500 MB.`,
  empty: (name: string) => `${name} is empty.`,
  uploadFailed: (name: string) => `${name} could not be uploaded — try again.`,
  uploading: "Uploading",
  remove: (name: string) => `Remove ${name}`,
  origin: { picked: "from your computer", dropped: "dropped in", pasted: "pasted" },
} as const;

/** A file's kind from its type (or, when the browser gives none, its extension); null = not one we take. */
export function kindOfFile(f: { name: string; type: string }): AttachmentKind | null {
  const t = (f.type || "").toLowerCase();
  if ((IMAGE_TYPES as readonly string[]).includes(t)) return "image";
  if ((VIDEO_TYPES as readonly string[]).includes(t)) return "video";
  if (!t) return IMAGE_EXT_RE.test(f.name) ? "image" : VIDEO_EXT_RE.test(f.name) ? "video" : null;
  return null;
}

/** The composer's check of the files the owner adds to the `already` attached: the ones taken + the words of each
 *  refusal (the limits in the brief: ≤ 4 per message, a picture ≤ 25 MB, a video ≤ 500 MB). */
export function checkFiles<F extends { name: string; type: string; size: number }>(
  files: readonly F[],
  already: number,
): { take: { file: F; kind: AttachmentKind }[]; refused: string[] } {
  const take: { file: F; kind: AttachmentKind }[] = [];
  const refused: string[] = [];
  for (const f of files) {
    const kind = kindOfFile(f);
    if (!kind) refused.push(ATTACH_WORDS.notMedia(f.name));
    else if (!(f.size > 0)) refused.push(ATTACH_WORDS.empty(f.name));
    else if (kind === "image" && f.size > IMAGE_MAX_BYTES) refused.push(ATTACH_WORDS.imageTooBig(f.name));
    else if (kind === "video" && f.size > VIDEO_MAX_BYTES) refused.push(ATTACH_WORDS.videoTooBig(f.name));
    else if (already + take.length >= ATTACH_MAX) {
      if (!refused.includes(ATTACH_WORDS.tooMany)) refused.push(ATTACH_WORDS.tooMany);
    } else take.push({ file: f, kind });
  }
  return { take, refused };
}

/** The folders whose second segment is the owner's user id (posterServer's USER_ROOTS, restated client-safe). */
const USER_ROOTS = ["uploads", "characters", "generations", "wardrobe"];
const base = () => (process.env.CLOUDFLARE_R2_PUBLIC_URL ?? "https://storage.realstagram.ai").replace(/\/+$/, "");

/** The bucket key of a URL on our storage (query / fragment dropped), or null. */
export function ownKey(url: unknown): string | null {
  if (!isOwnStorageUrl(url)) return null;
  const key = url.slice(base().length + 1).split(/[?#]/)[0]!;
  if (!key || key.split("/").some((s) => s === "" || s === "." || s === "..")) return null;
  return key;
}

/** Whether a URL is a file on our storage in THIS user's own folder (the agent never looks at another user's files). */
export function isUsersOwnFile(url: unknown, userId: string): url is string {
  const key = ownKey(url);
  if (!key) return false;
  const parts = key.split("/");
  return parts.length >= 3 && USER_ROOTS.includes(parts[0]!) && parts[1]!.toLowerCase() === userId.toLowerCase();
}

export class AttachmentError extends Error {}

/** The server's check of a message's attachments (the route): ≤ 4, each the user's own file on our storage, its kind
 *  matching its extension, the sizes within the limits. Throws AttachmentError in words. */
export function readAttachments(v: unknown, userId: string): Attachment[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new AttachmentError("attachments must be a list.");
  if (v.length > ATTACH_MAX) throw new AttachmentError(ATTACH_WORDS.tooMany);
  return v.map((raw, i) => {
    const a = (raw ?? {}) as Record<string, unknown>;
    const name = typeof a.name === "string" && a.name.trim() ? a.name.trim().slice(0, 120) : `file ${i + 1}`;
    if (!isUsersOwnFile(a.url, userId)) throw new AttachmentError(`${name} is not one of your files on our storage.`);
    const kind = a.kind === "image" || a.kind === "video" ? a.kind : null;
    const path = a.url.split(/[?#]/)[0]!;
    if (!kind || (kind === "image" ? !IMAGE_EXT_RE.test(path) : !VIDEO_EXT_RE.test(path))) throw new AttachmentError(ATTACH_WORDS.notMedia(name));
    const bytes = Number(a.bytes);
    if (!(bytes > 0)) throw new AttachmentError(ATTACH_WORDS.empty(name));
    if (kind === "image" && bytes > IMAGE_MAX_BYTES) throw new AttachmentError(ATTACH_WORDS.imageTooBig(name));
    if (kind === "video" && bytes > VIDEO_MAX_BYTES) throw new AttachmentError(ATTACH_WORDS.videoTooBig(name));
    const seconds = Number(a.seconds);
    return { url: a.url, kind, name, bytes, ...(kind === "video" && seconds > 0 && seconds < 36_000 ? { seconds: Math.round(seconds * 100) / 100 } : {}) };
  });
}

/** The short id a file goes by (the bridge, like a run's 4 hex): the upload's random part ("…/1790334028947-075b10d5.mp4"
 *  → "075b"), a uuid-named file's first 4 hex, else the file name's first 12 characters. */
export function mediaShortId(url: string): string {
  const name = (url.split(/[?#]/)[0]!.split("/").pop() ?? "").replace(/\.[a-z0-9]{1,5}$/i, "");
  const rnd = /-([0-9a-f]{8})$/i.exec(name);
  if (rnd) return rnd[1]!.slice(0, 4).toLowerCase();
  const hex = name.replace(/[^0-9a-f]/gi, "");
  if (/^[0-9a-f]{8}-?[0-9a-f]{4}/i.test(name) && hex.length >= 4) return hex.slice(0, 4).toLowerCase();
  return name.slice(0, 12) || "file";
}

/** "0:14" · "1:02:05" */
export function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export const VIDEO_LINE_OPEN = "[video: ";
/** The text the model gets beside a video's poster (the follow-up brief's line, + the url view_frames takes). */
export function videoLine(a: Pick<Attachment, "name" | "url" | "seconds">): string {
  const len = a.seconds && a.seconds > 0 ? ` · ${fmtClock(a.seconds)}` : "";
  return `${VIDEO_LINE_OPEN}${a.name}${len} · id ${mediaShortId(a.url)} — call view_frames to look at it] url: ${a.url}`;
}
export const PICTURE_LINE_OPEN = "[picture: ";
/** The text beside a picture (so the model can name it and pass it to a tool by its url). */
export const pictureLine = (a: Pick<Attachment, "name" | "url">): string => `${PICTURE_LINE_OPEN}${a.name} · id ${mediaShortId(a.url)}] url: ${a.url}`;
/** Whether a stored text block is one of these lines (the thread never shows them as the owner's text). */
export const isAttachmentLine = (t: string): boolean => t.startsWith(VIDEO_LINE_OPEN) || t.startsWith(PICTURE_LINE_OPEN);

/** Every "id <short> … url: <url>" the thread's lines carry → short id → url (view_frames({id}) resolves these first). */
export function attachmentIdsIn(texts: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const t of texts) {
    if (!isAttachmentLine(t)) continue;
    const m = / · id (\S+?)(?: — [^\]]*)?\] url: (\S+)$/.exec(t);
    if (m) out.set(m[1]!.toLowerCase(), m[2]!);
  }
  return out;
}

/** The seconds view_frames takes `n` stills at: given times (clamped into the clip, sorted, at most n) or n at even
 *  intervals from the start to just before the end ("4 frames of 0:14 at 0:00 · 0:04 · 0:09 · 0:13"). */
export function frameTimes(duration: number, n: number, at?: readonly number[] | null): number[] {
  const count = Math.max(1, Math.min(FRAMES_PER_CALL, Math.floor(n) || FRAMES_DEFAULT));
  const end = Math.max(0, duration - Math.min(1, duration * 0.1)); // a frame AT the end is often black / missing
  const clamp = (s: number) => Math.round(Math.min(end, Math.max(0, s)) * 100) / 100;
  if (at && at.length) return [...new Set(at.filter((s) => Number.isFinite(s)).map(clamp))].sort((a, b) => a - b).slice(0, FRAMES_PER_CALL);
  if (count === 1) return [clamp(end / 2)];
  return Array.from({ length: count }, (_, i) => clamp((end * i) / (count - 1)));
}

/** "4 frames of 0:14 at 0:00 · 0:04 · 0:09 · 0:13" */
export const framesLine = (times: readonly number[], duration: number): string =>
  `${times.length} frame${times.length === 1 ? "" : "s"} of ${fmtClock(duration)} at ${times.map(fmtClock).join(" · ")}`;

/** The thread's line for a view_frames call (the follow-up brief §5): "Looked at 4 frames of 075b". */
export function lookedLine(text: string, short: string): string {
  const m = /^(\d+) frames? of /.exec(text);
  if (m) return `Looked at ${m[1]} frame${m[1] === "1" ? "" : "s"} of ${short}`;
  return `Looked at the picture ${short}`;
}

/** A picture's or video's thumb in the composer / the thread: a video shows its poster (the stored convention). */
export const thumbOf = (a: Pick<Attachment, "url" | "kind">): string => (a.kind === "video" ? `${a.url.split(/[?#]/)[0]}.poster.jpg` : a.url);
