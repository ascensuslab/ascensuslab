// MCP sent + notes golden (2026-10-06, opus5-changes/2026-10-07-models/g-sent-notes; docs/MCP.md "Sent + notes") —
// offline, free, NO network (every fetch throws), the database an in-memory fake (supabase-js's builder: the selects'
// JSON paths, not / is, update … select, the status condition), the MCP protocol over the SDK's InMemoryTransport.
//   A  the pure shapes (src/lib/jobNotes.ts): readSent, sentTitle / sentWho, withSent, cleanNote / noteParams, withNote,
//      jobNotes on a Wan row / a carousel slide / a model run / a plain row / a note written later, whyLine
//   B  tools/list (buildServer — the real registration): 74 tools (54 + the 17 workflow tools, 2026-10-07: + delete_workflow / restore_workflow, RAW S5;
//      + E2 2026-10-12: mark_done, unmark_done, get_copy_job; + A1 the 4 review tools, E3 export_zip, E4 list_agency_names = 80), mark_sent + set_job_note described field by field,
//      `note` (optional, ≤ 2,000, described) on generate_video / upscale_video / generate_carousel / run_model, no
//      provider name anywhere in the list
//   C  mark_sent: done rows marked (by "agent", the token's name, only params.sent written, on the status condition),
//      already sent → unchanged (the first mark stands), queued / running / failed → skipped (not written), a foreign
//      id → the whole call refused and nothing written, a row that left "completed" under the write → skipped, unmark
//      (the key removed), the schema's 1–50 UUIDs; the route's core without `strict` (missing listed), userDisplayName
//   D  set_job_note: set (params.note + noteBy, nothing else), a model run's run.note in step, clear (""), in flight →
//      refused (nothing written), a foreign id, the 2,000 cap
//   E  jobView `sent` + `notes` (get_job), list_jobs {sent: true | false | omitted}
//   npx tsx scripts/mcp-notes-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
process.env.TZ = "UTC"; // the chip's "26 Sep 18:52" is the viewer's local time: pinned for the golden
process.env.ATLAS_KEY_SECRET = "mcp-notes-golden-throwaway-secret";
process.env.OPENROUTER_API_KEY = "golden-openrouter-not-a-key";

const fetched: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  fetched.push(url);
  throw new Error(`golden: no network (${url})`);
}) as typeof fetch;

