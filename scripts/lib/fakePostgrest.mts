// A small PostgREST for the goldens and the parity scripts (OP9 (i), 2026-12-12): it answers what supabase-js sends —
// GET with select (aliases, JSON paths), filters (eq, gt, lt, gte, lte, is.null, not.is.null, in, and the or()/and()
// trees, JSON paths with -> and ->>), order, limit, offset (range); POST inserts (return=representation); rpc by a handler — from
// in-memory tables, with PostgreSQL's NULL rules for JSON paths: `a->b` of a JSON null is a JSON null (NOT NULL), `->>`
// of it is NULL; a missing key is NULL. No order asked = the table's own order (as a heap scan would give).

export type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;
export type RpcHandler = (body: Record<string, unknown>) => { status?: number; json: unknown } | Promise<{ status?: number; json: unknown }>;

const NULL = Symbol("sql null");
type V = unknown | typeof NULL;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TS = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:?\d\d)$/;

/** a column or a JSON path's value: `col`, `col->k`, `col->k->>k2` */
export function pathValue(row: Row, path: string): V {
  const parts = path.split(/(->>?)/);
  let v: V = parts[0] in row && row[parts[0]] !== null && row[parts[0]] !== undefined ? row[parts[0]] : NULL;
  for (let i = 1; i < parts.length; i += 2) {
    const op = parts[i];
    const key = parts[i + 1];
    if (v === NULL || v === null || typeof v !== "object" || Array.isArray(v) || !(key in (v as Row))) {
      v = NULL;
      continue;
    }
    const next = (v as Row)[key];
    if (op === "->>") v = next === null || next === undefined ? NULL : typeof next === "string" ? next : JSON.stringify(next);
    else v = next === undefined ? NULL : next;
  }
  return v;
}

/** microseconds since the epoch of a timestamp string (PostgREST's and toISOString's alike) */
export function micros(s: string): number {
  const m = /^(.*?T\d\d:\d\d:\d\d)(?:\.(\d+))?(Z|[+-]\d\d:?\d\d)$/.exec(s);
  if (!m) return Number.NaN;
  const whole = Date.parse(`${m[1]}${m[3]}`);
  const frac = (m[2] ?? "").padEnd(6, "0").slice(0, 6);
  return whole * 1000 + Number(frac);
}
const cmp = (a: V, b: string): number => {
  if (typeof a === "string" && TS.test(a) && TS.test(b)) return Math.sign(micros(a) - micros(b));
  if (typeof a === "number") return Math.sign(a - Number(b));
  const x = String(a);
  return x < b ? -1 : x > b ? 1 : 0;
};
const same = (a: V, b: string): boolean => {
  if (a === NULL) return false;
  const x = typeof a === "string" ? a : typeof a === "object" ? JSON.stringify(a) : String(a);
  return UUID.test(x) && UUID.test(b) ? x.toLowerCase() === b.toLowerCase() : x === b;
};

/** split at top-level commas (not inside parentheses or double quotes) */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0, q = false, cur = "";
  for (const ch of s) {
    if (ch === '"') q = !q;
    else if (!q && ch === "(") depth++;
    else if (!q && ch === ")") depth--;
    if (ch === "," && depth === 0 && !q) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}
const inValues = (list: string) => splitTop(list.replace(/^\(|\)$/g, "")).map((v) => v.replace(/^"|"$/g, ""));

/** one condition `path.op.value` (or `path.not.op.value`), or a logic tree `and(...)` / `or(...)` / `not.and(...)` */
function test(row: Row, cond: string): boolean {
  const logic = /^(not\.)?(and|or)\((.*)\)$/.exec(cond);
  if (logic) {
    const parts = splitTop(logic[3]);
    const r = logic[2] === "and" ? parts.every((p) => test(row, p)) : parts.some((p) => test(row, p));
    return logic[1] ? !r : r;
  }
  const dot = cond.indexOf(".");
  return filter(row, cond.slice(0, dot), cond.slice(dot + 1));
}
/** a filter param: `col=op.value` (op may be `not.<op>`) */
function filter(row: Row, path: string, opv: string): boolean {
  if (opv.startsWith("not.")) return !filter(row, path, opv.slice(4));
  const dot = opv.indexOf(".");
  const op = opv.slice(0, dot);
  const val = opv.slice(dot + 1);
  const v = pathValue(row, path);
  switch (op) {
    case "eq": return same(v, val);
    case "neq": return v !== NULL && !same(v, val);
    case "gt": return v !== NULL && cmp(v, val) > 0;
    case "gte": return v !== NULL && cmp(v, val) >= 0;
    case "lt": return v !== NULL && cmp(v, val) < 0;
    case "lte": return v !== NULL && cmp(v, val) <= 0;
    case "is":
      if (val === "null") return v === NULL;
      if (val === "true") return v === true;
      if (val === "false") return v === false;
      throw new Error(`fakePostgrest: is.${val}`);
    case "in": return v !== NULL && inValues(val).some((x) => same(v, x));
    default: throw new Error(`fakePostgrest: the operator ${op} (${path})`);
  }
}

