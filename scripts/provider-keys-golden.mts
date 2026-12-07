// Provider keys golden (PK1, 2026-10-30 — docs/PROVIDER_KEYS.md; opus5-changes/2026-10-30-provider-keys/) — offline, free,
// NO network: fetch is a stub that answers only the providers' free key calls (Atlas key-check + balance, OpenRouter
// /api/v1/key, RunPod /v2/{endpoint}/health) and throws on anything else; the database is an in-memory fake of
// supabase-js's builder with phase-bs's rule (one active undeleted key per (user, provider) → 23505).
//   A  the registry (src/lib/providers.ts): ids, names, codes, needsEndpoint; providerOf / providerName /
//      providerOfStepKind / providerOfEndpoint / providerOfKey / providerOfNoKey; providersOf per built-in
//   B  the client-safe shapes (src/lib/providerKeys.ts): readKeyExtra, readKeyState (an Atlas state reads back byte for
//      byte; a RunPod key keeps its endpoints), readProviderKeyStates, readKeyBalances (usage / limit only when there)
//   C  the store per provider (src/lib/providerKeyStore.ts): one active per (user, provider); the first key of a
//      provider active; the validations (Atlas key-check, OpenRouter /key, RunPod /health on the key's endpoint — 401 vs
//      404 words; a RunPod key refused without an endpoint before any call; an Atlas key refused with one); stored
//      encrypted; getActiveProviderKey's exact shape; getProviderKeyById per provider; activate / rename / delete across
//      providers; the soft delete re-activating the newest key OF THAT PROVIDER; setProviderKeyExtra; getRunpodAuth;
//      missingProviderKey; getProviderKeyStates = getProviderKeyState per provider in ONE read; balances (Atlas in the
//      old shape; RunPod none); no state, answer or log line ever carries a key
//   D  atlasKeyStore.ts = thin wrappers: every old export present, the old error names are the provider errors, and
//      the wrappers answer what the store answers for "atlas"
//   E  gates: no code reads the table under its old name; the ten golden fakes are keyed on provider_keys; the SQL
//      file (supabase/phase-bs-provider-keys.sql) carries the header, the guarded rename, the per-provider index, the
//      transitional view and a provider check listing exactly the registry's ids
//   npx tsx scripts/provider-keys-golden.mts      exit 0 = all passed; otherwise the failures, exit 1

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

process.env.ATLAS_KEY_SECRET = "golden-only-secret-provider-keys-0123";

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

// ── the stubbed providers ────────────────────────────────────────────────────────────────────────────────────────
const GOOD_ATLAS = "atlas-good-key-0001";
const GOOD_ATLAS2 = "atlas-good-key-0002";
const GOOD_OR = "sk-or-v1-good-0001";
const DOWN_OR = "sk-or-v1-down-0503";
const NET_OR = "sk-or-v1-nonet-000";
const GOOD_RP = "rpa_GOODKEY_0001";
const GOOD_RP2 = "rpa_GOODKEY_0002";
const NET_RP = "rpa_NONET_00000";
const ENDPOINT = "abc123endpoint";
const ENDPOINT2 = "zzz999endpoint";
const calls: { url: string; auth: string }[] = [];
const chats: { auth: string; body: string }[] = [];
const statusAsks: { endpoint: string; job: string; auth: string }[] = [];
globalThis.fetch = (async (input: unknown, init?: { headers?: Record<string, string> }) => {
  const url = String(input);
  const auth = String(init?.headers?.Authorization ?? "");
  const key = auth.replace(/^Bearer /, "");
  calls.push({ url, auth });
  if (url === "https://api.atlascloud.ai/api/v1/model/prediction/key-check") {
    return new Response("{}", { status: key === GOOD_ATLAS || key === GOOD_ATLAS2 ? 404 : 401 });
  }
  if (url === "https://api.atlascloud.ai/public/v1/balance") {
    if (key !== GOOD_ATLAS) return new Response("{}", { status: 401 });
    return new Response(JSON.stringify({ object: "balance", available: { value: "12.5", currency: "usd" }, cash: { value: "10" }, bonus: { value: "2.5" }, subscription_bonus: { value: "0" }, frozen: { value: "0" } }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (url === "https://openrouter.ai/api/v1/key") {
    if (key === NET_OR) throw new TypeError("fetch failed");
    if (key === DOWN_OR) return new Response("{}", { status: 503 });
    if (key !== GOOD_OR) return new Response(JSON.stringify({ error: { message: "No auth credentials found", code: 401 } }), { status: 401 });
    return new Response(JSON.stringify({ data: { label: "sk-or-v1-goo...001", limit: 20, limit_remaining: 16.16, usage: 3.84, is_free_tier: false } }), { status: 200 });
  }
  const rp = /^https:\/\/api\.runpod\.ai\/v2\/([^/]+)\/health$/.exec(url);
  if (rp) {
    if (key === NET_RP) throw new TypeError("fetch failed");
    if (key !== GOOD_RP && key !== GOOD_RP2) return new Response("Unauthorized", { status: 401 });
    if (rp[1] !== ENDPOINT && rp[1] !== ENDPOINT2) return new Response("{\"error\":\"not found\"}", { status: 404 });
    return new Response(JSON.stringify({ jobs: { completed: 3, failed: 0, inProgress: 0, inQueue: 0, retried: 0 }, workers: { idle: 0, running: 0 } }), { status: 200 });
  }
  const st = /^https:\/\/api\.runpod\.ai\/v2\/([^/]+)\/status\/([^/]+)$/.exec(url);
  if (st) {
    // PK1 D: a swap's status, asked by the settle — the key it was asked with is recorded
    statusAsks.push({ endpoint: st[1], job: st[2], auth });
    return new Response(JSON.stringify({ id: st[2], status: "IN_QUEUE" }), { status: 200 });
  }
  if (url === "https://openrouter.ai/api/v1/chat/completions") {
    // PK1 C: one chat completion (the llm node) — the key it came with is recorded
    chats.push({ auth, body: String((init as { body?: unknown } | undefined)?.body ?? "") });
    return new Response(JSON.stringify({ model: "google/gemini-3.8-flash", choices: [{ finish_reason: "stop", message: { content: "ok" } }], usage: { cost: 0.0001, prompt_tokens: 3, completion_tokens: 1 } }), { status: 200 });
  }
  throw new Error(`the golden tried the network: ${url.slice(0, 80)}`);
}) as typeof fetch;

const errLines: string[] = [];
const origErr = console.error;
console.error = (...a: unknown[]) => { errLines.push(a.map(String).join(" ")); };

const providers = await import("@/lib/providers");
const shapes = await import("@/lib/providerKeys");
const store = await import("@/lib/providerKeyStore");
const atlasStore = await import("@/lib/atlasKeyStore");
const atlasShapes = await import("@/lib/atlasKeys");
const { BUILTINS } = await import("@/lib/workflows/builtins");

let pass = 0;
const fails: string[] = [];
const show = (d: unknown) => String(typeof d === "string" ? d : JSON.stringify(d)).slice(0, 400);
function check(name: string, ok: boolean, detail: unknown = ""): void {
  if (ok) pass++;
  else fails.push(`${name}${detail !== "" ? ` — ${show(detail)}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail !== "" ? ` — ${show(detail)}` : ""}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
async function refusal(p: Promise<unknown>): Promise<{ msg: string; status?: number; input: boolean }> {
  try {
    await p;
    return { msg: "(no refusal)", input: false };
  } catch (e) {
    return { msg: e instanceof Error ? e.message : String(e), status: (e as Any)?.status, input: e instanceof store.ProviderKeyInputError };
  }
}

// ── the fake database ────────────────────────────────────────────────────────────────────────────────────────────
type Row = Obj;
let seq = 0;
class FakeDb {
  tables: Record<string, Row[]> = { provider_keys: [] };
  selects = 0;
  writes = 0;
  from(table: string) {
    return new FakeQuery(this, table);
  }
}
const clone = <T,>(r: T): T => JSON.parse(JSON.stringify(r)) as T;
class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
  private op: "select" | "insert" | "update" | "delete" = "select";
  private filters: ((r: Row) => boolean)[] = [];
  private payload: Row = {};
  private want: "many" | "single" | "maybe" = "many";
  private ord: { col: string; asc: boolean }[] = [];
  constructor(private db: FakeDb, private table: string) {}
  select() { return this; }
  returns() { return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
  neq(c: string, v: unknown) { this.filters.push((r) => r[c] !== v); return this; }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(r[c])); return this; }
  is(c: string, v: unknown) { this.filters.push((r) => (r[c] ?? null) === v); return this; }
  not(c: string, op: string, v: unknown) { if (op !== "is" || v !== null) throw new Error(`fake not(${op})`); this.filters.push((r) => (r[c] ?? null) !== null); return this; }
  order(col: string, o?: { ascending?: boolean }) { this.ord.push({ col, asc: o?.ascending !== false }); return this; }
  single() { this.want = "single"; return this; }
  maybeSingle() { this.want = "maybe"; return this; }
  insert(row: Row) { this.op = "insert"; this.payload = row; return this; }
  update(patch: Row) { this.op = "update"; this.payload = patch; return this; }
  then<A, B>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return new Promise<{ data: unknown; error: unknown }>((res) => setImmediate(() => res(this.run()))).then(ok, no);
  }
  /** provider_keys_one_active: one active undeleted key per (user, provider) */
  private twoActive(rows: Row[]): boolean {
    const seen = new Set<string>();
    for (const r of rows) {
      if (r.active !== true || (r.deleted_at ?? null) !== null) continue;
      const k = `${r.user_id}|${r.provider}`;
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
    if (this.table !== "provider_keys") return { data: null, error: { message: `relation "public.${this.table}" does not exist` } };
    const t = this.db.tables[this.table];
    const UNIQUE = { code: "23505", message: "duplicate key value violates unique constraint \"provider_keys_one_active\"" };
    if (this.op === "insert") {
      // the table's defaults (phase-bs): provider 'atlas', extra '{}', deleted_at null
      const row: Row = { id: `e0000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`, created_at: new Date(Date.UTC(2026, 9, 30, 12, 0, seq)).toISOString(), provider: "atlas", extra: {}, deleted_at: null, ...clone(this.payload) };
      if (!["atlas", "openrouter", "runpod"].includes(String(row.provider))) return { data: null, error: { code: "23514", message: "provider_keys_provider_check" } };
      if (this.twoActive([...t, row])) return { data: null, error: UNIQUE };
      t.push(row);
      this.db.writes++;
      return this.shape([clone(row)]);
    }
    const hit = t.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "update") {
      const after = t.map((r) => (hit.includes(r) ? { ...r, ...clone(this.payload) } : r));
      if (this.twoActive(after)) return { data: null, error: UNIQUE };
      for (const r of hit) Object.assign(r, clone(this.payload));
      if (hit.length) this.db.writes++;
      return this.shape(hit.map(clone));
    }
    this.db.selects++;
    const out = hit.map(clone);
    for (const { col, asc } of [...this.ord].reverse()) {
      out.sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (asc ? 1 : -1));
    }
    return this.shape(out);
  }
}

