// Settings › Activity → export, the server half (SR3, 2026-12-15 — docs/SETTINGS.md "Activity export"). SERVER-ONLY: the
// service role's reads, the owners' gate, the two files. The routes (app/api/account/export/…) open with
// requireActiveUser() and hand the user here; the words, the query and the CSV are lib/activityExport.ts's (pure).
//   exportGateOf      an OWNER only (the account's own owner, an owner seat in a team — the frame's rule; a manager, or an
//                     owner viewing as one, → 403 in words); the query (→ 400 in words); the account's people
//   peopleListOf      the People list: the account's people (teamStore.readPeople — removed seats too), a team's own
//                     self row left out; a personal account: the person alone
//   eventsExport      events.csv — the ACCOUNT's account_events in [from, to) (one person's when picked), newest first,
//                     read a page at a time (accountEvents.readEvents) and streamed as it is read; the first page and the
//                     count are read before answering (a read error is a 500 in words), an error later cuts the stream
//   runsExport        runs.csv — the account's runs: Costs' ledger rows (lib/costLedger.ts costRowOf — the one money rule)
//                     of the generations made in [from, to), one line per run as Costs groups them (a workflow run — a
//                     batch's parent —, an old batch, else the row), + the workflow runs started in the range that made
//                     nothing yet; who started it (the run's started_by, a row's own, a connector token's person)
//   Both: at most EXPORT_MAX_ROWS rows (the last line says so), text/csv; charset=utf-8, an attachment named
//   ascensus-<kind>-<from>-to-<to>[-<person>].csv, no-store, the row count in EXPORT_ROWS_HEADER.

import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SessionUser } from "@/lib/apiRoute";
import { readPeople } from "@/lib/teamStore";
import { countEvents, readEvents, type StoredEvent } from "@/lib/accountEvents";
import {
  CSV_BOM,
  EVENTS_COLUMNS,
  EXPORT_COPY,
  EXPORT_MAX_ROWS,
  EXPORT_PAGE,
  EXPORT_ROWS_HEADER,
  RUNS_COLUMNS,
  attachmentOf,
  capLineOf,
  csvLine,
  eventCells,
  exportFileName,
  readExportQuery,
  rowsStatusOf,
  runCells,
  statusWord,
  type ExportKind,
  type ExportQuery,
  type RunLine,
} from "@/lib/activityExport";
import { LEDGER_GEN_COLS, LEDGER_RUN_COLS, costRowOf, costUsdOf, ledgerCharactersOf, ledgerRunIdOf, type LedgerCharacters, type LedgerGen, type LedgerRun } from "@/lib/costLedger";
import { modelNameOf } from "@/components/feed/jobsView";

const NO_STORE = { "Cache-Control": "no-store" };
const refuse = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

/** the export's reads and limits for one request (the golden sets small ones) */
export type ExportLimits = { page: number; max: number };
const LIMITS: ExportLimits = { page: EXPORT_PAGE, max: EXPORT_MAX_ROWS };

export type ExportGate = {
  /** the ACCOUNT (user.id) — every read is its rows */
  account: string;
  query: ExportQuery;
  /** id → the name the app shows (the account's people) */
  people: Record<string, string>;
};

type Who = Pick<SessionUser, "id" | "role" | "actorName" | "email">;

/** The account's people, id → name (teamStore.readPeople: account_members' display names, removed seats too); a personal
 *  account with no self row names its owner by the session's own name. Never throws (readPeople's rule). */
export async function accountPeopleOf(admin: SupabaseClient, user: Who): Promise<Record<string, string>> {
  const people = { ...(await readPeople(admin, user.id)) };
  const own = user.actorName ?? (user.email ? user.email.split("@")[0] : null);
  if (!people[user.id] && own) people[user.id] = own;
  return people;
}

/** The People list: everyone of the account but a team's own self row (the account's name, not a person); a personal
 *  account → the person alone. In readPeople's order (when each was added). */
export function peopleListOf(people: Readonly<Record<string, string>>, accountId: string): { id: string; name: string }[] {
  const all = Object.entries(people).map(([id, name]) => ({ id, name }));
  const others = all.filter((p) => p.id !== accountId);
  return others.length ? others : all;
}

/** The owners' gate (after requireActiveUser): a manager → 403; then the query → 400; then the account's people. */
export async function exportGateOf(admin: SupabaseClient, user: Who, sp: URLSearchParams): Promise<{ gate: ExportGate; refusal: null } | { gate: null; refusal: NextResponse }> {
  if (user.role !== "owner") return { gate: null, refusal: refuse(EXPORT_COPY.ownersOnly, 403) };
  const q = readExportQuery(sp);
  if ("error" in q) return { gate: null, refusal: refuse(q.error, 400) };
  return { gate: { account: user.id, query: q.ok, people: await accountPeopleOf(admin, user) }, refusal: null };
}

/** the person's name for the file (a picked id nobody names → its first 8 characters) */
const personNameOf = (g: ExportGate): string | null => (g.query.person ? (g.people[g.query.person] ?? g.query.person.slice(0, 8)) : null);

