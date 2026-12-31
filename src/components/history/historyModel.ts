// History's PURE model. No React, no browser: scripts/history-ui-golden.mts imports it as is.
//
// One list of RUNS, newest first, whatever made them (the old rows keep rendering):
//   - a workflow run (a single run, or a batch parent — its children are its items),
//   - an old bar row (a Studio video / swap / upscale / carousel, or a row of the removed image pipeline) = one run,
//   - an old Bulk batch = one run.
// Each becomes a HistRun (the builders below); the views draw HistRuns only. Sections: Running first, then one per day
// ("Today" + "Thursday 8 October · 8 runs · $4.17 spent"). The rules that hold everywhere here:
//   - a zero spend is never shown (no "$0.00": the cell stays empty, the " · $x spent" part goes);
//   - a free step never appears (History lists runs and outputs, never steps);
//   - counts only, no spinners, no percentages in words; ids in mono, numbers tabular (the views).
// A run carries who started it (`startedBy`; absent = not recorded); lbItemsOf(r, by) adds it as the lightbox's last
// Info row "By | daniel · 5 Nov" (team mode only — docs/TEAM.md). Never in a row's cells, on a tile or in a header.

import { outputDisplayId, runShortId } from "@/lib/displayIds";
import { exportNames } from "@/lib/zip";
import { withWhoRow, type LbItem } from "@/components/lightbox/lightboxModel";
import { TEAM_COPY } from "@/lib/team";
import { madeInTargetOf, studioTargetOf, studioTargetOfRun, type StudioTarget } from "@/components/studio/fromRow";
import { TRASH_COPY } from "@/lib/saved/trashModel";
import { workflowRunName } from "@/lib/imageEdit/models";
import { providerName, providerOfEndpoint, type ProviderId } from "@/lib/providers";
import { SHARED_STORAGE_ROOT, storageKeySegments } from "@/lib/storagePath";
import { keptStepOf } from "@/lib/outfitClean/keptTag";

/** an output's id (src/lib/displayIds.ts): "fde5/c-005" in a run of several, the run id alone in a run of one */
const oid = (runId: string, n: number, outputs: number, video: boolean): string => outputDisplayId({ rowId: runId, picture: !video, n }, { id: runId, outputs });

// ── the shapes the views draw ────────────────────────────────────────────────────────────────────────────────────
export type TileState = "done" | "work" | "fail";
/** one output of a run (or the place of one that is still working / failed) */
export type HistTile = {
  key: string;
  /** the original (download, the lightbox) */
  url: string | null;
  /** what the tile shows: a video's poster sibling, a picture itself; null = the empty tile */
  still: string | null;
  video: boolean;
  /** width ÷ height (the real shape: 9:16, 16:9, 3:4 …) */
  ar: number;
  state: TileState;
  error: string | null;
  /** "fde5/c-005" · "de89" */
  displayId: string;
  /** the run view of this output — "Failed" links here; null = none (old rows) */
  runHref: string | null;
  /** who served it (its row's endpoint — providers.ts providerOfEndpoint); absent = not known (an old row read without
   *  it) */
  provider?: ProviderId;
};
export type HistSource = "run" | "bar" | "batch";
export type HistRun = {
  source: HistSource;
  /** the run's / the lead row's / the batch's UUID */
  id: string;
  /** "fde5" */
  short: string;
  /** when it started (ISO) */
  at: string;
  workflow: string;
  /** the workflow the run ran (`builtin:<slug>`, a saved one's id); null = none (a model run, the removed pipelines) */
  workflowRef: string | null;
  characterId: string | null;
  character: string | null;
  avatar: string | null;
  /** how many outputs it makes (a batch: its items) */
  items: number;
  done: number;
  failed: number;
  running: number;
  live: boolean;
  /** a workflow run paused before its paid step (it waits for continue_run — the agent's): not live, its own word */
  paused?: boolean;
  /** what it spent so far (the key + the app); 0 = shown nowhere */
  spentUsd: number;
  /** a single failed run's error, verbatim (shown inline) */
  error: string | null;
  /** the handle of the agency reel it was made from (no "@"); absent = not made from a reel, or not found */
  reel?: string | null;
  /** the outputs known so far (a batch's are read when it opens) */
  tiles: HistTile[];
  tilesComplete: boolean;
  /** the run view (`/history/<uuid>`) — workflow runs only */
  runHref: string | null;
  /** Open in the Studio — a finished run of the Image / Video / Carousel built-in (not a batch), or an old bar row the
   *  Studio maps (a Qwen swap, a one-person Wan video, a carousel slide); null = hidden (studio/fromRow.ts) */
  studio?: { href: string; hint: string; label?: string } | null;
  /** how many of its rows the owner moved to Trash (out of the Feed; History keeps them — the "in Trash" chip) */
  trashed?: number;
  /** who started it (the person's id — workflow_runs.started_by, an old bar row's generations.started_by); absent = not
   *  recorded (an old run, an MCP direct job, an old Bulk batch) — shown only in the lightbox, in team mode */
  startedBy?: string;
};

// ── words ────────────────────────────────────────────────────────────────────────────────────────────────────────
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "$0.76" · "$0.007" (a sub-cent figure keeps its third digit) · "$0.0002" (its first significant digit) · null at 0 —
 *  a zero spend is never shown */
export function money(usd: number): string | null {
  if (!Number.isFinite(usd) || usd <= 0) return null;
  if (usd < 0.001) return `$${usd.toFixed(Math.min(8, -Math.floor(Math.log10(usd))))}`;
  return usd < 0.01 ? `$${usd.toFixed(3)}` : `$${usd.toFixed(2)}`;
}
/** "21:13" (the viewer's local time, 24 h) */
export function hhmm(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
export const dayKeyOf = (iso: string): string => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const startOfDay = (ms: number): number => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const dateOfKey = (key: string): Date => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};
/** whole days between the key's day and today's (0 = today) */
const daysAgo = (key: string, now: number): number => Math.round((startOfDay(now) - dateOfKey(key).getTime()) / 86_400_000);

