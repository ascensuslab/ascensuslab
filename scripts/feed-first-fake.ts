// A PostgREST stand-in for the Feed's three first reads (F1, 2026-12-13) — scripts/feed-first-golden.mts and the
// real-data parity check share it. One account's world (row security: `user_id = acting account`, as the policies
// say), the selects the Feed asks, nothing else:
//   generations   .select(cols).is(c, null).not("status", "in", "(a,b)").order(c, { ascending }).limit(n)
//                 cols with `params:params_lite` → the row's lite params (its `params_lite`); a whole read → `params`
//                 F2 (feed-early-golden): .in(c, values), .gt(c, v) (text order: the fixtures' times are one format),
//                 .abortSignal(s) (ignored); select("id") → the ids only
//   workflow_runs .select(cols).in("id", ids) — started_by / created_at only when asked, the Clean outfit facts and
//                 the batch embedded (`parent:parent_run_id(…)` → the parent row or null when not visible)
//   saved_items   .select("generation_id, folder_id").in("generation_id", ids)
// Faults on demand (noLite, noTrash, noStartedBy, embedFails, failRuns, throwRuns, failMarks, failRows, failIds) and a log of
// every read (table, cols, filters, start, end) so a golden can see what ran, in what order, side by side.

export type GenFixture = {
  id: string; provider_job_id?: string | null; status: string; prompt?: string | null; mode?: string | null; model?: string | null;
  params?: unknown; params_lite?: unknown; image_urls?: unknown; error?: string | null; created_at: string; completed_at?: string | null;
  character_id?: string | null; archived_at?: string | null; dismissed_at?: string | null; trashed_at?: string | null; user_id: string;
};
export type RunFixture = {
  id: string; parent_run_id: string | null; workflow_id: string | null; workflow_slug: string | null; name: string | null;
  place?: string | null; photo?: string | null; reel?: string | null; started_by?: string | null; created_at?: string | null;
  status?: string | null; kept?: unknown; user_id: string;
};
export type SavedFixture = { generation_id: string | null; folder_id: string; user_id: string };
export type World = { account: string; generations: GenFixture[]; runs: RunFixture[]; saved: SavedFixture[] };
export type Faults = {
  noLite?: boolean; noTrash?: boolean; noStartedBy?: boolean; embedFails?: boolean;
  failRuns?: boolean; throwRuns?: boolean; failMarks?: boolean; failRows?: boolean;
  /** F2: a generations read of the ids only (the gap check) answers an error */
  failIds?: boolean;
  /** ms each read takes (a timer) — 0 = answered on the next tick */
  delay?: Partial<Record<"generations" | "workflow_runs" | "saved_items", number>>;
};
export type ReadLog = { table: string; cols: string; filters: string[]; start: number; end: number };

const GEN_COLS = ["id", "provider_job_id", "status", "prompt", "mode", "model", "params", "image_urls", "error", "created_at", "completed_at", "character_id"] as const;

const err = (code: string, message: string) => ({ data: null, error: { code, message, details: null, hint: null } });

