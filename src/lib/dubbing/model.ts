// DB1 (2026-12-12, docs/changes/2026-12-12-dubbing.md): Dubbing — PURE (scripts/dubbing-golden.mts). A video's speech
// in another language, in the speaker's own cloned voice, by ElevenLabs Dubbing (POST /v1/dubbing).
//   • the request: the body the route takes (readDubBody) → the ElevenLabs form (dubFormOf)
//   • the link: which site a pasted link is (linkKindOf) — ElevenLabs fetches it, not us
//   • the status: ElevenLabs' words → working | done | failed (dubStateOf)
//   • the history: one JSON document per account in the voice store (`generations/<owner>/dubbing/index.json`), newest
//     first, the last DUB_HISTORY_MAX — no table, no migration (as RealVoice's history)
//   • the error words: an ElevenLabs refusal → one sentence for the person (dubFailureOf, dubErrorWords)
import { isOwnStorageUrl } from "@/lib/media";
import { ownerSegment } from "@/lib/voice/keys";
import { isDubLanguage } from "@/lib/dubbing/languages";

export const DUB_HISTORY_MAX = 200;
/** the speakers menu's top (0 = ElevenLabs detects them) */
export const DUB_MAX_SPEAKERS = 9;
/** a dub's name, at most */
export const DUB_NAME_MAX = 80;

// ── the link ──────────────────────────────────────────────────────────────────────────────────────────────────────
export type LinkKind = "youtube" | "tiktok" | "instagram" | "x" | "file";
export const LINK_LABEL: Record<LinkKind | "upload", string> = {
  youtube: "YouTube",
  tiktok: "TikTok",
  instagram: "Instagram",
  x: "X",
  file: "Link",
  upload: "Upload",
};

const hostIs = (host: string, ...names: string[]) => names.some((n) => host === n || host.endsWith(`.${n}`));

/** The site a link is on, or null when it is not an http(s) link at all. Anything else http(s) = "file" (a direct file
 *  link — ElevenLabs reads the media at it). */
export function linkKindOf(raw: unknown): LinkKind | null {
  if (typeof raw !== "string" || !raw.trim() || raw.length > 2048) return null;
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password) return null;
  const h = u.hostname.toLowerCase();
  if (hostIs(h, "youtube.com", "youtu.be")) return "youtube";
  if (hostIs(h, "tiktok.com")) return "tiktok";
  if (hostIs(h, "instagram.com")) return "instagram";
  if (hostIs(h, "x.com", "twitter.com")) return "x";
  return "file";
}

// ── the request ───────────────────────────────────────────────────────────────────────────────────────────────────
export type DubSource = { kind: "link"; url: string; site: LinkKind } | { kind: "upload"; url: string; filename: string | null };

export type DubRequest = {
  source: DubSource;
  /** a DUB_LANGUAGES code */
  target: string;
  /** "auto" or a DUB_LANGUAGES code */
  sourceLang: string;
  /** 0 = detect */
  speakers: number;
  /** keep the music and sounds under the voices (drop_background_audio = !keepBackground) */
  keepBackground: boolean;
  highestResolution: boolean;
  watermark: boolean;
  /** only a part of the source, in whole seconds (null = from the start / to the end) */
  start: number | null;
  end: number | null;
  /** the dub's name (the file name or the link's site when none) */
  name: string;
};

const bool = (v: unknown, dflt: boolean): boolean => (typeof v === "boolean" ? v : dflt);
const secs = (v: unknown): number | null | "bad" => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "string" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 6 * 3600) return "bad";
  return Math.floor(n);
};
const cleanName = (s: unknown): string =>
  typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, DUB_NAME_MAX) : "";

/** The route's body → the dub to make, or the sentence that refuses it (nothing is called before this passes).
 *  { source: { kind: "link", url } | { kind: "upload", url, filename? }, target, sourceLang?, speakers?, keepBackground?,
 *    highestResolution?, watermark?, start?, end?, name? } */