/** a day section's label: "Today" · "Yesterday" · "Tuesday" (this week) · "28 September" (· "2025" another year) */
export function dayLabel(key: string, now: number): string {
  const ago = daysAgo(key, now);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  const d = dateOfKey(key);
  if (ago > 1 && ago < 7) return WEEKDAYS[d.getDay()];
  const label = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === new Date(now).getFullYear() ? label : `${label} ${d.getFullYear()}`;
}
/** "Thursday 8 October" (· "2025" another year) */
export function longDay(key: string, now: number): string {
  const d = dateOfKey(key);
  const s = `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === new Date(now).getFullYear() ? s : `${s} ${d.getFullYear()}`;
}
const sumSpent = (runs: readonly HistRun[]) => runs.reduce((s, r) => s + r.spentUsd, 0);

// ── the title row ────────────────────────────────────────────────────────────────────────────────────────────────
/** "22 runs this week · $39.04 spent" — this week = the last 7 days, today included (Costs' "2 – 8 October");
 *  the spent part only when something was spent */
export function weekMeta(runs: readonly HistRun[], now: number): string {
  const since = startOfDay(now) - 6 * 86_400_000;
  const week = runs.filter((r) => Date.parse(r.at) >= since);
  const spent = money(sumSpent(week));
  return [`${plural(week.length, "run")} this week`, spent ? `${spent} spent` : null].filter(Boolean).join(" · ");
}

// ── a row's cells (List; Board and Strips read the same words) ───────────────────────────────────────────────────
export type RowCells = {
  id: string;
  /** "@handle" — the reel it was made from, shown in place of the run's id; null = the id */
  reel: string | null;
  workflow: string;
  character: string | null;
  avatar: string | null;
  /** "26 finished" · "1 of 3 finished" · "Finished" · "Failed" */
  ok: string;
  /** "· 2 failed" · "· Ran out of time sending the files; nothing was generated." · "" (in --m-red) */
  bad: string;
  /** a single failed run's error links to its run view */
  badHref: string | null;
  running: boolean;
  /** the 2 px bar's width while running: "33%" */
  pct: string;
  /** "$0.76" · "$0.76 so far" · null (nothing spent: the cell stays empty) */
  spent: string | null;
  started: string;
  multi: boolean;
  /** ≤ 3 thumbnails (List) */
  thumbs: HistTile[];
  /** "Download all" (several outputs) · "Download" */
  dlTitle: string;
  /** something to download (a done output) */
  canDownload: boolean;
  /** "in Trash" (a run of one) · "2 in Trash" (of several) · null */
  trash: string | null;
};

/** a paused run's state cell (the run view has the rest) */
export const PAUSED_WORDS = "Paused";
export function rowCells(r: HistRun): RowCells {
  const multi = r.items > 1;
  const total = Math.max(1, r.items);
  const ok = r.paused ? PAUSED_WORDS : multi ? (r.live ? `${r.done} of ${r.items} finished` : `${r.done} finished`) : r.failed ? "Failed" : r.live ? `${r.done} of 1 finished` : "Finished";
  const bad = multi ? (r.failed ? `· ${r.failed} failed` : "") : r.failed && r.error ? `· ${r.error}` : "";
  const spent = money(r.spentUsd);
  return {
    id: r.short,
    reel: r.reel ? `@${r.reel}` : null,
    workflow: r.workflow,
    character: r.character,
    avatar: r.avatar,
    ok,
    bad,
    badHref: !multi && r.failed && r.error ? (r.tiles.find((t) => t.state === "fail")?.runHref ?? r.runHref) : null,
    running: r.live,
    pct: `${Math.round((Math.min(r.done, total) / total) * 100)}%`,
    spent: spent ? (r.live ? `${spent} so far` : spent) : null,
    started: hhmm(r.at),
    multi,
    thumbs: r.tiles.slice(0, 3),
    dlTitle: multi ? "Download all" : "Download",
    canDownload: r.tiles.some((t) => t.state === "done" && !!t.url),
    trash: trashChipOf(r),
  };
}

// ── the "in Trash" chip — History lists every row; one the owner moved out of the Feed says so ────────────────────────
/** the chip's words: "in Trash" for a run of one, "{n} in Trash" for a run of several; null = none in Trash */
export function trashChipOf(r: Pick<HistRun, "trashed" | "items">): string | null {
  const n = r.trashed ?? 0;
  if (n <= 0) return null;
  return r.items > 1 ? TRASH_COPY.inTrashN(n) : TRASH_COPY.inTrash;
}
/** a run with its count of rows in Trash (`rowIds` = the generations it is made of; `trashed` = the owner's trashed ids) */
export function withTrashed(r: HistRun, rowIds: readonly string[], trashed: ReadonlySet<string>): HistRun {
  if (!trashed.size) return r;
  const n = new Set(rowIds.filter((id) => trashed.has(id))).size;
  return n ? { ...r, trashed: n } : r;
}

/** the Board card's 48 px minis: up to 5 for a multi-output run (+N for the rest), the one for a single */
export function boardMinis(r: HistRun): { minis: HistTile[]; more: string | null } {
  const multi = r.items > 1;
  const minis = r.tiles.slice(0, multi ? 5 : 1);
  const rest = Math.max(r.items, r.tiles.length) - minis.length;
  return { minis, more: multi && rest > 0 ? `+${rest}` : null };
}

/** an expanded output's flex in the flush 130 px rows (`flex: ar 1 ar×130px`) */
export const tileFlex = (ar: number, h = 130): string => `${ar.toFixed(4)} 1 ${Math.round(ar * h)}px`;
/** a tile's aspect-ratio as CSS */
export const arCss = (ar: number): string => `${Math.round(ar * 10000) / 10000}`;

// ── sections ─────────────────────────────────────────────────────────────────────────────────────────────────────
export type Section = { key: string; label: string; meta: string; runs: HistRun[] };

/** Running first ("1 run · started 21:13" — the newest's start), then one section per day, newest first:
 *  "Today" + "Thursday 8 October · 8 runs · $4.17 spent" (no spent part at 0) */
export function sectionsOf(runs: readonly HistRun[], now: number): Section[] {
  const sorted = runs.slice().sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const live = sorted.filter((r) => r.live);
  const rest = sorted.filter((r) => !r.live);
  const out: Section[] = [];
  if (live.length) out.push({ key: "running", label: "Running", meta: `${plural(live.length, "run")} · started ${hhmm(live[0].at)}`, runs: live });
  for (const d of byDay(rest)) {
    const spent = money(sumSpent(d.runs));
    out.push({
      key: d.key,
      label: dayLabel(d.key, now),
      meta: [longDay(d.key, now), plural(d.runs.length, "run"), spent ? `${spent} spent` : null].filter(Boolean).join(" · "),
      runs: d.runs,
    });
  }
  return out;
}
function byDay(runs: readonly HistRun[]): { key: string; runs: HistRun[] }[] {
  const out: { key: string; runs: HistRun[] }[] = [];
  for (const r of runs) {
    const k = dayKeyOf(r.at);
    const last = out[out.length - 1];
    if (last && last.key === k) last.runs.push(r);
    else out.push({ key: k, runs: [r] });
  }
  return out;
}

/** Board: one column per day, newest first (the running runs in their own day); four to a row — the next four days
 *  wrap under them. Head: "Today" + "8 October · 8 runs · $4.20" */
export type BoardDay = { key: string; label: string; meta: string; runs: HistRun[] };
export function boardDaysOf(runs: readonly HistRun[], now: number): BoardDay[] {
  const sorted = runs.slice().sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return byDay(sorted).map((d) => {
    const date = dateOfKey(d.key);
    const day = `${date.getDate()} ${MONTHS[date.getMonth()]}${date.getFullYear() === new Date(now).getFullYear() ? "" : ` ${date.getFullYear()}`}`;
    const spent = money(sumSpent(d.runs));
    return { key: d.key, label: dayLabel(d.key, now), meta: [day, plural(d.runs.length, "run"), spent].filter(Boolean).join(" · "), runs: d.runs };
  });
}

// ── the layout icon (one icon cycles List → Board → Strips) ──────────────────────────────────────────────────────────
export type Layout = "list" | "board" | "strips";
export const LAYOUTS: readonly Layout[] = ["list", "board", "strips"];
export const LAYOUT_KEY = "rs.history.layout";
export const nextLayout = (l: Layout): Layout => (l === "list" ? "board" : l === "board" ? "strips" : "list");
export const LAYOUT_TITLE: Record<Layout, string> = {
  list: "List · click for Board",
  board: "Board · click for Strips",
  strips: "Strips · click for List",
};
export const LAYOUT_ICON: Record<Layout, string> = {
  list: "M4 6h16 M4 12h16 M4 18h16",
  board: "M4 5h4.5v14H4z M9.75 5h4.5v14h-4.5z M15.5 5H20v14h-4.5z",
  strips: "M4 5h5v6H4z M11 5h9v6h-9z M4 13h5v6H4z M11 13h9v6h-9z",
};
export const readLayout = (v: unknown): Layout => (v === "board" || v === "strips" ? v : "list");

// ── the filters (Any workflow · Any character · Any status) ─────────────────────────────────────────────────────────
export type StatusFilter = "running" | "finished" | "failed";
export type HistFilters = { workflow: string | null; character: string | null; status: StatusFilter | null };
export const NO_FILTERS: HistFilters = { workflow: null, character: null, status: null };
export const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "running", label: "Running" },
  { value: "finished", label: "Finished" },
  { value: "failed", label: "Failed" },
];
export const FILTER_COPY = { workflow: "Any workflow", character: "Any character", status: "Any status" } as const;
/** `?status=running` (the strip's "N running" link) preselects Running */
export const statusFromQuery = (v: string | null | undefined): StatusFilter | null =>
  v === "running" || v === "finished" || v === "failed" ? v : null;

/** BK1: the filters live in the address (?workflow=&character=&status=), so Back finds them */
export const filtersFromQuery = (p: URLSearchParams): HistFilters => ({
  workflow: (p.get("workflow") ?? "").trim().slice(0, 200) || null,
  character: (p.get("character") ?? "").trim().slice(0, 200) || null,
  status: statusFromQuery(p.get("status")),
});

/** the character key a run files under: its id, else its name */
export const characterKey = (r: Pick<HistRun, "characterId" | "character">): string | null => r.characterId ?? (r.character ? `name:${r.character.toLowerCase()}` : null);

export function matchesFilters(r: HistRun, f: HistFilters): boolean {
  if (f.workflow && r.workflow !== f.workflow) return false;
  if (f.character && characterKey(r) !== f.character) return false;
  if (f.status === "running" && !r.live) return false;
  if (f.status === "failed" && r.failed === 0) return false;
  if (f.status === "finished" && (r.live || r.done === 0)) return false;
  return true;
}
/** the popovers' rows: every workflow / character the loaded runs have, with how many runs */
export function filterOptions(runs: readonly HistRun[]): {
  workflows: { value: string; label: string; count: number }[];
  characters: { value: string; label: string; avatar: string | null; count: number }[];
} {
  const wf = new Map<string, number>();
  const ch = new Map<string, { label: string; avatar: string | null; count: number }>();
  for (const r of runs) {
    wf.set(r.workflow, (wf.get(r.workflow) ?? 0) + 1);
    const k = characterKey(r);
    if (k && r.character) {
      const e = ch.get(k) ?? { label: r.character, avatar: r.avatar, count: 0 };
      e.count++;
      if (!e.avatar && r.avatar) e.avatar = r.avatar;
      ch.set(k, e);
    }
  }
  return {
    workflows: [...wf.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([value, count]) => ({ value, label: value, count })),
    characters: [...ch.entries()].sort((a, b) => b[1].count - a[1].count || a[1].label.localeCompare(b[1].label)).map(([value, e]) => ({ value, ...e })),
  };
}
/** a filter button's words: the pick, else "Any …" */
export function filterLabel(kind: keyof HistFilters, f: HistFilters, runs: readonly HistRun[]): string {
  if (kind === "status") return STATUS_OPTIONS.find((o) => o.value === f.status)?.label ?? FILTER_COPY.status;
  if (kind === "workflow") return f.workflow ?? FILTER_COPY.workflow;
  if (!f.character) return FILTER_COPY.character;
  return filterOptions(runs).characters.find((c) => c.value === f.character)?.label ?? FILTER_COPY.character;
}

// ── Download all (a zip of the originals, 50 at a time) ────────────────────────────────────────────────────────────
export const ZIP_CAP = 50;
/** the run's done originals as zip entries, the first ZIP_CAP of them, named by the export pattern (src/lib/zip.ts
 *  exportNames): "01_elena_fde5-c-005.mp4" — the number, the character, the output id */
export function zipEntriesOf(r: HistRun): { files: { url: string; name: string }[]; of: number } {
  const all = r.tiles.filter((t) => t.state === "done" && t.url);
  const picked = all.slice(0, ZIP_CAP);
  const names = exportNames(
    picked.map((t) => ({ url: t.url!, id: r.id, character: r.character, tag: t.displayId.replace("/", "-"), kind: t.video ? "video" : "image", date: r.at })),
    "{n}_{character}_{tag}",
  );
  return { files: picked.map((t, i) => ({ url: t.url!, name: names[i] })), of: all.length };
}
/** the toast when a run has more than the cap */
export const zipCapToast = (of: number) => ({ title: `Downloading the first ${ZIP_CAP} of ${of}`, detail: `A zip holds ${ZIP_CAP} files at most — ask the agent for the rest.` });

// ── the builders: whatever made the run → a HistRun ──────────────────────────────────────────────────────────────
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const VIDEO_RE = /\.(mp4|webm|mov)(\?|#|$)/i;
const POSTER = ".poster.jpg";
/** a video's still = its poster sibling on our storage (docs/INSTANT.md); a picture = itself */
export const stillOf = (url: string | null): string | null => (!url ? null : VIDEO_RE.test(url) ? `${url.split("?")[0]}${POSTER}` : url);
/** the real shape from a width / height, else the kind's default (9:16 a video, 3:4 a picture) */
export function arOf(w: unknown, h: unknown, video: boolean): number {
  const W = num(w);
  const H = num(h);
  if (W > 0 && H > 0) return W / H;
  return video ? 9 / 16 : 3 / 4;
}
const RATIO_RE = /^(\d+):(\d+)$/;
const arOfRatio = (ratio: unknown, video: boolean): number | null => {
  const m = RATIO_RE.exec(str(ratio));
  return m ? Number(m[1]) / Number(m[2]) : video ? null : null;
};
const LIVE: ReadonlySet<string> = new Set(["running", "queued", "paused", "processing", "pending", "preparing", "submitted", "starting"]);
/** a run / item / row status that can still change (paused counts: it waits, then moves) */
export const isLiveStatus = (status: string): boolean => LIVE.has(status);
/** `Step "measure": The clip must be …` → the step's own words (the run's error carries the step's key in front) */
export const plainError = (e: string | null | undefined): string | null => {
  const s = str(e).trim();
  if (!s) return null;
  return s.replace(/^Step\s+"[^"]+":\s*/, "").split("\n")[0].trim() || null;
};

export type CharacterRef = { name: string; avatar: string | null };
export type CharacterIndex = { byId: ReadonlyMap<string, CharacterRef>; byName: ReadonlyMap<string, CharacterRef & { id: string }> };
export const NO_CHARACTERS: CharacterIndex = { byId: new Map(), byName: new Map() };
/** the character by id, else by name (old rows carry only the name they were made with) */
function who(idx: CharacterIndex, id: string | null, name: string | null): { characterId: string | null; character: string | null; avatar: string | null } {
  const byId = id ? idx.byId.get(id) : undefined;
  if (byId) return { characterId: id, character: byId.name, avatar: byId.avatar };
  const byName = name ? idx.byName.get(name.toLowerCase()) : undefined;
  if (byName) return { characterId: byName.id, character: byName.name, avatar: byName.avatar };
  return { characterId: id, character: name || null, avatar: null };
}

// workflow runs ───────────────────────────────────────────────────────────────────────────────────────────────────
/** a workflow run as History reads it (workflow_runs under RLS, a top-level row) */
export type WfRunLite = {
  id: string;
  status: string;
  workflow_id: string | null;
  workflow_slug: string | null;
  name: string | null;
  /** how many items the batch has — the computed field `item_count(workflow_runs)` (the length of its `items` array; null
   *  = not a batch, a single run). Selected instead of `items` itself, which is large and only its count is needed. */
  itemCount: number | null;
  error: string | null;
  cost: Obj | null;
  characterId: string | null;
  /** the run's `model` input (builtin:image-edit names its model there) */
  model?: string | null;
  /** params.note / params.model (BP9: a Blueprints try — "Blueprint · …" — opens in Blueprints; ST1: a Studio try —
   *  "Studio · …" — in the Studio) */
  note?: string | null;
  stampModel?: string | null;
  created_at: string;
  started_at: string | null;
  /** workflow_runs.started_by; absent = not recorded / not read */
  startedBy?: string;
  /** the handle of the agency reel its clip was copied from (reelIdOfClip, then trending_items); absent = none */
  reel?: string | null;
};
/** a batch's child */
export type KidLite = {
  id: string; parent_run_id: string; item_index: number | null; status: string; error: string | null;
  /** OC3: a Clean outfit child's kept try (outputs->clean->kept: 1 = first, 2 = retry); absent = not read / not one */
  kept?: unknown;
};
/** a generation a workflow run made (params.workflow.runId = the run, or a batch child) */
export type WfGenLite = {
  id: string;
  run_id: string;
  status: string;
  /** generations.endpoint ("atlas" · "runpod") — the provider that served it */
  endpoint?: string | null;
  image_urls: string[] | null;
  error: string | null;
  created_at: string;
  w?: unknown;
  h?: unknown;
  kind?: string | null;
  ratio?: unknown;
  /** OC3: the step that made it (params->workflow->>key — a Clean outfit's try: "first" / "retry"); absent = not read */
  step?: string | null;
};
/** The agency reel a Studio clip was copied from: its id in the clip's storage key — the shared copy
 *  (trending/{network}/{id}/{n}.{ext}) or a per-user copy (uploads/{user}/trending/{id}/{n}.{ext}); null = not one. */
export function reelIdOfClip(url: unknown): string | null {
  const s = storageKeySegments(url);
  if (!s) return null;
  if (s.length === 4 && s[0] === SHARED_STORAGE_ROOT && s[1] !== "highlights" && s[1] !== "profiles") return s[2]!;
  if (s.length === 5 && s[0] === "uploads" && s[2] === "trending") return s[3]!;
  return null;
}
const runSpent = (cost: Obj | null): number => num(cost?.paidUsd) + num(cost?.llmUsd);
/** a row's endpoint → the tile's `provider` (none known → no key at all) */
const provOf = (endpoint: unknown): { provider?: ProviderId } => {
  const p = providerOfEndpoint(endpoint);
  return p ? { provider: p } : {};
};
const wfRef = (r: Pick<WfRunLite, "workflow_id" | "workflow_slug">): string | null => r.workflow_id ?? r.workflow_slug ?? null;
const genVideo = (g: WfGenLite, url: string | null) => (url ? VIDEO_RE.test(url) : g.kind === "video");
const genAr = (g: WfGenLite, video: boolean) => {
  if (num(g.w) > 0 && num(g.h) > 0) return arOf(g.w, g.h, video);
  return arOfRatio(g.ratio, video) ?? arOf(0, 0, video);
};

export function runFromWorkflow(r: WfRunLite, kids: readonly KidLite[], gens: readonly WfGenLite[], idx: CharacterIndex = NO_CHARACTERS): HistRun {
  const short = runShortId(r.id);
  const batch = r.itemCount !== null;
  const paused = r.status === "paused";
  const live = !paused && LIVE.has(r.status);
  const base = `/history/${r.id}`;
  const tiles: HistTile[] = [];
  let done = 0;
  let failed = 0;
  let running = 0;
  let items: number;
  if (batch) {
    items = Math.max(r.itemCount ?? 0, kids.length);
    const byKid = new Map<string, WfGenLite[]>();
    for (const g of gens) (byKid.get(g.run_id) ?? byKid.set(g.run_id, []).get(g.run_id)!).push(g);
    const sortedKids = kids.slice().sort((a, b) => (a.item_index ?? 0) - (b.item_index ?? 0));
    const seen = new Set<number>();
    for (const k of sortedKids) {
      const i = k.item_index ?? 0;
      seen.add(i);
      const mine = (byKid.get(k.id) ?? []).slice().sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
      // OC3: a Clean outfit child shows the try its verdict kept (outputs.clean.kept), not its last one
      const finished = mine.filter((g) => g.status === "completed" && g.image_urls?.length);
      const keptStep = keptStepOf({ status: k.status, kept: k.kept });
      const doneGen = (keptStep ? finished.find((g) => g.step === keptStep) : undefined) ?? finished[finished.length - 1];
      const url = doneGen?.image_urls?.[0] ?? null;
      const video = doneGen ? genVideo(doneGen, url) : (mine[0]?.kind ?? "video") === "video";
      const id = oid(r.id, i + 1, Math.max(2, items), video);
      const href = `${base}/${id.split("/")[1]}`;
      if (k.status === "done" && url) {
        done++;
        tiles.push({ key: k.id, url, still: stillOf(url), video, ar: genAr(doneGen!, video), state: "done", error: null, displayId: id, runHref: href, ...provOf(doneGen!.endpoint) });
      } else if (k.status === "failed" || k.status === "cancelled") {
        if (k.status === "failed") failed++;
        tiles.push({ key: k.id, url: null, still: null, video, ar: arOf(0, 0, video), state: "fail", error: plainError(k.error), displayId: id, runHref: href });
      } else {
        if (k.status === "running") running++;
        tiles.push({ key: k.id, url: null, still: null, video, ar: arOf(0, 0, video), state: "work", error: null, displayId: id, runHref: href });
      }
    }
    // items with no child yet (still queued): their places, as working tiles
    for (let i = 0; i < items; i++) {
      if (seen.has(i)) continue;
      if (!live) continue;
      tiles.push({ key: `${r.id}:${i}`, url: null, still: null, video: true, ar: 9 / 16, state: "work", error: null, displayId: oid(r.id, i + 1, Math.max(2, items), true), runHref: `${base}/${oid(r.id, i + 1, Math.max(2, items), true).split("/")[1]}` });
    }
  } else {
    // a single run: each output is a tile (a picture set: p-001 …); none → the run's own state
    const outs: { g: WfGenLite; url: string }[] = [];
    const working = gens.filter((g) => LIVE.has(g.status));
    for (const g of gens.slice().sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))) {
      if (g.status !== "completed") continue;
      for (const u of g.image_urls ?? []) if (typeof u === "string" && u) outs.push({ g, url: u });
    }
    const n = outs.length;
    outs.forEach(({ g, url }, k) => {
      const video = genVideo(g, url);
      const id = oid(r.id, k + 1, n, video);
      tiles.push({ key: `${g.id}:${k}`, url, still: stillOf(url), video, ar: genAr(g, video), state: "done", error: null, displayId: id, runHref: n > 1 ? `${base}/${id.split("/")[1]}` : base, ...provOf(g.endpoint) });
    });
    done = n;
    if (r.status === "failed" && n === 0) {
      failed = 1;
      const g = gens[0];
      const video = g ? genVideo(g, null) : true;
      tiles.push({ key: `${r.id}:fail`, url: null, still: null, video, ar: g ? genAr(g, video) : 9 / 16, state: "fail", error: plainError(r.error), displayId: short, runHref: base });
    } else if (live && n === 0) {
      running = 1;
      const g = working[0];
      const video = g ? genVideo(g, null) : true;
      tiles.push({ key: `${r.id}:work`, url: null, still: null, video, ar: g ? genAr(g, video) : 9 / 16, state: "work", error: null, displayId: short, runHref: base });
    }
    items = Math.max(1, n);
  }
  const c = who(idx, r.characterId, null);
  return {
    source: "run",
    id: r.id,
    short,
    at: r.started_at ?? r.created_at,
    // a run of builtin:image-edit is named by its model ("Image · Nano Banana 2")
    workflow: workflowRunName(r),
    workflowRef: wfRef(r),
    ...c,
    items,
    done,
    failed,
    running,
    live,
    paused,
    spentUsd: runSpent(r.cost),
    error: !batch && r.status === "failed" ? plainError(r.error) : null,
    tiles,
    tilesComplete: true,
    runHref: base,
    ...(r.reel ? { reel: r.reel } : {}),
    studio: done > 0
      ? hrefOnly((!batch ? madeInTargetOf({ id: r.id, model: r.stampModel ?? null, params: { note: r.note ?? null, workflow: { runId: r.id } } }) : null) ?? studioTargetOfRun({ id: r.id, slug: r.workflow_slug, batch }))
      : null,
    ...(r.startedBy ? { startedBy: r.startedBy } : {}),
  };
}
const hrefOnly = (t: StudioTarget | null): { href: string; hint: string; label?: string } | null => (t ? { href: t.href, hint: t.hint, ...(t.label ? { label: t.label } : {}) } : null);

// old bar rows ────────────────────────────────────────────────────────────────────────────────────────────────────
/** a generation as History reads an old bar row (the select in useHistoryRuns) */
export type BarGen = {
  id: string;
  status: string;
  mode: string | null;
  model: string | null;
  params: Obj | null;
  image_urls: string[] | null;
  error: string | null;
  created_at: string;
  /** what Open in the Studio reads (absent on rows read without them — the row is then not offered) */
  prompt?: string | null;
  character_id?: string | null;
  /** generations.endpoint — the provider that served it */
  endpoint?: string | null;
  /** generations.started_by (/api/models/run: a Studio carousel's slides, a Playground run); absent / null = not
   *  recorded */
  started_by?: string | null;
};
/** the system workflow an old bar row was the hand-made twin of (the four Studio bars = the four system workflows) */
export function barWorkflowOf(g: Pick<BarGen, "mode" | "model" | "params">): { name: string; ref: string | null } {
  const p = isObj(g.params) ? g.params : {};
  if (g.mode === "carousel" || isObj(p.carousel)) return { name: "Carousel · Nano Banana", ref: "builtin:carousel" };
  if (g.mode === "upscale" || isObj(p.upscale)) return { name: "Upscale · BytePlus", ref: "builtin:upscale" };
  if (g.mode === "swap" || isObj(p.swap)) return { name: "Image · Qwen 2.1", ref: "builtin:image" };
  if (p.wan) return { name: "Video · Wan 3.0 Prime", ref: "builtin:video" };
  const run = isObj(p.run) ? p.run : null;
  // AO1: work made outside the app, added through the connector — its engine when it was said, marked MCP
  const out = isObj(p.outside) ? p.outside : null;
  if (run && out) return { name: `${typeof out.engine === "string" && out.engine ? out.engine : typeof run.name === "string" && run.name ? run.name : String(g.model ?? "")} · MCP`, ref: null };
  if (run && typeof run.name === "string" && run.name) return { name: run.name, ref: null }; // a model run (the Models page)
  if (g.model === "sky" || (g.mode ?? "").startsWith("video")) return { name: "Video · SKY", ref: null }; // a removed pipeline
  return { name: "Image · Krea2", ref: null }; // the removed image pipeline
}
const isOldImage = (g: Pick<BarGen, "mode" | "model" | "params">) => barWorkflowOf(g).name === "Image · Krea2";
/** a bar row's money: the key's line + the app's (a Wan row: Atlas + Gemini; an upscale / a carousel slide / a model
 *  run: its params.atlasUsd; a swap / an old image row: its GPU seconds), done rows only (a failed row costs nothing) */
export type BarMoney = (g: BarGen) => number;
/** the outputs of one bar row: a swap's graded pictures, a model run's every file, else the first */
function barUrls(g: BarGen): string[] {
  const urls = (g.image_urls ?? []).filter((u): u is string => typeof u === "string" && !!u);
  const p = isObj(g.params) ? g.params : {};
  if (g.mode === "swap" || g.mode === "krea2") {
    const outs = Array.isArray(p.swapOutputs) ? p.swapOutputs : [];
    const graded = outs.flatMap((o) => (isObj(o) && (o.prefix === "output" || o.prefix === "final") && typeof o.url === "string" ? [o.url as string] : []));
    if (graded.length) return graded;
    const named = urls.filter((u) => /\/(output|final)_\d+\.png(\?|$)/i.test(u));
    if (named.length) return named;
    const n = isObj(p.swap) ? num(p.swap.batch) : 0;
    return n > 0 ? urls.slice(0, n) : urls;
  }
  if (isObj(p.run)) return urls;
  return urls.slice(0, 1);
}

/** one old bar row (or one carousel's slides) → one run */
export function runFromBar(rows: readonly BarGen[], money: BarMoney, idx: CharacterIndex = NO_CHARACTERS): HistRun {
  const sorted = rows.slice().sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const lead = rows[0];
  const short = runShortId(lead.id);
  const wf = barWorkflowOf(lead);
  const oldImage = isOldImage(lead);
  const outs: { g: BarGen; url: string }[] = [];
  for (const g of sorted) if (g.status === "completed") for (const u of barUrls(g)) outs.push({ g, url: u });
  const fails = sorted.filter((g) => g.status === "failed");
  const work = sorted.filter((g) => LIVE.has(g.status));
  const n = outs.length + fails.length + work.length;
  const tiles: HistTile[] = [];
  let k = 0;
  const idOf = (video: boolean) => oid(lead.id, ++k, n, video);
  const shapeOf = (g: BarGen, video: boolean) => {
    if (!video && oldImage) return 3 / 4; // the old image rows render as pictures 3:4
    const p = isObj(g.params) ? g.params : {};
    return arOf(p.width, p.height, video);
  };
  for (const { g, url } of outs) {
    const video = VIDEO_RE.test(url);
    tiles.push({ key: `${g.id}:${k}`, url, still: stillOf(url), video, ar: shapeOf(g, video), state: "done", error: null, displayId: idOf(video), runHref: null, ...provOf(g.endpoint) });
  }
  for (const g of fails) {
    const video = (g.mode ?? "").startsWith("video") || g.mode === "upscale";
    tiles.push({ key: `${g.id}:fail`, url: null, still: null, video, ar: shapeOf(g, video), state: "fail", error: plainError(g.error), displayId: idOf(video), runHref: null });
  }
  for (const g of work) {
    const video = (g.mode ?? "").startsWith("video") || g.mode === "upscale";
    tiles.push({ key: `${g.id}:work`, url: null, still: null, video, ar: shapeOf(g, video), state: "work", error: null, displayId: idOf(video), runHref: null });
  }
  const p = isObj(lead.params) ? lead.params : {};
  const job = isObj(p.job) ? p.job : {};
  const ch0 = Array.isArray(job.characters) && isObj(job.characters[0]) ? (job.characters[0] as Obj) : {};
  const run = isObj(p.run) ? p.run : {};
  const car = isObj(p.carousel) ? p.carousel : {};
  const swap = isObj(p.swap) ? p.swap : {};
  const cid = str(p.characterId) || str(run.characterId) || str(car.characterId) || str(swap.characterId) || null;
  const cname = str(ch0.name) || str(run.characterName) || str(car.characterName) || str(swap.characterName) || null;
  const failedSingle = n === 1 && fails.length === 1;
  const startedBy = sorted.find((g) => typeof g.started_by === "string" && g.started_by)?.started_by;
  return {
    source: "bar",
    id: lead.id,
    short,
    at: sorted[0].created_at,
    workflow: wf.name,
    workflowRef: wf.ref,
    ...who(idx, cid, cname),
    items: Math.max(1, n),
    done: outs.length,
    failed: fails.length,
    running: work.length,
    live: work.length > 0,
    spentUsd: sorted.filter((g) => g.status === "completed").reduce((s, g) => s + money(g), 0),
    error: failedSingle ? plainError(fails[0].error) : null,
    tiles,
    tilesComplete: true,
    runHref: null,
    // a finished bar row the Studio maps (the carousel's slides: its first row — they share the photo, the plan, her face)
    studio: outs.length ? hrefOnly(studioTargetOf({ id: lead.id, mode: lead.mode, model: lead.model, prompt: lead.prompt ?? null, params: lead.params, character_id: lead.character_id ?? null })) : null,
    ...(startedBy ? { startedBy } : {}),
  };
}

// old Bulk batches ────────────────────────────────────────────────────────────────────────────────────────────────
/** an old Bulk batch's aggregate (history/batchAggs BatchAgg, the fields read here) */
export type BatchLite = {
  id: string;
  name: string | null;
  total: number;
  status: string;
  params: Obj | null;
  created_at: string;
  done: number;
  failed: number;
  running: number;
  thumbs: string[];
  atlasUsd?: number;
  analysisUsd?: number;
  swapUsd?: number;
};
/** a batch's generation (read when it opens, or in Strips) */
export type BatchGenLite = { id: string; status: string; image_urls: string[] | null; error: string | null; created_at: string; mode: string | null; w?: unknown; h?: unknown; swapOutputs?: unknown; swapBatch?: unknown };
export function batchWorkflowOf(b: Pick<BatchLite, "params">): { name: string; ref: string | null; video: boolean } {
  const p = isObj(b.params) ? b.params : {};
  if (p.kind === "wan") return { name: "Video · Wan 3.0 Prime", ref: "builtin:video", video: true };
  if (p.kind === "swap") return { name: "Image · Qwen 2.1", ref: "builtin:image", video: false };
  if (p.kind === "upscale") return { name: "Upscale · BytePlus", ref: "builtin:upscale", video: true };
  if (p.kind === "carousel") return { name: "Carousel · Nano Banana", ref: "builtin:carousel", video: false };
  if (p.kind === "video") return { name: "Video · SKY", ref: null, video: true }; // a removed pipeline
  return { name: "Image · Krea2", ref: null, video: false }; // a removed pipeline
}
export function runFromBatch(b: BatchLite, gens: readonly BatchGenLite[] | null, idx: CharacterIndex = NO_CHARACTERS): HistRun {
  const short = runShortId(b.id);
  const wf = batchWorkflowOf(b);
  const p = isObj(b.params) ? b.params : {};
  const ch = isObj(p.character) ? p.character : {};
  // a batch of a removed pipeline (Krea2, SKY) can run no more, whatever its row says (some were left "running"); the
  // others run while a row works or items are still to come
  const removed = wf.ref === null;
  const live = !removed && (b.running > 0 || ((b.status === "running" || b.status === "preparing") && b.done + b.failed < b.total));
  const shapeOf = (video: boolean, w?: unknown, h?: unknown) => (!video && wf.name === "Image · Krea2" ? 3 / 4 : arOf(w, h, video));
  const tiles: HistTile[] = [];
  let k = 0;
  const idOf = (video: boolean) => oid(b.id, ++k, Math.max(2, b.total), video);
  if (gens) {
    for (const g of gens.slice().sort((a, c) => Date.parse(a.created_at) - Date.parse(c.created_at))) {
      if (g.status === "completed") {
        const urls = barUrls({ id: g.id, status: g.status, mode: g.mode, model: null, params: { swapOutputs: g.swapOutputs, swap: { batch: g.swapBatch } }, image_urls: g.image_urls, error: null, created_at: g.created_at });
        for (const url of urls) {
          const video = VIDEO_RE.test(url);
          tiles.push({ key: `${g.id}:${k}`, url, still: stillOf(url), video, ar: shapeOf(video, g.w, g.h), state: "done", error: null, displayId: idOf(video), runHref: null });
        }
      } else if (g.status === "failed") {
        tiles.push({ key: `${g.id}:fail`, url: null, still: null, video: wf.video, ar: shapeOf(wf.video), state: "fail", error: plainError(g.error), displayId: idOf(wf.video), runHref: null });
      } else {
        tiles.push({ key: `${g.id}:work`, url: null, still: null, video: wf.video, ar: shapeOf(wf.video), state: "work", error: null, displayId: idOf(wf.video), runHref: null });
      }
    }
  } else {
    for (const url of b.thumbs) {
      const video = VIDEO_RE.test(url);
      tiles.push({ key: `${b.id}:${url}`, url, still: stillOf(url), video, ar: shapeOf(video, p.width, p.height), state: "done", error: null, displayId: idOf(video), runHref: null });
    }
  }
  return {
    source: "batch",
    id: b.id,
    short,
    at: b.created_at,
    workflow: wf.name,
    workflowRef: wf.ref,
    ...who(idx, str(p.characterId) || null, str(p.characterName) || str(ch.name) || null),
    items: Math.max(1, b.total),
    done: Math.min(b.done, b.total || b.done),
    failed: b.failed,
    running: b.running,
    live,
    spentUsd: num(b.atlasUsd) + num(b.analysisUsd) + num(b.swapUsd),
    error: null,
    tiles,
    tilesComplete: !!gens,
    runHref: null,
  };
}

// ── merging the sources ─────────────────────────────────────────────────────────────────────────────────────────
/** one list, newest first; the sources that were cut (more pages) cut the list at their oldest, so nothing older
 *  than what every source has read shows up out of order — "Show older" reads further */
export function mergeRuns(parts: readonly { runs: readonly HistRun[]; more: boolean }[]): { runs: HistRun[]; more: boolean } {
  let frontier = -Infinity;
  for (const p of parts) {
    if (!p.more || !p.runs.length) continue;
    const oldest = Math.min(...p.runs.map((r) => Date.parse(r.at)));
    frontier = Math.max(frontier, oldest);
  }
  const all = parts.flatMap((p) => p.runs).filter((r) => Date.parse(r.at) >= frontier);
  all.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return { runs: all, more: parts.some((p) => p.more) };
}

/** OP11: an old batch's figures (counts, thumbs, money) are read only once the list reaches it. `runs` = mergeRuns'
 *  answer (newest first) with each unread batch drawn from its row alone; the list is cut just before the newest
 *  batch whose figures are not in yet (`read` lacks it), so no batch shows empty figures and nothing older shows out of
 *  order; `want` = every batch on the merged list still to read, read in one go. */
export function holdUnreadBatches(runs: readonly HistRun[], read: ReadonlySet<string>): { runs: HistRun[]; want: string[] } {
  const want = runs.filter((r) => r.source === "batch" && !read.has(r.id)).map((r) => r.id);
  if (!want.length) return { runs: [...runs], want };
  const cut = runs.findIndex((r) => r.source === "batch" && !read.has(r.id));
  return { runs: runs.slice(0, cut), want };
}

// ── the Panel lightbox (src/components/lightbox, its LbItem shape) ───────────────────────────────────────────────────
const RATIOS: [number, string][] = [[9 / 16, "9:16"], [16 / 9, "16:9"], [3 / 4, "3:4"], [4 / 3, "4:3"], [1, "1:1"], [3 / 5, "3:5"], [2 / 3, "2:3"], [4 / 5, "4:5"]];
/** a shape in words: the nearest of the usual ones ("9:16") */
export function ratioWord(ar: number): string {
  if (!(ar > 0)) return "9:16";
  return RATIOS.reduce((best, r) => (Math.abs(Math.log(r[0] / ar)) < Math.abs(Math.log(best[0] / ar)) ? r : best))[1];
}
const MO3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "7 Oct" (the lightbox's Date row, as the Feed's) */
export const shortDate = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getDate()} ${MO3[d.getMonth()]}`;
};
const fileOfUrl = (url: string): string => {
  const last = url.split("#")[0].split("?")[0].split("/").pop() || url;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};