export function fakeDb(world: World, faults: Faults = {}, clock: () => number = () => performance.now()) {
  const log: ReadLog[] = [];
  const mine = <T extends { user_id: string }>(rows: T[]) => rows.filter((r) => r.user_id === world.account);
  const wait = (table: keyof NonNullable<Faults["delay"]>) => new Promise((r) => setTimeout(r, faults.delay?.[table] ?? 0));
  const run = async <T,>(table: string, cols: string, filters: string[], answer: () => T): Promise<T> => {
    const entry: ReadLog = { table, cols, filters, start: clock(), end: NaN };
    log.push(entry);
    await wait(table as keyof NonNullable<Faults["delay"]>);
    try {
      return answer();
    } finally {
      entry.end = clock();
    }
  };

  function generations(cols: string) {
    const filters: string[] = [];
    const isNull: string[] = [];
    const notIn: [string, string[]][] = [];
    const inList: [string, string[]][] = [];
    const greater: [string, string][] = [];
    let order: { col: string; asc: boolean } | null = null;
    let limit = Infinity;
    const answer = () => {
      if (faults.failRows) return err("57014", "canceling statement due to statement timeout");
      if (faults.failIds && cols.trim() === "id") return err("57014", "canceling statement due to statement timeout");
      if (faults.noLite && cols.includes("params_lite")) return err("42883", "function params_lite(generations) does not exist");
      if (faults.noTrash && isNull.includes("trashed_at")) return err("42703", "column generations.trashed_at does not exist");
      const at = (g: GenFixture, c: string) => (g as Record<string, unknown>)[c];
      let rows = mine(world.generations).filter(
        (g) =>
          isNull.every((c) => at(g, c) == null) &&
          notIn.every(([c, vs]) => !vs.includes(String(at(g, c)))) &&
          inList.every(([c, vs]) => vs.includes(String(at(g, c)))) &&
          greater.every(([c, v]) => at(g, c) != null && String(at(g, c)) > v),
      );
      if (order) {
        const { col, asc } = order;
        rows = [...rows].sort((a, b) => {
          const x = String((a as Record<string, unknown>)[col]);
          const y = String((b as Record<string, unknown>)[col]);
          return (x < y ? -1 : x > y ? 1 : 0) * (asc ? 1 : -1);
        });
      }
      const lite = cols.includes("params:params_lite");
      if (cols.trim() === "id") return { data: rows.slice(0, limit).map((g) => ({ id: g.id })), error: null };
      const data = rows.slice(0, limit).map((g) => {
        const o: Record<string, unknown> = {};
        for (const c of GEN_COLS) o[c] = c === "params" ? (lite ? g.params_lite : g.params) : ((g as Record<string, unknown>)[c] ?? null);
        return o;
      });
      return { data, error: null };
    };
    const q = {
      is(c: string, v: null) {
        filters.push(`is(${c},${v})`);
        isNull.push(c);
        return q;
      },
      not(c: string, op: string, v: string) {
        filters.push(`not(${c},${op},${v})`);
        notIn.push([c, v.replace(/^\(|\)$/g, "").split(",")]);
        return q;
      },
      in(c: string, vs: string[]) {
        filters.push(`in(${c},${vs.length})`);
        inList.push([c, vs.map(String)]);
        return q;
      },
      gt(c: string, v: string) {
        filters.push(`gt(${c},${v})`);
        greater.push([c, v]);
        return q;
      },
      abortSignal() {
        return q;
      },
      order(c: string, o: { ascending: boolean }) {
        filters.push(`order(${c},${o.ascending ? "asc" : "desc"})`);
        order = { col: c, asc: o.ascending };
        return q;
      },
      limit(n: number) {
        filters.push(`limit(${n})`);
        limit = n;
        return q;
      },
      then<A, B = never>(ok?: ((v: { data: unknown[] | null; error: { code?: string | null; message: string } | null }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
        return run("generations", cols, filters, answer).then(ok, no);
      },
    };
    return q;
  }

  function workflowRuns(cols: string) {
    return {
      in: (_c: string, ids: string[]) =>
        run("workflow_runs", cols, [`in(id,${ids.length})`], () => {
          if (faults.throwRuns) throw new Error("fetch failed");
          if (faults.failRuns) return err("57014", "canceling statement due to statement timeout");
          const embed = cols.includes("parent:parent_run_id(");
          if (faults.noStartedBy && cols.includes("started_by")) return err("42703", "column workflow_runs.started_by does not exist");
          if (embed && faults.embedFails) return err("PGRST200", "Could not find a relationship between 'workflow_runs' and 'workflow_runs'");
          const visible = new Map(mine(world.runs).map((r) => [r.id, r]));
          const by = cols.includes("started_by");
          const base = (r: RunFixture) => {
            const o: Record<string, unknown> = { id: r.id, parent_run_id: r.parent_run_id, workflow_id: r.workflow_id, workflow_slug: r.workflow_slug, name: r.name, place: r.place ?? null, photo: r.photo ?? null, reel: r.reel ?? null };
            if (by) {
              o.started_by = r.started_by ?? null;
              o.created_at = r.created_at ?? null;
            }
            return o;
          };
          const data = ids
            .map((id) => visible.get(id))
            .filter((r): r is RunFixture => !!r)
            .map((r) => (embed ? { ...base(r), status: r.status ?? null, kept: r.kept ?? null, parent: r.parent_run_id && visible.get(r.parent_run_id) ? base(visible.get(r.parent_run_id)!) : null } : base(r)));
          return { data, error: null };
        }),
    };
  }

  function savedItems(cols: string) {
    return {
      in: (_c: string, ids: string[]) =>
        run("saved_items", cols, [`in(generation_id,${ids.length})`], () => {
          if (faults.failMarks) return err("57014", "canceling statement due to statement timeout");
          const want = new Set(ids);
          return { data: mine(world.saved).filter((s) => s.generation_id && want.has(s.generation_id)).map((s) => ({ generation_id: s.generation_id, folder_id: s.folder_id })), error: null };
        }),
    };
  }

  const db = {
    from(table: string) {
      return {
        select(cols: string) {
          if (table === "generations") return generations(cols);
          if (table === "workflow_runs") return workflowRuns(cols);
          if (table === "saved_items") return savedItems(cols);
          throw new Error(`the fake has no table ${table}`);
        },
      };
    },
  };
  return { db, log };
}
