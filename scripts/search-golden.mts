// Search golden (Hairline A2, 2026-10-13 — round 7 CHANGES §2 "Search · ⌘K"; src/lib/search/model.ts + server.ts):
// offline (fetch blocked), a FAKE service-role client over in-memory tables (two users — the other one's rows must never
// show), the real model catalog snapshot. What it pins:
//   A  parseQuery: the 4-hex short id, a whole uuid, "FDE5/C-8", a state word, a day ("8 Oct"),
//      too short = empty; likeOf escapes the LIKE wildcards and PostgREST's or() characters
//   B  idRange (a hex prefix as a range on the pk — phase-av), dayRange (the viewer's day, from the browser's offset)
//   C  the routes per kind, the chip (the typed text in the system font on desktop, mono
//      for an id on the phone), the id grammar, the snippet, the stops (↑ / ↓, no wrap), Recent (push / read / empty state)
//   D  searchAll against the fake: the group order; "fde5" → its run (History's words: "3 clips · 2 finished · 1 failed ·
//      $19.84"), its outputs (fde5/c-001 …, the failed one red with its error); "fde5/c-002" → that output alone; a character by name and by an agency name, its runs; a
//      batch item's label → its output; a note → the matched words; a model by name
//      (→ Playground, the price, never a host); a Trending profile + tag; an old bar row and an old Bulk batch (D10);
//      "failed"; "zzz" → nothing; "Show more" → one group of up to 40; the empty state's suggestions
//   E  no host name in any row's words ("Atlas key" aside)
//   UI4 (2026-11-11 — reference slots): a character's avatar = slot 01's original, else avatar_url, else none (1 repin, named
//      "UI4 REPIN" where it stands: Aria's face sits in 01; 2 new checks after "aria")
//   FI1 (2026-12-17 — find a file by its copied id, lib/findById.ts): readMediaRef (a row's uuid, "<uuid>#2", the Trending
//      ids; a time, a word, a short id, a storage key are none), parseQuery's `ref`, the Pictures and videos row for each
//      kind (a generation's n-th file, a step's file, her reference, a Library picture, a Trending picture; another
//      account's id → nothing; "<uuid>#2" asks nothing else), lbItemOfHit (Made from = a step's files, Open workflow = its
//      run), looksLikeId — 1 repin named "FI1 REPIN" (the fixed order)
//   INT1 (2026-11-11 — the reference slots wired): a character with no avatar leads with her 01 figure (`figure: true`; a man has
//      none — the row reads her gender) — 1 repin, named "INT1 REPIN" where it stands, 1 new check after it; the view and its CSS
//      are pinned in scripts/slots-cards-golden.mts I
//                                                                             npm run search:golden   (exit 0 = N/N OK)
import {
  GROUP_LABEL,
  GROUP_ORDER,
  HREF,
  emptyGroups,
  idRange,
  likeOf,
  looksLikeId,
  moveSel,
  parseQuery,
  phoneChip,
  pushRecent,
  readRecent,
  snippetOf,
  stopsOf,
  dayRange,
  type SearchAnswer,
  type SearchRow,
} from "@/lib/search/model";
import { searchAll, suggestions, type SearchDeps } from "@/lib/search/server";
import { fileOfHit, lbItemOfHit, readMediaRef } from "@/lib/findById";
import { findMediaById } from "@/lib/findByIdServer";
import { listCatalog } from "@/lib/models/catalog";

globalThis.fetch = (async (input: RequestInfo | URL) => {
  throw new Error(`search golden is offline: fetch ${String(input)}`);
}) as typeof fetch;

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}