/** the phone details sheet's facts line, as the Feed's: a multi-output run "7 Oct · 26 finished · 2 failed · $19.84
 *  spent · run fde5", a single "7 Oct · Video · Wan 3.0" (no zero part) */
export function lbFacts(r: HistRun): string {
  const d = shortDate(r.at);
  if (r.items <= 1) return [d, r.workflow].filter(Boolean).join(" · ");
  const spent = money(r.spentUsd);
  return [d, `${r.done} finished`, r.failed ? `${r.failed} failed` : null, spent ? `${spent} spent` : null, `run ${r.short}`].filter(Boolean).join(" · ");
}
/** a run's finished outputs as the lightbox's items (the page's order): the id, the workflow, the shape, Info (Run ·
 *  Date · Output · Length · File — the Feed's rows; no Cost: a per-output price is not known here, and a zero is never
 *  shown), Open workflow. `by` = who started the run ("daniel · 5 Nov" — HistoryPage's whoRowOf, team mode only) → the
 *  last Info row "By"; absent / null = none. */
export function lbItemsOf(r: HistRun, by?: string | null): LbItem[] {
  return r.tiles
    .filter((t) => t.state === "done" && !!t.url)
    .map((t) => {
      const url = t.url!;
      const ext = (url.split("?")[0].match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toUpperCase();
      return {
        key: t.key,
        url,
        video: t.video,
        ar: t.ar,
        ratio: ratioWord(t.ar),
        id: t.displayId,
        name: r.workflow,
        seconds: 0,
        sources: [],
        info: [
          ...(r.source === "run" || r.items > 1 ? [{ label: "Run", value: r.short }] : []),
          { label: "Date", value: shortDate(r.at) },
          { label: "Output", value: ratioWord(t.ar) },
          { label: "Length", value: "—" },
          { label: "File", value: fileOfUrl(url) },
          // who served it (the row's endpoint) — named where the details are, never on the tile
          ...(t.provider ? [{ label: "Provider", value: providerName(t.provider) }] : []),
        ],
        file: { type: ext || (t.video ? "MP4" : "PNG"), bytes: null },
        link: null,
        studio: r.studio ?? null,
        facts: lbFacts(r),
        thumb: url,
        // LE4: a finished output of a Lab run (its generations row) → Edit is offered
        generated: true as const,
      };
    })
    .map((x) => withWhoRow(x, TEAM_COPY.by, by));
}

// ── the phone ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** the strip's layout button (phone: "tap") */
export const LAYOUT_TITLE_PHONE: Record<Layout, string> = {
  list: "List · tap for Board",
  board: "Board · tap for Strips",
  strips: "Strips · tap for List",
};
export const PHONE_HISTORY_COPY = {
  copyId: "Copy id",
  copied: "Copied",
  download: "Download",
  downloadAll: "Download all",
  failed: "Failed",
  seeWhat: "See what went wrong",
  failLabel: (id: string) => `See what went wrong · ${id}`,
  copyRun: (id: string) => `Copy run id ${id}`,
  /** the filter sheets' titles (not drawn — the filter menus open in place) */
  sheet: { workflow: "Workflow", character: "Character", status: "Status" },
} as const;
/** a phone row is a link to the run view (a single failed workflow run — de89) or a toggle (everything else, a single
 *  finished run too: it opens to its tile and the actions) */
export const phoneRowHref = (r: HistRun): string | null => (r.items <= 1 && r.failed > 0 && r.runHref ? (r.tiles[0]?.runHref ?? r.runHref) : null);
/** the expanded tiles' flex on the phone: a 116 px basis (desktop 130) */
export const phoneTileFlex = (ar: number): string => tileFlex(ar, 116);
/** the phone result line (the 2 px bar dropped — counts only) */
export function phoneCells(r: HistRun): { id: string; reel: string | null; workflow: string; started: string; character: string | null; avatar: string | null; spent: string | null; ok: string; bad: string; thumbs: HistTile[]; trash: string | null } {
  const c = rowCells(r);
  return { id: c.id, reel: c.reel, workflow: c.workflow, started: c.started, character: c.character, avatar: c.avatar, spent: c.spent, ok: c.ok, bad: c.bad, thumbs: c.thumbs, trash: c.trash };
}

// ── OP11 (2026-12-08): History draws only the rows near the screen ────────────────────────────────────────────────
// Library's rule (libraryGridModel.ts) over History's groups (List / Strips: the sections; Board: the day columns): a view
// (layout + filters) opens with HIST_FIRST runs; the end of what is drawn coming within HIST_AHEAD_PX of its scroller draws
// HIST_STEP more; the run the Lightbox shows and the `?run=` row are always drawn, with HIST_MARGIN after them; what was
// drawn stays drawn for the view (a re-read, Show older, a closed Lightbox keep the rows and so the scroll position). The
// groups' heads (a day's "8 runs · $4.17") and the filters, the Lightbox and expand work on the WHOLE list; only the rows
// drawn are a prefix of it. Show older shows once every row is drawn (until then the end draws more).
export const HIST_FIRST = 60;
export const HIST_STEP = 120;
export const HIST_MARGIN = 20;
export const HIST_AHEAD_PX = 1200;
/** the desktop fill: at most this long before an idle moment draws the next step (HistoryPage) */
export const HIST_FILL_WAIT_MS = 300;
/** a fill step: smaller than the end marker's, so no idle step passes ≈ 60 ms (120 Strips rows took 74-85 ms) */
export const HIST_FILL_STEP = 30;

export type HistDrawn = { key: string; n: number };

/** the view's key: another layout or filter starts again at HIST_FIRST */
export const histDrawKeyOf = (layout: Layout, f: HistFilters): string => JSON.stringify([layout, f.workflow ?? "", f.character ?? "", f.status ?? ""]);

/** the count kept for this view, raised so each index in `mustShow` (-1 = none) is drawn with HIST_MARGIN runs after it;
 *  the same object when nothing changes (React's adjust-while-rendering stops there) */
export function histKeptOf(kept: HistDrawn | null, key: string, mustShow: readonly number[]): HistDrawn {
  let n = kept && kept.key === key ? kept.n : HIST_FIRST;
  for (const i of mustShow) if (Number.isInteger(i) && i >= n) n = i + 1 + HIST_MARGIN;
  return kept && kept.key === key && kept.n === n ? kept : { key, n };
}

/** the end came near: HIST_STEP more (everything drawn: as it is) */
export const histMoreOf = (total: number, kept: HistDrawn, step = HIST_STEP): HistDrawn => (kept.n >= total ? kept : { key: kept.key, n: kept.n + step });

/** the groups as drawn: their first `n` runs in order, a group cut at the end keeps its head (its words are the whole
 *  day's), the groups after it are not drawn; a group drawn whole is the same object */
export function drawPrefixOf<G extends { runs: HistRun[] }>(groups: readonly G[], n: number): G[] {
  const out: G[] = [];
  let left = Math.max(0, n);
  for (const g of groups) {
    if (left <= 0) break;
    out.push(g.runs.length <= left ? g : { ...g, runs: g.runs.slice(0, left) });
    left -= g.runs.length;
  }
  return out;
}

/** a run's drawn content, once per run object (a re-read builds new objects; an unchanged run keeps its row) */
const runSigs = new WeakMap<HistRun, string>();
export function runSigOf(r: HistRun): string {
  let s = runSigs.get(r);
  if (s === undefined) runSigs.set(r, (s = JSON.stringify(r)));
  return s;
}

/** a row's props: the run, and the page's actions + what is open / just copied */
type RowActs = { expanded: ReadonlySet<string>; copied: string | null; onToggle: unknown; onCopy: unknown; onDownload: unknown; onOpenTile: unknown };
/** a memoised row redraws only when its run's content, its own open / copied state or an action changes */
export function sameRow(p: { r: HistRun; a: RowActs }, n: { r: HistRun; a: RowActs }): boolean {
  return (
    (p.r === n.r || runSigOf(p.r) === runSigOf(n.r)) &&
    p.a.expanded.has(p.r.id) === n.a.expanded.has(n.r.id) &&
    (p.a.copied === p.r.short) === (n.a.copied === n.r.short) &&
    p.a.onToggle === n.a.onToggle &&
    p.a.onCopy === n.a.onCopy &&
    p.a.onDownload === n.a.onDownload &&
    p.a.onOpenTile === n.a.onOpenTile
  );
}