const notes = await import("@/lib/jobNotes");
const server = await import("@/lib/mcp/server");
const notesTools = await import("@/lib/mcp/tools/notes");
const read = await import("@/lib/mcp/tools/read");
const core = await import("@/lib/jobNotesServer");
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail: unknown = ""): void {
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  if (ok) pass++;
  else fails.push(`${name}${d ? ` — ${d.slice(0, 600)}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && d ? ` — ${d.slice(0, 600)}` : ""}`);
}
const canon = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canon) : isObj(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canon(x)])) : v;
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const without = (o: unknown, ...keys: string[]): Obj => Object.fromEntries(Object.entries(isObj(o) ? o : {}).filter(([k]) => !keys.includes(k)));
/** the provider's name in any spelling */
const PROVIDER = /atlas/i;

// ── the fake database (the parts these paths use; selects read "col->a->>b") ──────────────────────────────────────
type Row = Obj;
function pick(row: Row, expr: string): unknown {
  const m = /^(\w+)((?:->>?\w+)*)$/.exec(expr.trim());
  if (!m) return row[expr.trim()];
  let v: unknown = row[m[1]];
  const steps = [...m[2].matchAll(/->(>?)(\w+)/g)];
  steps.forEach((s, i) => {
    v = isObj(v) ? v[s[2]] : undefined;
    if (i === steps.length - 1 && s[1] === ">" && v !== undefined && v !== null) v = typeof v === "object" ? JSON.stringify(v) : String(v);
  });
  return v === undefined ? null : v;
}
function project(row: Row, cols: string | undefined): Row {
  if (!cols || cols.trim() === "*") return row;
  const out: Row = {};
  for (const part of cols.split(",").map((s) => s.trim()).filter(Boolean)) out[part.replace(/->.*/, "")] = pick(row, part);
  return out;
}
type Write = { table: string; op: string; where: string[]; patch: Row };
class FakeDb {
  tables: Record<string, Row[]> = { generations: [], profiles: [] };
  writes: Write[] = [];
  /** runs before an update applies its filters (a row changing under the write) */
  beforeUpdate: ((table: string) => void) | null = null;
  from(table: string) {
    return new FakeQuery(this, table);
  }
}
class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
  private op: "select" | "update" = "select";
  private filters: ((r: Row) => boolean)[] = [];
  private where: string[] = [];
  private patch: Row = {};
  private want: "many" | "maybe" | "single" = "many";
  private ord: { col: string; asc: boolean }[] = [];
  private lim = Infinity;
  private cols: string | undefined;
  private returning = false;
  constructor(private db: FakeDb, private table: string) {}
  select(cols?: string) {
    if (this.op === "update") this.returning = true;
    else this.cols = cols;
    return this;
  }
  update(patch: Row) { this.op = "update"; this.patch = patch; return this; }
  eq(c: string, v: unknown) { this.where.push(`eq:${c}:${String(v)}`); this.filters.push((r) => pick(r, c) === v); return this; }
  in(c: string, vs: unknown[]) { this.where.push(`in:${c}`); this.filters.push((r) => vs.includes(pick(r, c))); return this; }
  is(c: string, v: unknown) { this.where.push(`is:${c}:${String(v)}`); this.filters.push((r) => (pick(r, c) ?? null) === v); return this; }
  not(c: string, op: string, v: unknown) {
    this.where.push(`not:${c}:${op}:${String(v)}`);
    if (op !== "is") throw new Error(`fake: not(${op}) unsupported`);
    this.filters.push((r) => (pick(r, c) ?? null) !== v);
    return this;
  }
  gte(c: string, v: unknown) { this.filters.push((r) => String(pick(r, c)) >= String(v)); return this; }
  order(col: string, o?: { ascending?: boolean }) { this.ord.push({ col, asc: o?.ascending !== false }); return this; }
  limit(n: number) { this.lim = n; return this; }
  maybeSingle() { this.want = "maybe"; return this; }
  single() { this.want = "single"; return this; }
  then<A, B>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return new Promise<{ data: unknown; error: unknown }>((res) => setImmediate(() => res(this.run()))).then(ok, no);
  }
  private run(): { data: unknown; error: unknown } {
    const t = (this.db.tables[this.table] ??= []);
    const clone = (r: Row) => JSON.parse(JSON.stringify(r)) as Row;
    if (this.op === "update") {
      this.db.beforeUpdate?.(this.table);
      const hit = t.filter((r) => this.filters.every((f) => f(r)));
      this.db.writes.push({ table: this.table, op: "update", where: this.where, patch: clone(this.patch) });
      for (const r of hit) Object.assign(r, clone(this.patch));
      return { data: this.returning ? hit.map((r) => ({ id: r.id })) : null, error: null };
    }
    let out = t.filter((r) => this.filters.every((f) => f(r))).map(clone);
    for (const { col, asc } of [...this.ord].reverse()) {
      out.sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (asc ? 1 : -1));
    }
    out = out.slice(0, this.lim).map((r) => project(r, this.cols));
    if (this.want === "many") return { data: out, error: null };
    if (this.want === "single" && out.length !== 1) return { data: null, error: { message: `${out.length} rows` } };
    return { data: out[0] ?? null, error: null };
  }
}

// ── the fixture ─────────────────────────────────────────────────────────────────────────────────────────────────
const S = "https://storage.realstagram.ai";
const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const gid = (n: number) => `5d0f5c2a-aaaa-4bbb-8ccc-${String(n).padStart(12, "0")}`;
const WAN = gid(1);
const RUN = gid(2);
const SLIDE = gid(3);
const SWAP = gid(4);
const RUNNING = gid(5);
const FAILED = gid(6);
const ALREADY = gid(7);
const FOREIGN = gid(8);
const QUEUED = gid(9);
const NOW = new Date("2026-10-06T12:00:00.000Z");
const VIA = { token: "tok-mac", tokenName: "mac", at: "2026-10-05T09:00:00.000Z" };
const USER_MARK = { at: "2026-09-26T18:52:00.000Z", by: "user", name: "daniel" };
const row = (id: string, status: string, mode: string, params: Obj, over: Obj = {}): Row => ({
  id, user_id: UID, status, mode, model: mode === "video" ? "wan3" : null, prompt: `[${mode}] golden`, provider_job_id: `atlas:${id.slice(-4)}`,
  params, image_urls: status === "completed" ? [`${S}/generations/${UID}/${id}/output_0.${mode === "video" ? "mp4" : "png"}`] : null,
  error: status === "failed" ? "the model refused" : null, created_at: `2026-10-0${(Number(id.slice(-1)) % 5) + 1}T10:00:00.000Z`,
  completed_at: status === "completed" || status === "failed" ? "2026-10-06T10:01:00.000Z" : null, character_id: null,
  archived_at: null, dismissed_at: null, ...over,
});
const WAN_PARAMS: Obj = {
  wan: true,
  via: VIA,
  prompt: "@Video1 …",
  settings: { resolution: "480p", duration: 5 },
  atlasUsd: 0.31,
  job: {
    clip: { url: `${S}/uploads/${UID}/c-014.mp4`, name: "c-014.mp4" },
    goal: "she waves at the end",
    user: "soft natural daylight",
    characters: [{ name: "Aria", gender: "woman", face: { url: `${S}/characters/${UID}/aria/face.jpg` }, outfit: { url: `${S}/wardrobe/${UID}/outfit/gym.jpg`, name: "gym top" } }],
  },
};
const RUN_PARAMS: Obj = {
  run: {
    model: "kwaivgi/kling-v3.0-pro/image-to-video", name: "Kling v3.0 Pro Image-to-Video", kind: "video", task: "image-to-video",
    endpoint: "generateVideo", resultPath: "result", inputs: { prompt: "she walks past the storefront" },
    estimate: { usd: 0.48, row: "1080P", unit: "/s", units: 5, estimated: false, text: "1080P · $0.0952 /s × 5 s ≈ $0.48" },
    note: "teaser for Elena", characterId: null, vertical: ["influencer"],
  },
  note: "teaser for Elena",
  via: VIA,
  atlasUsd: 0.48,
};
const SLIDE_PARAMS: Obj = {
  carousel: { id: "ca000000-0000-4000-8000-000000000001", idx: 1, of: 2, style: "moment", n: 1, plan: {}, photoUrl: `${S}/uploads/${UID}/p.jpg`, characterName: "Elena", faceAssetId: null, faceVisible: "full", shot: "half body", sentence: "She laughs and fixes her hair.", useRef: true, retried: 0 },
  atlasUsd: 0.028,
};
function fixture(): FakeDb {
  const db = new FakeDb();
  db.tables.generations.push(
    row(WAN, "completed", "video", structuredClone(WAN_PARAMS)),
    row(RUN, "completed", "model", structuredClone(RUN_PARAMS)),
    row(SLIDE, "completed", "carousel", structuredClone(SLIDE_PARAMS)),
    row(SWAP, "completed", "swap", { swap: { batch: 1, seed: 7 } }),
    row(RUNNING, "processing", "video", { wan: true, progress: { phase: "rendering" } }),
    row(FAILED, "failed", "video", { wan: true }),
    row(ALREADY, "completed", "video", { wan: true, sent: USER_MARK }),
    row(FOREIGN, "completed", "video", { wan: true }, { user_id: OTHER }),
    row(QUEUED, "pending", "upscale", { upscale: { resolution: "1080p" } }),
  );
  db.tables.profiles.push({ id: UID, username: "daniel" }, { id: OTHER, username: null });
  return db;
}
const rowOf = (db: FakeDb, id: string) => db.tables.generations.find((r) => r.id === id)!;
const STAMP = { via: { token: "tok-golden", tokenName: "mac", at: NOW.toISOString() } };
const fakeGuard: Any = {
  assertCanSpend: async () => { throw new Error("golden: no spend here"); },
  assertSlot: async () => { throw new Error("golden: no slot here"); },
  stamp: () => STAMP,
  budget: async () => ({ capUsd: 0, spentTodayUsd: 0, inFlight: 0, maxInFlight: 0, paused: true }),
};
const ctxOf = (db: FakeDb): Any => ({ userId: UID, tokenId: "tok-golden", tokenName: "mac", admin: db, guard: fakeGuard, deadlineMs: NOW.getTime() + 280_000 });
async function harness(db: FakeDb) {
  const s = new McpServer({ name: "golden", version: "0" });
  const ctx = ctxOf(db);
  notesTools.registerNotes(s, ctx);
  read.registerRead(s, ctx);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await s.connect(a);
  const client = new Client({ name: "golden-client", version: "0" });
  await client.connect(b);
  return {
    call: async (name: string, args: Obj = {}) => (await client.callTool({ name, arguments: args })) as Any,
    close: async () => { await client.close(); await s.close(); },
  };
}
const text = (r: Any) => String(r?.content?.[0]?.text ?? "");
const sc = (r: Any) => (r?.structuredContent ?? {}) as Any;

// ── A. the pure shapes ────────────────────────────────────────────────────────────────────────────────────────────
{
  check("A readSent: the mark; by defaults to user; a bad / missing `at` → null; no params → null", same(
    [notes.readSent({ sent: USER_MARK }), notes.readSent({ sent: { at: "2026-10-06T08:00:00Z", by: "agent", name: " mac " } }),
      notes.readSent({ sent: { at: "2026-10-06T08:00:00Z" } }), notes.readSent({ sent: { at: "yesterday" } }), notes.readSent({ sent: { by: "agent" } }),
      notes.readSent({}), notes.readSent(null), notes.readSent({ sent: "yes" })],
    [USER_MARK, { at: "2026-10-06T08:00:00Z", by: "agent", name: "mac" }, { at: "2026-10-06T08:00:00Z", by: "user", name: "" }, null, null, null, null, null]));
  check("A sentTitle: the designer's words with the real author / time", same(
    [notes.sentTitle({ at: "2026-09-26T18:52:00.000Z", by: "agent", name: "mac" }), notes.sentTitle({ at: "2026-10-06T09:05:00.000Z", by: "user", name: "daniel" }),
      notes.sentTitle({ at: "2026-10-06T09:05:00.000Z", by: "agent", name: "" })],
    ["sent · agent · mac · 26 Sep 18:52", "sent · you · 6 Oct 09:05", "sent · agent · 6 Oct 09:05"]));
  const p = { a: 1, run: { note: "x" }, sent: USER_MARK };
  const marked = notes.withSent({ a: 1 }, notes.sentMark("agent", " mac ", "2026-10-06T12:00:00.000Z"));
  check("A withSent: sets only `sent` (a copy), removes it on null; sentMark trims the name",
    same(marked, { a: 1, sent: { at: "2026-10-06T12:00:00.000Z", by: "agent", name: "mac" } }) && same(notes.withSent(p, null), { a: 1, run: { note: "x" } }) && "sent" in p);
  check("A cleanNote / noteParams: trimmed, ≤ 2,000, blank or not text → none", same(
    [notes.cleanNote("  why  "), notes.cleanNote(" "), notes.cleanNote(7), notes.cleanNote("x".repeat(2100))?.length, notes.noteParams(" hi "), notes.noteParams(""), notes.noteParams(undefined)],
    ["why", null, null, 2000, { note: "hi" }, {}, {}]));
  const by = { by: "user" as const, name: "daniel", at: "2026-10-06T12:00:00.000Z" };
  const set = notes.withNote(structuredClone(RUN_PARAMS), " redo it ", by);
  const cleared = notes.withNote(set, "", by);
  check("A withNote: note + noteBy set, a run's run.note in step, nothing else; \"\" clears all three",
    set.note === "redo it" && same(set.noteBy, by) && (set.run as Any).note === "redo it" && same(without(set, "note", "noteBy", "run"), without(RUN_PARAMS, "note", "run")) &&
      !("note" in cleared) && !("noteBy" in cleared) && (cleared.run as Any).note === null && notes.jobNotes(cleared) === null, set);

  const wan = notes.jobNotes(WAN_PARAMS);
  check("A jobNotes on a Wan row (the agent's, no note): Notes · Extra instruction · Outfit, the author from params.via",
    same(wan, { note: null, by: "agent", name: "mac", author: "agent · mac", pairs: [
      { label: "Notes", value: "she waves at the end" }, { label: "Extra instruction", value: "soft natural daylight" }, { label: "Outfit", value: "gym top" },
    ] }), wan);
  check("A whyLine with no note: the pairs", notes.whyLine(wan!) === "Notes: she waves at the end · Extra instruction: soft natural daylight · Outfit: gym top");
  const withNote = notes.jobNotes({ ...WAN_PARAMS, note: "redo c-014 with the gym top, keep her hands" });
  check("A jobNotes with a note: the note first, \"mac: …\" on the closed line", withNote?.note === "redo c-014 with the gym top, keep her hands" &&
    notes.whyLine(withNote!) === "mac: redo c-014 with the gym top, keep her hands" && withNote.pairs.length === 3);
  const studio = notes.jobNotes({ wan: true, job: { goal: "", user: "  ", characters: [{ outfit: { url: "x" } }] } });
  check("A a Studio Wan row with blank notes and an unnamed outfit → null (the fold is absent)", studio === null);
  const slide = notes.jobNotes(SLIDE_PARAMS);
  check("A jobNotes on a carousel slide: the pose sentence (\"Pose\"), the user's; pose: false → null", same(slide, {
    note: null, by: "user", name: null, author: "you", pairs: [{ label: "Pose", value: "She laughs and fixes her hair." }],
  }) && notes.jobNotes(SLIDE_PARAMS, { pose: false }) === null, slide);
  const run = notes.jobNotes(RUN_PARAMS);
  check("A jobNotes on a model run: its note, the prompt input NOT repeated", same(run, { note: "teaser for Elena", by: "agent", name: "mac", author: "agent · mac", pairs: [] }), run);
  const pageRun = notes.jobNotes({ run: { ...(RUN_PARAMS.run as Obj), note: "for the Monday post" } });
  check("A a run from the Models page (run.note only, no via): the fallback, the user's, no name on the line", pageRun?.note === "for the Monday post" &&
    pageRun.author === "you" && pageRun.name === null && notes.whyLine(pageRun) === "for the Monday post");
  check("A jobNotes on a plain row (a swap, an upscale), no params → null", [notes.jobNotes({ swap: { batch: 1 } }), notes.jobNotes({ upscale: {} }), notes.jobNotes(null)].every((x) => x === null));
  const later = notes.jobNotes(notes.withNote(structuredClone(WAN_PARAMS), "Daniel liked it", { by: "user", name: "daniel", at: "2026-10-06T12:00:00.000Z" }));
  check("A a note the owner wrote later on the agent's row: the noteBy author wins (\"you\", \"daniel: …\")",
    later?.by === "user" && later.author === "you" && later.name === "daniel" && notes.whyLine(later) === "daniel: Daniel liked it");
}

// ── B. tools/list (the real registration) ─────────────────────────────────────────────────────────────────────────
{
  const s = server.buildServer(ctxOf(fixture()));
  const [a, b] = InMemoryTransport.createLinkedPair();
  await s.connect(a);
  const client = new Client({ name: "golden-client", version: "0" });
  await client.connect(b);
  const list = await client.listTools();
  const tools = list.tools as Any[];
  const names = tools.map((t) => t.name);
  check("B buildServer: 90 tools (RC3's list_recipes + run_recipe + 74 + E3's export_zip + E4's list_agency_names + AT1's list_account_types + SV1's 8 saved tools + AR5's list_feed · feed_trash · feed_restore), mark_sent and set_job_note among them, each once", tools.length === 90 && new Set(names).size === 90 &&
    notesTools.NOTES_TOOL_NAMES.every((n) => names.includes(n)), `${tools.length}`);
  const mine = tools.filter((t) => (notesTools.NOTES_TOOL_NAMES as readonly string[]).includes(t.name));
  const bare = mine.flatMap((t) => [
    ...((t.description ?? "").length > 150 ? [] : [t.name]),
    ...Object.entries(t.inputSchema.properties ?? {}).filter(([, p]: Any) => (p.description ?? "").length < 20).map(([k]) => `${t.name}.${k}`),
  ]);
  check("B mark_sent / set_job_note: every tool and every field described", bare.length === 0, bare);
  const ms = tools.find((t) => t.name === "mark_sent");
  const sj = tools.find((t) => t.name === "set_job_note");
  check("B mark_sent: generation_ids 1–50 UUIDs (required), sent default true; set_job_note: id + note ≤ 2,000 (both required)",
    same(ms.inputSchema.required, ["generation_ids"]) && ms.inputSchema.properties.generation_ids.minItems === 1 && ms.inputSchema.properties.generation_ids.maxItems === 50 &&
      typeof ms.inputSchema.properties.generation_ids.items.pattern === "string" && ms.inputSchema.properties.sent.default === true &&
      same([...(sj.inputSchema.required ?? [])].sort(), ["generation_id", "note"]) && sj.inputSchema.properties.note.maxLength === 2000, { ms: ms.inputSchema, sj: sj.inputSchema });
  check("B both are free edits (not read-only, not destructive, idempotent)", [ms, sj].every((t) => t.annotations?.readOnlyHint !== true && t.annotations?.destructiveHint === false && t.annotations?.idempotentHint === true));
  const paid = ["generate_video", "upscale_video", "generate_carousel", "run_model"].map((n) => tools.find((t) => t.name === n));
  check("B `note` on the four paid tools: optional, ≤ 2,000, described as why (kept, shown in History)",
    paid.every((t) => t && t.inputSchema.properties.note?.maxLength === 2000 && !(t.inputSchema.required ?? []).includes("note") &&
      /why/i.test(t.inputSchema.properties.note.description ?? "") && /History/.test(t.inputSchema.properties.note.description ?? "")),
    paid.map((t) => t?.inputSchema.properties.note));
  check("B generate_video tells `note` from `notes`", /Unlike the `notes` input, the prompt writer never reads it/.test(tools.find((t) => t.name === "generate_video").inputSchema.properties.note.description));
  check("B list_jobs takes sent (optional boolean); get_job / list_jobs say sent and notes",
    tools.find((t) => t.name === "list_jobs").inputSchema.properties.sent?.type === "boolean" && /sent/.test(tools.find((t) => t.name === "get_job").description) &&
      /note/.test(tools.find((t) => t.name === "get_job").description) && /sent/.test(tools.find((t) => t.name === "list_jobs").description));
  const named = JSON.stringify(list).match(/.{40}atlas.{40}/i)?.[0];
  // PV1 (2026-10-30): none outside list_models' `provider` enum (the provider named as data)
  check("B no provider name anywhere in tools/list (all 80: names, titles, descriptions, schemas) — none outside the provider enum (PV1)", !PROVIDER.test(JSON.stringify(list).replace(/"enum":\["atlas","openrouter","runpod","any"\],"default":"atlas"/g, "")), named);
  await client.close();
  await s.close();
}

// ── C. mark_sent ──────────────────────────────────────────────────────────────────────────────────────────────────
{
  const db = fixture();
  const h = await harness(db);
  const before = structuredClone(db.tables.generations);
  const r = await h.call("mark_sent", { generation_ids: [WAN, RUN.toUpperCase(), RUNNING, FAILED, ALREADY, QUEUED, WAN] });
  const a = sc(r);
  check("C mark_sent: done rows updated, the already-sent one unchanged, queued / running / failed skipped (with their state)",
    r.isError !== true && same(a.updated, [WAN, RUN]) && same(a.unchanged, [ALREADY]) &&
      same(a.skipped, [{ id: RUNNING, status: "running" }, { id: FAILED, status: "failed" }, { id: QUEUED, status: "queued" }]) && a.sent === true, a);
  const w = rowOf(db, WAN).params as Any;
  check("C the mark: by \"agent\", the token's name, an ISO time; only params.sent written (everything else as it was)",
    w.sent?.by === "agent" && w.sent?.name === "mac" && Number.isFinite(Date.parse(w.sent?.at)) &&
      same(without(w, "sent"), before.find((x) => x.id === WAN)!.params) && same(without(rowOf(db, RUN).params, "sent"), before.find((x) => x.id === RUN)!.params), w);
  check("C the answer's line and mark", /Marked 2 jobs sent\./.test(a.line) && /1 job already sent/.test(a.line) && /3 jobs skipped: not finished \(running, failed, queued\)/.test(a.line) &&
    a.mark?.by === "agent" && a.mark?.name === "mac", a.line);
  check("C nothing written to the skipped / unchanged rows; the first mark stands", [RUNNING, FAILED, QUEUED].every((id) => same(rowOf(db, id), before.find((x) => x.id === id))) &&
    same((rowOf(db, ALREADY).params as Any).sent, USER_MARK));
  check("C every write: user-scoped, on status completed, one id", db.writes.length === 2 && db.writes.every((x) => x.table === "generations" &&
    x.where.includes(`eq:user_id:${UID}`) && x.where.includes("eq:status:completed") && x.where.some((c) => c.startsWith("eq:id:"))), db.writes.map((x) => x.where));

  const n = db.writes.length;
  const foreign = await h.call("mark_sent", { generation_ids: [gid(2), FOREIGN] });
  check("C a foreign id → the whole call refused in words, nothing written (not even the user's own row)",
    foreign.isError === true && /Nothing was marked: 1 id is not a job in this account/.test(text(foreign)) && text(foreign).includes(FOREIGN) &&
      db.writes.length === n && !text(foreign).includes(UID), text(foreign));
  const bad = await h.call("mark_sent", { generation_ids: ["nope"] });
  const many = await h.call("mark_sent", { generation_ids: Array.from({ length: 51 }, (_, i) => gid(100 + i)) });
  const none = await h.call("mark_sent", { generation_ids: [] });
  check("C the schema: not a UUID / 51 ids / none → refused before any read", bad.isError === true && many.isError === true && none.isError === true && db.writes.length === n);

  const un = await h.call("mark_sent", { generation_ids: [WAN, SWAP], sent: false });
  check("C unmark: the key removed (the rest as it was); a row never sent → unchanged", un.isError !== true && same(sc(un).updated, [WAN]) && same(sc(un).unchanged, [SWAP]) &&
    !("sent" in (rowOf(db, WAN).params as Obj)) && same(rowOf(db, WAN).params, before.find((x) => x.id === WAN)!.params) && /Unmarked 1 job\./.test(sc(un).line) && !("mark" in sc(un)), sc(un));

  // a row that leaves "completed" between the read and the write (the condition holds the write back)
  db.beforeUpdate = (t) => { if (t === "generations") rowOf(db, SWAP).status = "processing"; };
  const race = await h.call("mark_sent", { generation_ids: [SWAP] });
  db.beforeUpdate = null;
  check("C a row no longer done at the write → skipped, not marked", race.isError !== true && same(sc(race).updated, []) && sc(race).skipped.length === 1 &&
    !("sent" in (rowOf(db, SWAP).params as Obj)), sc(race));
  await h.close();
}
{
  // the route's core: not strict — a foreign id is listed, the user's rows still marked; userDisplayName
  const db = fixture();
  const r = await core.markSent(db as Any, UID, { ids: [WAN, FOREIGN], sent: true, by: "user", name: "daniel", now: () => NOW });
  check("C markSent (the route): missing listed, the user's row marked by \"user\" with the name",
    same(r.updated, [WAN]) && same(r.missing, [FOREIGN]) && same((rowOf(db, WAN).params as Any).sent, { at: NOW.toISOString(), by: "user", name: "daniel" }) &&
      !("sent" in (rowOf(db, FOREIGN).params as Obj)), r);
  const names = [
    await core.userDisplayName(db as Any, { id: UID, email: "daniel.bartolic@gmail.com" }),
    await core.userDisplayName(db as Any, { id: OTHER, email: "adam@agency.example" }),
    await core.userDisplayName(db as Any, { id: gid(77), email: null }),
  ];
  check("C userDisplayName: the profile's username, else the email's local part, else \"\"", same(names, ["daniel", "adam", ""]), names);
  check("C readIds: 1–50 UUIDs, lower case, each once; else null", same(core.readIds([WAN.toUpperCase(), WAN]), [WAN]) && core.readIds([]) === null &&
    core.readIds(["x"]) === null && core.readIds("x") === null && core.readIds(Array.from({ length: 51 }, (_, i) => gid(i))) === null);
}

// ── D. set_job_note ───────────────────────────────────────────────────────────────────────────────────────────────
{
  const db = fixture();
  const h = await harness(db);
  const before = structuredClone(db.tables.generations);
  const r = await h.call("set_job_note", { generation_id: WAN, note: "  Adam: redo c-014 with the gym top, keep her hands  " });
  const w = rowOf(db, WAN).params as Any;
  check("D set_job_note: params.note (trimmed) + noteBy {agent, the token's name}; nothing else changed",
    r.isError !== true && sc(r).id === WAN && sc(r).note === "Adam: redo c-014 with the gym top, keep her hands" && w.note === sc(r).note &&
      w.noteBy?.by === "agent" && w.noteBy?.name === "mac" && same(without(w, "note", "noteBy"), before.find((x) => x.id === WAN)!.params), w);
  const failed = await h.call("set_job_note", { generation_id: FAILED, note: "the model refused the gym top" });
  check("D a failed job takes a note too", failed.isError !== true && (rowOf(db, FAILED).params as Any).note === "the model refused the gym top");
  await h.call("set_job_note", { generation_id: RUN, note: "teaser v2" });
  check("D a model run: run.note kept in step", (rowOf(db, RUN).params as Any).note === "teaser v2" && (rowOf(db, RUN).params as Any).run.note === "teaser v2");
  const clr = await h.call("set_job_note", { generation_id: RUN, note: "" });
  const rp = rowOf(db, RUN).params as Any;
  check("D \"\" clears: note and noteBy gone, run.note null (the fallback brings nothing back)", clr.isError !== true && sc(clr).note === null &&
    !("note" in rp) && !("noteBy" in rp) && rp.run.note === null && read.notesView(rp) === null && /removed/.test(sc(clr).line), rp);
  const n = db.writes.length;
  const flying = await h.call("set_job_note", { generation_id: RUNNING, note: "x" });
  const queued = await h.call("set_job_note", { generation_id: QUEUED, note: "x" });
  check("D a job in flight → refused in words (why), nothing written", flying.isError === true && queued.isError === true && /still running/.test(text(flying)) &&
    /could be lost/.test(text(flying)) && db.writes.length === n && !("note" in (rowOf(db, RUNNING).params as Obj)), text(flying));
  const foreign = await h.call("set_job_note", { generation_id: FOREIGN, note: "x" });
  check("D a foreign id → \"No job with that id in your account\", nothing written", foreign.isError === true && /No job with that id in your account/.test(text(foreign)) &&
    db.writes.length === n && !("note" in (rowOf(db, FOREIGN).params as Obj)), text(foreign));
  const long = await h.call("set_job_note", { generation_id: WAN, note: "x".repeat(2001) });
  check("D a note over 2,000 characters → the schema's refusal, nothing written", long.isError === true && db.writes.length === n);
  check("D every write: user-scoped, on the status read", db.writes.every((x) => x.where.includes(`eq:user_id:${UID}`) && x.where.some((c) => /^eq:status:(completed|failed)$/.test(c))));
  await h.close();
}

// ── E. jobView sent + notes, list_jobs {sent} ────────────────────────────────────────────────────────────────────
{
  const db = fixture();
  const h = await harness(db);
  await h.call("mark_sent", { generation_ids: [WAN] });
  await h.call("set_job_note", { generation_id: WAN, note: "Adam liked c-014" });
  const g = sc(await h.call("get_job", { id: WAN, full: true }));
  check("E get_job: sent {at, by, name} and notes {note, by, name, pairs} (no UI author line)",
    g.sent?.by === "agent" && g.sent?.name === "mac" && typeof g.sent?.at === "string" &&
      same(g.notes, { note: "Adam liked c-014", by: "agent", name: "mac", pairs: [
        { label: "Notes", value: "she waves at the end" }, { label: "Extra instruction", value: "soft natural daylight" }, { label: "Outfit", value: "gym top" },
      ] }), { sent: g.sent, notes: g.notes });
  const plain = sc(await h.call("get_job", { id: SWAP, full: true }));
  const al = sc(await h.call("get_job", { id: ALREADY, full: true }));
  const sl = sc(await h.call("get_job", { id: SLIDE, full: true }));
  check("E get_job on a plain row: sent null, notes null; the owner's mark reads by \"user\"; a slide's notes = its pose",
    plain.sent === null && plain.notes === null && same(al.sent, USER_MARK) && same(sl.notes?.pairs, [{ label: "Pose", value: "She laughs and fixes her hair." }]), { plain, al: al.sent, sl: sl.notes });
  const ids = (r: Any) => (sc(r).jobs as Any[]).map((j) => j.id).sort();
  const yes = await h.call("list_jobs", { sent: true });
  const no = await h.call("list_jobs", { sent: false });
  const all = await h.call("list_jobs", {});
  check("E list_jobs {sent: true}: only the sent ones (with sent in each summary)", same(ids(yes), [WAN, ALREADY].sort()) &&
    (sc(yes).jobs as Any[]).every((j) => j.sent !== null && !("prompt" in j)), ids(yes));
  check("E list_jobs {sent: false} / omitted: the rest / all of the user's", same(ids(no), [RUN, SLIDE, SWAP, RUNNING, FAILED, QUEUED].sort()) && (sc(all).jobs as Any[]).length === 8, { no: ids(no), all: ids(all) });
  const q: string[] = [];
  // every builder call recorded; not thenable, so the await reads it as a failed answer (caught below)
  const spy: Any = new Proxy({}, { get: (_t, k) => (k === "then" ? undefined : (...a: unknown[]) => (q.push(`${String(k)}:${a.map(String).join("|")}`), spy)) });
  await read.listJobs({ admin: { from: () => spy } as Any, userId: UID, tokenId: "t" }, { sent: true }).catch(() => null);
  check("E list_jobs {sent: true} asks PostgREST for params->sent->>at not null", q.includes("not:params->sent->>at|is|null"), q);
  await h.close();
}

check("Z the golden never reached the network", fetched.length === 0, fetched);
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
process.exit(0);
