// Search · ⌘K — the PURE core (Hairline A2, 2026-10-13 — round 7 CHANGES §2 "Search · ⌘K", the phone package's CHANGES
// §2 "Search"; slice brief opus5-changes/2026-10-12-hairline/a2/BRIEF.md; D14 "search is search and jump only").
// Client-safe, no React, no network: the route (src/lib/search/server.ts), the palette, the phone screen and the golden
// (scripts/search-golden.mts) all read it. What lives here:
//   - the copy (CHANGES §2 "Copy" verbatim, the phone's differences; the strings the spec does not draw are marked);
//   - the groups in their fixed order (CHANGES §2 "Groups (this order)": Runs · Outputs · Reviews · Characters ·
//     Workflows · Models — then the two the brief adds past the drawing: Trending, and the matches in notes / prompts);
//   - parseQuery: what a typed query asks for — an id prefix (the 4-hex short id, a whole uuid, "fde5/c-008",
//     "rv_3c1a", a character's 8-hex id), a review "Plan 3", a state word ("failed", "running"), a day ("yesterday"),
//     and the words themselves (the ilike pattern, escaped);
//   - idRange: a hex prefix as a range on the uuid primary key (phase-av: no id::text index — the pk btree serves it);
//   - the routes per kind (Enter opens the thing), the context chip, the id grammar (mono), the stops for ↑ / ↓;
//   - the words that depend on the viewer's clock (the right column, "last used today") — computed in the browser from
//     the ISO the route sends, so the server's time zone never shows.

// ── the copy ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export const SEARCH_COPY = {
  dialog: "Search",
  placeholder: "Search ids, runs, characters, models, workflows",
  phonePlaceholder: "Search ids, runs, characters…",
  inputLabel: "Search ids, runs, characters, models and workflows",
  esc: "esc",
  recent: "Recent",
  /** not drawn (CHANGES §2 "Open": "A few suggestions in the empty state") — Fable's word for the group */
  suggestions: "Suggestions",
  noMatch: (q: string) => `Nothing matches “${q}”.`,
  ask: "Ask the agent about this",
  askSub: "Opens the Agent tab",
  askKey: "⌘↵",
  /** not drawn (CHANGES §2 "Open": "no show more is drawn") */
  showMore: "Show more",
  foot: { move: "move", open: "open", ask: "ask the agent", note: "Search and jump only · the chat lives in the Agent tab" },
  running: "Running",
  failed: "Failed",
  yours: "Yours",
  system: "System",
  ran: (id: string) => `ran ${id}`,
  run: (id: string) => `run ${id}`,
  /** the lightbox's row that hands its id to the palette (brief step 5) */
  askAgent: "Ask the agent",
} as const;

// ── the groups ───────────────────────────────────────────────────────────────────────────────────────────────────────
export type GroupKey = "runs" | "outputs" | "reviews" | "characters" | "workflows" | "models" | "trending" | "text";
/** The fixed order (CHANGES §2 Copy table; Trending and the text matches are the brief's additions, after the drawn six). */
export const GROUP_ORDER: readonly GroupKey[] = ["runs", "outputs", "reviews", "characters", "workflows", "models", "trending", "text"];
export const GROUP_LABEL: Record<GroupKey | "recent" | "suggest", string> = {
  runs: "Runs",
  outputs: "Outputs",
  reviews: "Reviews",
  characters: "Characters",
  workflows: "Workflows",
  models: "Models",
  trending: "Trending",
  /** not drawn (CHANGES §2 "Open": "Matches in notes and prompt text: no group") */
  text: "In notes and prompts",
  recent: SEARCH_COPY.recent,
  suggest: SEARCH_COPY.suggestions,
};
export const isGroupKey = (v: unknown): v is GroupKey => typeof v === "string" && (GROUP_ORDER as readonly string[]).includes(v);
/** rows per group (the brief: ≤ 8; "Show more" past 8 — the prototype drew 3) */
export const PER_GROUP = 8;
/** what "Show more" asks for */
export const MORE_LIMIT = 40;
/** the shortest query that searches (the brief: ≥ 2 characters) */
export const MIN_QUERY = 2;
/** the client's debounce (the brief) */
export const DEBOUNCE_MS = 150;

// ── the rows ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export type SearchKind = "run" | "output" | "review" | "character" | "workflow" | "model" | "profile" | "tag" | "text";
export type Lead =
  /** a still: its real shape (width ÷ height) — the phone draws it, the desktop keeps the 18 × 32 crop (the brief) */
  | { type: "still"; src: string | null; ar: number; failed: boolean }
  | { type: "avatar"; src: string | null }
  | { type: "icon"; icon: "workflow" | "model" | "tag" };
