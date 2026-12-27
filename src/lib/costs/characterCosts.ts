// CC1 (2026-12-23, Adam): what each character's generations cost, by month — GET /api/agency/character-costs, read by the
// agency's CRM. READ ONLY (selects). No money rule of its own: every row's cost is costUsdOf(costRowOf(row)), the rule the
// Costs page, Settings › Costs and the runs export count with (lib/costLedger.ts).
//   which rows     the account's completed, unarchived generations (Costs' own filter; a trashed one was paid: it counts). A
//                  failed row costs nothing; one still running counts once it completes. A row with no price counts $0 and is
//                  said (`unpriced`): never guessed.
//   which character  the row's own character_id, else the ledger's (the params' id, the run's, a name matched to the
//                  account's characters). Neither → `unassigned`. A character deleted since keeps its id, and the
//                  name its rows carry (null when they carry none).
//   which month    Europe/Paris, the CRM's own days (Costs' page counts on the viewer's clock).
// A read that fails, runs late or passes the row limit THROWS: a partial total is never answered.
import type { SupabaseClient } from "@supabase/supabase-js";
import { LEDGER_GEN_COLS, LEDGER_RUN_COLS, costRowOf, costUsdOf, ledgerCharactersOf, ledgerRunIdOf, type LedgerCharacters, type LedgerGen, type LedgerRun } from "@/lib/costLedger";
import { isEditRow } from "@/lib/editedMediaModel";

export const COSTS_TZ = "Europe/Paris";
export const COSTS_MAX_MONTHS = 24;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export type CharacterCost = { id: string; name: string | null; usd: number; generations: number };
export type MonthCosts = {
  total_usd: number;
  characters: CharacterCost[];
  /** the month's cost tied to no character */
  unassigned: { usd: number; generations: number };
  /** completed runs the app has no price for (counted $0 above) */
  unpriced: number;
};

