// DB1 → DB2 (2026-12-12, docs/changes/2026-12-12-dubbing.md): Dubbing — PURE (scripts/dubbing-golden.mts). A video's
// speech in another language, in the speaker's own cloned voice, by ElevenLabs Dubbing v2 (POST /v1/dubbing/project,
// model "dubbing_v2" — the model elevenlabs.io's Dubbing page uses).
//   • the request: the body the route takes (readDubBody) → the project's form (dubProjectFormOf) and, when the
//     similarity isn't ElevenLabs' own default 7 (the Lab's default 10 included), the language target's body (dubLanguageBodyOf)
//   • the link: which site a v1 dub's link was (linkKindOf, LINK_LABEL — the history's labels; v2 takes uploads only)
//   • the status: ElevenLabs' words → working | done | failed (dubV2StateOf; dubStateOf for a v1 dub)
//   • the history: one JSON document per account in the voice store (`generations/<owner>/dubbing/index.json`), newest
//     first, the last DUB_HISTORY_MAX — no table, no migration (as RealVoice's history)
//   • the error words: an ElevenLabs refusal → one sentence for the person (dubFailureOf, dubErrorWords)
import { isOwnStorageUrl } from "@/lib/media";
import { ownerSegment } from "@/lib/voice/keys";
import { baseLanguage, isDubLanguage, isDubSourceLanguage } from "@/lib/dubbing/languages";

export const DUB_HISTORY_MAX = 200;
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
/** A dub's source. Dubbing v2 (DB2) takes an upload only — the dubbed video is rebuilt here from the source video and
 *  ElevenLabs' dubbed track, so the video must be on our storage. A "link" source is a Dubbing v1 dub of the history. */
export type DubSource = { kind: "link"; url: string; site: LinkKind } | { kind: "upload"; url: string; filename: string | null };

/** Speaker similarity: ElevenLabs' `voice_settings.cloning_strength`, 0–10. The Lab's default is **10**, the site's: Adam's
 *  dub on elevenlabs.io (proj_5601…, IMG_5912) and his latest site dubs read back `cloning_strength: 10` (GET
 *  …/language/{id}, 2026-12-12), as the Voice engine's VE2. The API's own default when the field is omitted is 7
 *  (OpenAPI VoiceSettings) — so any value but 7 is sent explicitly (dubLanguageBodyOf). */
export const DUB_SIMILARITY_MIN = 0;
export const DUB_SIMILARITY_MAX = 10;
export const DUB_SIMILARITY_DEFAULT = 10;
/** ElevenLabs' default when no voice_settings are sent (OpenAPI VoiceSettings.cloning_strength.default, read 2026-12-12) */
export const DUB_SIMILARITY_API_DEFAULT = 7;

export type DubRequest = {
  source: { kind: "upload"; url: string; filename: string | null };
  /** a DUB_LANGUAGES tag ("en-US", "es") */
  target: string;
  /** "auto" or a base DUB_LANGUAGES tag */
  sourceLang: string;
  /** speaker similarity, DUB_SIMILARITY_MIN..MAX */
  similarity: number;
  /** only a part of the source, in whole seconds (null = from the start / to the end) */
  start: number | null;
  end: number | null;
  /** the whole video's length as the browser read it (the price estimate before ElevenLabs measures it), or null */
  durationSec: number | null;
  /** the dub's name (the file name when none) */
  name: string;
};

const secs = (v: unknown): number | null | "bad" => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "string" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 6 * 3600) return "bad";
  return Math.floor(n);
};
const cleanName = (s: unknown): string =>
  typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, DUB_NAME_MAX) : "";

/** The route's body → the dub to make, or the sentence that refuses it (nothing is called before this passes).
 *  { source: { kind: "upload", url, filename? }, target, sourceLang?, similarity?, start?, end?, durationSec?, name? } */