function csvResponse(kind: ExportKind, g: ExportGate, rows: number, body: AsyncIterable<string>): Response {
  const enc = new TextEncoder();
  const it = body[Symbol.asyncIterator]();
  const stream = new ReadableStream<Uint8Array>({
    async pull(c) {
      try {
        const { value, done } = await it.next();
        if (done) c.close();
        else c.enqueue(enc.encode(value));
      } catch (e) {
        console.error(`activity export (${kind}): cut off: ${e instanceof Error ? e.message : String(e)}`);
        c.error(e);
      }
    },
    async cancel() {
      await it.return?.(undefined);
    },
  });
  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": attachmentOf(exportFileName(kind, g.query.fromDay, g.query.toDay, personNameOf(g))),
      [EXPORT_ROWS_HEADER]: String(rows),
      ...NO_STORE,
    },
  });
}

// ── events.csv ──
export async function eventsExport(admin: SupabaseClient, g: ExportGate, limits: ExportLimits = LIMITS): Promise<Response> {
  const range = { from: g.query.from, to: g.query.to, actor: g.query.person };
  const page = (before: number | null, limit = limits.page) => readEvents(admin, g.account, { ...range, before, limit });
  const [total, first] = await Promise.all([countEvents(admin, g.account, range), page(null)]);
  async function* lines(): AsyncGenerator<string> {
    yield CSV_BOM + csvLine(EVENTS_COLUMNS);
    const seen = new Set<number>();
    let rows: StoredEvent[] = first;
    let n = 0;
    for (;;) {
      const fresh = rows.filter((e) => !seen.has(e.id));
      const take = fresh.slice(0, limits.max - n);
      for (const e of take) seen.add(e.id);
      if (take.length) yield take.map((e) => csvLine(eventCells(e, g.people))).join("");
      n += take.length;
      if (n >= limits.max) {
        // the cap: say so only when something is left
        const more = take.length < fresh.length || (rows.length === limits.page && (await page(rows[rows.length - 1].id, 1)).length > 0);
        if (more) yield capLineOf(limits.max);
        return;
      }
      if (rows.length < limits.page) return;
      rows = await page(rows[rows.length - 1].id);
      if (!rows.length) return;
    }
  }
  return csvResponse("events", g, Math.min(Math.max(total, first.length), limits.max), lines());
}

// ── runs.csv ──
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
type RunRow = LedgerRun & { status: string; created_at: string; started_by: string | null };
type GenRow = LedgerGen & { status: string; model: string | null; started_by: string | null };
const RUN_COLS = `${LEDGER_RUN_COLS}, status, created_at, started_by`;
const GEN_COLS = `${LEDGER_GEN_COLS}, status, model, started_by`;
const BY_ID = 150;
/** one generations row, as the run lines need it (its params dropped once read) */
type Part = { group: string; at: string; status: string; done: boolean; costUsd: number; model: string; workflow: string; character: string | null; startedBy: string | null; token: string | null };

const fail = (what: string, e: { message?: string | null }): never => {
  throw new Error(`activity export: ${what}: ${e.message ?? "no answer"}`);
};

/** a range-paged read, a page at a time, in order; every page handed to `each`; throws on an error. → rows read, and
 *  whether it stopped at `max` with more left */
async function pages<T>(read: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message?: string | null } | null }>, what: string, size: number, max: number, each: (rows: T[]) => Promise<void> | void): Promise<{ n: number; more: boolean }> {
  let n = 0;
  for (;;) {
    const { data, error } = await read(n, n + size - 1);
    if (error) fail(what, error);
    const rows = (data ?? []) as T[];
    await each(rows);
    n += rows.length;
    if (rows.length < size) return { n, more: false };
    if (n >= max) return { n, more: true };
  }
}

