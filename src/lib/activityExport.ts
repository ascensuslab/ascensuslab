// Settings › Activity → export (SR3, 2026-12-15 — docs/SETTINGS.md "Activity export"). PURE, client- and server-safe:
// the words, the range rules, the query the two routes take, the file names and the CSV itself. The section
// (components/settings/activity/ActivitySection.tsx) builds the range and the URLs; the routes
// (app/api/account/export/{events,runs}) read the query and write the files (lib/activityExportServer.ts).
//   - the range is the viewer's own calendar days (Today · Last 7 days — Costs' Week: the 7 days through today · This
//     month — the 1st through today · Custom); the server receives ISO instants WITH the viewer's offset (the start's local
//     midnight, the local midnight after the last day — exclusive), so the file's name carries the viewer's days
//   - at most EXPORT_MAX_DAYS days (→ 400 in words); at most EXPORT_MAX_ROWS rows a file (the last line says so)
//   - CSV per RFC 4180 (CRLF, a field with a comma, a quote or a line break quoted, quotes doubled), a UTF-8 BOM first (Excel
//     reads the names' accents right), and a text cell that starts with = + - @ (or a tab / CR) gets a leading ' — a
//     spreadsheet never runs a cell as a formula

import { BRAND } from "@/lib/brand";
import { ACTIVITY_COPY, activityWordsOf } from "@/lib/activityWords";
import { usd } from "@/components/costs/costsModel";

export type ExportKind = "events" | "runs";
export const EXPORT_KINDS: readonly ExportKind[] = ["events", "runs"];
export const EXPORT_MAX_DAYS = 366;
export const EXPORT_MAX_ROWS = 100_000;
/** the rows the server reads at a time (PostgREST's clamp) */
export const EXPORT_PAGE = 1000;
/** the response header with the file's row count (the section's "Preparing · N events, M runs" and its bar) */
export const EXPORT_ROWS_HEADER = "x-export-rows";
export const exportRoute = (kind: ExportKind): string => `/api/account/export/${kind}`;
/** GET → the account's people for the People list ({ people: [{ id, name }] }) */
export const EXPORT_PEOPLE_ROUTE = "/api/account/export";

export type RangePreset = "today" | "week" | "month" | "custom";
export const RANGE_PRESETS: readonly { id: RangePreset; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "week", label: "Last 7 days" },
  { id: "month", label: "This month" },
  { id: "custom", label: "Custom" },
];

export const EXPORT_COPY = {
  title: "Activity",
  group: "Export activity",
  range: "Range",
  from: "From",
  to: "To",
  toWord: "to",
  people: "People",
  everyone: "Everyone",
  what: "What goes in",
  events: "Events",
  eventsSub: "Who did what, and when",
  runs: "Runs",
  runsSub: "Each run with its cost, status, model and character",
  note: "CSV files, they open in Numbers or Excel",
  yours: "Your exports",
  preparing: "Preparing",
  ready: "Ready",
  download: "Download",
  cutOff: "The export was cut off — try again.",
  // the server's refusals (the section shows them in red)
  ownersOnly: "Only owners export the activity.",
  noRange: "Pick a start and an end day.",
  badDay: "That is not a day.",
  reversed: "The end comes before the start.",
  tooLong: `A range is at most ${EXPORT_MAX_DAYS} days — pick a shorter one.`,
  badPerson: "Pick a person from the list.",
} as const;

/** the black button's words: both ticks → "Export 2 files", one → "Export events" / "Export runs" */
export function exportButtonWords(kinds: readonly ExportKind[]): string {
  if (kinds.length >= 2) return `Export ${kinds.length} files`;
  return kinds[0] === "runs" ? "Export runs" : "Export events";
}

// ── the days ──
/** "YYYY-MM-DD" days on the viewer's own calendar, both ends included */
export type DayRange = { from: string; to: string };
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n: number, w = 2) => String(Math.abs(Math.trunc(n))).padStart(w, "0");
export const dayKeyOf = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** the local Date of a day key (midnight), null when it is not a real day */
export function dateOfDay(key: string): Date | null {
  const m = DAY_RE.exec(key);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return dayKeyOf(d) === key ? d : null;
}