/** the select list → [output key, path][] ("*" = every column) */
function columnsOf(select: string | null): [string, string][] | null {
  if (!select || select === "*") return null;
  return splitTop(select).map((item) => {
    const s = item.trim();
    const c = s.indexOf(":");
    const path = c >= 0 && !s.slice(0, c).includes("->") ? s.slice(c + 1) : s;
    const key = c >= 0 && !s.slice(0, c).includes("->") ? s.slice(0, c) : path.split(/->>?/).at(-1)!;
    return [key, path];
  });
}
const project = (row: Row, cols: [string, string][] | null): Row =>
  cols ? Object.fromEntries(cols.map(([k, p]) => { const v = pathValue(row, p); return [k, v === NULL ? null : v]; })) : { ...row };

/** a GET's rows (filters, order, limit, select) */
export function readRows(tables: Tables, table: string, params: URLSearchParams): Row[] {
  let rows = [...(tables[table] ?? [])];
  let order: string | null = null;
  let limit = Infinity;
  let offset = 0;
  for (const [k, v] of params.entries()) {
    if (k === "select") continue;
    if (k === "order") order = v;
    else if (k === "limit") limit = Number(v);
    else if (k === "offset") offset = Number(v);
    else if (k === "or" || k === "and") rows = rows.filter((r) => test(r, `${k}${v}`));
    else rows = rows.filter((r) => filter(r, k, v));
  }
  if (order) {
    const keys = order.split(",").map((o) => {
      const [col, dir, nulls] = o.split(".");
      return { col, desc: dir === "desc", nullsFirst: nulls ? nulls === "nullsfirst" : dir === "desc" };
    });
    rows.sort((a, b) => {
      for (const k of keys) {
        const x = pathValue(a, k.col), y = pathValue(b, k.col);
        if (x === NULL || y === NULL) {
          if (x === y) continue;
          return (x === NULL ? -1 : 1) * (k.nullsFirst ? 1 : -1);
        }
        const c = cmp(x, typeof y === "string" ? y : String(y));
        if (c) return k.desc ? -c : c;
      }
      return 0;
    });
  }
  return rows.slice(offset, offset + limit).map((r) => project(r, columnsOf(params.get("select"))));
}

/** the fake fetch: GET / POST (insert) on /rest/v1/<table>, POST /rest/v1/rpc/<fn> through `rpc` */
export function fakeFetch(tables: Tables, rpc: Record<string, RpcHandler>, log: { method: string; path: string; query: string; body?: unknown }[] = []): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const method = (init?.method ?? "GET").toUpperCase();
    const path = u.pathname.replace(/^\/rest\/v1\//, "");
    const body = typeof init?.body === "string" && init.body ? JSON.parse(init.body) : undefined;
    log.push({ method, path, query: decodeURIComponent(u.search), body });
    const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
    const one = (new Headers(init?.headers).get("accept") ?? "").includes("vnd.pgrst.object");
    try {
      if (path.startsWith("rpc/")) {
        const h = rpc[path.slice(4)];
        if (!h) return json({ code: "PGRST202", message: `Could not find the function public.${path.slice(4)} in the schema cache`, details: null, hint: null }, 404);
        const r = await h(body ?? {});
        return json(r.json, r.status ?? 200);
      }
      if (method === "POST") {
        const list = (Array.isArray(body) ? body : [body]) as Row[];
        (tables[path] ??= []).push(...list.map((r) => ({ ...r })));
        const out = list.map((r) => project(r, columnsOf(u.searchParams.get("select"))));
        return json(one ? out[0] : out, 201);
      }
      if (method !== "GET") throw new Error(`fakePostgrest: ${method}`);
      const rows = readRows(tables, path, u.searchParams);
      if (one) return rows.length === 1 ? json(rows[0]) : json({ code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: null, hint: null }, 406);
      return json(rows);
    } catch (e) {
      return json({ code: "XX000", message: e instanceof Error ? e.message : String(e), details: null, hint: null }, 500);
    }
  }) as typeof fetch;
}
