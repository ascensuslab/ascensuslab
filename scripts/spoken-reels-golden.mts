// SP1 — a model's spoken reel into her Saved folder (2026-12-30, Adam; docs/changes/2026-12-30-spoken-reels-sp1.md):
// POST /api/agency/spoken-reels. Offline and free: the REAL route, Supabase client, S3 client and ffmpeg run on an in-memory
// PostgREST (globalThis.fetch) and a storage served on this machine (127.0.0.1); small clips are made by ffmpeg.
//   A  the key: none / unknown / revoked → 401; every other key → wrong_key; this one opens nothing else
//   B  the body: source_id, the types, the sizes, her name (exact, never retired, never guessed)
//   C  start: a PUT with its size and type signed, under uploads/<account>/; done: one Imported row in her folder
//   D  MOV → MP4 copied (the frames' own checksums), the MOV kept; HEVC keeps Apple's tag; what can't be copied is refused
//   E  the same reel twice, two calls at once, a call cut short → one row, one save
//   F  remove: Trash and back; used by a run, an edit, the Content Tracker, a move, a count → nothing changes
//   G  a read that fails → 500, nothing written
//                                                                     npm run spoken-reels:golden   (exit 0 = N/N OK)
import { AsyncLocalStorage } from "node:async_hooks";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";

const ROOT = new URL("..", import.meta.url).pathname;
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const [g, w] = [JSON.stringify(got), JSON.stringify(want)];
  if (g === w) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}\n  got  ${g?.slice(0, 1200)}\n  want ${w?.slice(0, 1200)}`);
  }
}

// ── the storage: one bucket in memory (PUT, HEAD, GET with ranges, the multipart calls) ──
type Obj = { body: Buffer; type: string };
const S = new Map<string, Obj>();
const parts = new Map<string, Buffer[]>();
const deletes: string[] = [];
let puts = 0;
const store = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  const key = decodeURIComponent(url.pathname).replace(/^\/bucket\//, "");
  const chunks: Buffer[] = [];
  req.on("data", (c: Buffer) => chunks.push(c));
  req.on("end", () => {
    let body = Buffer.concat(chunks);
    if (String(req.headers["content-encoding"] ?? "").includes("aws-chunked") || String(req.headers["x-amz-content-sha256"] ?? "").startsWith("STREAMING")) {
      const out: Buffer[] = [];
      for (let at = 0; at < body.length; ) {
        const eol = body.indexOf("\r\n", at);
        const n = parseInt(body.subarray(at, eol).toString(), 16);
        if (!n) break;
        out.push(body.subarray(eol + 2, eol + 2 + n));
        at = eol + 4 + n;
      }
      body = Buffer.concat(out);
    }
    const xml = (s: string) => { res.writeHead(200, { "Content-Type": "application/xml" }); res.end(`<?xml version="1.0"?>${s}`); };
    if (req.method === "DELETE") { deletes.push(key); res.writeHead(204); return res.end(); }
    if (req.method === "POST" && url.searchParams.has("uploads")) { parts.set(key, []); return xml(`<InitiateMultipartUploadResult><UploadId>u1</UploadId></InitiateMultipartUploadResult>`); }
    if (req.method === "PUT" && url.searchParams.has("partNumber")) { parts.get(key)![Number(url.searchParams.get("partNumber")) - 1] = body; res.writeHead(200, { ETag: '"p"' }); return res.end(); }
    if (req.method === "POST") { S.set(key, { body: Buffer.concat(parts.get(key)!), type: "video/mp4" }); puts++; return xml(`<CompleteMultipartUploadResult><ETag>"e"</ETag></CompleteMultipartUploadResult>`); }
    if (req.method === "PUT") { S.set(key, { body, type: String(req.headers["content-type"] ?? "") }); puts++; res.writeHead(200, { ETag: '"e"' }); return res.end(); }
    const o = S.get(key);
    if (!o) { res.writeHead(404); return res.end(); }
    const r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
    const [from, to] = r ? [Number(r[1]), Math.min(r[2] ? Number(r[2]) : Infinity, o.body.length - 1)] : [0, o.body.length - 1];
    res.writeHead(r ? 206 : 200, { "Content-Type": o.type, "Content-Length": to - from + 1, "Accept-Ranges": "bytes", ETag: '"e"', ...(r ? { "Content-Range": `bytes ${from}-${to}/${o.body.length}` } : {}) });
    res.end(req.method === "HEAD" ? undefined : o.body.subarray(from, to + 1));
  });
});
await new Promise<void>((ok) => store.listen(0, "127.0.0.1", ok));
const STORE = `http://127.0.0.1:${(store.address() as AddressInfo).port}`;

