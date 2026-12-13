// NT1 (2026-12-12, docs/changes/2026-12-12-run-tray-nt1.md): the running-jobs tray — bottom right on every page, what
// the signed-in person has running (a Studio try, a prompt write, a tool, a carousel slide again, a clean outfit …),
// what just finished (it stays until its ×), and a click on one goes back to it: the Studio with that try on show in its
// session, Seedance creative with the prompt Neon wrote in the box. Bartolic, 12-12: "there should be a notification on
// the bottom right when there's stuff running. And when it's complete, it stays there for a while until we click to
// remove it with an X … we can click and then we go to that exact step we were at."
// PURE (no React, no browser, no server): the answer's shape, where a run goes back to, the words, what shows.
// `npm run run-tray:golden` imports it as is.

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

/** the runs the tray reads: started in this window (an older one is no longer news) */
export const TRAY_WINDOW_MS = 24 * 60 * 60_000;
/** at most this many runs a read answers (the newest) */
export const TRAY_MAX = 60;
/** the rows shown before « Show all » */
export const TRAY_ROWS = 3;
/** while a run is queued or running (and the tab is shown), the tray reads again this often */
export const TRAY_POLL_MS = 8_000;

export type TrayStatus = "queued" | "running" | "paused" | "done" | "failed" | "cancelled";
const STATUSES: readonly TrayStatus[] = ["queued", "running", "paused", "done", "failed", "cancelled"];
export const isTrayStatus = (s: unknown): s is TrayStatus => (STATUSES as readonly unknown[]).includes(s);
/** a run the worker still moves (the poll runs while one is here) */
export const isMoving = (s: TrayStatus): boolean => s === "queued" || s === "running";

/** what a run makes, for the row's glyph when it has no picture */
export type TrayMakes = "image" | "video" | "text";

/** One run, as GET /api/run-tray answers it. */
export type TrayRun = {
  id: string;
  status: TrayStatus;
  /** what it is, in the app's words ("Seedream v5.5 Edit", "Seedance creative · the prompt") */
  title: string;
  makes: TrayMakes;
  characterName: string | null;
  /** the row's picture: its output when it has one, else the picture it started from, else her face (our storage) */
  still: string | null;
  /** where a click goes (an app path) */
  href: string;
  /** ISO */
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  /** the run's own error, short */
  error: string | null;
};
export type TrayAnswer = { runs: TrayRun[] };

/** A route answer, read defensively (a body from another build, a proxy's page): what is not the shape is dropped. */
export function readTrayAnswer(body: unknown): TrayAnswer {
  const b = isObj(body) ? body : {};
  const runs = (Array.isArray(b.runs) ? b.runs : []).filter(
    (r): r is TrayRun => isObj(r) && isUuid(r.id) && isTrayStatus(r.status) && typeof r.title === "string" && typeof r.href === "string" && r.href.startsWith("/") && typeof r.createdAt === "string",
  );
  return { runs };
}

// ── where a run goes back to ──────────────────────────────────────────────────────────────────────────────────────
/** the Studio's engines that make a video (the catalog knows the plain models) */
const VIDEO_ENGINES = new Set(["custom:character-swap-video", "custom:seedance-creative-video", "custom:voice-video"]);
const IMAGE_ENGINES = new Set(["custom:character-swap", "custom:carousel", "custom:describe", "custom:krea2"]);
const VIDEO_MODEL_RE = /(?:^|[/-])(?:[a-z]+-to-video|video|i2v|t2v|v2v|r2v|lipsync)(?:$|[/-])/i;

/** The facts of a run the tray needs (the server's narrow select). */
export type TrayRunFacts = {
  id: string;
  status: string;
  slug: string | null;
  source: string | null;
  note: string | null;
  /** params.studio's: the engine / model, its page ("sc-step", "helper" …), the tool, the try it belongs to */
  model: string | null;
  page: string | null;
  tool: string | null;
  /** a carousel slide again: the carousel's try · a voice pass: the video's try */
  of: string | null;
  /** the character the run is about (params.characterId) */
  characterId?: string | null;
};

