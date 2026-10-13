// A small in-memory stand-in for the supabase-js query builder, as far as src/lib/reviews/store.ts uses it (Hairline A1,
// 2026-10-12): select / insert / update / delete with eq · in · lt · contains · order · limit · maybeSingle, the unique
// (user_id, kind, number) index (23505) and a fail switch. Shared by scripts/reviews-golden.mts and mcp-reviews-golden.mts.
type Row = Record<string, unknown>;
type Filter = (r: Row) => boolean;

export class FakeDb {
  tables: Record<string, Row[]> = { reviews: [], characters: [], workflows: [] };
  writes: { table: string; op: string; patch?: Row }[] = [];
  seq = 0;
  /** make the next N writes of `table` lose their race (the update matches nothing) */
  loseNext = 0;
  from(table: string) {
    return new Query(this, table);
  }
}

class Query implements PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }> {
  private filters: Filter[] = [];
  private op: "select" | "insert" | "update" | "delete" = "select";
  private payload: Row | Row[] | null = null;
  private orderBy: { col: string; asc: boolean } | null = null;
  private lim: number | null = null;
  private single = false;
  private cols: string | null = null;
  constructor(private db: FakeDb, private table: string) {}
  select(cols?: string) {
    if (this.op === "select") this.cols = cols ?? "*";
    return this;
  }
  insert(row: Row | Row[]) {
    this.op = "insert";
    this.payload = row;
    return this;
  }
  update(patch: Row) {
    this.op = "update";
    this.payload = patch;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  eq(col: string, v: unknown) {
    this.filters.push((r) => r[col] === v);
    return this;
  }
  in(col: string, vs: unknown[]) {
    this.filters.push((r) => vs.includes(r[col]));
    return this;
  }
  lt(col: string, v: string) {
    this.filters.push((r) => String(r[col]) < v);
    return this;
  }
  contains(col: string, vs: unknown[]) {
    this.filters.push((r) => Array.isArray(r[col]) && vs.every((x) => (r[col] as unknown[]).includes(x)));
    return this;
  }
  order(col: string, o: { ascending: boolean }) {
    this.orderBy = { col, asc: o.ascending };
    return this;
  }
  limit(n: number) {
    this.lim = n;
    return this;
  }
  maybeSingle() {
    this.single = true;
    return this;
  }
  private rows() {
    return (this.db.tables[this.table] ??= []);
  }
  private run(): { data: unknown; error: { message: string; code?: string } | null } {
    const all = this.rows();
    const match = all.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "insert") {
      const list = Array.isArray(this.payload) ? this.payload : [this.payload!];
      const out: Row[] = [];
      for (const p of list) {
        const row: Row = { id: p.id ?? `00000000-0000-4000-8000-${String(++this.db.seq).padStart(12, "0")}`, ...structuredClone(p) };
        if (this.table === "reviews" && all.some((r) => r.user_id === row.user_id && r.kind === row.kind && r.number === row.number)) {
          return { data: null, error: { message: "duplicate key value violates unique constraint", code: "23505" } };
        }
        all.push(row);
        out.push(structuredClone(row));
      }
      this.db.writes.push({ table: this.table, op: "insert" });
      return { data: out, error: null };
    }
    if (this.op === "update") {
      if (this.db.loseNext > 0) {
        this.db.loseNext--;
        return { data: [], error: null };
      }
      for (const r of match) Object.assign(r, structuredClone(this.payload));
      this.db.writes.push({ table: this.table, op: "update", patch: this.payload as Row });
      return { data: match.map((r) => structuredClone(r)), error: null };
    }
    if (this.op === "delete") {
      this.db.tables[this.table] = all.filter((r) => !match.includes(r));
      return { data: null, error: null };
    }
    let out = match.map((r) => structuredClone(r));
    if (this.orderBy) {
      const { col, asc } = this.orderBy;
      out.sort((a, b) => (a[col]! < b[col]! ? -1 : a[col]! > b[col]! ? 1 : 0) * (asc ? 1 : -1));
    }
    if (this.lim != null) out = out.slice(0, this.lim);
    if (this.single) return { data: out[0] ?? null, error: null };
    return { data: out, error: null };
  }
  then<A, B>(ok?: ((v: { data: unknown; error: { message: string; code?: string } | null }) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve().then(() => this.run()).then(ok, bad);
  }
}