// ── the environment (nothing of the real one is read) ──
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: "https://golden-project.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "golden",
  R2_ENDPOINT: STORE, R2_BUCKET: "bucket", CLOUDFLARE_R2_PUBLIC_URL: `${STORE}/bucket`, CLOUDFLARE_R2_ACCESS_KEY_ID: "golden", CLOUDFLARE_R2_SECRET_ACCESS_KEY: "golden",
  TRENDING_API_URL: "https://golden-crm.example", TRENDING_API_KEY: "golden",
});
for (const k of Object.keys(process.env)) if (k.startsWith("TRIGGER_")) delete process.env[k];

// ── the in-memory PostgREST ──
type Row = Record<string, unknown>;
const T: Record<string, Row[]> = {};
let broken: string | null = null;
let writes = 0;
let ct: "none" | "done" | "down" = "none";
let serial = 1000;
const uuid = (n: number) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000001`;
/** a column or a JSON path (`params->edit->from->>url`) as PostgREST reads it */
const at = (r: Row, path: string): unknown => {
  const keys = path.split(/->>?/);
  let v: unknown = r;
  for (const k of keys) v = v && typeof v === "object" ? (v as Row)[k] : undefined;
  if (v === undefined || v === null) return null;
  return path.includes("->>") && typeof v === "object" ? JSON.stringify(v) : v;
};
const hit = (r: Row, path: string, cond: string): boolean => {
  const not = cond.startsWith("not.");
  const [, op, arg] = /^(\w+)\.([\s\S]*)$/.exec(not ? cond.slice(4) : cond)!;
  const x = at(r, path);
  const yes = op === "is" ? (arg === "null" ? x === null : String(x) === arg)
    : op === "eq" ? x !== null && String(x) === arg
    : op === "neq" ? x !== null && String(x) !== arg
    : op === "gte" ? x !== null && Date.parse(String(x)) >= Date.parse(arg)
    : op === "in" ? arg.slice(1, -1).split(",").map((s) => s.replace(/^"|"$/g, "")).includes(String(x))
    : op === "like" ? x !== null && arg.startsWith("*") && arg.endsWith("*") && String(x).includes(arg.slice(1, -1))
    : null;
  if (yes === null) throw new Error(`golden: operator ${op}`);
  return yes !== not;
};
const UNIQUE: Record<string, string[][]> = { generations: [["id"]], saved_items: [["user_id", "folder_id", "generation_id"]], saved_folders: [["user_id", "system"], ["user_id", "parent_id", "name"]] };
const clash = (table: string, row: Row) => (UNIQUE[table] ?? []).some((cols) => !(cols.includes("system") && !row.system) && T[table].some((r) => cols.every((c) => (r[c] ?? null) === (row[c] ?? null))));
const DEFAULTS: Record<string, () => Row> = {
  generations: () => ({ created_at: new Date().toISOString(), trashed_at: null, archived_at: null }),
  saved_items: () => ({ id: uuid(++serial), created_at: new Date().toISOString(), item_id: null, media_index: -1, file: null, saved_by: null }),
  saved_folders: () => ({ id: uuid(++serial), parent_id: null, character_id: null, sort: 0, system: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }),
};
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json" } });
  if (url.origin === "https://golden-crm.example") {
    if (ct === "down") return json({ ok: false }, 503);
    const ids = (JSON.parse(String(init?.body)) as { labIds: string[] }).labIds;
    return json({ ok: true, items: ct === "done" ? Object.fromEntries(ids.map((labId) => [labId, { state: "done" }])) : {} });
  }
  if (url.origin !== process.env.NEXT_PUBLIC_SUPABASE_URL || !url.pathname.startsWith("/rest/v1/")) throw new Error(`golden: network call to ${url.host}`);
  const table = url.pathname.slice("/rest/v1/".length);
  const method = (init?.method ?? "GET").toUpperCase();
  const headers = new Headers(init?.headers);
  await new Promise((r) => setTimeout(r, 1)); // two calls at once really interleave
  if (broken === table) return json({ message: "canceling statement due to statement timeout", code: "57014" }, 500);
  if (!T[table]) return json({ message: `no table ${table}`, code: "PGRST205" }, 404);
  const prefer = headers.get("prefer") ?? "";
  const one = (headers.get("accept") ?? "").includes("vnd.pgrst.object");
  const answer = (rows: Row[], status: number) => (prefer.includes("return=representation") ? json(one ? rows[0] : rows, status) : new Response(null, { status: status === 200 ? 204 : status }));
  if (method === "POST") {
    writes++;
    const body = JSON.parse(String(init?.body)) as Row | Row[];
    const made: Row[] = [];
    for (const r of Array.isArray(body) ? body : [body]) {
      const row = { ...DEFAULTS[table]?.(), ...r };
      if (clash(table, row)) {
        if (prefer.includes("resolution=ignore-duplicates")) continue;
        return json({ message: "duplicate key value", code: "23505" }, 409);
      }
      T[table].push(row);
      made.push(row);
    }
    return answer(made, 201);
  }
  let rows = T[table];
  let limit = 1000;
  let offset = 0;
  for (const [k, v] of url.searchParams) {
    if (k === "select" || k === "order" || k === "columns" || k === "on_conflict") continue;
    if (k === "offset") { offset = Number(v); continue; }
    if (k === "limit") { limit = Math.min(1000, Number(v)); continue; }
    if (k === "or") {
      const ors = v.slice(1, -1).split(",").map((c) => /^(.*?)\.((?:eq|like)\..*)$/.exec(c)!);
      rows = rows.filter((r) => ors.some((o) => hit(r, o[1], o[2])));
      continue;
    }
    rows = rows.filter((r) => hit(r, k, v));
  }
  if (method === "PATCH") {
    writes++;
    const patch = JSON.parse(String(init?.body)) as Row;
    for (const r of rows) Object.assign(r, patch);
    return answer(rows, 200);
  }
  if (method === "DELETE") {
    writes++;
    T[table] = T[table].filter((r) => !rows.includes(r));
    return answer(rows, 200);
  }
  return json(structuredClone(rows.slice(offset, offset + limit)));
}) as typeof fetch;

(globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage = AsyncLocalStorage; // as next-server sets it: the route calls after()
const K = await import("@/lib/mcp/machineKey");
const { NextRequest } = await import("next/server");
const { workAsyncStorage } = await import("next/dist/server/app-render/work-async-storage.external");
const { uploadClassOf } = await import("@/lib/saved/upload");
const lib = await import("@/lib/saved/spokenReels");
const route = await import("@/app/api/agency/spoken-reels/route");
const costs = await import("@/app/api/agency/character-costs/route");
const saved = await import("@/app/api/agency/saved-reels/route");
const raw = await import("@/app/api/agency/raw-outfits/route");
const mcp = await import("@/app/api/mcp/[token]/route");

const [ACC, SEAT, OTHER] = [uuid(1), uuid(2), uuid(3)];
const [ANNA, ELENA] = [uuid(11), uuid(12)];
const token = (n: string) => `rs_${n.padEnd(32, "0")}`;
const tok = (t: string, name: string, over: Row = {}): Row => ({ id: t.slice(0, 9), user_id: ACC, name, token_hint: "", created_at: "2026-12-01T00:00:00Z", last_used_at: null, revoked_at: null, daily_usd_cap: 2, max_in_flight: 1, paused: false, internal: false, token_hash: createHash("sha256").update(t).digest("hex"), ...over });
const KEY = token("spoken");
T.api_tokens = [
  tok(KEY, K.SPOKEN_TOKEN_NAME), tok(token("costs"), K.COSTS_TOKEN_NAME), tok(token("saved"), K.SAVED_TOKEN_NAME), tok(token("agent"), "Agent"),
  tok(token("raw"), "Machine: Raw outfits intake (VPS)"), tok(token("near"), `${K.SPOKEN_TOKEN_NAME}2`),
  tok(token("dead"), K.SPOKEN_TOKEN_NAME, { revoked_at: "2026-12-02T00:00:00Z" }), tok(token("paused"), K.SPOKEN_TOKEN_NAME, { paused: true }),
  tok(token("seat"), K.SPOKEN_TOKEN_NAME, { user_id: SEAT }), tok(token("gone"), K.SPOKEN_TOKEN_NAME, { user_id: OTHER }),
];
T.profiles = [{ id: ACC, is_active: true, account_id: ACC }, { id: SEAT, is_active: true, account_id: ACC }, { id: OTHER, is_active: false, account_id: OTHER }];
T.account_members = [
  { member_user_id: ACC, account_id: ACC, role: "owner", display_name: "Owner", removed_at: null, added_at: "2026-10-01T00:00:00Z" },
  { member_user_id: SEAT, account_id: ACC, role: "manager", display_name: "Lia", removed_at: null, added_at: "2026-10-02T00:00:00Z" },
];
T.account_file_owners = [];
T.characters = [
  { id: ANNA, name: "Anna", user_id: ACC, settings: {} }, { id: ELENA, name: "Elena", user_id: ACC, settings: null },
  { id: uuid(13), name: "Old", user_id: ACC, settings: { retired: true } }, { id: uuid(14), name: "Twin", user_id: ACC, settings: {} }, { id: uuid(15), name: "twin", user_id: ACC, settings: {} },
  { id: uuid(16), name: "Hers", user_id: OTHER, settings: {} },
  // the Content Tracker's name is not always hers: her agency names, or the one picked for her exports
  { id: uuid(17), name: "Mia Lush", user_id: ACC, settings: {}, agency_names: ["Mia", "mia "] }, { id: uuid(18), name: "Zoe B", user_id: ACC, settings: { ct_model: "Zoe" }, agency_names: ["Other"] },
  { id: uuid(19), name: "Old Mia", user_id: ACC, settings: { retired: true }, agency_names: ["Mia"] },
  { id: uuid(30), name: "Two A", user_id: ACC, settings: {}, agency_names: ["Shared"] }, { id: uuid(31), name: "Two B", user_id: ACC, settings: {}, agency_names: ["shared"] },
];
const [F_ANNA, F_UNI] = [uuid(21), uuid(22)];
T.saved_folders = [
  { ...DEFAULTS.saved_folders(), id: F_ANNA, user_id: ACC, name: "Anna", character_id: ANNA },
  { ...DEFAULTS.saved_folders(), id: F_UNI, user_id: ACC, name: "Uni", parent_id: F_ANNA },
];
T.saved_items = [];
T.generations = [];
T.workflow_runs = [];

type Body = { ok: boolean; code?: string; state?: string; id?: string; already?: boolean; key?: string; put_url?: string; headers?: Record<string, string> };
let afters: Promise<unknown>[] = [];
const post = async (body: unknown, bearer: string | null = KEY): Promise<{ status: number; body: Body; cache: string | null }> => {
  const req = new NextRequest("https://www.ascensuslab.com/api/agency/spoken-reels", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), ...(bearer === null ? {} : { headers: { authorization: `Bearer ${bearer}` } }) });
  const work = { afterContext: { after: (f: () => Promise<unknown>) => void afters.push(f()) } };
  const [e, w] = [console.error, console.warn];
  console.error = console.warn = () => undefined;
  try {
    const res = await workAsyncStorage.run(work as never, () => route.POST(req));
    return { status: res.status, body: (await res.json()) as Body, cache: res.headers.get("cache-control") };
  } finally { console.error = e; console.warn = w; }
};
const said = async (body: unknown, bearer: string | null = KEY) => { const r = await post(body, bearer); return [r.status, r.body.code ?? r.body.state]; };
const settled = async () => { await Promise.all(afters); afters = []; };

// ── the clips ──
const dir = mkdtempSync(join(tmpdir(), "spoken-golden-"));
const ff = (...args: string[]) => spawnSync(ffmpegPath as string, ["-hide_banner", "-nostdin", "-y", ...args], { encoding: "utf8", maxBuffer: 1 << 26 });
const clip = (name: string, ...out: string[]): Buffer => {
  const p = join(dir, name);
  const r = ff("-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=30:duration=2", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-pix_fmt", "yuv420p", ...out, p);
  if (r.status !== 0) throw new Error(`clip ${name}: ${r.stderr}`);
  return readFileSync(p);
};
const H264 = ["-c:v", "libx264", "-c:a", "aac"];
clip("flat.mov", ...H264);
if (ff("-loglevel", "error", "-display_rotation", "90", "-i", join(dir, "flat.mov"), "-c", "copy", join(dir, "phone.mov")).status !== 0) throw new Error("clip phone.mov");
const MOV = readFileSync(join(dir, "phone.mov"));
const MP4 = clip("a.mp4", ...H264);
const HEVC = clip("hevc.mov", "-c:v", "libx265", "-tag:v", "hvc1", "-c:a", "aac");
const PRORES = clip("prores.mov", "-c:v", "prores_ks", "-pix_fmt", "yuv422p10le", "-c:a", "pcm_s16le");
/** the checksum of each stream's packets: the same = copied, not re-encoded */
const packets = (b: Buffer, n: string) => {
  writeFileSync(join(dir, n), b);
  return ff("-loglevel", "error", "-i", join(dir, n), "-map", "0:v:0", "-map", "0:a:0", "-c", "copy", "-f", "streamhash", "-").stdout;
};
const about = (b: Buffer, n: string) => { writeFileSync(join(dir, n), b); return ff("-i", join(dir, n)).stderr; };

const sid = (n: string) => `crm_${n.padEnd(12, "0")}`;
const start = (id: string, over: Row = {}) => ({ action: "start", source_id: sid(id), model: "Anna", name: "IMG_01.mp4", type: "video/mp4", bytes: MP4.length, ...over });
/** start, then the caller's PUT as it is told to do it */
const send = async (id: string, body: Buffer, over: Row = {}): Promise<string> => {
  const r = await post(start(id, { bytes: body.length, ...over }));
  if (!r.body.put_url) throw new Error(`start ${id}: ${JSON.stringify(r.body)}`);
  const u = new URL(r.body.put_url);
  S.set(decodeURIComponent(u.pathname).replace(/^\/bucket\//, ""), { body, type: r.body.headers!["Content-Type"] });
  return r.body.key!;
};
const done = (id: string, key: string, over: Row = {}) => ({ action: "done", source_id: sid(id), model: "Anna", key, name: "IMG_01.mp4", ...over });
const arrive = async (id: string) => { const r = await post(done(id, await send(id, MP4))); return r.body.id!; };
const remove = (id: string) => ({ action: "remove", source_id: sid(id) });
const rowOf = (id: string) => T.generations.find((g) => g.id === id)!;
const savesOf = (id: string) => T.saved_items.filter((s) => s.generation_id === id).map((s) => s.folder_id);
const noteOf = (id: string) => (rowOf(id).params as { upload: Row }).upload;

// ── A
{
  const b = remove("nothing");
  check("A 1 no token, malformed, unknown, revoked → one 401", [await said(b, null), await said(b, "nope"), await said(b, token("unknown")), await said(b, token("dead"))], Array(4).fill([401, "bad_token"]));
  check("A 2 the costs', the saved reels', the connector's, the raw intake's, a near name → wrong_key", [await said(b, token("costs")), await said(b, token("saved")), await said(b, token("agent")), await said(b, token("raw")), await said(b, token("near"))], Array(5).fill([403, "wrong_key"]));
  check("A 3 a manager's, switched off → wrong_key; a closed account", [await said(b, token("seat")), await said(b, token("paused")), await said(b, token("gone"))], [[403, "wrong_key"], [403, "wrong_key"], [403, "account_inactive"]]);
  const auth = { headers: { authorization: `Bearer ${KEY}` } };
  const code = async (r: Response) => [r.status, ((await r.json()) as Body).code];
  check("A 4 this key opens nothing else: the costs, the saved reels, the raw-outfit intake, the MCP", [
    await code(await costs.GET(new NextRequest("https://www.ascensuslab.com/api/agency/character-costs?from=2026-12&to=2026-12", auth))),
    await code(await saved.GET(new NextRequest("https://www.ascensuslab.com/api/agency/saved-reels", auth))),
    await code(await raw.POST(new NextRequest("https://www.ascensuslab.com/api/agency/raw-outfits", { method: "POST", body: "{}", ...auth }))),
    (await mcp.POST(new NextRequest(`https://www.ascensuslab.com/api/mcp/${KEY}`, { method: "POST", body: "{}" }), { params: Promise.resolve({ token: KEY }) })).status,
  ], [[403, "wrong_key"], [403, "wrong_key"], [403, "wrong_key"], 403]);
  check("A 5 the name, to the letter, fits a token's", [K.SPOKEN_TOKEN_NAME, K.SPOKEN_TOKEN_NAME.length <= 40, K.isMachineTokenName(K.SPOKEN_TOKEN_NAME)], ["Machine: Spoken reels (Content Tracker)", true, true]);
}