export function readDubBody(raw: unknown): DubRequest | { error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: "Send a video to dub." };
  const b = raw as Record<string, unknown>;
  const s = b.source as Record<string, unknown> | null | undefined;
  if (!s || typeof s !== "object") return { error: "Upload a video to dub." };
  if (s.kind === "link") return { error: DUB_WORDS.uploadOnly };
  if (s.kind !== "upload") return { error: "Upload a video to dub." };
  // an upload rides on our own storage (the presigned PUT, lib/uploadClient): only a file there is taken
  if (!isOwnStorageUrl(s.url)) return { error: "The upload didn't finish — upload the video again." };
  const source = { kind: "upload" as const, url: s.url, filename: cleanName(s.filename) || null };
  if (!isDubLanguage(b.target)) return { error: "Choose the language to dub into." };
  const sourceLang = b.sourceLang === undefined || b.sourceLang === null || b.sourceLang === "" ? "auto" : b.sourceLang;
  if (sourceLang !== "auto" && !isDubSourceLanguage(sourceLang)) return { error: "That source language isn't one ElevenLabs dubs from." };
  if (sourceLang === baseLanguage(b.target) && !b.target.includes("-")) return { error: "The video is already in that language — choose another one." };
  const similarity = b.similarity === undefined || b.similarity === null ? DUB_SIMILARITY_DEFAULT : Number(b.similarity);
  if (!Number.isInteger(similarity) || similarity < DUB_SIMILARITY_MIN || similarity > DUB_SIMILARITY_MAX) return { error: `Speaker similarity: ${DUB_SIMILARITY_MIN} to ${DUB_SIMILARITY_MAX}.` };
  const start = secs(b.start);
  const end = secs(b.end);
  if (start === "bad" || end === "bad") return { error: "From and To are seconds into the video (0 or more)." };
  if (start !== null && end !== null && end <= start) return { error: "To must come after From." };
  const d = typeof b.durationSec === "number" && Number.isFinite(b.durationSec) && b.durationSec > 0 && b.durationSec < 6 * 3600 ? b.durationSec : null;
  if (d !== null && start !== null && start >= d) return { error: "From is past the end of the video." };
  const name = cleanName(b.name) || source.filename || LINK_LABEL.upload;
  return { source, target: b.target, sourceLang: sourceLang as string, similarity, start, end, durationSec: d, name };
}

/** True when the dub keeps the whole video (no From / To): ElevenLabs then reads the upload itself, else a cut of it. */
export const isWholeVideo = (r: Pick<DubRequest, "start" | "end">): boolean => (r.start === null || r.start === 0) && r.end === null;

/** The dub → ElevenLabs' multipart fields for POST /v1/dubbing/project (Dubbing v2), in a fixed order. `sourceUrl` =
 *  the upload, or its From / To cut (both on our public storage — a Vercel function takes ≤ 4.5 MB, so the file never
 *  passes through us). Source language only when chosen (omitted = auto-detect). The target rides along
 *  (`target_language`, the first language, prepaid by the project's minimum charge) only when the similarity is
 *  ElevenLabs' own default (7), since this shortcut takes no voice settings; otherwise — the Lab's default 10 included —
 *  dubLanguageBodyOf adds it with the similarity. */
export function dubProjectFormOf(r: DubRequest, sourceUrl: string): [string, string][] {
  const out: [string, string][] = [
    ["source_url", sourceUrl],
    ["model_id", DUB_MODEL],
    ["reference", r.name.slice(0, 500)],
  ];
  if (r.sourceLang !== "auto") out.push(["source_language", r.sourceLang]);
  if (r.similarity === DUB_SIMILARITY_API_DEFAULT) out.push(["target_language", r.target]);
  return out;
}
/** The JSON body of POST /v1/dubbing/project/{id}/language, or null when the project's create already queued it. */
export function dubLanguageBodyOf(r: DubRequest): { target_language: string; voice_settings: { cloning_strength: number } } | null {
  if (r.similarity === DUB_SIMILARITY_API_DEFAULT) return null;
  return { target_language: r.target, voice_settings: { cloning_strength: r.similarity } };
}

/** The Dubbing v2 model id (POST /v1/dubbing/project `model_id`; also its default — sent anyway, so a change of
 *  ElevenLabs' default never changes Lab's dubs). */
export const DUB_MODEL = "dubbing_v2";

// ── the status ──────────────────────────────────────────────────────────────────────────────────────────────────
export type DubState = "working" | "done" | "failed";

/** Dubbing v1 (the history's old dubs): ElevenLabs' status ("dubbing", "dubbed", "failed", …) → ours. An error with
 *  no final status is a failure. */
export function dubStateOf(status: unknown, error?: unknown): DubState {
  const s = typeof status === "string" ? status.trim().toLowerCase() : "";
  if (s === "dubbed") return "done";
  if (s === "failed") return "failed";
  if (typeof error === "string" && error.trim() && s !== "dubbing") return "failed";
  return "working";
}

