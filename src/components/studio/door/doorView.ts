// The Studio's front door and the mode row — the PURE part (round 11, slice SR1, 2026-10-31 — the designer's
// design/2026-10-31-saturday-studio-brief/handoff/studio-round-11/CHANGES.md §1.3, §2; opus5-changes/2026-10-31-studio-
// round-11/BRIEF.md "SR1"). No React, no network: StudioDoor.tsx, StudioPage.tsx and scripts/studio-ui-golden.mts read it.
// Every string is the handoff's, verbatim; the few it does not draw are marked "not drawn" (listed in the program log).
//   - the tiles (§2.2): the four modes, their pictures (public/studio/door/<path>.webp — scripts/studio-door-pictures.mts)
//   - Continue (§2.3): one row per mode with a draft (the four localStorage drafts, newest first by `savedAt`)
//   - Recent runs (§2.4): the user's last Studio-kind runs (GET /api/workflows/runs), prepared runs left out
//   - the mode row (§1.3): `‹ Studio`, the mode's name, the source line with nothing loaded

import { BULK_COPY, STUDIO_COPY, bulkStateOf, type BulkReel, type ReelsSource, type StudioClip, type StudioPath } from "@/components/studio/studioView";
import { CAROUSEL_COPY, carouselSourceLineOf, type StudioPhoto } from "@/components/studio/carouselView";
import { builtinOf } from "@/components/studio/fromRow";
import { runShortId } from "@/lib/displayIds";
import { posterUrlOf } from "@/lib/poster";
import type { RunSummary } from "@/lib/workflows/client";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

// ── the words ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** the mode is the model: its name is the mode row's h1, the tile's name, the Continue row's and the run's label */
export const MODE_NAMES: Record<StudioPath, string> = { wan: "Wan 3.0 Prime", seedance: "Seedance 2.5", image: "Image", carousel: "Carousel" };

export const DOOR_COPY = {
  // §2.1
  title: "Studio",
  sub: "One thing at a time, by hand. Pick what to make.",
  /** Main.dc.html's nav label */
  tilesLabel: "What to make",
  // §2.3
  continue: "Continue",
  onePerMode: "One draft per mode",
  continueEmpty: "Nothing in progress. Each mode keeps a draft of what you were making until you start over.",
  forName: (name: string) => `for ${name}`,
  /** §2.3 the bulk's row (SR4): `Wan 3.0 · Bulk · 7 reels from Trending` (no source → `· Bulk · 7 reels`) */
  bulk: (n: number, src: string | null = null) => `Bulk · ${n} ${n === 1 ? "reel" : "reels"}${src ? ` from ${src}` : ""}`,
  /** §2.3 line 2 of the bulk's row: `6 prepared, 1 left out, not run`; not drawn: the other counts and states */
  bulkParts: {
    finished: (n: number) => `${n} finished`,
    running: (n: number) => `${n} running`,
    failed: (n: number) => `${n} failed`,
    prepared: (n: number) => `${n} prepared`,
    written: (n: number) => `${n} written`,
    out: (n: number) => `${n} left out`,
    notRun: "not run",
  },
  // the draft's state (line 2 after "for <her> · "). Drawn: "prepared, not run", "not prepared yet". Not drawn: the rest.
  preparing: "preparing",
  ran: (run: string) => `run ${run}`,
  prepared: "prepared, not run",
  typed: "the prompt is in, not run",
  notPrepared: "not prepared yet",
  notRun: "not run yet",
  // §2.4
  recent: "Recent runs",
  allHistory: "All in History",
  recentEmpty: "Runs you start in the Studio line up here, newest first.",
  runTitle: (mode: string, run: string) => `${mode} · run ${run} · Open the run`,
  running: "Running",
  /** not drawn: a run that failed (the bulk's word, BRIEF decision 11) */
  failed: "Failed",
  // the times (§2.3 / §2.4: "12 min ago", "1 h ago", "Yesterday", "2 days ago"); "just now" is not drawn
  justNow: "just now",
  minAgo: (m: number) => `${m} min ago`,
  hAgo: (h: number) => `${h} h ago`,
  yesterday: "Yesterday",
  daysAgo: (d: number) => `${d} days ago`,
} as const;