// ── the fake service-role client (as much of supabase-js as server.ts uses) ─────────────────────────────────────────
type Row = Record<string, unknown>;
const pathOf = (expr: string): { cols: string[]; text: boolean } => {
  const text = /->>[^>]*$/.test(expr) && expr.includes("->>");
  return { cols: expr.split(/->>?/).map((s) => s.trim()), text };
};
function resolve(row: Row, expr: string): unknown {
  const { cols, text } = pathOf(expr);
  let v: unknown = row;
  for (const c of cols) v = v && typeof v === "object" && !Array.isArray(v) ? (v as Row)[c] : undefined;
  if (v === undefined) return null;
  if (text && v !== null && typeof v !== "string") return typeof v === "object" ? JSON.stringify(v) : String(v);
  return v;
}
const likeRe = (pattern: string) => {
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "\\" && i + 1 < pattern.length) re += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    else if (c === "%") re += ".*";
    else if (c === "_") re += ".";
    else re += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`, "is");
};
type Pred = (r: Row) => boolean;
function term(expr: string, op: string, val: string): Pred {
  if (op === "eq") return (r) => String(resolve(r, expr)) === val;
  if (op === "neq") return (r) => String(resolve(r, expr)) !== val;
  if (op === "ilike") return (r) => likeRe(val).test(String(resolve(r, expr) ?? "\u0000"));
  if (op === "is") return (r) => (val === "null" ? resolve(r, expr) === null : false);
  if (op === "cs") {
    const want = JSON.parse(val) as unknown[];
    return (r) => {
      const v = resolve(r, expr);
      return Array.isArray(v) && want.every((x) => v.includes(x));
    };
  }
  throw new Error(`fake: or() op ${op}`);
}
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const c of s) {
    if (c === "[" || c === "(") depth++;
    if (c === "]" || c === ")") depth--;
    if (c === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  if (cur) out.push(cur);
  return out;
}
class Q implements PromiseLike<{ data: unknown; error: null; count?: number | null }> {
  private preds: Pred[] = [];
  private cols = "*";
  private wantCount = false;
  private ord: { col: string; asc: boolean } | null = null;
  private lim: number | null = null;
  constructor(private rows: Row[], private log: string[], private table: string) {}
  select(cols = "*", opts?: { count?: string }) {
    this.cols = cols;
    this.wantCount = opts?.count === "exact";
    return this;
  }
  eq(c: string, v: unknown) {
    this.preds.push((r) => resolve(r, c) === v || String(resolve(r, c)) === String(v));
    return this;
  }
  neq(c: string, v: unknown) {
    this.preds.push((r) => String(resolve(r, c)) !== String(v));
    return this;
  }
  is(c: string, v: null) {
    this.preds.push((r) => (v === null ? resolve(r, c) === null : false));
    return this;
  }
  not(c: string, op: string, v: null) {
    if (op !== "is" || v !== null) throw new Error("fake: not() is null only");
    this.preds.push((r) => resolve(r, c) !== null);
    return this;
  }
  in(c: string, vs: unknown[]) {
    this.preds.push((r) => vs.map(String).includes(String(resolve(r, c))));
    return this;
  }
  gte(c: string, v: string) {
    this.preds.push((r) => String(resolve(r, c)) >= v);
    return this;
  }
  lte(c: string, v: string) {
    this.preds.push((r) => String(resolve(r, c)) <= v);
    return this;
  }
  lt(c: string, v: string) {
    this.preds.push((r) => String(resolve(r, c)) < v);
    return this;
  }
  ilike(c: string, p: string) {
    this.preds.push(term(c, "ilike", p));
    return this;
  }
  overlaps(c: string, vs: unknown[]) {
    this.preds.push((r) => {
      const v = resolve(r, c);
      return Array.isArray(v) && v.some((x) => vs.includes(x));
    });
    return this;
  }
  or(s: string) {
    const terms = splitTop(s).map((t) => {
      const m = /^(.+?)\.(eq|neq|ilike|is|cs)\.([\s\S]*)$/.exec(t);
      if (!m) throw new Error(`fake: or() term ${t}`);
      return term(m[1], m[2], m[3]);
    });
    this.preds.push((r) => terms.some((p) => p(r)));
    return this;
  }
  order(col: string, o: { ascending: boolean }) {
    this.ord = { col, asc: o.ascending };
    return this;
  }
  limit(n: number) {
    this.lim = n;
    return this;
  }
  private run() {
    this.log.push(this.table);
    let list = this.rows.filter((r) => this.preds.every((p) => p(r)));
    if (this.ord) {
      const { col, asc } = this.ord;
      list = list.slice().sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (asc ? 1 : -1));
    }
    const count = list.length;
    if (this.lim !== null) list = list.slice(0, this.lim);
    const data = list.map((r) => {
      if (this.cols.trim() === "*") return { ...r };
      const out: Row = {};
      for (const part of this.cols.split(",").map((x) => x.trim()).filter(Boolean)) {
        const m = /^([A-Za-z_][A-Za-z0-9_]*):(.+)$/.exec(part);
        if (m) out[m[1]] = resolve(r, m[2]);
        // LT1 (2026-11-04): phase-bx's computed field item_count(workflow_runs) — the length of `items` when it is an
        // array, else null — answered as PostgREST would (the rows keep their `items`, as the table does)
        else if (part === "item_count" && this.table === "workflow_runs") out.item_count = Array.isArray(r.items) ? r.items.length : null;
        else out[pathOf(part).cols.slice(-1)[0]] = resolve(r, part);
      }
      return out;
    });
    return { data, error: null, count: this.wantCount ? count : null };
  }
  then<A, B>(ok?: ((v: { data: unknown; error: null; count?: number | null }) => A | PromiseLike<A>) | null, ko?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve(this.run()).then(ok, ko);
  }
}
class FakeAdmin {
  log: string[] = [];
  constructor(public tables: Record<string, Row[]>) {}
  from(t: string) {
    return new Q(this.tables[t] ?? [], this.log, t);
  }
}

// ── the fixtures ─────────────────────────────────────────────────────────────────────────────────────────────────────
const U = "11111111-1111-4111-8111-111111111111";
const O = "22222222-2222-4222-8222-222222222222";
const ELENA = "57ca70db-0000-4000-8000-000000000001";
const ARIA = "3d7b5f10-0000-4000-8000-000000000002";
const R1 = "fde5da06-1561-40dd-895b-802e50eb08f7"; // a 3-item batch run
const K = ["a1000000-0000-4000-8000-00000000000a", "a2000000-0000-4000-8000-00000000000b", "a3000000-0000-4000-8000-00000000000c"];
const R2 = "c1e4aaaa-0000-4000-8000-000000000002"; // running, single
const R3 = "de89bbbb-0000-4000-8000-000000000003"; // failed, single
const RO = "fde5ffff-0000-4000-8000-0000000000ff"; // the OTHER user's
const W1 = "7e570000-0000-4000-8000-0000000000aa";
const B1 = "41d2aaaa-0000-4000-8000-000000000041"; // an old bar row (a Wan video)
const BB = "7af60a0d-0000-4000-8000-000000000077"; // an old Bulk batch (two pictures)
const ST = "https://storage.realstagram.ai/u";
const ERR = "Ran out of time sending the files; nothing was generated.";
const tables: Record<string, Row[]> = {
  characters: [
    { id: ELENA, user_id: U, name: "Elena/Valentine", avatar_url: `${ST}/elena.jpg`, created_at: "2026-09-01T10:00:00Z", updated_at: "2026-10-12T10:00:00Z" },
    { id: ARIA, user_id: U, name: "Aria", avatar_url: null, created_at: "2026-08-01T10:00:00Z", updated_at: "2026-08-01T10:00:00Z" },
    { id: "99999999-0000-4000-8000-000000000009", user_id: O, name: "Elena Other", avatar_url: null, created_at: "2026-09-01T10:00:00Z" },
  ],
  // UI4 REPIN (2026-11-11 — the avatar is slot 01's original, DECISIONS 6): Aria's face sits in 01 (role face, the ★ — M1);
  // was the same row with no slot (the ★ face was the avatar)
  character_assets: [{ character_id: ARIA, user_id: U, role: "face", url: `${ST}/aria-face.jpg`, is_default: true, sort: 0, slot: 1 }],
  character_agency_names: [{ user_id: U, name_lower: "valentina", character_id: ELENA }],
  workflow_runs: [
    { id: R1, user_id: U, parent_run_id: null, item_index: null, status: "done", workflow_id: W1, workflow_slug: null, definition: { name: "Wan 3.0 · one call" }, items: [{}, {}, {}], error: null, cost: { paidUsd: 19.5, llmUsd: 0.34 }, inputs: { characterId: ELENA }, params: {}, created_at: "2026-10-12T19:13:00Z", started_at: "2026-10-12T19:13:00Z" },
    { id: K[0], user_id: U, parent_run_id: R1, item_index: 0, status: "done", error: null, params: {}, definition: {}, created_at: "2026-10-12T19:13:01Z" },
    { id: K[1], user_id: U, parent_run_id: R1, item_index: 1, status: "failed", error: `Step "send": ${ERR}`, params: {}, definition: {}, created_at: "2026-10-12T19:13:02Z" },
    { id: K[2], user_id: U, parent_run_id: R1, item_index: 2, status: "done", error: null, params: { label: "street café" }, definition: {}, created_at: "2026-10-12T19:13:03Z" },
    { id: R2, user_id: U, parent_run_id: null, item_index: null, status: "running", workflow_id: null, workflow_slug: "builtin:video", definition: { name: "Video · Wan 3.0" }, items: null, error: null, cost: {}, inputs: { characterId: ELENA }, params: {}, created_at: "2026-10-13T09:00:00Z", started_at: "2026-10-13T09:00:01Z" },
    { id: R3, user_id: U, parent_run_id: null, item_index: null, status: "failed", workflow_id: null, workflow_slug: "builtin:video", definition: { name: "Video · Wan 3.0" }, items: null, error: `Step "upload": ${ERR}`, cost: {}, inputs: {}, params: { note: "the café one, again" }, created_at: "2026-10-12T08:00:00Z", started_at: null },
    { id: RO, user_id: O, parent_run_id: null, item_index: null, status: "done", workflow_id: null, workflow_slug: null, definition: { name: "Other's" }, items: null, error: null, cost: {}, inputs: {}, params: {}, created_at: "2026-10-12T08:00:00Z", started_at: null },
  ],
  generations: [
    { id: "b1000000-0000-4000-8000-000000000001", user_id: U, status: "completed", batch_id: null, archived_at: null, dismissed_at: null, character_id: ELENA, image_urls: [`${ST}/k1.mp4`], error: null, created_at: "2026-10-12T19:20:00Z", prompt: "[video] wan3 · 11s · 480p — street", mode: "model", model: "alibaba/wan-3.0-prime/reference-to-video", params: { workflow: { runId: K[0] }, width: 720, height: 1280, note: "redo it in the red dress", run: { kind: "video", inputs: { prompt: "She walks down the street." } } } },
    { id: "b3000000-0000-4000-8000-000000000003", user_id: U, status: "completed", batch_id: null, archived_at: null, dismissed_at: null, character_id: ELENA, image_urls: [`${ST}/k3.mp4`], error: null, created_at: "2026-10-12T19:21:00Z", prompt: "[video] wan3", mode: "model", model: "m", params: { workflow: { runId: K[2] }, width: 720, height: 1280 } },
    { id: "b2000000-0000-4000-8000-000000000002", user_id: U, status: "processing", batch_id: null, archived_at: null, dismissed_at: null, character_id: ELENA, image_urls: null, error: null, created_at: "2026-10-13T09:00:05Z", prompt: "[video] wan3", mode: "model", model: "m", params: { workflow: { runId: R2 } } },
    { id: B1, user_id: U, status: "completed", batch_id: null, archived_at: null, dismissed_at: null, character_id: ARIA, image_urls: [`${ST}/b1.mp4`], error: null, created_at: "2026-09-26T06:13:50Z", prompt: "[video] wan3 · 9s · 480p — dancing on the beach", mode: "video", model: "wan", params: { wan: {}, characterId: ARIA, atlasUsd: 0.5, analysisUsd: 0.05 } },
    { id: "bb000000-0000-4000-8000-0000000000b1", user_id: U, status: "completed", batch_id: BB, archived_at: null, dismissed_at: null, character_id: null, image_urls: [`${ST}/p1.png`], error: null, created_at: "2026-08-26T19:04:00Z", prompt: "beach", mode: "swap", model: "x", params: { width: 768, height: 1024 } },
    { id: "bb000000-0000-4000-8000-0000000000b2", user_id: U, status: "completed", batch_id: BB, archived_at: null, dismissed_at: null, character_id: null, image_urls: [`${ST}/p2.png`], error: null, created_at: "2026-08-26T19:05:00Z", prompt: "beach", mode: "swap", model: "x", params: { width: 768, height: 1024 } },
    { id: "fde50000-0000-4000-8000-0000000000ff", user_id: O, status: "completed", batch_id: null, archived_at: null, dismissed_at: null, character_id: null, image_urls: [`${ST}/o.mp4`], error: null, created_at: "2026-10-12T08:00:00Z", prompt: "red dress", mode: "video", model: "wan", params: { wan: {}, note: "red dress" } },
  ],
  bulk_batches: [{ id: BB, user_id: U, name: "Showcase — beach set", total: 2, status: "done", params: { kind: "swap" }, archived_at: null, created_at: "2026-08-26T19:03:38Z" }],
  workflows: [
    { id: W1, user_id: U, name: "Wan 3.0 · one call", created_by: "user", archived_at: null, updated_at: "2026-10-10T10:00:00Z", definition: { steps: [{ key: "a", kind: "llm", title: "LLM · Gemini 3.8 Flash" }, { key: "b", kind: "model", title: "Wan 3.0" }] } },
    { id: "7e57dead-0000-4000-8000-0000000000bb", user_id: U, name: "Video · Wan 3.0", created_by: "system", archived_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-01T00:00:00Z", definition: { steps: [] } },
  ],
};
const all = listCatalog({ all: true });
const curated = new Set(listCatalog().map((e) => e.id));
const deps: SearchDeps = {
  catalog: () => all,
  curated: () => curated,
  trending: async () => ({ profiles: [{ handle: "elena.moves", name: "Elena Moves", avatar_url: `${ST}/p.jpg`, network: "instagram", reel_count: 42 }], tags: [{ slug: "street-style", name: "street style" }] }),
  now: () => Date.parse("2026-10-13T12:00:00Z"),
};
const admin = new FakeAdmin(tables);
const S = (q: string, group: string | null = null) =>
  searchAll(admin as never, U, parseQuery(q), { tzo: -120, group: group as never }, deps);
const G = (a: SearchAnswer) => a.groups.map((g) => g.key);
const rowsOf = (a: SearchAnswer, k: string) => a.groups.find((g) => g.key === k)?.rows ?? [];
const L = (a: SearchAnswer, k: string) => rowsOf(a, k).map((r) => r.label);

// ── A · parseQuery ───────────────────────────────────────────────────────────────────────────────────────────────────
{
  const p = parseQuery("  fde5 ");
  check("parse: the short id → hex, the text kept", [p.text, p.hex, p.item, p.empty], ["fde5", "fde5", null, false]);
  check("parse: a whole uuid → its 32 hex", parseQuery(R1.toUpperCase()).hex, R1.replace(/-/g, ""));
  check("parse: an output id, any case, a short number", [parseQuery("FDE5/C-8").hex, parseQuery("FDE5/C-8").item], ["fde5", { letter: "c", n: 8 }]);
  check("parse: a picture id with spaces", parseQuery("41d2 / p-041").item, { letter: "p", n: 41 });
  check("parse: state words", ["failed", "running", "done", "finished", "elena"].map((w) => parseQuery(w).status), ["failed", "running", "finished", "finished", null]);
  check("parse: day words", ["Yesterday", "today", "mon", "Tuesday", "8 Oct", "october 8", "32 oct", "8 octopus"].map((w) => parseQuery(w).day), ["yesterday", "today", "mon", "tuesday", "8 october", "8 october", null, null]);
  check("parse: one character is the empty state; three hex is no id", [parseQuery("f").empty, parseQuery("fde").hex, parseQuery("fde").empty], [true, null, false]);
  check("parse: a hex word ('face') is an id AND words", [parseQuery("face").hex, parseQuery("face").like], ["face", "%face%"]);
  check("likeOf: % _ \\ escaped; , ( ) \" * as one-char wildcards", likeOf('50%_off,(x)*"\\'), "%50\\%\\_off__x___\\\\%");
}

// ── B · ranges ───────────────────────────────────────────────────────────────────────────────────────────────────────
{
  check("idRange: fde5", idRange("fde5"), { gte: "fde50000-0000-0000-0000-000000000000", lte: "fde5ffff-ffff-ffff-ffff-ffffffffffff" });
  check("idRange: a whole uuid is itself", idRange(R1.replace(/-/g, "")), { gte: R1, lte: R1 });
  const now = Date.parse("2026-10-13T00:30:00Z"); // 02:30 in Berlin (UTC+2)
  check("dayRange: yesterday in Berlin", dayRange("yesterday", now, -120), { from: "2026-10-11T22:00:00.000Z", to: "2026-10-12T22:00:00.000Z" });
  check("dayRange: today in UTC is still the 13th", dayRange("today", now, 0), { from: "2026-10-13T00:00:00.000Z", to: "2026-10-14T00:00:00.000Z" });
  check("dayRange: monday = the last one (12 Oct)", dayRange("monday", now, -120)?.from, "2026-10-11T22:00:00.000Z");
  check("dayRange: 8 october this year; 20 december is last year's", [dayRange("8 october", now, 0)?.from, dayRange("20 december", now, 0)?.from], ["2026-10-08T00:00:00.000Z", "2025-12-20T00:00:00.000Z"]);
}

// ── C · routes, chips, ids, snippet, stops, Recent ───────────────────────────────────────────────────────────────────
{
  check("routes per kind", [
    HREF.run(R1), HREF.output(R1, "c-008"), HREF.barRun(B1), HREF.barRun(BB, "p-002"), HREF.character(ELENA),
    HREF.profile("elena.moves", "instagram"), HREF.tag("street style"), HREF.text(K[1]),
  ], [
    `/history/${R1}`, `/history/${R1}/c-008`, `/history?run=${B1}`, `/history?run=${BB}&item=p-002`, `/characters/${ELENA}`,
    "/trending?profile=elena.moves&network=instagram", "/trending?tag=street%20style", `/history/${K[1]}`,
  ]);
  check("chip (phone): the trimmed query, mono for an id", [phoneChip(" fde5 "), phoneChip("fde5/c-021"), phoneChip("zzz"), phoneChip("")], [{ text: "fde5", mono: true }, { text: "fde5/c-021", mono: true }, { text: "zzz", mono: false }, null]);
  check("the id grammar", ["fde5", "fde5/c-008", "41d2/p-1000", "57ca70db", R1, "fde", "hello", "fde5/x-001"].map(looksLikeId), [true, true, true, true, true, false, false, false]);
  check("snippet: the words in their context", snippetOf("She walks down the street in the red tee and then turns around the corner slowly", "red", 12), [{ t: "…in the ", hit: false }, { t: "red", hit: true }, { t: " tee and…", hit: false }]);
  check("snippet: case-insensitive, short text whole; no match = null", [snippetOf("Redo it", "redo"), snippetOf("abc", "x")], [[{ t: "Redo", hit: true }, { t: " it", hit: false }], null]);
  const grp = [{ key: "runs" as const, label: "Runs", more: true, rows: [{ label: "a" }, { label: "b" }] as SearchRow[] }];
  check("stops: the rows and Show more — no Ask stop", stopsOf(grp).map((s) => s.type), ["row", "row", "more"]);
  check("↑ / ↓: no wrap", [moveSel(0, -1, 4), moveSel(3, 1, 4), moveSel(1, 1, 4)], [0, 3, 2]);
  const a = { key: "a", kind: "run", label: "fde5", mono: true, sub: "", failed: false, href: "/history/a", lead: { type: "icon", icon: "model" }, chip: "fde5" } as SearchRow;
  const b = { ...a, key: "b", label: "Aria", href: "/characters/b" };
  const list = pushRecent(pushRecent(pushRecent([], a), b), a);
  check("Recent: the opened one first, no repeats, ≤ 6", [list.map((x) => x.label), pushRecent(Array.from({ length: 6 }, (_, i) => ({ ...a, href: `/x/${i}` })), b).length], [["fde5", "Aria"], 6]);
  check("Recent: read back; junk = none", [readRecent(JSON.stringify(list)).length, readRecent("{"), readRecent(JSON.stringify([{ nope: 1 }]))], [2, [], []]);
  const eg = emptyGroups([a], [a, b]);
  check("empty state: Recent, then the suggestions it does not already hold", eg.map((g) => [g.label, g.rows.map((x) => x.label)]), [["Recent", ["fde5"]], ["Suggestions", ["Aria"]]]);
}

// ── D · searchAll against the fake ──────────────────────────────────────────────────────────────────────────────────
const fde5 = await S("fde5");
check("fde5: the groups, in the fixed order", G(fde5), ["runs", "outputs"]);
// FI1 REPIN (2026-12-17): "media" (Pictures and videos — the file a copied id names) leads; was the same list without it
check("the fixed order itself", GROUP_ORDER, ["media", "runs", "outputs", "characters", "models", "trending", "text"]);
{
  const run = rowsOf(fde5, "runs")[0];
  check("fde5: its run alone (the other user's fde5… never)", [L(fde5, "runs"), run.href, run.mono, run.failed], [["fde5"], `/history/${R1}`, true, false]);
  check("fde5: History's words for the run", run.sub, "Wan 3.0 · one call · Elena/Valentine · 3 clips · 2 finished · 1 failed · $19.84");
  check("fde5: its time is the start (the client words it)", [run.at, run.running], ["2026-10-12T19:13:00Z", false]);
  const outs = rowsOf(fde5, "outputs");
  check("fde5: its outputs — the display ids, mono", outs.map((o) => [o.label, o.mono]), [["fde5/c-001", true], ["fde5/c-002", true], ["fde5/c-003", true]]);
  check("fde5: a failed output — red, its error in plain words, a grey still", [outs[1].failed, outs[1].sub, outs[1].lead], [true, `Failed · ${ERR}`, { type: "still", src: null, ar: 9 / 16, failed: true }]);
  check("fde5: a done output — workflow · shape, its poster, its place", [outs[0].sub, outs[0].lead, outs[0].href], ["Wan 3.0 · one call · 9:16", { type: "still", src: `${ST}/k1.mp4.poster.jpg`, ar: 720 / 1280, failed: false }, `/history/${R1}/c-001`]);
}
{
  const one = await S("FDE5/C-002");
  check("fde5/c-002: the run, then that output alone", [L(one, "runs"), L(one, "outputs"), rowsOf(one, "outputs")[0]?.href, G(one)], [["fde5"], ["fde5/c-002"], `/history/${R1}/c-002`, ["runs", "outputs"]]);
  const none = await S("fde5/c-009");
  check("fde5/c-009: no such output", L(none, "outputs"), []);
}
{
  const e = await S("elena");
  check("elena: her runs, the character, the agency profile", [G(e), L(e, "characters"), L(e, "runs")], [["runs", "characters", "trending"], ["Elena/Valentine"], ["c1e4", "fde5"]]);
  const c = rowsOf(e, "characters")[0];
  check("elena: the row — short id · videos, the last use for the client, the avatar, the page", [c.sub, c.lastUsedAt, c.lead, c.href], ["57ca70db · 3 videos", "2026-10-13T09:00:05Z", { type: "avatar", src: `${ST}/elena.jpg` }, `/characters/${ELENA}`]);
  const running = rowsOf(e, "runs")[0];
  check("elena: a running run reads 'Running' on the right", [running.running, running.sub], [true, "Video · Wan 3.0 · Elena/Valentine · 0 of 1 finished"]);
  check("elena: the Trending profile → Trending on that profile", rowsOf(e, "trending").map((r) => [r.label, r.sub, r.href]), [["@elena.moves", "Elena Moves · 42 reels · instagram", "/trending?profile=elena.moves&network=instagram"]]);
  const v = await S("valentina");
  check("an agency name finds the character", L(v, "characters"), ["Elena/Valentine"]);
  const ar = await S("aria");
  // UI4 REPIN (2026-11-11): her avatar is her slot 01's original (no thumbnail); was "the avatar falls back to the ★ face"
  check("aria: the avatar is her slot 01 (UI4); her old bar row is a run", [rowsOf(ar, "characters")[0]?.lead, L(ar, "runs")], [{ type: "avatar", src: `${ST}/aria-face.jpg` }, ["41d2"]]);
}
// UI4 (2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI4-cards-avatar.md; DECISIONS 6): the avatar rule is lib/
// characters characterAvatar's — slot 01's original, else the thumbnail (avatar_url), else none; an unslotted ★ face is none
{
  const Sx = (t: Record<string, Row[]>, q: string) => searchAll(new FakeAdmin(t) as never, U, parseQuery(q), { tzo: -120, group: null }, deps);
  const lead = async (t: Record<string, Row[]>, q: string) => rowsOf(await Sx(t, q), "characters")[0]?.lead;
  const face = (character_id: string, url: string, slot: number | null, user_id = U) => ({ character_id, user_id, role: "face", url: `${ST}/${url}`, is_default: true, sort: 0, slot });
  const oldFace = { ...tables, character_assets: [face(ARIA, "aria-face.jpg", null)] };
  const elena01 = {
    ...tables,
    character_assets: [...tables.character_assets, face(ELENA, "elena-01.jpg", 1), { character_id: ELENA, user_id: U, role: "extra", url: `${ST}/elena-02.jpg`, is_default: false, sort: 1, slot: 2 }],
  };
  const othersOnly = { ...tables, character_assets: [face(ARIA, "aria-face.jpg", 1, O)] };
  // INT1 REPIN (2026-11-11 — CHANGES §8 "With no 01, the 01 figure"): a character with no avatar now leads with `figure: true` (her 01
  // figure in the avatar's place — the fixture's rows carry no gender, so not a man); was `{ type: "avatar", src: null }`
  const FIG = { type: "avatar", src: null, figure: true };
  check("UI4 the avatar: an unslotted ★ face is none (Aria → no avatar: INT1 REPIN — her 01 figure); 01 comes before the thumbnail (Elena's 01, not elena.jpg; never her 02); the thumbnail with no 01 (Elena as fixed); another user's 01 never", [
    await lead(oldFace, "aria"), await lead(elena01, "elena"), await lead(elena01, "aria"), await lead(tables, "elena"), await lead(othersOnly, "aria"),
  ], [
    FIG, { type: "avatar", src: `${ST}/elena-01.jpg` }, { type: "avatar", src: `${ST}/aria-face.jpg` }, { type: "avatar", src: `${ST}/elena.jpg` }, FIG,
  ]);
  // INT1 NEW: the figure follows her gender (a man has none — DECISIONS 12), and only stands in for a missing avatar
  const asGender = (t: Record<string, Row[]>, g: string) => ({ ...t, characters: t.characters.map((c) => ({ ...c, gender: g })) });
  // the suggestions' newest character (Elena) with no thumbnail and no 01
  const noAvatars: Record<string, Row[]> = { ...oldFace, characters: tables.characters.map((c) => ({ ...c, avatar_url: null })) };
  check("INT1 the figure: a woman with no avatar → figure; a man with none → the empty tile (no figure); with an avatar → never a figure (woman or man); the suggestions' character row the same", [
    await lead(asGender(oldFace, "woman"), "aria"), await lead(asGender(oldFace, "man"), "aria"), await lead(asGender(tables, "man"), "aria"), await lead(asGender(tables, "woman"), "elena"),
    ...(await Promise.all(["woman", "man"].map(async (g) => rowsOf(await suggestions(new FakeAdmin(asGender(noAvatars, g)) as never, U), "suggest").find((r) => r.kind === "character")?.lead))),
  ], [FIG, { type: "avatar", src: null }, { type: "avatar", src: `${ST}/aria-face.jpg` }, { type: "avatar", src: `${ST}/elena.jpg` }, FIG, { type: "avatar", src: null }]);
  const src = (await import("node:fs")).readFileSync("src/lib/search/server.ts", "utf8");
  // UI4 REPIN (the review's repair, 2026-11-11): the slot-01 read moved to src/lib/characterAvatarServer.ts (slotFaces, shared with
  // the Reviews' names; its own query is pinned in scripts/slots-cards-golden.mts G); was this file's own query + `faces.get ?? avatar_url`
  check("UI4 the read: every character's slot 01 through the shared slotFaces, not the ★ face by role; 01 before avatar_url (avatarOf)", [
    /const faces = await slotFaces\(admin, userId, list\.map\(\(c\) => c\.id\)\);/.test(src), /\.eq\("role", "face"\)/.test(src),
    /import \{ avatarOf, slotFaces \} from "@\/lib\/characterAvatarServer";/.test(src), /const avatar = avatarOf\(faces\.get\(c\.id\), c\.avatar_url\);/.test(src),
  ], [true, false, true, true]);
}
{
  const lab = await S("street café");
  check("a batch item's label → its output", [L(lab, "outputs"), rowsOf(lab, "outputs")[0]?.sub, rowsOf(lab, "outputs")[0]?.href], [["fde5/c-003"], "street café · Wan 3.0 · one call · 9:16", `/history/${R1}/c-003`]);
  const note = await S("red dress");
  const n = rowsOf(note, "text");
  check("a note → the output it is on, the words marked (the other user's never)", [G(note), n.map((r) => r.label), n[0]?.parts?.find((p) => p.hit)?.t, n[0]?.href], [["text"], ["fde5/c-001"], "red dress", `/history/${K[0]}`]);
  const prompt = await S("walks down");
  check("a model run's prompt", [rowsOf(prompt, "text")[0]?.label, rowsOf(prompt, "text")[0]?.sub], ["fde5/c-001", "She walks down the street."]);
  const runNote = await S("café one");
  check("a run's note → the run", [rowsOf(runNote, "text").map((r) => r.label), rowsOf(runNote, "text")[0]?.href], [["de89"], `/history/${R3}`]);
  const beach = await S("dancing on the beach");
  check("an old bar row's prompt → its own id, History", [rowsOf(beach, "text").map((r) => [r.label, r.href])], [[["41d2", `/history?run=${B1}`]]]);
}
{
  const m = await S("wan 3.0 prime");
  const rows = rowsOf(m, "models");
  check("models: by name, curated first, → Playground, the cheapest price (never a zero)", [
    rows.length > 0, rows.every((r) => r.label === "Wan 3.0 Prime"), rows[0]?.href.startsWith("/playground/alibaba/wan-3.0-prime/"), rows.some((r) => /^Reference to video · \$0\.0612 \/ s · alibaba\/wan-3\.0-prime\/reference-to-video$/.test(r.sub)),
    rows.some((r) => /\$0(\.0+)?(?![.\d])/.test(r.sub)),
  ], [true, true, true, true, false]);
  const tag = await S("street style");
  check("trending: a tag → Trending filtered by it", rowsOf(tag, "trending").map((r) => [r.label, r.href]), [["#street style", "/trending?tag=street-style"]]);
}
{
  const bar = await S("41d2");
  check("an old bar row (D10): its run, History's words + money", [L(bar, "runs"), rowsOf(bar, "runs")[0]?.sub, rowsOf(bar, "runs")[0]?.href], [["41d2"], "Video · Wan 3.0 Prime · Aria · Finished · $0.55", `/history?run=${B1}`]);
  const batch = await S("7af6");
  check("an old Bulk batch (D10): its run + its outputs (p-001 …)", [L(batch, "runs"), rowsOf(batch, "runs")[0]?.sub, L(batch, "outputs"), rowsOf(batch, "outputs")[1]?.href], [["7af6"], "Image · Qwen 2.1 · 2 pictures · 2 finished", ["7af6/p-001", "7af6/p-002"], `/history?run=${BB}&item=p-002`]);
  const show = await S("showcase");
  check("a batch by its name", L(show, "runs"), ["7af6"]);
}
{
  const f = await S("failed");
  check("failed: the failed runs (a single failed run's error in red)", [L(f, "runs"), rowsOf(f, "runs")[0]?.sub, rowsOf(f, "runs")[0]?.failed], [["de89"], `Video · Wan 3.0 · Failed · ${ERR}`, true]);
  const y = await S("yesterday");
  check("yesterday (Berlin): the runs started that day", L(y, "runs"), ["fde5", "de89"]);
  const z = await S("zzz");
  check("zzz: nothing", z.groups, []);
  const more = await S("fde5", "outputs");
  check("Show more: that group alone, all of it", [G(more), L(more, "outputs").length, more.groups[0]?.more], [["outputs"], 3, false]);
  const wf = await S("one call");
  check("no Workflows group: a workflow's name finds its runs only", G(wf).includes("workflows" as never), false);
}
{
  const sg = await suggestions(admin as never, U);
  check("the empty state's suggestions: the newest two runs, the newest character", sg.groups.map((g) => [g.label, g.rows.map((r) => r.label)]), [["Suggestions", ["c1e4", "fde5", "Elena/Valentine"]]]);
}

// ── E · no host name in any row's words ──────────────────────────────────────────────────────────────────────────────
{
  const answers = await Promise.all(["fde5", "elena", "wan", "41d2", "7af6", "red dress", "nano banana", "upscale"].map((q) => S(q)));
  const words = answers.flatMap((a) => a.groups.flatMap((g) => [g.label, ...g.rows.flatMap((r) => [r.label, r.sub, r.chip])]));
  check("no host name in any row (Atlas key aside)", words.filter((w) => /atlas|openrouter|runpod|atlascloud/i.test(w.replace(/Atlas key/g, ""))), []);
}

// ── LT1 (2026-11-04): the Trending group names the page "Trending Hub"; the runs read a batch's COUNT ─────────────────
{
  const { readFileSync } = await import("node:fs");
  const colsOf = (file: string) => /const RUN_COLS =\s*(?:\/\/[^\n]*\n\s*)*"([^"]*)"/.exec(readFileSync(file, "utf8"))?.[1].split(",").map((c) => c.trim()) ?? [];
  const server = colsOf("src/lib/search/server.ts");
  const hist = colsOf("src/lib/history/read.ts"); // OP11 repin: History's readers moved to lib/history/read.ts
  const e = await S("elena");
  check("LT1 the group's name: Trending Hub (the palette's words; its rows unchanged)", [GROUP_LABEL.trending, e.groups.find((g) => g.key === "trending")?.label], ["Trending Hub", "Trending Hub"]);
  check("LT1 the runs' columns: item_count (phase-bx's computed field), never the items array — in step with History's", [server.includes("item_count"), server.includes("items"), hist.includes("item_count"), hist.includes("items")], [true, false, true, false]);
}

// ── FI1 (2026-12-17): a file found by the id Copy ID wrote ─────────────────────────────────────────────────────────
{
  const GEN = "a9358a4c-2a7e-8c09-a53b-cba8dde5a1ff"; // two files, a workflow's (a step's own file is the other table's)
  const STEP = "cc023cc9-236a-85d3-b240-e457b3ab9770";
  const REF = "5e5e0000-0000-4000-8000-0000000000aa";
  const LIB = "11b00000-0000-4000-8000-0000000000bb";
  const OTHER = "0aa00000-0000-4000-8000-0000000000cc"; // the other user's generation
  const fi: Record<string, Row[]> = {
    ...tables,
    generations: [
      ...tables.generations,
      { id: GEN, user_id: U, status: "completed", batch_id: null, archived_at: null, dismissed_at: null, character_id: ARIA, image_urls: [`${ST}/g-1.png`, `${ST}/g-2.png`], error: null, created_at: "2026-12-17T15:26:22Z", completed_at: "2026-12-17T15:27:00Z", provider_job_id: null, prompt: "on the balcony", mode: "model", model: "bytedance/seedream-5.5/edit", params: { workflow: { runId: R2 }, width: 1536, height: 2048 } },
      { id: OTHER, user_id: O, status: "completed", batch_id: null, archived_at: null, dismissed_at: null, character_id: null, image_urls: [`${ST}/o.png`], error: null, created_at: "2026-12-17T15:00:00Z", provider_job_id: null, prompt: "", mode: "model", model: "m", params: {} },
    ],
    workflow_steps: [
      { id: STEP, user_id: U, run_id: R2, key: "depth", kind: "depth", status: "done", inputs: { video: `${ST}/clip-1.mp4`, images: [`${ST}/her.png`], seconds: 5 }, outputs: { url: `${ST}/depth.mp4`, width: 720, height: 1280, seconds: 5.97 }, usd: "0", created_at: "2026-12-17T15:20:00Z" },
    ],
    character_assets: [...tables.character_assets, { id: REF, character_id: ARIA, user_id: U, role: "extra", url: `${ST}/aria-knee.jpg`, nobg_url: null, name: "knee.jpg", label: "Knee-up", slot: null, width: 896, height: 1200, is_default: false, sort: 3, created_at: "2026-12-01T10:00:00Z" }],
    wardrobe_items: [{ id: LIB, user_id: U, url: `${ST}/red-dress.png`, kind: "outfit", folder: "outfits", name: "red dress.png", width: 1024, height: 1536, created_at: "2026-12-02T10:00:00Z", description: null }],
    trending_items: [
      {
        id: "profile:instagram:Dd4asdTjS9w", network: "instagram", profile_handle: "lyliaa_off_", author_handle: null, original_url: "https://www.instagram.com/p/Dd4asdTjS9w/", caption: "sun", agency_created_at: "2026-12-10T10:00:00Z",
        media: [{ url: `${ST}/o/trends/a_1.jpg`, kind: "image" }, { url: `${ST}/o/trends/a_2.jpg`, kind: "image" }],
        files: [{ n: 1, url: `${ST}/trending/instagram/x/1.jpg` }],
      },
    ],
    trending_highlights: [],
  };
  const F = (q: string) => searchAll(new FakeAdmin(fi) as never, U, parseQuery(q), { tzo: -120, group: null }, deps);
  check("FI1 readMediaRef: a row's uuid (lower case), its n-th file, the Trending ids", [
    readMediaRef(GEN.toUpperCase()), readMediaRef(`${GEN}#2`), readMediaRef("profile:instagram:Dd4asdTjS9w#2"), readMediaRef("manual:FR:121bfa92a924"), readMediaRef("-1004285810078:1819"), readMediaRef("highlight:instagram:17963358560060376"),
  ], [
    { kind: "row", id: GEN, n: null }, { kind: "row", id: GEN, n: 2 }, { kind: "trending", id: "profile:instagram:Dd4asdTjS9w", n: 2 }, { kind: "trending", id: "manual:FR:121bfa92a924", n: null }, { kind: "trending", id: "-1004285810078:1819", n: null }, { kind: "trending", id: "highlight:instagram:17963358560060376", n: null },
  ]);
  check("FI1 readMediaRef: no id — a time, a word, a short id, a storage key, a uuid#0", ["13:54", "elena", "fde5", "fde5/c-002", "1790123.png", `${GEN}#0`, "red dress"].map(readMediaRef), [null, null, null, null, null, null, null]);
  check("FI1 parseQuery: a bare uuid is a ref AND a hex (a run's / a character's too); <uuid>#2 is a ref only", [!!parseQuery(GEN).ref, parseQuery(GEN).hex, parseQuery(`${GEN}#2`).ref?.n, parseQuery(`${GEN}#2`).hex], [true, GEN.replace(/-/g, ""), 2, null]);
  check("FI1 looksLikeId: a copied id is mono on the phone", [looksLikeId(`${GEN}#2`), looksLikeId("profile:instagram:Dd4asdTjS9w"), looksLikeId("elena")], [true, true, false]);

  const g2 = await F(`${GEN}#2`);
  const r = rowsOf(g2, "media")[0];
  check("FI1 <uuid>#2: the Pictures and videos group alone, its row (the id, what it is, its run, her name; opens the file)", [G(g2), g2.groups[0]?.label, r?.label, r?.kind, r?.mono, r?.sub, r?.href, r?.media, r?.lead], [
    ["media"], "Pictures and videos", `${GEN}#2`, "media", true, "Picture · Video · Wan 3.0 · Aria", `/history/${R2}`, `${GEN}#2`, { type: "still", src: `${ST}/g-2.png`, ar: 0.75, failed: false },
  ]);
  const bare = await F(GEN);
  check("FI1 a bare generation id: the file first (its 1st), the other groups still asked", [G(bare)[0], rowsOf(bare, "media")[0]?.lead], ["media", { type: "still", src: `${ST}/g-1.png`, ar: 0.75, failed: false }]);
  const st = await F(STEP);
  check("FI1 a step's id: its own file, the run it belongs to", [rowsOf(st, "media")[0]?.sub, rowsOf(st, "media")[0]?.href, rowsOf(st, "media")[0]?.lead], ["Step · depth · Video · Wan 3.0 · Video", `/history/${R2}`, { type: "still", src: `${ST}/depth.mp4.poster.jpg`, ar: 720 / 1280, failed: false }]);
  const rf = await F(REF);
  check("FI1 her reference's id: hers, → her page", [rowsOf(rf, "media")[0]?.sub, rowsOf(rf, "media")[0]?.href], ["Reference · Aria · Knee-up", `/characters/${ARIA}`]);
  const lb = await F(LIB);
  check("FI1 a Library picture's id", [rowsOf(lb, "media")[0]?.sub, rowsOf(lb, "media")[0]?.href], ["Library · outfits · red dress.png", "/library"]);
  const tr = await F("profile:instagram:Dd4asdTjS9w#2");
  check("FI1 a Trending picture's id: our copy first, its profile", [G(tr), rowsOf(tr, "media")[0]?.sub, rowsOf(tr, "media")[0]?.href, rowsOf(tr, "media")[0]?.lead.type === "still" && rowsOf(tr, "media")[0]?.lead], [
    ["media"], "On Trending · @lyliaa_off_ · 2 / 2 · Picture", "/trending?profile=lyliaa_off_&network=instagram", { type: "still", src: `${ST}/trending/instagram/x/1.jpg`, ar: 9 / 16, failed: false },
  ]);
  check("FI1 another account's id, a missing one: nothing", [(await F(OTHER)).groups.filter((g) => g.key === "media"), (await F(`${OTHER}#1`)).groups, (await F("profile:instagram:nope")).groups], [[], [], []]);

  // the Lightbox items (lbItemOfHit) — read by the open route's own function
  const hitOf = (q: string) => findMediaById(new FakeAdmin(fi) as never, U, readMediaRef(q)!);
  const sh = await hitOf(STEP);
  const si = sh ? lbItemOfHit(sh, Date.parse("2026-12-17T16:00:00Z")) : null;
  check("FI1 a step's Lightbox: Made from = the files it was sent, Open workflow = its run, its id", [si?.video, si?.name, si?.sources.map((x) => [x.label, x.url]), si?.link, si?.dbId, si?.info.map((x) => `${x.label}=${x.value}`)], [
    true, "Video · Wan 3.0", [["video", `${ST}/clip-1.mp4`], ["images 1", `${ST}/her.png`]], { href: `/history/${R2}` }, STEP, ["Run=c1e4", "Step=depth", "Date=17 Dec", "Output=720p · 9:16", "Length=6.0 s", "File=depth.mp4"],
  ]);
  const gh = await hitOf(`${GEN}#2`);
  check("FI1 a generation's hit: the whole row, its 2nd file, her name, its run (the opener draws it as the Feed does)", [gh?.kind, gh && fileOfHit(gh), gh?.kind === "generation" && gh.character, gh?.kind === "generation" && gh.run?.id, gh && lbItemOfHit(gh)], ["generation", `${ST}/g-2.png`, "Aria", R2, null]);
  const ti = await hitOf("profile:instagram:Dd4asdTjS9w");
  const tl = ti ? lbItemOfHit(ti, Date.parse("2026-12-17T16:00:00Z")) : null;
  check("FI1 a Trending post's Lightbox: the 1st picture (the agency's file, no copy of it), Open original", [tl?.url, tl?.link, tl?.info.map((x) => `${x.label}=${x.value}`)], [`${ST}/o/trends/a_1.jpg`, { href: "https://www.instagram.com/p/Dd4asdTjS9w/", external: true }, ["Platform=Instagram", "Profile=@lyliaa_off_", "Posted=10 Dec", "Picture=1 / 2", "Caption=sun"]]);
  const rh = await hitOf(REF);
  const ri = rh ? lbItemOfHit(rh, Date.parse("2026-12-17T16:00:00Z")) : null;
  check("FI1 her reference's Lightbox: a reference (Copy id = the asset)", [ri?.reference?.copyId, ri?.reference?.card, ri?.name], [REF, { a: "Aria · Reference", b: "Knee-up" }, "Aria"]);
}

console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