/** The run lines of the range (newest first), one person's when picked; `capped` = more than `max` (the file says so). */
export async function runLinesOf(admin: SupabaseClient, g: ExportGate, limits: ExportLimits = LIMITS): Promise<{ lines: RunLine[]; capped: boolean }> {
  const { account, query: q } = g;
  // the account's characters (the ledger's names)
  const chars: { id: string; name: string }[] = [];
  await pages<{ id: string; name: string }>((a, b) => admin.from("characters").select("id, name").eq("user_id", account).order("created_at").range(a, b), "characters", limits.page, Infinity, (rows) => void chars.push(...rows));
  const idx: LedgerCharacters = ledgerCharactersOf(chars);

  // the workflow runs started in the range (a batch's children too: their rows count under the parent)
  const runs = new Map<string, RunRow>();
  const runsRead = await pages<RunRow>(
    (a, b) => admin.from("workflow_runs").select(RUN_COLS).eq("user_id", account).gte("created_at", q.from).lt("created_at", q.to).order("created_at").order("id").range(a, b),
    "runs",
    limits.page,
    limits.max * 3,
    (rows) => rows.forEach((r) => runs.set(r.id, r)),
  );
  const runsById = async (ids: readonly string[]) => {
    const want = [...new Set(ids)].filter((id) => id && !runs.has(id));
    for (let i = 0; i < want.length; i += BY_ID) {
      const { data, error } = await admin.from("workflow_runs").select(RUN_COLS).eq("user_id", account).in("id", want.slice(i, i + BY_ID));
      if (error) fail("runs by id", error);
      for (const r of (data ?? []) as RunRow[]) runs.set(r.id, r);
    }
  };

  // the generations made in the range → Costs' ledger rows (the runs they name read first) → parts
  const parts: Part[] = [];
  const gensRead = await pages<GenRow>(
    (a, b) => admin.from("generations").select(GEN_COLS).eq("user_id", account).is("archived_at", null).gte("created_at", q.from).lt("created_at", q.to).order("created_at").order("id").range(a, b),
    "generations",
    limits.page,
    limits.max * 3,
    async (rows) => {
      await runsById(rows.map(ledgerRunIdOf));
      for (const r of rows) {
        const run = runs.get(ledgerRunIdOf(r));
        const ledger = costRowOf(r, run, idx);
        const done = r.status === "completed";
        const p = isObj(r.params) ? r.params : {};
        parts.push({
          group: ledger.group,
          at: r.created_at,
          status: r.status,
          done,
          costUsd: done ? costUsdOf(ledger) : 0,
          model: modelNameOf({ model: r.model, params: r.params }),
          workflow: ledger.workflow,
          character: ledger.character,
          startedBy: str(r.started_by) || null,
          token: isObj(p.via) ? str(p.via.token) || null : null,
        });
      }
    },
  );
  // a child's parent started before the range: read it (its line is the batch's)
  await runsById([...runs.values()].map((r) => r.parent_run_id ?? ""));

  // the lines: one per group of parts, + the top runs started in the range that made nothing yet
  const byGroup = new Map<string, Part[]>();
  for (const p of parts) (byGroup.get(p.group) ?? byGroup.set(p.group, []).get(p.group)!).push(p);
  const [fromMs, toMs] = [Date.parse(q.from), Date.parse(q.to)];
  const ms = (iso: string) => Date.parse(iso);
  for (const r of runs.values()) if (!r.parent_run_id && ms(r.created_at) >= fromMs && ms(r.created_at) < toMs && !byGroup.has(r.id)) byGroup.set(r.id, []);

  // a connector's direct job names its token: the token's person
  const tokenIds = [...new Set(parts.filter((p) => !p.startedBy && p.token && !runs.has(p.group)).map((p) => p.token!))];
  const tokenPerson = new Map<string, string>();
  for (let i = 0; i < tokenIds.length; i += BY_ID) {
    const { data, error } = await admin.from("api_tokens").select("id, user_id").in("id", tokenIds.slice(i, i + BY_ID));
    if (error) fail("tokens", error);
    for (const t of (data ?? []) as { id: string; user_id: string }[]) tokenPerson.set(t.id, t.user_id);
  }

  let lines: RunLine[] = [];
  for (const [id, ps] of byGroup) {
    const run = runs.get(id);
    const models = [...new Set(ps.map((p) => p.model).filter(Boolean))];
    const costUsd = ps.reduce((s, p) => s + p.costUsd, 0);
    const outputs = ps.filter((p) => p.done).length;
    const character = ps.find((p) => p.character)?.character ?? null;
    if (run) {
      lines.push({
        id,
        startedAt: run.created_at,
        personId: str(run.started_by) || ps.find((p) => p.startedBy)?.startedBy || null,
        what: run.name || ps[0]?.workflow || "Workflow",
        models,
        character: (run.characterId ? idx.byId.get(run.characterId)?.name : null) ?? character,
        status: statusWord(run.status),
        costUsd,
        outputs,
      });
    } else {
      const first = ps.reduce((a, p) => (ms(p.at) < ms(a.at) ? p : a), ps[0]);
      const by = ps.find((p) => p.startedBy)?.startedBy ?? null;
      const tok = ps.find((p) => p.token && tokenPerson.has(p.token))?.token ?? null;
      lines.push({ id, startedAt: first.at, personId: by ?? (tok ? tokenPerson.get(tok)! : null), what: first.workflow, models, character, status: rowsStatusOf(ps.map((p) => p.status)), costUsd, outputs });
    }
  }
  if (q.person) lines = lines.filter((l) => l.personId === q.person);
  lines.sort((a, b) => ms(b.startedAt) - ms(a.startedAt) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  const capped = lines.length > limits.max || runsRead.more || gensRead.more;
  return { lines: lines.slice(0, limits.max), capped };
}

export async function runsExport(admin: SupabaseClient, g: ExportGate, limits: ExportLimits = LIMITS): Promise<Response> {
  const { lines, capped } = await runLinesOf(admin, g, limits);
  async function* body(): AsyncGenerator<string> {
    yield CSV_BOM + csvLine(RUNS_COLUMNS);
    for (let i = 0; i < lines.length; i += limits.page) yield lines.slice(i, i + limits.page).map((l) => csvLine(runCells(l, g.people))).join("");
    if (capped) yield capLineOf(limits.max);
  }
  return csvResponse("runs", g, lines.length, body());
}
