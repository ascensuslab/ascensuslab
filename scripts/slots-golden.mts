// Slots golden (SL1, 2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-SL1-data.md; docs/CHARACTERS_BULK_WAN.md "Slots
// (SL1)") — offline, free, NO network: any fetch throws; the database is an in-memory fake of the parts of supabase-js the
// writers use, with phase-cf's rules (the slot check 1–18, the slot→role / for_use check, the partial unique indexes
// character_assets_one_default and character_assets_one_slot → 23505, the column missing before phase-cf → 42703 / PGRST204 in
// Postgres' / PostgREST's words) and a hook that lets another writer act in between (the races).
//   K  the constants (src/lib/characterSlots.ts): the 18 numbers and names, the families, the rows cover every slot once, the
//      role rule (01 face ★, 08 body ★, else extra), isSlot / slotDef / slotTitle, the turn's five, the templates (the three
//      since TP1, 2026-11-13 — the K check's TP1 REPIN)
//   N  the file-name rule: 01.png · 1.jpg · 07-half.webp → their slot; 19.png · 100.png · 1a.png · IMG_2041.jpg → none; a path;
//      two files with the same number (both name 01 — the second lands in Extras as "Face front 2", W)
//   L  the label rule (nextSlotLabel): the name, "{name} 2", "… 3", case and spaces aside, a freed name
//   W  addCharacterAsset with a slot: the kind / ★ / label / use derived; 01 / 08 take their kind's ★ from an old picture; a filled
//      slot → Extras "{name} 2", "… 3"; replace → the new one in the slot, the old ROW gone; a lost race → Extras under the next
//      label (and a racing ★ is never touched); the refusals in words, nothing written; the copy; 01 / 08 keep their ★ from a
//      picture of no slot (add + update)
//   U  updateCharacterAsset: Put in a slot (empty: it moves in · filled: the two swap, CHANGES §3's "Left profile 2" example · 01's
//      ★ passes with it), Move to Extras (the label rule; 01 leaves the face ★ empty), slot to slot / a move with more refused, a
//      slot's ★ / use / name refused (the same values pass), the copy set / refused / cleared, a race on a swap (once more, then
//      refused 409)
//   D  deleteCharacterAsset: a slotted picture passes no ★ on; a picture of no slot still promotes (EX1)
//   M  before phase-cf: a slot / a copy → 409 in words, nothing written; every plain write as before; the reads go again without
//      the columns; the probe (slotsApplied) false, then true; charactersDbError's mapping (and never another table's slot)
//   R  the reads after phase-cf: slot + nobg_url on every picture, her height / turn / templates (bad shapes → null); slotOfAsset
//   V  the review (2026-11-11): the copy read from its file (a PNG); replace / swap / Put in / Move to Extras on a picture moved
//      by someone else in between leave it where it went; adds for one slot at once never share a label; a picture that leaves
//      its slot goes to the end of her extras
//   I  (INT1, 2026-11-11 — SL1's review, its last point) the add's answer keeps added_by on every path: 01 / 08 crowned, a
//      replace (placeInSlot), a picture relabelled by settleLabel — those writes ask no added_by, so the fake answers only the
//      columns asked here (as PostgREST does)
//   P  (INT1 repair — the INT1 review's finding 2) a replace that names a picture replaces only it: another holding the slot by
//      then is never deleted (the new picture stays in Extras); the holder named → replaced; an empty slot → it goes in; the route
//      and the page's wiring
//   S  the SQL (house shape, idempotent, the checks, the index) + its rollback; the routes' wiring
//   npx tsx scripts/slots-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
delete process.env.CLOUDFLARE_R2_PUBLIC_URL;
globalThis.fetch = (async (input: unknown) => {
  throw new Error(`the golden tried the network: ${String(input).slice(0, 80)}`);
}) as typeof fetch;