/** what the run makes (the model's catalog kind, when the server knows it) */
export function makesOf(f: Pick<TrayRunFacts, "model" | "page" | "tool">, catalogKind?: string | null): TrayMakes {
  // EP3: Enhance prompt (page "enhance") writes words too
  if (f.page === "sc-step" || f.page === "swap-step" || f.page === "enhance" || (f.page === "helper" && f.tool === "prompt")) return "text";
  const m = f.model ?? "";
  if (VIDEO_ENGINES.has(m)) return "video";
  if (IMAGE_ENGINES.has(m) || m.startsWith("tool:")) return "image";
  if (catalogKind === "video") return "video";
  if (catalogKind === "image") return "image";
  return VIDEO_MODEL_RE.test(m) ? "video" : "image";
}

const studio = (q: Record<string, string>): string => `/studio?${new URLSearchParams(q)}`;
/** EP3: an Enhance run's Studio is its stamp's `tool` ("image" | "video") */
const kindOf = (makes: TrayMakes, f: Pick<TrayRunFacts, "page" | "tool">): "image" | "video" =>
  f.page === "enhance" ? (f.tool === "video" ? "video" : "image") : f.page === "sc-step" || f.page === "voice" || makes === "video" ? "video" : "image";

/** Where a click on a run goes (see the header):
 *  - a Studio try (no page; a Cut-out / Depth tool's try) → the Studio with it on show in its session (`show`: the bar
 *    stays as it was left); BS1: a try whose session was deleted joins the session open there, for good (holderOf →
 *    the sessions route's adopt);
 *  - Seedance creative's Write (page "sc-step"; ET2: no new ones) → Seedance creative on her (`for`);
 *  - a carousel's slide again → that carousel's try; her voice laid on a video → that video's try (`show`);
 *  - a step of the bar with no try of its own (the Meta prompt again, the Prompt tool's answer, EP3 an Enhance) → the
 *    Studio (an Enhance: the Studio it was pressed in);
 *  - anything else (a Playground run, a clean outfit, …) → its run page in History. */
export function trayHrefOf(f: TrayRunFacts, makes: TrayMakes): string {
  if (f.source === "studio" && (f.model || f.page)) {
    const kind = kindOf(makes, f);
    // ET2: Seedance creative has no Write any more — an old write run opens the engine on her
    if (f.page === "sc-step") return studio({ kind: "video", engine: "seedance-creative", ...(isUuid(f.characterId) ? { for: f.characterId.toLowerCase() } : {}) });
    if (f.page === "carousel-step" || f.page === "voice") return isUuid(f.of) ? studio({ kind, show: f.of.toLowerCase() }) : studio({ kind });
    if (f.page === "helper") return f.tool === "cutout" || f.tool === "depth" ? studio({ kind: "image", show: f.id }) : studio({ kind });
    if (f.page) return studio({ kind });
    return studio({ kind, show: f.id });
  }
  return `/history/${f.id}`;
}

/** The run's name: its note without the Studio's head ("Studio · Seedream v5.5 Edit" → "Seedream v5.5 Edit"), else the
 *  workflow's slug in words, else "Run". */
export function trayTitleOf(f: Pick<TrayRunFacts, "note" | "slug">): string {
  const note = str(f.note).trim().replace(/^Studio · /, "");
  if (note) return note.slice(0, 120);
  const slug = str(f.slug).replace(/^builtin:/, "").replace(/[-_]+/g, " ").trim();
  return slug ? slug[0].toUpperCase() + slug.slice(1) : "Run";
}

// ── the words ─────────────────────────────────────────────────────────────────────────────────────────────────────
export const TRAY_COPY = {
  running: "Running",
  queued: "Queued",
  paused: "Waiting for you",
  done: "Done",
  failed: "Failed",
  cancelled: "Stopped",
  head: (moving: number, waiting: number, ended: number) =>
    [moving ? `${moving} running` : "", waiting ? `${waiting} waiting` : "", ended ? `${ended} finished` : ""].filter(Boolean).join(" · "),
  clear: "Clear finished",
  all: (n: number) => `Show all ${n}`,
  less: "Show less",
  dismiss: "Remove",
  fold: "Hide",
  unfold: "Show",
} as const;