export function readDubBody(raw: unknown): DubRequest | { error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: "Send a video to dub." };
  const b = raw as Record<string, unknown>;
  const s = b.source as Record<string, unknown> | null | undefined;
  if (!s || typeof s !== "object") return { error: "Paste a link or upload a video." };
  let source: DubSource;
  if (s.kind === "upload") {
    // an upload rides on our own storage (the presigned PUT, lib/uploadClient): only a file there is taken
    if (!isOwnStorageUrl(s.url)) return { error: "The upload didn't finish — upload the video again." };
    source = { kind: "upload", url: s.url, filename: cleanName(s.filename) || null };
  } else if (s.kind === "link") {
    const url = typeof s.url === "string" ? s.url.trim() : "";
    const site = linkKindOf(url);
    if (!site) return { error: "That isn't a link — paste a YouTube, TikTok, Instagram or X link, or a link to a video file." };
    source = { kind: "link", url, site };
  } else {
    return { error: "Paste a link or upload a video." };
  }
  if (!isDubLanguage(b.target)) return { error: "Choose the language to dub into." };
  const sourceLang = b.sourceLang === undefined || b.sourceLang === null || b.sourceLang === "" ? "auto" : b.sourceLang;
  if (sourceLang !== "auto" && !isDubLanguage(sourceLang)) return { error: "That source language isn't one ElevenLabs dubs from." };
  if (sourceLang === b.target) return { error: "The video is already in that language — choose another one." };
  const speakers = b.speakers === undefined || b.speakers === null ? 0 : Number(b.speakers);
  if (!Number.isInteger(speakers) || speakers < 0 || speakers > DUB_MAX_SPEAKERS) return { error: `Speakers: Auto, or 1 to ${DUB_MAX_SPEAKERS}.` };
  const start = secs(b.start);
  const end = secs(b.end);
  if (start === "bad" || end === "bad") return { error: "From and To are seconds into the video (0 or more)." };
  if (start !== null && end !== null && end <= start) return { error: "To must come after From." };
  const name = cleanName(b.name) || (source.kind === "upload" ? (source.filename ?? LINK_LABEL.upload) : `${LINK_LABEL[source.site]} video`);
  return {
    source,
    target: b.target,
    sourceLang: sourceLang as string,
    speakers,
    keepBackground: bool(b.keepBackground, true),
    highestResolution: bool(b.highestResolution, false),
    watermark: bool(b.watermark, false),
    start,
    end,
    name,
  };
}

/** The dub → ElevenLabs' multipart fields (POST /v1/dubbing), in a fixed order. The source always goes as `source_url`:
 *  an upload is already on our public storage (a Vercel function takes ≤ 4.5 MB, so the browser never sends the file to
 *  us). Booleans as "true" / "false" (FastAPI form parsing); start / end only when set. */
export function dubFormOf(r: DubRequest): [string, string][] {
  const out: [string, string][] = [
    ["name", r.name],
    ["source_url", r.source.url],
    ["source_lang", r.sourceLang],
    ["target_lang", r.target],
    ["num_speakers", String(r.speakers)],
    ["watermark", String(r.watermark)],
    ["highest_resolution", String(r.highestResolution)],
    ["drop_background_audio", String(!r.keepBackground)],
    ["mode", "automatic"],
  ];
  if (r.start !== null) out.push(["start_time", String(r.start)]);
  if (r.end !== null) out.push(["end_time", String(r.end)]);
  return out;
}

// ── the status ────────────────────────────────────────────────────────────────────────────────────────────────────
export type DubState = "working" | "done" | "failed";

/** ElevenLabs' status ("dubbing", "dubbed", "failed", or a step's word like "queued" / "preparing" / "cloning") →
 *  ours. An error with no final status is a failure. */
export function dubStateOf(status: unknown, error?: unknown): DubState {
  const s = typeof status === "string" ? status.trim().toLowerCase() : "";
  if (s === "dubbed") return "done";
  if (s === "failed") return "failed";
  if (typeof error === "string" && error.trim() && s !== "dubbing") return "failed";
  return "working";
}

/** The stored file's extension from its content type: an MP4 when it is a video, else an MP3 (ElevenLabs answers
 *  video/mp4 for a video source and audio/mpeg for an audio one). */
