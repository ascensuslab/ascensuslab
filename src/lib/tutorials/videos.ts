// TU3 (2026-12-15 — Bartolic: "all tutorials should have a page"). The Tutorials page's list and its rules. Pure —
// shared by the page (components/tutorials/TutorialsPage.tsx), the store (videosStore.ts) and the golden
// (scripts/tutorials-golden.mts).
// TU3d (12-15 06:39Z, his look at the live page): "remove the checkboxes", "just the title is good enough", nobody adds
// a video on the page ("it should be added internally"), no Add tutorial, no Claude connector, the ones not recorded yet
// say so, and "we need a better player". So:
// - TUTORIAL_SECTIONS = the page's parts, in order: the app's pages, the Image Studio, the Video Studio.
// - A tutorial = a title, its section, its place, and a video file on OUR storage (fileOf), or none yet. Its length
//   (seconds) is kept with it when known (the playlist shows it); the player reads the real one from the file.
// - Chapters: a video that joins two topics (his "add some parts together", e.g. Media then Playground) names where
//   each part starts; the list shows them under the tutorial (a press jumps there) and the player's bar marks them.
// - The list is added internally (rows written by us, videosStore.ts); TUTORIAL_PLAN is shown while there are none.
// TU3e (12-15 07:35Z, his "can we also add english and french subtitles"; 07:44Z his look at the list: the chapter times
// under a tile "look bad", "make it more clear which videos are which category"):
// - Subtitles: a tutorial may carry one WebVTT file per language (SUBTITLE_LANGS), on OUR storage next to its video
//   (subtitlesOf). The player reads the chosen one (parseVtt) and shows the line being said (cueAt); Off by default.
// - The list no longer lists chapters under a tile; the player's bar still marks them.

export type TutorialSectionKey = "app" | "image" | "video";
export const TUTORIAL_SECTIONS: readonly { key: TutorialSectionKey; label: string }[] = [
  { key: "app", label: "The app" },
  { key: "image", label: "Image Studio" },
  { key: "video", label: "Video Studio" },
];
export const isSectionKey = (v: unknown): v is TutorialSectionKey => TUTORIAL_SECTIONS.some((s) => s.key === v);

/** one tutorial as the page shows it. `id` = its row (a uuid), or its plan key while the list is the plan.
 *  `url` = its video on our storage (null = not recorded yet); `seconds` = its length when known (0 = not known). */
export type Chapter = { at: number; title: string };
export type SubtitleLang = "en" | "fr";
/** a tutorial's subtitles in one language: its WebVTT file on our storage */
export type Subtitle = { lang: SubtitleLang; url: string };
export type Tutorial = {
  id: string;
  section: TutorialSectionKey;
  title: string;
  url: string | null;
  order: number;
  seconds: number;
  chapters: Chapter[];
  subtitles: Subtitle[];
};

const plan = (id: string, section: TutorialSectionKey, order: number, title: string): Tutorial => ({
  id,
  section,
  title,
  url: null,
  order,
  seconds: 0,
  chapters: [],
  subtitles: [],
});

/** the subtitle languages, in the menu's order (each named in its own language) */
export const SUBTITLE_LANGS: readonly { key: SubtitleLang; label: string }[] = [
  { key: "en", label: "English" },
  { key: "fr", label: "Français" },
];
export const isSubtitleLang = (v: unknown): v is SubtitleLang => SUBTITLE_LANGS.some((l) => l.key === v);
/** where the page keeps the language chosen (one for every tutorial; none = Off) */
export const SUBTITLE_STORE_KEY = "tutorials:subtitles";

/** a tutorial's chapters, checked: each a start (seconds, 0 or more) and a title (trimmed, 80 characters at most), in
 *  order of their start, one per start; fewer than two = none (one chapter is the video itself) */