/** "12 s" · "4 min" · "1 h 5 min" */
export function spanOf(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

/** The row's line: "Running · 1 min" · "Queued" · "Done · 3 min ago" · "Failed · <why>" · "Waiting for you". */
export function trayLineOf(r: Pick<TrayRun, "status" | "createdAt" | "startedAt" | "finishedAt" | "error">, nowMs: number): string {
  const t = (iso: string | null) => (iso ? Date.parse(iso) : NaN);
  switch (r.status) {
    case "running": {
      const from = t(r.startedAt) || t(r.createdAt);
      return Number.isFinite(from) ? `${TRAY_COPY.running} · ${spanOf(nowMs - from)}` : TRAY_COPY.running;
    }
    case "queued":
      return TRAY_COPY.queued;
    case "paused":
      return TRAY_COPY.paused;
    case "done": {
      const at = t(r.finishedAt);
      return Number.isFinite(at) ? (nowMs - at < 45_000 ? `${TRAY_COPY.done} · just now` : `${TRAY_COPY.done} · ${spanOf(nowMs - at)} ago`) : TRAY_COPY.done;
    }
    case "failed":
      return r.error ? `${TRAY_COPY.failed} · ${r.error}` : TRAY_COPY.failed;
    default:
      return TRAY_COPY.cancelled;
  }
}

// ── what this browser keeps: the runs taken away, and since when finished runs are news ──────────────────────────
/** per person (the signed-in one, not the account: a team shares runs, not its tray) */
export const trayKeyOf = (actorId: string): string => `rs.runTray:${actorId}`;
export type TrayKept = {
  /** finished runs are news from here on (ms; the first time this browser showed the tray) — a new browser does not
   *  bring back a day of finished runs */
  since: number;
  /** run id → when its × was pressed (ms) */
  gone: Record<string, number>;
  /** the tray folded to its head; null = never chosen (the phone starts folded, the desktop open) */
  folded: boolean | null;
};
export function readTrayKept(raw: string | null, nowMs: number): TrayKept {
  let v: unknown = null;
  try {
    v = raw ? JSON.parse(raw) : null;
  } catch {
    v = null;
  }
  const o = isObj(v) ? v : {};
  const since = typeof o.since === "number" && Number.isFinite(o.since) && o.since <= nowMs ? o.since : nowMs;
  const gone: Record<string, number> = {};
  if (isObj(o.gone)) for (const [id, at] of Object.entries(o.gone)) if (isUuid(id) && typeof at === "number" && nowMs - at < TRAY_WINDOW_MS * 2) gone[id] = at;
  return { since, gone, folded: typeof o.folded === "boolean" ? o.folded : null };
}
export const trayKeptValue = (k: TrayKept): string => JSON.stringify(k);
export const withGone = (k: TrayKept, ids: readonly string[], nowMs: number): TrayKept => ({ ...k, gone: { ...k.gone, ...Object.fromEntries(ids.map((id) => [id, nowMs])) } });

/** The rows (see the header): every queued · running · paused run not taken away, then the finished ones (done ·
 *  failed) that finished since `since`, not taken away; a stopped run never shows (its stop was pressed). Moving runs
 *  first, newest first; then the finished, the newest end first. */
export function trayRowsOf(runs: readonly TrayRun[], kept: TrayKept): TrayRun[] {
  const ms = (iso: string | null) => (iso ? Date.parse(iso) || 0 : 0);
  const open = runs.filter((r) => (isMoving(r.status) || r.status === "paused") && !kept.gone[r.id]).sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
  const ended = runs
    .filter((r) => (r.status === "done" || r.status === "failed") && !kept.gone[r.id] && Math.max(ms(r.finishedAt), ms(r.createdAt)) >= kept.since)
    .sort((a, b) => (ms(b.finishedAt) || ms(b.createdAt)) - (ms(a.finishedAt) || ms(a.createdAt)));
  return [...open, ...ended];
}