/** Dubbing v2: the project's status (queued | preparing | ready | failed) and its language target's (queued |
 *  processing | completed | stale | failed; null while there is none yet) → ours. "stale" = the transcript was edited
 *  after the output was made: the output is still there, so it counts as done. */
export function dubV2StateOf(project: unknown, language: unknown): DubState {
  const p = typeof project === "string" ? project.toLowerCase() : "";
  const l = typeof language === "string" ? language.toLowerCase() : "";
  if (p === "failed" || l === "failed") return "failed";
  if (l === "completed" || l === "stale") return "done";
  return "working";
}

/** The stored file's extension: an MP4 when the source has video, else an MP3 (a v1 dub: from ElevenLabs' content
 *  type — video/mp4 for a video source, audio/mpeg for an audio one). */
export function dubExtOf(contentType: string | null | undefined): "mp4" | "mp3" {
  const t = String(contentType ?? "").toLowerCase();
  return t.startsWith("audio/") ? "mp3" : "mp4";
}
export const dubContentTypeOf = (ext: "mp4" | "mp3"): string => (ext === "mp3" ? "audio/mpeg" : "video/mp4");

// ── the history ───────────────────────────────────────────────────────────────────────────────────────────────────
export type DubItem = {
  /** ElevenLabs' id: a v2 project_id ("proj_…") or a v1 dubbing_id */
  id: string;
  /** the model: "v2" (DB2, the project API) — absent = a Dubbing v1 dub of the history (DB1) */
  engine?: "v2";
  /** v2: the language target's id (null until ElevenLabs lists it) */
  languageId?: string | null;
  name: string;
  source: DubSource;
  /** v2: the file ElevenLabs dubbed (the upload, or its From / To cut) — the video the dubbed track is laid on */
  partUrl?: string | null;
  sourceLang: string;
  /** the language ElevenLabs heard (set once dubbed), null before */
  detectedLang: string | null;
  target: string;
  /** v2 keeps similarity / start / end; a v1 dub also has speakers, keepBackground, highestResolution, watermark */
  options: { similarity?: number; speakers?: number; keepBackground?: boolean; highestResolution?: boolean; watermark?: boolean; start: number | null; end: number | null };
  state: DubState;
  /** ElevenLabs' own status word, as last read */
  status: string;
  /** the failure in plain words (state "failed") */
  error: string | null;
  /** v1: ElevenLabs' estimate of the work, in seconds, at the start */
  expectedSec: number | null;
  /** the dubbed media's length, in seconds (once known) */
  durationSec: number | null;
  /** v2: the price — `estimated` until ElevenLabs says what it used (its API doesn't, 2026-12-12: the estimate from the
   *  measured length then stays, marked as such) */
  price?: { credits: number; usd: number; estimated: boolean } | null;
  /** the dubbed file once copied to our store: its extension (null until then) */
  ext: "mp4" | "mp3" | null;
  created_at: string;
  /** when it reached done / failed */
  finished_at: string | null;
  /** the person who made it (the session's actor id) */
  by: string;
  /** v2: a refresh laying the dubbed track on the video right now (wave 4 A4, 12-12): until when, and its token — another
   *  poll meanwhile (a reload, a second tab) answers "working" instead of laying and uploading it a second time */
  lay?: { until: string; token: string } | null;
};

/** A dub id as the routes take it (ElevenLabs' project_id "proj_…" or v1 dubbing_id: letters, digits, "_" and "-"). */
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
  uploadOnly: "Dubbing v2 works from a file — download the video, then upload it here.",
  noPermission: "Lab's ElevenLabs key isn't allowed to dub yet — in ElevenLabs › API keys, give the key the Dubbing permission (read and write).",
  busy: "ElevenLabs is busy right now — try again in a minute.",
  watermark: "The ElevenLabs plan only allows dubs with a watermark.",
  tooLong: "This video is too long for the ElevenLabs plan — dub a part of it (From / To) or a shorter video.",
  badLink: "ElevenLabs couldn't read this video — upload it again (MP4, MOV or WebM).",
  timeout: "ElevenLabs didn't answer in time — try again.",
  gone: "ElevenLabs no longer has this dub (it was deleted there) — delete it here and dub it again.",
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