export function dubExtOf(contentType: string | null | undefined): "mp4" | "mp3" {
  const t = String(contentType ?? "").toLowerCase();
  return t.startsWith("audio/") ? "mp3" : "mp4";
}
export const dubContentTypeOf = (ext: "mp4" | "mp3"): string => (ext === "mp3" ? "audio/mpeg" : "video/mp4");

// ── the history ───────────────────────────────────────────────────────────────────────────────────────────────────
export type DubItem = {
  /** ElevenLabs' dubbing_id */
  id: string;
  name: string;
  source: DubSource;
  sourceLang: string;
  /** the language ElevenLabs heard (set once dubbed), null before */
  detectedLang: string | null;
  target: string;
  options: { speakers: number; keepBackground: boolean; highestResolution: boolean; watermark: boolean; start: number | null; end: number | null };
  state: DubState;
  /** ElevenLabs' own status word, as last read */
  status: string;
  /** the failure in plain words (state "failed") */
  error: string | null;
  /** ElevenLabs' estimate of the work, in seconds, at the start */
  expectedSec: number | null;
  /** the dubbed media's length, in seconds (once known) */
  durationSec: number | null;
  /** the dubbed file once copied to our store: its extension (null until then) */
  ext: "mp4" | "mp3" | null;
  created_at: string;
  /** when it reached done / failed */
  finished_at: string | null;
  /** the person who made it (the session's actor id) */
  by: string;
};

/** A dub id as the routes take it (ElevenLabs' dubbing_id: letters, digits, "_" and "-"). */
export const isDubId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{6,64}$/.test(v);

export const dubPrefix = (ownerId: string): string => `generations/${ownerSegment(ownerId)}/dubbing`;
export const dubIndexKey = (ownerId: string): string => `${dubPrefix(ownerId)}/index.json`;
export const dubFileKey = (ownerId: string, id: string, ext: "mp4" | "mp3"): string => `${dubPrefix(ownerId)}/${id}.${ext}`;

const isItem = (v: unknown): v is DubItem => {
  const r = v as Partial<DubItem> | null;
  return !!r && typeof r === "object" && isDubId(r.id) && typeof r.target === "string" && typeof r.created_at === "string" && !!r.source;
};

/** The stored document → its dubs (a bad row dropped; anything else → []), newest first. */
export function readDubs(raw: unknown): DubItem[] {
  const all = Array.isArray(raw) ? raw.filter(isItem) : [];
  return all.slice().sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
}
/** The history with `item` added (a repeat of its id replaced), newest first, capped at DUB_HISTORY_MAX. */
export function withDub(cur: unknown, item: DubItem): DubItem[] {
  return readDubs([item, ...readDubs(cur).filter((d) => d.id !== item.id)]).slice(0, DUB_HISTORY_MAX);
}
/** The history with one dub changed (absent → unchanged). */
export function patchDub(cur: unknown, id: string, patch: Partial<Omit<DubItem, "id">>): DubItem[] {
  return readDubs(cur).map((d) => (d.id === id ? { ...d, ...patch, id } : d));
}
/** The history without one dub. */
export const withoutDub = (cur: unknown, id: string): DubItem[] => readDubs(cur).filter((d) => d.id !== id);
/** One dub of the history, or null. */
export const findDub = (cur: unknown, id: string): DubItem | null => readDubs(cur).find((d) => d.id === id) ?? null;

// ── the error words ───────────────────────────────────────────────────────────────────────────────────────────────
export type DubFailure = { status: number; error: string; code: string };

export const DUB_WORDS = {
  notConfigured: "Dubbing isn't set up on this server yet (ELEVENLABS_API_KEY).",
  quota: "There aren't enough ElevenLabs credits left for this dub — dub a shorter part (From / To) or top up the ElevenLabs plan.",
  refused: (http: number) => `ElevenLabs refused Lab's key (HTTP ${http}).`,
  noPermission: "Lab's ElevenLabs key isn't allowed to dub yet — in ElevenLabs › API keys, give the key the Dubbing permission (read and write).",
  busy: "ElevenLabs is busy right now — try again in a minute.",
  watermark: "The ElevenLabs plan only allows dubs with a watermark — turn Watermark on and try again.",
  tooLong: "This video is too long for the ElevenLabs plan — dub a part of it (From / To) or a shorter video.",
  badLink: "ElevenLabs couldn't read this link — check it opens without a login, or download the video and upload it.",
  timeout: "ElevenLabs didn't answer in time — try again.",
  failed: "The dub couldn't be made this time — try again.",
} as const;