/** §1.3 the mode row (every mode screen) */
export const MODE_ROW_COPY = {
  back: "Studio",
  backTitle: "Back to the Studio’s front door",
  /** the source line with nothing loaded: Wan's is §1.3's; Image's and Carousel's are their tiles' lines (§2.2); Seedance
   *  copies a reel today (BRIEF decision 3 — its template is not drawn yet), so it reads Wan's */
  idle: {
    wan: "Copy a reel. She does what the woman in the clip does.",
    seedance: "Copy a reel. She does what the woman in the clip does.",
    image: "Put her in a photo.",
    carousel: "Her version of a post.",
  } as Record<StudioPath, string>,
  /** the bulk's tag after the name (SR4 passes it) */
  bulk: "Bulk",
} as const;

// ── the tiles (§2.2) ─────────────────────────────────────────────────────────────────────────────────────────────────
/** `mark` (SR1b, Daniel 2026-10-31: "add icons for Seedance and Wan … a small logo on the card"): the model's logo, 16 px
 *  before the name — public/studio/marks/ (wan.png = the Playground's Wan mark at 64 px; seedance.svg = lobe-icons'
 *  bytedance-color, MIT — scripts/models-pictures/logos/ATTRIBUTION.md). Image and Carousel have none. */
export type DoorTile = { path: StudioPath; href: string; name: string; line: string; takes: string; picture: string; dots: number; mark?: string };
const tile = (path: StudioPath, line: string, takes: string, extra: { dots?: number; mark?: string } = {}): DoorTile => ({
  path, href: `/studio/${path}`, name: MODE_NAMES[path], line, takes, picture: `/studio/door/${path}.webp`, dots: extra.dots ?? 0,
  ...(extra.mark ? { mark: extra.mark } : {}),
});
export const DOOR_TILES: readonly DoorTile[] = [
  tile("wan", "Copy a reel. She does what the woman in the clip does.", "From a reel, up to 14 s", { mark: "/studio/marks/wan.png" }),
  // BRIEF decision 3: the drawn "1 template · Cooking reel" would be false until the template exists
  tile("seedance", "Make an original from a template.", "Up to 30 s", { mark: "/studio/marks/seedance.svg" }),
  tile("image", "Put her in a photo.", "From a photo · Qwen 2.1 swap"),
  // the 4 slide dots on its picture (6 px, the first white, the rest 50 %)
  tile("carousel", "Her version of a post.", "From a post’s slides", { dots: 4 }),
];

// ── the times ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** "just now" · "12 min ago" · "1 h ago" · "Yesterday" (24–47 h) · "2 days ago" — elapsed time, never a clock */
export function agoOf(t: number, now: number): string {
  const m = Math.floor(Math.max(0, now - t) / 60_000);
  if (m < 1) return DOOR_COPY.justNow;
  if (m < 60) return DOOR_COPY.minAgo(m);
  const h = Math.floor(m / 60);
  if (h < 24) return DOOR_COPY.hAgo(h);
  const d = Math.floor(h / 24);
  return d === 1 ? DOOR_COPY.yesterday : DOOR_COPY.daysAgo(d);
}

// ── Continue (§2.3) ──────────────────────────────────────────────────────────────────────────────────────────────────
/** the person part of a draft's key: `(account.email || account.name || "me").toLowerCase()` (BRIEF "Drafts") */
export const studioUserOf = (a: { email?: string | null; name?: string | null }): string => (a.email || a.name || "me").toLowerCase();
/** each mode's draft in localStorage — Wan keeps round 10's `.video` key (BRIEF decision 4: no draft is lost) */
const KEY_PART: Record<StudioPath, string> = { wan: "video", seedance: "seedance", image: "image", carousel: "carousel" };
export const draftKeyOf = (user: string, path: StudioPath): string => `rs.studio.v1.${user}.${KEY_PART[path]}`;

