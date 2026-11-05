// MCP act golden (opus5-changes/2026-10-02-mcp/act) — offline, free, NO network: every fetch is answered by a stub
// below (a call nobody stubbed throws), the database is an in-memory fake, the guard is a fake that logs, and no
// Atlas / RunPod / OpenRouter call can leave this process.
//   A  buildWanJob on a fixture character + wardrobe: the job (= the batch-wan snapshot path), the @ token order,
//      the picks per role (ids of any of the user's character pictures, the user's own URLs), the texts' fallbacks,
//      every blocker (no face, a foreign or another user's URL, 7 Misc, > 10 pictures, wardrobe ids, …); reads only.
//   B  the pure parts of act.ts: the estimates, the duplicate claim, the trim plan.
//   C  the tools over an in-memory MCP client (registerAct with fake cores): the guard BEFORE anything is written or
//      spent (a guard that throws → no analysis, no start, no DB write, no fetch), the order slot → spend →
//      analysis → start, the stamp handed to the cores, blockers / no key / dry run / duplicates / a character
//      deleted meanwhile, generate_image, upscale_video, save_to_wardrobe, the tool list and schemas.
//   D  the REAL start cores behind registerAct (fake analysis only): the row lands after the guard with params.via
//      = the stamp (needs the extraParams glue in wanStart / swapStart / upscaleStart) and fails at the stubbed
//      provider — nothing submitted.
//   npx tsx scripts/mcp-act-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import { execFileSync } from "node:child_process";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";

// throwaway config, set before anything reads it — nothing here is a real key
process.env.ATLAS_KEY_SECRET = "mcp-act-golden-throwaway-secret";
// PK1 D: the swap runs on the account's own RunPod key + its endpoint id (a provider_keys row), never the env
delete process.env.RUNPOD_API_KEY;
delete process.env.RUNPOD_SWAP_ENDPOINT;
process.env.OPENROUTER_API_KEY = "golden-openrouter-not-a-key";
delete process.env.ATLAS_WEBHOOK_BASE_URL;
delete process.env.CLOUDFLARE_R2_PUBLIC_URL;

// ── the fetch stub (installed before the libs load) ──────────────────────────────────────────────
type Stub = (url: string, init: RequestInit | undefined) => Response | Promise<Response> | undefined;
let stub: Stub = () => undefined;
let fetched: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  fetched.push(url);
  log.push(`fetch:${url.replace(/^https:\/\/[^/]+/, "")}`);
  const r = await stub(url, init);
  if (!r) throw new Error(`unstubbed fetch: ${init?.method ?? "GET"} ${url}`);
  return r;
}) as typeof fetch;

const { buildWanJob, wanJobFields } = await import("@/lib/mcp/wanJobBuild");
const act = await import("@/lib/mcp/tools/act");
const { McpRefusal } = await import("@/lib/mcp/types");
const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
const { uploads, PROP_LABEL_ERROR } = await import("@/lib/wan/compose");
const { readWanJob } = await import("@/lib/wan/request");
const { wanItemJob } = await import("@/lib/bulkWan");
const { characterToWan } = await import("@/lib/characters");
const { getCharacterForUser } = await import("@/lib/charactersServer");
const { wardrobePic } = await import("@/lib/wardrobe");
const { setPictureProbe } = await import("@/lib/picturePreflight");

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ` — ${detail}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? ` — ${detail}` : ""}`);
}
const canon = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v as Obj).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canon(x)])) : v;
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const log: string[] = [];

// ── the fake database (supabase-js's builder, the parts these paths use); every write is logged ──────
type Row = Obj;
class FakeDb {
  tables: Record<string, Row[]> = { generations: [], provider_keys: [], characters: [], character_assets: [], wardrobe_items: [] };
  writes: { table: string; op: string; row?: Row }[] = [];
  clock = Date.parse("2026-10-02T12:00:00Z");
  from(table: string) {
    return new FakeQuery(this, table);
  }
}
class FakeQuery implements PromiseLike<{ data: unknown; error: unknown; count?: number }> {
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
  // E3: the Library's folder reads (ensureAgentFolder) and the folder row's upsert
  like(c: string, p: string) {
    const re = new RegExp(`^${p.replace(/\\([\\%_])|([%_])|([.*+?^${}()|[\]])/g, (_m, esc, wild, meta) => (esc ? `\\${esc}` : wild === "%" ? ".*" : wild === "_" ? "." : `\\${meta}`))}$`);
    this.filters.push((r) => re.test(String(r[c] ?? "")));
    return this;
  }
  upsert(row: Row) { this.op = "insert"; this.payload = { id: `f-${this.db.writes.length + 1}`, ...row }; return this; }
  is(c: string, v: unknown) { this.filters.push((r) => (r[c] ?? null) === v); return this; }
  gte(c: string, v: unknown) { this.filters.push((r) => String(r[c]) >= String(v)); return this; }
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
  private run(): { data: unknown; error: unknown } {
    const t = (this.db.tables[this.table] ??= []);
    const clone = (r: Row) => JSON.parse(JSON.stringify(r)) as Row;
    if (this.op === "insert") {
      if (this.payload.id !== undefined && t.some((r) => r.id === this.payload.id)) return { data: null, error: { code: "23505", message: "duplicate key" } };
      this.db.clock += 1;
      const row: Row = { id: this.payload.id ?? `row-${t.length + 1}`, provider_job_id: null, image_urls: null, error: null, completed_at: null,
        archived_at: null, character_id: null, created_at: new Date(this.db.clock).toISOString(), ...this.payload };
      t.push(row);
      this.db.writes.push({ table: this.table, op: "insert", row: clone(row) });
      log.push(`write:${this.table}:insert`);
      return { data: this.want === "many" ? [clone(row)] : clone(row), error: null };
    }
    const hit = t.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "update") {
      for (const r of hit) Object.assign(r, JSON.parse(JSON.stringify(this.payload)));
      this.db.writes.push({ table: this.table, op: "update" });
      log.push(`write:${this.table}:update`);
      return { data: hit.map(clone), error: null };
    }
    if (this.op === "delete") {
      this.db.tables[this.table] = t.filter((r) => !hit.includes(r));
      this.db.writes.push({ table: this.table, op: "delete" });
      log.push(`write:${this.table}:delete`);
      return { data: hit.map(clone), error: null };
    }
    let out = hit.map(clone);
    for (const { col, asc } of [...this.ord].reverse()) {
      out.sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (asc ? 1 : -1));
    }
    out = out.slice(this.from0, this.from0 + this.lim);
    if (this.want === "many") return { data: out, error: null };
    if (this.want === "single" && out.length !== 1) return { data: null, error: { message: `${out.length} rows` } };
    return { data: out[0] ?? null, error: null };
  }
}
const asAdmin = (db: FakeDb) => db as unknown as Parameters<typeof buildWanJob>[0];

// ── the fixture ─────────────────────────────────────────────────────────────────────────────────
const S = "https://storage.realstagram.ai";
const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ARIA = "c0000000-0000-4000-8000-000000000001";
const NOFACE = "c0000000-0000-4000-8000-000000000002";
const BEA = "c0000000-0000-4000-8000-000000000003";
const THEIRS = "c0000000-0000-4000-8000-000000000009";
const id = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [F1, F2, B1, B2, E1, BEAF, NB1, XF] = [1, 2, 3, 4, 5, 6, 7, 8].map(id);
const [O1, O2, BG1, M1, OX] = [11, 12, 13, 14, 15].map(id);
const KEY_ID = "44444444-4444-4444-8444-444444444444";
const ref = (cid: string, f: string) => `${S}/characters/${UID}/${cid}/refs/${f}`;
const CLIP = `${S}/uploads/${UID}/trending/item1/0.mp4`;
const SWAP_OUT = `${S}/characters/${UID}/${ARIA}/swaps/${id(99)}/output_0.png`;
const misc = (n: number) => Array.from({ length: n }, (_, i) => ({ url: `${S}/wardrobe/${UID}/misc/m${i}.png`, label: `prop number ${i + 1}` }));