export function chaptersOf(v: unknown): Chapter[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<number>();
  const out: Chapter[] = [];
  for (const c of v.slice(0, 50)) {
    const at = (c as { at?: unknown })?.at;
    const title = (c as { title?: unknown })?.title;
    if (typeof at !== "number" || !Number.isFinite(at) || at < 0 || typeof title !== "string") continue;
    const t = title.trim().replace(/\s+/g, " ").slice(0, 80);
    const s = Math.round(at * 10) / 10;
    if (!t || seen.has(s)) continue;
    seen.add(s);
    out.push({ at: s, title: t });
  }
  out.sort((a, b) => a.at - b.at);
  return out.length >= 2 ? out : [];
}

/** the chapter playing at `time` (the last one started), null = none */
export function chapterAt(chapters: readonly Chapter[], time: number): Chapter | null {
  let on: Chapter | null = null;
  for (const c of chapters) if (c.at <= time + 0.05) on = c;
  return on;
}
/** the videos he listed (12-15), in his order — the page's list until the rows exist */
export const TUTORIAL_PLAN: readonly Tutorial[] = [
  plan("trending", "app", 10, "Trending Hub"),
  plan("studio", "app", 20, "Studio"),
  plan("media", "app", 30, "Media"),
  plan("playground", "app", 40, "Playground"),
  plan("pose-control", "image", 10, "Pose control"),
  plan("describe-generate", "image", 20, "Describe & generate"),
  plan("picture-models", "image", 30, "Picture models"),
  plan("motion-control", "video", 10, "Motion control"),
  plan("video-models", "video", 20, "Video models"),
];

/** the list in sections, each in its order; a section with nothing in it is left out */
export function sectionsOf(list: readonly Tutorial[]): { key: TutorialSectionKey; label: string; items: Tutorial[] }[] {
  return TUTORIAL_SECTIONS.map((s) => ({
    ...s,
    items: list.filter((t) => t.section === s.key).sort((a, b) => a.order - b.order || a.title.localeCompare(b.title)),
  })).filter((s) => s.items.length > 0);
}

/** the list in the page's order (section by section) — the player's Next follows it */
export const inOrder = (list: readonly Tutorial[]): Tutorial[] => sectionsOf(list).flatMap((s) => s.items);

/** the tutorial the player shows: the one asked for (?v=) when it has a video, else the first with a video; null = none */
export function pickedOf(list: readonly Tutorial[], asked: string | null | undefined): Tutorial | null {
  const order = inOrder(list).filter((t) => !!t.url);
  return order.find((t) => t.id === asked) ?? order[0] ?? null;
}

/** the next tutorial with a video after this one (the player's "Up next"), null at the end */
export function nextOf(list: readonly Tutorial[], id: string): Tutorial | null {
  const order = inOrder(list).filter((t) => !!t.url);
  const i = order.findIndex((t) => t.id === id);
  return i >= 0 ? (order[i + 1] ?? null) : null;
}

const VIDEO_FILE = /\.(mp4|m4v|mov|webm)$/i;
const SUBTITLE_FILE = /\.vtt$/i;

/** a tutorial's video, checked: a video file on OUR storage (`storage` = its origin, storageBase), as its clean address;
 *  anything else (another host, a page, a climb in the path) → null. The raw link is checked for a climb (URL() would
 *  already have folded "%2e%2e" away), as media.ts isOwnStorageUrl. */
export const fileOf = (link: unknown, storage: string): string | null => ownFileOf(link, storage, VIDEO_FILE);

/** a tutorial's subtitles, checked: [{ lang, url }] — a known language, a .vtt file on OUR storage, one per language,
 *  in SUBTITLE_LANGS' order; anything else dropped */
export function subtitlesOf(v: unknown, storage: string): Subtitle[] {
  if (!Array.isArray(v)) return [];
  const out: Subtitle[] = [];
  for (const s of v.slice(0, 10)) {
    const lang = (s as { lang?: unknown })?.lang;
    const url = ownFileOf((s as { url?: unknown })?.url, storage, SUBTITLE_FILE);
    if (isSubtitleLang(lang) && url && !out.some((o) => o.lang === lang)) out.push({ lang, url });
  }
  return SUBTITLE_LANGS.flatMap((l) => out.filter((o) => o.lang === l.key));
}

