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
//   npx tsx scripts/mcp-manage-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
delete process.env.CLOUDFLARE_R2_PUBLIC_URL;
globalThis.fetch = (async (input: unknown) => {
  throw new Error(`the golden tried the network: ${String(input).slice(0, 80)}`);
}) as typeof fetch;

const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
const manage = await import("@/lib/mcp/tools/manage");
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
async function harness(db: FakeDb, paused = false) {
  const server = new McpServer({ name: "golden", version: "0" });
  const ctx: Any = { userId: UID, tokenId: "tok", tokenName: "golden", admin: db, guard: fakeGuard(paused) };
  manage.registerManage(server, ctx);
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
  "character_update", "wardrobe_delete", "wardrobe_move", "wardrobe_rename_folder", "wardrobe_update"];
{
  const h = await harness(fixture());
  const tools = (await h.client.listTools()).tools as Any[];
  const names = tools.map((t) => t.name).sort();
  check("A list: exactly the ten manage tools", JSON.stringify(names) === JSON.stringify(NAMES), names);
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
  for (const n of ["wardrobe_update", "wardrobe_rename_folder", "wardrobe_move", "character_create", "character_update", "character_asset_add", "character_asset_update"]) {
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
    w(M2).sort === 1 && JSON.stringify(Object.keys(sc(u1).item).sort()) === JSON.stringify(["folder", "height", "id", "kind", "name", "url", "width"]), text(u1));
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

// ── E. the McpRefusal path stays quiet (sanity) ─────────────────────────────────────────────────
check("E McpRefusal is the refusal class the tools throw", new McpRefusal("x") instanceof Error);

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
process.exit(0);