const { readFileSync } = await import("node:fs");
const K = await import("@/lib/characterSlots");
const C = await import("@/lib/characters");
const CS = await import("@/lib/charactersServer");
const { isTrashOf } = await import("@/lib/trash/store");
const { storageBase } = await import("@/lib/brand");
// the copy's pre-flight (copyPictureError) reads its file's header — a stand-in (the network is blocked): the extension gives the
// format (.png PNG, .jpg JPEG, .webp WebP), always 700 × 1100 (a trimmed copy: never the original's size); "unreadable" in the name
// = a failed read, "garbage" = no picture
const { setPictureProbe } = await import("@/lib/picturePreflight");
setPictureProbe(async (u) => {
  if (/unreadable/.test(u)) throw new Error("HTTP 503");
  if (/garbage/.test(u)) return { format: null, width: null, height: null };
  return { format: /\.png$/.test(u) ? "png" : /\.jpe?g$/.test(u) ? "jpeg" : /\.webp$/.test(u) ? "webp" : null, width: 700, height: 1100 };
});

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let pass = 0;
const fails: string[] = [];
const show = (d: unknown) => String(typeof d === "string" ? d : JSON.stringify(d)).slice(0, 500);
function check(name: string, ok: boolean, detail: unknown = ""): void {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ` — ${show(detail)}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? ` — ${show(detail)}` : ""}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function section(t: string) {
  console.log(`\n· ${t}`);
}

// ── the fake database ────────────────────────────────────────────────────────────────────────────
type Row = Obj;
let seq = 0;
const PHASE_CF = ["character_assets.slot", "character_assets.nobg_url", "characters.height_cm", "characters.turn", "characters.templates"];
class FakeDb {
  tables: Record<string, Row[]> = { characters: [], character_assets: [] };
  /** "table.column" the database does not have yet (phase-cf's before it runs) */
  missing = new Set<string>();
  writes = 0;
  /** another writer acting just before a write of ours (a race); return nothing */
  before: ((op: string, table: string, payload: Row) => void) | null = null;
  /** INT1: answer only the columns a statement asks (PostgREST's way) — off by default (the older sections read whole rows) */
  project = false;
  from(table: string) {
    return new FakeQuery(this, table);
  }
  /** what the Trash took (trash_delete's rows, as the function keeps them in trash_items) */
  trashed: { kind: string; table: string; rows: Row[] }[] = [];
  /** the Trash's two functions (supabase/2026-11-25-trash.sql + 2026-12-05: TR1 — replacedOut sends a replaced slot's
   *  row there since 66c5fbbb). trash_delete: the rows of `p_table` with an id in `p_ids` and `p_user`'s, deleted BY ID
   *  AND USER ONLY (no other condition, as the SQL does), answered as they were, kept as one trash_items row (its first
   *  row's id also under the key trashRowOf filters by — the fake's eq reads plain keys); a table the Trash does not take
   *  → an error, as the SQL raises. trash_restore: that row's rows put back as they were (a clash → skipped), the row gone. */
  rpc(fn: string, args: Row) {
    const run = () => (fn === "trash_delete" ? this.trashDelete(args) : fn === "trash_restore" ? this.trashRestore(args) : { data: null, error: { code: "PGRST202", message: `Could not find the function public.${fn}` } });
    return { then: <A, B>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) =>
      new Promise<{ data: unknown; error: unknown }>((res) => setImmediate(() => res(run()))).then(ok, no) };
  }
  private async trashRestore(a: Row): Promise<{ data: unknown; error: unknown }> {
    const box = (this.tables.trash_items ??= []);
    const row = box.find((r) => r.id === a.p_id && r.user_id === a.p_user);
    if (!row) return { data: null, error: null };
    let restored = 0;
    let skipped = 0;
    for (const g of (row.payload as { tables: { t: string; rows: Row[] }[] }).tables) {
      for (const r of g.rows) {
        if ((this.tables[g.t] ?? []).some((x) => x.id === r.id)) { skipped++; continue; }
        const { error } = await this.from(g.t).insert(clone(r));
        if (error) skipped++;
        else restored++;
      }
    }
    this.tables.trash_items = box.filter((r) => r !== row);
    return { data: { restored, skipped, kind: row.kind, left: 0 }, error: null };
  }
  private trashDelete(a: Row): { data: unknown; error: unknown } {
    const table = String(a.p_table);
    if (!["wardrobe_items", "characters", "character_assets", "saved_folders", "saved_items"].includes(table)) return { data: null, error: { code: "P0001", message: `trash: ${table} is not a table the Trash takes` } };
    if (this.before) this.before("delete", table, { ids: a.p_ids });
    const ids = (a.p_ids as string[]) ?? [];
    const t = (this.tables[table] ??= []);
    const hit = t.filter((r) => ids.includes(String(r.id)) && r.user_id === a.p_user);
    if (!hit.length) return { data: [], error: null };
    this.tables[table] = t.filter((r) => !hit.includes(r));
    this.writes++;
    this.trashed.push({ kind: String(a.p_kind), table, rows: hit.map(clone) });
    (this.tables.trash_items ??= []).push({
      id: `d0000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`, user_id: a.p_user, kind: String(a.p_kind), deleted_at: new Date(Date.UTC(2026, 10, 11, 11, 0, seq)).toISOString(),
      payload: { v: 1, tables: [{ t: table, rows: hit.map(clone) }], nulls: [] }, "payload->tables->0->rows->0->>id": String(hit[0].id),
    });
    return { data: hit.map(clone), error: null };
  }
  snapshot(): string {
    return JSON.stringify(this.tables);
  }
  /** a row written by "another writer" (the race hook), outside the fake query */
  sneak(row: Row) {
    this.tables.character_assets.push({ id: `f0000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`, created_at: new Date(Date.UTC(2026, 10, 11, 9, 0, seq)).toISOString(), for_use: "any", label: null, slot: null, nobg_url: null, ...row });
  }
}
const clone = <T,>(r: T): T => JSON.parse(JSON.stringify(r)) as T;
const SLOT_ROLE = (n: number) => (n === 1 ? "face" : n === 8 ? "body" : "extra");
class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
  private op: "select" | "insert" | "update" | "delete" = "select";
  private filters: ((r: Row) => boolean)[] = [];
  private filterCols: string[] = [];
  private payload: Row = {};
  private want: "many" | "single" | "maybe" = "many";
  private ord: { col: string; asc: boolean }[] = [];
  private lim = Infinity;
  private from0 = 0;
  private cols = "";
  constructor(private db: FakeDb, private table: string) {}
  select(cols?: string) { this.cols = cols ?? ""; return this; }
  eq(c: string, v: unknown) { this.filterCols.push(c); this.filters.push((r) => r[c] === v); return this; }
  neq(c: string, v: unknown) { this.filterCols.push(c); this.filters.push((r) => r[c] !== v); return this; }
  is(c: string, v: unknown) { this.filterCols.push(c); this.filters.push((r) => (r[c] ?? null) === v); return this; }
  in(c: string, vs: unknown[]) { this.filterCols.push(c); this.filters.push((r) => vs.includes(r[c])); return this; }
  order(col: string, o?: { ascending?: boolean }) { this.ord.push({ col, asc: o?.ascending !== false }); return this; }
  limit(n: number) { this.lim = n; return this; }
  range(a: number, b: number) { this.from0 = a; this.lim = b - a + 1; return this; }
  single() { this.want = "single"; return this; }
  maybeSingle() { this.want = "maybe"; return this; }
  insert(row: Row) { this.op = "insert"; this.payload = row; return this; }
  update(patch: Row) { this.op = "update"; this.payload = patch; return this; }
  delete() { this.op = "delete"; return this; }
  then<A, B>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return new Promise<{ data: unknown; error: unknown }>((res) => setImmediate(() => res(this.run()))).then(ok, no);
  }
  private shape(all: Row[]): { data: unknown; error: unknown } {
    const keep = this.db.project && this.cols.trim() && !this.cols.includes("*") ? this.cols.split(",").map((c) => c.trim()).filter(Boolean) : null;
    const rows = keep ? all.map((r) => Object.fromEntries(keep.filter((k) => k in r).map((k) => [k, r[k]]))) : all;
    if (this.want === "many") return { data: rows, error: null };
    if (this.want === "single" && rows.length !== 1) return { data: null, error: { message: `${rows.length} rows` } };
    return { data: rows[0] ?? null, error: null };
  }
  /** phase-cf's rules over the table as it would be after the write → the error Postgres answers, else null */
  private rules(rows: Row[]): { code: string; message: string } | null {
    if (this.table !== "character_assets") return null;
    for (const r of rows) {
      const s = r.slot ?? null;
      if (s !== null && !(typeof s === "number" && s >= 1 && s <= 18)) return { code: "23514", message: 'new row for relation "character_assets" violates check constraint "character_assets_slot_check"' };
      if (s !== null && ((r.for_use ?? "any") !== "any" || r.role !== SLOT_ROLE(s as number))) {
        return { code: "23514", message: 'new row for relation "character_assets" violates check constraint "character_assets_slot_role_check"' };
      }
    }
    const stars = new Set<string>();
    const slots = new Set<string>();
    for (const r of rows) {
      if (r.is_default === true) {
        const k = `${r.character_id}|${r.role}`;
        if (stars.has(k)) return { code: "23505", message: 'duplicate key value violates unique constraint "character_assets_one_default"' };
        stars.add(k);
      }
      if ((r.slot ?? null) !== null) {
        const k = `${r.character_id}|${r.slot}`;
        if (slots.has(k)) return { code: "23505", message: 'duplicate key value violates unique constraint "character_assets_one_slot"' };
        slots.add(k);
      }
    }
    return null;
  }
  private run(): { data: unknown; error: unknown } {
    // the columns this statement names that the database does not have: a select / filter → 42703, a write's payload → PGRST204
    const named = [...this.cols.split(",").map((c) => c.trim()).filter(Boolean), ...this.filterCols];
    const gone = named.find((c) => this.db.missing.has(`${this.table}.${c}`));
    if (gone) return { data: null, error: { code: "42703", message: `column ${this.table}.${gone} does not exist`, details: null, hint: null } };
    if (this.op === "insert" || this.op === "update") {
      const absent = Object.keys(this.payload).find((c) => this.db.missing.has(`${this.table}.${c}`));
      if (absent) return { data: null, error: { code: "PGRST204", message: `Could not find the '${absent}' column of '${this.table}' in the schema cache`, details: null, hint: null } };
    }
    if (this.op !== "select" && this.db.before) this.db.before(this.op, this.table, this.payload);
    const t = (this.db.tables[this.table] ??= []);
    const cfHere = this.table === "character_assets" && !this.db.missing.has("character_assets.slot");
    if (this.op === "insert") {
      const row: Row = {
        id: `e0000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`, created_at: new Date(Date.UTC(2026, 10, 11, 10, 0, seq)).toISOString(),
        ...(this.table === "character_assets" ? { for_use: "any", label: null, ...(cfHere ? { slot: null, nobg_url: null } : {}) } : {}),
        ...clone(this.payload),
      };
      const bad = this.rules([...t, row]);
      if (bad) return { data: null, error: bad };
      t.push(row);
      this.db.writes++;
      return this.shape([clone(row)]);
    }
    const hit = t.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "update") {
      const after = t.map((r) => (hit.includes(r) ? { ...r, ...clone(this.payload) } : r));
      const bad = this.rules(after);
      if (bad) return { data: null, error: bad };
      for (const r of hit) Object.assign(r, clone(this.payload));
      if (hit.length) this.db.writes++;
      return this.shape(hit.map(clone));
    }
    if (this.op === "delete") {
      this.db.tables[this.table] = t.filter((r) => !hit.includes(r));
      if (hit.length) this.db.writes++;
      return this.shape(hit.map(clone));
    }
    let out = hit.map(clone);
    for (const { col, asc } of [...this.ord].reverse()) out.sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (asc ? 1 : -1));
    out = out.slice(this.from0, this.from0 + this.lim);
    return this.shape(out);
  }
}

// ── the fixture ──────────────────────────────────────────────────────────────────────────────────
const S = storageBase();
const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ANNA = "c0000000-0000-4000-8000-0000000000a1";
const BEA = "c0000000-0000-4000-8000-0000000000b2";
const THEIRS = "c0000000-0000-4000-8000-0000000000f9";
const aid = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [OF, OB, OX] = [1, 2, 3].map(aid);
const ref = (cid: string, f: string, user = UID) => `${S}/characters/${user}/${cid}/refs/${f}`;
function fixture(cf = true): FakeDb {
  const db = new FakeDb();
  if (!cf) for (const c of PHASE_CF) db.missing.add(c);
  const ch = (id: string, name: string, user = UID): Row => ({
    id, user_id: user, name, gender: "woman", template_id: null, notes: "", extra: "", settings: {}, default_outfit_id: null, avatar_url: null,
    agency_names: [], created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z", ...(cf ? { height_cm: null, turn: null, templates: null } : {}),
  });
  db.tables.characters.push(ch(ANNA, "Anna"), ch(BEA, "Bea"), ch(THEIRS, "Theirs", OTHER));
  const as = (id: string, role: string, file: string, isDefault: boolean, sort: number, over: Row = {}): Row => ({
    id, character_id: ANNA, user_id: UID, role, url: ref(ANNA, file), name: file, width: 900, height: 1200, is_default: isDefault, sort,
    created_at: `2026-11-0${sort + 1}T00:00:00Z`, for_use: "any", label: null, ...(cf ? { slot: null, nobg_url: null } : {}), ...over,
  });
  // her pictures from before the slots: a tagged face ★, a body ★, an extra
  db.tables.character_assets.push(
    as(OF, "face", "old-face.jpg", true, 0, { for_use: "alibaba/wan-3.0-prime" }),
    as(OB, "body", "old-body.jpg", true, 0),
    as(OX, "extra", "tattoo.jpg", false, 0, { label: "Tattoo", for_use: "qwen21-bfs" }),
  );
  return db;
}
const rowOf = (db: FakeDb, id: unknown) => db.tables.character_assets.find((r) => r.id === id) as Any;
const inSlot = (db: FakeDb, cid: string, n: number) => db.tables.character_assets.find((r) => r.character_id === cid && r.slot === n) as Any;
const stars = (db: FakeDb, cid: string, role: string) => db.tables.character_assets.filter((r) => r.character_id === cid && r.role === role && r.is_default === true).map((r) => r.id);
const add = (db: FakeDb, over: Obj) =>
  CS.addCharacterAsset(db as Any, UID, { characterId: ANNA, role: "extra", url: ref(ANNA, `p${++seq}.png`), name: null, width: 1024, height: 1536, makeDefault: false, ...over } as Any);
const slotAdd = (db: FakeDb, slot: number, over: Obj = {}) => add(db, { role: K.slotRole(slot), slot, ...over });
const update = (db: FakeDb, id: string, change: Obj) => CS.updateCharacterAsset(db as Any, UID, id, change as Any);
async function refusal(p: Promise<unknown>): Promise<{ message: string; status?: number } | null> {
  try {
    await p;
    return null;
  } catch (e) {
    return e instanceof CS.AssetRefusal ? { message: e.message, status: e.status } : { message: `THROWN ${String(e)}` };
  }
}

// ── K. the constants ─────────────────────────────────────────────────────────────────────────────
section("K the constants (src/lib/characterSlots.ts)");
{
  const NAMES = ["Face front", "Left profile", "Right profile", "Face from above", "Face from below", "Bust-up", "Half body", "Body front", "Body left side",
    "Body right side", "Body back", "Relaxed, hand on hip", "Relaxed, looking aside", "Soft smile", "Eyes to the left", "Eyes to the right", "Eyes down", "Looking up and away"];
  check("K the 18 slots: n 1–18 in order, nn two digits, the names exactly as CHANGES §1", K.SLOT_COUNT === 18 && K.SLOTS.length === 18 &&
    K.SLOTS.every((s, i) => s.n === i + 1 && s.nn === String(i + 1).padStart(2, "0")) && eq(K.SLOTS.map((s) => s.name), NAMES), K.SLOTS.map((s) => [s.nn, s.name]));
  check("K the families: 01–05 face, 06–13 body, 14–18 expression", eq(K.SLOTS.map((s) => s.family[0]).join(""), "fffffbbbbbbbbeeeee"), K.SLOTS.map((s) => s.family));
  const once = (list: readonly number[]) => list.length === 18 && eq([...list].sort((a, b) => a - b), Array.from({ length: 18 }, (_, i) => i + 1));
  const d = K.SLOT_ROWS_DESKTOP;
  check("K the rows: the desktop sheet (heads · expressions · floor), the phone's 5 · 5 · 4 · 4 and the pickers' page order each hold every slot once",
    once([...d.heads, ...d.expressions, ...d.floor]) && once(K.SLOT_ROWS_PHONE.flat()) && eq(K.SLOT_ROWS_PHONE.map((r) => r.length), [5, 5, 4, 4]) && once(K.SLOT_PAGE_ORDER) &&
      eq(K.SLOT_PAGE_ORDER, [3, 4, 1, 5, 2, 6, 7, 10, 8, 9, 11, 12, 13, 16, 17, 14, 18, 15]));
  check("K the role rule (M1): 01 → face, 08 → body, every other slot → extra; the ★ only in 01 and 08; FACE_SLOT 1, BODY_SLOT 8",
    K.SLOTS.every((s) => K.slotRole(s.n) === SLOT_ROLE(s.n)) && K.SLOTS.filter((s) => K.slotIsDefault(s.n)).map((s) => s.n).join() === "1,8" && K.FACE_SLOT === 1 && K.BODY_SLOT === 8);
  check("K isSlot: 1 and 18 yes; 0, 19, 1.5, \"1\", null, NaN no · slotDef(0 / 19) null · slotTitle(4) \"04 · Face from above\", slotTitle(99) \"\"",
    K.isSlot(1) && K.isSlot(18) && ![0, 19, 1.5, "1", null, NaN].some((v) => K.isSlot(v)) && K.slotDef(0) === null && K.slotDef(19) === null &&
      K.slotTitle(4) === "04 · Face from above" && K.slotTitle(99) === "");
  // TP1 REPIN (2026-11-13 — opus5-changes/2026-11-13-three-templates/BRIEF.md; Daniel: "now remove all other templates and just add
  // these 3"): was "the eight templates (Everything = 01–18)" — face · angles · expressions · body · poses · upper-body · character ·
  // everything. Now the three, new keys on purpose (none of the eight reused), each with its default ratio (width / height).
  check("K TP1 REPIN the turn's five slots 01 08 09 10 11; the three templates bodies (08 09 11, 1.2) · face-front (01, 0.77) · faces (14 02 03, 0.8), no old key reused",
    eq(K.TURN_SLOTS, [1, 8, 9, 10, 11]) &&
      eq(K.SLOT_TEMPLATES.map((t) => [t.key, t.name, t.slots, t.ar]), [["bodies", "Bodies", [8, 9, 11], 1.2], ["face-front", "Face", [1], 0.77], ["faces", "Faces", [14, 2, 3], 0.8]]) &&
      !K.SLOT_TEMPLATES.some((t) => ["face", "angles", "expressions", "body", "poses", "upper-body", "character", "everything"].includes(t.key)),
    K.SLOT_TEMPLATES);
}

// ── N. the file-name rule ────────────────────────────────────────────────────────────────────────
section("N the file-name rule (CHANGES §5)");
{
  const cases: [string, number | null][] = [
    ["01.png", 1], ["1.jpg", 1], ["07-half.webp", 7], ["18.png", 18], ["19.png", null], ["100.png", null], ["1a.png", null], ["IMG_2041.jpg", null],
    ["refs/anna/03.png", 3], ["C:\\pics\\05 front.jpg", 5], ["00.png", null], ["", null],
  ];
  const got = cases.map(([f]) => K.slotOfFileName(f));
  check("N 01.png · 1.jpg · 07-half.webp · 18.png → their slot; 19.png · 100.png · 1a.png · IMG_2041.jpg · 00.png → none; a path's file name decides",
    eq(got, cases.map(([, n]) => n)), cases.map(([f], i) => [f, got[i]]));
  check("N two files with the same number (01.png, 1.jpg) both name slot 01 — the second lands in Extras as \"Face front 2\" (W below)",
    K.slotOfFileName("01.png") === 1 && K.slotOfFileName("1.jpg") === 1 && K.nextSlotLabel(K.slotDef(1)!.name, ["Face front"]) === "Face front 2");
}

// ── L. the label rule ────────────────────────────────────────────────────────────────────────────
section("L the label rule (nextSlotLabel)");
check("L the name when free · \"{name} 2\" when held · \"… 3\" when both are (case and spaces aside) · the name again when only \"… 2\" is held",
  K.nextSlotLabel("Face front", []) === "Face front" && K.nextSlotLabel("Face front", ["Face front"]) === "Face front 2" &&
    K.nextSlotLabel("Face front", ["face front", "FACE FRONT 2"]) === "Face front 3" && K.nextSlotLabel("Face front", ["  Face front  "]) === "Face front 2" &&
    K.nextSlotLabel("Face front", ["Face front 2"]) === "Face front");

// ── W. adds with a slot ──────────────────────────────────────────────────────────────────────────
section("W addCharacterAsset with a slot");
{
  const db = fixture();
  const a4: Any = await slotAdd(db, 4);
  check("W an empty slot (04): role extra, the slot's name as its label, use any, no ★; placed \"slot\"; the answer carries slot + nobg_url",
    a4.ok && a4.placed === "slot" && a4.asset.slot === 4 && a4.asset.role === "extra" && a4.asset.label === "Face from above" && a4.asset.for_use === "any" &&
      a4.asset.is_default === false && a4.asset.nobg_url === null && !("replaced" in a4), a4);
  const a1: Any = await slotAdd(db, 1);
  check("W 01: role face WITH the ★, labelled \"Face front\"; the old tagged face ★ lost it — one face ★, 01's",
    a1.ok && a1.asset.slot === 1 && a1.asset.role === "face" && a1.asset.is_default === true && a1.asset.label === "Face front" &&
      eq(stars(db, ANNA, "face"), [a1.asset.id]) && rowOf(db, OF).is_default === false, { a1, stars: stars(db, ANNA, "face") });
  const a8: Any = await slotAdd(db, 8);
  check("W 08: role body with the ★; the old body ★ lost it", a8.ok && a8.asset.role === "body" && a8.asset.is_default === true && eq(stars(db, ANNA, "body"), [a8.asset.id]) && rowOf(db, OB).is_default === false, a8);
  const f2: Any = await slotAdd(db, 1);
  const f3: Any = await slotAdd(db, 1);
  check("W a filled slot (01), no replace: Extras as \"Face front 2\", then \"Face front 3\" — role extra, no slot, no ★, use any; 01 untouched (still the ★)",
    f2.ok && f2.placed === "extras" && f2.asset.slot === null && f2.asset.role === "extra" && f2.asset.label === "Face front 2" && f2.asset.is_default === false &&
      f3.ok && f3.asset.label === "Face front 3" && inSlot(db, ANNA, 1)?.id === a1.asset.id && rowOf(db, a1.asset.id).is_default === true, { f2, f3 });
  const before = db.tables.character_assets.length;
  const r1: Any = await slotAdd(db, 1, { replace: true });
  check("W replace on 01: the new picture takes 01 with the ★ (\"Face front\", role face); the old 01's ROW is gone (`replaced` = its id); one face ★; nothing else moved",
    r1.ok && r1.placed === "slot" && r1.replaced === a1.asset.id && r1.asset.slot === 1 && r1.asset.is_default === true && r1.asset.label === "Face front" &&
      !rowOf(db, a1.asset.id) && inSlot(db, ANNA, 1)?.id === r1.asset.id && eq(stars(db, ANNA, "face"), [r1.asset.id]) && db.tables.character_assets.length === before &&
      rowOf(db, f2.asset.id)?.label === "Face front 2", { r1, n: db.tables.character_assets.length - before });
  const binned = (db.tables.trash_items ?? []).filter((t) => (t.payload as Any)?.tables?.[0]?.rows?.[0]?.id === a1.asset.id);
  check("W … the old 01's row is in the Trash (restorable there, TR1): one character_picture item holding it as it was (slot 01, the ★)",
    binned.length === 1 && binned[0].kind === "character_picture" && (binned[0].payload as Any).tables[0].t === "character_assets" &&
      (binned[0].payload as Any).tables[0].rows[0].slot === 1 && (binned[0].payload as Any).tables[0].rows[0].is_default === true, binned);
  const r5: Any = await slotAdd(db, 5, { replace: true });
  check("W replace on an EMPTY slot (05): it simply goes in — no `replaced`", r5.ok && r5.placed === "slot" && r5.asset.slot === 5 && !("replaced" in r5), r5);
  // a race for an empty slot: another upload takes 06 just before this insert
  db.before = (op, table, p) => {
    if (op === "insert" && table === "character_assets" && p.slot === 6) {
      db.before = null;
      db.sneak({ character_id: ANNA, user_id: UID, role: "extra", url: ref(ANNA, "winner.png"), name: null, width: 1, height: 1, is_default: false, sort: 9, label: "Bust-up", slot: 6 });
    }
  };
  const lost: Any = await slotAdd(db, 6);
  check("W a lost race for an empty slot (06, 23505 on character_assets_one_slot): to Extras as \"Bust-up 2\"; the winner keeps 06",
    lost.ok && lost.placed === "extras" && lost.asset.slot === null && lost.asset.label === "Bust-up 2" && inSlot(db, ANNA, 6)?.url === ref(ANNA, "winner.png"), lost);
  // the same on a ★ slot: the winner lands before this writer's FIRST write (whatever it is) — its ★ is never touched (the slot is
  // claimed with no ★ first; a writer that unset the face ★ before claiming would strip the winner's)
  const dbB = fixture();
  dbB.sneak({ character_id: BEA, user_id: UID, role: "face", url: ref(BEA, "old.png"), name: null, width: 1, height: 1, is_default: true, sort: 0 }); // her old face ★
  dbB.before = (op, table) => {
    if ((op === "insert" || op === "update") && table === "character_assets") {
      dbB.before = null;
      // the other writer won 01 and crowned it (her old face's ★ passed to it)
      for (const r of dbB.tables.character_assets) if (r.character_id === BEA) r.is_default = false;
      dbB.sneak({ character_id: BEA, user_id: UID, role: "face", url: ref(BEA, "w.png"), name: null, width: 1, height: 1, is_default: true, sort: 1, label: "Face front", slot: 1 });
    }
  };
  const lostStar: Any = await CS.addCharacterAsset(dbB as Any, UID, { characterId: BEA, role: "face", slot: 1, url: ref(BEA, "mine.png"), name: null, width: 1, height: 1, makeDefault: false });
  const winner = inSlot(dbB, BEA, 1);
  check("W a lost race for 01: this one → Extras \"Face front 2\", no ★; the winner keeps 01 AND its ★ (one face ★)",
    lostStar.ok && lostStar.placed === "extras" && lostStar.asset.label === "Face front 2" && lostStar.asset.is_default === false && winner?.is_default === true &&
      eq(stars(dbB, BEA, "face"), [winner?.id]), { lostStar, winner });
  // refusals in words, nothing written
  const snap = db.snapshot();
  const words = await Promise.all([
    add(db, { role: "face", slot: 4 }),
    add(db, { role: "extra", slot: 4, makeDefault: true }),
    add(db, { role: "extra", slot: 4, forUse: "video" }),
    add(db, { role: "extra", slot: 4, label: "Mine" }),
    add(db, { role: "face", replace: true }),
    add(db, { role: "extra", slot: 19 }),
    CS.addCharacterAsset(db as Any, UID, { characterId: THEIRS, role: "extra", slot: 4, url: ref(THEIRS, "x.png", OTHER), name: null, width: 1, height: 1, makeDefault: false }),
    add(db, { role: "extra", slot: 4, url: `${S}/uploads/${UID}/x.png` }),
    add(db, { role: "extra", slot: 4, nobgUrl: `${S}/characters/${UID}/${BEA}/refs/x.png` }),
  ]) as Any[];
  check("W refused in words, nothing written: another kind for the slot · ★ on 04 · a use · a label · replace without a slot · slot 19 · another's character (404) · a url outside her folder · a copy outside it",
    eq(words.map((w) => [w.ok, w.status, w.error]), [
      [false, 400, "The kind follows the slot (04 · Face from above is extra): leave role out."],
      [false, 400, C.SLOT_NO_DEFAULT], [false, 400, C.SLOT_NO_USE], [false, 400, C.SLOT_NO_LABEL],
      [false, 400, CS.SLOT_REPLACE_ALONE], [false, 400, CS.SLOT_NUMBER], [false, 404, "character not found"],
      [false, 400, CS.ASSET_NOT_IN_FOLDER], [false, 400, CS.COPY_NOT_IN_FOLDER],
    ]) && db.snapshot() === snap, words.map((w) => [w.status, w.error]));
  const same: Any = await slotAdd(db, 9, { label: "Body left side", makeDefault: false, forUse: "any" });
  check("W the slot's own values asked (its name, use any, no ★) are not a conflict", same.ok && same.asset.slot === 9 && same.asset.label === "Body left side", same);
  const copy = ref(ANNA, "02-nobg.png");
  const a2: Any = await slotAdd(db, 2, { nobgUrl: copy });
  check("W a copy with the picture (under her folder): stored in nobg_url, in the answer", a2.ok && a2.asset.nobg_url === copy && rowOf(db, a2.asset.id).nobg_url === copy, a2);
  // 01 / 08 hold the ★: a picture of no slot never takes it
  const snap2 = db.snapshot();
  const plainStar: Any = await add(db, { role: "face", makeDefault: true });
  const updStar = await refusal(update(db, OF, { isDefault: true }));
  check("W 01 filled: a face of no slot asked for the ★ (add make_default · update isDefault) → \"Slot 01 holds her main face …\", nothing written",
    plainStar.ok === false && plainStar.error === C.SLOT_HOLDS_STAR.face && updStar?.message === C.SLOT_HOLDS_STAR.face && db.snapshot() === snap2, { plainStar, updStar });
  const plainFace: Any = await add(db, { role: "face" });
  check("W … a face of no slot without the ★ is still added (EX1, a plain picture: no ★ — 01 holds it)", plainFace.ok && plainFace.asset.is_default === false && plainFace.asset.slot === null && !("placed" in plainFace), plainFace);
  const bea: Any = await CS.addCharacterAsset(db as Any, UID, { characterId: BEA, role: "face", url: ref(BEA, "f.png"), name: null, width: 1, height: 1, makeDefault: true });
  check("W with 01 empty a face of no slot takes the ★ as before (EX1)", bea.ok && bea.asset.is_default === true, bea);

  // ── U. updates ──
  section("U updateCharacterAsset: Put in a slot · Move to Extras");
  const u10: Any = await update(db, OX, { slot: 10 });
  check("U Put in an EMPTY slot (10): the extra \"Tattoo\" (tagged qwen21-bfs) moves in — slot 10, label \"Body right side\", use any, no ★",
    u10?.slot === 10 && u10.role === "extra" && u10.label === "Body right side" && u10.for_use === "any" && u10.is_default === false && inSlot(db, ANNA, 10)?.id === OX, u10);
  const lp2: Any = await slotAdd(db, 2);
  check("W (set-up) 02 filled → the next 02 lands in Extras as \"Left profile 2\"", lp2.ok && lp2.asset.label === "Left profile 2", lp2);
  const swap: Any = await update(db, lp2.asset.id, { slot: 2 });
  const was02 = rowOf(db, a2.asset.id);
  check("U Put in a FILLED slot (CHANGES §3: \"Left profile 2\" into 02): the two swap — the mover in 02 as \"Left profile\", the old 02 an extra \"Left profile 2\" (the freed label), no slot",
    swap?.slot === 2 && swap.label === "Left profile" && inSlot(db, ANNA, 2)?.id === lp2.asset.id && was02.slot === null && was02.role === "extra" && was02.label === "Left profile 2",
    { swap, was02 });
  const s01: Any = await update(db, f2.asset.id, { slot: 1 });
  const old01 = rowOf(db, r1.asset.id);
  check("U Put \"Face front 2\" into 01 (filled, the ★): the mover is the face ★ (role face, \"Face front\"); the old 01 an extra \"Face front 2\" with no ★; one face ★",
    s01?.slot === 1 && s01.role === "face" && s01.is_default === true && s01.label === "Face front" && old01.slot === null && old01.role === "extra" && old01.is_default === false &&
      old01.label === "Face front 2" && eq(stars(db, ANNA, "face"), [f2.asset.id]), { s01, old01, stars: stars(db, ANNA, "face") });
  const m4: Any = await update(db, a4.asset.id, { slot: null });
  check("U Move to Extras (04): slot null, role extra, labelled with the slot's name \"Face from above\" (no other picture holds it), no ★; 04 empty",
    m4?.slot === null && m4.role === "extra" && m4.label === "Face from above" && m4.is_default === false && !inSlot(db, ANNA, 4), m4);
  const back4: Any = await update(db, m4.id, { slot: 4 });
  const m4b: Any = await update(db, back4.id, { slot: null });
  const other4: Any = await slotAdd(db, 4);
  const m4c: Any = await update(db, other4.asset.id, { slot: null });
  check("U Move to Extras when an extra already holds the name: \"Face from above 2\"", back4?.slot === 4 && m4b?.label === "Face from above" && m4c?.label === "Face from above 2", { m4b, m4c });
  const m1: Any = await update(db, f2.asset.id, { slot: null });
  check("U Move 01 to Extras: an extra under the slot's name \"Face front\" (free — the others hold \"… 2\" and \"… 3\"), no ★; the face has NO ★ now (the old face stays without one)",
    m1?.slot === null && m1.role === "extra" && m1.is_default === false && m1.label === "Face front" && stars(db, ANNA, "face").length === 0 && rowOf(db, OF).is_default === false, { m1, stars: stars(db, ANNA, "face") });
  const snap3 = db.snapshot();
  const refused = await Promise.all([
    refusal(update(db, lp2.asset.id, { slot: 3 })),
    refusal(update(db, OX, { slot: 3, label: "x" })),
    refusal(update(db, OX, { slot: 0 })),
    refusal(update(db, a2.asset.id, { slot: 5, nobgUrl: null })),
    refusal(update(db, OX, { isDefault: true })),
    refusal(update(db, OX, { forUse: "video" })),
    refusal(update(db, OX, { label: "Tattoo" })),
    refusal(update(db, OX, { label: null })),
    refusal(update(db, OX, { nobgUrl: `${S}/uploads/${UID}/x.png` })),
  ]);
  check("U refused in words, nothing written: slot to slot · a move with more · slot 0 · a move with a copy · a slot's ★ · its use · its name (another, or cleared) · a copy outside her folder",
    eq(refused.map((r) => r?.message), [
      "It is in 02 · Left profile already: move it to Extras first, then put it in 03.", CS.SLOT_MOVE_ALONE, CS.SLOT_NUMBER, CS.SLOT_MOVE_ALONE,
      C.SLOT_NO_DEFAULT, C.SLOT_NO_USE, C.SLOT_NO_LABEL, C.SLOT_NO_LABEL, CS.COPY_NOT_IN_FOLDER,
    ]) && refused.every((r) => r?.status === 400) && db.snapshot() === snap3, refused);
  const keep: Any = await update(db, OX, { label: "Body right side", forUse: "any" });
  const same2: Any = await update(db, lp2.asset.id, { slot: 2 });
  const star1: Any = await update(db, a8.asset.id, { isDefault: true });
  check("U the slot's own values pass (its name, use any; 08's ★ on 08); the same slot again changes nothing",
    keep?.slot === 10 && keep.label === "Body right side" && same2?.slot === 2 && star1?.is_default === true && eq(stars(db, ANNA, "body"), [a8.asset.id]), { keep, same2, star1 });
  const nb = ref(ANNA, "10-nobg.png");
  const c1: Any = await update(db, OX, { nobgUrl: nb });
  const c0: Any = await update(db, OX, { nobgUrl: null });
  check("U the copy: set (under her folder) → nobg_url; null clears it", c1?.nobg_url === nb && c0?.nobg_url === null && rowOf(db, OX).nobg_url === null, { c1, c0 });
  // a race on a swap: after the picture in 07 leaves, another picture takes 07 — once more (swapped too), then in
  const s7: Any = await slotAdd(db, 7);
  const mover: Any = await add(db, { role: "extra", label: "Half body take" });
  let raced = 0;
  db.before = (op, table, p) => {
    if (op === "update" && table === "character_assets" && p.slot === 7 && raced < 1) {
      raced++;
      db.sneak({ character_id: ANNA, user_id: UID, role: "extra", url: ref(ANNA, "sneak7.png"), name: null, width: 1, height: 1, is_default: false, sort: 30, label: "Half body", slot: 7 });
    }
  };
  const won: Any = await update(db, mover.asset.id, { slot: 7 });
  db.before = null;
  const sneaked = db.tables.character_assets.find((r) => r.url === ref(ANNA, "sneak7.png")) as Any;
  check("U a race on a swap (07 filled again between the leave and the move): once more — the newcomer leaves too (an extra), the mover takes 07",
    won?.slot === 7 && inSlot(db, ANNA, 7)?.id === mover.asset.id && rowOf(db, s7.asset.id).slot === null && sneaked?.slot === null && sneaked?.role === "extra", { won, sneaked });
  const mover2: Any = await add(db, { role: "extra", label: "Bust take" });
  db.before = (op, table, p) => {
    if (op === "update" && table === "character_assets" && p.slot === 6 && p.role === "extra" && "is_default" in p && p.is_default === false && p.label === "Bust-up") {
      db.sneak({ character_id: ANNA, user_id: UID, role: "extra", url: ref(ANNA, `again${++seq}.png`), name: null, width: 1, height: 1, is_default: false, sort: 40, label: "Bust-up", slot: 6 });
    }
  };
  const busy = await refusal(update(db, mover2.asset.id, { slot: 6 }));
  db.before = null;
  check("U … filled again on the second try too → refused 409 in words; the mover stays in Extras", busy?.status === 409 && /^06 · Bust-up was filled again while this moved/.test(busy.message) &&
    rowOf(db, mover2.asset.id).slot === null, busy);

  // ── D. deletes ──
  section("D deleteCharacterAsset");
  const d8 = await CS.deleteCharacterAsset(db as Any, UID, a8.asset.id);
  check("D removing 08 (the body ★): promoted null — the old body stays without the ★ (a slot passes nothing on)",
    d8?.promoted === null && d8.gone.slot === 8 && rowOf(db, OB).is_default === false && stars(db, ANNA, "body").length === 0, d8);
  const dbE = fixture();
  dbE.tables.character_assets.push({ ...rowOf(dbE, OF), id: aid(9), is_default: false, sort: 1, url: ref(ANNA, "face2.jpg") });
  const dOld = await CS.deleteCharacterAsset(dbE as Any, UID, OF);
  check("D a ★ face of no slot removed: the next by sort is promoted, as EX1", dOld?.promoted === aid(9) && rowOf(dbE, aid(9)).is_default === true, dOld);
}

// ── M. before phase-cf ───────────────────────────────────────────────────────────────────────────
section("M before phase-cf (the columns missing)");
{
  const db = fixture(false);
  const snap = db.snapshot();
  const m1: Any = await slotAdd(db, 4);
  const m2: Any = await add(db, { role: "extra", label: "Tattoo 2", nobgUrl: ref(ANNA, "n.png") });
  const m3 = await refusal(update(db, OX, { slot: 4 }));
  const m4 = await refusal(update(db, OX, { slot: null }));
  const m5 = await refusal(update(db, OX, { nobgUrl: ref(ANNA, "n.png") }));
  check("M a slot (add · Put in · Move to Extras) or a copy (add · update) → \"the slots migration is not applied yet (supabase/phase-cf-…)\", 409, nothing written",
    C.SLOTS_MIGRATION === "the slots migration is not applied yet (supabase/phase-cf-character-asset-slots.sql)" &&
      m1.ok === false && m1.status === 409 && m1.error === C.SLOTS_MIGRATION && m2.ok === false && m2.status === 409 && m2.error === C.SLOTS_MIGRATION &&
      [m3, m4, m5].every((r) => r?.status === 409 && r.message === C.SLOTS_MIGRATION) && db.snapshot() === snap, { m1, m2, m3, m4, m5 });
  const plain: Any = await add(db, { role: "face", makeDefault: true });
  const row = rowOf(db, plain.asset?.id);
  check("M a plain add as before: a face with make_default takes the ★ (no slot to hold it); no slot / copy key in the answer or the row",
    plain.ok && plain.asset.is_default === true && !("slot" in plain.asset) && !("nobg_url" in plain.asset) && !!row && !("slot" in row) && !("placed" in plain) &&
      rowOf(db, OF).is_default === false, { plain, row });
  const lab: Any = await update(db, OX, { label: "Tattoo v2" });
  const star: Any = await update(db, OF, { isDefault: true });
  check("M a plain update as before (an extra's label; a face's ★ — no slot to hold it)", lab?.label === "Tattoo v2" && !("slot" in lab) && star?.is_default === true, { lab, star });
  const one = await CS.getCharacterForUser(db as Any, UID, ANNA);
  const all = await CS.listCharactersForUser(db as Any, UID);
  check("M the reads go again without the columns: her pictures carry no slot / nobg_url, the character no height_cm / turn / templates",
    !!one && one.assets.face.length === 2 && Object.values(one.assets).flat().every((a) => !("slot" in a) && !("nobg_url" in a)) &&
      !("height_cm" in one) && !("turn" in one) && !("templates" in one) && all.length === 2 && all.every((c) => !("turn" in c)), one);
  const gone = await CS.deleteCharacterAsset(db as Any, UID, OX);
  check("M a delete as before (the slot column asked, refused, asked again without — the refused one deleted nothing)", gone?.gone.id === OX && !rowOf(db, OX) && !("slot" in (gone?.gone ?? {})), gone);
  const t0 = 1_000_000_000_000;
  const p0 = await CS.slotsApplied(db as Any, UID, t0);
  db.missing.clear();
  const p1 = await CS.slotsApplied(db as Any, UID, t0 + 30_000);
  const p2 = await CS.slotsApplied(db as Any, UID, t0 + 61_000);
  for (const c of PHASE_CF) db.missing.add(c);
  const p3 = await CS.slotsApplied(db as Any, UID, t0 + 999_000);
  check("M the probe (slotsApplied — a read, nothing written): false before phase-cf; a \"not yet\" asked again after a minute → true; once true it stays",
    p0 === false && p1 === false && p2 === true && p3 === true && db.tables.character_assets.length === 3, [p0, p1, p2, p3]);
  const shapes = (table: string, col: string) => [
    { code: "42703", message: `column ${table}.${col} does not exist` },
    { code: "42703", message: `column "${col}" of relation "${table}" does not exist` },
    { code: "PGRST204", message: `Could not find the '${col}' column of '${table}' in the schema cache` },
  ];
  const cf = PHASE_CF.flatMap((tc) => shapes(...(tc.split(".") as [string, string]))).map((e) => CS.charactersDbError(e).message);
  check("M charactersDbError: the five phase-cf columns in Postgres' and PostgREST's three wordings → \"run supabase/phase-cf-character-asset-slots.sql\"",
    cf.length === 15 && cf.every((m) => m === "run supabase/phase-cf-character-asset-slots.sql"), cf);
  const others = [
    CS.charactersDbError({ code: "42703", message: "column character_assets.for_use does not exist" }).message,
    CS.charactersDbError({ code: "42703", message: "column character_assets.label does not exist" }).message,
    CS.charactersDbError({ code: "42703", message: "column character_assets.added_by does not exist" }).message,
    CS.charactersDbError({ code: "42703", message: "column bulk_items.slot does not exist" }).message,
    CS.charactersDbError({ code: "42703", message: "column characters.template_id does not exist" }).message,
    CS.charactersDbError({ code: "23505", message: "character_assets.slot" }).message,
  ];
  check("M … and never another's: for_use / label → phase-ar, added_by → phase-cd, another table's slot and characters.template_id → phase-ab's words, a non-missing code its own",
    eq(others, ["run supabase/phase-ar-asset-for-use.sql", "run supabase/phase-ar-asset-for-use.sql", "run supabase/phase-cd-character-assets-added-by.sql",
      "run supabase/phase-ab-characters.sql", "run supabase/phase-ab-characters.sql", "character_assets.slot"]), others);
}

// ── R. the reads after phase-cf ──────────────────────────────────────────────────────────────────
section("R the reads after phase-cf");
{
  const db = fixture();
  const a2: Any = await slotAdd(db, 2, { nobgUrl: ref(ANNA, "nb.png") });
  const anna = db.tables.characters.find((c) => c.id === ANNA)!;
  Object.assign(anna, { height_cm: 168, turn: { base: `${S}/characters/${UID}/${ANNA}/turn/2026-11-11`, frames: 60, width: 390, height: 1244, extra: "kept out" },
    templates: { face: `${S}/characters/${UID}/${ANNA}/templates/face.png`, angles: "https://evil.example/a.png", body: 7 } });
  const bea = db.tables.characters.find((c) => c.id === BEA)!;
  Object.assign(bea, { height_cm: 300, turn: { base: "https://evil.example/t", frames: 60, width: 1, height: 1 }, templates: [] });
  const one = await CS.getCharacterForUser(db as Any, UID, ANNA);
  const all = await CS.listCharactersForUser(db as Any, UID);
  const b = all.find((c) => c.id === BEA);
  const pic = one?.assets.extra.find((a) => a.id === a2.asset.id);
  check("R her pictures carry slot + nobg_url (a picture of no slot: null, null)", pic?.slot === 2 && pic.nobg_url === ref(ANNA, "nb.png") &&
    one?.assets.face.every((a) => a.slot === null && a.nobg_url === null) === true, one?.assets);
  check("R her height, turn (its four fields only) and templates (only those on our storage); a bad height / a turn elsewhere / no template → null",
    one?.height_cm === 168 && eq(one?.turn, { base: `${S}/characters/${UID}/${ANNA}/turn/2026-11-11`, frames: 60, width: 390, height: 1244 }) &&
      eq(one?.templates, { face: `${S}/characters/${UID}/${ANNA}/templates/face.png` }) && b?.height_cm === null && b?.turn === null && b?.templates === null,
    { one: [one?.height_cm, one?.turn, one?.templates], b: [b?.height_cm, b?.turn, b?.templates] });
  check("R slotOfAsset: 4 → 4; null, absent, 19, \"4\" → null", C.slotOfAsset({ slot: 4 }) === 4 && C.slotOfAsset({ slot: null }) === null && C.slotOfAsset({}) === null &&
    C.slotOfAsset({ slot: 19 }) === null && C.slotOfAsset({ slot: "4" as Any }) === null);
  const ga = await CS.getCharacterAssetForUser(db as Any, UID, a2.asset.id);
  check("R getCharacterAssetForUser carries the slot and the copy", ga?.slot === 2 && ga.nobg_url === ref(ANNA, "nb.png"), ga);
}

// ── V. the review's fixes (2026-11-11) ──────────────────────────────────────────────────────────
section("V the review: the copy's file, a picture moved by someone else in between, labels at once, the end of the extras");
{
  // V1 — the copy is read from its file (copyPictureError), on every path, after every cheaper refusal
  const db = fixture();
  const snap = db.snapshot();
  const bad = (await Promise.all([
    slotAdd(db, 3, { nobgUrl: ref(ANNA, "03-nobg.jpg") }),
    add(db, { role: "extra", label: "Hat", nobgUrl: ref(ANNA, "hat-garbage.png") }),
    slotAdd(db, 3, { nobgUrl: ref(ANNA, "03-unreadable.png") }),
  ])) as Any[];
  const upd = await refusal(update(db, OX, { nobgUrl: ref(ANNA, "tattoo-nobg.webp") }));
  const noSize = await CS.copyPictureError(ref(ANNA, "x.png"), async () => ({ format: "png", width: null, height: null }));
  check("V the copy read from its file (a slot add · a plain add · update): a JPEG / WebP, no picture, a failed read, a PNG with no size → refused in words (400), nothing written",
    eq(bad.map((b) => [b.ok, b.status, b.error]), [
      [false, 400, "The no-background copy is JPEG; it must be a PNG (the copy keeps the transparency). Nothing was converted."],
      [false, 400, CS.COPY_NOT_A_PICTURE],
      [false, 400, "The no-background copy could not be read to check it (HTTP 503); try again."],
    ]) && upd?.status === 400 && upd.message === "The no-background copy is WebP; it must be a PNG (the copy keeps the transparency). Nothing was converted." &&
      noSize === "The no-background copy's size could not be read from the file (a damaged PNG?)." && db.snapshot() === snap,
    { bad: bad.map((b) => b.error), upd, noSize });
  const ok3: Any = await slotAdd(db, 3, { nobgUrl: ref(ANNA, "03-nobg.png") });
  const okX: Any = await update(db, OX, { nobgUrl: ref(ANNA, "tattoo-nobg.png") });
  check("V a PNG copy passes whatever its size (700 × 1100 beside a 1024 × 1536 / 900 × 1200 original — the copy is trimmed to her)",
    ok3.ok && ok3.asset.nobg_url === ref(ANNA, "03-nobg.png") && okX?.nobg_url === ref(ANNA, "tattoo-nobg.png"), { ok3, okX });

  // V2 — every write asks the slot it was read in: a picture moved by someone else in between stays where it went
  const g = fixture();
  const o4: Any = await slotAdd(g, 4);
  g.before = (op, table) => {
    if (op === "delete" && table === "character_assets") {
      g.before = null;
      // between the replace's store and its delete: another member moved 04's picture to Extras (renamed) and put another in 04
      Object.assign(rowOf(g, o4.asset.id), { slot: null, label: "Mine now" });
      g.sneak({ character_id: ANNA, user_id: UID, role: "extra", url: ref(ANNA, "theirs4.png"), name: null, width: 1, height: 1, is_default: false, sort: 50, label: "Face from above", slot: 4 });
    }
  };
  const rp: Any = await slotAdd(g, 4, { replace: true });
  check("V replace when 04's picture left in between (to Extras) and another took 04: nothing deleted (that extra's row stays), no `replaced`; the upload stays in Extras; the other keeps 04",
    rp.ok && rp.placed === "extras" && !("replaced" in rp) && rp.asset.slot === null && rowOf(g, o4.asset.id)?.slot === null && rowOf(g, o4.asset.id)?.label === "Mine now" &&
      inSlot(g, ANNA, 4)?.url === ref(ANNA, "theirs4.png"), { rp, o4: rowOf(g, o4.asset.id) });
  // TR1's Trash (66c5fbbb) takes the row by id alone: the moved picture DID go to the Trash in that race; it came back
  check("V … and the Trash: the moved picture went through trash_delete (it takes the row by id alone) and was put back as it was — same id, Extras, \"Mine now\" — with no row left in the Trash",
    g.trashed.length === 1 && g.trashed[0].rows[0]?.id === o4.asset.id && !(g.tables.trash_items ?? []).length &&
      rowOf(g, o4.asset.id)?.slot === null && rowOf(g, o4.asset.id)?.label === "Mine now" && rowOf(g, o4.asset.id)?.url === o4.asset.url,
    { trashed: g.trashed.length, left: (g.tables.trash_items ?? []).length, o4: rowOf(g, o4.asset.id) });
  const s6: Any = await slotAdd(g, 6);
  const mv: Any = await add(g, { role: "extra", label: "Bust take" });
  g.before = (op, table, p) => {
    if (op === "update" && table === "character_assets" && p.slot === null && p.role === "extra") {
      g.before = null;
      Object.assign(rowOf(g, s6.asset.id), { slot: 12, label: "Relaxed, hand on hip" }); // someone else: 06's picture → Extras → 12
    }
  };
  const sw: Any = await update(g, mv.asset.id, { slot: 6 });
  check("V a swap whose occupant left in between (06's picture went to 12): it is NOT pulled out of 12; the mover takes the empty 06",
    sw?.slot === 6 && inSlot(g, ANNA, 6)?.id === mv.asset.id && inSlot(g, ANNA, 12)?.id === s6.asset.id && rowOf(g, s6.asset.id).label === "Relaxed, hand on hip", { sw, s6: rowOf(g, s6.asset.id) });
  const mv2: Any = await add(g, { role: "extra", label: "Spare" });
  g.before = (op, table, p) => {
    if (op === "update" && table === "character_assets" && p.slot === 13) {
      g.before = null;
      Object.assign(rowOf(g, mv2.asset.id), { slot: 14, label: "Soft smile" }); // someone else put it in 14
    }
  };
  const pm: Any = await update(g, mv2.asset.id, { slot: 13 });
  check("V Put in 13 when the picture went into 14 in between: it stays in 14 (never pulled slot to slot); the answer is the row as it is now; 13 empty",
    pm?.slot === 14 && rowOf(g, mv2.asset.id).slot === 14 && !inSlot(g, ANNA, 13), pm);
  const occ: Any = await slotAdd(g, 15);
  const mv3: Any = await add(g, { role: "extra", label: "Spare 2" });
  g.before = (op, table, p) => {
    if (op === "update" && table === "character_assets" && p.slot === 15) {
      g.before = null;
      Object.assign(rowOf(g, mv3.asset.id), { slot: 16, label: "Eyes to the right" }); // the mover went into 16 meanwhile
    }
  };
  const back: Any = await update(g, mv3.asset.id, { slot: 15 });
  check("V a swap whose MOVER went into 16 in between: it stays in 16, and 15's picture, already pushed out, goes back into 15 under its name",
    back?.slot === 16 && inSlot(g, ANNA, 15)?.id === occ.asset.id && rowOf(g, occ.asset.id).label === "Eyes to the left" && rowOf(g, occ.asset.id).role === "extra", { back, occ: rowOf(g, occ.asset.id) });
  const p17: Any = await slotAdd(g, 17);
  g.before = (op, table, p) => {
    if (op === "update" && table === "character_assets" && p.slot === null) {
      g.before = null;
      Object.assign(rowOf(g, p17.asset.id), { slot: 18, label: "Looking up and away" }); // someone else: 17 → Extras → 18
    }
  };
  const mx: Any = await update(g, p17.asset.id, { slot: null });
  check("V Move to Extras when the picture went from 17 to 18 in between: it stays in 18; the answer is the row as it is now", mx?.slot === 18 && rowOf(g, p17.asset.id).slot === 18, mx);

  // V3 — adds for one slot at once never share a label (the page records three files at a time)
  const l = fixture();
  await slotAdd(l, 1);
  const two = (await Promise.all([slotAdd(l, 1), slotAdd(l, 1)])) as Any[];
  await slotAdd(l, 4);
  const three = (await Promise.all([slotAdd(l, 4), slotAdd(l, 4), slotAdd(l, 4)])) as Any[];
  const race = (await Promise.all([slotAdd(l, 6), slotAdd(l, 6), slotAdd(l, 6)])) as Any[];
  const labelOf = (out: Any[]) => out.map((o) => rowOf(l, o.asset.id)?.label).sort();
  check("V two adds for a filled 01 at once (01.png + 1.jpg in one drop): \"Face front 2\" and \"Face front 3\" (the answers and the rows)",
    two.every((t) => t.ok && t.placed === "extras") && eq(two.map((t) => t.asset.label).sort(), ["Face front 2", "Face front 3"]) && eq(labelOf(two), ["Face front 2", "Face front 3"]), two);
  check("V three at once on a filled 04: \"… 2\", \"… 3\", \"… 4\"; three at once on an EMPTY 06: one takes 06, the two that lost the race \"Bust-up 2\" and \"Bust-up 3\"",
    eq(labelOf(three), ["Face from above 2", "Face from above 3", "Face from above 4"]) &&
      race.filter((r) => r.placed === "slot").length === 1 && eq(labelOf(race.filter((r) => r.placed === "extras")), ["Bust-up 2", "Bust-up 3"]), { three: labelOf(three), race: race.map((r) => [r.placed, r.asset?.label]) });

  // V4 — a picture that leaves its slot goes to the end of her extras (storeAsset's max + 1), not to its old list's place
  const so = fixture();
  await add(so, { role: "extra", label: "Hat" });
  await add(so, { role: "extra", label: "Scarf" });
  const f1: Any = await slotAdd(so, 1); // a face: its sort is the faces' (1), among the extras' 0–2
  const x5: Any = await slotAdd(so, 5);
  const m1: Any = await update(so, f1.asset.id, { slot: null });
  const extrasNow = () => so.tables.character_assets.filter((r) => r.role === "extra" && r.slot === null).sort((a, b) => Number(a.sort) - Number(b.sort)).map((r) => r.id);
  const afterMove = extrasNow();
  const hat = so.tables.character_assets.find((r) => r.label === "Hat") as Any;
  await update(so, hat.id, { slot: 5 }); // the swap pushes 05's picture out
  const afterSwap = extrasNow();
  check("V Move to Extras (01) → the last of her extras; a swap's displaced picture (05's) → the last too",
    m1?.sort === 4 && afterMove[afterMove.length - 1] === f1.asset.id && afterSwap[afterSwap.length - 1] === x5.asset.id && rowOf(so, x5.asset.id).sort === 5,
    { m1: m1?.sort, x5: rowOf(so, x5.asset.id).sort, afterMove, afterSwap });
}

// ── I. the add's answer keeps who added it (INT1) ───────────────────────────────────────────────────────────────
section("I INT1: the add's answer keeps added_by (crown, placeInSlot and settleLabel ask none)");
{
  const BY = "33333333-3333-4333-8333-333333333333";
  const db = fixture();
  db.project = true;
  const byOf = (o: Any) => o?.asset?.added_by;
  const s01: Any = await slotAdd(db, 1, { addedBy: BY }); // an empty 01: claimed, then crowned
  const s04: Any = await slotAdd(db, 4, { addedBy: BY }); // an empty 04: the insert's own answer
  const r04: Any = await slotAdd(db, 4, { addedBy: BY, replace: true }); // a replace: placeInSlot's answer
  const r01: Any = await slotAdd(db, 1, { addedBy: BY, replace: true }); // a replace on 01: placeInSlot, then crowned
  await slotAdd(db, 6);
  const both = (await Promise.all([slotAdd(db, 6, { addedBy: BY }), slotAdd(db, 6, { addedBy: BY })])) as Any[]; // the later relabelled
  check("I the answer carries added_by: 01 claimed and crowned · 04 in its slot · a replace of 04 · a replace of 01 (crowned) · two adds at once on a filled 06 (one relabelled \"Bust-up 3\") — each the person who added it, as the row holds (the two replaced rows gone)",
    [s01, s04, r04, r01, ...both].every((o) => o.ok && byOf(o) === BY) && [r04, r01, ...both].every((o) => rowOf(db, o.asset.id)?.added_by === BY) &&
      !rowOf(db, s01.asset.id) && !rowOf(db, s04.asset.id) &&
      s01.placed === "slot" && r04.placed === "slot" && r01.placed === "slot" && !!r01.asset.is_default && eq(both.map((o) => o.asset.label).sort(), ["Bust-up 2", "Bust-up 3"]),
    [s01, s04, r04, r01, ...both].map((o) => [o.placed, o.asset?.label, byOf(o)]));
  const none: Any = await slotAdd(db, 8); // nobody stamped: no added_by is made up
  check("I … and an add with nobody to stamp answers none (08 crowned, no added_by key)", none.ok && none.placed === "slot" && !("added_by" in none.asset) && !!none.asset.is_default, none.asset);
}

// ── P. a Replace names its picture (INT1 repair, 2026-11-11 — the INT1 review's finding 2) ─────────────────────────────────────
// The page sends `replace` = the id of the picture the person saw in the slot; the server deletes only that one. Another in the
// slot by then (seat A put extra E in 05 while seat B's page still showed X there) is never deleted: the new picture stays in
// Extras. `replace: true` (the MCP's) stays "whoever is there" (W, V2).
section("P INT1 repair: a replace that names a picture replaces only it");
{
  const db = fixture();
  const x: Any = await slotAdd(db, 5); // X in 05
  const e: Any = await add(db, { role: "extra", label: "Spare" }); // extra E
  await update(db, e.asset.id, { slot: 5 }); // seat A: E into 05 (the swap: X → Extras)
  const rows0 = db.tables.character_assets.length;
  const writes0 = db.writes;
  const late: Any = await slotAdd(db, 5, { replace: x.asset.id }); // seat B, still seeing X in 05: Replace
  check("P a replace naming X while E holds 05: nothing deleted — E keeps 05, X stays an extra; the new picture → Extras under the next label (\"Face from below 3\"), placed \"extras\", no `replaced`; one write (the insert)",
    late.ok && late.placed === "extras" && !("replaced" in late) && late.asset.slot === null && late.asset.label === "Face from below 3" &&
      inSlot(db, ANNA, 5)?.id === e.asset.id && rowOf(db, x.asset.id)?.slot === null && rowOf(db, x.asset.id)?.label === "Face from below 2" &&
      db.tables.character_assets.length === rows0 + 1 && db.writes === writes0 + 1,
    { late, e: rowOf(db, e.asset.id), x: rowOf(db, x.asset.id), writes: db.writes - writes0 });
  const now: Any = await slotAdd(db, 5, { replace: e.asset.id.toUpperCase() }); // naming the picture that IS there (any case)
  check("P a replace naming the picture that holds the slot (E): it takes 05, E's ROW gone (`replaced` = E)",
    now.ok && now.placed === "slot" && now.replaced === e.asset.id && inSlot(db, ANNA, 5)?.id === now.asset.id && !rowOf(db, e.asset.id), now);
  const empty: Any = await slotAdd(db, 7, { replace: x.asset.id }); // naming a picture, the slot empty
  check("P a replace naming a picture on an EMPTY slot (07): it simply goes in — no `replaced`, X untouched",
    empty.ok && empty.placed === "slot" && empty.asset.slot === 7 && !("replaced" in empty) && rowOf(db, x.asset.id)?.slot === null, empty);
  // the V2 race with a name: 04's picture leaves and another takes 04 between the store and the delete
  const g = fixture();
  const o4: Any = await slotAdd(g, 4);
  g.before = (op, table) => {
    if (op === "delete" && table === "character_assets") {
      g.before = null;
      Object.assign(rowOf(g, o4.asset.id), { slot: null, label: "Mine now" });
      g.sneak({ character_id: ANNA, user_id: UID, role: "extra", url: ref(ANNA, "theirs4.png"), name: null, width: 1, height: 1, is_default: false, sort: 50, label: "Face from above", slot: 4 });
    }
  };
  const rp: Any = await slotAdd(g, 4, { replace: o4.asset.id });
  check("P … and named, when the named picture leaves 04 and another takes it in between: nothing deleted, the upload in Extras, the other keeps 04",
    rp.ok && rp.placed === "extras" && !("replaced" in rp) && rowOf(g, o4.asset.id)?.label === "Mine now" && inSlot(g, ANNA, 4)?.url === ref(ANNA, "theirs4.png"), rp);
  check("P … and the Trash: the named picture came back from it as it was, nothing left there",
    g.trashed.length === 1 && !(g.tables.trash_items ?? []).length && rowOf(g, o4.asset.id)?.slot === null && rowOf(g, o4.asset.id)?.url === o4.asset.url,
    { trashed: g.trashed.length, left: (g.tables.trash_items ?? []).length });
  // the put-back acts only on the Trash row THIS replace's delete wrote (untrashOne: the newest of the picture, holding that
  // one row exactly as the delete answered it) — never on a row that was in the Trash before
  const raced = async (planted: Row) => {
    const gx = fixture();
    const p4: Any = await slotAdd(gx, 4);
    const before: Row = { ...clone(planted), "payload->tables->0->rows->0->>id": String(p4.asset.id) };
    (before.payload as Any).tables[0].rows[0] = { ...clone(rowOf(gx, p4.asset.id)), label: "Before" };
    (gx.tables.trash_items ??= []).push(before);
    const kept = JSON.stringify(before);
    gx.before = (op, table) => {
      if (op === "delete" && table === "character_assets") {
        gx.before = null;
        Object.assign(rowOf(gx, p4.asset.id), { slot: null, label: "Mine now" });
        gx.sneak({ character_id: ANNA, user_id: UID, role: "extra", url: ref(ANNA, "theirs4.png"), name: null, width: 1, height: 1, is_default: false, sort: 50, label: "Face from above", slot: 4 });
      }
    };
    const r: Any = await slotAdd(gx, 4, { replace: true });
    const box = gx.tables.trash_items ?? [];
    return { r, p4, row: rowOf(gx, p4.asset.id), box, untouched: box.some((t) => JSON.stringify(t) === kept) };
  };
  const plant = (deleted_at: string): Row => ({ id: "d0000000-0000-4000-8000-0000000000aa", user_id: UID, kind: "character_picture", deleted_at, payload: { v: 1, tables: [{ t: "character_assets", rows: [{}] }], nulls: [] } });
  const older = await raced(plant("2026-11-01T00:00:00.000Z"));
  check("P the Trash row from BEFORE (the same picture, an older state, older): untouched — the race's own row is the one put back; the picture back as it was (\"Mine now\"), the old row still in the Trash, alone",
    older.r.ok && older.r.placed === "extras" && !("replaced" in older.r) && older.row?.label === "Mine now" && older.untouched && older.box.length === 1,
    { r: older.r, row: older.row, n: older.box.length });
  const skewed = await raced(plant("2099-01-01T00:00:00.000Z"));
  check("P a Trash row from before that reads as the NEWEST (a later stamp): not this delete's row (another state) → nothing restored from it, untouched; the race's row stays in the Trash (restorable) and the page is told the picture went",
    skewed.r.ok && skewed.r.replaced === skewed.p4.asset.id && !skewed.row && skewed.untouched && skewed.box.length === 2 &&
      skewed.box.some((t) => t.id !== "d0000000-0000-4000-8000-0000000000aa" && (t.payload as Any).tables[0].rows[0].id === skewed.p4.asset.id && (t.payload as Any).tables[0].rows[0].label === "Mine now" && (t.payload as Any).tables[0].rows[0].slot === null),
    { r: skewed.r, row: skewed.row, n: skewed.box.length });
  const one = { id: "a", slot: 4, label: "x", n: 1.5, at: "2026-12-12T00:00:00+00:00" };
  check("P isTrashOf: one table holding that one row, keys in any order → yes; another value, a second row, a second table, no tables → no",
    [isTrashOf({ tables: [{ t: "character_assets", rows: [{ at: one.at, n: 1.5, label: "x", slot: 4, id: "a" }] }] }, one),
      isTrashOf({ tables: [{ t: "character_assets", rows: [{ ...one, label: "y" }] }] }, one), isTrashOf({ tables: [{ t: "character_assets", rows: [one, { ...one, id: "b" }] }] }, one),
      isTrashOf({ tables: [{ t: "character_assets", rows: [one] }, { t: "x", rows: [] }] }, one), isTrashOf({}, one), isTrashOf(null, one)].join() === "true,false,false,false,false,false");
  const route = readFileSync("src/app/api/characters/assets/route.ts", "utf8");
  const page = readFileSync("src/components/characters/CharacterPage.tsx", "utf8");
  check("P the wiring: the route takes replace = true or a uuid (anything else 400 in words) and hands it on; the page sends the id the person saw (a tile place that replaces) and says so when the picture went to Extras",
    /const replace = body\.replace === true \? true : readUuid\(body\.replace\);/.test(route) &&
      route.includes('if (body.replace !== undefined && body.replace !== false && !replace) return bad("replace must be true, false or the id of the picture in that slot.");') &&
      /\.\.\.\(replace \? \{ replace \} : \{\}\),/.test(route) &&
      page.includes("replace: p.replace ? (seen ?? null) : null") && page.includes("...(it.replace ? { replace: it.replace } : {})") &&
      page.includes('if (out.placed === "extras") toast({ kind: "ok", title: SLOT_COPY.placed(0, 1), detail: SLOT_COPY.changedInBetween(it.slot, it.file.name, out.asset.label ?? "") });'));
}

// ── S. the SQL and the wiring ───────────────────────────────────────────────────────────────────
section("S the SQL and the wiring");
{
  const sql = readFileSync("supabase/phase-cf-character-asset-slots.sql", "utf8");
  const back = readFileSync("supabase/phase-cf-character-asset-slots-rollback.sql", "utf8");
  const body = sql.replace(/--.*$/gm, "");
  // SL1 REPIN (the review, 2026-11-11): Fable applied phase-cf at 13:05:56Z and stamped its APPLIED line, so the file is in one of
  // two states — NOT APPLIED YET with no APPLIED line, or an APPLIED line with its UTC time; the rest of the check (the shape) as before
  check("S phase-cf: \"FOR DANIEL TO REVIEW AND RUN\" first, NOT APPLIED YET or its APPLIED line (a UTC time), one transaction, the five columns (add column if not exists) with their types, the schema cache reloaded",
    sql.startsWith("-- FOR DANIEL TO REVIEW AND RUN") &&
      (/^-- APPLIED \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}Z /m.test(sql) || (/NOT APPLIED YET/.test(sql) && !/^-- APPLIED/m.test(sql))) &&
      (body.match(/\bbegin;/g) ?? []).length === 1 && (body.match(/\bcommit;/g) ?? []).length === 1 &&
      /alter table public\.character_assets add column if not exists slot smallint;/.test(body) && /alter table public\.character_assets add column if not exists nobg_url text;/.test(body) &&
      /alter table public\.characters add column if not exists height_cm smallint;/.test(body) && /alter table public\.characters add column if not exists turn jsonb;/.test(body) &&
      /alter table public\.characters add column if not exists templates jsonb;/.test(body) && /notify pgrst, 'reload schema';/.test(body));
  check("S phase-cf: the checks (each only when missing) — slot 1–18; a slotted row's role by the slot (1 face · 8 body · else extra) and for_use 'any'; height 100–220 — and the partial unique index",
    /if not exists \(select 1 from pg_constraint where conname = 'character_assets_slot_check'\)/.test(body) && /check \(slot is null or slot between 1 and 18\)/.test(body) &&
      /check \(slot is null or \(for_use = 'any' and role = case slot when 1 then 'face' when 8 then 'body' else 'extra' end\)\)/.test(body) &&
      /check \(height_cm is null or height_cm between 100 and 220\)/.test(body) &&
      /create unique index if not exists character_assets_one_slot on public\.character_assets \(character_id, slot\) where slot is not null;/.test(body));
  check("S phase-cf: nothing dropped, deleted or rewritten (every existing row passes — no slot, no height)", !/\bdrop\b|\bdelete\b|\bupdate\b|\btruncate\b/i.test(body));
  check("S its rollback: ONLY to undo phase-cf, one transaction, the index / checks / five columns dropped if they exist, says what is lost",
    /ONLY to undo phase-cf/.test(back) && /begin;[\s\S]*commit;/.test(back) && /drop index if exists public\.character_assets_one_slot;/.test(back) &&
      ["slot", "nobg_url"].every((c) => back.includes(`alter table public.character_assets drop column if exists ${c};`)) &&
      ["height_cm", "turn", "templates"].every((c) => back.includes(`alter table public.characters drop column if exists ${c};`)) && /files stay|FILES stay/i.test(back));
  const route = readFileSync("src/app/api/characters/assets/route.ts", "utf8");
  // INT1 REPAIR REPIN (2026-11-11 — the INT1 review's finding 2): replace is handed on as read — true or the id of the picture the
  // person saw (P pins the reading); was `...(body.replace === true ? { replace: true } : {})`. The rest of the check unchanged.
  // CA1 REPIN (2026-12-13): the role is an AssetRole (a reference kind or `candid`); the candid photos' migration words a 409
  // too; the roles probe beside them (candids, candidsWords while false)
  check("S the assets route: POST reads slot / replace / nobgUrl (the role follows the slot when left out) and answers placed / replaced; PATCH slot (or null) / nobgUrl with the owner-set folder rule; 409 for the slots words",
    /const role = \(slot !== null && body\.role === undefined \? slotRole\(slot\) : body\.role\) as AssetRole;/.test(route) &&
      /\.\.\.\(slot !== null \? \{ slot \} : \{\}\),/.test(route) && /\.\.\.\(replace \? \{ replace \} : \{\}\),/.test(route) &&
      /\.\.\.\(copy\.url !== undefined \? \{ nobgUrl: copy\.url \} : \{\}\),/.test(route) && /out\.error === SLOTS_MIGRATION \|\| out\.error === CANDIDS_MIGRATION \? notYet\(out\.error\) : bad\(out\.error\)/.test(route) &&
      /\.\.\.\(out\.placed \? \{ placed: out\.placed \} : \{\}\),/.test(route) && /\.\.\.\(body\.slot !== undefined \? \{ slot: body\.slot as number \| null \} : \{\}\),/.test(route) &&
      /\(cid\) => characterFolderUrlError\(user\.ownerIds, cid\)/.test(route) && /e\.status === 409 \? notYet\(e\.message\) : bad\(e\.message\)/.test(route) &&
      /characterFolderUrlError\(user\.ownerIds, characterId\)/.test(route));
  const roles = readFileSync("src/app/api/characters/roles/route.ts", "utf8");
  check("S GET /api/characters/roles: the probe beside the extras one — slots, and slotsWords while false",
    /Promise\.all\(\[extrasApplied\(admin, user\.id\), slotsApplied\(admin, user\.id\), candidsApplied\(admin, user\.id\)\]\)/.test(roles) && /\.\.\.\(slots \? \{\} : \{ slotsWords: SLOTS_MIGRATION \}\)/.test(roles) &&
      /\.\.\.\(candids \? \{\} : \{ candidsWords: CANDIDS_MIGRATION \}\)/.test(roles));
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
process.exit(0);
