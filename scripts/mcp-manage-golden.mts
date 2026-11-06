// MCP manage golden (opus5-changes/2026-10-03-mcp-manage) — offline, free, NO network: any fetch throws, the
// database is an in-memory fake (supabase-js's builder, the parts these paths use, with the schema's own rules:
// the one-default-per-role partial unique index → 23505, characters → character_assets ON DELETE CASCADE,
// generations.character_id and characters.default_outfit_id ON DELETE SET NULL), the guard is a fake that logs, and
// the MCP protocol runs over the SDK's InMemoryTransport.
//   A  tools/list: exactly the ten manage tools, every one and every input field described; the three deletes
//      require confirm (const true) and say "Only after the owner asked for this deletion in the chat" + the file stays
//   B  refusals, nothing written: missing / false confirm, a paused token (all three deletes), foreign ids (another
//      user's character / picture / wardrobe item — in every tool), a mixed own + foreign id list, a foreign or video
//      URL, a background as default outfit, bad folders, empty edits; the guard never spends
//   C  characters: create → has_face false; add a face from a wardrobe url (first = ★), a second with make_default,
//      reorder, set default; delete the ★ default → the next by sort is promoted; delete the last face → has_face false
//      + the warning; update notes / settings (replaced whole) / default outfit / avatar; delete → pictures cascade,
//      videos keep their row (character_id null)
//   D  wardrobe: update name / folder (last there) / sort; rename a folder (subfolders follow, into itself refused,
//      a missing folder refused); bulk move; delete → the characters that lost their default outfit; rows only
//   F  wardrobe labels (2026-10-03): wardrobe_label / wardrobe_label_many (a real labels.json entry; tags normalised —
//      uppercase, spaces, dupes; merge vs set; a null key removed; the caps: 10 KB labels, 41 tags, a 41-char tag;
//      foreign ids / a mixed list / one bad entry / a dupe → the whole call refused, nothing written), list_wardrobe's
//      filters (tags ALL, any_tags, category, season, setting / color substrings, quality, label_folder, unlabelled, a
//      tag nobody has → empty) + tag_counts, save_to_wardrobe with labels (new + already saved), the finder's
//      matchesWardrobeSearch, toWardrobeItem's defaults
//   G  Atlas keys (2026-10-03; renamed 2026-10-06: list_keys, key_balance, add_key, rename_key, activate_key,
//      remove_key — no title or description names the provider): the six tools' schemas and words; add (a refused key, Atlas unreachable, a long
//      name, a short key → nothing stored; first = active "Atlas key", activate: true, exactly one active, stored
//      encrypted); list (balances per key from a fake Atlas, this week's spend per key by the Costs rule); atlas_balance
//      (≈ minutes of 480p); rename / activate / remove refusals (foreign, unknown, no confirm, a running job); the
//      only-key / active-key rules; a paused token (writes refused, reads answer); NO answer and NO log line ever
//      carries a key value or a ciphertext
//   WD1 (2026-11-06 — docs/TEAM.md "Who did it"): character_asset_add stamps character_assets.added_by and character_create
//      characters.created_by with the token's person (the account stays user_id; the MCP's views unchanged — no added_by in
//      them); before phase-by (no actor columns) nothing is stamped; before phase-cd (the fake refuses the column) the insert
//      goes again without the stamp — the picture added, ONE warning naming the file — and the character reads go again
//      without it (list_characters answers); after it the reads carry added_by
//   K2 (2026-11-06 — opus5-changes/2026-11-06-krea2/k2-lora/BRIEF.md): character_update's `lora` ({ name, strength?, trigger? } | null) —
//      described; a token sets the three columns by name (the defaults: strength 1, the LoRA's own trigger), clears them with null, a
//      name not in the image refused in its words, nothing written; a MEMBER's token sets and clears it the same (REPIN, Fable's review
//      2026-11-06: any seat sets her LoRA, like her name — was refused in owner-only words); list_characters / the answer show `lora`.
//      Before phase-cf (the fake refuses the lora_*
//      columns): the character reads go again WITHOUT them — the thumbnail and the agency names KEPT (the completeness review's hole) —
//      and a lora write answers "run supabase/phase-cf-character-lora.sql"; charactersDbError's words for the two PostgREST spellings
//   npx tsx scripts/mcp-manage-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
delete process.env.CLOUDFLARE_R2_PUBLIC_URL;
globalThis.fetch = (async (input: unknown) => {
  throw new Error(`the golden tried the network: ${String(input).slice(0, 80)}`);
}) as typeof fetch;

const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
const manage = await import("@/lib/mcp/tools/manage");
const read = await import("@/lib/mcp/tools/read");
const act = await import("@/lib/mcp/tools/act");
const wardrobeLib = await import("@/lib/wardrobe");
const wardrobeServer = await import("@/lib/wardrobeServer");
const charactersServer = await import("@/lib/charactersServer"); // WD1: the character reads' added_by
// E3: the picture pre-flight reads the file's header — a stand-in for the whole golden (the network is blocked); a URL
// with "tiny" in it is 200 px wide, one ending .gif a GIF
const { setPictureProbe } = await import("@/lib/picturePreflight");
setPictureProbe(async (u) => (/tiny/.test(u) ? { format: "png", width: 200, height: 800 } : /\.gif$/.test(u) ? { format: "gif", width: 500, height: 500 } : { format: "jpeg", width: 1080, height: 1350 }));
const { McpRefusal } = await import("@/lib/mcp/types");
const atlasTools = await import("@/lib/mcp/tools/atlas");
const atlasKeyStore = await import("@/lib/atlasKeyStore");

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail: unknown = ""): void {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ` — ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 500)}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? ` — ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 500)}` : ""}`);
}
const log: string[] = [];

// ── the fake database ────────────────────────────────────────────────────────────────────────────
type Row = Obj;
let seq = 0;
class FakeDb {
  tables: Record<string, Row[]> = { characters: [], character_assets: [], wardrobe_items: [], generations: [] };
  /** AR1 / EX1: the role check before phase-bp (null = every role passes — the migration applied) */
  roleCheck: string[] | null = null;
  /** WD1: character_assets columns the database does not have yet (phase-cd's added_by before it runs): a select naming one
   *  answers 42703, an insert carrying one PGRST204 — Postgres' / PostgREST's words */
  missingCols: string[] = [];
  /** K2: characters columns the database does not have yet (phase-cf's lora_* before it runs) — the same two refusals */
  missingCharacterCols: string[] = [];
  /** K2: every characters select's column list, in order (the fallback's second read) */
  characterSelects: string[] = [];
  writes = 0;
  from(table: string) {
    return new FakeQuery(this, table);
  }
  snapshot(): string {
    return JSON.stringify(this.tables);
  }
}
const clone = <T,>(r: T): T => JSON.parse(JSON.stringify(r)) as T;
/** a Postgres array literal as wardrobeServer's pgArray writes it ({"a","b"}, \\ and \" escaped — JSON's own escapes) → the list */
const pgArr = (v: unknown): unknown => (typeof v === "string" && v.startsWith("{") ? JSON.parse(`[${v.slice(1, -1)}]`) : v);
function containsJson(have: unknown, want: unknown): boolean {
  if (Array.isArray(want)) return Array.isArray(have) && want.every((w) => have.some((h) => containsJson(h, w)));
  if (want && typeof want === "object") {
    return !!have && typeof have === "object" && !Array.isArray(have) &&
      Object.entries(want).every(([k, v]) => containsJson((have as Obj)[k], v));
  }
  return have === want;
}
class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
  private op: "select" | "insert" | "update" | "delete" = "select";
  private filters: ((r: Row) => boolean)[] = [];
  private payload: Row = {};
  private want: "many" | "single" | "maybe" = "many";
  private ord: { col: string; asc: boolean }[] = [];
  private lim = Infinity;
  private from0 = 0;
  constructor(private db: FakeDb, private table: string) {}
  private countOnly = false;
  private cols = "";
  select(cols?: string, o?: { count?: string; head?: boolean }) { this.cols = cols ?? ""; if (o?.count) this.countOnly = true; return this; }
  returns() { return this; }
  neq(c: string, v: unknown) { this.filters.push((r) => r[c] !== v); return this; }
  gte(c: string, v: unknown) { this.filters.push((r) => String(r[c] ?? "") >= String(v)); return this; }
  /** only `.not(col, "is", null)` (atlasKeyStore's deleted keys) */
  not(c: string, op: string, v: unknown) { if (op !== "is" || v !== null) throw new Error(`fake not(${op})`); this.filters.push((r) => (r[c] ?? null) !== null); return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(r[c])); return this; }
  /** E3: LIKE with \-escapes (ensureAgentFolder's "under this folder") */
  like(c: string, p: string) {
    const re = new RegExp(`^${p.replace(/\\([\\%_])|([%_])|([.*+?^${}()|[\]])/g, (_m, esc, wild, meta) => (esc ? `\\${esc}` : wild === "%" ? ".*" : wild === "_" ? "." : `\\${meta}`))}$`);
    this.filters.push((r) => re.test(String(r[c] ?? "")));
    return this;
  }
  /** E3: wardrobe_folders' upsert (ignoreDuplicates) */
  upsert(row: Row) { this.op = "insert"; this.payload = { id: `f-${Math.random().toString(16).slice(2)}`, created_at: "2026-10-12T00:00:00Z", ...row }; return this; }
  /** text[] @> array, jsonb @> object (Postgres containment: arrays hold every element, objects every key) */
  contains(c: string, v: unknown) { const w = pgArr(v); this.filters.push((r) => containsJson(r[c] ?? (Array.isArray(w) ? [] : {}), w)); return this; }
  overlaps(c: string, v: unknown) { const vs = pgArr(v) as unknown[]; this.filters.push((r) => Array.isArray(r[c]) && (r[c] as unknown[]).some((x) => vs.includes(x))); return this; }
  is(c: string, v: unknown) { this.filters.push((r) => (r[c] ?? null) === v); return this; }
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
  /** character_assets_one_default: one is_default per (character, role) */
  private twoDefaults(rows: Row[]): boolean {
    if (this.table !== "character_assets") return false;
    const seen = new Set<string>();
    for (const r of rows) {
      if (r.is_default !== true) continue;
      const k = `${r.character_id}|${r.role}`;
      if (seen.has(k)) return true;
      seen.add(k);
    }
    return false;
  }
  /** provider_keys_one_active (phase-bs): one active undeleted key per (user, provider) */
  private twoActive(rows: Row[]): boolean {
    if (this.table !== "provider_keys") return false;
    const seen = new Set<unknown>();
    for (const r of rows) {
      if (r.active !== true || (r.deleted_at ?? null) !== null) continue;
      const k = `${r.user_id}|${r.provider}`;
      if (seen.has(k)) return true;
      seen.add(k);
    }
    return false;
  }
  private shape(rows: Row[]): { data: unknown; error: unknown; count?: number } {
    if (this.countOnly) return { data: null, error: null, count: rows.length };
    if (this.want === "many") return { data: rows, error: null };
    if (this.want === "single" && rows.length !== 1) return { data: null, error: { message: `${rows.length} rows` } };
    return { data: rows[0] ?? null, error: null };
  }
  private run(): { data: unknown; error: unknown } {
    const t = (this.db.tables[this.table] ??= []);
    if (this.table === "characters" && this.op === "select" && this.cols) this.db.characterSelects.push(this.cols);
    if (this.table === "characters" && this.db.missingCharacterCols.length) {
      const named = this.db.missingCharacterCols.find((c) => (this.op === "insert" || this.op === "update" ? c in this.payload : new RegExp(`\\b${c}\\b`).test(this.cols)));
      if (named && (this.op === "insert" || this.op === "update")) return { data: null, error: { code: "PGRST204", message: `Could not find the '${named}' column of 'characters' in the schema cache` } };
      if (named) return { data: null, error: { code: "42703", message: `column characters.${named} does not exist` } };
    }
    if (this.table === "character_assets" && this.db.missingCols.length) {
      const named = this.db.missingCols.find((c) => (this.op === "insert" ? c in this.payload : new RegExp(`\\b${c}\\b`).test(this.cols)));
      if (named && this.op === "insert") return { data: null, error: { code: "PGRST204", message: `Could not find the '${named}' column of 'character_assets' in the schema cache` } };
      if (named) return { data: null, error: { code: "42703", message: `column character_assets.${named} does not exist` } };
    }
    if (this.op === "insert") {
      const row: Row = { id: `e0000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`, created_at: new Date(Date.UTC(2026, 9, 3, 12, 0, seq)).toISOString(), ...this.payload };
      if (this.table === "characters") Object.assign(row, { template_id: null, notes: row.notes ?? "", extra: row.extra ?? "", settings: row.settings ?? {}, default_outfit_id: row.default_outfit_id ?? null, avatar_url: null, updated_at: row.created_at, gender: row.gender ?? "woman", ...this.payload });
      if (this.table === "character_assets" && this.db.roleCheck && !this.db.roleCheck.includes(String(row.role))) {
        return { data: null, error: { code: "23514", message: "new row for relation \"character_assets\" violates check constraint \"character_assets_role_check\"" } };
      }
      if (this.twoDefaults([...t, row])) return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint \"character_assets_one_default\"" } };
      if (this.twoActive([...t, row])) return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint \"provider_keys_one_active\"" } };
      t.push(row);
      this.db.writes++;
      log.push(`write:${this.table}:insert`);
      return this.shape([clone(row)]);
    }
    const hit = t.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "update") {
      const after = t.map((r) => (hit.includes(r) ? { ...r, ...clone(this.payload) } : r));
      if (this.twoDefaults(after)) return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint \"character_assets_one_default\"" } };
      if (this.twoActive(after)) return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint \"provider_keys_one_active\"" } };
      for (const r of hit) Object.assign(r, clone(this.payload));
      if (hit.length) this.db.writes++; // a write that matched no row (another user's id) changed nothing
      log.push(`write:${this.table}:update`);
      return this.shape(hit.map(clone));
    }
    if (this.op === "delete") {
      this.db.tables[this.table] = t.filter((r) => !hit.includes(r));
      const ids = hit.map((r) => r.id);
      if (this.table === "characters") {
        this.db.tables.character_assets = this.db.tables.character_assets.filter((a) => !ids.includes(a.character_id)); // cascade
        for (const g of this.db.tables.generations) if (ids.includes(g.character_id)) g.character_id = null; // set null
      }
      if (this.table === "wardrobe_items") for (const c of this.db.tables.characters) if (ids.includes(c.default_outfit_id)) c.default_outfit_id = null;
      if (hit.length) this.db.writes++;
      log.push(`write:${this.table}:delete`);
      return this.shape(hit.map(clone));
    }
    let out = hit.map(clone);
    for (const { col, asc } of [...this.ord].reverse()) {
      out.sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (asc ? 1 : -1));
    }
    out = out.slice(this.from0, this.from0 + this.lim);
    return this.shape(out);
  }
}