function ownFileOf(link: unknown, storage: string, kind: RegExp): string | null {
  if (typeof link !== "string" || !link.trim() || link.length > 2048) return null;
  let u: URL;
  let own: URL;
  try {
    u = new URL(link.trim());
    own = new URL(storage);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.origin !== own.origin || !kind.test(u.pathname)) return null;
  const raw = link.trim().split(/[?#]/)[0];
  if (/%2e|%2f|%5c/i.test(raw) || raw.includes("..") || raw.includes("\\")) return null;
  return `${u.origin}${u.pathname}`;
}

/** one line said: from `start` to `end` (seconds), its text (line breaks kept) */
export type Cue = { start: number; end: number; text: string };

const VTT_TIME = /^(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})$/;
const secondsOfVtt = (s: string): number | null => {
  const m = VTT_TIME.exec(s.trim());
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, "0")) / 1000;
};
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", nbsp: "\u00a0", lrm: "\u200e", rlm: "\u200f", quot: '"', apos: "'" };

/** a WebVTT file's lines (cues), in order of their start: the timing line "a --> b" (its settings ignored), then the
 *  text up to a blank line; tags (<i>, <c.x>, <v Name>) dropped, the usual entities read; NOTE / STYLE / REGION blocks
 *  and anything unreadable skipped. At most 5,000 cues. */
export function parseVtt(text: string): Cue[] {
  const out: Cue[] = [];
  const blocks = String(text ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/);
  for (const block of blocks) {
    if (out.length >= 5000) break;
    const lines = block.split("\n");
    const at = lines.findIndex((l) => l.includes("-->"));
    if (at < 0 || at > 1) continue;
    const [a, rest = ""] = lines[at].split("-->");
    const start = secondsOfVtt(a);
    const end = secondsOfVtt(rest.trim().split(/\s+/)[0] ?? "");
    if (start === null || end === null || !(end > start)) continue;
    const said = lines
      .slice(at + 1)
      .join("\n")
      .replace(/<[^>]*>/g, "")
      .replace(/&(#\d+|[a-z]+);/gi, (all, e: string) =>
        e.startsWith("#") ? String.fromCodePoint(Number(e.slice(1)) || 32) : (ENTITIES[e.toLowerCase()] ?? all),
      )
      .trim();
    if (said) out.push({ start, end, text: said });
  }
  return out.sort((x, y) => x.start - y.start);
}

/** what is being said at `time`: the cues running then, joined by a line break; "" = nothing */
export function cueAt(cues: readonly Cue[], time: number): string {
  let said = "";
  for (const c of cues) {
    if (c.start > time) break;
    if (time < c.end) said = said ? `${said}\n${c.text}` : c.text;
  }
  return said;
}

/** m:ss (h:mm:ss past an hour) */
export function clockOf(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** the player's speeds, in the order the button steps through them */
export const SPEEDS = [1, 1.25, 1.5, 2] as const;
export const nextSpeed = (now: number): number => SPEEDS[(SPEEDS.indexOf(now as (typeof SPEEDS)[number]) + 1) % SPEEDS.length];
/** the jump of ← / → and the ±10 buttons */
export const SKIP_SECONDS = 10;

export const TUTORIALS_COPY = {
  title: "Tutorials",
  notYet: "Still needs to be recorded",
  none: "No tutorials yet.",
  readFailed: "The tutorials could not be read. Reload the page.",
  play: "Play",
  pause: "Pause",
  back: `Back ${SKIP_SECONDS} seconds`,
  ahead: `Ahead ${SKIP_SECONDS} seconds`,
  speed: (x: number) => `Speed ${x}×`,
  soundOn: "Sound on",
  soundOff: "Sound off",
  full: "Full screen",
  exitFull: "Exit full screen",
  upNext: "Up next",
  replay: "Play again",
  failed: "This video could not be played. Reload the page.",
  subtitles: "Subtitles",
  subtitlesOff: "Off",
} as const;