export type ContinueRow = {
  path: StudioPath;
  href: string;
  /** line 1: the mode (600) and the rest (500, muted) */
  mode: string;
  rest: string;
  /** line 2 */
  line: string;
  /** "12 min ago" — empty for a draft saved before `savedAt` existed */
  when: string;
  /** the clip's poster / the photo (32 × 57) */
  thumb: string | null;
  savedAt: number | null;
};
const cap1 = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
/** "for Elena/Valentine · prepared, not run"; with no character, the state alone ("Not prepared yet") */
const line2 = (name: string | null, state: string): string => (name ? [DOOR_COPY.forName(name), state].filter(Boolean).join(" · ") : cap1(state));
/** where the clip / the photo came from, without the length or the person: "From Trending · @lena.moves" */
const sourceWords = (p: { source: string; handle?: string | null; runId?: string | null; url: string }): string =>
  carouselSourceLineOf({ url: p.url, source: p.source as StudioPhoto["source"], id: null, title: "", handle: p.handle ?? null, runId: p.runId ?? null }, null);
/** a draft's state after a prepare step (Wan, Seedance, Image) */
function stateOf(d: Obj): string {
  if (isObj(d.prep) && d.prep.state === "preparing") return DOOR_COPY.preparing;
  if (str(d.runId)) return DOOR_COPY.ran(runShortId(str(d.runId)));
  if (isObj(d.prepared) && !d.prepared.cancelled) return DOOR_COPY.prepared;
  if (str(d.prompt).trim()) return DOOR_COPY.typed;
  return DOOR_COPY.notPrepared;
}

/** a bulk's state in words (§2.3 line 2): the reels finished / running / failed / prepared / written, left out, then
 *  `not run` (something prepared, nothing run yet) or `not prepared yet`; `preparing` while one prepares */
export function bulkStateWords(reels: readonly Obj[]): string {
  const st = reels.map((r) =>
    bulkStateOf({
      out: r.out === true, run: isObj(r.run) && typeof r.run.status === "string" ? r.run : null, clip: isObj(r.clip) && str(r.clip.url) ? r.clip : null, clipError: str(r.clipError) || null,
      prep: isObj(r.prep) && typeof r.prep.state === "string" ? r.prep : { state: "idle" }, prepared: isObj(r.prepared) ? r.prepared : null, prompt: str(r.prompt),
    } as unknown as BulkReel),
  );
  const n = (k: string) => st.filter((x) => x === k).length;
  const P = DOOR_COPY.bulkParts;
  const parts: string[] = [];
  if (n("preparing")) parts.push(DOOR_COPY.preparing);
  else if (n("running")) parts.push(P.finished(n("done")), P.running(n("running")));
  else {
    if (n("done")) parts.push(P.finished(n("done")));
    if (n("failed")) parts.push(P.failed(n("failed")));
    if (n("prepared")) parts.push(P.prepared(n("prepared")));
    if (n("typed")) parts.push(P.written(n("typed")));
  }
  if (n("out")) parts.push(P.out(n("out")));
  if (!n("preparing") && !n("running") && !n("done") && !n("failed")) parts.push(n("prepared") || n("typed") ? P.notRun : DOOR_COPY.notPrepared);
  return parts.join(", ");
}