// ── B
{
  const bad = [400, "bad_body"];
  check("B 1 not JSON, no action, a short / odd source_id", [await said("{"), await said({ source_id: sid("b") }), await said({ action: "remove", source_id: "short" }), await said({ action: "remove", source_id: "../../etc/passwd" })], Array(4).fill(bad));
  check("B 2 pictures, sounds, a type that is not one, no name, no size", [await said(start("b", { type: "image/jpeg" })), await said(start("b", { type: "audio/mpeg" })), await said(start("b", { type: "constructor" })), await said(start("b", { name: "" })), await said(start("b", { bytes: 0 })), await said(start("b", { bytes: "12" }))], Array(6).fill(bad));
  const mb = 1024 * 1024;
  check("B 3 the sizes: MP4 up to 500 MB, MOV up to 400 (a copy goes through /tmp)", [await said(start("b", { bytes: 500 * mb })), await said(start("b", { bytes: 500 * mb + 1 })), await said(start("b", { type: "video/quicktime", bytes: 400 * mb })), await said(start("b", { type: "video/quicktime", bytes: 400 * mb + 1 }))], [[200, "upload"], [413, "too_big"], [200, "upload"], [413, "too_big"]]);
  check("B 4 her name: case aside; unknown, part of it, retired, another account's, two of them → character_not_found", [await said(start("b", { model: " anna " })), await said(start("b", { model: "Nobody" })), await said(start("b", { model: "Ann" })), await said(start("b", { model: "Old" })), await said(start("b", { model: "Hers" })), await said(start("b", { model: "Twin" }))], [[200, "upload"], ...Array(5).fill([404, "character_not_found"])]);
  check("B 4b the Content Tracker's name for her (agency names, the picked one), or her own; two carry it → refused", [await said(start("b", { model: "MIA" })), await said(start("b", { model: "Mia Lush" })), await said(start("b", { model: "Zoe" })), await said(start("b", { model: "Shared" }))], [[200, "upload"], [200, "upload"], [200, "upload"], [404, "character_not_found"]]);
  const vague = await post(start("b", { type: "application/octet-stream", name: "IMG_2.MOV" }));
  check("B 5 a type that says nothing → the name's", vague.body.headers, { "Content-Type": "video/quicktime" });
  check("B 6 nothing was written", [writes, S.size], [0, 0]);
}