/** ElevenLabs' failure text (a refusal's message, or a failed dub's `error`) → one of DUB_WORDS when it says what went
 *  wrong, else null. */
export function dubErrorKind(text: string): "quota" | "watermark" | "tooLong" | "badLink" | null {
  const t = text.toLowerCase();
  if (/quota|credit|insufficient|not enough (characters|minutes)|exceeds? your|limit reached/.test(t)) return "quota";
  if (/watermark/.test(t)) return "watermark";
  if (/too long|duration|longer than|maximum length|max(imum)? .*(minutes|seconds)/.test(t)) return "tooLong";
  if (/url|link|download|fetch|youtube|tiktok|instagram|unsupported|private|unavailable|not found|could not (read|access|open)/.test(t)) return "badLink";
  return null;
}

/** A failed dub's `error` (ElevenLabs' own text) → the sentence the card shows. */
export function dubErrorWords(text: string | null | undefined): string {
  const raw = String(text ?? "").trim();
  if (!raw) return DUB_WORDS.failed;
  const k = dubErrorKind(raw);
  return k ? DUB_WORDS[k] : `ElevenLabs couldn't dub it: ${raw.slice(0, 200)}`;
}

/** A thrown error of the dubbing client ("ElevenLabs <http>[ <code>]: <message>", a timeout, a missing key) → the
 *  route's answer. Never a stack, never a key. */
export function dubFailureOf(err: unknown): DubFailure {
  const msg = err instanceof Error ? err.message : String(err);
  if (/ELEVENLABS_API_KEY is not configured/.test(msg)) return { status: 503, error: DUB_WORDS.notConfigured, code: "not_configured" };
  if (/^ElevenLabs did not answer/.test(msg)) return { status: 504, error: DUB_WORDS.timeout, code: "elevenlabs_timeout" };
  const el = /^ElevenLabs (\d{3})(?: \[([a-z_]+)\])?:\s*([\s\S]*)$/.exec(msg);
  if (!el) return { status: 500, error: DUB_WORDS.failed, code: "failed" };
  const http = Number(el[1]);
  const code = el[2] ?? "";
  const detail = (el[3] ?? "").trim();
  const kind = dubErrorKind(`${code} ${detail}`);
  if (code === "missing_permissions" || /missing the permission dubbing/i.test(detail)) return { status: 502, error: DUB_WORDS.noPermission, code: "missing_permissions" };
  if (kind === "quota") return { status: 402, error: DUB_WORDS.quota, code: "quota" };
  if (http === 401 || http === 403) return { status: 502, error: DUB_WORDS.refused(http), code: "elevenlabs_refused" };
  if (http === 429) return { status: 429, error: DUB_WORDS.busy, code: "elevenlabs_busy" };
  if (kind === "watermark") return { status: 400, error: DUB_WORDS.watermark, code: "watermark_required" };
  if (kind === "tooLong") return { status: 400, error: DUB_WORDS.tooLong, code: "too_long" };
  if (kind === "badLink" && http >= 400 && http < 500) return { status: 400, error: DUB_WORDS.badLink, code: "unsupported_link" };
  return { status: 502, error: `ElevenLabs couldn't start the dub (HTTP ${http})${detail ? `: ${detail.slice(0, 200)}` : "."}`, code: "elevenlabs_failed" };
}

/** The download's file name: "<name> · <target>.mp4", reduced to safe characters. */
export function dubFilename(item: Pick<DubItem, "name" | "target" | "ext" | "id">): string {
  const base = item.name.replace(/\.[a-z0-9]{2,4}$/i, "").replace(/[^A-Za-z0-9 _-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "dub";
  return `${base} - ${item.target}.${item.ext ?? "mp4"}`;
}