/** one stored draft → its row; null = nothing in progress (an empty draft — Start over keeps the key —, a bad value) */
export function continueRowOf(path: StudioPath, raw: unknown, nameOf: (id: string) => string | null, now: number): ContinueRow | null {
  if (!isObj(raw)) return null;
  const savedAt = typeof raw.savedAt === "number" && raw.savedAt > 0 ? raw.savedAt : null;
  const cid = str(raw.characterId) || str(raw.for);
  const name = cid ? nameOf(cid) : null;
  const base = { path, href: `/studio/${path}`, mode: MODE_NAMES[path], when: savedAt ? agoOf(savedAt, now) : "", savedAt };
  // the bulk (BRIEF decision 4 — SR4 writes it under the Wan key: studioView.BulkDraft)
  if (raw.kind === "bulk") {
    const reels = Array.isArray(raw.reels) ? raw.reels.filter(isObj) : [];
    if (!reels.length) return null;
    const shared = isObj(raw.shared) ? raw.shared : {};
    const who = str(shared.characterId) || cid;
    const her = who ? nameOf(who) : null;
    // the first reel whose clip is in (its poster)
    const clip = reels.map((r) => (isObj(r.clip) ? r.clip : r)).find((c) => str(c.url));
    const thumb = clip ? str(clip.poster) || posterUrlOf(str(clip.url)) || null : null;
    const src = raw.src === "trending" || raw.src === "saved" ? BULK_COPY.srcNames[raw.src as ReelsSource] : null;
    return { ...base, rest: DOOR_COPY.bulk(reels.length, src), line: line2(her, bulkStateWords(reels)), thumb };
  }
  if (raw.v !== 1) return null;
  if (path === "wan" || path === "seedance") {
    const clip = isObj(raw.clip) && str(raw.clip.url) ? (raw.clip as unknown as StudioClip) : null;
    if (!clip && !str(raw.prompt).trim() && !cid) return null;
    return { ...base, rest: clip ? sourceWords(clip) : STUDIO_COPY.noClip, line: line2(name, stateOf(raw)), thumb: clip ? (clip.poster ?? posterUrlOf(clip.url)) : null };
  }
  const photo = isObj(raw.photo) && str(raw.photo.url) ? (raw.photo as unknown as StudioPhoto) : null;
  if (path === "image") {
    if (!photo && !str(raw.prompt).trim() && !cid && !str(raw.runId)) return null;
    return { ...base, rest: photo ? sourceWords(photo) : CAROUSEL_COPY.noPhoto, line: line2(name, stateOf(raw)), thumb: photo?.url ?? null };
  }
  if (!photo && !cid && !str(raw.runId)) return null;
  const state = str(raw.runId) ? DOOR_COPY.ran(runShortId(str(raw.runId))) : DOOR_COPY.notRun;
  return { ...base, rest: photo ? sourceWords(photo) : CAROUSEL_COPY.noPhoto, line: line2(name, state), thumb: photo?.url ?? null };
}
/** the four drafts → the rows, newest first (a draft with no `savedAt` last, in the tiles' order) */
export function continueRowsOf(drafts: Partial<Record<StudioPath, unknown>>, nameOf: (id: string) => string | null, now: number): ContinueRow[] {
  const rows: ContinueRow[] = [];
  for (const t of DOOR_TILES) {
    const r = continueRowOf(t.path, drafts[t.path], nameOf, now);
    if (r) rows.push(r);
  }
  return rows.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
}

// ── Recent runs (§2.4) ───────────────────────────────────────────────────────────────────────────────────────────────
export type RecentRun = { id: string; href: string; mode: string; when: string; title: string; thumb: string | null; running: boolean; failed: boolean };
/** the four Studio built-ins → their label (BRIEF SR1 §3; Fable 2026-10-31: an edit model's run, builtin:image-edit, is not one) */
const RUN_MODE: Record<string, string> = { video: MODE_NAMES.wan, seedance: MODE_NAMES.seedance, image: MODE_NAMES.image, carousel: MODE_NAMES.carousel };
/** a still for a thumb: a video's poster (our storage), else the picture itself */
const stillOf = (u: string | null | undefined): string | null => (!u ? null : (posterUrlOf(u) ?? (/\.(mp4|webm|mov)(\?|#|$)/i.test(u) ? null : u)));
/** is this run one of the door's: a Studio-kind built-in, really run (a prepared run has `stopAfter` — not a run) */
export const isDoorRun = (r: RunSummary): boolean => {
  const b = builtinOf(r.workflow?.slug);
  return !!b && b in RUN_MODE && !r.stopAfter;
};
/** GET /api/workflows/runs?limit=40 → the door's runs: its kinds, newest first, the first `max` (BRIEF SR1 §3) */
export const doorRunsOf = (runs: readonly RunSummary[], max = 8): RunSummary[] =>
  runs.filter(isDoorRun).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, max);
/** the runs → the door's tiles; `thumbs` = fetchRunThumbs' answer (run id → its first outputs) */
export function recentRunsOf(runs: readonly RunSummary[], thumbs: Record<string, string[]>, now: number, max = 8): RecentRun[] {
  return doorRunsOf(runs, max)
    .map((r) => {
      const mode = RUN_MODE[builtinOf(r.workflow.slug)!];
      const running = r.status === "running" || r.status === "queued";
      const failed = r.status === "failed";
      const t = Date.parse(r.createdAt);
      return {
        id: r.id, href: `/history/${r.id}`, mode, title: DOOR_COPY.runTitle(mode, runShortId(r.id)), thumb: stillOf(thumbs[r.id]?.[0]), running, failed,
        when: running ? DOOR_COPY.running : failed ? DOOR_COPY.failed : Number.isFinite(t) ? agoOf(t, now) : "",
      };
    });
}
