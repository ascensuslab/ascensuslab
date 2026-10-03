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
const { McpRefusal } = await import("@/lib/mcp/types");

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
  select() { return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(r[c])); return this; }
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
  private shape(rows: Row[]): { data: unknown; error: unknown } {
    if (this.want === "many") return { data: rows, error: null };
    if (this.want === "single" && rows.length !== 1) return { data: null, error: { message: `${rows.length} rows` } };
    return { data: rows[0] ?? null, error: null };
  }
  private run(): { data: unknown; error: unknown } {
    const t = (this.db.tables[this.table] ??= []);
    if (this.op === "insert") {
      const row: Row = { id: `e0000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`, created_at: new Date(Date.UTC(2026, 9, 3, 12, 0, seq)).toISOString(), ...this.payload };
      if (this.table === "characters") Object.assign(row, { template_id: null, notes: row.notes ?? "", extra: row.extra ?? "", settings: row.settings ?? {}, default_outfit_id: row.default_outfit_id ?? null, avatar_url: null, updated_at: row.created_at, gender: row.gender ?? "woman", ...this.payload });
      if (this.twoDefaults([...t, row])) return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint \"character_assets_one_default\"" } };
      t.push(row);
      this.db.writes++;
      log.push(`write:${this.table}:insert`);
      return this.shape([clone(row)]);
    }
    const hit = t.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "update") {
      const after = t.map((r) => (hit.includes(r) ? { ...r, ...clone(this.payload) } : r));
      if (this.twoDefaults(after)) return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint \"character_assets_one_default\"" } };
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
    wi(O1, "outfit", "gym", "o1.jpg", 0), wi(O2, "outfit", "gym/summer", "o2.jpg", 0), wi(BG1, "background", "", "bg1.jpg", 0),
    wi(M1, "misc", "props", "m1.png", 0), wi(M2, "misc", "", "m2.png", 0), wi(OX, "outfit", "", "ox.jpg", 0, OTHER),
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
async function harness(db: FakeDb, paused = false, withRead = false) {
  const server = new McpServer({ name: "golden", version: "0" });
  const ctx: Any = { userId: UID, tokenId: "tok", tokenName: "golden", admin: db, guard: fakeGuard(paused) };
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
  check("A character_asset_add: role is face | body | expressions", JSON.stringify(add.inputSchema.properties.role.enum) === JSON.stringify(["face", "body", "expressions"]));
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
    ["wardrobe_rename_folder", { kind: "outfit", from: "nowhere", to: "else" }, /Nothing moved: the outfit tab has no folder "nowhere"/],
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
  const u1 = await h.call("wardrobe_update", { id: M2, name: "  Bag  ", folder: "props" });
  check("D update: renamed (trimmed), moved to props, last there (sort 1)", !u1.isError && sc(u1).item?.name === "Bag" && sc(u1).item?.folder === "props" &&
    w(M2).sort === 1 && JSON.stringify(Object.keys(sc(u1).item).sort()) === JSON.stringify(["folder", "height", "id", "kind", "labels", "name", "tags", "unlabelled", "url", "width"]), text(u1));
  const u2 = await h.call("wardrobe_update", { id: M2, sort: -3, name: null });
  check("D update: sort set, name cleared", sc(u2).item?.name === null && w(M2).sort === -3, text(u2));
  const u3 = await h.call("wardrobe_update", { id: M2, folder: null });
  check("D update: folder null → the top", sc(u3).item?.folder === "", text(u3));

  const rn = await h.call("wardrobe_rename_folder", { kind: "outfit", from: "gym", to: "fitness" });
  check("D rename_folder: gym and gym/summer follow (2 moved); the folders and the items answered",
    !rn.isError && sc(rn).moved === 2 && w(O1).folder === "fitness" && w(O2).folder === "fitness/summer" &&
    sc(rn).folders.includes("fitness/summer") && sc(rn).items.length === 2, text(rn));
  check("D rename_folder: the other user's and other kinds untouched", w(OX).folder === "" && w(M1).folder === "props");

  const mv = await h.call("wardrobe_move", { ids: [M1, BG1, M1], folder: "mcp/tmp" });
  check("D move: two items (dupes dropped), each in its own tab, the folder normalized",
    !mv.isError && sc(mv).moved === 2 && sc(mv).items.length === 2 && w(M1).folder === "mcp/tmp" && w(BG1).folder === "mcp/tmp" &&
    w(M1).kind === "misc" && w(BG1).kind === "background", text(mv));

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

// ── E. the McpRefusal path stays quiet (sanity) ─────────────────────────────────────────────────
check("E McpRefusal is the refusal class the tools throw", new McpRefusal("x") instanceof Error);

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
process.exit(0);