// ── the fixture ──────────────────────────────────────────────────────────────────────────────────
const S = "https://storage.realstagram.ai";
const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ARIA = "c0000000-0000-4000-8000-000000000001";
const THEIRS = "c0000000-0000-4000-8000-000000000009";
const id = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [F1, F2, F3, B1, XF] = [1, 2, 3, 4, 9].map(id);
const [O1, O2, BG1, M1, M2, OX] = [11, 12, 13, 14, 15, 19].map(id);
const G1 = "90000000-0000-4000-8000-000000000001";
const ref = (cid: string, f: string, user = UID) => `${S}/characters/${user}/${cid}/refs/${f}`;

function fixture(): FakeDb {
  const db = new FakeDb();
  const ch = (cid: string, name: string, over: Row = {}) => ({ id: cid, user_id: UID, name, gender: "woman", template_id: null, notes: `${name} notes`,
    extra: `${name} extra`, settings: { resolution: "720p" }, default_outfit_id: null, avatar_url: null, created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z", ...over });
  db.tables.characters.push(ch(ARIA, "Aria", { default_outfit_id: O1 }), { ...ch(THEIRS, "Theirs"), user_id: OTHER });
  const as = (aid: string, cid: string, role: string, file: string, isDefault: boolean, sort: number, user = UID) =>
    ({ id: aid, character_id: cid, user_id: user, role, url: ref(cid, file, user), name: file, width: null, height: null, is_default: isDefault, sort, created_at: `2026-09-01T00:00:0${sort}Z` });
  db.tables.character_assets.push(
    as(F1, ARIA, "face", "face.jpg", true, 0), as(F2, ARIA, "face", "face2.jpg", false, 1), as(F3, ARIA, "face", "face3.jpg", false, 2),
    as(B1, ARIA, "body", "body.jpg", true, 0),
    as(XF, THEIRS, "face", "x.jpg", true, 0, OTHER),
  );
  const wi = (wid: string, kind: string, folder: string, file: string, sort: number, user = UID) =>
    ({ id: wid, user_id: user, kind, folder, url: `${S}/wardrobe/${user}/${kind}/${file}`, name: file, width: null, height: null, sort, created_at: "2026-09-01T00:00:00Z" });
  db.tables.wardrobe_items.push(
    // E3: the Library's paths since phase-ap (the kinds are the top folders)
    wi(O1, "outfit", "outfits/gym", "o1.jpg", 0), wi(O2, "outfit", "outfits/gym/summer", "o2.jpg", 0), wi(BG1, "background", "backgrounds", "bg1.jpg", 0),
    wi(M1, "misc", "props", "m1.png", 0), wi(M2, "misc", "props", "m2.png", 1), wi(OX, "outfit", "outfits", "ox.jpg", 0, OTHER),
  );
  db.tables.generations.push({ id: G1, user_id: UID, character_id: ARIA, status: "completed" });
  return db;
}

function fakeGuard(paused = false) {
  return {
    async assertSlot() { log.push("guard:slot"); },
    async assertCanSpend(usd: number, what: string) { log.push(`guard:spend:${what}:${usd}`); },
    stamp() { log.push("guard:stamp"); return { via: { token: "tok", tokenName: "golden", at: "x" } }; },
    async budget() { log.push("guard:budget"); return { capUsd: 0, spentTodayUsd: 0, inFlight: 0, maxInFlight: 0, paused }; },
  };
}
async function harness(db: FakeDb, paused = false, withRead = false, ctxExtra: Obj = {}) {
  const server = new McpServer({ name: "golden", version: "0" });
  const ctx: Any = { userId: UID, tokenId: "tok", tokenName: "golden", admin: db, guard: fakeGuard(paused), ...ctxExtra };
  manage.registerManage(server, ctx);
  if (withRead) read.registerRead(server, ctx);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "golden-client", version: "0" });
  await client.connect(b);
  return {
    client,
    call: async (name: string, args: Obj) => (await client.callTool({ name, arguments: args })) as Any,
    close: async () => { await client.close(); await server.close(); },
  };
}
const text = (r: Any) => String(r?.content?.[0]?.text ?? "");
const sc = (r: Any) => (r?.structuredContent ?? {}) as Any;
const assetsOf = (db: FakeDb, cid: string, role?: string) =>
  db.tables.character_assets.filter((a) => a.character_id === cid && (!role || a.role === role));
const spent = () => log.some((l) => l.startsWith("guard:spend") || l.startsWith("guard:slot"));

// ── A. tools/list ────────────────────────────────────────────────────────────────────────────────
const NAMES = ["character_asset_add", "character_asset_delete", "character_asset_update", "character_create", "character_delete",
  "character_update", "wardrobe_delete", "wardrobe_label", "wardrobe_label_many", "wardrobe_move", "wardrobe_rename_folder", "wardrobe_update"];
{
  const h = await harness(fixture());
  const tools = (await h.client.listTools()).tools as Any[];
  const names = tools.map((t) => t.name).sort();
  check("A list: exactly the twelve manage tools (ten + the two label tools)", JSON.stringify(names) === JSON.stringify(NAMES), names);
  const undescribed = tools.flatMap((t) => [
    ...(t.description?.length > 40 ? [] : [t.name]),
    ...Object.entries(t.inputSchema.properties ?? {}).filter(([, p]: Any) => !p.description).map(([k]) => `${t.name}.${k}`),
  ]);
  check("A every tool and every input field is described", undescribed.length === 0, undescribed);
  for (const n of ["wardrobe_delete", "character_delete", "character_asset_delete"]) {
    const t = tools.find((x) => x.name === n);
    const c = t.inputSchema.properties.confirm;
    check(`A ${n}: confirm is required and const true`, t.inputSchema.required?.includes("confirm") && c?.const === true, c);
    check(`A ${n}: says "Only after the owner asked for this deletion in the chat" and that the file stays`,
      t.description.includes("Only after the owner asked for this deletion in the chat") && /FILE stays on storage/.test(t.description), t.description);
    check(`A ${n}: destructiveHint`, t.annotations?.destructiveHint === true);
  }
  for (const n of ["wardrobe_update", "wardrobe_rename_folder", "wardrobe_move", "wardrobe_label", "wardrobe_label_many", "character_create", "character_update", "character_asset_add", "character_asset_update"]) {
    const t = tools.find((x) => x.name === n);
    check(`A ${n}: not destructive, no confirm`, t.annotations?.destructiveHint === false && !t.inputSchema.properties.confirm);
  }
  const add = tools.find((x) => x.name === "character_asset_add");
  check("A character_asset_add: says it uploads nothing and names presign_upload", /uploads nothing/.test(add.description) && /presign_upload/.test(add.description));
  check("A character_asset_add: role is face | body | expressions | extra (EX1: the four kinds — AR1's solo / full are extras now)", JSON.stringify(add.inputSchema.properties.role.enum) === JSON.stringify(["face", "body", "expressions", "extra"]));
  await h.close();
}