/** a piece of a sub-line: the matched words of a note / prompt are `hit` */
export type SubPart = { t: string; hit: boolean };
export type SearchRow = {
  key: string;
  kind: SearchKind;
  label: string;
  /** ids in mono (runs, outputs) */
  mono: boolean;
  /** the sub-line as the server knows it; a character's "· last used …" and the right column are the client's (clock) */
  sub: string;
  /** a text match's sub-line with the matched words marked (sub = their plain text) */
  parts?: SubPart[];
  /** --m-red sub-line, grey still */
  failed: boolean;
  /** the right column: "Running" — else the time of `at` in the viewer's words */
  running?: boolean;
  at?: string | null;
  /** a character's last use (the sub-line's tail "last used today") */
  lastUsedAt?: string | null;
  href: string;
  lead: Lead;
  /** the context chip when this row is selected (CHANGES §2 "Context chip value") */
  chip: string;
};
export type SearchGroup = { key: GroupKey | "recent" | "suggest"; label: string; rows: SearchRow[]; more: boolean };
export type SearchAnswer = { q: string; groups: SearchGroup[] };

// ── the query ────────────────────────────────────────────────────────────────────────────────────────────────────────
export type StatusWord = "failed" | "running" | "finished";
export type ReviewKindWord = "plan" | "sources" | "results" | "compare" | "custom";
export type Parsed = {
  /** the trimmed text (one space between words, ≤ 80 characters) */
  text: string;
  /** shorter than MIN_QUERY: no search (the empty state) */
  empty: boolean;
  /** an id prefix, hex only, lower case, 4–32 digits (a run, a character, a review, a whole uuid) */
  hex: string | null;
  /** "fde5/c-008" → the run's prefix in `hex` + the item */
  item: { letter: "c" | "p"; n: number } | null;
  /** "rv_3c1a" → the review's prefix */
  review: string | null;
  /** "Plan 3" / "plan" → a review kind (+ its number) */
  reviewKind: { kind: ReviewKindWord; number: number | null } | null;
  status: StatusWord | null;
  /** "today", "yesterday", "monday", "8 october" — resolved by dayRange with the viewer's offset */
  day: string | null;
  /** the ilike pattern for the words ("%elena%", the LIKE wildcards escaped; PostgREST's reserved , ( ) as one-char
   *  wildcards so an or() filter never breaks) */
  like: string;
};