const nextMonth = (m: string): string => {
  const [y, n] = m.split("-").map(Number);
  return n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, "0")}`;
};

/** `?from=YYYY-MM&to=YYYY-MM` (both included) → the months, or the words why not */
export function readCostsRange(sp: URLSearchParams): { months: string[] } | { error: string } {
  const from = sp.get("from") ?? "";
  const to = sp.get("to") ?? "";
  if (!MONTH_RE.test(from) || !MONTH_RE.test(to)) return { error: "from and to are months, YYYY-MM" };
  if (from > to) return { error: "from is after to" };
  const months: string[] = [];
  for (let m = from; m <= to; m = nextMonth(m)) {
    if (months.length === COSTS_MAX_MONTHS) return { error: `at most ${COSTS_MAX_MONTHS} months at once` };
    months.push(m);
  }
  return { months };
}

const PARTS = new Intl.DateTimeFormat("en-GB", { timeZone: COSTS_TZ, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
/** the instant a month starts in COSTS_TZ (no clock change falls on a 1st) */
export function monthStartMs(month: string): number {
  const [y, m] = month.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, 1);
  const p = Object.fromEntries(PARTS.formatToParts(utc).map((x) => [x.type, Number(x.value)]));
  return utc - (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - utc);
}

type CostGen = LedgerGen & { status: string; character_id: string | null };
const GEN_COLS = `${LEDGER_GEN_COLS}, status, character_id`;

export type CostsLimits = { page: number; maxRows: number; budgetMs: number };
export const COSTS_LIMITS: CostsLimits = { page: 1000, maxRows: 100_000, budgetMs: 45_000 };
const RUNS_BY_ID = 150;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** a completed run that carries no price: not an edit made in the app, not a file made outside it */
const isUnpriced = (g: CostGen, usd: number): boolean => usd === 0 && !isEditRow(g) && !(isObj(g.params) && isObj(g.params.outside));
const round = (n: number): number => Math.round(n * 1e6) / 1e6;

type Answer = { data: unknown; error: { message?: string | null } | null };

/** The account's costs of `months` (ascending, contiguous — readCostsRange's). Throws rather than answer a partial total. */
export async function characterCostsOf(db: SupabaseClient, account: string, months: readonly string[], limits: CostsLimits = COSTS_LIMITS): Promise<Record<string, MonthCosts>> {
  const deadline = Date.now() + limits.budgetMs;
  const read = async <T>(what: string, ask: (signal: AbortSignal) => PromiseLike<Answer>): Promise<T[]> => {
    const left = deadline - Date.now();
    if (left <= 0) throw new Error(`character costs: ${what}: out of time`);
    const { data, error } = await ask(AbortSignal.timeout(left));
    if (error || !Array.isArray(data)) throw new Error(`character costs: ${what}: ${error?.message ?? "no answer"}`);
    return data as T[];
  };
  /** every page, until an EMPTY one: a server that clamps its pages shorter than asked never ends the read early */
  const all = async <T>(what: string, ask: (from: number, to: number, signal: AbortSignal) => PromiseLike<Answer>, each: (rows: T[]) => Promise<void> | void): Promise<void> => {
    for (let n = 0; ; ) {
      const rows = await read<T>(what, (s) => ask(n, n + limits.page - 1, s));
      if (!rows.length) return;
      n += rows.length;
      if (n > limits.maxRows) throw new Error(`character costs: ${what}: over ${limits.maxRows} rows — ask for fewer months`);
      await each(rows);
    }
  };

  const chars: { id: string; name: string }[] = [];
  await all<{ id: string; name: string }>("characters", (a, b, s) => db.from("characters").select("id, name").eq("user_id", account).order("id").range(a, b).abortSignal(s), (rows) => void chars.push(...rows));
  const idx: LedgerCharacters = ledgerCharactersOf(chars);

  const nameOf = new Map(chars.map((c) => [c.id.toLowerCase(), c.name]));

  const starts = months.map(monthStartMs);
  const end = monthStartMs(nextMonth(months[months.length - 1]));
  const sums = months.map(() => ({ by: new Map<string, { usd: number; n: number; name: string | null }>(), none: { usd: 0, n: 0 }, unpriced: 0 }));

  const runs = new Map<string, LedgerRun>();
  const seen = new Set<string>();
  // every status is read (completed ones counted here): a row that completes meanwhile never shifts the pages
  await all<CostGen>(
    "generations",
    (a, b, s) =>
      db
        .from("generations")
        .select(GEN_COLS)
        .eq("user_id", account)
        .is("archived_at", null)
        .gte("created_at", new Date(starts[0]).toISOString())
        .lt("created_at", new Date(end).toISOString())
        .order("created_at")
        .order("id")
        .range(a, b)
        .abortSignal(s),
    async (page) => {
      const rows = page.filter((g) => g.status === "completed" && !seen.has(g.id));
      for (const g of rows) seen.add(g.id);
      const own = (g: CostGen, run?: LedgerRun) => g.character_id ?? costRowOf(g, run, idx).characterId;
      // the runs of the rows that name no character themselves
      const want = [...new Set(rows.filter((g) => !own(g)).map(ledgerRunIdOf))].filter((id) => id && !runs.has(id));
      for (let i = 0; i < want.length; i += RUNS_BY_ID) {
        const part = want.slice(i, i + RUNS_BY_ID);
        for (const r of await read<LedgerRun>("runs", (s) => db.from("workflow_runs").select(LEDGER_RUN_COLS).eq("user_id", account).in("id", part).abortSignal(s))) runs.set(r.id, r);
      }
      for (const g of rows) {
        const run = runs.get(ledgerRunIdOf(g));
        const row = costRowOf(g, run, idx);
        const usd = costUsdOf(row);
        const id = own(g, run);
        const at = Date.parse(g.created_at);
        const month = sums[starts.findLastIndex((t) => t <= at)];
        if (!month) throw new Error("character costs: a row outside the months asked");
        let to: { usd: number; n: number } = month.none;
        if (id) {
          const key = id.toLowerCase();
          const hers = month.by.get(key) ?? { usd: 0, n: 0, name: null };
          hers.name ??= nameOf.get(key) ?? row.character;
          month.by.set(key, hers);
          to = hers;
        }
        to.usd += usd;
        to.n += 1;
        if (isUnpriced(g, usd)) month.unpriced += 1;
      }
    },
  );

  return Object.fromEntries(
    months.map((m, i) => {
      const s = sums[i];
      const characters = [...s.by].map(([id, v]) => ({ id, name: v.name, usd: round(v.usd), generations: v.n })).sort((a, b) => b.usd - a.usd || a.id.localeCompare(b.id));
      const total = [...s.by.values()].reduce((a, v) => a + v.usd, s.none.usd);
      return [m, { total_usd: round(total), characters, unassigned: { usd: round(s.none.usd), generations: s.none.n }, unpriced: s.unpriced }];
    }),
  );
}