// ── B. refusals: nothing written ─────────────────────────────────────────────────────────────────
{
  const db = fixture();
  const h = await harness(db);
  const before = db.snapshot();
  const writes0 = db.writes;
  const cases: [string, Obj, RegExp][] = [
    ["wardrobe_delete", { ids: [M1] }, /confirm must be true/],
    ["wardrobe_delete", { ids: [M1], confirm: false }, /confirm must be true/],
    ["character_delete", { id: ARIA }, /confirm must be true/],
    ["character_delete", { id: ARIA, confirm: "yes" }, /confirm must be true/],
    ["character_asset_delete", { id: F1 }, /confirm must be true/],
    // foreign ids, every tool
    ["wardrobe_update", { id: OX, name: "mine now" }, /No wardrobe item with that id/],
    ["wardrobe_move", { ids: [OX], folder: "x" }, /not in your wardrobe/],
    ["wardrobe_move", { ids: [M1, OX], folder: "x" }, /Nothing moved: this id is not in your wardrobe/],
    ["wardrobe_delete", { ids: [M1, OX], confirm: true }, /Nothing deleted: this id is not in your wardrobe/],
    ["character_update", { id: THEIRS, notes: "x" }, /No character with that id/],
    ["character_delete", { id: THEIRS, confirm: true }, /No character with that id/],
    ["character_asset_add", { character_id: THEIRS, role: "face", url: `${S}/wardrobe/${UID}/misc/m2.png` }, /No character with that id/],
    ["character_asset_update", { id: XF, is_default: true }, /No character picture with that id/],
    ["character_asset_delete", { id: XF, confirm: true }, /No character picture with that id/],
    // URLs
    ["character_asset_add", { character_id: ARIA, role: "face", url: ref(THEIRS, "x.jpg", OTHER) }, /own pictures on our storage/],
    ["character_asset_add", { character_id: ARIA, role: "face", url: "https://evil.example/x.jpg" }, /own pictures on our storage/],
    ["character_asset_add", { character_id: ARIA, role: "face", url: `${S}/uploads/${UID}/clip.mp4` }, /must be a picture/],
    ["character_update", { id: ARIA, avatar_url: `${S}/uploads/${OTHER}/a.png` }, /own pictures on our storage/],
    // the rest
    ["character_update", { id: ARIA, default_outfit_id: BG1 }, /That outfit is not in your wardrobe/],
    ["character_update", { id: ARIA, default_outfit_id: OX }, /That outfit is not in your wardrobe/],
    ["character_update", { id: ARIA }, /Nothing to change/],
    ["character_update", { id: ARIA, settings: { resolution: "4k" } }, /Invalid|invalid|resolution/],
    ["character_create", { name: "  ", gender: "woman" }, /name must be 1 to 80/],
    ["character_create", { name: "x" }, /gender|Required/],
    ["character_asset_update", { id: F2 }, /Nothing to change/],
    ["character_asset_update", { id: F2, is_default: false }, /Invalid|literal|true/],
    ["wardrobe_update", { id: M1 }, /Nothing to change/],
    ["wardrobe_update", { id: M1, folder: "a/../b" }, /folder is one or more names/],
    ["wardrobe_move", { ids: [M1], folder: "x/../y" }, /folder is one or more names/],
    ["wardrobe_rename_folder", { kind: "outfit", from: "gym", to: "gym/inner" }, /can't move inside itself/],
    ["wardrobe_rename_folder", { kind: "outfit", from: "nowhere", to: "else" }, /Nothing moved: there is no outfit folder "outfits\/nowhere"/],
    ["wardrobe_rename_folder", { kind: "outfit", from: "outfits", to: "clothes" }, /the three top folders \(outfits, backgrounds, props\) keep their names/],
    ["wardrobe_rename_folder", { kind: "shoes", from: "gym", to: "x" }, /Invalid|enum|kind/],
    ["wardrobe_update", { id: "not-a-uuid", name: "x" }, /must be a UUID/],
  ];
  for (const [tool, args, re] of cases) {
    const r = await h.call(tool, args);
    check(`B ${tool} ${JSON.stringify(args).slice(0, 90)} → refused`, r.isError === true && re.test(text(r)), text(r));
  }
  check("B refusals: the database is untouched (no row changed)", db.snapshot() === before && db.writes === writes0, db.writes - writes0);
  check("B refusals: the guard never spent or took a slot", !spent());
  await h.close();
}
{
  // paused: every delete refused before any read of what to delete; edits still work
  const db = fixture();
  const h = await harness(db, true);
  const before = db.snapshot();
  for (const [tool, args] of [["wardrobe_delete", { ids: [M1], confirm: true }], ["character_delete", { id: ARIA, confirm: true }],
    ["character_asset_delete", { id: F1, confirm: true }]] as [string, Obj][]) {
    const r = await h.call(tool, args);
    check(`B paused: ${tool} refused with the switched-off words`, r.isError === true && /switched off.*nothing was deleted/.test(text(r)), text(r));
  }
  check("B paused: nothing deleted", db.snapshot() === before);
  const r = await h.call("wardrobe_update", { id: M2, name: "renamed while paused" });
  check("B paused: an edit (not a delete) still works", !r.isError && sc(r).item?.name === "renamed while paused", text(r));
  await h.close();
}

// ── C. characters ───────────────────────────────────────────────────────────────────────────────
{
  log.length = 0;
  const db = fixture();
  const h = await harness(db);
  const created = await h.call("character_create", { name: " Mcp Golden ", gender: "man", notes: "n", settings: { resolution: "480p", describe: true } });
  const c = sc(created).character;
  check("C create: the list_characters shape, trimmed name, no pictures, has_face false",
    !created.isError && c?.name === "Mcp Golden" && c.gender === "man" && c.has_face === false && c.notes === "n" &&
    JSON.stringify(c.settings) === JSON.stringify({ resolution: "480p", describe: true }) && Array.isArray(c.assets?.face) && c.assets.face.length === 0 &&
    "default_assets" in c && "default_outfit" in c, text(created));
  const NEW = c.id;

  const WURL = `${S}/wardrobe/${UID}/misc/m2.png`;
  const a1 = await h.call("character_asset_add", { character_id: NEW, role: "face", url: WURL, name: " first " });
  check("C asset_add: a wardrobe url (own picture) → the first face, ★ default; character has_face true",
    !a1.isError && sc(a1).asset?.is_default === true && sc(a1).asset?.name === "first" && sc(a1).asset?.sort === 0 && sc(a1).character?.has_face === true &&
    sc(a1).character?.default_assets?.face === sc(a1).asset?.id, text(a1));
  const a2 = await h.call("character_asset_add", { character_id: NEW, role: "face", url: `${S}/generations/${UID}/x/output_0.png`, make_default: true });
  const A1 = sc(a1).asset.id;
  const A2 = sc(a2).asset.id;
  check("C asset_add make_default: the ★ moves, one default per role",
    !a2.isError && sc(a2).asset.is_default === true && sc(a2).asset.sort === 1 && assetsOf(db, NEW, "face").filter((a) => a.is_default).length === 1 &&
    assetsOf(db, NEW, "face").find((a) => a.id === A1)?.is_default === false, text(a2));
  const a3 = await h.call("character_asset_add", { character_id: NEW, role: "body", url: WURL });
  check("C asset_add: the first body is its role's default (roles apart)", sc(a3).asset?.is_default === true && sc(a3).asset?.role === "body", text(a3));

  const re = await h.call("character_asset_update", { id: A1, sort: 5 });
  check("C asset_update sort: reordered; the character lists it last", !re.isError && sc(re).asset.sort === 5 &&
    sc(re).character.assets.face.map((x: Any) => x.id).join() === [A2, A1].join(), text(re));
  const sd = await h.call("character_asset_update", { id: A1, is_default: true });
  check("C asset_update is_default: A1 is the ★, A2 is not", !sd.isError && sc(sd).asset.is_default === true &&
    sc(sd).character.default_assets.face === A1 && assetsOf(db, NEW, "face").find((a) => a.id === A2)?.is_default === false, text(sd));

  // E2 (phase-ar): for_use + label
  const fu = await h.call("character_asset_update", { id: A2, for_use: "alibaba/wan-3.0-prime", label: " 28 Sep sheet " });
  check("E2 asset_update for_use (a catalog family) + label: stored, shown on the picture and in the character",
    !fu.isError && sc(fu).asset.for_use === "alibaba/wan-3.0-prime" && sc(fu).asset.label === "28 Sep sheet" &&
    assetsOf(db, NEW, "face").find((a) => a.id === A2)?.for_use === "alibaba/wan-3.0-prime" &&
    sc(fu).character.assets.face.find((x: Any) => x.id === A2)?.for_use === "alibaba/wan-3.0-prime" &&
    sc(fu).character.assets.face.find((x: Any) => x.id === A1)?.for_use === "any", text(fu));
  const fk = await h.call("character_asset_update", { id: A2, for_use: "Video" });
  check("E2 for_use a kind (any case) → lowercased", sc(fk).asset?.for_use === "video", text(fk));
  const fw = await h.call("character_asset_update", { id: A2, for_use: "qwen21-bfs", label: null });
  check("E2 for_use a GPU worker id; label null clears it", sc(fw).asset?.for_use === "qwen21-bfs" && sc(fw).asset?.label === null, text(fw));
  const writes0 = db.writes;
  const fbad = await h.call("character_asset_update", { id: A2, for_use: "acme/no-such-model" });
  check("E2 for_use an unknown model → words, nothing written", fbad.isError === true && /is not a model id/.test(text(fbad)) && db.writes === writes0, text(fbad));
  const lbad = await h.call("character_asset_update", { id: A2, label: "two\nlines" });
  check("E2 a label on two lines → words, nothing written", lbad.isError === true && /one line/.test(text(lbad)) && db.writes === writes0, text(lbad));
  const fany = await h.call("character_asset_update", { id: A2, for_use: null });
  check("E2 for_use null → any", sc(fany).asset?.for_use === "any", text(fany));
  // EX1 (2026-10-25): the extras — before phase-bp the role check refuses `extra` (23514): words, nothing written; an
  // extra needs its label; after it, an extra is a picture with a label and NEVER a ★ (the first one too), listed under
  // assets.extra; default_assets keeps the three slots; the ★ and an emptied label refused in words
  db.roleCheck = ["face", "body", "expressions", "solo", "full"];
  const w0 = db.writes;
  const xNo = await h.call("character_asset_add", { character_id: NEW, role: "extra", url: WURL, label: "Full sheet" });
  check("EX1 asset_add role extra BEFORE phase-bp: \"Not added: the extras migration is not applied yet\" — an answer in words, not a thrown 500; nothing written",
    xNo.isError === true && text(xNo) === "Not added: the extras migration is not applied yet" && db.writes === w0, text(xNo));
  db.roleCheck = null;
  const xBare = await h.call("character_asset_add", { character_id: NEW, role: "extra", url: WURL });
  const xBlank = await h.call("character_asset_add", { character_id: NEW, role: "extra", url: WURL, label: "   " });
  check("EX1 asset_add an extra with no label (absent or blank) → \"Not added: An extra needs a label.\"; nothing written",
    xBare.isError === true && text(xBare) === "Not added: An extra needs a label." && xBlank.isError === true && text(xBlank) === "Not added: An extra needs a label." && db.writes === w0, [text(xBare), text(xBlank)]);
  const xStar = await h.call("character_asset_add", { character_id: NEW, role: "extra", url: WURL, label: "Full sheet", make_default: true });
  check("EX1 asset_add an extra with make_default → refused in words (an extra is never the main picture); nothing written",
    xStar.isError === true && /An extra is never the main picture/.test(text(xStar)) && db.writes === w0, text(xStar));
  const x1 = await h.call("character_asset_add", { character_id: NEW, role: "extra", url: WURL, label: "Full sheet" });
  const x2 = await h.call("character_asset_add", { character_id: NEW, role: "extra", url: `${S}/generations/${UID}/x/output_0.png`, label: "Tattoo" });
  check("EX1 asset_add extras AFTER phase-bp: role extra, the label kept, no ★ (the first one too); the character lists assets.extra (both); default_assets stays the three slots",
    !x1.isError && sc(x1).asset?.role === "extra" && sc(x1).asset?.is_default === false && sc(x1).asset?.label === "Full sheet" && !x2.isError && sc(x2).asset?.is_default === false &&
    sc(x2).character?.assets?.extra?.length === 2 && JSON.stringify(Object.keys(sc(x2).character?.default_assets ?? {})) === JSON.stringify(["face", "body", "expressions"]),
    text(x2));
  const X1 = String(sc(x1).asset?.id ?? "");
  const w1 = db.writes;
  const uStar = await h.call("character_asset_update", { id: X1, is_default: true });
  const uBlank = await h.call("character_asset_update", { id: X1, label: null });
  check("EX1 asset_update on an extra: is_default → \"Not changed: An extra is never the main picture …\"; label null → \"Not changed: An extra needs a label.\"; nothing written",
    uStar.isError === true && /^Not changed: An extra is never the main picture/.test(text(uStar)) && uBlank.isError === true && text(uBlank) === "Not changed: An extra needs a label." && db.writes === w1, [text(uStar), text(uBlank)]);
  const uName = await h.call("character_asset_update", { id: X1, label: "Full sheet v2" });
  check("EX1 asset_update an extra's label → renamed", !uName.isError && sc(uName).asset?.label === "Full sheet v2", text(uName));
  // a row still carrying an AR1 sheet role (phase-bp not yet run) reads as an extra: "Solo sheet", no ★
  db.tables.character_assets.push({ id: "c0000000-0000-4000-8000-00000000501a", user_id: UID, character_id: NEW, role: "solo", url: WURL, name: null, width: 512, height: 512, is_default: true, sort: 9, created_at: "2026-10-24T10:00:00Z", for_use: "any", label: null });
  const listed = await h.call("character_asset_update", { id: X1, label: "Full sheet v3" }); // answers the character as list_characters shows it
  const mine = sc(listed).character as Obj | undefined;
  const legacy = ((mine?.assets as Obj | undefined)?.extra as Obj[] | undefined)?.find((a) => a.id === "c0000000-0000-4000-8000-00000000501a");
  check("EX1 a legacy solo row (before phase-bp) is listed as an extra: under assets.extra, label \"Solo sheet\", no ★; no assets.solo key",
    !!legacy && legacy.label === "Solo sheet" && legacy.is_default === false && !("solo" in ((mine?.assets as Obj) ?? {})), { legacy, keys: Object.keys((mine?.assets as Obj) ?? {}) });
  const a4 = await h.call("character_asset_add", { character_id: NEW, role: "expressions", url: WURL, for_use: "image", label: "pictures sheet" });
  check("E2 asset_add with for_use + label", !a4.isError && sc(a4).asset?.for_use === "image" && sc(a4).asset?.label === "pictures sheet", text(a4));
  // E3: the picture pre-flight on the character-asset path
  check("E3 asset_add: the picture's size is read from the file and stored", assetsOf(db, NEW, "expressions").at(-1)?.width === 1080 &&
    assetsOf(db, NEW, "expressions").at(-1)?.height === 1350, JSON.stringify(assetsOf(db, NEW, "expressions").at(-1)));
  const n0 = db.tables.character_assets.length;
  const tiny = await h.call("character_asset_add", { character_id: NEW, role: "face", url: `${S}/uploads/${UID}/tiny-face.png` });
  const gif = await h.call("character_asset_add", { character_id: NEW, role: "face", url: `${S}/uploads/${UID}/face.gif` });
  check("E3 asset_add: under 240 px / a GIF → refused with the sentence, nothing written (never upscaled or converted)",
    tiny.isError === true && text(tiny) === "Not added: The picture is 200 × 800 px; a picture must be at least 240 × 240 px. It is never upscaled for you — use a larger one." &&
      gif.isError === true && text(gif) === "Not added: The picture is GIF; the models take JPEG, PNG or WebP — save it as one of those first. Nothing was converted." &&
      db.tables.character_assets.length === n0, `${text(tiny)} | ${text(gif)}`);

  const up = await h.call("character_update", { id: NEW, notes: null, extra: "be bold", settings: { ratio: "9:16" }, default_outfit_id: O2, avatar_url: WURL });
  const u = sc(up).character;
  check("C update: notes cleared, extra set, settings REPLACED, default outfit embedded, avatar set",
    !up.isError && u.notes === "" && u.extra === "be bold" && JSON.stringify(u.settings) === JSON.stringify({ ratio: "9:16" }) &&
    u.default_outfit?.id === O2 && u.avatar_url === WURL, text(up));
  const clr = await h.call("character_update", { id: NEW, default_outfit_id: null, avatar_url: null, settings: null, name: "Renamed" });
  check("C update: nulls clear outfit / avatar / settings; renamed", sc(clr).character?.default_outfit === null && sc(clr).character?.avatar_url === null &&
    JSON.stringify(sc(clr).character?.settings) === "{}" && sc(clr).character?.name === "Renamed", text(clr));

  // a ★ default deleted → the next by sort is promoted
  const d1 = await h.call("character_asset_delete", { id: A1, confirm: true });
  check("C asset_delete of the ★ default: the next by sort (A2) is promoted; the file stays",
    !d1.isError && sc(d1).was_default === true && sc(d1).promoted === A2 && sc(d1).character?.default_assets?.face === A2 &&
    sc(d1).character?.has_face === true && /stays/.test(sc(d1).files) && !sc(d1).warning, text(d1));
  // the last face deleted → has_face false + the warning
  const d2 = await h.call("character_asset_delete", { id: A2, confirm: true });
  check("C asset_delete of the last face: has_face false, promoted null, the warning",
    !d2.isError && sc(d2).character?.has_face === false && sc(d2).promoted === null && /no face picture left/.test(sc(d2).warning ?? ""), text(d2));
  // on the fixture: delete a NON-default → nothing promoted
  const d3 = await h.call("character_asset_delete", { id: F2, confirm: true });
  check("C asset_delete of a non-default: no promotion, F1 stays the ★", sc(d3).was_default === false && sc(d3).promoted === null &&
    sc(d3).character?.default_assets?.face === F1, text(d3));

  const dc = await h.call("character_delete", { id: ARIA, confirm: true });
  check("C character_delete: the row and its pictures are gone (cascade), its video keeps its row with character_id null",
    !dc.isError && sc(dc).deleted?.id === ARIA && sc(dc).pictures_removed === 3 && !db.tables.characters.some((x) => x.id === ARIA) &&
    assetsOf(db, ARIA).length === 0 && db.tables.generations[0].character_id === null && /stays/.test(sc(dc).files), text(dc));
  check("C characters: the other user's rows untouched", db.tables.characters.some((x) => x.id === THEIRS) && db.tables.character_assets.some((x) => x.id === XF));
  check("C characters: deletes and edits never touched the guard's spend / slot", !spent());
  check("C characters: every delete asked the guard whether it is paused", log.filter((l) => l === "guard:budget").length === 4, log.filter((l) => l === "guard:budget").length);
  await h.close();
}

// ── D. wardrobe ─────────────────────────────────────────────────────────────────────────────────
{
  const db = fixture();
  const h = await harness(db);
  const w = (wid: string) => db.tables.wardrobe_items.find((x) => x.id === wid) as Any;
  const u1 = await h.call("wardrobe_update", { id: M2, name: "  Bag  ", folder: "bags" });
  check("D update: renamed (trimmed), moved to bags = props/bags (E3: under its kind's top folder), last there (sort 0)", !u1.isError && sc(u1).item?.name === "Bag" && sc(u1).item?.folder === "props/bags" &&
    w(M2).sort === 0 && JSON.stringify(Object.keys(sc(u1).item).sort()) === JSON.stringify(["folder", "height", "id", "kind", "labels", "made_by", "name", "tags", "unlabelled", "url", "width"]), text(u1));
  const u2 = await h.call("wardrobe_update", { id: M2, sort: -3, name: null });
  check("D update: sort set, name cleared", sc(u2).item?.name === null && w(M2).sort === -3, text(u2));
  check("E3 update: the new folder props/bags got a wardrobe_folders row made_by agent", db.tables.wardrobe_folders?.some((r: Any) => r.path === "props/bags" && r.made_by === "agent" && r.user_id === UID) === true,
    JSON.stringify(db.tables.wardrobe_folders));
  const u3 = await h.call("wardrobe_update", { id: M2, folder: null });
  check("D update: folder null → the kind's top folder (props)", sc(u3).item?.folder === "props", text(u3));

  const rn = await h.call("wardrobe_rename_folder", { kind: "outfit", from: "gym", to: "fitness" });
  check("D rename_folder: gym and gym/summer follow (2 moved); the folders and the items answered",
    !rn.isError && sc(rn).moved === 2 && w(O1).folder === "outfits/fitness" && w(O2).folder === "outfits/fitness/summer" &&
    sc(rn).folders.includes("outfits/fitness/summer") && sc(rn).items.length === 2, text(rn));
  check("D rename_folder: the other user's and other kinds untouched", w(OX).folder === "outfits" && w(M1).folder === "props");

  const mv = await h.call("wardrobe_move", { ids: [M1, BG1, M1], folder: "mcp/tmp" });
  check("D move: two items (dupes dropped), each in its own tab, the folder normalized",
    !mv.isError && sc(mv).moved === 2 && sc(mv).items.length === 2 && w(M1).folder === "props/mcp/tmp" && w(BG1).folder === "backgrounds/mcp/tmp" &&
    w(M1).kind === "misc" && w(BG1).kind === "background", text(mv));
  check("E3 move: each new folder is the agent's (two rows), named in new_folders",
    JSON.stringify([...(sc(mv).new_folders ?? [])].sort()) === JSON.stringify(["backgrounds/mcp/tmp", "props/mcp/tmp"]) &&
      (db.tables.wardrobe_folders ?? []).filter((r: Any) => r.made_by === "agent" && /mcp\/tmp$/.test(r.path)).length === 2, text(mv));
  const mv2 = await h.call("wardrobe_move", { ids: [O2], folder: "gym" });
  check("E3 move into gym (empty since the rename moved gym → fitness): outfits/gym is new again → its row",
    !mv2.isError && w(O2).folder === "outfits/gym" && JSON.stringify(sc(mv2).new_folders) === JSON.stringify(["outfits/gym"]), text(mv2));
  const mv3 = await h.call("wardrobe_move", { ids: [O1], folder: "gym" });
  check("E3 move into a folder that already holds a picture → no folder row", !mv3.isError && !sc(mv3).new_folders && w(O1).folder === "outfits/gym", text(mv3));

  const del = await h.call("wardrobe_delete", { ids: [O1, M1], confirm: true });
  check("D delete: two rows gone; Aria lost her default outfit (named); rows only",
    !del.isError && sc(del).count === 2 && !w(O1) && !w(M1) && sc(del).characters_lost_default_outfit?.[0]?.id === ARIA &&
    db.tables.characters.find((x) => x.id === ARIA)?.default_outfit_id === null && /file stays/i.test(sc(del).files), text(del));
  check("D wardrobe: the guard never spent or took a slot", !spent());
  await h.close();
}

// ── F. wardrobe labels (2026-10-03) ─────────────────────────────────────────────────────────────
// the first entry of Daniel's labelling run (/Volumes/SSD 1TB/AIOFM/wardrobe_labels/labels.json), as the agent sends it
const ENTRY = {
  name: "white-crop-cami-parachute-pants", category: "full outfit", folder: "casual",
  garments: ["white ribbed cropped cami tank top", "white drawstring parachute pants with toggle hems"], footwear: "brown platform thong sandals",
  accessories: [], colors: ["white", "brown"], vibe: "clean girl casual", settings: ["street day", "city", "cafe"], season: ["spring", "summer"],
  coverage: "fitted cropped cami with loose wide-leg pants", tags: ["cami", "parachute pants", "white", "clean girl", "baggy", "cropped", "ribbed", "sandals"],
  quality: "good", notes: "", set: "full set",
};
const ENTRY2 = {
  name: "dark-wash-flared-jeans", category: "bottom", folder: "casual", garments: ["dark wash faded flared jeans"], footwear: null, accessories: [],
  colors: ["dark blue"], vibe: "casual y2k", settings: ["street day", "city"], season: ["spring", "fall", "winter"],
  coverage: "mid-rise fitted flare jeans, full length", tags: ["flared jeans", "dark wash", "denim", "y2k", "fitted", "bootcut"], quality: "good", notes: "", set: "single piece",
};
{
  const h = await harness(fixture());
  const tools = (await h.client.listTools()).tools as Any[];
  const one = tools.find((t) => t.name === "wardrobe_label");
  const many = tools.find((t) => t.name === "wardrobe_label_many");
  check("F schema: labels documents the shape verbatim; tags says lowercase; mode set | merge, default merge",
    one.inputSchema.properties.labels.description.includes(manage.LABEL_SHAPE_WORDS) &&
    manage.LABEL_SHAPE_WORDS.includes('category: "full outfit"|"top"|"bottom"|"swimwear"|"dress"|"accessory"') &&
    manage.LABEL_SHAPE_WORDS.includes("folder (casual|streetwear|lounge|going-out|gym|swim|fall-winter|dress|lingerie)") &&
    /lowercase/.test(one.inputSchema.properties.tags.description) && /not\s+enforced/.test(one.inputSchema.properties.labels.description) &&
    JSON.stringify(one.inputSchema.properties.mode.enum) === JSON.stringify(["set", "merge"]) && one.inputSchema.properties.mode.default === "merge",
    one.inputSchema.properties);
  check("F schema: wardrobe_label_many takes 1–50 items {id, labels?, tags?}",
    many.inputSchema.properties.items.maxItems === 50 && many.inputSchema.properties.items.minItems === 1 &&
    JSON.stringify(Object.keys(many.inputSchema.properties.items.items.properties).sort()) === JSON.stringify(["id", "labels", "tags"]), many.inputSchema.properties.items);
  await h.close();
}
{
  const db = fixture();
  const h = await harness(db, false, true);
  const w = (wid: string) => db.tables.wardrobe_items.find((x) => x.id === wid) as Any;
  // set with a real entry (its tags list inside labels → the tags column)
  const s1 = await h.call("wardrobe_label", { id: O1, labels: ENTRY, mode: "set" });
  const { tags: entryTags, ...entryLabels } = ENTRY;
  check("F label set: a real labels.json entry → labels stored WITHOUT tags, tags in the column, labelled_at stamped, unlabelled gone",
    !s1.isError && JSON.stringify(w(O1).labels) === JSON.stringify(entryLabels) && JSON.stringify(w(O1).tags) === JSON.stringify(entryTags) &&
    typeof w(O1).labelled_at === "string" && sc(s1).item.unlabelled === undefined && sc(s1).item.tags.length === 8 && sc(s1).mode === "set", text(s1));
  // tags with uppercase / spaces / dupes
  const s2 = await h.call("wardrobe_label", { id: O2, tags: [" Ribbed ", "SANDALS", "parachute   Pants", "sandals", "  "], mode: "set" });
  check("F tags normalised: trimmed, lowercased, inner spaces collapsed, dupes and empties dropped",
    !s2.isError && JSON.stringify(w(O2).tags) === JSON.stringify(["ribbed", "sandals", "parachute pants"]) && JSON.stringify(w(O2).labels) === "{}" &&
    sc(s2).item.unlabelled === true, text(s2));
  // merge: labels shallow-merged (null removes), tags unioned
  const m1 = await h.call("wardrobe_label", { id: O1, labels: { vibe: "beach casual", notes: null, extra_key: 1 }, tags: ["Beach", "ribbed"] });
  check("F label merge (the default): vibe replaced, notes removed by null, a new key added, the rest kept; tags unioned (no dupes)",
    !m1.isError && sc(m1).mode === "merge" && w(O1).labels.vibe === "beach casual" && !("notes" in w(O1).labels) && w(O1).labels.extra_key === 1 &&
    w(O1).labels.category === "full outfit" && Array.isArray(w(O1).labels.garments) &&
    JSON.stringify(w(O1).tags) === JSON.stringify([...entryTags, "beach"]), text(m1));
  // set again: labels replaced, tags kept (not given); then tags [] clears
  const s3 = await h.call("wardrobe_label", { id: O1, labels: { name: "only" }, mode: "set" });
  check("F label set twice: labels REPLACED, the tags (not given) kept",
    JSON.stringify(w(O1).labels) === JSON.stringify({ name: "only" }) && w(O1).tags.length === 9, text(s3));
  await h.call("wardrobe_label", { id: O1, tags: [], mode: "set" });
  check("F label set tags []: the tags cleared, labels kept", w(O1).tags.length === 0 && w(O1).labels.name === "only", w(O1));

  // caps + refusals, nothing written
  const before = db.snapshot();
  const big = { notes: "x".repeat(10 * 1024) };
  const refusals: [string, Obj, RegExp][] = [
    ["wardrobe_label", { id: O2, labels: big }, /at most 8 KB as JSON \(this would be 10\.\d KB\)/],
    ["wardrobe_label", { id: O2, tags: Array.from({ length: 41 }, (_, i) => `t${i}`), mode: "set" }, /At most 40 tags per item \(this would make 41\)/],
    ["wardrobe_label", { id: O2, tags: Array.from({ length: 38 }, (_, i) => `t${i}`) }, /At most 40 tags per item \(this would make 41\)/], // merge: 3 + 38
    ["wardrobe_label", { id: O2, tags: ["a".repeat(41)] }, /A tag is at most 40 characters/],
    ["wardrobe_label", { id: O2, mode: "set" }, /Nothing to label/],
    ["wardrobe_label", { id: O2, labels: { tags: "not a list" } }, /labels\.tags must be a list/],
    ["wardrobe_label", { id: OX, tags: ["mine"] }, /Nothing labelled: this id is not in your wardrobe/],
    ["wardrobe_label", { id: O2, tags: ["x"], mode: "replace" }, /Invalid|enum|mode/],
    ["wardrobe_label_many", { items: [{ id: O2, tags: ["x"] }, { id: OX, tags: ["y"] }] }, /Nothing labelled: this id is not in your wardrobe: a0000000-0000-4000-8000-000000000019/],
    ["wardrobe_label_many", { items: [{ id: O2, tags: ["x"] }, { id: M1, labels: big }] }, /Nothing labelled: item 2 \(a0000000-0000-4000-8000-000000000014\): labels are at most 8 KB/],
    ["wardrobe_label_many", { items: [{ id: O2, tags: ["x"] }, { id: O2.toUpperCase(), tags: ["y"] }] }, /an id appears twice/],
    ["wardrobe_label_many", { items: Array.from({ length: 51 }, () => ({ id: O2, tags: ["x"] })) }, /50|too_big|Array must contain at most/],
    ["wardrobe_label_many", { items: [] }, /at least 1|too_small|Array must contain at least/],
  ];
  for (const [tool, args, re] of refusals) {
    const r = await h.call(tool, args);
    check(`F refused: ${tool} ${JSON.stringify(args).slice(0, 80)}`, r.isError === true && re.test(text(r)), text(r));
  }
  check("F refusals: nothing written (the 10 KB blob, 41 tags, a foreign id in a batch, one bad entry, a dupe)", db.snapshot() === before);

  // a batch of two own items
  const b = await h.call("wardrobe_label_many", { items: [{ id: M1, labels: ENTRY2 }, { id: BG1, tags: ["Beach", "sunset"], labels: { category: "accessory", season: ["summer"], quality: "ok", colors: ["Light Blue"] } }], mode: "set" });
  check("F label_many: both written, answered as list_wardrobe shows them",
    !b.isError && sc(b).labelled === 2 && w(M1).labels.category === "bottom" && JSON.stringify(w(M1).tags) === JSON.stringify(ENTRY2.tags) &&
    JSON.stringify(w(BG1).tags) === JSON.stringify(["beach", "sunset"]) && sc(b).items.every((i: Any) => Array.isArray(i.tags) && i.labels), text(b));

  // list_wardrobe filters
  const ids = async (args: Obj) => { const r = await h.call("list_wardrobe", args); return r.isError ? `ERR ${text(r)}` : (sc(r).items as Any[]).map((i) => i.id).sort().join(); };
  await h.call("wardrobe_label", { id: O1, labels: entryLabels, tags: entryTags, mode: "set" });
  check("F filter tags (ALL): ribbed + sandals → O1 and O2", (await ids({ tags: ["ribbed", "sandals"] })) === [O1, O2].sort().join());
  check("F filter tags (ALL) normalised: [\" RIBBED \", \"Cami\"] → O1 only", (await ids({ tags: [" RIBBED ", "Cami"] })) === O1);
  check("F filter any_tags: denim | sunset → M1, BG1", (await ids({ any_tags: ["denim", "sunset"] })) === [M1, BG1].sort().join());
  check("F filter category bottom → M1", (await ids({ category: "Bottom" })) === M1);
  check("F filter season fall → M1 (an element of labels.season)", (await ids({ season: "fall" })) === M1);
  check("F filter setting \"street\" (substring) → O1, M1", (await ids({ setting: "street" })) === [O1, M1].sort().join());
  check("F filter color \"blue\" (substring, case aside) → M1 (dark blue), BG1 (Light Blue)", (await ids({ color: "blue" })) === [M1, BG1].sort().join());
  check("F filter quality ok → BG1", (await ids({ quality: "ok" })) === BG1);
  check("F filter label_folder casual → O1, M1", (await ids({ label_folder: "casual" })) === [O1, M1].sort().join());
  check("F filter unlabelled → O2 (tags only) and M2", (await ids({ unlabelled: true })) === [O2, M2].sort().join());
  check("F filter a tag nobody has → an empty list, not an error", (await ids({ tags: ["sequins"] })) === "");
  check("F filters combine (ALL hold): kind outfit + tags ribbed + category full outfit → O1", (await ids({ kind: "outfit", tags: ["ribbed"], category: "full outfit" })) === O1);
  check("F filters + library folder: folder gym/summer + tags ribbed → O2 only", (await ids({ folder: "gym/summer", tags: ["ribbed"] })) === O2);
  await h.call("wardrobe_label", { id: M2, tags: ['quote " and, comma', "back\\slash {brace}"], mode: "set" });
  check("F filter tags holding a comma / quote / backslash / brace: quoted into the array literal, found", (await ids({ tags: ['quote " and, comma', "back\\slash {brace}"] })) === M2 &&
    wardrobeServer.pgArray(['a,b', 'q"x', "s\\t"]) === '{"a,b","q\\"x","s\\\\t"}');
  await h.call("wardrobe_label", { id: M2, tags: [], mode: "set" });
  check("F filters never see the other user's rows", !(await ids({ unlabelled: true })).includes(OX));
  const all = await h.call("list_wardrobe", { kind: "outfit" });
  const tc = sc(all).tag_counts as Any[];
  check("F tag_counts: the kind's tags, most used first then by name (parachute pants / ribbed / sandals ×2), each {tag, count}",
    tc.slice(0, 3).map((t) => `${t.tag}:${t.count}`).join() === "parachute pants:2,ribbed:2,sandals:2" && tc.find((t) => t.tag === "cami")?.count === 1 && !tc.some((t) => t.tag === "denim"), tc);
  const filtered = await h.call("list_wardrobe", { kind: "outfit", tags: ["cami"] });
  check("F tag_counts are taken before the label filters (the vocabulary), folders unchanged",
    JSON.stringify(sc(filtered).tag_counts) === JSON.stringify(tc) && JSON.stringify(sc(filtered).folders) === JSON.stringify(sc(all).folders) && sc(filtered).count === 1, sc(filtered));
  check("F list_wardrobe items carry labels + tags (+ unlabelled when {})",
    (sc(all).items as Any[]).every((i) => typeof i.labels === "object" && Array.isArray(i.tags)) && (sc(all).items as Any[]).find((i) => i.id === O2).unlabelled === true);
  check("F the labels tools never touched the guard", !spent());
  await h.close();
}
{
  // save_to_wardrobe with labels (act.ts) — one call; the same picture again merges
  const db = fixture();
  const ctx: Any = { admin: db, userId: UID };
  const url = `${S}/uploads/${UID}/look.png`;
  const r1 = await act.saveToWardrobe(ctx, { url, kind: "outfit", folder: "agent", labels: { ...ENTRY, category: "top" }, tags: ["Extra Tag"] }) as Any;
  check("F save_to_wardrobe + labels: the new row lands labelled (inner tags lifted + joined), labelled_at stamped",
    r1.saved === true && r1.item.labels.category === "top" && !("tags" in r1.item.labels) &&
    JSON.stringify(r1.item.tags) === JSON.stringify(["extra tag", ...ENTRY.tags]) && typeof db.tables.wardrobe_items.at(-1)!.labelled_at === "string", r1);
  const r2 = await act.saveToWardrobe(ctx, { url, kind: "outfit", tags: ["more"] }) as Any;
  check("F save_to_wardrobe again with tags: the first item, tags merged in, no new row",
    r2.existed === true && r2.labelled === true && r2.item.id === r1.item.id && r2.item.tags.at(-1) === "more" && r2.item.labels.category === "top" &&
    db.tables.wardrobe_items.filter((x) => x.url === url).length === 1, r2);
  const r3 = await act.saveToWardrobe(ctx, { url, kind: "outfit" }) as Any;
  check("F save_to_wardrobe again without labels: unchanged answer (existed, no labelled key)", r3.existed === true && !("labelled" in r3), r3);
  const n = db.tables.wardrobe_items.length;
  let words = "";
  try { await act.saveToWardrobe(ctx, { url: `${S}/uploads/${UID}/other.png`, kind: "misc", labels: { notes: "x".repeat(9000) } }); } catch (e) { words = String((e as Error).message); }
  check("F save_to_wardrobe with a 9 KB labels blob → refused before anything is written", /Not saved: labels are at most 8 KB/.test(words) && db.tables.wardrobe_items.length === n, words);
  const plain = await act.saveToWardrobe(ctx, { url: `${S}/uploads/${UID}/plain.png`, kind: "misc" }) as Any;
  const ins = db.tables.wardrobe_items.at(-1)!;
  check("F save_to_wardrobe without labels: the insert carries no label columns (the row's defaults); the answer reads {} / []",
    !("labels" in ins) && !("labelled_at" in ins) && JSON.stringify(plain.item.labels) === "{}" && JSON.stringify(plain.item.tags) === "[]", plain);
}
{
  // the finder's search + the defensive reads
  const it = { name: "IMG_0412.jpg", folder: "anna/summer", labels: { ...ENTRY, colors: ["Dark Blue"] }, tags: ENTRY.tags } as Any;
  const m = (q: string, x: Any = it) => wardrobeLib.matchesWardrobeSearch(x, q);
  check("F finder search: \"ribbed sandals\" (two tags) matches", m("ribbed sandals"));
  check("F finder search: case aside, extra spaces", m("  RIBBED   Sandals "));
  check("F finder search: every word must match (\"ribbed boots\" does not)", !m("ribbed boots"));
  check("F finder search: label name / category / colors / vibe match", m("parachute-pants") && m("full outfit") && m("blue") && m("clean girl casual"));
  check("F finder search: garments / coverage / notes do NOT (only tags + name / category / colors / vibe)", !m("toggle") && !m("wide-leg"));
  check("F finder search: the name and the folder still match; empty matches all", m("img_0412") && m("anna/summer") && m(""));
  check("F finder search: an item without labels / tags (an old answer) still searches by name", m("img", { name: "IMG_1.jpg", folder: "" }) && !m("ribbed", { name: "x", folder: "" }));
  const d = wardrobeServer.toWardrobeItem({ id: "x", name: null, folder: "" });
  const bad = wardrobeServer.toWardrobeItem({ id: "y", labels: ["not", "an", "object"], tags: ["ok", 3, null] });
  check("F toWardrobeItem: absent → {} / []; malformed → {} and the strings only",
    JSON.stringify(d.labels) === "{}" && JSON.stringify(d.tags) === "[]" && JSON.stringify(bad.labels) === "{}" && JSON.stringify(bad.tags) === '["ok"]');
  check("F wardrobeDbError: a missing labels column names phase-al", wardrobeServer.wardrobeDbError({ code: "42703", message: 'column wardrobe_items.labels does not exist' }).message === "run supabase/phase-al-wardrobe-labels.sql" &&
    wardrobeServer.wardrobeDbError({ code: "42P01", message: 'relation "wardrobe_items" does not exist' }).message === "run supabase/phase-ad-wardrobe.sql");
}

// ── G. Atlas keys (2026-10-03, opus5-changes/2026-10-03-mcp-atlas) ─────────────────────────────────────
// A fake Atlas answers ONLY api.atlascloud.ai (key-check: 401 for a refused key, 404 = authenticated; balance per
// key); anything else still throws. ATLAS_KEY_SECRET is a golden-only value. Every answer of the section is kept
// and checked at the end: no key value (good or refused), no ciphertext, ever.
{
  process.env.ATLAS_KEY_SECRET = "golden-only-secret-0123456789abcdef";
  const GOOD1 = "atl_golden_GOOD_key_one_11111aaaa";
  const GOOD2 = "atl_golden_GOOD_key_two_22222bbbb";
  const GOOD3 = "atl_golden_GOOD_key_three_333cccc";
  const BAD = "atl_golden_REFUSED_key_0000zzzz";
  const NONET = "atl_golden_NO_NETWORK_key_9999nnnn";
  const THEIR_KEY = "atl_golden_THEIRS_key_77777xxxx";
  const ALL_KEYS = [GOOD1, GOOD2, GOOD3, BAD, NONET, THEIR_KEY];
  const BAL: Record<string, Obj | number> = {
    [GOOD1]: { object: "balance", available: { value: "12.5", currency: "usd" }, cash: { value: "10", currency: "usd" }, bonus: { value: "2", currency: "usd" }, subscription_bonus: { value: "0.5", currency: "usd" }, frozen: { value: "0", currency: "usd" } },
    [GOOD2]: { object: "balance", available: { value: "61.2", currency: "usd" } },
    [GOOD3]: 401,
  };
  const atlasCalls: { url: string; key: string }[] = [];
  globalThis.fetch = (async (input: unknown, init?: { headers?: Record<string, string> }) => {
    const url = String(input);
    if (!url.startsWith("https://api.atlascloud.ai/")) throw new Error(`the golden tried the network: ${url.slice(0, 80)}`);
    const key = String(init?.headers?.Authorization ?? "").replace(/^Bearer /, "");
    atlasCalls.push({ url, key });
    if (key === NONET) throw new TypeError("fetch failed");
    if (url.endsWith("/model/prediction/key-check")) return new Response("{}", { status: key === BAD ? 401 : 404 });
    if (url.endsWith("/public/v1/balance")) {
      const b = BAL[key];
      if (typeof b === "number" || b === undefined) return new Response("{}", { status: typeof b === "number" ? b : 401 });
      return new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  const errLines: string[] = [];
  const origErr = console.error;
  console.error = (...a: unknown[]) => { errLines.push(a.map(String).join(" ")); };

  const answers: string[] = [];
  const db = new FakeDb();
  db.tables.provider_keys = [];
  // another user's key (stored by the store itself, so its ciphertext is real)
  await atlasKeyStore.addAtlasKey(db as Any, OTHER, { key: THEIR_KEY, name: "Theirs" });
  const THEIR_ID = db.tables.provider_keys[0].id as string;
  let paused = false;
  const server = new McpServer({ name: "golden", version: "0" });
  const guard = { ...fakeGuard(), async budget() { log.push("guard:budget"); return { capUsd: 0, spentTodayUsd: 0, inFlight: 0, maxInFlight: 0, paused }; } };
  const ctx: Any = { userId: UID, tokenId: "tok", tokenName: "golden", admin: db, guard };
  atlasTools.registerAtlas(server, ctx);
  const [ta, tb] = InMemoryTransport.createLinkedPair();
  await server.connect(ta);
  const client = new Client({ name: "golden-client", version: "0" });
  await client.connect(tb);
  const call = async (name: string, args: Obj = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as Any;
    answers.push(JSON.stringify(r));
    return r;
  };
  const mineKeys = () => db.tables.provider_keys.filter((k) => k.user_id === UID);
  const liveActive = () => mineKeys().filter((k) => k.active === true && !k.deleted_at);
  log.length = 0;

  // G1 tools/list
  const tools = (await client.listTools()).tools as Any[];
  const names = tools.map((t) => t.name).sort();
  check("G list: exactly the six key tools", JSON.stringify(names) === JSON.stringify([...atlasTools.ATLAS_TOOL_NAMES].sort()), names);
  const undescribed = tools.flatMap((t) => [
    ...(t.description?.length > 40 ? [] : [t.name]),
    ...Object.entries(t.inputSchema.properties ?? {}).filter(([, p]: Any) => !p.description).map(([k]) => `${t.name}.${k}`),
  ]);
  check("G every key tool and input field is described", undescribed.length === 0, undescribed);
  const rm = tools.find((t) => t.name === "remove_key");
  check("G remove_key: confirm required, const true, destructive", rm.inputSchema.required?.includes("confirm") && rm.inputSchema.properties.confirm?.const === true && rm.annotations?.destructiveHint === true, rm.inputSchema);
  check("G remove_key: warns the only key → generates refused (no_key, HTTP 428), the active one → the newest takes over, only after the owner asked",
    /no_key, HTTP 428/.test(rm.description) && /ONLY key/.test(rm.description) && /ACTIVE key makes the newest remaining key active/.test(rm.description) && /Only after the owner asked/.test(rm.description), rm.description);
  check("G reads are readOnly; writes are not", ["list_keys", "key_balance"].every((n) => tools.find((t) => t.name === n).annotations?.readOnlyHint === true) &&
    ["add_key", "rename_key", "activate_key", "remove_key"].every((n) => !tools.find((t) => t.name === n).annotations?.readOnlyHint));
  const addT = tools.find((t) => t.name === "add_key");
  check("G add_key: the key field says it is never shown again; the tool says it is checked first + Settings › Keys",
    /NEVER shown/.test(addT.inputSchema.properties.key.description) && /It is checked first/.test(addT.description) && /Settings › Keys/.test(addT.description));
  check("G activate_key: says exactly one is active and that the next generate bills it", /exactly one is active/.test(tools.find((t) => t.name === "activate_key").description));
  // 2026-10-06 (docs/MODELS.md §3 E — Daniel: "don't mention Atlas anywhere"): no title, description or input
  // description of the six names the provider (the refusal code is no_key)
  const named = tools.flatMap((t) => [t.title ?? "", t.description ?? "", ...Object.values(t.inputSchema.properties ?? {}).map((p: Any) => p.description ?? "")])
    .filter((w: string) => /atlas/i.test(w));
  check("G no title or description names the provider", named.length === 0, named);

  // G2 an account with no key
  const l0 = await call("list_keys");
  check("G no keys: list answers [] + no active + the no_key words", !l0.isError && sc(l0).keys.length === 0 && sc(l0).active === null && /no_key, HTTP 428/.test(sc(l0).next_generate_bills) && /add_key/.test(sc(l0).note), text(l0));
  const b0 = await call("key_balance");
  check("G no keys: key_balance refused in words", b0.isError && /no active key/.test(text(b0)), text(b0));

  // G3 refusals on add: nothing stored
  const n0 = db.tables.provider_keys.length;
  const rBad = await call("add_key", { key: BAD, name: "Bad" });
  check("G add: a refused key → \"Not added: the key was refused\", nothing stored", rBad.isError && text(rBad) === "Not added: the key was refused" && db.tables.provider_keys.length === n0, text(rBad));
  const rNet = await call("add_key", { key: NONET });
  check("G add: the key check unreachable → \"the key could not be checked\", nothing stored", rNet.isError && /the key could not be checked \(no answer\)/.test(text(rNet)) && db.tables.provider_keys.length === n0, text(rNet));
  const calls0 = atlasCalls.length;
  const rLong = await call("add_key", { key: GOOD1, name: "x".repeat(41) });
  check("G add: a 41-character name → refused before Atlas is asked, nothing stored", rLong.isError && /at most 40 characters/.test(text(rLong)) && atlasCalls.length === calls0 && db.tables.provider_keys.length === n0, text(rLong));
  const rShort = await call("add_key", { key: "abc" });
  check("G add: a 3-character key → refused by the schema, nothing stored", rShort.isError && /doesn't look like an API key/.test(text(rShort)) && db.tables.provider_keys.length === n0, text(rShort));

  // G4 the first key: active, default name
  const a1 = await call("add_key", { key: `  ${GOOD1}  ` });
  const K1 = sc(a1).added?.id;
  check("G add the first key: \"API key\", active, last4, the stored row's shape (id, name, last4, active, created_at)",
    !a1.isError && sc(a1).added.name === "API key" && sc(a1).added.active === true && sc(a1).added.last4 === "aaaa" &&
    JSON.stringify(Object.keys(sc(a1).added).sort()) === JSON.stringify(["active", "created_at", "id", "last4", "name"]), text(a1));
  check("G add the first key: the next generate bills it", sc(a1).next_generate_bills === "The next generate bills API key ····aaaa.", sc(a1).next_generate_bills);
  const row1 = mineKeys()[0];
  check("G stored encrypted (v1:…), never the key, last4 kept", String(row1.key_ciphertext).startsWith("v1:") && !String(row1.key_ciphertext).includes(GOOD1) && row1.key_last4 === "aaaa");

  // G5 a second (inactive) and a third (activate: true)
  const a2 = await call("add_key", { key: GOOD2, name: "  Work   key " });
  const K2 = sc(a2).added?.id;
  check("G add a second key: named (trimmed, spaces collapsed), inactive; the first stays active",
    !a2.isError && sc(a2).added.name === "Work key" && sc(a2).added.active === false && sc(a2).active.id === K1, text(a2));
  const a3 = await call("add_key", { key: GOOD3, activate: true });
  const K3 = sc(a3).added?.id;
  check("G add a third with activate: true → \"API key 3\", active; exactly one active",
    !a3.isError && sc(a3).added.name === "API key 3" && sc(a3).active.id === K3 && liveActive().length === 1 && liveActive()[0].id === K3, text(a3));

  // G6 list: balances + this week's spend per key
  const now = Date.now();
  const ago = (d: number) => new Date(now - d * 86_400_000).toISOString();
  db.tables.generations.push(
    { id: "g1", user_id: UID, status: "completed", archived_at: null, created_at: ago(1), keyId: K1, atlas_key_id: K1, atlasUsd: 0.612, wan: true },
    { id: "g2", user_id: UID, status: "completed", archived_at: null, created_at: ago(2), keyId: null, atlas_key_id: K1, atlasUsd: "0.3", upscale: { x: 1 } },
    { id: "g3", user_id: UID, status: "completed", archived_at: null, created_at: ago(3), keyId: K2, atlas_key_id: K2, atlasUsd: 1.26, wan: true },
    { id: "g4", user_id: UID, status: "completed", archived_at: null, created_at: ago(1), keyId: null, atlas_key_id: null, atlasUsd: 0.5, wan: true },
    { id: "g5", user_id: UID, status: "failed", archived_at: null, created_at: ago(1), keyId: K1, atlas_key_id: K1, atlasUsd: 9, wan: true },
    { id: "g6", user_id: UID, status: "completed", archived_at: ago(1), created_at: ago(1), keyId: K1, atlas_key_id: K1, atlasUsd: 9, wan: true },
    { id: "g7", user_id: UID, status: "completed", archived_at: null, created_at: ago(8), keyId: K1, atlas_key_id: K1, atlasUsd: 9, wan: true },
    { id: "g8", user_id: UID, status: "completed", archived_at: null, created_at: ago(1), keyId: K1, atlas_key_id: K1, atlasUsd: 9 },
    { id: "g9", user_id: OTHER, status: "completed", archived_at: null, created_at: ago(1), keyId: THEIR_ID, atlas_key_id: THEIR_ID, atlasUsd: 9, wan: true },
  );
  const l1 = await call("list_keys");
  const ks = sc(l1).keys as Any[];
  const by = (id: string) => ks.find((k) => k.id === id);
  check("G list: three keys, the active one first, ids / names / last4 / active / created_at",
    !l1.isError && ks.length === 3 && ks[0].id === K3 && ks.every((k) => typeof k.created_at === "string" && /^[a-z0-9]{4}$/.test(k.last4)), text(l1));
  check("G list: balances per key (available / cash / bonus = bonus + subscription_bonus / frozen) — one Atlas call per key",
    by(K1).balance?.available === 12.5 && by(K1).balance.cash === 10 && by(K1).balance.bonus === 2.5 && by(K1).balance.frozen === 0 && by(K1).balance.currency === "usd" &&
    by(K2).balance?.available === 61.2 && by(K3).balance === null && by(K3).balance_error === "the key was refused", ks);
  check("G list: this week per key = the Costs rule (completed, unarchived, ≤ 7 days, Wan / upscale, snapshot id else atlas_key_id)",
    by(K1).week_key_usd === 0.912 && by(K1).week_videos === 2 && by(K2).week_key_usd === 1.26 && by(K3).week_key_usd === 0 && by(K3).week_videos === 0 &&
    sc(l1).week.total_key_usd === 2.672 && sc(l1).week.key_not_recorded_usd === 0.5, { ks, week: sc(l1).week });
  check("G list: the next generate bills the active key", sc(l1).next_generate_bills === "The next generate bills API key 3 ····cccc.", sc(l1).next_generate_bills);
  const c1 = atlasCalls.length;
  const l2 = await call("list_keys", { balances: false });
  check("G list balances: false → no Atlas call, no balance fields", !l2.isError && atlasCalls.length === c1 && (sc(l2).keys as Any[]).every((k) => !("balance" in k)), text(l2));

  // G7 key_balance: the ACTIVE key only, ≈ minutes of 480p
  await call("activate_key", { id: K1 });
  const c2 = atlasCalls.length;
  const b1 = await call("key_balance");
  check("G key_balance: the active key's balance, asked with that key only",
    !b1.isError && sc(b1).key.id === K1 && sc(b1).balance.available === 12.5 && atlasCalls.length === c2 + 1 && atlasCalls.at(-1)!.key === GOOD1 && atlasCalls.at(-1)!.url.endsWith("/public/v1/balance"), text(b1));
  check("G key_balance: \"≈ 3.4 minutes of 480p video\" (12.5 / $0.0612 per s / 60)", sc(b1).minutes_of_480p === 3.4 && /≈ 3\.4 minutes of 480p video/.test(sc(b1).summary) && sc(b1).summary.startsWith("API key ····aaaa: $12.5 available"), sc(b1).summary);
  await call("activate_key", { id: K3 });
  const b3 = await call("key_balance");
  check("G key_balance: the active key refused → refused in words naming the key", b3.isError && /The balance of API key 3 ····cccc could not be read: the key was refused/.test(text(b3)), text(b3));
  check("G minutesOf480p: 0 → 0; $61.2 → 16 (whole minutes from 10 up); $1 → 0.2",
    atlasTools.minutesOf480p(0).minutes === 0 && atlasTools.minutesOf480p(61.2).minutes === 16 && atlasTools.minutesOf480p(1).minutes === 0.2);

  // G8 rename
  const rn = await call("rename_key", { id: K2, name: "  Renamed   key " });
  check("G rename: trimmed, saved, the key answered", !rn.isError && sc(rn).key.name === "Renamed key" && mineKeys().find((k) => k.id === K2)!.name === "Renamed key", text(rn));
  const rnUpper = await call("rename_key", { id: K2.toUpperCase(), name: "Work key" });
  check("G rename: an upper-case id works", !rnUpper.isError && sc(rnUpper).key.name === "Work key", text(rnUpper));
  const w0 = db.writes;
  const snapK = JSON.stringify(db.tables.provider_keys);
  const refusals: [string, Obj, RegExp][] = [
    ["rename_key", { id: K2, name: "   " }, /^Not renamed: Give the key a name\.$/],
    ["rename_key", { id: K2, name: "y".repeat(41) }, /at most 40 characters/],
    ["rename_key", { id: THEIR_ID, name: "mine" }, /^Not renamed: That key is not one of yours/],
    ["rename_key", { id: "f0000000-0000-4000-8000-000000000000", name: "x" }, /That key is not one of yours/],
    ["rename_key", { id: "not-a-uuid", name: "x" }, /a UUID from list_keys/],
    ["activate_key", { id: THEIR_ID }, /^Not switched: That key is not one of yours/],
    ["remove_key", { id: K2 }, /confirm must be true/],
    ["remove_key", { id: K2, confirm: false }, /confirm must be true/],
    ["remove_key", { id: THEIR_ID, confirm: true }, /^Not removed: That key is not one of yours/],
  ];
  for (const [tool, args, re] of refusals) {
    const r = await call(tool, args);
    check(`G refused: ${tool} ${JSON.stringify(args).slice(0, 70)}`, r.isError === true && re.test(text(r)), text(r));
  }
  check("G those refusals wrote nothing (theirs untouched too)", db.writes === w0 && JSON.stringify(db.tables.provider_keys) === snapK);

  // G9 activate
  const same = await call("activate_key", { id: K3 });
  check("G activate the active key → already_active, no write", !same.isError && sc(same).already_active === true && db.writes === w0, text(same));
  const sw = await call("activate_key", { id: K2 });
  check("G activate: switched, previous named, the next generate bills it, exactly one active",
    !sw.isError && sc(sw).active.id === K2 && sc(sw).previous.id === K3 && sc(sw).next_generate_bills === "The next generate bills Work key ····bbbb." && liveActive().length === 1 && liveActive()[0].id === K2, text(sw));
  const gak = await atlasKeyStore.getActiveAtlasKey(db as Any, UID);
  check("G the generate path (getActiveAtlasKey) now decrypts that key", gak?.id === K2 && gak?.key === GOOD2);

  // G10 remove
  db.tables.generations.push({ id: "gr", user_id: UID, status: "processing", created_at: ago(0), atlas_key_id: K1 });
  const w1 = db.writes;
  const busy = await call("remove_key", { id: K1, confirm: true });
  check("G remove: a job still running on the key → refused, nothing removed", busy.isError && /Not removed: 1 job is still running on API key ····aaaa/.test(text(busy)) && db.writes === w1 && !mineKeys().find((k) => k.id === K1)!.deleted_at, text(busy));
  db.tables.generations.find((g) => g.id === "gr")!.status = "completed";
  const r1 = await call("remove_key", { id: K1, confirm: true });
  const dead = mineKeys().find((k) => k.id === K1)!;
  check("G remove an inactive key: soft (ciphertext blanked, name + last4 kept), the active one unchanged, no warnings",
    !r1.isError && sc(r1).removed.was_active === false && dead.key_ciphertext === "" && typeof dead.deleted_at === "string" && dead.key_last4 === "aaaa" && sc(r1).active.id === K2 && !sc(r1).warnings, text(r1));
  const r2 = await call("remove_key", { id: K2, confirm: true });
  check("G remove the ACTIVE key: the newest remaining key becomes active, said in a warning",
    !r2.isError && sc(r2).removed.was_active === true && sc(r2).active.id === K3 && /It was the active key: API key 3 ····cccc/.test(sc(r2).warnings?.[0] ?? "") && liveActive().length === 1, text(r2));
  const r3 = await call("remove_key", { id: K3, confirm: true });
  check("G remove the ONLY key: none active, the warning says generates are refused (no_key, HTTP 428)",
    !r3.isError && sc(r3).active === null && /no_key, HTTP 428/.test(sc(r3).warnings?.join(" ") ?? "") && liveActive().length === 0 && sc(r3).keys.length === 0, text(r3));
  check("G after it, the generate path has no key (the act tools answer no_key)", (await atlasKeyStore.getActiveAtlasKey(db as Any, UID)) === null);
  const l3 = await call("list_keys");
  check("G list after: no keys, the removed ones by name, their week spend kept under week.removed_keys",
    !l3.isError && sc(l3).keys.length === 0 && sc(l3).removed_keys.length === 3 && sc(l3).week.removed_keys.find((k: Any) => k.id === K1)?.week_key_usd === 0.912, text(l3));
  const again = await call("remove_key", { id: K1, confirm: true });
  check("G remove a removed key → not yours (nothing changes)", again.isError && /That key is not one of yours/.test(text(again)), text(again));

  // G11 paused: writes refused, reads allowed
  await atlasKeyStore.addAtlasKey(db as Any, UID, { key: GOOD1, name: "Back" });
  const K4 = mineKeys().find((k) => !k.deleted_at)!.id as string;
  paused = true;
  const w2 = db.writes;
  const c3 = atlasCalls.length;
  const pz: [string, Obj][] = [["add_key", { key: GOOD2 }], ["rename_key", { id: K4, name: "x" }], ["activate_key", { id: K4 }], ["remove_key", { id: K4, confirm: true }]];
  for (const [tool, args] of pz) {
    const r = await call(tool, args);
    check(`G paused: ${tool} refused`, r.isError && text(r) === atlasTools.ATLAS_PAUSED, text(r));
  }
  check("G paused: nothing written, Atlas never asked", db.writes === w2 && atlasCalls.length === c3);
  const pl = await call("list_keys");
  const pb = await call("key_balance");
  check("G paused: list_keys and key_balance still answer", !pl.isError && sc(pl).keys.length === 1 && !pb.isError && sc(pb).key.id === K4, `${text(pl)} ${text(pb)}`);
  paused = false;

  // G12 the extracted balance core = the route's old answer
  const bal = await atlasKeyStore.getAtlasKeyBalances(db as Any, UID);
  check("G getAtlasKeyBalances (the balance route's core): ids + numbers in the route's shape", JSON.stringify(bal) === JSON.stringify([{ id: K4, ok: true, balance: 12.5, cash: 10, bonus: 2.5, frozen: 0, currency: "usd" }]), bal);
  mineKeys().find((k) => k.id === K4)!.key_ciphertext = "v1:AAAA";
  const unreadable = await atlasKeyStore.getAtlasKeyBalances(db as Any, UID);
  check("G getAtlasKeyBalances: an undecryptable key → { ok: false, error: \"key unreadable on this server — paste it again\" }",
    JSON.stringify(unreadable) === JSON.stringify([{ id: K4, ok: false, error: "key unreadable on this server — paste it again" }]), unreadable);
  const ub = await call("key_balance");
  check("G key_balance on an undecryptable active key → refused, says paste it again", ub.isError && /cannot be read on this server/.test(text(ub)), text(ub));

  // G13 never the key
  const leaked = answers.filter((a) => ALL_KEYS.some((k) => a.includes(k)) || /key_ciphertext|"v1:/.test(a));
  check(`G NEVER the key: none of ${answers.length} answers carries a key value or a ciphertext`, leaked.length === 0, leaked[0]);
  check("G NEVER the key: none of the server's log lines carries one", !errLines.some((l) => ALL_KEYS.some((k) => l.includes(k))), errLines);
  check("G the key tools never touched the spend guard", !spent());
  check("G another user's key was never changed", db.tables.provider_keys.find((k) => k.id === THEIR_ID)!.active === true && !db.tables.provider_keys.find((k) => k.id === THEIR_ID)!.deleted_at);

  console.error = origErr;
  globalThis.fetch = (async (input: unknown) => { throw new Error(`the golden tried the network: ${String(input).slice(0, 80)}`); }) as typeof fetch;
  await client.close();
  await server.close();
}

// ── E. the McpRefusal path stays quiet (sanity) ─────────────────────────────────────────────────
check("E McpRefusal is the refusal class the tools throw", new McpRefusal("x") instanceof Error);

// ── OF1. the owner-id set: a picture under a former owner's id ──────────────────────────────────────────────────
{
  const db = fixture();
  const former = `${S}/wardrobe/${OTHER}/misc/m2.png`;
  const h = await harness(db, false, false, { ownerIds: [UID, OTHER] });
  const add = await h.call("character_asset_add", { character_id: ARIA, role: "face", url: former });
  check("OF1 character_asset_add: a former owner's picture + the ctx's set → added (its own url kept, this user's row)",
    !add.isError && sc(add).asset?.url === former, text(add));
  const upd = await h.call("character_update", { id: ARIA, avatar_url: `${S}/uploads/${OTHER}/a.png` });
  check("OF1 character_update: a former owner's avatar_url + the set → accepted", !upd.isError && sc(upd).character?.avatar_url === `${S}/uploads/${OTHER}/a.png`, text(upd));
  const third = await h.call("character_update", { id: ARIA, avatar_url: `${S}/uploads/33333333-3333-4333-8333-333333333333/a.png` });
  check("OF1 character_update: an id outside the set stays refused", third.isError === true && /own pictures on our storage/.test(text(third)), text(third));
  await h.close();
  const h0 = await harness(db);
  const no = await h0.call("character_asset_add", { character_id: ARIA, role: "face", url: former });
  const no2 = await h0.call("character_update", { id: ARIA, avatar_url: `${S}/uploads/${OTHER}/a.png` });
  check("OF1 character_asset_add / character_update: WITHOUT the set the same pictures are refused",
    no.isError === true && /own pictures on our storage/.test(text(no)) && no2.isError === true && /own pictures on our storage/.test(text(no2)), `${text(no)} | ${text(no2)}`);
  await h0.close();
}

// ── WD1. who did it: the adds carry the token's person ──────────────────────────────────────────────────────────────
{
  const PERSON = "33333333-3333-4333-8333-333333333333"; // a member seat acting for UID's account (the token's person)
  const pic = `${S}/wardrobe/${UID}/misc/m2.png`;
  const db = fixture();
  const h = await harness(db, false, true, { actorId: PERSON, actorColumns: true });
  const add = await h.call("character_asset_add", { character_id: ARIA, role: "face", url: pic });
  const row = db.tables.character_assets.find((a) => a.id === sc(add).asset?.id);
  check("WD1 character_asset_add: the row carries added_by = the token's person, user_id = the account", !add.isError && row?.added_by === PERSON && row?.user_id === UID, row);
  check("WD1 the MCP's asset view is unchanged (no added_by in its shape)", !add.isError && !("added_by" in (sc(add).asset ?? {})) && !JSON.stringify(sc(add)).includes(PERSON), sc(add));
  const made = await h.call("character_create", { name: "Wd One", gender: "woman" });
  const crow = db.tables.characters.find((c) => c.id === sc(made).character?.id);
  check("WD1 character_create: characters.created_by = the token's person (the route's rule)", !made.isError && crow?.created_by === PERSON && crow?.user_id === UID, crow);
  const one = await charactersServer.getCharacterForUser(db as Any, UID, ARIA);
  check("WD1 the character read carries each asset's added_by (the new one: the person; the older ones: none recorded)",
    one?.assets.face.find((a) => a.id === row?.id)?.added_by === PERSON && one?.assets.face.filter((a) => a.id !== row?.id).every((a) => (a.added_by ?? null) === null), one?.assets.face.map((a) => [a.id, a.added_by]));
  await h.close();
  // before phase-by (no actor columns): nothing stamped
  const db0 = fixture();
  const h0 = await harness(db0, false, false, { actorId: PERSON, actorColumns: false });
  const a0 = await h0.call("character_asset_add", { character_id: ARIA, role: "face", url: pic });
  const m0 = await h0.call("character_create", { name: "Wd Two", gender: "woman" });
  const r0 = db0.tables.character_assets.find((a) => a.id === sc(a0).asset?.id);
  const c0 = db0.tables.characters.find((c) => c.id === sc(m0).character?.id);
  check("WD1 before phase-by (actorColumns false): no added_by / created_by key is written", !!r0 && !("added_by" in r0) && !!c0 && !("created_by" in c0), [r0, c0]);
  await h0.close();
  // before phase-cd: the column refused → the insert again without it (once, one warning), the reads again without it
  const db1 = fixture();
  db1.missingCols = ["added_by"];
  const warns: string[] = [];
  const origWarn = console.warn;
  console.warn = (...a: unknown[]) => void warns.push(a.map(String).join(" "));
  const h1 = await harness(db1, false, true, { actorId: PERSON, actorColumns: true });
  const n1 = db1.tables.character_assets.length;
  const a1 = await h1.call("character_asset_add", { character_id: ARIA, role: "face", url: pic });
  const a2 = await h1.call("character_asset_add", { character_id: ARIA, role: "body", url: pic });
  const r1 = db1.tables.character_assets.find((a) => a.id === sc(a1).asset?.id);
  check("WD1 before phase-cd: the insert refused for added_by goes again without it — both pictures added, no added_by, ONE warning naming the file",
    !a1.isError && !a2.isError && !!r1 && !("added_by" in r1) && db1.tables.character_assets.length === n1 + 2 &&
      warns.filter((w) => w.includes("supabase/phase-cd-character-assets-added-by.sql")).length === 1, { a1: text(a1), warns });
  const list = await h1.call("list_characters", {});
  const one1 = await charactersServer.getCharacterForUser(db1 as Any, UID, ARIA);
  const all1 = await charactersServer.listCharactersForUser(db1 as Any, UID);
  check("WD1 before phase-cd: the character reads go again without the column — list_characters answers, the assets carry no added_by",
    !list.isError && !!one1 && one1.assets.face.length >= 1 && one1.assets.face.every((a) => !("added_by" in a)) && all1.length >= 1 && all1.every((c) => Object.values(c.assets).flat().every((a) => !("added_by" in a))), text(list).slice(0, 200));
  console.warn = origWarn;
  await h1.close();
  const src = (await import("node:fs")).readFileSync("src/app/api/characters/assets/route.ts", "utf8");
  check("WD1 the assets route's POST stamps the signed-in person (team.ts actorOf)", /addedBy: actorOf\(user\),/.test(src) && /import \{ actorOf \} from "@\/lib\/team";/.test(src));
}

// ── K2. her Krea 2 LoRA by name: any seat ───────────────────────────────────────────────────────────────────────────
{
  const L = await import("@/lib/krea2Loras");
  const T = await import("@/lib/team");
  const h0 = await harness(fixture());
  const tool = ((await h0.client.listTools()).tools as Any[]).find((t) => t.name === "character_update");
  const lp = tool?.inputSchema?.properties?.lora;
  const inner = (lp?.anyOf ?? [lp]).find((x: Any) => x?.type === "object") ?? lp;
  // REPIN (any seat): the tool's words name the Krea 2 LoRA and no owner rule (was: "Krea 2 LoRA (an owner's token only)")
  check("K2 character_update: `lora` optional + nullable, described; its name / strength / trigger described (the ids named); the tool's words name the Krea 2 LoRA, no owner rule",
    !!lp && !tool.inputSchema.required?.includes("lora") && typeof lp.description === "string" && /Krea 2 LoRA/.test(lp.description) &&
      ["name", "strength", "trigger"].every((k) => typeof inner?.properties?.[k]?.description === "string") && L.KREA2_LORA_IDS.every((id) => inner.properties.name.description.includes(id)) &&
      /thumbnail or Krea 2 LoRA\. Only the fields you give change\./.test(tool.description) && !/owner/i.test(`${tool.description} ${lp.description}`), { lp, d: tool?.description });
  await h0.close();

  const db = fixture();
  db.tables.characters[0].avatar_url = `${S}/characters/${UID}/${ARIA}/refs/thumb.jpg`;
  db.tables.characters[0].agency_names = ["Aria O"];
  const h = await harness(db, false, true);
  const row = () => db.tables.characters.find((c) => c.id === ARIA)!;
  const cols = () => [row().lora_name ?? null, row().lora_strength ?? null, row().lora_trigger ?? null];
  const set1 = await h.call("character_update", { id: ARIA, lora: { name: "anna_lush" } });
  check("K2 owner: lora { name } → the three columns (strength 1, the LoRA's own trigger); the answer's `lora` shows them",
    !set1.isError && JSON.stringify(cols()) === JSON.stringify(["anna_lush", 1, "anna lush"]) && JSON.stringify(sc(set1).character?.lora) === JSON.stringify({ name: "anna_lush", strength: 1, trigger: "anna lush" }), [text(set1), cols()]);
  // REPIN K2c (the baked set is anna_lush · katzu; Katzu's trigger "katzu"): the given trigger "katzu, film" (was "ariaof, film")
  const set2 = await h.call("character_update", { id: ARIA, lora: { name: "katzu", strength: 0.7, trigger: "katzu, film" } });
  check("K2 owner: a given strength / trigger kept", !set2.isError && JSON.stringify(cols()) === JSON.stringify(["katzu", 0.7, "katzu, film"]), [text(set2), cols()]);
  const w0 = db.writes;
  const bad = await h.call("character_update", { id: ARIA, lora: { name: "hina_aoki" } });
  const bad2 = await h.call("character_update", { id: ARIA, lora: { name: "katzu", strength: 3 } });
  const bad3 = await h.call("character_update", { id: ARIA, lora: { name: "https://huggingface.co/a/b/resolve/main/x.safetensors" } });
  // K2c: aria / elena are no longer baked — refused like any unknown name (folded into this check)
  const bad4 = await h.call("character_update", { id: ARIA, lora: { name: "aria" } });
  const bad5 = await h.call("character_update", { id: ARIA, lora: { name: "elena" } });
  check("K2 owner: a name not in the image → \"Not changed: That LoRA is not in the image.\" (a link, aria and elena too — K2c); a strength over 2 refused; nothing written",
    bad.isError === true && text(bad) === "Not changed: That LoRA is not in the image." && bad2.isError === true && bad3.isError === true && text(bad3) === "Not changed: That LoRA is not in the image." &&
      [bad4, bad5].every((b) => b.isError === true && text(b) === "Not changed: That LoRA is not in the image.") &&
      db.writes === w0 && JSON.stringify(cols()) === JSON.stringify(["katzu", 0.7, "katzu, film"]), [text(bad), text(bad2), text(bad3), text(bad4), text(bad5)]);
  const listed = await h.call("list_characters", {});
  const aria = (sc(listed).characters as Obj[] | undefined)?.find((c) => c.id === ARIA);
  check("K2 list_characters shows her `lora` { name, strength, trigger }", JSON.stringify(aria?.lora) === JSON.stringify({ name: "katzu", strength: 0.7, trigger: "katzu, film" }), aria?.lora);
  const clr = await h.call("character_update", { id: ARIA, lora: null });
  check("K2 owner: lora null clears all three; the answer's `lora` null", !clr.isError && JSON.stringify(cols()) === JSON.stringify([null, null, null]) && sc(clr).character?.lora === null, [text(clr), cols()]);
  await h.close();

  // a MEMBER's token (Daniel's own seat in the team is one): sets and clears her LoRA like any edit. REPIN (any seat — was: refused in
  // TEAM_COPY.loraOwnerOnly's words, nothing read or written); the owner words are gone from TEAM_COPY
  const dbm = fixture();
  const hm = await harness(dbm, false, false, { role: "member", actorId: "33333333-3333-4333-8333-333333333333" });
  const mrow = () => dbm.tables.characters.find((c) => c.id === ARIA)!;
  const m1 = await hm.call("character_update", { id: ARIA, lora: { name: "anna_lush" } });
  const m1cols = [mrow().lora_name, mrow().lora_strength, mrow().lora_trigger];
  const m2 = await hm.call("character_update", { id: ARIA, lora: null, notes: "x" });
  check("K2 a MEMBER's token sets her LoRA (anna_lush · 1 · \"anna lush\") and clears it with null beside another field — no owner rule (TEAM_COPY carries no loraOwnerOnly)",
    !m1.isError && JSON.stringify(m1cols) === JSON.stringify(["anna_lush", 1, "anna lush"]) && JSON.stringify(sc(m1).character?.lora) === JSON.stringify({ name: "anna_lush", strength: 1, trigger: "anna lush" }) &&
      !m2.isError && mrow().lora_name === null && mrow().notes === "x" && sc(m2).character?.lora === null && !("loraOwnerOnly" in T.TEAM_COPY), [text(m1), text(m2), m1cols]);
  const m3 = await hm.call("character_update", { id: ARIA, lora: { name: "hina_aoki" } });
  check("K2 a MEMBER's unknown name → the same words as anyone's (\"Not changed: That LoRA is not in the image.\")", m3.isError === true && text(m3) === "Not changed: That LoRA is not in the image.", text(m3));
  await hm.close();

  // before phase-cf: the reads go again without the lora_* columns — the thumbnail and the agency names KEPT; a lora write in words
  const dbf = fixture();
  dbf.missingCharacterCols = ["lora_name", "lora_strength", "lora_trigger"];
  dbf.tables.characters[0].avatar_url = `${S}/characters/${UID}/${ARIA}/refs/thumb.jpg`;
  dbf.tables.characters[0].agency_names = ["Aria O"];
  const errs: string[] = [];
  const origErr = console.error;
  console.error = (...a: unknown[]) => void errs.push(a.map(String).join(" "));
  const hf = await harness(dbf, false, true);
  const lf = await hf.call("list_characters", {});
  const one = await charactersServer.getCharacterForUser(dbf as Any, UID, ARIA);
  const all = await charactersServer.listCharactersForUser(dbf as Any, UID);
  const a0 = (sc(lf).characters as Obj[] | undefined)?.find((c) => c.id === ARIA);
  const both = dbf.characterSelects.filter((c) => /avatar_url/.test(c));
  check("K2 before phase-cf: list_characters answers; her thumbnail + agency names KEPT, lora null (getCharacterForUser + listCharactersForUser); each read asked WITH lora_* and again with the avatar columns (never the base columns)",
    !lf.isError && a0?.avatar_url === dbf.tables.characters[0].avatar_url && a0?.lora === null && one?.avatar_url === dbf.tables.characters[0].avatar_url && JSON.stringify(one?.agency_names) === JSON.stringify(["Aria O"]) &&
      one?.lora_name === null && all.find((c) => c.id === ARIA)?.avatar_url === dbf.tables.characters[0].avatar_url && JSON.stringify(all.find((c) => c.id === ARIA)?.agency_names) === JSON.stringify(["Aria O"]) &&
      both.length >= 6 && both.every((c, i) => (i % 2 === 0 ? /lora_name, lora_strength, lora_trigger$/.test(c) : /avatar_url, agency_names$/.test(c))), { a0, both });
  const wf = dbf.writes;
  const lw = await hf.call("character_update", { id: ARIA, lora: { name: "katzu" } }); // REPIN K2c: katzu (was aria — no longer baked)
  const nw = await hf.call("character_update", { id: ARIA, notes: "still fine" });
  check("K2 before phase-cf: a lora write → refused naming supabase/phase-cf-character-lora.sql, nothing written; an edit without lora goes on as before",
    lw.isError === true && text(lw) === "run supabase/phase-cf-character-lora.sql" && !nw.isError && sc(nw).character?.notes === "still fine" && dbf.writes === wf + 1, [text(lw), text(nw)]);
  console.error = origErr;
  await hf.close();
  const E = (code: string, message: string) => charactersServer.charactersDbError({ code, message }).message;
  check("K2 charactersDbError: Postgres' and PostgREST's words for a lora_* column → the phase-cf words; avatar_url / agency_names / added_by keep theirs", [
    E("42703", "column characters.lora_name does not exist"), E("PGRST204", "Could not find the 'lora_trigger' column of 'characters' in the schema cache"), E("42703", "column characters.lora_strength does not exist"),
    E("42703", "column characters.avatar_url does not exist"), E("42703", "column characters.agency_names does not exist"), E("42703", "column character_assets.added_by does not exist"),
  ].join(" | ") === ["run supabase/phase-cf-character-lora.sql", "run supabase/phase-cf-character-lora.sql", "run supabase/phase-cf-character-lora.sql", "run supabase/phase-af-character-avatar.sql",
    "run supabase/phase-aq-character-agency-names.sql", "run supabase/phase-cd-character-assets-added-by.sql"].join(" | "));
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
process.exit(0);