function keyRow(userId: string, kid: string, plain: string, provider = "atlas", extra: Row = {}): Row {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.ATLAS_KEY_SECRET!).digest(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return { id: kid, user_id: userId, provider, extra, name: "Test key", key_last4: plain.slice(-4), active: true, created_at: "2026-09-01T00:00:00Z", deleted_at: null,
    key_ciphertext: `v1:${Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64")}` };
}
/** PK1: the account's own OpenRouter key (the analysis, the prompt writer) */
const OR_KEY = "sk-or-golden-act-5678";
function fixture(withKey = true, withLlmKey = true, withGpuKey = true): FakeDb {
  const db = new FakeDb();
  const ch = (cid: string, name: string, over: Row = {}) => ({ id: cid, user_id: UID, name, gender: "woman", template_id: null, notes: `${name} notes`,
    extra: `${name} extra`, settings: {}, default_outfit_id: null, avatar_url: null, created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z", ...over });
  db.tables.characters.push(
    ch(ARIA, "Aria", { settings: { describe: true }, default_outfit_id: O1 }),
    ch(NOFACE, "Nora"),
    ch(BEA, "Bea"),
    { ...ch(THEIRS, "Theirs"), user_id: OTHER },
  );
  const as = (aid: string, cid: string, role: string, file: string, isDefault: boolean, sort: number, user = UID) =>
    ({ id: aid, character_id: cid, user_id: user, role, url: ref(cid, file), name: file, width: null, height: null, is_default: isDefault, sort, created_at: "2026-09-01T00:00:00Z" });
  db.tables.character_assets.push(
    as(F1, ARIA, "face", "face.jpg", true, 0), as(F2, ARIA, "face", "face2.jpg", false, 1),
    as(B1, ARIA, "body", "body.jpg", true, 0), as(B2, ARIA, "body", "body2.jpg", false, 1),
    as(E1, ARIA, "expressions", "expr.jpg", true, 0),
    as(BEAF, BEA, "face", "bea-face.jpg", true, 0),
    as(NB1, NOFACE, "body", "nora-body.jpg", true, 0),
    { ...as(XF, THEIRS, "face", "x.jpg", true, 0), user_id: OTHER },
  );
  const wi = (wid: string, kind: string, file: string, user = UID) =>
    // E3: the Library's paths since phase-ap (the kind's top folder)
    ({ id: wid, user_id: user, kind, folder: ({ outfit: "outfits", background: "backgrounds", misc: "props" } as Record<string, string>)[kind], url: `${S}/wardrobe/${user}/${kind}/${file}`, name: file, width: null, height: null, sort: 0, created_at: "2026-09-01T00:00:00Z" });
  db.tables.wardrobe_items.push(wi(O1, "outfit", "o1.jpg"), wi(O2, "outfit", "o2.jpg"), wi(BG1, "background", "bg1.jpg"), wi(M1, "misc", "m1.png"), wi(OX, "outfit", "ox.jpg", OTHER));
  if (withKey) db.tables.provider_keys.push(keyRow(UID, KEY_ID, "stub-key-act-1234"));
  if (withLlmKey) db.tables.provider_keys.push(keyRow(UID, "45454545-4545-4545-8545-454545454545", OR_KEY, "openrouter"));
  if (withGpuKey) db.tables.provider_keys.push(keyRow(UID, "46464646-4646-4646-8646-464646464646", "rpa_GOLDEN_ACT_9012", "runpod", { endpoints: { "qwen21-bfs": "golden-endpoint" } }));
  return db;
}
const build = (db: FakeDb, input: Obj) => buildWanJob(asAdmin(db), UID, { clip_url: CLIP, character_id: ARIA, ...input } as Any);
const tokens = (job: Any) => uploads(job).map((u) => `${u.token}:${u.role}`);

// ── A. buildWanJob ──────────────────────────────────────────────────────────────────────────────
{
  const db = fixture();
  log.length = 0;
  const full = await build(db, { background_id: BG1, misc: misc(2) });
  check("A full: no blockers, the character's id", full.blockers.length === 0 && full.characterId === ARIA, JSON.stringify(full.blockers));
  check("A full: @ order = clip, face, body, expressions, outfit, background, Misc 1, Misc 2",
    same(tokens(full.job), ["@Video1:video", "@Image1:face", "@Image2:body", "@Image3:expressions", "@Image4:outfit", "@Image5:background", "@Image6:prop", "@Image7:prop"]),
    JSON.stringify(tokens(full.job)));
  const j = full.job as Any;
  check("A full: the ★ defaults, the default outfit, the background, the Misc labels",
    j.characters[0].face.url === ref(ARIA, "face.jpg") && j.characters[0].body.url === ref(ARIA, "body.jpg") &&
    j.characters[0].expressions.url === ref(ARIA, "expr.jpg") && j.characters[0].outfit.url === `${S}/wardrobe/${UID}/outfit/o1.jpg` &&
    j.background.url === `${S}/wardrobe/${UID}/background/bg1.jpg` && j.props[1].label === "prop number 2" && j.clip.url === CLIP, JSON.stringify(j));
  check("A full: the character's notes / extra / describe fill the empty texts", j.goal === "Aria notes" && j.user === "Aria extra" && j.describe === true);
  // parity with the batch-wan snapshot path (characterToWan + wanItemJob + readWanJob)
  const aria = (await getCharacterForUser(asAdmin(db), UID, ARIA))!;
  const bg = db.tables.wardrobe_items.find((x) => x.id === BG1) as Any;
  const snap = characterToWan(aria, { outfit: aria.default_outfit, background: bg });
  const viaBatch = readWanJob(wanItemJob({ source_url: CLIP, params: {} },
    { character: snap.character, background: wardrobePic(bg), notes: aria.notes, extra: aria.extra, describe: true, props: misc(2) }));
  check("A parity: the same job as batch-wan's snapshot path for the same picks", viaBatch.ok && same(viaBatch.job, full.job), JSON.stringify(viaBatch));

  const none = await build(db, { outfit_id: null, background_id: BG1 });
  check("A outfit null: no outfit, the background moves up to @Image4", none.blockers.length === 0 &&
    same(tokens(none.job), ["@Video1:video", "@Image1:face", "@Image2:body", "@Image3:expressions", "@Image4:background"]), JSON.stringify(tokens(none.job)));
  const o2 = await build(db, { outfit_id: O2 });
  check("A outfit id: that wardrobe outfit", !o2.blockers.length && (o2.job as Any).characters[0].outfit.url.endsWith("/o2.jpg"));
  const wrongKind = await build(db, { outfit_id: BG1 });
  const theirsOutfit = await build(db, { outfit_id: OX });
  const badBg = await build(db, { background_id: O1 });
  check("A wardrobe: a background as outfit, another user's outfit, an outfit as background → blockers",
    /outfit is not in your wardrobe/.test(wrongKind.blockers.join()) && /outfit is not in your wardrobe/.test(theirsOutfit.blockers.join()) &&
    /background is not in your wardrobe/.test(badBg.blockers.join()), JSON.stringify([wrongKind.blockers, theirsOutfit.blockers, badBg.blockers]));

  const picks = await build(db, { ref_assets: { body: B2, face: BEAF, expressions: SWAP_OUT } });
  const pc = (picks.job as Any).characters[0];
  check("A ref_assets: this character's other body, another character's face, an own swap output as expressions",
    !picks.blockers.length && pc.body.url === ref(ARIA, "body2.jpg") && pc.face.url === ref(BEA, "bea-face.jpg") && pc.expressions.url === SWAP_OUT,
    JSON.stringify([picks.blockers, pc]));
  const badPick = await build(db, { ref_assets: { face: XF, body: id(777), expressions: "https://evil.example/x.png" } });
  check("A ref_assets: another user's picture, an unknown id, a foreign URL → three blockers, the defaults stay",
    badPick.blockers.length === 3 && badPick.blockers.every((b) => b.startsWith("ref_assets.")) &&
    (badPick.job as Any).characters[0].face.url === ref(ARIA, "face.jpg"), JSON.stringify(badPick.blockers));

  const noFace = await build(db, { character_id: NOFACE });
  check("A no face: blocker with characterToWan's words", noFace.blockers.some((b) => /Nora needs a face picture first/.test(b)), JSON.stringify(noFace.blockers));
  const noFacePicked = await build(db, { character_id: NOFACE, ref_assets: { face: SWAP_OUT } });
  check("A no face + ref_assets.face: the pick stands in, no blocker", !noFacePicked.blockers.length &&
    (noFacePicked.job as Any).characters[0].face.url === SWAP_OUT && (noFacePicked.job as Any).characters[0].body.url === ref(NOFACE, "nora-body.jpg"),
    JSON.stringify(noFacePicked.blockers));

  const foreignClip = await build(db, { clip_url: "https://evil.example/a.mp4" });
  const theirClip = await build(db, { clip_url: `${S}/uploads/${OTHER}/a.mp4` });
  check("A clip: a foreign URL and another user's upload → blockers, and never in the job",
    foreignClip.blockers.some((b) => /The clip must be one of your own files/.test(b)) && !(foreignClip.job as Any).clip &&
    theirClip.blockers.some((b) => /The clip must be one of your own files/.test(b)) && !(theirClip.job as Any).clip, JSON.stringify(foreignClip.blockers));

  const seven = await build(db, { misc: misc(7) });
  check("A 7 Misc → blocker \"at most 6 references\"", seven.blockers.some((b) => /at most 6 references/.test(b)) && !(seven.job as Any).props, JSON.stringify(seven.blockers));
  const foreignMisc = await build(db, { misc: [misc(1)[0], { url: `${S}/uploads/${OTHER}/p.png`, label: "theirs" }] });
  check("A Misc: another user's file → blocker naming reference 2, no props in the job",
    foreignMisc.blockers.some((b) => /reference 2 must be one of your own files/.test(b)) && !(foreignMisc.job as Any).props, JSON.stringify(foreignMisc.blockers));
  // OF1: the owner-id set (content moved between accounts keeps its former id in the key)
  {
    const SET = [UID, OTHER];
    const former = `${S}/uploads/${OTHER}/a.mp4`;
    const withSet = await buildWanJob(asAdmin(db), UID, { clip_url: former, character_id: ARIA } as Any, SET);
    const noSet = await buildWanJob(asAdmin(db), UID, { clip_url: former, character_id: ARIA } as Any);
    const evilSet = await buildWanJob(asAdmin(db), UID, { clip_url: "https://evil.example/a.mp4", character_id: ARIA } as Any, SET);
    const miscSet = await buildWanJob(asAdmin(db), UID, { clip_url: CLIP, character_id: ARIA, misc: [misc(1)[0], { url: `${S}/uploads/${OTHER}/p.png`, label: "theirs" }] } as Any, SET);
    const thirdSet = await buildWanJob(asAdmin(db), UID, { clip_url: `${S}/uploads/${"33333333-3333-4333-8333-333333333333"}/a.mp4`, character_id: ARIA } as Any, SET);
    check("OF1 A clip under a former owner id + the set → no clip blocker, the clip is in the job",
      !withSet.blockers.some((b) => /The clip must be one of your own files/.test(b)) && (withSet.job as Any).clip?.url === former, JSON.stringify(withSet.blockers));
    check("OF1 A the same clip WITHOUT the set → the blocker, no clip",
      noSet.blockers.some((b) => /The clip must be one of your own files/.test(b)) && !(noSet.job as Any).clip, JSON.stringify(noSet.blockers));
    check("OF1 A a foreign host stays a blocker with any set; an id outside the set too",
      evilSet.blockers.some((b) => /The clip must be one of your own files/.test(b)) && !(evilSet.job as Any).clip &&
      thirdSet.blockers.some((b) => /The clip must be one of your own files/.test(b)), JSON.stringify([evilSet.blockers, thirdSet.blockers]));
    check("OF1 A a Misc reference under a former owner id + the set → no blocker, the props are in the job",
      miscSet.blockers.length === 0 && (miscSet.job as Any).props?.length === 2, JSON.stringify(miscSet.blockers));
  }
  const atLabel = await build(db, { misc: [{ url: misc(1)[0].url, label: "@Image1 car" }] });
  check("A Misc: a label with @ → the label words", atLabel.blockers.some((b) => b.includes(PROP_LABEL_ERROR)), JSON.stringify(atLabel.blockers));
  const eleven = await build(db, { background_id: BG1, misc: misc(6) });
  check("A 11 pictures → checkJob's blocker", eleven.blockers.some((b) => /needs 11 pictures; Wan 3.0 takes at most 10/.test(b)), JSON.stringify(eleven.blockers));
  const nobody = await build(db, { character_id: THEIRS });
  check("A another user's character → blocker, characterId \"\"", nobody.characterId === "" && nobody.blockers.some((b) => /not one of your characters/.test(b)));
  const several = await build(db, { character_id: NOFACE, clip_url: "https://evil.example/a.mp4", misc: misc(7) });
  check("A several problems → every blocker listed", several.blockers.length === 3, JSON.stringify(several.blockers));
  const texts = await build(db, { notes: "  ", extra: "my extra" });
  check("A texts: blank notes = the character's, given extra = given", (texts.job as Any).goal === "Aria notes" && (texts.job as Any).user === "my extra");
  check("A every build: reads only (no DB write, no fetch)", db.writes.length === 0 && !log.some((l) => l.startsWith("write:") || l.startsWith("fetch:")), JSON.stringify(log));
}

// ── B. the pure parts ─────────────────────────────────────────────────────────────────────────────
{
  check("B auto budget = 14 s", act.WAN_AUTO_MAX_SECONDS === 14);
  check("B video 480p 5 s = 5 × 0.0612 + 0.01 analysis = 0.316", act.estimateVideoUsd({ resolution: "480p", duration: 5 }) === 0.316);
  check("B video 480p auto = 14 × 0.0612 + 0.01 = 0.8668", act.estimateVideoUsd({ resolution: "480p", duration: "auto" }) === 0.8668);
  check("B video 1080p 10 s = 2.52 + 0.01 = 2.53", act.estimateVideoUsd({ resolution: "1080p", duration: 10 }) === 2.53);
  check("B image default (80 steps × 1) = 0.064 + 0.01 prompt = 0.074", act.estimateImageUsd({}) === 0.074);
  check("B image 40 steps × 3 = 0.129 + 0.01 = 0.139", act.estimateImageUsd({ steps: 40, batch: 3 }) === 0.139);
  check("B upscale 10 s = 0.03; unknown length = 60 s = 0.18", act.estimateUpscaleUsd(10, "720p") === 0.03 && act.estimateUpscaleUsd(null, "1080p") === 0.18);
  const a = act.claimId(["video", UID, CLIP, ARIA], 100);
  check("B claim: deterministic, a UUID v8 with the RFC variant", a === act.claimId(["video", UID, CLIP, ARIA], 100) &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(a), a);
  check("B claim: another bucket / clip / character / kind → another id", new Set([a, act.claimId(["video", UID, CLIP, ARIA], 101),
    act.claimId(["video", UID, CLIP + "x", ARIA], 100), act.claimId(["video", UID, CLIP, BEA], 100), act.claimId(["image", UID, CLIP, ARIA], 100)]).size === 5);
  const ids = act.claimIds(["video", UID, CLIP, ARIA], 100 * act.CLAIM_BUCKET_MS + 5);
  check("B claimIds: this bucket and the one before", ids.current === a && ids.previous === act.claimId(["video", UID, CLIP, ARIA], 99));
  const fresh = () => "fresh";
  const dec = (rows: Any[]) => act.claimDecision(rows, ids, fresh);
  check("B decision: nothing → the claim", same(dec([]), { id: ids.current }));
  check("B decision: the claim failed → a fresh id", same(dec([{ id: ids.current, status: "failed", created_at: "" }]), { id: "fresh" }));
  check("B decision: last bucket's live / done row → skip", "skip" in dec([{ id: ids.previous, status: "processing", created_at: "" }]) &&
    "skip" in dec([{ id: ids.current, status: "completed", created_at: "" }]));
  check("B decision: last bucket's failed row → the claim", same(dec([{ id: ids.previous, status: "failed", created_at: "" }]), { id: ids.current }));
  check("B trim plan: 20 s, none asked → the first 14 s", same(act.trimPlan(20), { start: 0, seconds: 14 }));
  check("B trim plan: 10 s, none asked → no cut; 14.04 s (the grace) → no cut; 14.06 s → cut",
    act.trimPlan(10) === null && act.trimPlan(14.04) === null && same(act.trimPlan(14.06), { start: 0, seconds: 14 }));
  check("B trim plan: asked → as asked (defaults start 0, 14 s)", same(act.trimPlan(10, { start: 2 }), { start: 2, seconds: 14 }) &&
    same(act.trimPlan(20, { start: 3, seconds: 5 }), { start: 3, seconds: 5 }));
}

// ── C. the tools (in-memory MCP client, fake cores, a fake guard that logs) ──────────────────────────
const STAMP = { via: { token: "tok-golden", tokenName: "golden", at: "2026-10-02T12:00:00.000Z" } };
type GuardOpts = { slot?: string; spend?: string };
function fakeGuard(o: GuardOpts) {
  return {
    async assertSlot() { log.push("guard:slot"); if (o.slot) throw new McpRefusal(o.slot); },
    async assertCanSpend(usd: number, what: string) { log.push(`guard:spend:${what}:${usd}`); if (o.spend) throw new McpRefusal(o.spend); },
    stamp() { log.push("guard:stamp"); return STAMP; },
    async budget() { return { capUsd: 0, spentTodayUsd: 0, inFlight: 0, maxInFlight: 0, paused: false }; },
  };
}
const CANNED: Any = {
  model: "golden", usd: 0.0123, bodies: [], checks: ["golden check"],
  analysis: { people: [{ id: "P1", description: "the woman", on_screen: "0-3" }], assignments: [{ label: "Subject 1", person: "P1", target: "the woman in the red coat in @Video1" }],
    keep: [], notes: ["a note"], changes: [], description: "", problems: [] },
};
const NOW = Date.parse("2026-10-02T12:00:30Z");
const DEADLINE = NOW + 280_000;
const calls: { start: Any[]; swap: Any[]; up: Any[]; analyze: Any[] } = { start: [], swap: [], up: [], analyze: [] };
function fakeDeps(over: Partial<Any> = {}): Any {
  return {
    now: () => NOW,
    freshId: () => "f0000000-0000-4000-8000-000000000001",
    prepareAndAnalyze: async (a: Any) => { log.push("analyze"); calls.analyze.push(a); return { job: { ...a.job }, seconds: 3, trimmed: null, result: CANNED }; },
    startWanJob: async (_db: unknown, _u: string, input: Any) => { log.push("start:wan"); calls.start.push(input);
      return { ok: true, generationId: input.id, jobRef: "atlas:golden", prompt: "PROMPT", settings: { resolution: "480p", duration: 3, ratio: "adaptive", audio: true, enable_thinking: false }, usd: 0.1836 }; },
    startSwapJob: async (_db: unknown, _u: string, input: Any) => { log.push("start:swap"); calls.swap.push(input); return { ok: true, generationId: input.id, jobRef: "rp-1", seed: 7, usd: 0.064 }; },
    startUpscaleJob: async (_db: unknown, _u: string, input: Any) => { log.push("start:upscale"); calls.up.push(input);
      return { ok: true, generationId: "u0000000-0000-4000-8000-000000000001", jobRef: "atlas:up", usd: 0.03, seconds: 10, job: { id: "x" } }; },
    ...over,
  };
}
async function harness(db: FakeDb, guardOpts: GuardOpts = {}, deps: Any = fakeDeps(), ctxExtra: Obj = {}) {
  const server = new McpServer({ name: "golden", version: "0" });
  const ctx: Any = { userId: UID, tokenId: "tok-golden", tokenName: "golden", admin: db, guard: fakeGuard(guardOpts), playbook: "", deadlineMs: DEADLINE, ...ctxExtra };
  act.registerAct(server, ctx, deps);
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
const reset = () => { log.length = 0; fetched = []; calls.start = []; calls.swap = []; calls.up = []; calls.analyze = []; };
const text = (r: Any) => String(r?.content?.[0]?.text ?? "");
const at = (s: string) => log.findIndex((l) => l === s || l.startsWith(s));
const VIDEO = { clip_url: CLIP, character_id: ARIA, resolution: "480p" };
stub = () => undefined;

// C0 the list and the schemas
{
  const h = await harness(fixture());
  const list = await h.client.listTools();
  const names = list.tools.map((t) => t.name).sort();
  check("C list: exactly the four act tools (trim_clip / mark_trending / reconcile are slice read's)",
    same(names, ["generate_image", "generate_video", "save_to_wardrobe", "upscale_video"]), JSON.stringify(names));
  // 2026-10-06 (docs/MODELS.md §3 E — Daniel: "don't mention Atlas anywhere"): no title / description / input description
  const named = list.tools.flatMap((t) => [t.title ?? "", t.description ?? "", ...Object.values((t.inputSchema.properties ?? {}) as Record<string, Any>).map((p) => p.description ?? "")]).filter((w: string) => /atlas/i.test(w));
  check("C no title or description names the provider", named.length === 0, JSON.stringify(named).slice(0, 300));
  const gv = list.tools.find((t) => t.name === "generate_video") as Any;
  const props = gv.inputSchema.properties as Obj;
  check("C generate_video: no prompt_override, no analysis input; resolution required",
    !("prompt_override" in props) && !("analysis" in props) && !("prompt" in props) && (gv.inputSchema.required as string[]).includes("resolution"),
    JSON.stringify(Object.keys(props)));
  const notesDesc = String((props.notes as Any)?.description ?? "");
  // R1 (2026-10-15): facts, not steering — the analysis writes the prompt; a timeout does not cancel; no "never …" advice
  check("C generate_video: the notes and the tool say the analysis writes the prompt (facts, no steering)",
    notesDesc.includes("What the Gemini analysis should make happen or keep (it writes the prompt from the owner's templates)") &&
    String(gv.description).includes("The prompt is written by the Gemini analysis from the owner's templates and your notes / extra") &&
    String(gv.description).includes("A client timeout while this runs does NOT cancel it: the job goes on") &&
    !/never a chain|never send again|You do not write/.test(String(gv.description) + notesDesc));
  check("C every field of every act tool has a description", list.tools.every((t) =>
    Object.values((t.inputSchema.properties ?? {}) as Record<string, Any>).every((p) => typeof p.description === "string" && p.description.length > 10)));
  check("C wanJobFields is the shape generate_video shares", Object.keys(wanJobFields).every((k) => k in props));
  await h.close();
}

// C1 the guard refuses the slot → nothing after it
for (const [tool, args] of [
  ["generate_video", VIDEO],
  ["generate_image", { character_id: ARIA, canvas_url: `${S}/uploads/${UID}/trending/item2/0.jpg`, task: "" }],
  ["upscale_video", { url: `${S}/uploads/${UID}/clip.mp4`, resolution: "720p" }],
] as const) {
  const db = fixture();
  reset();
  const h = await harness(db, { slot: "SLOT REFUSED (golden)" });
  const r = await h.call(tool, args as Obj);
  check(`C ${tool}: assertSlot throws → refused with its words; no spend check, no analysis, no start, no write, no fetch`,
    r.isError === true && text(r).includes("SLOT REFUSED (golden)") && at("guard:slot") >= 0 && at("guard:spend") < 0 &&
    !log.some((l) => l === "analyze" || l.startsWith("start:") || l.startsWith("write:") || l.startsWith("fetch:")) && db.writes.length === 0,
    JSON.stringify({ r: text(r), log }));
  await h.close();
}
// C2 the guard refuses the spend → nothing after it; the estimate it was asked for
for (const [tool, args, est] of [
  ["generate_video", VIDEO, "guard:spend:video:0.8668"],
  ["generate_image", { character_id: ARIA, canvas_url: `${S}/uploads/${UID}/trending/item2/0.jpg`, task: "", steps: 40, batch: 3 }, "guard:spend:image:0.139"],
  ["upscale_video", { url: `${S}/uploads/${UID}/clip.mp4`, resolution: "720p" }, "guard:spend:upscale:0.18"],
] as const) {
  const db = fixture();
  reset();
  const h = await harness(db, { spend: "CAP REFUSED (golden)" });
  const r = await h.call(tool, args as Obj);
  check(`C ${tool}: assertCanSpend throws → slot then spend(${est.split(":").pop()}), then nothing`,
    r.isError === true && text(r).includes("CAP REFUSED (golden)") && at("guard:slot") < at(est) && at(est) >= 0 &&
    !log.some((l) => l === "analyze" || l.startsWith("start:") || l.startsWith("write:") || l.startsWith("fetch:")) && db.writes.length === 0,
    JSON.stringify({ r: text(r), log }));
  await h.close();
}
// C3 generate_video: the order and what the core is handed
{
  const db = fixture();
  reset();
  const h = await harness(db);
  const r = await h.call("generate_video", { ...VIDEO, notes: "she waves", trim: { start: 1 } });
  const ids = act.claimIds(["video", UID, CLIP, ARIA], NOW);
  const s = calls.start[0];
  check("C generate_video: slot → spend → analysis → stamp → start", r.isError !== true && at("guard:slot") < at("guard:spend") &&
    at("guard:spend") < at("analyze") && at("analyze") < at("guard:stamp") && at("guard:stamp") < at("start:wan"), JSON.stringify(log));
  // E1 (2026-10-12): the stamp + the pictures the job carries (params.references)
  const stampOnly = (x: Record<string, unknown> | undefined) => {
    const { references: _r, ...rest } = x ?? {};
    void _r;
    return rest;
  };
  check("C generate_video: the core gets the claim id, the stamp, the analysis + its cost, the deadline, the character",
    s && s.id === ids.current && same(stampOnly(s.extraParams), STAMP) && s.analysisUsd === 0.0123 && s.analysis === undefined ? false :
      s && s.id === ids.current && same(stampOnly(s.extraParams), STAMP) && s.analysisUsd === 0.0123 && same(s.analysis, CANNED) && s.deadlineMs === DEADLINE &&
      s.characterId === ARIA && s.key === "stub-key-act-1234" && s.keyInfo.id === KEY_ID && !("promptOverride" in s), JSON.stringify(s));
  {
    const refs = s?.extraParams?.references;
    const pics = s?.job?.characters?.[0];
    check("C generate_video (E1): params.references = the job's pictures — face / body / expressions with their ★ default ids, the outfit with its wardrobe id and name",
      !!refs && refs.face?.url === pics?.face?.url && refs.body?.url === pics?.body?.url && refs.expressions?.url === pics?.expressions?.url &&
        /^a0000000-/.test(refs.face?.assetId ?? "") && /^a0000000-/.test(refs.body?.assetId ?? "") && /^a0000000-/.test(refs.expressions?.assetId ?? "") &&
        refs.outfit?.url === pics?.outfit?.url && typeof refs.outfit?.id === "string" && refs.outfit?.name === "o1.jpg" && !("props" in refs), JSON.stringify(refs));
  }
  check("C generate_video: the analysis merged (Gemini's target), the notes kept, settings as asked",
    s?.job.characters[0].target === "the woman in the red coat in @Video1" && s?.job.goal === "she waves" && same(s?.settings, { resolution: "480p", duration: "auto", ratio: "adaptive" }));
  check("C generate_video: the trim and the analysis deadline are handed on", same(calls.analyze[0]?.trim, { start: 1 }) &&
    calls.analyze[0]?.deadline === DEADLINE - 90_000);
  check("C generate_video (PK1): the analysis gets the owner's own OpenRouter key", calls.analyze[0]?.llmKey === OR_KEY, calls.analyze[0]?.llmKey);
  check("C generate_video: the answer = the route's + id, analysisUsd, problems", r.structuredContent?.id === ids.current &&
    r.structuredContent?.jobRef === "atlas:golden" && r.structuredContent?.analysisUsd === 0.0123 && same(r.structuredContent?.problems, ["golden check"]),
    JSON.stringify(r.structuredContent));
  check("C generate_video (fake core): the tool itself wrote nothing", db.writes.length === 0);
  await h.close();
}
// C4 blockers, no key, dry run
{
  const db = fixture();
  reset();
  const h = await harness(db);
  const r = await h.call("generate_video", { ...VIDEO, clip_url: "https://evil.example/a.mp4", misc: misc(7) });
  check("C generate_video: blockers → refused in words, the guard never asked", r.isError === true && /fix these first/.test(text(r)) &&
    /at most 6 references/.test(text(r)) && /The clip must be/.test(text(r)) && at("guard:") < 0 && !calls.start.length, text(r));
  await h.close();
  const noKey = fixture(false);
  reset();
  const h2 = await harness(noKey);
  const r2 = await h2.call("generate_video", VIDEO);
  check("C generate_video: no key → no_key, the guard never asked", r2.isError === true && /^no_key: /.test(text(r2)) && at("guard:") < 0, text(r2));
  const r3 = await h2.call("upscale_video", { url: `${S}/uploads/${UID}/clip.mp4`, resolution: "720p" });
  check("C upscale_video: no key → no_key before the guard", r3.isError === true && /^no_key: /.test(text(r3)) && at("guard:") < 0, text(r3));
  await h2.close();
  // PK1: the media key there, the OpenRouter key not — the analysis cannot run: refused before the guard
  const noLlm = fixture(true, false);
  reset();
  const h2b = await harness(noLlm);
  const r4 = await h2b.call("generate_video", VIDEO);
  check("C generate_video (PK1): no OpenRouter key → no_openrouter_key, the guard never asked, no analysis",
    r4.isError === true && /^no_openrouter_key: /.test(text(r4)) && at("guard:") < 0 && !calls.analyze.length, text(r4));
  const r5 = await h2b.call("generate_image", { character_id: ARIA, canvas_url: `${S}/uploads/${UID}/photo.jpg`, task: "x" });
  check("C generate_image (PK1): no OpenRouter key (the prompt writer's) → no_openrouter_key before the guard",
    r5.isError === true && /^no_openrouter_key: /.test(text(r5)) && at("guard:") < 0 && !calls.swap?.length, text(r5));
  const noGpu = fixture(true, true, false);
  reset();
  const h2c = await harness(noGpu);
  const r6 = await h2c.call("generate_image", { character_id: ARIA, canvas_url: `${S}/uploads/${UID}/photo.jpg`, task: "x" });
  check("C generate_image (PK1 D): no RunPod key with an endpoint → no_runpod_key before the guard",
    r6.isError === true && /^no_runpod_key: /.test(text(r6)) && at("guard:") < 0, text(r6));
  await h2c.close();
  const dryNo = await h2b.call("generate_video", { ...VIDEO, duration: 5, dry_run: true });
  check("C generate_video dry_run (PK1): no OpenRouter key → ready false + the words", dryNo.isError !== true && (dryNo.structuredContent as Any).ready === false &&
    /^no_openrouter_key: /.test(String((dryNo.structuredContent as Any).missing)), JSON.stringify(dryNo.structuredContent).slice(0, 300));
  await h2b.close();
  reset();
  const h3 = await harness(db);
  const dry = await h3.call("generate_video", { ...VIDEO, duration: 5, dry_run: true });
  const sc = dry.structuredContent as Any;
  check("C generate_video dry_run: ready, the pictures in @ order, the estimate — no guard, no analysis, no start, no write",
    dry.isError !== true && sc.ready === true && sc.pictures[0].token === "@Video1" && sc.pictures.length === 5 && sc.estimate_usd === 0.316 &&
    at("guard:") < 0 && !calls.analyze.length && !calls.start.length && db.writes.length === 0, JSON.stringify(sc));
  const dryBad = await h3.call("generate_video", { ...VIDEO, character_id: NOFACE, dry_run: true });
  check("C generate_video dry_run with a blocker: answered (not an error) with ready false + the blocker",
    dryBad.isError !== true && (dryBad.structuredContent as Any).ready === false && /needs a face/.test(JSON.stringify((dryBad.structuredContent as Any).blockers)));
  await h3.close();
}
// C5 duplicates
{
  const ids = act.claimIds(["video", UID, CLIP, ARIA], NOW);
  const run = async (rows: Row[], extra: Obj = {}) => {
    const db = fixture();
    db.tables.generations.push(...rows);
    reset();
    const h = await harness(db);
    const r = await h.call("generate_video", { ...VIDEO, ...extra });
    await h.close();
    return r;
  };
  const live = await run([{ id: ids.current, user_id: UID, status: "processing", created_at: "2026-10-02T12:00:10Z" }]);
  check("C duplicate: the claim's row live → skipped with its id, no guard, nothing started",
    live.isError !== true && (live.structuredContent as Any).skipped === true && (live.structuredContent as Any).generationId === ids.current &&
    at("guard:") < 0 && !calls.start.length, JSON.stringify(live.structuredContent));
  const prev = await run([{ id: ids.previous, user_id: UID, status: "pending", created_at: "2026-10-02T11:59:50Z" }]);
  check("C duplicate: last bucket's row live → skipped", (prev.structuredContent as Any)?.skipped === true && !calls.start.length);
  const theirs = await run([{ id: ids.current, user_id: OTHER, status: "processing", created_at: "2026-10-02T12:00:10Z" }]);
  check("C duplicate: another user's row is never read as a claim", (theirs.structuredContent as Any)?.skipped !== true && calls.start.length === 1);
  const failed = await run([{ id: ids.current, user_id: UID, status: "failed", created_at: "2026-10-02T12:00:10Z" }]);
  check("C duplicate: the claim's row failed → a fresh id runs", failed.isError !== true && calls.start[0]?.id === "f0000000-0000-4000-8000-000000000001");
  const repeat = await run([{ id: ids.current, user_id: UID, status: "processing", created_at: "2026-10-02T12:00:10Z" }], { allow_repeat: true });
  check("C allow_repeat: sent under a fresh id despite the live claim", repeat.isError !== true && calls.start[0]?.id === "f0000000-0000-4000-8000-000000000001");
  // a twin that raced past the read: the core's 409 → skipped
  const db = fixture();
  reset();
  const h = await harness(db, {}, fakeDeps({ startWanJob: async () => ({ ok: false, status: 409, error: "that job was already sent" }) }));
  const race = await h.call("generate_video", VIDEO);
  check("C race: the core's 409 (the primary key) → skipped with the claim id", race.isError !== true &&
    (race.structuredContent as Any).skipped === true && (race.structuredContent as Any).generationId === ids.current, JSON.stringify(race));
  await h.close();
}
// C6 the character deleted between the build and the start; other core refusals
{
  const db = fixture();
  reset();
  const h = await harness(db, {}, fakeDeps({ startWanJob: async () => ({ ok: false, status: 400, error: "character not found" }) }));
  const r = await h.call("generate_video", VIDEO);
  check("C character deleted meanwhile: the core's refusal in words", r.isError === true && /character was deleted meanwhile/.test(text(r)), text(r));
  await h.close();
  const h2 = await harness(db, {}, fakeDeps({ startWanJob: async () => ({ ok: false, status: 502, error: "Uploading @Image1 to Atlas failed: boom", generationId: "g-1" }) }));
  const r2 = await h2.call("generate_video", VIDEO);
  check("C a failure after the row: refused, naming the generation", r2.isError === true && /Atlas failed: boom/.test(text(r2)) && /g-1/.test(text(r2)), text(r2));
  await h2.close();
  const h3 = await harness(db, {}, fakeDeps({ prepareAndAnalyze: async () => { log.push("analyze"); throw new McpRefusal("The clip is 20.0 s …"); } }));
  reset();
  const r3 = await h3.call("generate_video", VIDEO);
  check("C an analysis refusal: in words, the core never called", r3.isError === true && /20\.0 s/.test(text(r3)) && !calls.start.length);
  await h3.close();
}
// C7 generate_image
{
  const db = fixture();
  reset();
  const h = await harness(db);
  const canvas = `${S}/uploads/${UID}/trending/item2/0.jpg`;
  const r = await h.call("generate_image", { character_id: ARIA, canvas_url: canvas, task: "keep the beach", outfit_id: O2, extra_urls: [misc(1)[0].url] });
  const s = calls.swap[0];
  const ids = act.claimIds(["image", UID, canvas, ARIA], NOW);
  check("C generate_image: slot → spend → stamp → start; the claim id, the stamp, a RELATIVE deadline",
    r.isError !== true && at("guard:slot") < at("guard:spend:image:0.074") && at("guard:stamp") < at("start:swap") &&
    s?.id === ids.current && same(s?.extraParams, STAMP) && s?.deadlineMs === DEADLINE - NOW && s?.task === "keep the beach" && s?.outfitId === O2 &&
    s?.characterId === ARIA, JSON.stringify(s));
  check("C generate_image: the answer = the route's + id", r.structuredContent?.id === ids.current && r.structuredContent?.seed === 7);
  reset();
  const bad = await h.call("generate_image", { character_id: ARIA, canvas_url: "https://evil.example/p.jpg", task: "" });
  check("C generate_image: a foreign canvas → refused before the guard", bad.isError === true && at("guard:") < 0 && /canvas_url/.test(text(bad)));
  // EX1 (2026-10-25): a slot is a POSITION — a picture of hers of another kind is taken (her face in the body slot); a
  // picture that is not hers (Bea's face) is refused in resolveSwapSlots' words before the guard; her extras by id
  // (character_extras) must be her EXTRA pictures
  const otherKind = await h.call("generate_image", { character_id: ARIA, canvas_url: canvas, task: "", ref_assets: { body: F1 } });
  check("C EX1 generate_image: a picture of hers of another kind (her face in the body slot) → taken (a slot is a position)", otherKind.isError !== true, text(otherKind));
  reset();
  const badPick = await h.call("generate_image", { character_id: ARIA, canvas_url: canvas, task: "", ref_assets: { body: BEAF } });
  check("C generate_image: a picked picture that is not hers → resolveSwapSlots' words before the guard", badPick.isError === true && at("guard:") < 0 && /isn't Aria's/.test(text(badPick)), text(badPick));
  reset();
  const notExtra = await h.call("generate_image", { character_id: ARIA, canvas_url: canvas, task: "", character_extras: [F2] });
  check("C EX1 generate_image: character_extras naming a picture of hers that is no extra → refused in words before the guard", notExtra.isError === true && at("guard:") < 0 && /That extra isn't Aria's/.test(text(notExtra)), text(notExtra));
  const XTRA = "a0000000-0000-4000-8000-0000000000e7";
  db.tables.character_assets.push({ id: XTRA, character_id: ARIA, user_id: UID, role: "extra", url: `${S}/characters/${UID}/${ARIA}/refs/full.jpg`, name: "full.jpg", width: null, height: null, is_default: false, sort: 0, created_at: "2026-09-01T00:00:00Z", label: "Full sheet" });
  reset();
  const withHer = await h.call("generate_image", { character_id: ARIA, canvas_url: canvas, task: "", ref_assets: { face: XTRA }, character_extras: [XTRA] });
  check("C EX1 generate_image: her full-sheet extra as the face + character_extras → the core gets refAssets.face = it and extraAssets = [it]",
    withHer.isError !== true && calls.swap[0]?.refAssets?.face === XTRA && same(calls.swap[0]?.extraAssets, [XTRA]), JSON.stringify(calls.swap[0] ?? text(withHer)));
  await h.close();
}
// C8 upscale_video
{
  const db = fixture();
  reset();
  const h = await harness(db);
  const r = await h.call("upscale_video", { url: `${S}/uploads/${UID}/clip.mp4`, resolution: "1080p" });
  const u = calls.up[0];
  check("C upscale_video: slot → spend → stamp → start; the stamp and the ABSOLUTE deadline",
    r.isError !== true && at("guard:slot") < at("guard:spend:upscale") && at("guard:stamp") < at("start:upscale") && same(u?.extraParams, STAMP) &&
    u?.deadlineMs === DEADLINE && u?.body.url === `${S}/uploads/${UID}/clip.mp4` && u?.body.resolution === "1080p", JSON.stringify(u));
  reset();
  const both = await h.call("upscale_video", { url: `${S}/uploads/${UID}/clip.mp4`, source_id: id(5), resolution: "720p" });
  const theirs = await h.call("upscale_video", { url: `${S}/uploads/${OTHER}/clip.mp4`, resolution: "720p" });
  check("C upscale_video: two sources / another user's file → refused before the guard", both.isError === true && theirs.isError === true && at("guard:") < 0);
  reset();
  const none = await h.call("upscale_video", { url: `${S}/uploads/${UID}/clip.mp4` });
  check("E3 upscale_video without a resolution → the exact sentence with the options, before the key and the guard, nothing started",
    none.isError === true && text(none) === act.UPSCALE_RESOLUTION_WORDS &&
      text(none) === 'Not sent: upscale_video needs a resolution — "720p" or "1080p" (60 fps, $0.003 per second of video either way). There is no default: pass resolution and call again.' &&
      at("guard:") < 0 && calls.up.length === 0, text(none));
  await h.close();
}
// OF1 C: a ctx carrying the owner-id set — upscale_video, generate_video, generate_image, save_to_wardrobe
{
  const SET = [UID, OTHER];
  const db = fixture();
  reset();
  const h = await harness(db, {}, fakeDeps(), { ownerIds: SET });
  const former = `${S}/uploads/${OTHER}/clip.mp4`;
  const up = await h.call("upscale_video", { url: former, resolution: "720p" });
  check("OF1 C upscale_video: a former owner's clip + the ctx's set → not refused as foreign; startUpscaleJob gets ownerIds",
    up.isError !== true && same(calls.up[0]?.ownerIds, SET) && calls.up[0]?.body.url === former, JSON.stringify(calls.up[0] ?? text(up)));
  reset();
  const vid = await h.call("generate_video", { ...VIDEO, clip_url: former });
  check("OF1 C generate_video: the former owner's clip passes with the set; prepareAndAnalyze gets ownerIds; the clip is in the job",
    vid.isError !== true && same(calls.analyze[0]?.ownerIds, SET) && calls.analyze[0]?.job?.clip?.url === former, JSON.stringify(calls.analyze[0]?.ownerIds ?? text(vid)));
  reset();
  const img = await h.call("generate_image", { character_id: ARIA, canvas_url: `${S}/uploads/${OTHER}/canvas.jpg`, task: "golden" });
  check("OF1 C generate_image: a former owner's canvas passes the own-file check with the set", !/canvas_url/.test(text(img)) || img.isError !== true, text(img));
  setPictureProbe(async () => ({ format: "png", width: 1024, height: 1536 }));
  const saved = await h.call("save_to_wardrobe", { url: `${S}/uploads/${OTHER}/old.png`, kind: "misc" });
  check("OF1 C save_to_wardrobe: a former owner's picture + the set → saved as this user's row, url unchanged",
    saved.isError !== true && (saved.structuredContent as Any)?.item?.user_id === UID && (saved.structuredContent as Any)?.item?.url === `${S}/uploads/${OTHER}/old.png`, JSON.stringify(saved.structuredContent ?? text(saved)));
  setPictureProbe(null);
  // an EMPTY set refuses everything (a wiring bug shows)
  const h0 = await harness(db, {}, fakeDeps(), { ownerIds: [] });
  reset();
  const none = await h0.call("upscale_video", { url: `${S}/uploads/${UID}/clip.mp4`, resolution: "720p" });
  check("OF1 C an EMPTY set refuses even the account's own file", none.isError === true && calls.up.length === 0, text(none));
  await h0.close();
  await h.close();
}
// C8b the note (2026-10-06, opus5-changes/2026-10-07-models/g-sent-notes): beside the stamp (params.note), trimmed
{
  const db = fixture();
  reset();
  const h = await harness(db);
  const up = await h.call("upscale_video", { url: `${S}/uploads/${UID}/clip.mp4`, resolution: "1080p", note: "  Adam: the 1080p for Monday  " });
  const vid = await h.call("generate_video", { ...VIDEO, note: "redo c-014 with the gym top", allow_repeat: true });
  check("C upscale_video / generate_video: `note` rides beside the stamp (params.note), trimmed",
    up.isError !== true && vid.isError !== true && same(calls.up[0]?.extraParams, { ...STAMP, note: "Adam: the 1080p for Monday" }) &&
      // E1: + the job's pictures (params.references — C above checks them)
      same({ ...calls.start[0]?.extraParams, references: undefined }, { ...STAMP, note: "redo c-014 with the gym top", references: undefined }),
    JSON.stringify({ up: calls.up[0]?.extraParams, wan: calls.start[0]?.extraParams }));
  await h.close();
}
// C9 save_to_wardrobe
{
  const db = fixture();
  reset();
  // E3: the picture pre-flight reads the file's header — here a stand-in (the network is blocked)
  const probed: string[] = [];
  setPictureProbe(async (u) => {
    probed.push(u);
    return /tiny/.test(u) ? { format: "png", width: 200, height: 900 } : /\.heic$/.test(u) ? { format: "heic", width: null, height: null } : { format: "png", width: 1024, height: 1536 };
  });
  const h = await harness(db);
  const first = await h.call("save_to_wardrobe", { url: SWAP_OUT, kind: "misc", name: " the pose " });
  const item = (first.structuredContent as Any)?.item;
  check("C save_to_wardrobe: an own swap output → a misc row for this user, not copied, last in the kind's top folder (props)",
    first.isError !== true && item?.user_id === UID && item?.kind === "misc" && item?.url === SWAP_OUT && item?.folder === "props" && item?.name === "the pose" &&
    item?.sort === 1, JSON.stringify(first.structuredContent));
  check("E3 save_to_wardrobe: made_by agent, the size read from the file", item?.made_by === "agent" && item?.width === 1024 && item?.height === 1536 && probed.includes(SWAP_OUT),
    JSON.stringify(item));
  const again = await h.call("save_to_wardrobe", { url: SWAP_OUT, kind: "misc" });
  check("C save_to_wardrobe: the same picture again → the first item, nothing inserted",
    (again.structuredContent as Any)?.existed === true && (again.structuredContent as Any)?.item?.id === item?.id &&
    db.writes.filter((w) => w.table === "wardrobe_items").length === 1);
  const foldered = await h.call("save_to_wardrobe", { url: `${S}/uploads/${UID}/frame.png`, kind: "outfit", folder: "agent/looks" });
  check("C save_to_wardrobe: a folder → under the kind's top folder (outfits/agent/looks), sort 0 in it", (foldered.structuredContent as Any)?.item?.folder === "outfits/agent/looks" &&
    (foldered.structuredContent as Any)?.item?.sort === 0, JSON.stringify(foldered.structuredContent));
  const folderRow = (db.tables.wardrobe_folders ?? []).find((r) => r.path === "outfits/agent/looks");
  check("E3 save_to_wardrobe: the new folder gets a wardrobe_folders row made_by agent (the sparkle); the answer says new_folder",
    folderRow?.made_by === "agent" && folderRow?.user_id === UID && (foldered.structuredContent as Any)?.new_folder === "outfits/agent/looks", JSON.stringify(db.tables.wardrobe_folders));
  const gym = await h.call("save_to_wardrobe", { url: `${S}/uploads/${UID}/gym.png`, kind: "outfit", folder: "gym" });
  const full = await h.call("save_to_wardrobe", { url: `${S}/uploads/${UID}/car.png`, kind: "outfit", folder: "props/cars" });
  check("E3 save_to_wardrobe: \"gym\" + outfit = outfits/gym; a full path stays as given and takes its top folder's kind (props → misc)",
    (gym.structuredContent as Any)?.item?.folder === "outfits/gym" && (full.structuredContent as Any)?.item?.folder === "props/cars" && (full.structuredContent as Any)?.item?.kind === "misc",
    JSON.stringify([gym.structuredContent, full.structuredContent]));
  const intoExisting = await h.call("save_to_wardrobe", { url: `${S}/uploads/${UID}/gym2.png`, kind: "outfit", folder: "gym" });
  check("E3 save_to_wardrobe: a folder that already exists gets no folder row", !(intoExisting.structuredContent as Any)?.new_folder &&
    (db.tables.wardrobe_folders ?? []).filter((r) => r.path === "outfits/gym").length === 1, JSON.stringify(db.tables.wardrobe_folders));
  const before = db.writes.filter((w) => w.table === "wardrobe_items").length;
  const tiny = await h.call("save_to_wardrobe", { url: `${S}/uploads/${UID}/tiny.png`, kind: "outfit" });
  const heic = await h.call("save_to_wardrobe", { url: `${S}/uploads/${UID}/x.heic`, kind: "outfit" });
  check("E3 save_to_wardrobe: under 240 px / HEIC → refused with the sentence, nothing written, never upscaled",
    tiny.isError === true && text(tiny) === "Not saved: The picture is 200 × 900 px; a picture must be at least 240 × 240 px. It is never upscaled for you — use a larger one." &&
      heic.isError === true && /is HEIC; the models take JPEG, PNG or WebP/.test(text(heic)) && db.writes.filter((w) => w.table === "wardrobe_items").length === before,
    `${text(tiny)} | ${text(heic)}`);
  const refusals = await Promise.all([
    h.call("save_to_wardrobe", { url: "https://evil.example/x.png", kind: "misc" }),
    h.call("save_to_wardrobe", { url: `${S}/uploads/${OTHER}/x.png`, kind: "misc" }),
    h.call("save_to_wardrobe", { url: `${S}/uploads/${UID}/clip.mp4`, kind: "misc" }),
    h.call("save_to_wardrobe", { url: `${S}/uploads/${UID}/y.png`, kind: "misc", folder: "a/../b" }),
  ]);
  check("C save_to_wardrobe: foreign / another user's / a video / a bad folder → refused, nothing inserted",
    refusals.every((x) => x.isError === true) && db.writes.filter((w) => w.table === "wardrobe_items").length === before, refusals.map(text).join(" | "));
  check("C save_to_wardrobe: no guard (free)", at("guard:") < 0);
  setPictureProbe(null);
  await h.close();
}

// ── D. the REAL start cores behind registerAct (the analysis faked; providers stubbed to refuse) ─────
{
  const tmp = mkdtempSync(join(tmpdir(), "mcp-act-golden-"));
  try {
    const ff = (args: string[]) => execFileSync(ffmpegPath as unknown as string, ["-hide_banner", "-loglevel", "error", "-y", ...args]);
    ff(["-f", "lavfi", "-i", "testsrc=size=320x568:rate=24", "-t", "2", "-pix_fmt", "yuv420p", join(tmp, "clip.mp4")]);
    ff(["-f", "lavfi", "-i", "color=c=red:s=64x64", "-frames:v", "1", join(tmp, "pic.jpg")]);
    const mp4 = readFileSync(join(tmp, "clip.mp4"));
    const jpg = readFileSync(join(tmp, "pic.jpg"));
    stub = (url) => {
      if (url.startsWith(`${S}/uploads/${UID}/`) && url.endsWith(".mp4")) return new Response(new Uint8Array(mp4), { status: 200, headers: { "content-type": "video/mp4", "content-length": String(mp4.length) } });
      if (url.startsWith(`${S}/`)) return new Response(new Uint8Array(jpg), { status: 200, headers: { "content-type": "image/jpeg", "content-length": String(jpg.length) } });
      if (url.startsWith("https://api.atlascloud.ai/")) return new Response(JSON.stringify({ message: "golden: refused" }), { status: 500, headers: { "content-type": "application/json" } });
      if (url.startsWith("https://openrouter.ai/")) return new Response(JSON.stringify({ error: { message: "golden: refused" } }), { status: 500, headers: { "content-type": "application/json" } });
      if (url.startsWith("https://api.runpod.ai/")) throw new Error("golden: RunPod must never be called");
      return undefined;
    };
    const realDeps = (): Any => ({ now: () => Date.now(), freshId: () => "f0000000-0000-4000-8000-0000000000d1",
      prepareAndAnalyze: async (a: Any) => { log.push("analyze"); return { job: { ...a.job }, seconds: 2, trimmed: null, result: CANNED }; } });
    const generations = (db: FakeDb) => db.tables.generations as Any[];

    // D1 Wan
    {
      const db = fixture();
      reset();
      const h = await harness(db, {}, realDeps());
      const r = await h.call("generate_video", { ...VIDEO, outfit_id: null });
      const g = generations(db)[0];
      check("D wan: the row went in only after the guard and the analysis", at("guard:spend") < at("analyze") && at("analyze") < at("write:generations:insert"), JSON.stringify(log));
      check("D wan: the stubbed Atlas refused → the row failed, the answer names it, nothing submitted",
        r.isError === true && g?.status === "failed" && text(r).includes(g?.id) && !fetched.some((u) => u.endsWith("/generateVideo")), text(r));
      check("D wan: params.analysisUsd = Gemini's cost on the row", g?.params?.analysisUsd === 0.0123, JSON.stringify(g?.params?.analysisUsd));
      check("D wan GLUE G1: params.via = the guard's stamp (StartWanInput.extraParams)", same(g?.params?.via, STAMP.via), JSON.stringify(g?.params?.via));
      await h.close();
    }
    // D2 swap
    {
      const db = fixture();
      reset();
      const h = await harness(db, {}, realDeps());
      const r = await h.call("generate_image", { character_id: ARIA, canvas_url: `${S}/uploads/${UID}/trending/item2/0.jpg`, task: "golden" });
      const g = generations(db)[0];
      check("D swap: the row went in after the guard; the stubbed prompt writer failed it; RunPod never called",
        at("guard:spend") < at("write:generations:insert") && r.isError === true && g?.status === "failed" && !fetched.some((u) => u.includes("runpod")), text(r));
      check("D swap GLUE G2: params.via = the guard's stamp (StartSwapInput.extraParams)", same(g?.params?.via, STAMP.via), JSON.stringify(g?.params));
      await h.close();
    }
    // D3 upscale
    {
      const db = fixture();
      reset();
      const h = await harness(db, {}, realDeps());
      const r = await h.call("upscale_video", { url: `${S}/uploads/${UID}/clip.mp4`, resolution: "720p" });
      const g = generations(db)[0];
      check("D upscale: the row went in after the guard; the stubbed submit failed it",
        at("guard:spend") < at("write:generations:insert") && r.isError === true && g?.status === "failed", text(r));
      check("D upscale GLUE G3: params.via = the guard's stamp (startUpscaleJob's extraParams)", same(g?.params?.via, STAMP.via), JSON.stringify(g?.params));
      await h.close();
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
process.exit(0);