/** a preset's days: Today; Last 7 days = the 7 days through today (Costs' Week); This month = the 1st through today */
export function presetRange(p: Exclude<RangePreset, "custom">, now: number): DayRange {
  const t = new Date(now);
  const today = new Date(t.getFullYear(), t.getMonth(), t.getDate());
  const start = p === "today" ? today : p === "week" ? new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6) : new Date(today.getFullYear(), today.getMonth(), 1);
  return { from: dayKeyOf(start), to: dayKeyOf(today) };
}

/** how many days the range spans, both ends included (NaN when a day is not one) */
export function daysIn(r: DayRange): number {
  const a = dateOfDay(r.from);
  const b = dateOfDay(r.to);
  if (!a || !b) return NaN;
  return Math.round((b.getTime() - a.getTime()) / 86_400_000) + 1;
}

/** the range's refusal in words, null = fine (the section checks it before the server does) */
export function dayRangeError(r: DayRange): string | null {
  if (!r.from || !r.to) return EXPORT_COPY.noRange;
  const n = daysIn(r);
  if (!Number.isFinite(n)) return EXPORT_COPY.badDay;
  if (n < 1) return EXPORT_COPY.reversed;
  if (n > EXPORT_MAX_DAYS) return EXPORT_COPY.tooLong;
  return null;
}

/** an instant as ISO 8601 with the viewer's own offset at that instant: "2026-12-09T00:00:00+01:00" */
export function isoWithOffset(d: Date): string {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  return `${dayKeyOf(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${pad(off / 60)}:${pad(off % 60)}`;
}

/** the instants the server receives: the first day's local midnight and the local midnight after the last day (exclusive) */
export function instantsOf(r: DayRange): { from: string; to: string } {
  const a = dateOfDay(r.from);
  const b = dateOfDay(r.to);
  if (!a || !b) throw new Error(EXPORT_COPY.badDay);
  return { from: isoWithOffset(a), to: isoWithOffset(new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1)) };
}

/** a file's URL: the range's instants and the person (none = everyone) */
export function exportUrlOf(kind: ExportKind, r: DayRange, person: string | null): string {
  const { from, to } = instantsOf(r);
  const q = new URLSearchParams({ from, to });
  if (person) q.set("person", person);
  return `${exportRoute(kind)}?${q.toString()}`;
}

// ── the query (the routes) ──
export type ExportQuery = {
  /** the instants, normalised (UTC) — the reads' gte / lt */
  from: string;
  to: string;
  /** the viewer's days the instants stand for (the file's name) */
  fromDay: string;
  toDay: string;
  /** a person of the account (their user id, lower-cased); null = everyone */
  person: string | null;
};
const ISO_RE = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** an hour of slack: a range across a clock change is a day ± 1 h */
const DST_SLACK_MS = 3_600_000;

/** an ISO instant's ms and its own offset in minutes; null = not one */
function instantOf(v: string | null): { ms: number; off: number } | null {
  const m = v ? ISO_RE.exec(v.trim()) : null;
  if (!m) return null;
  const ms = Date.parse(v!.trim());
  if (!Number.isFinite(ms)) return null;
  const z = m[5];
  const off = z === "Z" ? 0 : (z[0] === "-" ? -1 : 1) * (Number(z.slice(1, 3)) * 60 + Number(z.slice(4, 6)));
  return { ms, off };
}
/** the calendar day an instant falls on in its own offset */
const dayAt = (ms: number, off: number): string => new Date(ms + off * 60_000).toISOString().slice(0, 10);

/** ?from=&to=&person= → the query, or the refusal in words (400) */
export function readExportQuery(sp: URLSearchParams): { ok: ExportQuery } | { error: string } {
  const rawFrom = sp.get("from");
  const rawTo = sp.get("to");
  if (!rawFrom || !rawTo) return { error: EXPORT_COPY.noRange };
  const a = instantOf(rawFrom);
  const b = instantOf(rawTo);
  if (!a || !b) return { error: EXPORT_COPY.badDay };
  if (b.ms <= a.ms) return { error: EXPORT_COPY.reversed };
  if (b.ms - a.ms > EXPORT_MAX_DAYS * 86_400_000 + DST_SLACK_MS) return { error: EXPORT_COPY.tooLong };
  const p = (sp.get("person") ?? "").trim();
  if (p && !UUID_RE.test(p)) return { error: EXPORT_COPY.badPerson };
  return {
    ok: {
      from: new Date(a.ms).toISOString(),
      to: new Date(b.ms).toISOString(),
      fromDay: dayAt(a.ms, a.off),
      // the end is exclusive: the last day is the one just before it
      toDay: dayAt(b.ms - 1, b.off),
      person: p ? p.toLowerCase() : null,
    },
  };
}