// ── C
{
  const r = await post(start("c"));
  const u = new URL(r.body.put_url!);
  check("C 1 start: an upload under the account's own files, never cached", [r.status, r.cache, r.body.state, new RegExp(`^uploads/${ACC}/spoken-[0-9a-f]{16}-[0-9a-f]{8}\\.mp4$`).test(r.body.key!), r.body.headers], [200, "no-store", "upload", true, { "Content-Type": "video/mp4" }]);
  check("C 2 the PUT's size and type are signed", (u.searchParams.get("X-Amz-SignedHeaders") ?? "").split(";").sort(), ["content-length", "content-type", "host"]);
  check("C 3 done before the file is there → not_found, nothing written", [await said(done("c", r.body.key!)), writes], [[404, "not_found"], 0]);
  const key = await send("c", MP4);
  check("C 4 a key of another reel, of another account, a made-up one → bad_body", [await said(done("other", key)), await said(done("c", key.replace(ACC, OTHER))), await said(done("c", `uploads/${ACC}/x.mp4`)), await said(done("c", `${key}/../x.mp4`))], Array(4).fill([400, "bad_body"]));
  const d = await post(done("c", key, { name: "folder/IMG_01.mp4", title: "Hola  chicos" }));
  await settled();
  const row = rowOf(d.body.id!);
  check("C 5 done: one row, Imported, no character on it", [d.status, d.body.state, d.body.already, T.generations.length, row.user_id, row.status, uploadClassOf(row as never), "character_id" in row], [200, "done", false, 1, ACC, "completed", "imported", false]);
  check("C 6 the file as it was sent, its size, length, name and title", [row.image_urls, row.params, row.prompt], [[`${STORE}/bucket/${key}`], { edit: { kind: "video", name: "IMG_01.mp4", duration: 2 }, upload: { name: "IMG_01.mp4", bytes: MP4.length, source_id: sid("c"), folder_id: F_ANNA, title: "Hola chicos" }, width: 320, height: 180 }, "Hola chicos · IMG_01.mp4"]);
  check("C 7 saved once, in her own top folder", savesOf(d.body.id!), [F_ANNA]);
  check("C 8 its still is made beside it", S.has(`${key}.poster.jpg`) || [...S.keys()].some((k) => k.endsWith(".poster.jpg")), true);
  const e = await post(done("elena", await send("elena", MP4, { model: "Elena" }), { model: "ELENA" }));
  const f = T.saved_folders.find((x) => x.character_id === ELENA);
  check("C 9 a character without a folder gets hers, linked to her", [f?.name, f?.parent_id, savesOf(e.body.id!)], ["Elena", null, [f?.id]]);
}