const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const db = new FakeDb() as Any;
const mine = (p?: string) => (db.tables.provider_keys as Row[]).filter((r) => r.user_id === UID && (!p || r.provider === p));
const activeOf = (p: string, u = UID) => (db.tables.provider_keys as Row[]).filter((r) => r.user_id === u && r.provider === p && r.active === true && !r.deleted_at);

// ── A. the registry ──────────────────────────────────────────────────────────────────────────────────────────────
{
  const P = providers.PROVIDERS;
  check("A ids in order", eq(providers.PROVIDER_IDS, ["atlas", "openrouter", "runpod"]) && eq(providers.PROVIDER_LIST.map((p) => p.id), ["atlas", "openrouter", "runpod"]));
  check("A names", eq([P.atlas.name, P.openrouter.name, P.runpod.name], ["Atlas Cloud", "OpenRouter", "RunPod"]));
  check("A noKey codes", eq([P.atlas.noKey, P.openrouter.noKey, P.runpod.noKey], ["no_atlas_key", "no_openrouter_key", "no_runpod_key"]));
  check("A only RunPod needs an endpoint", eq([P.atlas.needsEndpoint, P.openrouter.needsEndpoint, P.runpod.needsEndpoint], [false, false, true]));
  check("A serves", eq([P.atlas.serves, P.openrouter.serves, P.runpod.serves], [["video", "image", "audio"], ["llm"], ["gpu"]]));
  check("A every entry has an https keyUrl, a badge and a help line", providers.PROVIDER_LIST.every((p) => /^https:\/\//.test(p.keyUrl) && p.badge && p.keyHelp.length > 10));
  check("A providerOf", eq(["atlas", "openrouter", "runpod", "Atlas", "", null, 3, "groq"].map(providers.providerOf), ["atlas", "openrouter", "runpod", null, null, null, null, null]));
  check("A providerName", eq(["atlas", "openrouter", "runpod", "x", null].map(providers.providerName), ["Atlas Cloud", "OpenRouter", "RunPod", "", ""]));
  check("A providerOfStepKind: llm → openrouter · model → atlas · gpu → runpod · the free kinds → null",
    eq(["llm", "model", "gpu", "template", "script", "measure", "character", "workflow", undefined].map(providers.providerOfStepKind), ["openrouter", "atlas", "runpod", null, null, null, null, null, null]));
  check("A providerOfEndpoint", eq(["atlas", "runpod", "runpod-pool", "comfy", null].map(providers.providerOfEndpoint), ["atlas", "runpod", null, null, null]));
  check("A providerOfKey", eq(["llm:google/gemini-3.8-flash", "worker:qwen21-bfs", "alibaba/wan-3.0-prime/reference-to-video", "", "  ", null].map(providers.providerOfKey), ["openrouter", "runpod", "atlas", null, null, null]));
  check("A providersOf: registry order, each once", eq(providers.providersOf([{ kind: "gpu" }, { kind: "llm" }, { kind: "model" }, { kind: "llm" }, { kind: "script" }]), ["atlas", "openrouter", "runpod"]) && eq(providers.providersOf([]), []));
  const per = Object.fromEntries(Object.entries(BUILTINS).map(([slug, def]) => [slug, providers.providersOf(def.steps)]));
  check("A providersOf per built-in", eq(per, {
    video: ["atlas", "openrouter"], image: ["openrouter", "runpod"], upscale: ["atlas"], carousel: ["atlas", "openrouter"],
    seedance: ["atlas", "openrouter"], "image-edit": ["atlas", "openrouter"],
  }), per);
  check("A providerOfNoKey", eq([
    "no_atlas_key", "no_openrouter_key", "no_runpod_key: add one in Settings › Keys", "Not sent — no_openrouter_key", "no_key: this account has no active key", "the no_key word inside", "no_groq_key", null, 428,
  ].map(providers.providerOfNoKey), ["atlas", "openrouter", "runpod", "openrouter", "atlas", null, null, null, null]));
}

// ── B. the client-safe shapes ─────────────────────────────────────────────────────────────────────────────────────
{
  check("B readKeyExtra keeps well-formed worker → endpoint pairs, trims, drops the rest",
    eq(shapes.readKeyExtra({ endpoints: { "qwen21-bfs": " abc123 ", "bad worker": "x", other: "has space", w2: 5 }, junk: 1 }), { endpoints: { "qwen21-bfs": "abc123" } }) &&
    eq(shapes.readKeyExtra(null), {}) && eq(shapes.readKeyExtra({ endpoints: [] }), {}) && eq(shapes.readKeyExtra("x"), {}));
  const atlasState = {
    active: { id: "k1", name: "Work", last4: "99ee" },
    keys: [{ id: "k1", name: "Work", last4: "99ee", active: true, createdAt: "2026-10-01T00:00:00.000Z" }, { id: "k2", name: "Old", last4: "1234", active: false, createdAt: "2026-09-01T00:00:00.000Z" }],
    deleted: [{ id: "k0", name: "Gone", last4: "0000", deletedAt: "2026-09-20T00:00:00.000Z" }],
    set: true,
    last4: "99ee",
  };
  check("B readKeyState: an Atlas state reads back byte for byte (no extra appears)", eq(shapes.readKeyState(atlasState), atlasState), shapes.readKeyState(atlasState));
  const rpState = { ...atlasState, keys: [{ ...atlasState.keys[0], extra: { endpoints: { "qwen21-bfs": "abc123" }, secret: "x" } }] };
  check("B readKeyState: a RunPod key keeps its endpoints (only them)", eq(shapes.readKeyState(rpState)?.keys[0].extra, { endpoints: { "qwen21-bfs": "abc123" } }));
  check("B readKeyState: junk → null", shapes.readKeyState({}) === null && shapes.readKeyState(null) === null);
  const states = shapes.readProviderKeyStates({ atlas: atlasState, runpod: shapes.NO_KEYS, junk: 1 });
  check("B readProviderKeyStates: a left-out provider reads as NO_KEYS", !!states && eq(states.atlas, atlasState) && eq(states.openrouter, shapes.NO_KEYS) && eq(states.runpod, shapes.NO_KEYS));
  check("B readProviderKeyStates: nothing readable → null", shapes.readProviderKeyStates({ atlas: 1 }) === null && shapes.readProviderKeyStates("x") === null);
  check("B NO_PROVIDER_KEYS: three empty states", eq(Object.keys(shapes.NO_PROVIDER_KEYS), ["atlas", "openrouter", "runpod"]) && Object.values(shapes.NO_PROVIDER_KEYS).every((s) => eq(s, shapes.NO_KEYS)));
  const atlasBal = { balances: [{ id: "k1", ok: true, balance: 12.5, cash: 10, bonus: 2.5, frozen: 0, currency: "usd" }, { id: "k2", ok: false, error: "the key was refused" }] };
  check("B readKeyBalances: an Atlas answer reads as before (no usage / limit keys)", eq(shapes.readKeyBalances(atlasBal), atlasBal.balances) && !("usage" in (shapes.readKeyBalances(atlasBal)[0] as Obj)));
  // PK1 C (Fable 2026-10-30): an OpenRouter row has its OWN shape — the Atlas rows keep their number
  const orBody = { balances: [{ id: "o1", ok: true, usage: 3.84, limit: 20, remaining: 16.16 }, { id: "o2", ok: true, usage: 1, limit: null, remaining: null }, { id: "o3", ok: false, error: "no answer" }, { id: "o4", ok: true }] };
  const orBal = shapes.readOpenrouterBalances(orBody);
  check("B readOpenrouterBalances: { usage, limit, remaining } (null = no cap), a refusal kept, a row without usage → unavailable",
    eq(orBal, [{ id: "o1", ok: true, usage: 3.84, limit: 20, remaining: 16.16 }, { id: "o2", ok: true, usage: 1, limit: null, remaining: null }, { id: "o3", ok: false, error: "no answer" }, { id: "o4", ok: false, error: "balance unavailable" }]), orBal);
  check("B readProviderBalances: per provider (Atlas the old reader, OpenRouter its own, RunPod none)",
    eq(shapes.readProviderBalances("atlas", atlasBal), shapes.readKeyBalances(atlasBal)) && eq(shapes.readProviderBalances("openrouter", orBody), orBal) && eq(shapes.readProviderBalances("runpod", orBody), []));
  check("B keyRefText", shapes.keyRefText({ id: "a", name: "Work", last4: "99ee", deleted: true }) === "Work ····99ee (deleted)" && shapes.keyRefText(null) === "key not recorded");
}

// ── C. the store, per provider ─────────────────────────────────────────────────────────────────────────────────────
let A1 = "", A2 = "", O1 = "", R1 = "", THEIRS = "";
{
  // another user's keys (one per provider) — never touched below
  THEIRS = (await store.addProviderKey(db, OTHER, "atlas", { key: GOOD_ATLAS2, name: "Theirs" })).id;
  await store.addProviderKey(db, OTHER, "openrouter", { key: GOOD_OR, name: "Theirs OR" });

  const c0 = calls.length;
  const a1 = await store.addProviderKey(db, UID, "atlas", { key: GOOD_ATLAS });
  A1 = a1.id;
  check("C1 the first Atlas key: active, named \"API key\", checked with Atlas (key-check, the key as bearer), no extra",
    eq(a1, { id: A1, name: "API key", last4: "0001", active: true, createdAt: a1.createdAt }) && calls.length === c0 + 1 && calls[c0].url.endsWith("/model/prediction/key-check") && calls[c0].auth === `Bearer ${GOOD_ATLAS}`, a1);
  const row = mine("atlas")[0];
  check("C1 stored encrypted (v1:, no plaintext), provider atlas, extra {}", typeof row.key_ciphertext === "string" && (row.key_ciphertext as string).startsWith("v1:") && !JSON.stringify(row).includes(GOOD_ATLAS) && row.provider === "atlas" && !("extra" in row && Object.keys(row.extra as Obj).length));

  const c1 = calls.length;
  const o1 = await store.addProviderKey(db, UID, "openrouter", { key: GOOD_OR, name: "Main OR" });
  O1 = o1.id;
  check("C2 the first OpenRouter key is active beside the active Atlas key (one active per (user, provider))",
    o1.active === true && activeOf("atlas").length === 1 && activeOf("openrouter").length === 1 && activeOf("atlas")[0].id === A1, db.tables.provider_keys);
  check("C2 checked with GET openrouter.ai/api/v1/key, the key as bearer", calls.length === c1 + 1 && calls[c1].url === "https://openrouter.ai/api/v1/key" && calls[c1].auth === `Bearer ${GOOD_OR}`);
  const { getOpenrouterKeyInfo } = await import("@/lib/openrouter");
  const info = await getOpenrouterKeyInfo(GOOD_OR);
  check("C2 getOpenrouterKeyInfo reads /key's data (usage, cap, what is left)", eq(info, { ok: true, label: "sk-or-v1-goo...001", usage: 3.84, limit: 20, limitRemaining: 16.16, isFreeTier: false }), info);

  const a2 = await store.addProviderKey(db, UID, "atlas", { key: GOOD_ATLAS2, name: "Second", activate: true });
  A2 = a2.id;
  check("C3 a second Atlas key with activate → it is the one active Atlas key; OpenRouter's untouched",
    a2.active && activeOf("atlas").length === 1 && activeOf("atlas")[0].id === A2 && activeOf("openrouter")[0].id === O1 && activeOf("atlas", OTHER)[0].id === THEIRS);
  const a3n = await store.addProviderKey(db, UID, "openrouter", { key: GOOD_OR });
  check("C3 a second OpenRouter key without activate → added inactive, named \"API key 2\" (the provider's own count)", a3n.active === false && a3n.name === "API key 2" && activeOf("openrouter")[0].id === O1, a3n);
  await store.softDeleteProviderKey(db, UID, "openrouter", a3n.id);

  const n0 = db.tables.provider_keys.length;
  const r401 = await refusal(store.addProviderKey(db, UID, "openrouter", { key: "sk-or-v1-bad-key-000" }));
  const r503 = await refusal(store.addProviderKey(db, UID, "openrouter", { key: DOWN_OR }));
  const rNet = await refusal(store.addProviderKey(db, UID, "openrouter", { key: NET_OR }));
  check("C4 OpenRouter 401 → \"the key was refused\" (400), nothing stored", r401.input && r401.status === 400 && r401.msg === "the key was refused" && db.tables.provider_keys.length === n0, r401);
  check("C4 OpenRouter 503 → could not be checked (OpenRouter answered 503)", r503.input && r503.msg === "the key could not be checked (OpenRouter answered 503) — try again" && db.tables.provider_keys.length === n0, r503);
  check("C4 OpenRouter no answer → could not be checked (no answer)", rNet.input && rNet.msg === "the key could not be checked (no answer) — try again" && db.tables.provider_keys.length === n0, rNet);

  const c2 = calls.length;
  const rNoEp = await refusal(store.addProviderKey(db, UID, "runpod", { key: GOOD_RP }));
  const rEmptyEp = await refusal(store.addProviderKey(db, UID, "runpod", { key: GOOD_RP, extra: { endpoints: {} } }));
  const rBadEp = await refusal(store.addProviderKey(db, UID, "runpod", { key: GOOD_RP, extra: { endpoints: { "qwen21-bfs": "has space" } } }));
  const rWorker = await refusal(store.addProviderKey(db, UID, "runpod", { key: GOOD_RP, extra: { endpoints: { "no-such-worker": ENDPOINT } } }));
  check("C5 RunPod without an endpoint → \"A RunPod key needs its endpoint id.\" — before any call, nothing stored",
    rNoEp.input && rNoEp.msg === "A RunPod key needs its endpoint id." && rEmptyEp.msg === rNoEp.msg && calls.length === c2 && db.tables.provider_keys.length === n0, [rNoEp, rEmptyEp]);
  check("C5 RunPod with a malformed endpoint / an unknown worker → refused before any call",
    rBadEp.msg === "that doesn't look like an endpoint id" && /no worker "no-such-worker"/.test(rWorker.msg) && calls.length === c2 && db.tables.provider_keys.length === n0, [rBadEp, rWorker]);
  const r401rp = await refusal(store.addProviderKey(db, UID, "runpod", { key: "rpa_BADKEY_00000", extra: { endpoints: { "qwen21-bfs": ENDPOINT } } }));
  const r404rp = await refusal(store.addProviderKey(db, UID, "runpod", { key: GOOD_RP, extra: { endpoints: { "qwen21-bfs": "nosuchendpoint" } } }));
  const rNetRp = await refusal(store.addProviderKey(db, UID, "runpod", { key: NET_RP, extra: { endpoints: { "qwen21-bfs": ENDPOINT } } }));
  check("C5 RunPod 401 → \"the key was refused\"", r401rp.input && r401rp.msg === "the key was refused", r401rp);
  check("C5 RunPod 404 → the endpoint words (not the key's)", r404rp.input && r404rp.msg === "the key's account has no endpoint nosuchendpoint — check the endpoint id", r404rp);
  check("C5 RunPod no answer → could not be checked", rNetRp.msg === "the key could not be checked (no answer) — try again" && db.tables.provider_keys.length === n0, rNetRp);
  const c3 = calls.length;
  const r1 = await store.addProviderKey(db, UID, "runpod", { key: GOOD_RP, name: "Agency GPU", extra: { endpoints: { "qwen21-bfs": ` ${ENDPOINT} ` } } });
  R1 = r1.id;
  check("C5 a RunPod key with its endpoint: /v2/<endpoint>/health with the key as bearer, stored with extra.endpoints, active",
    calls.length === c3 + 1 && calls[c3].url === `https://api.runpod.ai/v2/${ENDPOINT}/health` && calls[c3].auth === `Bearer ${GOOD_RP}` &&
    eq(r1.extra, { endpoints: { "qwen21-bfs": ENDPOINT } }) && r1.active && eq(mine("runpod")[0].extra, { endpoints: { "qwen21-bfs": ENDPOINT } }), r1);

  const c4 = calls.length;
  const rAtlasEp = await refusal(store.addProviderKey(db, UID, "atlas", { key: GOOD_ATLAS, extra: { endpoints: { "qwen21-bfs": ENDPOINT } } }));
  const rUnknown = await refusal(store.addProviderKey(db, UID, "groq" as Any, { key: GOOD_ATLAS }));
  const rShort = await refusal(store.addProviderKey(db, UID, "openrouter", { key: "short" }));
  const rLong = await refusal(store.addProviderKey(db, UID, "openrouter", { key: GOOD_OR, name: "x".repeat(41) }));
  check("C6 an Atlas key with an endpoint / an unknown provider / a short key / a 41-char name → refused before any call",
    rAtlasEp.msg === "An Atlas Cloud key takes no endpoint id." && rUnknown.msg === "That is not a provider the app knows." && rShort.msg === "that doesn't look like an API key" &&
    /at most 40 characters/.test(rLong.msg) && calls.length === c4 && db.tables.provider_keys.length === n0 + 1, [rAtlasEp, rUnknown, rShort, rLong]);

  const act = { atlas: await store.getActiveProviderKey(db, UID, "atlas"), openrouter: await store.getActiveProviderKey(db, UID, "openrouter"), runpod: await store.getActiveProviderKey(db, UID, "runpod") };
  check("C7 getActiveProviderKey per provider: the right key, exactly { id, name, last4, key }",
    act.atlas?.key === GOOD_ATLAS2 && act.openrouter?.key === GOOD_OR && act.runpod?.key === GOOD_RP &&
    Object.values(act).every((k) => eq(Object.keys(k ?? {}), ["id", "name", "last4", "key"])) && act.runpod?.id === R1, act);
  check("C7 another user's active keys are theirs", (await store.getActiveProviderKey(db, OTHER, "atlas"))?.key === GOOD_ATLAS2 && (await store.getActiveProviderKey(db, OTHER, "runpod")) === null);

  check("C8 getProviderKeyById: own id + its provider → the key; another provider / another user / a bad id → null",
    (await store.getProviderKeyById(db, UID, "atlas", A1)) === GOOD_ATLAS && (await store.getProviderKeyById(db, UID, "openrouter", A1)) === null &&
    (await store.getProviderKeyById(db, OTHER, "atlas", A1)) === null && (await store.getProviderKeyById(db, UID, "atlas", "nope")) === null);

  const s0 = db.selects;
  const all = await store.getProviderKeyStates(db, UID);
  const reads = db.selects - s0;
  const per = { atlas: await store.getProviderKeyState(db, UID, "atlas"), openrouter: await store.getProviderKeyState(db, UID, "openrouter"), runpod: await store.getProviderKeyState(db, UID, "runpod") };
  check("C9 getProviderKeyStates: ONE read, = getProviderKeyState per provider", reads === 1 && eq(all, per), { reads, all, per });
  check("C9 the Atlas state: the active one first, both live keys, no extra; the RunPod key shows its endpoint",
    eq(all.atlas.keys.map((k) => k.id), [A2, A1]) && all.atlas.active?.id === A2 && all.atlas.keys.every((k) => !("extra" in k)) &&
    eq(all.runpod.keys[0].extra, { endpoints: { "qwen21-bfs": ENDPOINT } }) && all.openrouter.deleted.length === 1 && all.openrouter.keys.length === 1, all);
  const allText = JSON.stringify(all);
  check("C9 no state carries a key or a ciphertext", ![GOOD_ATLAS, GOOD_ATLAS2, GOOD_OR, GOOD_RP, "v1:"].some((s) => allText.includes(s)));
  check("C9 a read error reads as no keys anywhere", eq(await store.getProviderKeyStates({ from: () => new FakeQuery(new FakeDb(), "nope") } as Any, UID), shapes.NO_PROVIDER_KEYS));

  const rCross = await refusal(store.activateProviderKey(db, UID, "openrouter", A1));
  const rTheirs = await refusal(store.activateProviderKey(db, UID, "atlas", THEIRS));
  const rRen = await refusal(store.renameProviderKey(db, UID, "runpod", A1, "x"));
  const rDel = await refusal(store.softDeleteProviderKey(db, UID, "openrouter", R1));
  check("C10 activate / rename / delete with another provider's or another user's id → 404 \"That key is not one of yours.\"",
    [rCross, rTheirs, rRen, rDel].every((r) => r.input && r.status === 404 && r.msg === "That key is not one of yours."), [rCross, rTheirs, rRen, rDel]);
  await store.activateProviderKey(db, UID, "atlas", A1);
  check("C10 activating an Atlas key leaves the other providers' active keys", activeOf("atlas")[0].id === A1 && activeOf("openrouter")[0].id === O1 && activeOf("runpod")[0].id === R1);
  await store.renameProviderKey(db, UID, "openrouter", O1, "  Gemini   key ");
  check("C10 rename (trimmed, one line)", mine("openrouter").find((r) => r.id === O1)?.name === "Gemini key");

  const a3 = await store.addProviderKey(db, UID, "atlas", { key: GOOD_ATLAS, name: "Third" }); // inactive, the newest Atlas key
  await store.softDeleteProviderKey(db, UID, "atlas", A1);
  const delRow = mine("atlas").find((r) => r.id === A1)!;
  check("C11 deleting the active Atlas key → the NEWEST remaining ATLAS key is active; OpenRouter / RunPod untouched; ciphertext blanked, name + last4 kept",
    a3.active === false && activeOf("atlas")[0]?.id === a3.id && activeOf("openrouter")[0].id === O1 && activeOf("runpod")[0].id === R1 && delRow.key_ciphertext === "" && !!delRow.deleted_at && delRow.key_last4 === "0001");
  await store.softDeleteProviderKey(db, UID, "atlas", a3.id);
  check("C11 … and deleting that one leaves the last Atlas key active", activeOf("atlas")[0]?.id === A2 && activeOf("atlas").length === 1);
  check("C11 the deleted key: in the Atlas state's deleted list, its key gone", (await store.getProviderKeyState(db, UID, "atlas")).deleted.some((k) => k.id === A1) && (await store.getProviderKeyById(db, UID, "atlas", A1)) === null);

  const c5 = calls.length;
  await store.setProviderKeyExtra(db, UID, "runpod", R1, { endpoints: { "qwen21-bfs": ENDPOINT2 } });
  check("C12 setProviderKeyExtra: checked on the NEW endpoint with the stored key, then stored",
    calls.length === c5 + 1 && calls[c5].url === `https://api.runpod.ai/v2/${ENDPOINT2}/health` && calls[c5].auth === `Bearer ${GOOD_RP}` && eq(mine("runpod")[0].extra, { endpoints: { "qwen21-bfs": ENDPOINT2 } }));
  const rX404 = await refusal(store.setProviderKeyExtra(db, UID, "runpod", R1, { endpoints: { "qwen21-bfs": "nosuchendpoint" } }));
  const rXnone = await refusal(store.setProviderKeyExtra(db, UID, "runpod", R1, {}));
  const rXatlas = await refusal(store.setProviderKeyExtra(db, UID, "atlas", A2, { endpoints: { "qwen21-bfs": ENDPOINT } }));
  check("C12 an unknown endpoint / none / an Atlas key → refused, the stored extra kept",
    rX404.msg === "the key's account has no endpoint nosuchendpoint — check the endpoint id" && rXnone.msg === "A RunPod key needs its endpoint id." && rXatlas.msg === "An Atlas Cloud key takes no endpoint id." &&
    eq(mine("runpod")[0].extra, { endpoints: { "qwen21-bfs": ENDPOINT2 } }), [rX404, rXnone, rXatlas]);

  const auth = await store.getRunpodAuth(db, UID, "qwen21-bfs");
  check("C13 getRunpodAuth: the active RunPod key + its endpoint for the worker", eq(auth, { key: GOOD_RP, endpoint: ENDPOINT2, id: R1, name: "Agency GPU", last4: "0001" }), auth);
  check("C13 getRunpodAuth: another worker / a user without a RunPod key → null", (await store.getRunpodAuth(db, UID, "other-worker")) === null && (await store.getRunpodAuth(db, OTHER, "qwen21-bfs")) === null);

  check("C14 missingProviderKey: all three present → []", eq(await store.missingProviderKey(db, UID, ["runpod", "atlas", "openrouter", "atlas"]), []));
  check("C14 missingProviderKey: another user (Atlas + OpenRouter only) → [runpod]; nothing asked → []",
    eq(await store.missingProviderKey(db, OTHER, ["openrouter", "runpod", "atlas"]), ["runpod"]) && eq(await store.missingProviderKey(db, OTHER, []), []));
  check("C14 missingProviderKey: a stranger → all asked, registry order", eq(await store.missingProviderKey(db, "33333333-3333-4333-8333-333333333333", ["runpod", "openrouter", "atlas"]), ["atlas", "openrouter", "runpod"]));
  // ST-5 (OP5a 2026-12-07): the run route asks per worker — the key above has qwen21-bfs only
  check("C16 missingProviderKey with workers: the key's own worker → []; krea2 (no endpoint) → [runpod]; both → [runpod]",
    eq(await store.missingProviderKey(db, UID, ["openrouter", "runpod"], { workers: ["qwen21-bfs"] }), []) &&
    eq(await store.missingProviderKey(db, UID, ["openrouter", "runpod"], { workers: ["krea2"] }), ["runpod"]) &&
    eq(await store.missingProviderKey(db, UID, ["runpod"], { workers: ["krea2", "qwen21-bfs"] }), ["runpod"]));
  check("C16 without workers (every other caller) / an empty list → any endpoint, exactly as before",
    eq(await store.missingProviderKey(db, UID, ["runpod"]), []) && eq(await store.missingProviderKey(db, UID, ["runpod"], { workers: [] }), []) &&
    eq(await store.missingProviderKey(db, UID, ["openrouter"], { workers: ["krea2"] }), []));
  check("C16 workers asked but RunPod not among the providers → RunPod not named", eq(await store.missingProviderKey(db, OTHER, ["openrouter"], { workers: ["krea2"] }), []));
  {
    const { definition: krea2Def } = await import("@/lib/krea2/definition");
    const W = (steps: Any, inputs: Obj = {}, items: Obj[] = []) => providers.gpuWorkersOfRun(steps, "qwen21-bfs", inputs, items);
    check("C16 gpuWorkersOfRun: Krea 2 → [krea2]; the Image built-in → [qwen21-bfs]; the Video built-in → []",
      eq(W(krea2Def.steps), ["krea2"]) && eq(W(BUILTINS.image.steps), ["qwen21-bfs"]) && eq(W(BUILTINS.video.steps), []), [W(krea2Def.steps), W(BUILTINS.image.steps)]);
    const steps = [
      { kind: "gpu", with: {} },
      { kind: "gpu", with: { worker: { $literal: "krea2" } } },
      { kind: "gpu", when: "$inputs.second", with: { worker: "$inputs.w" } },
      { kind: "gpu", when: false, with: { worker: "never" } },
      { kind: "gpu", with: { worker: "$steps.pick.outputs.worker" } },
      { kind: "llm", with: { worker: "not-a-gpu" } },
    ];
    const WL = await import("@/lib/workflows/runpodWorkers");
    const WLL = await import("@/lib/workflows/runpodWorkerList");
    check("C16 the pre-check's default worker IS the gpu node's (one constant), and a real worker", WL.DEFAULT_RUNPOD_WORKER === WLL.GPU_DEFAULT_WORKER && WL.getRunpodWorker(WLL.GPU_DEFAULT_WORKER) !== null && eq(W([{ kind: "gpu", with: { worker: "" } }]), [WLL.GPU_DEFAULT_WORKER]));
    check("C16 gpuWorkersOfRun: absent → the default; $literal; $inputs per item; when:false skipped; a step output unknown (left out)",
      eq(W(steps), ["krea2", "qwen21-bfs"]) && eq(W(steps, { second: true, w: "x1" }), ["krea2", "qwen21-bfs", "x1"]) &&
      eq(W(steps, { second: true }, [{ w: "x2" }, { w: "x3" }]), ["krea2", "qwen21-bfs", "x2", "x3"]), W(steps, { second: true }, [{ w: "x2" }, { w: "x3" }]));
  }
  {
    // the Studio's Krea 2 Generate: the same test in the browser (krea2Engine.krea2MissingKey / krea2Blocked)
    const K = await import("@/lib/studio/krea2Engine");
    const key = (extra?: Obj) => ({ id: "k", name: "k", last4: "0000", active: true, createdAt: "", ...(extra ? { extra } : {}) });
    const st = (or: boolean, rp: Obj | null): Any => ({
      atlas: { active: null, keys: [], deleted: [], set: false, last4: null },
      openrouter: { active: null, keys: or ? [key()] : [], deleted: [], set: or, last4: null },
      runpod: { active: null, keys: rp ? [key(rp)] : [], deleted: [], set: !!rp, last4: null },
    });
    const qwenOnly = st(true, { endpoints: { "qwen21-bfs": "e1" } });
    const both = st(true, { endpoints: { "qwen21-bfs": "e1", krea2: "e2" } });
    check("C16 krea2MissingKey: qwen-only RunPod key → runpod (Krea 2 endpoint words); both → null; no OpenRouter → openrouter; states unknown → null",
      K.krea2MissingKey(qwenOnly)?.provider === "runpod" && /no Krea 2 endpoint/.test(K.krea2MissingKey(qwenOnly)?.words ?? "") &&
      K.krea2MissingKey(both) === null && K.krea2MissingKey(st(false, { endpoints: { krea2: "e2" } }))?.provider === "openrouter" &&
      K.krea2MissingKey(st(true, null))?.provider === "runpod" && K.krea2MissingKey(null) === null);
    check("C16 krea2Blocked: the key words first; no states → the old answer",
      K.krea2Blocked(null, null, K.KREA2_SETTINGS_DEFAULTS, qwenOnly) === K.krea2MissingKey(qwenOnly)?.words &&
      K.krea2Blocked(null, null, K.KREA2_SETTINGS_DEFAULTS) === "Add a photo to recreate" && K.krea2Blocked(null, null, K.KREA2_SETTINGS_DEFAULTS, both) === "Add a photo to recreate");
  }
  mine("runpod")[0].extra = {};
  check("C14 a RunPod key with no endpoint left counts as missing (and getRunpodAuth → null)", eq(await store.missingProviderKey(db, UID, ["runpod"]), ["runpod"]) && (await store.getRunpodAuth(db, UID, "qwen21-bfs")) === null);
  mine("runpod")[0].extra = { endpoints: { "qwen21-bfs": ENDPOINT2 } };

  // balances: Atlas in the old route's shape; RunPod has none; OpenRouter arrives with PK1 C
  const live = mine("atlas").find((r) => r.id === A2)!;
  const keepCt = live.key_ciphertext;
  // the second Atlas key is GOOD_ATLAS2 (its balance → 401); swap a good one in for the shape check
  await store.addProviderKey(db, UID, "atlas", { key: GOOD_ATLAS, name: "Bal" });
  const bal = await store.getProviderKeyBalances(db, UID, "atlas");
  const balId = mine("atlas").find((r) => r.name === "Bal")!.id as string;
  check("C15 Atlas balances: ids + numbers in the old shape (key order kept), a refused key ok:false",
    eq(bal.find((b) => b.id === balId), { id: balId, ok: true, balance: 12.5, cash: 10, bonus: 2.5, frozen: 0, currency: "usd" }) &&
    eq(bal.find((b) => b.id === A2), { id: A2, ok: false, error: (bal.find((b) => b.id === A2) as Obj)?.error }) && (bal.find((b) => b.id === A2) as Obj)?.ok === false, bal);
  check("C15 RunPod balances → [] (no read), no call made", await (async () => { const c = calls.length; const r = await store.getProviderKeyBalances(db, UID, "runpod"); return eq(r, []) && calls.length === c; })());
  {
    const c = calls.length;
    const ob = await store.getProviderKeyBalances(db, UID, "openrouter");
    check("C15 OpenRouter: GET /api/v1/key per live key, its own shape — used, the cap, what is left (PK1 C)",
      eq(ob, [{ id: O1, ok: true, usage: 3.84, limit: 20, remaining: 16.16 }]) && calls.length === c + 1 && calls[c].url === "https://openrouter.ai/api/v1/key" && calls[c].auth === `Bearer ${GOOD_OR}`, ob);
  }
  live.key_ciphertext = "v1:AAAA";
  const unreadable = await store.getProviderKeyBalances(db, UID, "atlas");
  check("C15 an undecryptable key → { ok: false, error: \"key unreadable on this server — paste it again\" }",
    eq(unreadable.find((b) => b.id === A2), { id: A2, ok: false, error: "key unreadable on this server — paste it again" }), unreadable);
  live.key_ciphertext = keepCt;
  await store.softDeleteProviderKey(db, UID, "atlas", balId);
  check("C16 the undecryptable row logged by provider, never a key", errLines.some((l) => /^atlas key row undecryptable/.test(l)) && ![GOOD_ATLAS, GOOD_ATLAS2, GOOD_OR, GOOD_RP].some((k) => errLines.join("\n").includes(k)), errLines);
}

// ── D. atlasKeyStore.ts = thin wrappers ───────────────────────────────────────────────────────────────────────────
{
  const OLD = ["AtlasKeyConfigError", "AtlasKeyInputError", "ATLAS_KEY_NAME_MAX", "cleanKeyName", "listAtlasKeys", "listDeletedAtlasKeys", "getAtlasKeyState",
    "getActiveAtlasKey", "getAtlasKeyById", "listAtlasKeySecrets", "getAtlasKeyBalances", "activateAtlasKey", "addAtlasKey", "renameAtlasKey", "softDeleteAtlasKey"];
  const missing = OLD.filter((n) => !(n in atlasStore));
  check("D every old atlasKeyStore export is still there", missing.length === 0, missing);
  check("D the old error names are the provider errors (instanceof holds); the name limit 40",
    atlasStore.AtlasKeyInputError === store.ProviderKeyInputError && atlasStore.AtlasKeyConfigError === store.ProviderKeyConfigError && atlasStore.ATLAS_KEY_NAME_MAX === 40);
  check("D getAtlasKeyState / getActiveAtlasKey / listAtlasKeys = the store's \"atlas\"",
    eq(await atlasStore.getAtlasKeyState(db, UID), await store.getProviderKeyState(db, UID, "atlas")) &&
    eq(await atlasStore.getActiveAtlasKey(db, UID), await store.getActiveProviderKey(db, UID, "atlas")) &&
    eq(await atlasStore.listAtlasKeys(db, UID), await store.listProviderKeys(db, UID, "atlas")));
  check("D getAtlasKeyById never answers another provider's key", (await atlasStore.getAtlasKeyById(db, UID, O1)) === null && (await atlasStore.getAtlasKeyById(db, UID, A2)) === GOOD_ATLAS2);
  const added = await atlasStore.addAtlasKey(db, UID, { key: GOOD_ATLAS, name: "Via wrapper", extra: { endpoints: { "qwen21-bfs": ENDPOINT } } } as Any);
  check("D addAtlasKey passes key / name / activate only (a stray extra never reaches the store)", added.name === "Via wrapper" && !("extra" in added) && mine("atlas").find((r) => r.id === added.id)?.provider === "atlas");
  const rW = await refusal(atlasStore.renameAtlasKey(db, UID, R1, "x"));
  check("D renameAtlasKey on the RunPod key → 404 (the wrapper is Atlas-only)", rW.status === 404, rW);
  check("D atlasKeys.ts re-exports the shapes (same functions) and keeps rowAtlasKey",
    atlasShapes.readKeyState === shapes.readKeyState && atlasShapes.readKeyBalances === shapes.readKeyBalances && atlasShapes.NO_KEYS === shapes.NO_KEYS &&
    atlasShapes.keyRefText === shapes.keyRefText && typeof atlasShapes.rowAtlasKey === "function" &&
    eq(atlasShapes.rowAtlasKey({ params: { atlasKey: { id: "x", name: "N", last4: "1234" } } }, null), { id: "x", name: "N", last4: "1234", deleted: false }));
}

// ── F. PK1 C — OpenRouter on the user's own key ────────────────────────────────────────────────────────────────────
{
  // F1 a missing / too-short secret is LOUD on a read (Fable, 2026-10-30) — a present but different one still reads as unset
  const secret = process.env.ATLAS_KEY_SECRET;
  delete process.env.ATLAS_KEY_SECRET;
  const r1 = await refusal(store.getActiveProviderKey(db, UID, "openrouter"));
  process.env.ATLAS_KEY_SECRET = "short";
  const r2 = await refusal(store.getProviderKeyById(db, UID, "atlas", A2));
  process.env.ATLAS_KEY_SECRET = "a-different-but-valid-secret-0000";
  const r3 = await store.getActiveProviderKey(db, UID, "openrouter");
  process.env.ATLAS_KEY_SECRET = secret;
  check("F1 no ATLAS_KEY_SECRET (or one under 16 characters) → ProviderKeyConfigError with its words on a READ, never \"no key\"",
    /^the key secret is not configured \(ATLAS_KEY_SECRET\)/.test(r1.msg) && r1.msg === store.KEY_SECRET_MISSING && r2.msg === store.KEY_SECRET_MISSING && !r1.input, [r1, r2]);
  check("F1 … a different (valid) secret still degrades to null (the UI asks for the key again)", r3 === null && (await store.getActiveProviderKey(db, UID, "openrouter"))?.key === GOOD_OR);

  // F2 the llm node on the account's own key: the Authorization header; none → 428 NO_LLM_KEY; nothing in the body
  const { registry } = await import("@/lib/workflows/nodes/index");
  const { NO_LLM_KEY } = await import("@/lib/workflows/nodes/llm");
  const ctxOf = (userId: string): Any => ({ admin: db, userId, runId: "r", stepId: "s", stepKey: "a", attempt: 1, generationId: () => "g", deadlineMs: Date.now() + 120_000, extraParams: { workflow: {} }, now: () => Date.now() });
  chats.length = 0;
  const ok = (await registry.llm.start(ctxOf(UID), { user: "hello" })) as Any;
  check("F2 the llm node: the call carries the account's own OpenRouter key (the Authorization header), never in the body or the request output",
    ok.ok === true && chats.length === 1 && chats[0].auth === `Bearer ${GOOD_OR}` && !chats[0].body.includes(GOOD_OR) && !JSON.stringify(ok.outputs.request).includes(GOOD_OR), { ok, chats });
  chats.length = 0;
  const none = (await registry.llm.start(ctxOf("33333333-3333-4333-8333-333333333333"), { user: "hello" })) as Any;
  check("F2 the llm node without an OpenRouter key → 428, NO_LLM_KEY's words, nothing sent", none.ok === false && none.status === 428 && none.error === NO_LLM_KEY && chats.length === 0, none);
  check("F2 the llm estimate is paid on the key (\"· your key\")", registry.llm.estimate({ user: "x" }).paidBy === "key" && / · your key$/.test(registry.llm.estimate({ user: "x" }).text));

  // F3 providersOfRun: the steps that surely run, given the values
  const P = providers;
  const st = (kind: string, when?: unknown) => ({ kind, ...(when !== undefined ? { when } : {}) });
  check("F3 providersOfRun: when false / a false input → not counted; true / a true input / a step's output (unknown before the run) → counted; a batch counts an item that turns it on",
    eq(P.providersOfRun([st("model"), st("llm", false)]), ["atlas"]) && eq(P.providersOfRun([st("model"), st("llm", "$inputs.analyze")], { analyze: false }), ["atlas"]) &&
    eq(P.providersOfRun([st("model"), st("llm", "$inputs.analyze")], { analyze: true }), ["atlas", "openrouter"]) &&
    eq(P.providersOfRun([st("llm", "$steps.m.outputs.needWriter"), st("gpu")]), ["openrouter", "runpod"]) &&
    eq(P.providersOfRun([st("llm", "$inputs.analyze")], { analyze: false }, [{ analyze: false }, { analyze: true }]), ["openrouter"]) &&
    eq(P.providersOfRun([st("llm", true)]), ["openrouter"]));
  check("F3 on the built-ins: Video with the analysis off → the media key only; on → + OpenRouter; Image → OpenRouter + RunPod",
    eq(P.providersOfRun(BUILTINS.video.steps, { analyze: false }), ["atlas"]) && eq(P.providersOfRun(BUILTINS.video.steps, { analyze: true }), ["atlas", "openrouter"]) &&
    eq(P.providersOfRun(BUILTINS.image.steps, {}), ["openrouter", "runpod"]));

  // F4 the words: noKeysText, its sentence kept through the engine's scrub
  const { clean } = await import("@/lib/noProvider");
  const one = P.noKeysText(["openrouter"]);
  const two = P.noKeysText(["runpod", "atlas"]);
  check("F4 noKeysText: one provider · several (registry order); [] → \"\"",
    one === "No OpenRouter key on this account — add one in Settings › Keys." && two === "No Atlas Cloud or RunPod key on this account — add them in Settings › Keys." && P.noKeysText([]) === "", [one, two]);
  check("F4 the engine's scrub keeps the no-key sentence and still takes the names out of everything else",
    clean(`${one} Nothing was run.`) === `${one} Nothing was run.` && clean(`${two} The Atlas Cloud call via OpenRouter on RunPod failed.`).startsWith(two) &&
    !/atlas|openrouter|runpod/i.test(clean(`${two} The Atlas Cloud call via OpenRouter on RunPod failed.`).replace(two, "")), clean(`${two} The Atlas Cloud call via OpenRouter on RunPod failed.`));

  // F5 the Run popover's gate (runSheetView): the providers the steps bill that have no usable key in the shell's states
  const RS = await import("@/components/run/runSheetView");
  const states = await store.getProviderKeyStates(db, UID);
  const none3 = shapes.NO_PROVIDER_KEYS;
  check("F5 missingKeysOf: all keys there → []; none → every provider the steps bill (the analysis off → only the media key)",
    eq(RS.missingKeysOf(BUILTINS.image.steps, states), []) && eq(RS.missingKeysOf(BUILTINS.image.steps, none3), ["openrouter", "runpod"]) &&
    eq(RS.missingKeysOf(BUILTINS.video.steps, none3, { analyze: false }), ["atlas"]) && eq(RS.missingKeysOf(BUILTINS.video.steps, null), []));
  const reasons = RS.blockedReasons({ inputs: [], values: {}, needsKey: true, keySaved: false, missingKeys: ["atlas", "openrouter", "runpod"] });
  check("F5 blockedReasons: the media key's old words, then \"No OpenRouter key saved · add one in Settings › Keys\" / RunPod's",
    eq(reasons, ["No key saved · add one in Settings › Keys", "No OpenRouter key saved · add one in Settings › Keys", "No RunPod key saved · add one in Settings › Keys"]), reasons);
}

// ── G. PK1 D — RunPod on the user's own key + endpoint ─────────────────────────────────────────────────────────────
{
  const { settleSwapGeneration, settleRunpodKey } = await import("@/lib/swapSettle");
  const RP = await import("@/lib/runpod");
  // the account: R1 (GOOD_RP, endpoint ENDPOINT2 since C12) active; a second RunPod key K2 added inactive
  const k2 = await store.addProviderKey(db, UID, "runpod", { key: GOOD_RP2, name: "Second GPU", extra: { endpoints: { "qwen21-bfs": ENDPOINT } } });
  const swapRow = (pk: Obj | null, user = UID): Any => ({
    id: "77777777-7777-4777-8777-777777777777", user_id: user, provider_job_id: `${ENDPOINT2}:job-9`, status: "processing", r2_prefix: null,
    created_at: new Date(Date.now() - 60_000).toISOString(), params: { swap: { batch: 1 }, ...(pk ? { providerKey: pk } : {}) },
  });
  const pkOf = (id: string) => ({ provider: "runpod", id, name: "x", last4: "0000", endpoint: ENDPOINT2 });
  check("G1 settleRunpodKey: the key the job was submitted on (params.providerKey.id), even when another is active",
    (await settleRunpodKey(db, swapRow(pkOf(k2.id)))) === GOOD_RP2 && k2.active === false);
  statusAsks.length = 0;
  const out = await settleSwapGeneration(db, swapRow(pkOf(k2.id)), undefined, { source: "poll" });
  check("G1 the settle asks RunPod's /status on the ROW's endpoint with that recorded key", out === "inflight" && statusAsks.length === 1 &&
    statusAsks[0].endpoint === ENDPOINT2 && statusAsks[0].job === "job-9" && statusAsks[0].auth === `Bearer ${GOOD_RP2}`, statusAsks);
  await store.softDeleteProviderKey(db, UID, "runpod", k2.id);
  check("G2 the recorded key deleted → the active RunPod key", (await settleRunpodKey(db, swapRow(pkOf(k2.id)))) === GOOD_RP);
  check("G2 a row recorded before PK1 (no providerKey) → the active RunPod key", (await settleRunpodKey(db, swapRow(null))) === GOOD_RP);
  statusAsks.length = 0;
  const stranger = "33333333-3333-4333-8333-333333333333";
  const none = await settleSwapGeneration(db, swapRow(null, stranger), undefined, { source: "reconcile" });
  check("G3 no RunPod key at all → \"inflight\", RunPod never asked (a re-saved key resumes it)", none === "inflight" && statusAsks.length === 0 && (await settleRunpodKey(db, swapRow(null, stranger))) === null);
  statusAsks.length = 0;
  const hooked = await settleSwapGeneration(db, swapRow(null, stranger), { id: "job-9", status: "IN_QUEUE" }, { source: "webhook" });
  check("G3 … the webhook settles from its payload and needs no key", hooked === "inflight" && statusAsks.length === 0);
  check("G4 the transport takes the key (and the endpoint) explicitly — no env helpers left",
    RP.submitJob.length >= 2 && RP.fetchStatus.length === 2 && RP.cancelJob.length === 2 && !("assertSwapReady" in RP) && !("RunPodConfigError" in RP));
  const auth = await store.getRunpodAuth(db, UID, "qwen21-bfs");
  check("G4 getRunpodAuth after the second key went: the active key and ITS endpoint", eq(auth, { key: GOOD_RP, endpoint: ENDPOINT2, id: R1, name: "Agency GPU", last4: "0001" }), auth);
  const { registry } = await import("@/lib/workflows/nodes/index");
  const { NO_GPU_KEY } = await import("@/lib/workflows/nodes/runpod");
  const gctx: Any = { admin: db, userId: stranger, runId: "r", stepId: "s", stepKey: "g", attempt: 1, generationId: () => "88888888-8888-4888-8888-888888888888",
    deadlineMs: Date.now() + 120_000, extraParams: { workflow: {} }, now: () => Date.now() };
  const g = (await registry.gpu.start(gctx, { worker: "qwen21-bfs", canvas: "x", head: "y", prompt: "p" })) as Any;
  check("G5 the gpu node without the account's RunPod auth → 428 with NO_GPU_KEY's words, nothing sent", g.ok === false && g.status === 428 && g.error === NO_GPU_KEY && statusAsks.length === 0, g);
  check("G5 the gpu estimate is paid on the key (\"· your key\")", registry.gpu.estimate({}).paidBy === "key" && / · your key$/.test(registry.gpu.estimate({}).text));
  check("G6 the worker catalog names no endpoint (it is the user's: provider_keys.extra.endpoints)",
    !JSON.stringify(Object.values((await import("@/lib/workflows/runpodWorkers")).RUNPOD_WORKERS)).match(/endpointEnv|RUNPOD_SWAP_ENDPOINT/));
}

// ── E. gates ───────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const ROOT = fileURLToPath(new URL("..", import.meta.url));
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx|mts)$/.test(n)) files.push(p);
    }
  };
  walk(join(ROOT, "src"));
  const oldReads = files.filter((f) => /from\(\s*["'`]atlas_keys["'`]\s*\)|["'`]atlas_keys["'`]/.test(readFileSync(f, "utf8")));
  check("E no code in src/ names the table atlas_keys as a string (it reads provider_keys)", oldReads.length === 0, oldReads.map((f) => f.slice(ROOT.length)));
  const FAKES = ["models-run-golden", "carousel-bulk-golden", "upscale-golden", "workflows-nodes-golden", "workflows-parity-golden", "carousel-golden"];
  const fakeText = FAKES.map((f) => readFileSync(join(ROOT, "scripts", `${f}.mts`), "utf8"));
  check("E the six golden fakes: no atlas_keys left, every one keyed on provider_keys",
    fakeText.every((t) => !t.includes("atlas_keys") && t.includes("provider_keys")), FAKES.filter((_, i) => fakeText[i].includes("atlas_keys")));
  check("E the seeded key rows carry a provider (atlas by default)", fakeText.filter((t) => t.includes("function keyRow")).every((t) => /provider: "atlas", name: "Test key"|provider = "atlas"/.test(t)));
  const sql = readFileSync(join(ROOT, "supabase", "phase-bs-provider-keys.sql"), "utf8");
  const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  check("E SQL: the review header, one transaction", sql.startsWith("-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on \"apply\".") && /^begin;$/m.test(code) && /^commit;$/m.test(code));
  check("E SQL: the rename only while atlas_keys is the table", /c\.relkind = 'r'[\s\S]*alter table public\.atlas_keys rename to provider_keys;/.test(code));
  check("E SQL: one active per (user, provider); the old index dropped",
    /create unique index if not exists provider_keys_one_active on public\.provider_keys \(user_id, provider\)\s+where active and deleted_at is null;/.test(code) && /drop index if exists public\.atlas_keys_one_active;/.test(code));
  const listed = /check \(provider in \(([^)]*)\)\)/.exec(code)?.[1].split(",").map((s) => s.trim().replace(/'/g, ""));
  check("E SQL: the provider check lists exactly the registry's ids", eq(listed, [...providers.PROVIDER_IDS]), listed);
  check("E SQL: provider default 'atlas', extra jsonb default '{}'",
    /add column if not exists provider text not null default 'atlas';/.test(code) && /add column if not exists extra jsonb not null default '\{\}'::jsonb;/.test(code));
  check("E SQL: the transitional view (security_invoker, the Atlas rows, check option) for the service role only",
    /create or replace view public\.atlas_keys with \(security_invoker = true\) as[\s\S]*where provider = 'atlas'\s+with cascaded check option;/.test(code) &&
    /revoke all on public\.atlas_keys from public, anon, authenticated;/.test(code) && /grant all on public\.atlas_keys to service_role;/.test(code));
  check("E SQL: RLS on, browsers hold nothing, nothing dropped but the old index",
    /alter table public\.provider_keys enable row level security;/.test(code) && /revoke all on public\.provider_keys from anon, authenticated;/.test(code) &&
    !/drop (table|view|column)/i.test(code) && !/create policy/i.test(code));
}

console.error = origErr;
console.log(fails.length ? `\n${fails.length} FAILED:\n  ${fails.join("\n  ")}\n${pass} passed` : `\n${pass}/${pass} passed`);
process.exit(fails.length ? 1 : 0);