// ── the file's name ──
/** lower-case words joined by "-" (accents dropped, anything else out) */
export const slugOf = (s: string): string =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
/** the brand's first word ("Ascensus Lab" → "ascensus"), else its slug */
export const EXPORT_FILE_PREFIX = slugOf(BRAND.name.split(/\s+/)[0] ?? "") || BRAND.slug;

/** "ascensus-events-2026-12-08-to-2026-12-15.csv" · one day: "ascensus-runs-2026-12-15.csv" · a person picked: "…-mia-k.csv" */
export function exportFileName(kind: ExportKind, fromDay: string, toDay: string, personName?: string | null): string {
  const days = fromDay === toDay ? fromDay : `${fromDay}-to-${toDay}`;
  const who = personName ? slugOf(personName) : "";
  return `${EXPORT_FILE_PREFIX}-${kind}-${days}${who ? `-${who}` : ""}.csv`;
}
/** the Content-Disposition value (the name is [a-z0-9.-] only: nothing to escape) */
export const attachmentOf = (name: string): string => `attachment; filename="${name}"`;
/** the file's name from a Content-Disposition value, null = none */
export function fileNameOfDisposition(v: string | null | undefined): string | null {
  const m = v ? /filename="([^"]+)"/i.exec(v) : null;
  return m ? m[1] : null;
}