// ── D
{
  const key = await send("mov", MOV, { type: "video/quicktime", name: "IMG_7.MOV" });
  const r = await post(done("mov", key, { name: "IMG_7.MOV" }));
  const mp4 = key.replace(".mov", ".mp4");
  const row = rowOf(r.body.id!);
  const out = S.get(mp4)!;
  check("D 1 the row holds an MP4, named so, with the size it plays at (a phone's turned video)", [row.image_urls, (row.params as Row).width, (row.params as Row).height, noteOf(r.body.id!).name, noteOf(r.body.id!).bytes === out.body.length, out.type], [[`${STORE}/bucket/${mp4}`], 180, 320, "IMG_7.mp4", true, "video/mp4"]);
  check("D 2 copied, not re-encoded: the same packets, picture and sound", [packets(out.body, "o.mp4") === packets(MOV, "i.mov"), packets(MOV, "i.mov").length > 80], [true, true]);
  check("D 3 it starts at once (moov before mdat); the MOV stays, its address kept", [out.body.indexOf("moov") < out.body.indexOf("mdat"), S.get(key)!.body.equals(MOV), noteOf(r.body.id!).sent], [true, true, `${STORE}/bucket/${key}`]);
  const h = await send("hevc", HEVC, { type: "video/quicktime", name: "h.mov" });
  await post(done("hevc", h, { name: "h.mov" }));
  check("D 4 HEVC keeps Apple's tag", /Video: hevc.*\(hvc1/.test(about(S.get(h.replace(".mov", ".mp4"))!.body, "h.mp4")), true);
  const [rows, saves] = [T.generations.length, T.saved_items.length];
  const pr = await send("prores", PRORES, { type: "video/quicktime", name: "p.mov" });
  const junk = await send("junk", Buffer.from("not a video at all ".repeat(50)));
  check("D 5 what an MP4 can't hold as it is, and a file that is no video → bad_body, nothing filed", [await said(done("prores", pr)), await said(done("junk", junk)), T.generations.length - rows, T.saved_items.length - saves], [[400, "bad_body"], [400, "bad_body"], 0, 0]);
  check("D 6 /tmp is left clean", readdirSync(tmpdir()).filter((f) => /^spoken-(?!golden)/.test(f)), []);
}

// ── E
{
  const key = await send("twice", MOV, { type: "video/quicktime", name: "t.mov" });
  const [a, b] = await Promise.all([post(done("twice", key)), post(done("twice", key))]);
  const id = a.body.id!;
  check("E 1 two calls at once → one row, one save; one of the two says already", [a.status, b.status, b.body.id === id, [a.body.already, b.body.already].sort(), T.generations.filter((g) => g.id === id).length, savesOf(id)], [200, 200, true, [false, true], 1, [F_ANNA]]);
  const n = writes;
  const again = await post(done("twice", key));
  const s = await post(start("twice"));
  check("E 2 again: done → already, start → done; nothing written", [again.body, s.body, writes - n], [{ ok: true, state: "done", id, already: true }, { ok: true, state: "done", id }, 0]);
  T.saved_items = T.saved_items.filter((x) => x.generation_id !== id);
  await post(done("twice", key));
  check("E 3 a call cut short before the save: the next one writes it", savesOf(id), [F_ANNA]);
  T.saved_items.find((x) => x.generation_id === id)!.folder_id = F_UNI;
  await post(done("twice", key));
  check("E 4 one the team moved stays where they put it", savesOf(id), [F_UNI]);
  check("E 5 the id depends on the account and the source_id only", [lib.spokenRowId(ACC, sid("twice")) === id, lib.spokenRowId(OTHER, sid("twice")) === id, lib.spokenRowId(ACC, sid("c")) === id], [true, false, false]);
}

// ── F
{
  check("F 1 never arrived → absent", await said(remove("never")), [200, "absent"]);
  const id = await arrive("back");
  const file = (rowOf(id).image_urls as string[])[0];
  const trash = () => T.saved_folders.find((f) => f.system === "trash")?.id;
  check("F 2 remove → the Lab's Trash, reversible", [await said(remove("back")), !!rowOf(id).trashed_at, savesOf(id).includes(trash()), savesOf(id).includes(F_ANNA)], [[200, "removed"], true, true, true]);
  check("F 3 remove again → removed; no file deleted", [await said(remove("back")), deletes, S.has(file.replace(`${STORE}/bucket/`, ""))], [[200, "removed"], [], true]);
  check("F 4 the same reel sent again after it → back in her folder", [await said(start("back")), rowOf(id).trashed_at, savesOf(id)], [[200, "done"], null, [F_ANNA]]);
  rowOf(id).trashed_at = "2026-12-31T00:00:00.000Z";
  check("F 5 one the team put in the Trash stays there", [await said(start("back")), rowOf(id).trashed_at], [[200, "done"], "2026-12-31T00:00:00.000Z"]);

  const keep = async (name: string, touch: (id: string, url: string) => void | (() => void)) => {
    const x = await arrive(name);
    const undo = touch(x, (rowOf(x).image_urls as string[])[0]);
    const before = JSON.stringify([rowOf(x), savesOf(x)]);
    const r = await said(remove(name));
    undo?.();
    check(`F ${name} → used, nothing changed`, [r, JSON.stringify([rowOf(x), savesOf(x)]) === before], [[200, "used"], true]);
  };
  const later = () => new Date(Date.now() + 1000).toISOString();
  const run = (over: Row) => void T.workflow_runs.push({ id: uuid(++serial), user_id: ACC, created_at: later(), params: null, inputs: {}, ...over });
  const gen = (params: Row) => void T.generations.push({ id: uuid(++serial), user_id: ACC, created_at: later(), params, image_urls: [] });
  await keep("dubbed", (_, u) => run({ inputs: { video: u, target: "en" } }));
  await keep("clip", (_, u) => run({ inputs: { clip: u } }));
  await keep("upscaled", (_, u) => run({ inputs: { source: u } }));
  await keep("studio", (_, u) => run({ params: { studio: { pictures: [{ url: u }] } } }));
  await keep("modelrun", (_, u) => gen({ run: { inputs: { video_url: u } } }));
  await keep("trimmed", (_, u) => gen({ edit: { from: { url: u, row: null } } }));
  await keep("edited", (x) => gen({ edit: { from: { row: x, url: null } } }));
  await keep("outside", (_, u) => gen({ outside: { source: u } }));
  await keep("moved", (x) => void (T.saved_items.find((s) => s.generation_id === x)!.folder_id = F_UNI));
  await keep("copied", (x) => void T.saved_items.push({ ...DEFAULTS.saved_items(), user_id: ACC, folder_id: F_UNI, generation_id: x }));
  await keep("counted", (x) => void ((rowOf(x).params as Row).saved_as = "original"));
  await keep("sent", () => { ct = "done"; return () => void (ct = "none"); });
  const other = await arrive("untouched");
  T.workflow_runs.push({ id: uuid(++serial), user_id: OTHER, created_at: later(), params: null, inputs: { video: (rowOf(other).image_urls as string[])[0] } });
  check("F 6 another account's run, another reel's run: not a use", await said(remove("untouched")), [200, "removed"]);
}

// ── G
{
  const id = await arrive("broken");
  const before = () => JSON.stringify([rowOf(id), savesOf(id)]);
  const was = before();
  for (const t of ["generations", "saved_folders", "saved_items", "workflow_runs"]) {
    broken = t;
    const r = await said(remove("broken"));
    broken = null;
    check(`G remove, ${t} not read → 500, nothing changed`, [r, before() === was], [[500, "server_error"], true]);
  }
  ct = "down";
  check("G remove, the Content Tracker silent → 500, nothing changed", [await said(remove("broken")), before() === was], [[500, "server_error"], true]);
  ct = "none";
  const key = await send("late", MP4);
  broken = "saved_items";
  const r = await said(done("late", key));
  broken = null;
  check("G done, the save not written → 500; the next call finishes it, one row", [r, (await post(done("late", key))).body.already, savesOf(lib.spokenRowId(ACC, sid("late")))], [[500, "server_error"], true, [F_ANNA]]);
  broken = "characters";
  check("G her name not read → 500, never character_not_found", await said(start("chars")), [500, "server_error"]);
  broken = null;
}

// ── H the wiring
{
  check("H 1 POST only, 300 s, ffmpeg shipped with it", [Object.keys(route).filter((k) => /^(GET|POST|PUT|PATCH|DELETE)$/.test(k)), route.maxDuration, src("next.config.ts").includes('"/api/agency/spoken-reels": ["./node_modules/ffmpeg-static/ffmpeg"]')], [["POST"], 300, true]);
  check("H 2 nothing re-encodes, nothing is deleted", [/libx26|-crf/.test(src("src/lib/saved/spokenVideo.ts")), /DeleteObject|\.delete\(/.test(src("src/lib/saved/spokenReels.ts") + src("src/lib/saved/spokenVideo.ts"))], [false, false]);
  check("H 3 the npm script", (JSON.parse(src("package.json")) as { scripts: Row }).scripts["spoken-reels:golden"], "tsx scripts/spoken-reels-golden.mts");
}

await settled();
store.close();
rmSync(dir, { recursive: true, force: true });
console.log(`\nspoken-reels golden: ${pass}/${pass + fail} OK (${puts} files written to the local storage)`);
process.exit(fail ? 1 : 0);