const HEX_RE = /^[0-9a-f]{4,32}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ITEM_RE = /^([0-9a-f]{4,32})\s*\/\s*([cp])-?(\d{1,4})$/;
const REVIEW_ID_RE = /^rv[_-]?([0-9a-f]{4,32})$/;
const REVIEW_KIND_RE = /^(plan|sources|results|compare|custom)(?:\s*#?\s*(\d{1,5}))?$/;
const STATUS: Record<string, StatusWord> = { failed: "failed", fail: "failed", running: "running", finished: "finished", done: "finished" };
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** a day word: today · yesterday · a weekday (its full name, or three letters) · "8 october" / "october 8" / "8 oct" */
function dayWord(t: string): string | null {
  if (t === "today" || t === "yesterday") return t;
  if (WEEKDAYS.some((w) => w === t || (t.length === 3 && w.startsWith(t)))) return t;
  const m = /^(\d{1,2})\s+([a-z]{3,9})$/.exec(t) ?? /^([a-z]{3,9})\s+(\d{1,2})$/.exec(t);
  if (!m) return null;
  const [d, mon] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
  const mi = MONTHS.findIndex((x) => x === mon || (mon.length >= 3 && x.startsWith(mon)));
  const n = Number(d);
  return mi >= 0 && n >= 1 && n <= 31 ? `${n} ${MONTHS[mi]}` : null;
}

/** a LIKE pattern for the words: % _ \ escaped; , ( ) " * (PostgREST's or() syntax) as the one-char wildcard `_` */
export function likeOf(text: string): string {
  const esc = text.replace(/[\\%_]/g, (c) => `\\${c}`).replace(/[,()"*]/g, "_");
  return `%${esc}%`;
}

export function parseQuery(raw: string): Parsed {
  const text = String(raw ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  const t = text.toLowerCase();
  const out: Parsed = { text, empty: text.length < MIN_QUERY, hex: null, item: null, review: null, reviewKind: null, status: null, day: null, like: likeOf(text) };
  if (out.empty) return out;
  const item = ITEM_RE.exec(t);
  if (item) {
    out.hex = item[1];
    out.item = { letter: item[2] as "c" | "p", n: Math.max(1, Number(item[3])) };
    return out;
  }
  if (UUID_RE.test(t)) out.hex = t.replace(/-/g, "");
  else {
    const flat = t.replace(/-/g, "");
    if (HEX_RE.test(flat) && /^[0-9a-f-]+$/.test(t)) out.hex = flat;
  }
  const rv = REVIEW_ID_RE.exec(t);
  if (rv) out.review = rv[1];
  const rk = REVIEW_KIND_RE.exec(t);
  if (rk) out.reviewKind = { kind: rk[1] as ReviewKindWord, number: rk[2] ? Number(rk[2]) : null };
  out.status = STATUS[t] ?? null;
  out.day = dayWord(t);
  return out;
}

const asUuid = (hex32: string) => `${hex32.slice(0, 8)}-${hex32.slice(8, 12)}-${hex32.slice(12, 16)}-${hex32.slice(16, 20)}-${hex32.slice(20)}`;
/** a hex prefix as the uuid range it names: id >= gte and id <= lte (the pk btree serves it; phase-av) */
export function idRange(hex: string): { gte: string; lte: string } {
  const h = hex.toLowerCase().replace(/[^0-9a-f]/g, "").slice(0, 32);
  return { gte: asUuid(h.padEnd(32, "0")), lte: asUuid(h.padEnd(32, "f")) };
}
/** does this uuid start with the prefix (dashes skipped)? */
export const idStartsWith = (uuid: string, hex: string): boolean => uuid.toLowerCase().replace(/-/g, "").startsWith(hex.toLowerCase());

/** the viewer's day a word names, as an ISO range [from, to) — `tzOffsetMin` = the browser's getTimezoneOffset()
 *  (minutes to ADD to local time to get UTC; Berlin in summer = -120). A weekday = its last occurrence (today included). */
export function dayRange(word: string, now: number, tzOffsetMin: number): { from: string; to: string } | null {
  const off = Number.isFinite(tzOffsetMin) ? Math.max(-840, Math.min(840, tzOffsetMin)) : 0;
  // the viewer's wall clock as if it were UTC
  const local = new Date(now - off * 60_000);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const d = local.getUTCDate();
  let start: number | null = null;
  if (word === "today") start = Date.UTC(y, m, d);
  else if (word === "yesterday") start = Date.UTC(y, m, d - 1);
  else {
    const wi = WEEKDAYS.findIndex((w) => w === word || (word.length === 3 && w.startsWith(word)));
    if (wi >= 0) {
      const back = (local.getUTCDay() - wi + 7) % 7;
      start = Date.UTC(y, m, d - back);
    } else {
      const mm = /^(\d{1,2}) ([a-z]+)$/.exec(word);
      const mi = mm ? MONTHS.indexOf(mm[2]) : -1;
      if (mm && mi >= 0) {
        // this year's, unless that is still ahead — then last year's
        let s = Date.UTC(y, mi, Number(mm[1]));
        if (s > Date.UTC(y, m, d)) s = Date.UTC(y - 1, mi, Number(mm[1]));
        start = s;
      }
    }
  }
  if (start === null) return null;
  const from = start + off * 60_000;
  return { from: new Date(from).toISOString(), to: new Date(from + 86_400_000).toISOString() };
}

// ── the routes per kind (Enter opens the thing; the brief's table) ─────────────────────────────────────────────────
export const HREF = {
  run: (uuid: string) => `/history/${uuid}`,
  /** an old bar row (a Studio video / swap / upscale / model run, D10): it has no run view (U2's run view reads
   *  workflow runs) — History, the row named in ?run= (read by no page yet: a flag for review) */
  barRun: (uuid: string, item?: string | null) => `/history?run=${uuid}${item ? `&item=${item}` : ""}`,
  /** "c-005" / "p-041" under its run (a short id or a child's uuid resolves server-side: resolveRun.ts) */
  output: (runUuid: string, item: string) => `/history/${runUuid}/${item}`,
  review: (id: string) => `/agent/reviews/${id}`,
  workflow: (ref: string) => `/workflows/${encodeURIComponent(ref)}`,
  character: (id: string) => `/characters/${id}`,
  profile: (handle: string, network?: string | null) => `/trending?profile=${encodeURIComponent(handle)}${network ? `&network=${encodeURIComponent(network)}` : ""}`,
  tag: (tag: string) => `/trending?tag=${encodeURIComponent(tag)}`,
  /** a note / prompt match: its output's run (a batch child's uuid → its parent + c-NNN, resolveRun.ts) */
  text: (runUuid: string) => `/history/${runUuid}`,
  /** the Ask row (release 1: the text rides as ?ask=, read by A3's composer later) */
  ask: (text: string) => (text ? `/agent?ask=${encodeURIComponent(text)}` : "/agent"),
} as const;

// ── ids, the chip ────────────────────────────────────────────────────────────────────────────────────────────────────
/** The app's real id grammar (the phone package's "use the app's real id grammar"): a run "fde5", an output
 *  "fde5/c-008" / "41d2/p-1000", a review "rv_3c1a", a character "57ca70db", a whole uuid. */
export const ID_RE = /^([0-9a-f]{4}(\/[cp]-\d{3,4})?|rv_[0-9a-f]{4}|[0-9a-f]{8}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
export const looksLikeId = (s: string): boolean => ID_RE.test(s.trim());

/** The chip for a selected row (CHANGES §2): a review → "{label} · {first part of the sub-line}"; else the label. */
export function rowChip(kind: SearchKind, label: string, sub: string): string {
  if (kind === "review") {
    const first = sub.split(" · ")[0];
    return first ? `${label} · ${first}` : label;
  }
  return label;
}

/** The desktop chip: the selected row's, else (the Ask row selected) the typed text; none when both are empty.
 *  `mono`: the row's own font; the typed text in the system font (CHANGES §2 "Context chip value"). */
export function deskChip(row: SearchRow | null, typed: string): { text: string; mono: boolean } | null {
  if (row) return { text: row.chip, mono: row.mono };
  const t = typed.trim();
  return t ? { text: t, mono: false } : null;
}
/** The phone chip: the trimmed query, mono when it is an id; hidden when empty (phone CHANGES §2 "Chip"). */
export function phoneChip(typed: string): { text: string; mono: boolean } | null {
  const t = typed.trim();
  return t ? { text: t, mono: looksLikeId(t) } : null;
}

// ── the stops (↑ / ↓ move through every row, a "Show more", then the Ask row — CHANGES §2 "Behaviour") ─────────────
export type Stop = { type: "row"; row: SearchRow; group: string } | { type: "more"; group: GroupKey } | { type: "ask" };
export function stopsOf(groups: readonly SearchGroup[]): Stop[] {
  const out: Stop[] = [];
  for (const g of groups) {
    for (const row of g.rows) out.push({ type: "row", row, group: g.key });
    if (g.more && isGroupKey(g.key)) out.push({ type: "more", group: g.key });
  }
  out.push({ type: "ask" });
  return out;
}
/** ↓ / ↑ (no wrap; ↑ stops at the first row, ↓ at the Ask row) */
export const moveSel = (sel: number, delta: 1 | -1, stops: number): number => Math.max(0, Math.min(stops - 1, sel + delta));

// ── the words that follow the viewer's clock ────────────────────────────────────────────────────────────────────────
const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayStart = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
/** "13:54" today · "Yesterday" · "Tue" this week · "12 Oct" (the review board's whenWord, in local time) */
export function whenWords(iso: string | null | undefined, now: number): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "";
  const days = Math.round((dayStart(now) - dayStart(t)) / 86_400_000);
  const d = new Date(t);
  if (days <= 0) return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (days === 1) return "Yesterday";
  if (days < 7) return SHORT_DAYS[d.getDay()];
  return `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}${d.getFullYear() !== new Date(now).getFullYear() ? ` ${d.getFullYear()}` : ""}`;
}
/** "today" · "yesterday" · "Tuesday" · "8 October" (the Characters page's lastUsedWords) */
function lastUsedWords(iso: string, now: number): string | null {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const days = Math.round((dayStart(now) - dayStart(t)) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  const d = new Date(t);
  if (days < 7) return WEEKDAYS[d.getDay()].replace(/^./, (c) => c.toUpperCase());
  const mon = MONTHS[d.getMonth()].replace(/^./, (c) => c.toUpperCase());
  return `${d.getDate()} ${mon}${d.getFullYear() !== new Date(now).getFullYear() ? ` ${d.getFullYear()}` : ""}`;
}
/** the right column: "Running", else the time of `at`; "" = nothing */
export const rightOf = (r: Pick<SearchRow, "running" | "at">, now: number): string => (r.running ? SEARCH_COPY.running : r.at ? whenWords(r.at, now) : "");
/** the sub-line as shown: a character's "· last used today" appended (never used: the count alone) */
export function subOf(r: Pick<SearchRow, "sub" | "lastUsedAt">, now: number): string {
  const w = r.lastUsedAt ? lastUsedWords(r.lastUsedAt, now) : null;
  return w ? `${r.sub} · last used ${w}` : r.sub;
}

// ── small pieces the server uses (pure, so the golden pins them) ────────────────────────────────────────────────────
/** a still's shape word ("9:16", "16:9", "3:4", "1:1", "4:3"; anything else "W:H" to two places) */
export function ratioWord(ar: number): string {
  if (!Number.isFinite(ar) || ar <= 0) return "";
  const known: [number, string][] = [[9 / 16, "9:16"], [16 / 9, "16:9"], [3 / 4, "3:4"], [4 / 3, "4:3"], [1, "1:1"], [2 / 3, "2:3"], [3 / 2, "3:2"], [4 / 5, "4:5"]];
  for (const [v, w] of known) if (Math.abs(ar - v) < 0.02) return w;
  return ar >= 1 ? `${ar.toFixed(2)}:1` : `1:${(1 / ar).toFixed(2)}`;
}

/** the matched words in their context: "…walks down the [street] in the red…" (case-insensitive; the first match;
 *  `radius` characters each side, cut at a word where it can) — null when the text does not hold the needle */
export function snippetOf(text: string, needle: string, radius = 36): SubPart[] | null {
  const flat = String(text ?? "").replace(/\s+/g, " ").trim();
  const n = needle.trim();
  if (!flat || !n) return null;
  const i = flat.toLowerCase().indexOf(n.toLowerCase());
  if (i < 0) return null;
  let a = Math.max(0, i - radius);
  let b = Math.min(flat.length, i + n.length + radius);
  if (a > 0) {
    const sp = flat.indexOf(" ", a);
    if (sp >= 0 && sp < i) a = sp + 1;
  }
  if (b < flat.length) {
    const sp = flat.lastIndexOf(" ", b);
    if (sp > i + n.length) b = sp;
  }
  const parts: SubPart[] = [];
  const pre = flat.slice(a, i);
  if (a > 0 || pre) parts.push({ t: `${a > 0 ? "…" : ""}${pre}`, hit: false });
  parts.push({ t: flat.slice(i, i + n.length), hit: true });
  const post = flat.slice(i + n.length, b);
  if (post || b < flat.length) parts.push({ t: `${post}${b < flat.length ? "…" : ""}`, hit: false });
  return parts.filter((p) => p.t);
}

// ── Recent (the user's recently opened items, any kind — CHANGES §2 "Data it needs"; per viewer, in the browser) ───
export const RECENT_KEY = "rs.search.recent";
export const RECENT_MAX = 6;
/** the list after opening `row`: it goes first, an older copy (same href) leaves, at most RECENT_MAX */
export function pushRecent(list: readonly SearchRow[], row: SearchRow): SearchRow[] {
  return [row, ...list.filter((r) => r.href !== row.href)].slice(0, RECENT_MAX);
}
/** what localStorage held, kept only when it still reads as rows */
export function readRecent(raw: string | null): SearchRow[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v
      .filter((r): r is SearchRow => !!r && typeof r === "object" && typeof (r as SearchRow).href === "string" && typeof (r as SearchRow).label === "string" && typeof (r as SearchRow).kind === "string" && !!(r as SearchRow).lead)
      .slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}
/** the empty state: Recent first, then the suggestions the route gave that Recent does not already hold */
export function emptyGroups(recent: readonly SearchRow[], suggest: readonly SearchRow[]): SearchGroup[] {
  const out: SearchGroup[] = [];
  if (recent.length) out.push({ key: "recent", label: GROUP_LABEL.recent, rows: recent.map((r) => ({ ...r, key: `recent:${r.href}` })), more: false });
  const seen = new Set(recent.map((r) => r.href));
  const rest = suggest.filter((r) => !seen.has(r.href)).slice(0, Math.max(0, PER_GROUP - recent.length));
  if (rest.length) out.push({ key: "suggest", label: GROUP_LABEL.suggest, rows: rest, more: false });
  return out;
}