// ── the CSV ──
export const CSV_BOM = "﻿";
export const CSV_EOL = "\r\n";
const FORMULA_RE = /^[=+\-@\t\r]/;
const QUOTE_RE = /[",\r\n]|^\s|\s$/;
/** one cell: text guarded against formulas (a leading ') and quoted when it must be; a number as it is; null → empty */
export function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  let s = String(v);
  if (FORMULA_RE.test(s)) s = `'${s}`;
  return QUOTE_RE.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const csvLine = (cells: readonly (string | number | null | undefined)[]): string => `${cells.map(csvCell).join(",")}${CSV_EOL}`;
/** the file's last line when it stopped at the cap */
export const capLineOf = (max = EXPORT_MAX_ROWS): string => csvLine([`Stopped at ${max.toLocaleString("en-US")} rows — export a shorter range for the rest.`]);

// events.csv
export const EVENTS_COLUMNS = ["Time (UTC)", "Person", "Action", "Via", "Status", "Target ids"] as const;
/** an event row as the log stores it (accountEvents.StoredEvent) */
export type EventRowIn = { at: string; actor_id: string | null; source: string; action: string; target_ids: readonly string[] | null; status: number | null };
/** the time as ISO UTC ("2026-12-15T14:02:00.000Z"); a value that is not a time, as stored */
export const isoUtc = (v: string): string => {
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : v;
};
/** the person as the app names them (the account's people); "someone" for an id nobody names; empty when none is recorded */
export const personWord = (id: string | null | undefined, people: Readonly<Record<string, string>>): string => (id ? people[id] || ACTIVITY_COPY.someone : "");
/** one event's cells: the time · the person · the action in words (an action without words as stored) · app / connector ·
 *  ok / failed (status ≥ 400) / — (the app's rows are attempts: no outcome) · the ids, ";"-joined */
export function eventCells(e: EventRowIn, people: Readonly<Record<string, string>>): string[] {
  const src = e.source === "mcp" ? "mcp" : e.source === "worker" ? "worker" : "app";
  return [
    isoUtc(e.at),
    personWord(e.actor_id, people),
    activityWordsOf(src, e.action) ?? e.action,
    src === "mcp" ? ACTIVITY_COPY.connector : src,
    typeof e.status === "number" ? (e.status >= 400 ? ACTIVITY_COPY.failed : "ok") : "—",
    (e.target_ids ?? []).join(";"),
  ];
}

// runs.csv
export const RUNS_COLUMNS = ["Started (UTC)", "Person", "What", "Models", "Character", "Status", "Cost USD", "Outputs", "Run id"] as const;
/** one run as the export writes it (lib/activityExportServer.ts builds them on Costs' ledger rows) */
export type RunLine = {
  /** the run's id: a workflow run (a batch's parent), an old batch, else the row's own */
  id: string;
  startedAt: string;
  /** who started it (the run's started_by; a row's own; a connector token's person); null = not recorded */
  personId: string | null;
  /** the workflow / engine, as Costs names it */
  what: string;
  models: string[];
  character: string | null;
  status: string;
  /** Costs' money for its rows (completed rows only) */
  costUsd: number;
  /** its completed rows */
  outputs: number;
};
/** a run's cost as Costs writes money, without the "$" ("0.76" · "0.007" · "0.00" when it spent nothing) */
export const costCell = (n: number): string => (usd(n) ?? "$0.00").slice(1);
/** the statuses in one word: a workflow run's (queued · running · paused · done · failed · stopped) and a row's
 *  (pending / processing → running, completed → done) */
export const STATUS_WORDS: Readonly<Record<string, string>> = {
  queued: "queued",
  running: "running",
  paused: "paused",
  done: "done",
  failed: "failed",
  cancelled: "stopped",
  canceled: "stopped",
  completed: "done",
  pending: "running",
  processing: "running",
};
export const statusWord = (s: string | null | undefined): string => (s ? (STATUS_WORDS[s] ?? s) : "—");
/** the rows' statuses in one word: any in flight → running; all alike → that one; done + failed → partly failed */
export function rowsStatusOf(statuses: readonly string[]): string {
  const w = [...new Set(statuses.map(statusWord))];
  if (!w.length) return "—";
  if (w.includes("running")) return "running";
  if (w.length === 1) return w[0];
  if (w.includes("done")) return "partly failed";
  return w[0];
}
export function runCells(l: RunLine, people: Readonly<Record<string, string>>): string[] {
  return [isoUtc(l.startedAt), personWord(l.personId, people), l.what, l.models.join("; "), l.character ?? "", l.status, costCell(l.costUsd), String(l.outputs), l.id];
}

// ── the section's words for an export ──
const MONTHS3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "8–15 Dec" · "28 Nov – 5 Dec" · "15 Dec" · another year than now's: "8–15 Dec 2025" · across years: "28 Dec 2025 – 3 Jan 2026" */
export function rangeWords(r: DayRange, now: number): string {
  const a = dateOfDay(r.from);
  const b = dateOfDay(r.to);
  if (!a || !b) return `${r.from} – ${r.to}`;
  const year = new Date(now).getFullYear();
  const yr = (d: Date) => (d.getFullYear() !== year ? ` ${d.getFullYear()}` : "");
  if (a.getFullYear() !== b.getFullYear()) return `${a.getDate()} ${MONTHS3[a.getMonth()]} ${a.getFullYear()} – ${b.getDate()} ${MONTHS3[b.getMonth()]} ${b.getFullYear()}`;
  if (r.from === r.to) return `${a.getDate()} ${MONTHS3[a.getMonth()]}${yr(a)}`;
  if (a.getMonth() === b.getMonth()) return `${a.getDate()}–${b.getDate()} ${MONTHS3[b.getMonth()]}${yr(b)}`;
  return `${a.getDate()} ${MONTHS3[a.getMonth()]} – ${b.getDate()} ${MONTHS3[b.getMonth()]}${yr(b)}`;
}
/** "Events and runs · 8–15 Dec · everyone" · "Runs · 1–30 Nov · Simon" */
export function exportTitleOf(kinds: readonly ExportKind[], r: DayRange, person: string | null, now: number): string {
  const what = kinds.length >= 2 ? "Events and runs" : kinds[0] === "runs" ? "Runs" : "Events";
  return `${what} · ${rangeWords(r, now)} · ${person ?? EXPORT_COPY.everyone.toLowerCase()}`;
}
const count = (n: number, w: string) => `${n.toLocaleString("en-US")} ${w}${n === 1 ? "" : "s"}`;
/** "1,284 events" · "312 runs" */
export const rowsWords = (kind: ExportKind, n: number): string => count(n, kind === "runs" ? "run" : "event");
/** "Preparing" · "Preparing · 1,284 events, 312 runs" (the counts known so far) */
export function preparingWords(totals: Partial<Record<ExportKind, number | null>>): string {
  const parts = EXPORT_KINDS.flatMap((k) => (typeof totals[k] === "number" ? [rowsWords(k, totals[k]!)] : []));
  return parts.length ? `${EXPORT_COPY.preparing} · ${parts.join(", ")}` : EXPORT_COPY.preparing;
}
/** "Ready · 1,284 events" */
export const readyWords = (kind: ExportKind, n: number): string => `${EXPORT_COPY.ready} · ${rowsWords(kind, n)}`;
