// MCP slice read golden (opus5-changes/2026-10-02-mcp/read) — offline, free, NO network, NO paid call: the
// database is an in-memory fake (supabase-js's builder, the parts these tools use), the trending feed and the copy
// are fakes, Gemini's analysis is a fixture, and the MCP protocol runs over the SDK's InMemoryTransport.
//   A  the tools' input schemas: every documented example parses, every documented refusal is rejected
//   B  tools/list over the protocol: the 14 read-slice tools, each described, every input field described;
//      a schema refusal comes back as isError (never a throw)
//   C  jobs: jobView / jobSummary on fixture rows (rowToJob underneath), list_jobs' filters, wait_for_job
//   D  write_video_prompt: act's buildWanJob on fixture characters + a mocked analysis → golden prompts 06, 02, 07
//      BYTE FOR BYTE with their upload orders (the same compose `npm run wan:golden` proves), ref_assets picks,
//      the refusals that spend nothing (no face, a foreign clip, another user's clip, 11 pictures, the guard),
//      Gemini's refusal, a length blocker, the deadline
//   E  trending over fakes: todo_for, dropped filters, no signed link leaks, agency down (502 / 504 words), gone,
//      copy (indexes, the expired-link words), mark (done_for / undo_for / status / unsupported / two at once),
//      a profile's library, the mock note
//   E2 (2026-10-12): done_for on every item (our marks ∪ models_done by agency name / name), mark_done / unmark_done
//      (a scraped post, a feed item + the agency mirror, a profile id = the same post, refusals), batch copy
//      (items → a job id at once, the background advance, get_copy_job's progress, a failed item, resume)
//   F  read tools over the protocol: list_characters (every version, has_face; SL1 2026-11-11: each picture's slot + nobg_url,
//      the 18 slots named in its description), list_wardrobe (kinds, folders),
//      trim_clip's refusal before ffmpeg, reconcile on an empty account, presign_upload (the route's rules and key;
//      signing is local — throwaway R2 credentials below, nothing is uploaded)
//   npx tsx scripts/mcp-read-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { GenRow } from "@/lib/jobs";
import { READ_SHAPES, idPrefixRange, jobSummary, jobView, listJobs, registerRead, waitForJob } from "@/lib/mcp/tools/read";
import { TRENDING_SHAPES, registerTrendingWith, type TrendingDeps } from "@/lib/mcp/tools/trending";
import { PROMPT_SHAPES, registerPromptWith, writeVideoPrompt, type PromptDeps } from "@/lib/mcp/tools/prompt";
import { buildWanJob } from "@/lib/mcp/wanJobBuild";
import { McpRefusal, type Guard, type McpCtx } from "@/lib/mcp/types";
import { estWanUsd } from "@/lib/pricing";
import { TrendingSourceError } from "@/lib/trending/errors";
import type { TrendingSource } from "@/lib/trending/source";
import type { CopyJobRow, CopyJobStore } from "@/lib/trending/copyJobs";
import type { MarkRow, MarksStore } from "@/lib/trending/marks";
import type { AccountTypesAnswer, TrendingItem, TrendingPage, TrendingQuery } from "@/lib/trending/types";
import { WanAnalysisError } from "@/lib/wan/analyze";
import { WanMediaError } from "@/lib/wan/media";
import type { WanAnalysis, WanAnalyzeResult, WanBody, WanJob } from "@/lib/wan/types";

type Obj = Record<string, unknown>;
// NO network: any fetch here is a bug in the golden (a fake not passed) — fail loudly instead of reaching out
globalThis.fetch = (async (input: unknown) => {
  throw new Error(`the golden tried the network: ${String(input).slice(0, 80)}`);
}) as typeof fetch;
// presign_upload signs locally: throwaway R2 settings (set before the lazy r2Client is first made; no request is sent)
process.env.R2_ENDPOINT = "https://golden-account.r2.cloudflarestorage.com";
process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "golden-access-key";
process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "golden-secret-key";
delete process.env.CLOUDFLARE_R2_PUBLIC_URL;
delete process.env.R2_BUCKET;
let pass = 0;
let total = 0;
function ok(name: string, cond: boolean, got?: unknown) {
  total++;
  if (cond) pass++;
  else console.log(`  FAIL  ${name}${got === undefined ? "" : `\n        got ${String(JSON.stringify(got)).slice(0, 700)}`}`);
}
const section = (s: string) => console.log(`· ${s}`);
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const textOf = (r: CallToolResult): string => (r.content?.[0] as { text?: string } | undefined)?.text ?? "";
async function refusalOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "";
  } catch (e) {
    return e instanceof Error ? `${e.constructor.name}: ${e.message}` : String(e);
  }
}

// ── the fake database ────────────────────────────────────────────────────────
type Row = Obj;
/** a column, or a JSON path ("params->via->>token") */
function cell(r: Row, col: string): unknown {
  const parts = col.split(/->>?/);
  let v: unknown = r[parts[0]];
  for (const p of parts.slice(1)) v = v && typeof v === "object" ? (v as Obj)[p] : undefined;
  return v;
}
function cmp(a: unknown, b: unknown): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  const x = String(a ?? "");
  const y = String(b ?? "");
  return x < y ? -1 : x > y ? 1 : 0;
}
class FakeDb {
  tables: Record<string, Row[]> = {};
  from(table: string) {
    return new FakeQuery(this, table);
  }
}
class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
  private filters: ((r: Row) => boolean)[] = [];
  private sorts: { col: string; asc: boolean }[] = [];
  private lim = Infinity;
  private lo = 0;
  private hi = Infinity;
  private want: "many" | "maybe" | "single" = "many";
  constructor(
    private db: FakeDb,
    private table: string,
  ) {}
  select() {
    return this;
  }
  eq(c: string, v: unknown) {
    this.filters.push((r) => cell(r, c) === v);
    return this;
  }
  in(c: string, vs: unknown[]) {
    this.filters.push((r) => vs.includes(cell(r, c)));
    return this;
  }
  is(c: string, v: unknown) {
    this.filters.push((r) => (cell(r, c) ?? null) === v);
    return this;
  }
  gte(c: string, v: unknown) {
    this.filters.push((r) => String(cell(r, c)) >= String(v));
    return this;
  }
  // E1: list_jobs' id_prefix range and cursor
  lte(c: string, v: unknown) {
    this.filters.push((r) => String(cell(r, c)) <= String(v));
    return this;
  }
  lt(c: string, v: unknown) {
    this.filters.push((r) => String(cell(r, c)) < String(v));
    return this;
  }
  order(col: string, o?: { ascending?: boolean }) {
    this.sorts.push({ col, asc: o?.ascending !== false });
    return this;
  }
  limit(n: number) {
    this.lim = n;
    return this;
  }
  range(a: number, b: number) {
    this.lo = a;
    this.hi = b;
    return this;
  }
  maybeSingle() {
    this.want = "maybe";
    return this;
  }
  single() {
    this.want = "single";
    return this;
  }
  then<A, B>(okf?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve()
      .then(() => this.run())
      .then(okf, no);
  }
  private run(): { data: unknown; error: unknown } {
    let out = (this.db.tables[this.table] ?? []).filter((r) => this.filters.every((f) => f(r))).map((r) => structuredClone(r));
    if (this.sorts.length) {
      out.sort((a, b) => {
        for (const s of this.sorts) {
          const c = cmp(a[s.col], b[s.col]);
          if (c) return s.asc ? c : -c;
        }
        return 0;
      });
    }
    out = out.slice(this.lo, this.hi + 1).slice(0, this.lim);
    if (this.want === "many") return { data: out, error: null };
    if (this.want === "single" && out.length !== 1) return { data: null, error: { message: `${out.length} rows` } };
    return { data: out[0] ?? null, error: null };
  }
}
const asAdmin = (db: FakeDb) => db as unknown as SupabaseClient;

// ── fixtures ─────────────────────────────────────────────────────────────────
const S = "https://storage.realstagram.ai";
const U = "11111111-1111-4111-8111-111111111111";
const OTHER = "99999999-9999-4999-8999-999999999999";
const T = "22222222-2222-4222-8222-222222222222";
const ARIA = "aaaaaaaa-0000-4000-8000-000000000001";
const BEA = "aaaaaaaa-0000-4000-8000-000000000002";
const CLEO = "aaaaaaaa-0000-4000-8000-000000000003";
const FOREIGN_CHAR = "aaaaaaaa-0000-4000-8000-000000000009";
const FACE1 = "cccccccc-0000-4000-8000-000000000001";
const FACE2 = "cccccccc-0000-4000-8000-000000000002";
const OUTFIT = "bbbbbbbb-0000-4000-8000-000000000001";
const BG = "bbbbbbbb-0000-4000-8000-000000000002";
const MISC_CAR = "bbbbbbbb-0000-4000-8000-000000000003";
const MISC_BAG = "bbbbbbbb-0000-4000-8000-000000000004";
const CLIP = `${S}/uploads/${U}/trending/x/0.mp4`;
const pic = (who: string, n: string) => `${S}/characters/${U}/${who}/refs/${n}.jpg`;
const wpic = (kind: string, n: string) => `${S}/wardrobe/${U}/${kind}/${n}.jpg`;

const character = (id: string, name: string, at: string, over: Obj = {}): Row => ({
  id, user_id: U, name, gender: "woman", template_id: null, notes: "", extra: "", settings: {}, default_outfit_id: null,
  avatar_url: null, created_at: at, updated_at: at, ...over,
});
const asset = (id: string, cid: string, role: string, url: string, isDefault: boolean, sort: number, userId = U): Row => ({
  id, character_id: cid, user_id: userId, role, url, name: null, width: 1024, height: 1536, is_default: isDefault, sort, created_at: `2026-09-0${sort + 1}T00:00:00Z`,
});
const ward = (id: string, kind: string, folder: string, url: string, name: string, userId = U): Row => ({
  id, user_id: userId, kind, folder, url, name, width: 1024, height: 1024, sort: 0, created_at: "2026-09-10T00:00:00Z",
});

function seedLibrary(db: FakeDb) {
  db.tables.characters = [
    character(ARIA, "Aria", "2026-09-03T00:00:00Z", { default_outfit_id: OUTFIT }),
    character(BEA, "Bea", "2026-09-02T00:00:00Z"),
    character(CLEO, "Cleo", "2026-09-01T00:00:00Z"),
    { ...character(FOREIGN_CHAR, "Zed", "2026-09-04T00:00:00Z"), user_id: OTHER },
  ];
  db.tables.character_assets = [
    asset(FACE1, ARIA, "face", pic(ARIA, "face1"), true, 0),
    asset(FACE2, ARIA, "face", pic(ARIA, "face2"), false, 1),
    asset("cccccccc-0000-4000-8000-000000000003", ARIA, "body", pic(ARIA, "body"), true, 0),
    asset("cccccccc-0000-4000-8000-000000000004", ARIA, "expressions", pic(ARIA, "expr"), true, 0),
    asset("cccccccc-0000-4000-8000-000000000005", BEA, "face", pic(BEA, "face"), true, 0),
    asset("cccccccc-0000-4000-8000-000000000006", BEA, "body", pic(BEA, "body"), true, 0),
    asset("cccccccc-0000-4000-8000-000000000007", CLEO, "body", pic(CLEO, "body"), true, 0),
    asset("cccccccc-0000-4000-8000-000000000009", FOREIGN_CHAR, "face", `${S}/characters/${OTHER}/z/f.jpg`, true, 0, OTHER),
  ];
  db.tables.wardrobe_items = [
    // E3: the Library's paths since phase-ap (the kinds are the top folders)
    ward(OUTFIT, "outfit", "outfits/gym", wpic("outfit", "dress"), "gym set"),
    ward(BG, "background", "backgrounds/beach", wpic("background", "beach"), "beach"),
    ward(MISC_CAR, "misc", "props/cars", wpic("misc", "porsche"), "porsche"),
    ward(MISC_BAG, "misc", "props/bags/black", wpic("misc", "bag"), "black bag"),
    ward("bbbbbbbb-0000-4000-8000-000000000009", "outfit", "", `${S}/wardrobe/${OTHER}/outfit/x.jpg`, "not yours", OTHER),
  ];
}

const spies = { analyze: 0, spend: 0, deadline: 0 };
let guardSays = "";
const guard: Guard = {
  async assertCanSpend() {
    spies.spend++;
    if (guardSays) throw new McpRefusal(guardSays);
  },
  async assertSlot() {},
  stamp: () => ({ via: { token: T, tokenName: "golden", at: new Date().toISOString() } }),
  async budget() {
    return { capUsd: 2, spentTodayUsd: 0, inFlight: 0, maxInFlight: 1, paused: false };
  },
};
const ctxOf = (db: FakeDb, deadlineMs?: number): McpCtx => ({
  userId: U, tokenId: T, tokenName: "golden", admin: asAdmin(db), guard, ...(deadlineMs ? { deadlineMs } : {}),
});

// the analysis fixtures, from the golden cases (src/lib/wan/golden/cases.json)
const GOLD = fileURLToPath(new URL("../src/lib/wan/golden/", import.meta.url));
const cases = JSON.parse(readFileSync(GOLD + "cases.json", "utf8")) as { name: string; job: WanJob }[];
const expected = JSON.parse(readFileSync(GOLD + "expected_uploads.json", "utf8")) as Record<string, { token: string; role: string; subject: number | null }[]>;
const caseOf = (prefix: string) => cases.find((c) => c.name.startsWith(prefix))!;
const golden = (prefix: string) => readFileSync(`${GOLD}${caseOf(prefix).name}.txt`, "utf8");
function analysisOf(a: Partial<WanAnalysis>, bodies: WanBody[] = []): WanAnalyzeResult {
  return {
    model: "google/gemini-3.8-flash",
    usd: 0.0091,
    analysis: { people: [{ id: "p1", description: "a woman", on_screen: "throughout" }], assignments: [], keep: [], notes: [], changes: [], description: "", problems: [], ...a },
    bodies,
    checks: [],
  };
}
const fromCase = (prefix: string, bodies: WanBody[] = []): WanAnalyzeResult => {
  const j = caseOf(prefix).job;
  const c = j.characters[0];
  return analysisOf(
    {
      assignments: c.target ? [{ label: "Subject 1", person: "p1", target: c.target }] : [],
      keep: j.keep ?? [], notes: j.notes ?? [], changes: j.changes ?? [], description: j.description ?? "",
    },
    bodies,
  );
};
const BIG: WanBody = { label: "Subject 1", bust: "massive", waist: "thin", hips: "wide", butt: "huge" };

let nextAnalysis: () => Promise<{ result: WanAnalyzeResult; seconds: number }> = async () => ({ result: fromCase("06", [BIG]), seconds: 9.4 });
/** PK1: the key the analysis was handed */
let analyzedWith = "";
const promptDeps: PromptDeps = {
  build: buildWanJob,
  analyze: async (_job, deadline, key) => {
    spies.analyze++;
    spies.deadline = deadline;
    analyzedWith = key;
    return nextAnalysis();
  },
};
const resetSpies = () => Object.assign(spies, { analyze: 0, spend: 0, deadline: 0 });

// ── A. the schemas ───────────────────────────────────────────────────────────
section("A schemas: documented examples parse, documented refusals are rejected");
{
  const SH: Record<string, Obj> = { ...READ_SHAPES, ...TRENDING_SHAPES, ...PROMPT_SHAPES };
  const parses = (tool: string, v: unknown) => z.object(SH[tool] as z.ZodRawShape).safeParse(v).success;
  const goodOnes: [string, unknown][] = [
    ["list_characters", {}],
    ["list_wardrobe", {}],
    ["list_wardrobe", { kind: "misc", folder: "anna/dresses" }],
    ["list_wardrobe", { kind: "all" }],
    ["get_job", { id: T }],
    ["list_jobs", {}],
    ["list_jobs", { status: "running", mode: "video", since: "2026-10-02T00:00:00Z", limit: 20, character_id: ARIA, include_cleared: true, only_this_token: true }],
    ["wait_for_job", { id: T, timeout_seconds: 30 }],
    ["wait_for_job", { id: T }],
    ["trim_clip", { url: CLIP }],
    ["trim_clip", { url: CLIP, start: 3.5, seconds: 14 }],
    ["reconcile", {}],
    ["list_trending", { todo_for: "Elena", type: "reel", limit: 20 }],
    ["list_trending", { country: "US", status: "all", since: "2026-10-01T00:00:00Z", model: "Adam - VA WORK" }],
    ["get_trending_item", { id: "-1004285810078:3095" }],
    ["get_trending_item", { id: "profile:instagram:DAbc123" }],
    ["list_profiles", {}],
    ["list_profile_library", { handle: "@anna.fit" }],
    ["list_profile_library", { handle: "anna.fit", kind: "posts", network: "tiktok", todo_for: "Elena", limit: 50 }],
    ["copy_trending_media", { id: "-1004285810078:3095", media: "all" }],
    ["copy_trending_media", { id: "profile:instagram:DAbc123", media: [0, 2] }],
    ["copy_trending_media", { id: "-1004285810078:3095" }],
    ["mark_trending", { id: "-1004285810078:3095", done_for: "Elena" }],
    ["mark_trending", { id: "-1004285810078:3095", status: "done" }],
    ["mark_trending", { id: "-1004285810078:3095", models_done: ["Elena", "Aria"] }],
    ["write_video_prompt", { clip_url: CLIP, character_id: ARIA }],
    ["write_video_prompt", {
      clip_url: CLIP, character_id: ARIA, outfit_id: null, background_id: BG, misc: [{ url: wpic("misc", "porsche"), label: "the red Porsche" }],
      notes: "she lifts the coffee cup with her left hand; keep the neon sign", extra: "soft natural daylight", ref_assets: { face: FACE2 },
      resolution: "480p", duration: "auto", ratio: "9:16", audio: false,
    }],
    ["write_video_prompt", { clip_url: CLIP, character_id: ARIA, duration: 8, resolution: "720p" }],
    ["presign_upload", { filename: "gym-clip.mp4", content_type: "video/mp4", size_bytes: 48_000_000 }],
    ["presign_upload", { filename: "car.jpg", content_type: "image/jpeg", size_bytes: 900_000, scope: { kind: "misc" } }],
    ["presign_upload", { filename: "face.png", content_type: "image/png", size_bytes: 900_000, scope: { kind: "refs", character_id: ARIA } }],
    ["presign_upload", { filename: "x.mov", content_type: "video/quicktime", size_bytes: 1, scope: "uploads" }],
  ];
  for (const [tool, v] of goodOnes) ok(`A ${tool} parses ${JSON.stringify(v).slice(0, 80)}`, parses(tool, v));
  const badOnes: [string, unknown, string][] = [
    ["list_wardrobe", { kind: "shoes" }, "unknown kind"],
    ["get_job", { id: "42" }, "not a UUID"],
    ["get_job", {}, "no id"],
    ["list_jobs", { limit: 0 }, "limit 0"],
    ["list_jobs", { limit: 101 }, "limit 101"],
    ["list_jobs", { since: "yesterday" }, "since not ISO"],
    ["list_jobs", { status: "pending" }, "a DB status word"],
    ["wait_for_job", { id: T, timeout_seconds: 51 }, "timeout 51"],
    ["wait_for_job", { id: T, timeout_seconds: 0 }, "timeout 0"],
    ["trim_clip", { url: CLIP, seconds: 31 }, "seconds 31"],
    ["trim_clip", { url: CLIP, seconds: 0.5 }, "seconds 0.5"],
    ["trim_clip", { url: CLIP, start: -1 }, "start -1"],
    ["trim_clip", {}, "no url"],
    ["list_trending", { limit: 101 }, "limit 101"],
    ["list_trending", { country: "USA" }, "a 3-letter country"],
    ["list_trending", { type: "story" }, "unknown type"],
    ["get_trending_item", { id: "a/b" }, "a slash in the id"],
    ["get_trending_item", { id: "..." }, "dots only"],
    ["list_profile_library", { handle: "anna", kind: "stories" }, "unknown library"],
    ["copy_trending_media", { id: "x1", media: [] }, "media []"],
    ["copy_trending_media", { id: "x1", media: Array.from({ length: 21 }, (_, i) => i) }, "21 files"],
    ["copy_trending_media", { id: "x1", media: "some" }, "media \"some\""],
    ["copy_trending_media", { id: "x1", media: [-1] }, "a negative index"],
    ["copy_trending_media", { id: "x1", media: [1.5] }, "a fractional index"],
    ["mark_trending", { id: "x1", done_for: "" }, "an empty model"],
    ["mark_trending", { id: "x1", done_for: "x".repeat(41) }, "a 41-character model"],
    ["mark_trending", { id: "x1", models_done: Array.from({ length: 21 }, (_, i) => `m${i}`) }, "21 names"],
    ["mark_trending", { id: "x1", status: "retired" }, "unknown status"],
    ["write_video_prompt", { character_id: ARIA }, "no clip_url"],
    ["write_video_prompt", { clip_url: CLIP, character_id: ARIA, duration: 1 }, "duration 1"],
    ["write_video_prompt", { clip_url: CLIP, character_id: ARIA, duration: 31 }, "duration 31"],
    ["write_video_prompt", { clip_url: CLIP, character_id: ARIA, duration: "long" }, "duration \"long\""],
    ["write_video_prompt", { clip_url: CLIP, character_id: ARIA, resolution: "4k" }, "resolution 4k"],
    ["write_video_prompt", { clip_url: CLIP, character_id: ARIA, misc: [{ url: CLIP }] }, "misc without a label"],
    ["presign_upload", { filename: "a.pdf", content_type: "application/pdf", size_bytes: 10 }, "a PDF"],
    ["presign_upload", { filename: "a.mp4", content_type: "video/mp4", size_bytes: 0 }, "0 bytes"],
    ["presign_upload", { filename: "a.mp4", content_type: "video/mp4", size_bytes: 500 * 1024 * 1024 + 1 }, "over 500 MB"],
    ["presign_upload", { filename: "a.mp4", content_type: "video/mp4", size_bytes: 10.5 }, "a fractional size"],
    ["presign_upload", { filename: "a.jpg", content_type: "image/jpeg", size_bytes: 10, scope: { kind: "refs" } }, "refs without a character"],
    ["presign_upload", { filename: "a.jpg", content_type: "image/jpeg", size_bytes: 10, scope: { kind: "outfits" } }, "an unknown scope"],
    ["presign_upload", { filename: "a.jpg", content_type: "image/jpeg", size_bytes: 10, scope: "characters" }, "a scope string other than uploads"],
    ["presign_upload", { filename: "", content_type: "image/jpeg", size_bytes: 10 }, "no filename"],
  ];
  for (const [tool, v, why] of badOnes) ok(`A ${tool} rejects ${why}`, !parses(tool, v));
}

// ── B. tools/list over the protocol ──────────────────────────────────────────
const db = new FakeDb();
seedLibrary(db);
// PK1 (2026-10-30): write_video_prompt's analysis runs on the owner's own OpenRouter key — one stored the store's way
process.env.ATLAS_KEY_SECRET ??= "mcp-read-golden-throwaway-secret";
function orKeyRow(userId: string, plain: string): Row {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.ATLAS_KEY_SECRET!).digest(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return { id: "45454545-4545-4545-8545-454545454545", user_id: userId, provider: "openrouter", name: "LLM key", key_last4: plain.slice(-4), active: true,
    created_at: "2026-09-01T00:00:00Z", deleted_at: null, key_ciphertext: `v1:${Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64")}` };
}
db.tables.provider_keys = [orKeyRow(U, "sk-or-golden-read-5678")];
const items: Record<string, TrendingItem> = {};
const calls: { list: TrendingQuery[]; setModelsDone: [string, string[]][]; setStatus: [string, string][]; copy: number } = { list: [], setModelsDone: [], setStatus: [], copy: 0 };
let feedDown: TrendingSourceError | null = null;
let patchAnswer: "ok" | "unsupported" = "ok";
let feedDownOnPatch = false;
let sourceKind: "agency" | "mock" = "agency";
let copyFails: TrendingSourceError | null = null;
const item = (id: string, over: Partial<TrendingItem> = {}): TrendingItem => ({
  id, type: "reel", network: "instagram", country: "US", status: "todo", author_handle: "@anna", original_url: "https://www.instagram.com/reel/x/",
  caption: "gym day", tags: ["gym"], model: { id: "Elena", name: "Elena" }, models: ["Elena"], models_done: [], added_by: { id: "adam", name: "adam" },
  created_at: "2026-10-01T10:00:00Z", updated_at: "2026-10-01T10:00:00Z",
  media: [{ kind: "video", url: "https://cdn.agency.example/signed/x.mp4?sig=SECRET", poster_url: "https://cdn.agency.example/p.jpg?sig=SECRET", width: 0, height: 0, duration_seconds: 12.5, bytes: null, content_type: "video/mp4" }],
  ...over,
});
const fakeSource = (): TrendingSource => {
  const down = () => {
    if (feedDown) throw feedDown;
  };
  const page = (list: TrendingItem[]): TrendingPage => ({ items: list, next_cursor: "c2", total: 120 });
  return {
    kind: sourceKind,
    async list(q) {
      down();
      calls.list.push(q);
      return page(Object.values(items).filter((i) => !i.profile));
    },
    async meta() {
      metaCalls++;
      // E4: the agency's model names (a repeat in another case is one name)
      return { countries: [], networks: [], tags: [], models: [{ id: "Valentine", name: "Valentine" }, { id: "Aria", name: "Aria" }, { id: "aria", name: "aria" }], added_by: [] };
    },
    async get(id) {
      down();
      return items[id] ?? null;
    },
    async getMany(ids) {
      return new Map(ids.filter((i) => items[i]).map((i) => [i, items[i]]));
    },
    async profiles() {
      down();
      return [{ handle: "anna.fit", name: "Anna", avatar_url: null, network: "instagram", country: "US", reel_count: 2, post_count: 1, last_check_at: null, status: "ready", expected_count: null }];
    },
    async profileReels(handle) {
      down();
      if (handle !== "anna.fit") return null;
      return { ...page(Object.values(items).filter((i) => i.profile && i.type === "reel")), profile: { handle, network: "instagram", country: "US" } };
    },
    async profilePosts(handle) {
      down();
      if (handle !== "anna.fit") return null;
      return { ...page(Object.values(items).filter((i) => i.profile && i.type === "carousel")), profile: { handle, network: "instagram", country: "US" } };
    },
    async setStatus(id, status) {
      down();
      calls.setStatus.push([id, status]);
      return patchAnswer;
    },
    async setModelsDone(id, names) {
      down();
      if (feedDownOnPatch) throw new TrendingSourceError("The agency refused the done-by list (HTTP 422).", 400);
      calls.setModelsDone.push([id, names]);
      return patchAnswer;
    },
  };
};
/** AT1: the account types the fake answers (two US, one FR; a removed account; a not_followed one) */
const AT_US0 = "aaaaaaaa-0000-4000-8000-000000000001";
const AT_US1 = "aaaaaaaa-0000-4000-8000-000000000002";
const AT_FR0 = "aaaaaaaa-0000-4000-8000-000000000003";
const atProfile = (handle: string, status: string, over: Obj = {}) => ({ handle, network: "instagram", status, in_notion: true, added_at: "2026-10-16T01:00:01.263Z", name: handle, avatar_url: null, reel_count: 120, post_count: 30, ...over });
const accountTypesFake: AccountTypesAnswer = {
  source: "agency",
  as_of: "2026-10-16T07:40:00.000Z",
  account_types: [
    { id: AT_US0, name: "viral seedance reels", country: "US", position: 0, models: ["Aria", "Elena", "Katzu"], notion_url: "https://www.notion.so/x", profiles: [atProfile("aiko.afterparty", "ready"), atProfile("nora.night", "downloading", { in_notion: false, reel_count: 5, post_count: 0 })], links: ["https://www.instagram.com/reel/A/"], created_at: "2026-10-16T01:00:01.263Z", updated_at: "2026-10-16T02:00:01.384Z" },
    { id: AT_US1, name: "Biker girl", country: "US", position: 1, models: ["Valentine"], notion_url: null, profiles: [atProfile("moto.mia", "not_followed", { reel_count: 0, post_count: 0 })], links: [], created_at: null, updated_at: null },
    { id: AT_FR0, name: "fille d'à côté", country: "FR", position: 0, models: ["elena"], notion_url: null, profiles: [], links: [], created_at: null, updated_at: null },
  ],
} as AccountTypesAnswer;
const trendingDeps: TrendingDeps = {
  accountTypes: async () => accountTypesFake,
  source: () => fakeSource(),
  copy: async (_userId, it, which) => {
    calls.copy++;
    if (copyFails) throw copyFails;
    const idx = which === "all" ? it.media.map((_, i) => i) : [...new Set(which)].filter((n) => n < it.media.length);
    return idx.map((n) => ({ id: it.id, url: `${S}/uploads/${U}/trending/${it.id.replace(/[^A-Za-z0-9_-]/g, "_")}/${n}.${it.media[n].kind === "video" ? "mp4" : "jpg"}`, kind: it.media[n].kind, width: 1080, height: 1920, seconds: it.media[n].duration_seconds, name: `anna-${n + 1}`, bytes: 1234 }));
  },
};

// E2: the done marks and the copy batches in memory (the read golden's fake db has no writes)
const marksRows: MarkRow[] = [];
let agencyNames: Record<string, string[]> = {};
let metaCalls = 0;
const fakeMarks = (): MarksStore => ({
  async read(userId, keys) {
    return marksRows.filter((m) => m.user_id === userId && keys.includes(m.source_key)).map((m) => ({ ...m }));
  },
  async upsert(row) {
    const had = marksRows.find((m) => m.user_id === row.user_id && m.source_key === row.source_key && m.character_id === row.character_id);
    if (had) {
      Object.assign(had, { run_id: row.run_id, marked_at: "2026-10-12T10:00:01Z" });
      return { ...had };
    }
    const made = { ...row, marked_at: "2026-10-12T10:00:00Z" };
    marksRows.push(made);
    return { ...made };
  },
  async remove(userId, key, characterId) {
    const i = marksRows.findIndex((m) => m.user_id === userId && m.source_key === key && m.character_id === characterId);
    if (i < 0) return false;
    marksRows.splice(i, 1);
    return true;
  },
  async characters(userId) {
    // agencyNames empty = the column not there yet (null → the name stands in); set = the column there for everyone
    const there = Object.keys(agencyNames).length > 0;
    return (db.tables.characters ?? []).filter((c) => c.user_id === userId).map((c) => ({ id: String(c.id), name: String(c.name), agency_names: there ? (agencyNames[String(c.id)] ?? []) : null }));
  },
  async ownsRun(userId, id) {
    return (db.tables.generations ?? []).some((g) => g.id === id && g.user_id === userId);
  },
});
const jobsRows: CopyJobRow[] = [];
const queued: (() => Promise<unknown>)[] = [];
const fakeJobs = (): CopyJobStore => ({
  async insert(userId, its) {
    const t = "2026-10-12T10:00:00.000Z";
    const row: CopyJobRow = { id: `eeeeeeee-0000-4000-8000-00000000000${jobsRows.length + 1}`, user_id: userId, status: "queued", items: its, results: [], total: its.length,
      done_count: 0, failed_count: 0, files_count: 0, lease_token: null, claimed_until: null, next_wake_at: t, created_at: t, updated_at: t, finished_at: null };
    jobsRows.push(row);
    return structuredClone(row);
  },
  async get(userId, id) {
    const r = jobsRows.find((j) => j.id === id && j.user_id === userId);
    return r ? structuredClone(r) : null;
  },
  async claim(userId, id, token, untilIso, nowIso) {
    const r = jobsRows.find((j) => j.id === id && j.user_id === userId && (j.status === "queued" || j.status === "running") && (!j.claimed_until || j.claimed_until < nowIso));
    if (!r) return null;
    Object.assign(r, { lease_token: token, claimed_until: untilIso, status: "running" });
    return structuredClone(r);
  },
  async save(id, token, patch) {
    const r = jobsRows.find((j) => j.id === id && j.lease_token === token);
    if (!r) return false;
    Object.assign(r, structuredClone(patch));
    return true;
  },
  async due(nowIso, limit) {
    return jobsRows.filter((j) => (j.status === "queued" || j.status === "running") && (j.next_wake_at ?? "") <= nowIso && (!j.claimed_until || j.claimed_until < nowIso)).slice(0, limit).map((j) => ({ id: j.id, user_id: j.user_id }));
  },
});
// TM1: the factory's second argument ({ by } — the token's person) is recorded (the TM1 section at the end pins it)
const marksTeams: { by?: string | null }[] = [];
trendingDeps.marks = (_admin, team) => (marksTeams.push(team ?? {}), fakeMarks());
trendingDeps.copyJobs = () => fakeJobs();
trendingDeps.background = (work) => void queued.push(work);
const drain = async () => {
  while (queued.length) await queued.shift()!();
};

async function connect(ctx: McpCtx) {
  const server = new McpServer({ name: "realstagram-golden", version: "0" });
  registerRead(server, ctx);
  registerTrendingWith(server, ctx, trendingDeps);
  registerPromptWith(server, ctx, promptDeps);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "golden", version: "0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: Obj = {}) => (await client.callTool({ name, arguments: args })) as CallToolResult;
  return { client, call, close: () => client.close() };
}
const DEADLINE = Date.now() + 280_000;
const mcp = await connect(ctxOf(db, DEADLINE));

section("B tools/list over the protocol");
{
  const { tools } = await mcp.client.listTools();
  const names = tools.map((t) => t.name).sort();
  const want = [
    "copy_trending_media", "get_copy_job", "get_job", "get_trending_item", "list_characters", "list_jobs", "list_profile_library", "list_profiles",
    "list_trending", "list_wardrobe", "mark_done", "mark_trending", "presign_upload", "reconcile", "trim_clip", "unmark_done", "wait_for_job", "write_video_prompt",
    "list_agency_names", "list_account_types",
  ].sort();
  ok("B the 20 read-slice tools (E2: + mark_done, unmark_done, get_copy_job; E4: + list_agency_names; AT1: + list_account_types), no more", eq(names, want), names);
  // 2026-10-06 (docs/MODELS.md §3 E — Daniel: "don't mention Atlas anywhere"): no title / description / input description
  const named = tools.flatMap((t) => [t.title ?? "", t.description ?? "", ...Object.values((t.inputSchema.properties ?? {}) as Record<string, { description?: string }>).map((p) => p.description ?? "")])
    .filter((w) => /atlas/i.test(w));
  ok("B no title or description names the provider", named.length === 0, named);
  for (const t of tools) {
    ok(`B ${t.name} has a description`, (t.description ?? "").length > 60, t.description);
    const props = (t.inputSchema.properties ?? {}) as Record<string, { description?: string }>;
    const bare = Object.entries(props).filter(([, p]) => !(p.description ?? "").trim()).map(([k]) => k);
    ok(`B ${t.name}: every input field described`, bare.length === 0, bare);
  }
  const bad = await mcp.call("list_jobs", { limit: 0 });
  ok("B a schema refusal is an isError answer (not a throw)", bad.isError === true && /Input validation error/.test(textOf(bad)), textOf(bad));
}

// ── C. jobs ──────────────────────────────────────────────────────────────────
section("C jobs: jobView / jobSummary (rowToJob), list_jobs, wait_for_job");
const gen = (id: string, over: Obj): Row => ({
  id, user_id: U, provider_job_id: null, status: "completed", prompt: null, mode: "video", model: "wan3", params: {}, image_urls: null,
  error: null, created_at: "2026-10-02T10:00:00Z", completed_at: null, character_id: null, archived_at: null, dismissed_at: null, ...over,
});
const G_WAN = "dddddddd-0000-4000-8000-000000000001";
const G_SWAP = "dddddddd-0000-4000-8000-000000000002";
const G_UP = "dddddddd-0000-4000-8000-000000000003";
const G_FAIL = "dddddddd-0000-4000-8000-000000000004";
const G_ARCH = "dddddddd-0000-4000-8000-000000000005";
const G_OTHER = "dddddddd-0000-4000-8000-000000000006";
const VIA = { token: T, tokenName: "golden", at: "2026-10-02T09:59:00Z" };
const wanRow = gen(G_WAN, {
  provider_job_id: "atlas:p1", prompt: "[video] Aria · 480p · 9 s", character_id: ARIA, completed_at: "2026-10-02T10:04:00Z", created_at: "2026-10-02T10:00:00Z",
  image_urls: [`${S}/characters/${U}/${ARIA}/videos/${G_WAN}/output_0.mp4`],
  params: { wan: true, prompt: "THE SHIPPED PROMPT\n", settings: { resolution: "480p", duration: 9, ratio: "adaptive", audio: true, enable_thinking: false }, atlasUsd: 0.36, analysisUsd: 0.0091, settledBy: "webhook", settledAt: "2026-10-02T10:04:00Z", via: VIA, characterId: ARIA, width: 480, height: 854 },
});
const swapRow = gen(G_SWAP, {
  mode: "swap", model: "qwen21-bfs", provider_job_id: "ep:job", prompt: "Replace the woman with the character.", created_at: "2026-10-02T09:00:00Z", character_id: BEA,
  image_urls: [`${S}/x/output_0.png`, `${S}/x/output_1.png`, `${S}/x/raw_0.png`, `${S}/x/raw_1.png`],
  params: { swap: { steps: 80, batch: 2, seed: 7, lutStrength: 0.6 }, promptMeta: { usd: 0.002 }, settledBy: "poll" },
});
const upRow = gen(G_UP, {
  mode: "upscale", model: "byteplus", status: "processing", created_at: "2026-10-02T11:00:00Z",
  params: { upscale: { engine: "byteplus", resolution: "1080p", fps: 60, sourceId: G_WAN, sourceUrl: wanRow.image_urls ? (wanRow.image_urls as string[])[0] : "", sourceSeconds: 9, usdPerSecond: 0.003 }, atlasUsd: 0.027 },
});
const failRow = gen(G_FAIL, { status: "failed", error: "Atlas refused the job: the clip is too dark.", created_at: "2026-10-02T08:00:00Z", dismissed_at: "2026-10-02T08:30:00Z", params: { wan: true, settledBy: "reconcile" } });
const archRow = gen(G_ARCH, { created_at: "2026-10-02T12:00:00Z", archived_at: "2026-10-02T12:30:00Z" });
const otherRow = { ...gen(G_OTHER, { created_at: "2026-10-02T13:00:00Z" }), user_id: OTHER };
db.tables.generations = [wanRow, swapRow, upRow, failRow, archRow, otherRow];
{
  const w = jobView(wanRow as unknown as GenRow);
  ok("C wan: status done, kind video, the mp4", w.status === "done" && w.done === true && w.kind === "video" && eq(w.output_urls, wanRow.image_urls), w);
  ok("C wan: the shipped prompt (params.prompt), the label apart", w.prompt === "THE SHIPPED PROMPT\n" && w.label === "[video] Aria · 480p · 9 s", w);
  ok("C wan: settings, cost, settled_by, via", eq(w.settings, (wanRow.params as Obj).settings) && eq(w.cost, { key_usd: 0.36, analysis_usd: 0.0091, swap_usd: null, prompt_usd: null }) && w.settled_by === "webhook" && eq(w.via, VIA), w);
  ok("C wan: the whole Job (rowToJob) rides along", (w.job as Obj).dbId === G_WAN && (w.job as Obj).status === "done");
  const s = jobView(swapRow as unknown as GenRow);
  ok("C swap: the GRADED images as output_urls, raw apart", eq(s.output_urls, [`${S}/x/output_0.png`, `${S}/x/output_1.png`]) && eq(s.raw_urls, [`${S}/x/raw_0.png`, `${S}/x/raw_1.png`]), s);
  ok("C swap: kind image, its prompt column, steps × batch cost", s.kind === "image" && s.prompt === "Replace the woman with the character." && eq(s.cost, { key_usd: null, analysis_usd: null, swap_usd: 0.128, prompt_usd: 0.002 }), s);
  ok("C swap: settings", eq(s.settings, { steps: 80, batch: 2, seed: 7, lut_strength: 0.6, megapixels: null, task: null, outfit_id: null }), s.settings);
  const u = jobView(upRow as unknown as GenRow);
  ok("C upscale: running, kind video, no output yet, its settings", u.status === "running" && u.done === false && u.kind === "video" && eq(u.output_urls, []) && (u.settings as Obj).resolution === "1080p", u);
  const f = jobView(failRow as unknown as GenRow);
  ok("C failed: status failed with the error", f.status === "failed" && f.error === "Atlas refused the job: the clip is too dark." && f.settled_by === "reconcile", f);
  const sum = jobSummary(wanRow as unknown as GenRow);
  ok("C jobSummary: no prompt, no Job", !("prompt" in sum) && !("job" in sum) && sum.status === "done", Object.keys(sum));

  const ctx = ctxOf(db);
  const ids = async (args: Parameters<typeof listJobs>[1]) => ((await listJobs(ctx, args)).jobs as Obj[]).map((j) => j.id);
  ok("C list_jobs: the feed (no archived, no cleared, not another user's), newest first", eq(await ids({}), [G_UP, G_WAN, G_SWAP]), await ids({}));
  ok("C list_jobs: running", eq(await ids({ status: "running" }), [G_UP]));
  ok("C list_jobs: include_cleared", eq(await ids({ include_cleared: true }), [G_UP, G_WAN, G_SWAP, G_FAIL]));
  ok("C list_jobs: failed + include_cleared", eq(await ids({ status: "failed", include_cleared: true }), [G_FAIL]));
  ok("C list_jobs: only_this_token", eq(await ids({ only_this_token: true }), [G_WAN]));
  ok("C list_jobs: mode swap", eq(await ids({ mode: "swap" }), [G_SWAP]));
  ok("C list_jobs: since", eq(await ids({ since: "2026-10-02T09:30:00Z" }), [G_UP, G_WAN]));
  ok("C list_jobs: character_id", eq(await ids({ character_id: BEA }), [G_SWAP]));
  ok("C list_jobs: limit", eq(await ids({ limit: 1 }), [G_UP]));
  // E1 (2026-10-12): any job can be found — by the start of its id, and past a page with the cursor
  ok("C (E1) idPrefixRange: 4–32 hex digits (dashes allowed, any case) → the uuid range the prefix covers; else null",
    eq(idPrefixRange("4f3a"), { from: "4f3a0000-0000-0000-0000-000000000000", to: "4f3affff-ffff-ffff-ffff-ffffffffffff" }) &&
      eq(idPrefixRange("DDDDDDDD-0000-4"), { from: "dddddddd-0000-4000-0000-000000000000", to: "dddddddd-0000-4fff-ffff-ffffffffffff" }) &&
      idPrefixRange("abc") === null && idPrefixRange("4f3g") === null && idPrefixRange("a".repeat(33)) === null && eq(idPrefixRange(G_SWAP), { from: G_SWAP, to: G_SWAP }));
  ok("C (E1) list_jobs id_prefix: the jobs whose id starts with it (the feed's other filters still apply)",
    eq(await ids({ id_prefix: "dddd" }), [G_UP, G_WAN, G_SWAP]) && eq(await ids({ id_prefix: G_SWAP.toUpperCase() }), [G_SWAP]) &&
      eq(await ids({ id_prefix: "dddddddd-0000-4000-8000-00000000000" }), [G_UP, G_WAN, G_SWAP]) && eq(await ids({ id_prefix: "eeee" }), []));
  const tooShort = await listJobs(ctx, { id_prefix: "ddd" }).then(() => null, (e: unknown) => (e instanceof Error ? e.message : String(e)));
  ok("C (E1) list_jobs id_prefix too short → refused in words", /^id_prefix is 4–32 hex digits/.test(tooShort ?? ""), tooShort);
  {
    const p1 = await listJobs(ctx, { limit: 1 });
    const p2 = await listJobs(ctx, { limit: 1, cursor: p1.next_cursor as string });
    const p3 = await listJobs(ctx, { limit: 1, cursor: p2.next_cursor as string });
    const p4 = await listJobs(ctx, { limit: 1, cursor: p3.next_cursor as string });
    const all = await listJobs(ctx, {});
    ok("C (E1) list_jobs cursor: a full page answers next_cursor (its last job's created_at); the next page starts after it; a short page has none",
      p1.next_cursor === upRow.created_at && eq([p1, p2, p3].map((p) => (p.jobs as Obj[])[0]?.id), [G_UP, G_WAN, G_SWAP]) && (p4.jobs as Obj[]).length === 0 &&
        !("next_cursor" in p4) && !("next_cursor" in all), { p1: p1.next_cursor, p2: p2.next_cursor, p3: p3.next_cursor, p4 });
  }
  {
    const REFS = { face: { assetId: "a1", url: `${S}/characters/${U}/${ARIA}/refs/face.jpg` }, outfit: { id: "o1", name: "red dress", url: `${S}/wardrobe/${U}/outfit/o1.jpg` } };
    const withRefs = jobView(gen("dddddddd-0000-4000-8000-000000000009", { params: { wan: true, references: REFS } }) as unknown as GenRow);
    ok("C (E1) get_job: references = params.references (the character pictures the job was sent with); a row without them → null",
      eq(withRefs.references, REFS) && jobView(wanRow as unknown as GenRow).references === null && jobSummary(swapRow as unknown as GenRow).references === null, withRefs.references);
  }

  const got = await mcp.call("get_job", { id: G_SWAP });
  ok("C get_job over the protocol", !got.isError && (got.structuredContent as Obj).id === G_SWAP && JSON.parse(textOf(got)).id === G_SWAP, textOf(got).slice(0, 200));
  const none = await mcp.call("get_job", { id: G_OTHER });
  ok("C get_job: another user's row = not found", none.isError === true && textOf(none) === "No job with that id in your account.", textOf(none));

  // wait_for_job: a fake reconcile; the row flips (the "webhook") after ~60 ms
  const wdb = new FakeDb();
  const pending = gen("eeeeeeee-0000-4000-8000-000000000001", { status: "processing", params: { wan: true } });
  const stuck = gen("eeeeeeee-0000-4000-8000-000000000002", { status: "pending", params: { wan: true } });
  wdb.tables.generations = [pending, stuck, gen("eeeeeeee-0000-4000-8000-000000000003", {})];
  let reconciled = 0;
  const deps = { reconcile: async () => void reconciled++, pollMs: 20 };
  setTimeout(() => {
    Object.assign(wdb.tables.generations[0], { status: "completed", image_urls: [`${S}/v.mp4`], completed_at: "2026-10-02T10:05:00Z" });
  }, 60);
  const w1 = await waitForJob(ctxOf(wdb), { id: pending.id as string, timeout_seconds: 5 }, deps);
  ok("C wait_for_job: one reconcile, then polls until done", reconciled === 1 && w1.done === true && w1.timed_out === false && w1.status === "done" && eq(w1.output_urls, [`${S}/v.mp4`]) && (w1.elapsed_seconds as number) < 2, w1);
  const t0 = Date.now();
  const w2 = await waitForJob(ctxOf(wdb), { id: stuck.id as string, timeout_seconds: 1 }, deps);
  const took = Date.now() - t0;
  ok("C wait_for_job: never settles → timed_out at the timeout, with the hint", w2.timed_out === true && w2.status === "queued" && took >= 900 && took < 1600 && typeof w2.hint === "string", { ...w2, took });
  reconciled = 0;
  const w3 = await waitForJob(ctxOf(wdb), { id: "eeeeeeee-0000-4000-8000-000000000003", timeout_seconds: 30 }, deps);
  ok("C wait_for_job: already done → at once, no reconcile", w3.done === true && reconciled === 0 && (w3.elapsed_seconds as number) < 0.5, w3);
  const w4 = await waitForJob(ctxOf(wdb, Date.now() + 5_500), { id: stuck.id as string, timeout_seconds: 50 }, deps);
  ok("C wait_for_job: the request's deadline caps the wait", w4.timed_out === true && (w4.elapsed_seconds as number) < 1.5, w4);
  ok("C wait_for_job: an unknown id → words", (await refusalOf(waitForJob(ctxOf(wdb), { id: G_OTHER }, deps))) === "McpRefusal: No job with that id in your account.");
  const wt = await mcp.call("wait_for_job", { id: G_WAN, timeout_seconds: 5 });
  ok("C wait_for_job over the protocol (a done row)", !wt.isError && (wt.structuredContent as Obj).done === true, textOf(wt).slice(0, 200));
}

// ── D. write_video_prompt ────────────────────────────────────────────────────
section("D write_video_prompt: act's job build + compose (analysis mocked) → the golden prompts");
{
  const ctx = ctxOf(db, DEADLINE);
  const orderOf = (r: Obj) => (r.uploads_order as { token: string; role: string; subject: number | null }[]).map(({ token, role, subject }) => ({ token, role, subject }));
  const check = (name: string, r: Obj, prefix: string) => {
    const want = golden(prefix);
    ok(`D ${name}: the prompt byte for byte (golden ${caseOf(prefix).name})`, r.prompt === want, String(r.prompt).slice(0, 300));
    ok(`D ${name}: the upload order`, eq(orderOf(r), expected[caseOf(prefix).name]), orderOf(r));
    ok(`D ${name}: ready, no blockers`, r.ready === true && eq(r.blockers, []), r.blockers);
  };

  resetSpies();
  nextAnalysis = async () => ({ result: fromCase("06", [BIG]), seconds: 9.4 });
  const r06 = await writeVideoPrompt(ctx, { clip_url: CLIP, character_id: ARIA }, promptDeps);
  check("06 (Aria: face, body, expressions, default outfit; target, sizes, keep, notes, changes)", r06, "06");
  ok("D 06: the guard asked once for $0.01, one analysis, the deadline passed on", spies.spend === 1 && spies.analyze === 1 && spies.deadline === DEADLINE - 5_000, spies);
  ok("D PK1: the analysis runs on the owner's own OpenRouter key (the store's, decrypted)", analyzedWith === "sk-or-golden-read-5678", analyzedWith);
  {
    const keys = db.tables.provider_keys;
    db.tables.provider_keys = [];
    resetSpies();
    const refused = await refusalOf(writeVideoPrompt(ctx, { clip_url: CLIP, character_id: ARIA }, promptDeps));
    db.tables.provider_keys = keys;
    ok("D PK1: no OpenRouter key → no_openrouter_key in words, the guard never asked, no analysis",
      /^McpRefusal: no_openrouter_key: /.test(refused) && spies.spend === 0 && spies.analyze === 0, { refused, spies });
    resetSpies();
  }
  const est = Math.round(estWanUsd(9, "480p") * 1e4) / 1e4;
  ok("D 06: usd {analysis, est_video (auto = 9 s at 480p), est_total}; settings", eq(r06.usd, { analysis: 0.0091, est_video: est, est_total: Math.round((0.0091 + est) * 1e4) / 1e4 }) && (r06.settings as Obj).duration === 9 && (r06.settings as Obj).resolution === "480p", { usd: r06.usd, settings: r06.settings });
  ok("D 06: the targets and the uploads' URLs (the ★ face)", eq(r06.targets, [{ subject: "Subject 1", name: "Aria", target: "the woman in @Video1", figure: { bust: "massive", waist: "thin", hips: "wide", butt: "huge" } }]) && (r06.uploads_order as Obj[])[1].url === pic(ARIA, "face1") && (r06.uploads_order as Obj[])[4].url === wpic("outfit", "dress"), r06.targets);

  const rPick = await writeVideoPrompt(ctx, { clip_url: CLIP, character_id: ARIA, ref_assets: { face: FACE2 } }, promptDeps);
  ok("D ref_assets.face = version 2 → its URL ships, the prompt is the same", rPick.prompt === golden("06") && (rPick.uploads_order as Obj[])[1].url === pic(ARIA, "face2"), (rPick.uploads_order as Obj[])[1]);

  nextAnalysis = async () => ({ result: fromCase("02", [BIG]), seconds: 9.4 });
  check("02 (the extra instruction, sizes, no target)", await writeVideoPrompt(ctx, { clip_url: CLIP, character_id: ARIA, extra: "change from day to night." }, promptDeps), "02");

  nextAnalysis = async () => ({ result: fromCase("07"), seconds: 9.4 });
  check(
    "07 (Bea: face + body, two Misc references)",
    await writeVideoPrompt(ctx, { clip_url: CLIP, character_id: BEA, misc: [{ url: wpic("misc", "porsche"), label: "the red Porsche" }, { url: wpic("misc", "bag"), label: "the black handbag" }] }, promptDeps),
    "07",
  );

  // over the protocol
  nextAnalysis = async () => ({ result: fromCase("06", [BIG]), seconds: 9.4 });
  const viaMcp = await mcp.call("write_video_prompt", { clip_url: CLIP, character_id: ARIA });
  ok("D over the protocol: structuredContent.prompt = golden 06, the JSON text the same", !viaMcp.isError && (viaMcp.structuredContent as Obj).prompt === golden("06") && JSON.parse(textOf(viaMcp)).prompt === golden("06"), textOf(viaMcp).slice(0, 300));

  // the refusals that spend nothing
  const refuses = async (name: string, args: Obj, words: RegExp, spend = 0) => {
    resetSpies();
    const r = await mcp.call("write_video_prompt", args);
    ok(`D ${name}: refused in words`, r.isError === true && words.test(textOf(r)), textOf(r));
    ok(`D ${name}: ${spend ? "the guard asked, " : ""}no analysis`, spies.analyze === 0 && spies.spend === spend, spies);
  };
  await refuses("a character with no face picture", { clip_url: CLIP, character_id: CLEO }, /^Nothing was spent — fix this first: Cleo needs a face picture first\./);
  await refuses("a clip not on our storage", { clip_url: "https://evil.example/c.mp4", character_id: ARIA }, /copy_trending_media/);
  await refuses("another user's clip on our storage", { clip_url: `${S}/uploads/${OTHER}/c.mp4`, character_id: ARIA }, /one of your own files/);
  await refuses("another user's character", { clip_url: CLIP, character_id: FOREIGN_CHAR }, /is not one of your characters/);
  await refuses("an outfit not in the wardrobe", { clip_url: CLIP, character_id: ARIA, outfit_id: "bbbbbbbb-0000-4000-8000-000000000009" }, /That outfit is not in your wardrobe/);
  const six = Array.from({ length: 6 }, (_, i) => ({ url: wpic("misc", `thing${i}`), label: `thing ${i}` }));
  await refuses("11 pictures", { clip_url: CLIP, character_id: ARIA, background_id: BG, misc: six }, /This job needs 11 pictures; Wan 3\.0 takes at most 10/);
  guardSays = "Today's spend would pass this token's $2.00 cap ($1.99 spent).";
  await refuses("the guard (cap)", { clip_url: CLIP, character_id: ARIA }, /^Today's spend would pass this token's \$2\.00 cap/, 1);
  guardSays = "";

  // OF1: the owner-id set — a former owner's clip passes with the set, and the build gets it as its 4th argument
  {
    const SET = [U, OTHER];
    const former = `${S}/uploads/${OTHER}/c.mp4`;
    nextAnalysis = async () => ({ result: fromCase("06", [BIG]), seconds: 9.4 });
    let got: readonly string[] | undefined;
    const spyDeps: PromptDeps = { ...promptDeps, build: async (adm, uid, input, owners) => { got = owners; return buildWanJob(adm, uid, input, owners); } };
    resetSpies();
    const viaSet = await writeVideoPrompt({ ...ctxOf(db, DEADLINE), ownerIds: SET }, { clip_url: former, character_id: ARIA }, spyDeps);
    ok("OF1 D write_video_prompt: a former owner's clip + the ctx's set → ready, no blockers; the build got the set", viaSet.ready === true && eq(viaSet.blockers, []) && eq(got, SET), [viaSet.blockers, got]);
    const withSet = await connect({ ...ctxOf(db, DEADLINE), ownerIds: SET });
    resetSpies();
    const r = await withSet.call("write_video_prompt", { clip_url: former, character_id: ARIA });
    ok("OF1 D write_video_prompt over MCP: not refused as another user's file with the set", r.isError !== true && spies.analyze === 1, textOf(r));
    await withSet.close();
    got = undefined;
    await writeVideoPrompt(ctxOf(db, DEADLINE), { clip_url: CLIP, character_id: ARIA }, spyDeps);
    ok("OF1 D write_video_prompt: a ctx WITHOUT the field → the build gets [userId]", eq(got, [U]), got);
    nextAnalysis = async () => ({ result: fromCase("06", [BIG]), seconds: 9.4 });
  }
  resetSpies();
  nextAnalysis = async () => {
    throw new WanAnalysisError("Gemini declined to look at this clip or these pictures, so there is no analysis. No other model is tried.", 422);
  };
  const declined = await mcp.call("write_video_prompt", { clip_url: CLIP, character_id: ARIA });
  ok("D Gemini declined → its words", declined.isError === true && textOf(declined).startsWith("Gemini declined to look at this clip"), textOf(declined));
  nextAnalysis = async () => {
    throw new WanMediaError("The clip is 21.3 s. Wan takes at most 14 s of reference video, so trim it before uploading. (trim_clip cuts it.)");
  };
  const long = await mcp.call("write_video_prompt", { clip_url: CLIP, character_id: ARIA });
  ok("D a clip over 14 s → the words with trim_clip", long.isError === true && /trim_clip/.test(textOf(long)), textOf(long));

  nextAnalysis = async () => ({ result: fromCase("06", [BIG]), seconds: 12 });
  const tooLong = await writeVideoPrompt(ctx, { clip_url: CLIP, character_id: ARIA, duration: 20 }, promptDeps);
  ok("D clip 12 s + a 20 s video → a blocker, the prompt still shown", tooLong.ready === false && tooLong.prompt === golden("06") && /^The clip is 12\.0 s, so the video can be at most 18 s/.test(String((tooLong.blockers as string[])[0])) && tooLong.settings === null, tooLong.blockers);

  nextAnalysis = async () => ({ result: { ...fromCase("06", [BIG]), checks: ["Gemini gave no body sizes (timeout), so the prompt keeps the picture-only body wording."] }, seconds: 9.4 });
  const warned = await writeVideoPrompt(ctx, { clip_url: CLIP, character_id: ARIA }, promptDeps);
  ok("D Gemini's checks are warnings, not blockers", warned.ready === true && eq(warned.warnings, ["Gemini gave no body sizes (timeout), so the prompt keeps the picture-only body wording."]), warned.warnings);
}

// ── E. trending ──────────────────────────────────────────────────────────────
section("E trending over a fake feed");
{
  items["A1"] = item("A1", { models_done: ["Elena"] });
  items["B2"] = item("B2", { status: "done" });
  items["C3"] = item("C3", { models_done: ["Aria"] });
  items["D4"] = item("D4", {
    type: "carousel",
    media: [0, 1, 2].map(() => ({ kind: "image" as const, url: "https://cdn.agency.example/i.jpg?sig=SECRET", poster_url: null, width: 1080, height: 1350, duration_seconds: null, bytes: 1000, content_type: "image/jpeg" })),
  });
  items["profile:instagram:R1"] = item("profile:instagram:R1", { profile: { handle: "anna.fit" } });
  items["profile:instagram:R2"] = item("profile:instagram:R2", { profile: { handle: "anna.fit" }, models_done: ["Elena"] });
  items["profile:instagram:P1"] = item("profile:instagram:P1", { profile: { handle: "anna.fit" }, type: "carousel" });

  const todo = await mcp.call("list_trending", { todo_for: "Elena" });
  const sc = todo.structuredContent as Obj;
  ok("E todo_for Elena: only items not done for her (not in models_done, not retired)", eq((sc.items as Obj[]).map((i) => i.id), ["C3", "D4"]) && sc.page_items_before_filter === 4 && sc.next_cursor === "c2" && sc.source === "agency", sc);
  ok("E todo_for asks the agency model=Elena, status=all", calls.list.at(-1)?.model === "Elena" && calls.list.at(-1)?.status === "all", calls.list.at(-1));
  ok("E no signed link leaves the server", !textOf(todo).includes("SECRET") && !JSON.stringify(sc).includes("SECRET"));
  ok("E media as {index, kind, seconds, width, height}", eq((sc.items as Obj[])[0].media, [{ index: 0, kind: "video", seconds: 12.5, width: null, height: null, bytes: null }]), (sc.items as Obj[])[0].media);
  // U10 (2026-10-14): a file on the agency's PUBLIC media host carries url + poster (a Sources review shows them; display only)
  const AGV = "https://ascensus-storage.adam-mgmt-pro.workers.dev/r/a.mp4";
  const AGP = "https://ascensus-storage.adam-mgmt-pro.workers.dev/r/a.jpg";
  items["AG1"] = item("AG1", { media: [{ kind: "video", url: AGV, poster_url: AGP, width: 0, height: 0, duration_seconds: 12.5, bytes: null, content_type: "video/mp4" }] });
  const ag = await mcp.call("get_trending_item", { id: "AG1", full: true });
  delete items["AG1"];
  ok("E U10 the agency's public media host: media carries url + poster (display only); a signed host still does not", eq(((ag.structuredContent as Obj).item as Obj).media, [{ index: 0, kind: "video", seconds: 12.5, width: null, height: null, bytes: null, url: AGV, poster: AGP }]), (ag.structuredContent as Obj).item);
  const dropped = await mcp.call("list_trending", { network: "insta gram", type: "reel" });
  ok("E an invalid filter is dropped and named", eq((dropped.structuredContent as Obj).dropped_filters, ["network"]) && calls.list.at(-1)?.type === "reel" && calls.list.at(-1)?.network === undefined, dropped.structuredContent);
  const clash = await mcp.call("list_trending", { todo_for: "Elena", status: "todo" });
  ok("E todo_for with status → words", clash.isError === true && /todo_for already splits/.test(textOf(clash)), textOf(clash));

  feedDown = new TrendingSourceError("Couldn't reach the agency feed (fetch failed).", 502);
  const down = await mcp.call("list_trending", {});
  ok("E agency down → the agency error in words", down.isError === true && textOf(down) === "Couldn't reach the agency feed (fetch failed).", textOf(down));
  feedDown = new TrendingSourceError("The agency feed didn't answer within 15 s.", 504);
  const slow = await mcp.call("list_profiles", {});
  ok("E agency timeout → its words", slow.isError === true && textOf(slow) === "The agency feed didn't answer within 15 s.", textOf(slow));
  feedDown = new TrendingSourceError("The agency feed refused our key (HTTP 401).", 502);
  const key = await mcp.call("get_trending_item", { id: "C3" });
  ok("E refused key → words, never the key", key.isError === true && textOf(key) === "The agency feed refused our key (HTTP 401).", textOf(key));
  feedDown = null;

  const gone = await mcp.call("get_trending_item", { id: "Z9" });
  ok("E a gone item → words", gone.isError === true && textOf(gone) === "This item is gone from the feed (deleted, or no longer listed).", textOf(gone));
  const one = await mcp.call("get_trending_item", { id: "C3", full: true });
  ok("E get_trending_item", ((one.structuredContent as Obj).item as Obj).id === "C3" && eq(((one.structuredContent as Obj).item as Obj).models_done, ["Aria"]));
  // R1 addendum (2026-10-15): the owner's Copy ids → get_trending_item {ids}: each item compact and ready to run; a gone id
  // is listed under missing, never an error for the call
  const OURS = `${S}/trending/instagram/ST1/0.mp4`;
  items["ST1"] = item("ST1", { models: ["Aria"], copies: [{ character_id: ARIA, run_id: "r1", batch_id: "b1", status: "queued" }],
    media: [{ kind: "video", url: OURS, poster_url: `${OURS}.poster.jpg`, width: 720, height: 1280, duration_seconds: 9.5, bytes: 1000, content_type: "video/mp4" }] });
  const many = await mcp.call("get_trending_item", { ids: ["ST1", "Z9", "C3"] });
  const ms = many.structuredContent as Obj;
  const st = (ms.items as Obj[])[0];
  ok("R1 get_trending_item {ids}: the items in the order given, compact; the store's copy = url on our storage; For = Aria (D14); copies; Z9 under missing",
    !many.isError && eq((ms.items as Obj[]).map((i) => i.id), ["ST1", "C3"]) && eq(ms.missing, ["Z9"]) && ms.count === 2 &&
      eq(st, { id: "ST1", type: "reel", network: "instagram", country: "US", handle: "@anna", caption: "gym day", seconds: 9.5, url: OURS, poster: `${OURS}.poster.jpg`,
        on_our_storage: true, for: { id: ARIA, name: "Aria" }, done_for: [], copies: [{ character_id: ARIA, status: "queued", run_id: "r1", batch_id: "b1" }], original_url: "https://www.instagram.com/reel/x/" }),
    ms);
  const c3 = (ms.items as Obj[])[1];
  ok("R1 a signed agency link never leaves the server: url / poster null, not on our storage; done_for still answered",
    c3.url === null && c3.poster === null && c3.on_our_storage === false && eq(c3.done_for, [ARIA]) && !JSON.stringify(ms).includes("SECRET"), c3);
  const both = await mcp.call("get_trending_item", { id: "C3", ids: ["C3"] });
  ok("R1 id and ids together → words", both.isError === true && /exactly one of: id/.test(textOf(both)), textOf(both));
  const oneC = (await mcp.call("get_trending_item", { id: "ST1" })).structuredContent as Obj;
  ok("R1 one id answers compact too ({item})", (oneC.item as Obj).on_our_storage === true && !("media" in (oneC.item as Obj)), oneC);
  delete items["ST1"];

  const copied = await mcp.call("copy_trending_media", { id: "D4", media: [2, 0] });
  const files = (copied.structuredContent as Obj).files as Obj[];
  ok("E copy: the files on our storage, in the order asked, with their indexes", !copied.isError && eq(files.map((f) => f.index), [2, 0]) && files.every((f) => String(f.url).startsWith(`${S}/uploads/${U}/`)), copied.structuredContent);
  const before = calls.copy;
  const goneCopy = await mcp.call("copy_trending_media", { id: "Z9" });
  ok("E copy of a gone item → words, nothing copied", goneCopy.isError === true && /gone from the feed/.test(textOf(goneCopy)) && calls.copy === before, textOf(goneCopy));
  copyFails = new TrendingSourceError("@anna: The feed's link to file 1 was refused (HTTP 403) — it has probably expired. Refresh the feed and try again.", 502, "C3");
  const expired = await mcp.call("copy_trending_media", { id: "C3" });
  ok("E copy of an expired link → the words + when to retry", expired.isError === true && /has probably expired/.test(textOf(expired)) && /after about a minute/.test(textOf(expired)), textOf(expired));
  copyFails = new TrendingSourceError("@anna: file 1 is 1.3 GB — over the 512 MB copy limit", 422, "C3");
  const big = await mcp.call("copy_trending_media", { id: "C3" });
  ok("E copy over the size cap → its own words", big.isError === true && textOf(big) === "@anna: file 1 is 1.3 GB — over the 512 MB copy limit", textOf(big));
  copyFails = null;

  const doneFor = await mcp.call("mark_trending", { id: "C3", done_for: "Elena" });
  ok("E done_for Elena adds her (the others stay)", eq(calls.setModelsDone.at(-1), ["C3", ["Aria", "Elena"]]) && (doneFor.structuredContent as Obj).result === "ok", calls.setModelsDone.at(-1));
  await mcp.call("mark_trending", { id: "C3", undo_for: "Aria" });
  ok("E undo_for Aria takes her off", eq(calls.setModelsDone.at(-1), ["C3", []]), calls.setModelsDone.at(-1));
  await mcp.call("mark_trending", { id: "C3", done_for: "Aria" });
  ok("E done_for an existing name → no duplicate", eq(calls.setModelsDone.at(-1), ["C3", ["Aria"]]), calls.setModelsDone.at(-1));
  const two = await mcp.call("mark_trending", { id: "C3", done_for: "Elena", status: "done" });
  ok("E two actions at once → words", two.isError === true && /exactly one of/.test(textOf(two)), textOf(two));
  patchAnswer = "unsupported";
  const unsup = await mcp.call("mark_trending", { id: "C3", status: "done" });
  ok("E status done; unsupported → said so", eq(calls.setStatus.at(-1), ["C3", "done"]) && (unsup.structuredContent as Obj).result === "unsupported" && /nothing was saved/.test(String((unsup.structuredContent as Obj).note)), unsup.structuredContent);
  patchAnswer = "ok";
  const goneMark = await mcp.call("mark_trending", { id: "Z9", done_for: "Elena" });
  ok("E done_for on a gone item → words", goneMark.isError === true && /gone from the feed/.test(textOf(goneMark)), textOf(goneMark));

  const reels = await mcp.call("list_profile_library", { handle: "@anna.fit", todo_for: "Elena" });
  ok("E a profile's reels, todo for Elena", eq(((reels.structuredContent as Obj).items as Obj[]).map((i) => i.id), ["profile:instagram:R1"]) && (reels.structuredContent as Obj).library === "reels", reels.structuredContent);
  const posts = await mcp.call("list_profile_library", { handle: "anna.fit", kind: "posts" });
  ok("E a profile's posts", eq(((posts.structuredContent as Obj).items as Obj[]).map((i) => i.id), ["profile:instagram:P1"]), posts.structuredContent);
  const nf = await mcp.call("list_profile_library", { handle: "nobody" });
  ok("E not followed → words", nf.isError === true && /@nobody isn't a followed profile/.test(textOf(nf)), textOf(nf));
  sourceKind = "mock";
  const mock = await mcp.call("list_profiles", {});
  ok("E the stand-in says so", (mock.structuredContent as Obj).source === "mock" && /not configured/.test(String((mock.structuredContent as Obj).note)), mock.structuredContent);
  sourceKind = "agency";
}

// ── E2. done marks, batch copy ───────────────────────────────────────────────
section("E2 done marks for any source, batch copy");
{
  const doneOf = async (tool: string, args: Obj, id: string) => {
    const r = await mcp.call(tool, args);
    const list = ((r.structuredContent as Obj).items as Obj[] | undefined) ?? [(r.structuredContent as Obj).item as Obj];
    return list.find((i) => i.id === id)?.done_for;
  };
  ok("E2 done_for from models_done by name (no agency_names yet): C3 [Aria] → Aria's id", eq(await doneOf("list_trending", {}, "C3"), [ARIA]));
  ok("E2 an item no one made → done_for []", eq(await doneOf("list_trending", {}, "D4"), []));
  agencyNames = { [BEA]: ["Aria"] };
  ok("E2 agency_names win over the name: Bea is \"Aria\" at the agency → Bea's id, not Aria's", eq(await doneOf("list_trending", {}, "C3"), [BEA]));
  const skip = await mcp.call("mark_done", { source: { trending_id: "C3" }, character_id: CLEO });
  ok("E2 the column there and Cleo has no agency name → our mark, agency skipped (no PATCH)", !skip.isError && ((skip.structuredContent as Obj).agency as Obj).result === "skipped", skip.structuredContent);
  await mcp.call("unmark_done", { source: { trending_id: "C3" }, character_id: CLEO });
  agencyNames = {};

  // a reel the agent scraped itself: { handle, network, post_id }
  const m1 = await mcp.call("mark_done", { source: { handle: "@anna.fit", network: "Instagram", post_id: "R1" }, character_id: CLEO.toUpperCase(), run_id: G_WAN });
  const mark = (m1.structuredContent as Obj).mark as Obj;
  ok("E2 mark_done a scraped post: one row, key post:instagram:R1, handle without @, run kept", !m1.isError && mark.source_key === "post:instagram:R1" && mark.character_id === CLEO && mark.handle === "anna.fit" && mark.run_id === G_WAN && !("agency" in (m1.structuredContent as Obj)) && marksRows.length === 1, m1.structuredContent);
  ok("E2 the same post read as a profile item (profile:instagram:R1) → done_for Cleo", eq(await doneOf("list_profile_library", { handle: "anna.fit" }, "profile:instagram:R1"), [CLEO]));
  await mcp.call("mark_done", { source: { network: "instagram", post_id: "R1" }, character_id: CLEO });
  ok("E2 marking again refreshes it (still one row, run_id now null)", marksRows.length === 1 && marksRows[0].run_id === null && marksRows[0].marked_at === "2026-10-12T10:00:01Z", marksRows);
  const badRun = await mcp.call("mark_done", { source: { network: "instagram", post_id: "R9" }, character_id: CLEO, run_id: G_OTHER });
  ok("E2 another user's job as run_id → words, nothing marked", badRun.isError === true && /not one of your runs or jobs/.test(textOf(badRun)) && marksRows.length === 1, textOf(badRun));
  const foreign = await mcp.call("mark_done", { source: { network: "instagram", post_id: "R9" }, character_id: FOREIGN_CHAR });
  ok("E2 another user's character → words", foreign.isError === true && /No character with that id/.test(textOf(foreign)), textOf(foreign));
  const both = await mcp.call("mark_done", { source: { trending_id: "C3", post_id: "x", network: "instagram" }, character_id: CLEO });
  ok("E2 both source forms at once → words", both.isError === true && /ONE of/.test(textOf(both)), textOf(both));
  const noNet = await mcp.call("mark_done", { source: { post_id: "x" }, character_id: CLEO });
  ok("E2 a post without its network → words", noNet.isError === true && /source.network/.test(textOf(noNet)), textOf(noNet));

  // a feed item: our mark + the agency's models_done (Bea's name — the agency's spelling kept)
  const n0 = calls.setModelsDone.length;
  const m2 = await mcp.call("mark_done", { source: { trending_id: "D4" }, character_id: BEA });
  const ag = (m2.structuredContent as Obj).agency as Obj;
  ok("E2 mark_done a feed item: key trending:D4 + the agency gets models_done + \"Bea\"", !m2.isError && ((m2.structuredContent as Obj).mark as Obj).source_key === "trending:D4" && ag.result === "ok" && eq(calls.setModelsDone.at(-1), ["D4", ["Bea"]]) && calls.setModelsDone.length === n0 + 1, m2.structuredContent);
  items["D4"].models_done = ["Bea"];
  const m3 = await mcp.call("mark_done", { source: { trending_id: "D4" }, character_id: BEA });
  ok("E2 already done at the agency → unchanged, no PATCH", ((m3.structuredContent as Obj).agency as Obj).result === "unchanged" && calls.setModelsDone.length === n0 + 1, m3.structuredContent);
  patchAnswer = "unsupported";
  const m4 = await mcp.call("mark_done", { source: { trending_id: "A1" }, character_id: CLEO });
  ok("E2 the agency has no sync → our mark stands, agency.result unsupported (never a failure)", !m4.isError && ((m4.structuredContent as Obj).agency as Obj).result === "unsupported" && marksRows.some((m) => m.source_key === "trending:A1"), m4.structuredContent);
  patchAnswer = "ok";
  feedDownOnPatch = true;
  const m5 = await mcp.call("mark_done", { source: { trending_id: "B2" }, character_id: CLEO });
  ok("E2 the agency refuses → our mark stands, agency.result refused + its words", !m5.isError && ((m5.structuredContent as Obj).agency as Obj).result === "refused" && /refused the done-by/.test(String(((m5.structuredContent as Obj).agency as Obj).error)), m5.structuredContent);
  feedDownOnPatch = false;
  const m6 = await mcp.call("mark_done", { source: { trending_id: "profile:instagram:R2" }, character_id: ARIA });
  ok("E2 a profile item by trending_id → the post key (one source however it is named)", ((m6.structuredContent as Obj).mark as Obj).source_key === "post:instagram:R2", m6.structuredContent);
  const m7 = await mcp.call("mark_done", { source: { trending_id: "Z9" }, character_id: ARIA });
  ok("E2 a feed id no longer in the feed → our mark only, agency skipped", !m7.isError && ((m7.structuredContent as Obj).agency as Obj).result === "skipped" && ((m7.structuredContent as Obj).mark as Obj).source_key === "trending:Z9", m7.structuredContent);
  ok("E2 get_trending_item carries done_for too", eq(await doneOf("get_trending_item", { id: "D4" }, "D4"), [BEA]));

  const u1 = await mcp.call("unmark_done", { source: { trending_id: "D4" }, character_id: BEA });
  ok("E2 unmark_done a feed item: the mark goes + the agency loses \"Bea\"", (u1.structuredContent as Obj).removed === true && eq(calls.setModelsDone.at(-1), ["D4", []]) && !marksRows.some((m) => m.source_key === "trending:D4"), u1.structuredContent);
  items["D4"].models_done = [];
  const u2 = await mcp.call("unmark_done", { source: { network: "instagram", post_id: "R1" }, character_id: CLEO });
  ok("E2 unmark_done a post", (u2.structuredContent as Obj).removed === true && eq(await doneOf("list_profile_library", { handle: "anna.fit" }, "profile:instagram:R1"), []), u2.structuredContent);
  const u3 = await mcp.call("unmark_done", { source: { network: "instagram", post_id: "R1" }, character_id: CLEO });
  ok("E2 unmark_done twice → removed false (no error)", !u3.isError && (u3.structuredContent as Obj).removed === false, u3.structuredContent);

  // batch copy
  const c0 = calls.copy;
  const b = await mcp.call("copy_trending_media", { items: [{ id: "D4", media: [0] }, { id: "C3" }, { id: "Z9" }] });
  const bsc = b.structuredContent as Obj;
  ok("E2 batch: answers at once with a job id, nothing copied yet", !b.isError && /^eeeeeeee-/.test(String(bsc.job_id)) && bsc.total === 3 && bsc.status === "queued" && calls.copy === c0 && queued.length === 1, bsc);
  const p0 = await mcp.call("get_copy_job", { id: String(bsc.job_id) });
  ok("E2 get_copy_job before it ran: 3 waiting", eq(((p0.structuredContent as Obj).items as Obj[]).map((i) => i.status), ["waiting", "waiting", "waiting"]), p0.structuredContent);
  queued.length = 0; // the kick get_copy_job queued again (nobody held it) — one run is enough
  await mcp.call("get_copy_job", { id: String(bsc.job_id) });
  await drain();
  const p1 = (await mcp.call("get_copy_job", { id: String(bsc.job_id) })).structuredContent as Obj;
  const its = p1.items as Obj[];
  ok("E2 after the background run: done, 2 copied, 1 failed (gone), files listed per item", p1.status === "done" && p1.copied === 2 && p1.failed === 1 && p1.left === 0 && p1.files === 2 &&
    eq(its.map((i) => i.status), ["copied", "copied", "failed"]) && eq((its[0].files as Obj[]).map((f) => f.index), [0]) && String((its[0].files as Obj[])[0].url).startsWith(`${S}/uploads/${U}/`) && /gone from the feed/.test(String(its[2].error)) && calls.copy === c0 + 2, p1);
  ok("E2 a finished batch is not kicked again", queued.length === 0 && !("note" in p1), p1);
  const both2 = await mcp.call("copy_trending_media", { id: "C3", items: [{ id: "C3" }] });
  ok("E2 id and items at once → words", both2.isError === true && /exactly one of/.test(textOf(both2)), textOf(both2));
  const many = await mcp.call("copy_trending_media", { items: Array.from({ length: 51 }, () => ({ id: "C3" })) });
  ok("E2 51 items → the schema refuses", many.isError === true, textOf(many));
  const nojob = await mcp.call("get_copy_job", { id: "eeeeeeee-0000-4000-8000-000000000099" });
  ok("E2 an unknown job id → words", nojob.isError === true && /No copy job with that id/.test(textOf(nojob)), textOf(nojob));
  // a batch whose copier stopped (its lease ran out) is resumed by get_copy_job
  const b2 = (await mcp.call("copy_trending_media", { items: [{ id: "C3" }] })).structuredContent as Obj;
  queued.length = 0; // the server "stopped" before the kick ran
  const row2 = jobsRows.find((j) => j.id === b2.job_id)!;
  Object.assign(row2, { status: "running", lease_token: "dead", claimed_until: "2026-10-01T00:00:00.000Z" });
  const r2 = (await mcp.call("get_copy_job", { id: String(b2.job_id) })).structuredContent as Obj;
  await drain();
  ok("E2 a stopped batch: get_copy_job resumes it (note) and it finishes", /resumed now/.test(String(r2.note)) && jobsRows.find((j) => j.id === b2.job_id)?.status === "done", r2);
}

// ── F. read tools over the protocol ──────────────────────────────────────────
section("F list_characters, list_wardrobe, trim_clip, reconcile");
{
  const ch = await mcp.call("list_characters");
  const list = (ch.structuredContent as Obj).characters as Obj[];
  ok("F the user's characters only, newest first", eq(list.map((c) => c.name), ["Aria", "Bea", "Cleo"]), list.map((c) => c.name));
  const aria = list[0];
  const faces = (aria.assets as Obj).face as Obj[];
  ok("F every face version (id, url, name, is_default, sort), in sort order", eq(faces.map((f) => [f.id, f.is_default, f.sort]), [[FACE1, true, 0], [FACE2, false, 1]]) && faces[1].url === pic(ARIA, "face2"), faces);
  ok("F default_assets + default_outfit (with its folder)", (aria.default_assets as Obj).face === FACE1 && eq(aria.default_outfit, { id: OUTFIT, name: "gym set", url: wpic("outfit", "dress"), folder: "outfits/gym" }), { d: aria.default_assets, o: aria.default_outfit });
  ok("F a character without a face: has_face false", list[2].has_face === false && list[0].has_face === true && (list[2].default_assets as Obj).face === null, list[2]);
  // SL1 (2026-11-11, phase-cf): every picture carries its slot (1–18, null = in no slot) and its no-background copy (null = none yet);
  // the description names the 18 slots and the rule
  const listTool = (await mcp.client.listTools()).tools.find((t) => t.name === "list_characters");
  ok("F SL1 every picture of every character carries slot and nobg_url (none of the fixture's is in a slot: null, null); list_characters names the 18 slots and the rule",
    list.every((c) => Object.values(c.assets as Obj).flat().every((a) => (a as Obj).slot === null && (a as Obj).nobg_url === null && "slot" in (a as Obj))) &&
      faces.length > 0 && /01 Face front · 02 Left profile .* 18 Looking up and away/.test(listTool?.description ?? "") &&
      /01 is her face ★ \(role face\), 08 her body ★ \(role body\)/.test(listTool?.description ?? ""), faces[0]);

  const all = await mcp.call("list_wardrobe", {});
  const w = all.structuredContent as Obj;
  ok("F list_wardrobe all: the user's items only, every kind", (w.items as Obj[]).length === 4 && eq(Object.keys(w.folders as Obj), ["outfit", "background", "misc"]), w);
  ok("F folders per kind (ancestors included)", eq((w.folders as Obj).misc, ["props", "props/bags", "props/bags/black", "props/cars"]) && eq((w.folders as Obj).outfit, ["outfits", "outfits/gym"]), w.folders);
  ok("E3 paths = the whole Library tree", eq(w.paths, ["backgrounds", "backgrounds/beach", "outfits", "outfits/gym", "props", "props/bags", "props/bags/black", "props/cars"]), w.paths);
  const bags = await mcp.call("list_wardrobe", { kind: "misc", folder: "bags" });
  ok("F kind misc + folder bags = props/bags (subfolders included)", eq(((bags.structuredContent as Obj).items as Obj[]).map((i) => i.id), [MISC_BAG]) && eq(Object.keys((bags.structuredContent as Obj).folders as Obj), ["misc"]), bags.structuredContent);
  const full = await mcp.call("list_wardrobe", { folder: "props/bags" });
  ok("E3 a full path is used as given (any kind)", eq(((full.structuredContent as Obj).items as Obj[]).map((i) => i.id), [MISC_BAG]), full.structuredContent);
  const gymAll = await mcp.call("list_wardrobe", { folder: "gym" });
  ok("E3 kind all + folder gym = each kind's own gym (outfits/gym)", eq(((gymAll.structuredContent as Obj).items as Obj[]).map((i) => i.id), [OUTFIT]), gymAll.structuredContent);
  const badFolder = await mcp.call("list_wardrobe", { folder: "a/../b" });
  ok("F an invalid folder → words", badFolder.isError === true && /not valid/.test(textOf(badFolder)), textOf(badFolder));

  const trim = await mcp.call("trim_clip", { url: "https://evil.example/c.mp4" });
  ok("F trim_clip: not our file → words (before any ffmpeg)", trim.isError === true && textOf(trim).startsWith("The clip must be one of your uploaded files.") && /copy_trending_media/.test(textOf(trim)), textOf(trim));

  // OF1: trim_clip with the set — a former owner's file passes the url check; it fails AFTER it (an extension ffmpeg is never asked about)
  {
    const gif = `${S}/uploads/${OTHER}/c.gif`;
    const noSet = await mcp.call("trim_clip", { url: gif });
    const sc = await connect({ ...ctxOf(db), ownerIds: [U, OTHER] });
    const withSet = await sc.call("trim_clip", { url: gif });
    const empty = await connect({ ...ctxOf(db), ownerIds: [] });
    const withNone = await empty.call("trim_clip", { url: `${S}/uploads/${U}/c.gif` });
    ok("OF1 F trim_clip: another account's file WITHOUT the set → 'url must be one of your storage files'", noSet.isError === true && /url must be one of your storage files/.test(textOf(noSet)), textOf(noSet));
    ok("OF1 F trim_clip: the former owner's file WITH the set passes the url check (fails later: only mp4 / mov / webm)", withSet.isError === true && /only mp4 \/ mov \/ webm/.test(textOf(withSet)), textOf(withSet));
    ok("OF1 F trim_clip: an EMPTY set refuses even the account's own file", withNone.isError === true && /url must be one of your storage files/.test(textOf(withNone)), textOf(withNone));
    await sc.close();
    await empty.close();
  }

  // presign_upload: the route's rules, a user-scoped key, a URL signed for this Content-Type + Content-Length
  const up = await mcp.call("presign_upload", { filename: "My Gym Clip.MP4", content_type: "video/mp4", size_bytes: 48_000_000 });
  const u = up.structuredContent as Obj;
  const key = String(u.public_url).slice(S.length + 1);
  ok("F presign: a clip → uploads/{user}/<time>-<rand>.mp4 on our storage", !up.isError && new RegExp(`^uploads/${U}/\\d{13}-[0-9a-f]{8}\\.mp4$`).test(key), u);
  const signed = new URL(String(u.upload_url));
  // (the SDK signs content-length + host; the Content-Type rides as the PUT's header — exactly as /api/upload/presign's URL)
  ok("F presign: the PUT URL names that key in the bucket, expires in 600 s, signs the Content-Length", signed.hostname.startsWith("realstagram.") && signed.pathname.endsWith(`/${key}`) && signed.searchParams.get("X-Amz-Expires") === "600" && /content-length/.test(signed.searchParams.get("X-Amz-SignedHeaders") ?? ""), String(u.upload_url).replace(/X-Amz-Signature=[0-9a-f]+/, "X-Amz-Signature=…"));
  ok("F presign: the answer says how", u.method === "PUT" && eq(u.headers, { "Content-Type": "video/mp4", "Content-Length": "48000000" }) && u.expires_in_seconds === 600 && /PUT the file bytes/.test(String(u.how)), u);
  const scoped = async (args: Obj) => {
    const r = await mcp.call("presign_upload", args);
    return r.isError ? `ERR ${textOf(r)}` : String((r.structuredContent as Obj).public_url).slice(S.length + 1);
  };
  ok("F presign: misc → wardrobe/{user}/misc/", /^wardrobe\/[0-9a-f-]+\/misc\/\d+-[0-9a-f]{8}\.jpg$/.test(await scoped({ filename: "car.JPG", content_type: "image/jpeg", size_bytes: 900_000, scope: { kind: "misc" } })));
  ok("F presign: wardrobe → wardrobe/{user}/outfit/, backgrounds → …/background/", (await scoped({ filename: "d.png", content_type: "image/png", size_bytes: 9, scope: { kind: "wardrobe" } })).startsWith(`wardrobe/${U}/outfit/`) && (await scoped({ filename: "b.png", content_type: "image/png", size_bytes: 9, scope: { kind: "backgrounds" } })).startsWith(`wardrobe/${U}/background/`));
  ok("F presign: refs of one of yours → characters/{user}/{character}/refs/", (await scoped({ filename: "f.webp", content_type: "image/webp", size_bytes: 9, scope: { kind: "refs", character_id: ARIA } })).startsWith(`characters/${U}/${ARIA}/refs/`));
  ok("F presign: refs of another user's character → the route's words", (await scoped({ filename: "f.png", content_type: "image/png", size_bytes: 9, scope: { kind: "refs", character_id: FOREIGN_CHAR } })) === "ERR character not found");
  ok("F presign: a clip into the wardrobe → the route's words", (await scoped({ filename: "c.mp4", content_type: "video/mp4", size_bytes: 9, scope: { kind: "misc" } })) === "ERR the wardrobe takes pictures");
  ok("F presign: a clip into a character's refs → the route's words", (await scoped({ filename: "c.mp4", content_type: "video/mp4", size_bytes: 9, scope: { kind: "refs", character_id: ARIA } })) === "ERR a character's files are pictures");
  ok("F presign: a 33 MB picture → the route's cap", (await scoped({ filename: "big.png", content_type: "image/png", size_bytes: 33 * 1024 * 1024 })) === "ERR file must be 1 byte – 32 MB");
  // H1 (2026-10-24, S2): the key's extension is the TYPE's (never the filename's): a webm is .webm, not the old default .mp4
  ok("F presign: no extension → the type's own (.png / .webm)", (await scoped({ filename: "noext", content_type: "image/png", size_bytes: 9 })).endsWith(".png") && (await scoped({ filename: "noext", content_type: "video/webm", size_bytes: 9 })).endsWith(".webm"));

  const empty = await connect(ctxOf(new FakeDb()));
  const rec = await empty.call("reconcile");
  // the whole answer is { generations } — the describes half went with the Describe page (2026-10-06)
  ok("F reconcile on an account with nothing in flight: { generations } only", !rec.isError && eq(rec.structuredContent, { generations: { checked: 0, completed: 0, failed: 0, skipped: 0 } }), rec.structuredContent);
  const noChars = await empty.call("list_characters");
  ok("F list_characters on an empty account", eq(noChars.structuredContent, { characters: [], count: 0 }), noChars.structuredContent);
  await empty.close();
}

// ── E4 (2026-10-12): the agency's names (list_agency_names = GET /api/trending/agency-names) + the webhook's profile.updated ──
section("E4 agency names, profile.updated");
{
  const { forgetAgencyNames } = await import("@/lib/trending/agencyNames");
  forgetAgencyNames();
  for (const k of Object.keys(agencyNames)) delete agencyNames[k];
  agencyNames[BEA] = ["Aria"];
  agencyNames[ARIA] = ["Elena (old)"];
  const before = metaCalls;
  const r = await mcp.call("list_agency_names");
  const s = r.structuredContent as Obj;
  ok("E4 list_agency_names: the agency's spellings, sorted, a case repeat once; each with the character carrying it (or null)",
    !r.isError && eq(s.names, [{ name: "Aria", character_id: BEA, character_name: "Bea" }, { name: "Valentine", character_id: null, character_name: null }]) && s.count === 2, s);
  ok("E4 a name a character carries that the agency does not list → not_on_agency_list (the picker's faint dot)",
    eq(s.not_on_agency_list, [{ name: "Elena (old)", character_id: ARIA, character_name: "Aria" }]), s.not_on_agency_list);
  await mcp.call("list_agency_names");
  ok("E4 the names are read once per 10 minutes (the second call served from the held list)", metaCalls - before === 1, metaCalls - before);
  const { AGENCY_NAMES_TTL_MS, agencyNames: readNames } = await import("@/lib/trending/agencyNames");
  const fresh = await readNames({ kind: "mock", meta: async () => ({ countries: [], networks: [], tags: [], models: [{ id: "Z", name: "Zoe" }], added_by: [] }) }, Date.now() + AGENCY_NAMES_TTL_MS + 1);
  ok("E4 after 10 minutes the list is read again", fresh.cached === false && eq(fresh.names, ["Zoe"]) && AGENCY_NAMES_TTL_MS === 600_000, fresh);
  for (const k of Object.keys(agencyNames)) delete agencyNames[k];

  // the webhook route: profile.updated → 200 + one log line; an unknown event → 200 ignored; a bad bearer still 401
  process.env.TRENDING_WEBHOOK_SECRET = "golden-webhook-secret";
  const { POST } = await import("@/app/api/trending/webhook/route");
  const hook = async (body: unknown, bearer = "golden-webhook-secret") => {
    const res = await POST(new Request("https://www.realstagram.ai/api/trending/webhook", {
      method: "POST", headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body),
    }) as never);
    return { status: res.status, body: (await res.json()) as Obj };
  };
  const info = console.info;
  const lines: string[] = [];
  console.info = (m: string) => lines.push(String(m));
  try {
    const p = await hook({ event: "profile.updated", profile: { handle: "profile_x", network: "instagram", models: ["Elsa", "Valentine"] } });
    ok("E4 webhook profile.updated → 200 {ok}, logged with the handle and the model count", p.status === 200 && p.body.ok === true && lines.includes("trending webhook: profile.updated instagram:profile_x models 2"), { p, lines });
    const u = await hook({ event: "profile.archived", profile: { handle: "x" } });
    ok("E4 webhook: an unknown event → 200 {ok, ignored} (the agency: ignore unknown events)", u.status === 200 && u.body.ignored === true, u);
    const noHandle = await hook({ event: "profile.updated", profile: {} });
    const it = await hook({ event: "item.updated", item: { id: "abc" } });
    const bad = await hook({ event: "item.updated", item: { id: "abc" } }, "wrong");
    const junk = await hook("not json");
    ok("E4 webhook: profile.updated without a handle 400 · item events as before 200 · a bad bearer 401 · a broken body 400",
      noHandle.status === 400 && it.status === 200 && bad.status === 401 && junk.status === 400, [noHandle.status, it.status, bad.status, junk.status]);
  } finally {
    console.info = info;
  }
}

// ── AT1 (2026-10-16): list_account_types — the Account types section as a tool, compact by default ─────────────────────
section("AT1 list_account_types");
{
  const r = await mcp.call("list_account_types");
  const s = r.structuredContent as Obj;
  const types = s.account_types as Obj[];
  ok("AT1 every type in the agency's order, the source + as_of", !r.isError && eq(types.map((t) => t.id), [AT_US0, AT_US1, AT_FR0]) && s.count === 3 && s.source === "agency" && s.as_of === "2026-10-16T07:40:00.000Z", s);
  ok("AT1 compact: the counts, the models, each account's handle / network / status, removed: true when in_notion is false, notion_url only when set", eq(types[0], {
    id: AT_US0, name: "viral seedance reels", country: "US", position: 0, models: ["Aria", "Elena", "Katzu"], accounts: 2, reels: 125, notion_url: "https://www.notion.so/x",
    profiles: [{ handle: "aiko.afterparty", network: "instagram", status: "ready" }, { handle: "nora.night", network: "instagram", status: "downloading", removed: true }],
  }) && !("notion_url" in types[1]) && eq((types[1].profiles as Obj[])[0], { handle: "moto.mia", network: "instagram", status: "not_followed" }), types.slice(0, 2));
  const us = (await mcp.call("list_account_types", { country: "us" })).structuredContent as Obj;
  ok("AT1 country: \"us\" → the two US types", eq((us.account_types as Obj[]).map((t) => t.id), [AT_US0, AT_US1]) && us.count === 2, us);
  const el = (await mcp.call("list_account_types", { model: "ELENA" })).structuredContent as Obj;
  ok("AT1 model: \"ELENA\" → only the types whose models include Elena (case aside — the spec's acceptance)", eq((el.account_types as Obj[]).map((t) => t.id), [AT_US0, AT_FR0]), el);
  const full = (await mcp.call("list_account_types", { full: true, country: "US" })).structuredContent as Obj;
  const f0 = (full.account_types as Obj[])[0];
  ok("AT1 full: every account's name / counts / added_at, the type's links and stamps", eq((f0.profiles as Obj[])[0], { handle: "aiko.afterparty", network: "instagram", status: "ready", name: "aiko.afterparty", reel_count: 120, post_count: 30, added_at: "2026-10-16T01:00:01.263Z" }) && eq(f0.links, ["https://www.instagram.com/reel/A/"]) && f0.updated_at === "2026-10-16T02:00:01.384Z", f0);
  const bad = await mcp.call("list_account_types", { country: "USA" });
  ok("AT1 a bad country → refused by the schema", !!bad.isError, textOf(bad).slice(0, 200));
}

// ── R1 (2026-10-15): short ids resolve everywhere; get_job / list_jobs answer compact by default ─────────────────────
section("R1 short ids (ids.ts) + the compact job");
{
  const { parseIdRef, resolveJobRef, resolveRunRef } = await import("@/lib/mcp/ids");
  const { jobCompact } = await import("@/lib/mcp/tools/read");
  ok("R1 parseIdRef: a uuid, a prefix, an output id (c- / p- / output_), junk", eq(
    ["5E35", "5e35a1b2-0000", "5e35/c-005", "5e35/p-012", "5e35/output_3", G_WAN.toUpperCase(), "fde5/x", "42", "cafe!"].map((x) => parseIdRef(x)),
    [{ kind: "hex", hex: "5e35" }, { kind: "hex", hex: "5e35a1b20000" }, { kind: "output", hex: "5e35", n: 5 }, { kind: "output", hex: "5e35", n: 12 }, { kind: "output", hex: "5e35", n: 3 },
      { kind: "uuid", uuid: G_WAN }, null, null, null]));
  const rdb = new FakeDb();
  const RUN = "5e35aaaa-0000-4000-8000-000000000001";
  const RUN2 = "5e35bbbb-0000-4000-8000-000000000002";
  const SOLO = "7c1d0000-0000-4000-8000-000000000003";
  const C1 = "c1000000-0000-4000-8000-000000000001";
  const C2 = "c2000000-0000-4000-8000-000000000002";
  const J1 = "e1000000-0000-4000-8000-000000000001";
  const J2 = "e2000000-0000-4000-8000-000000000002";
  const J3 = "e3000000-0000-4000-8000-000000000003";
  const runRow = (id: string, over: Obj = {}) => ({ id, user_id: U, parent_run_id: null, item_index: null, created_at: "2026-10-15T10:00:00Z", ...over });
  rdb.tables.workflow_runs = [
    runRow(RUN), runRow(RUN2, { created_at: "2026-10-15T11:00:00Z" }), runRow(SOLO),
    runRow(C1, { parent_run_id: RUN, item_index: 0 }), runRow(C2, { parent_run_id: RUN, item_index: 1 }),
    { ...runRow("5e35cccc-0000-4000-8000-000000000009"), user_id: OTHER },
  ];
  rdb.tables.workflow_steps = [
    { run_id: C1, generation_id: J1, generation_ids: null, created_at: "2026-10-15T10:01:00Z" },
    { run_id: C2, generation_id: J2, generation_ids: null, created_at: "2026-10-15T10:01:00Z" },
    { run_id: SOLO, generation_id: J3, generation_ids: null, created_at: "2026-10-15T10:01:00Z" },
  ];
  rdb.tables.generations = [
    gen(J1, { image_urls: [`${S}/v1.mp4`], params: { wan: true, workflow: { runId: C1, stepId: "s", key: "video", attempt: 1, itemIndex: 0 } } }),
    gen(J2, { image_urls: [`${S}/v2.mp4`], params: { wan: true } }),
    gen(J3, { mode: "swap", image_urls: [`${S}/p3.png`], params: {} }),
  ];
  const a = rdb as unknown as SupabaseClient;
  const run = (raw: string) => resolveRunRef(a, U, raw).catch((e: Error) => `ERR ${e.message}`);
  const job = (raw: string) => resolveJobRef(a, U, raw).catch((e: Error) => `ERR ${e.message}`);
  const amb = await run("5e35");
  ok("R1 a run prefix that matches two of the user's runs → refused in words (another user's run never counts)", /^ERR "5e35" matches 2 of your runs \(5e35bbbb · 5e35aaaa\) — give more of the id\.$/.test(String(amb)), amb);
  ok("R1 runs: more hex = the run; \"5e35aaaa/c-002\" = item 2 (the child); a single run's /c-001 = itself; no item 3 → words",
    eq(await Promise.all([run("5e35a"), run("5e35aaaa/c-002"), run("7c1d/c-001"), run("5e35aaaa/c-003"), run("7c1d/c-002"), run("ffff")]),
      [RUN, C2, SOLO, `ERR Run 5e35 has 2 items — there is no item 3 ("5e35aaaa/c-003").`, `ERR Run 7c1d is not a batch — "7c1d/c-002" names an item; give the run id alone.`, `ERR No run "ffff" in this account (list_runs has yours).`]),
    await Promise.all([run("5e35a"), run("5e35aaaa/c-002"), run("7c1d/c-001"), run("5e35aaaa/c-003"), run("7c1d/c-002"), run("ffff")]));
  ok("R1 jobs: an output id = the item's job; a job's own prefix; a single-output run's id = its job; a batch's id → words",
    eq(await Promise.all([job("5e35aaaa/c-001"), job("5e35a/p-002"), job("e3"), job("e300"), job("7c1d"), job("5e35a"), job(J2)]),
      [J1, J2, `ERR "e3" is not a job id — give the uuid, its first 4+ hex ("5e35") or an output id ("5e35/c-005").`, J3, J3,
        "ERR Run 5e35 has 2 outputs — give one of them: 5e35/c-001, 5e35/c-002.", J2]),
    await Promise.all([job("5e35aaaa/c-001"), job("5e35a/p-002"), job("e3"), job("e300"), job("7c1d"), job("5e35a"), job(J2)]));
  // over the protocol: get_job takes the output id, answers compact; full: true the whole view
  const rm = await connect(ctxOf(rdb, DEADLINE));
  const g1 = await rm.call("get_job", { id: "5e35aaaa/c-001" });
  const sg = g1.structuredContent as Obj;
  ok("R1 get_job \"5e35aaaa/c-001\" → item 1's job, compact: id, short_id, status, kind, output_urls + poster, cost, the run it belongs to; no prompt / settings / job",
    !g1.isError && sg.id === J1 && sg.short_id === "e100" && sg.kind === "video" && eq(sg.output_urls, [`${S}/v1.mp4`]) && sg.poster === `${S}/v1.mp4.poster.jpg` &&
      eq(sg.workflow_run, { run_id: C1, item_index: 0 }) && !("prompt" in sg) && !("settings" in sg) && !("job" in sg), sg);
  const g2 = await rm.call("get_job", { id: "5e35aaaa/c-001", full: true });
  ok("R1 get_job full: true → the whole view (settings, via, the Job)", !g2.isError && "settings" in (g2.structuredContent as Obj) && "job" in (g2.structuredContent as Obj), Object.keys(g2.structuredContent as Obj));
  const g3 = await rm.call("get_job", { id: "5e35" });
  ok("R1 get_job on an ambiguous prefix → isError, the words", g3.isError === true && /matches 2 of your runs/.test(textOf(g3)), textOf(g3));
  const lj = (await rm.call("list_jobs", {})).structuredContent as Obj;
  ok("R1 list_jobs compact rows: no settings / via / references; full: true brings them",
    (lj.jobs as Obj[]).length === 3 && (lj.jobs as Obj[]).every((j) => !("settings" in j) && !("via" in j) && !("references" in j)) &&
      ((await rm.call("list_jobs", { full: true })).structuredContent as { jobs: Obj[] }).jobs.every((j) => "settings" in j), lj.jobs);
  ok("R1 jobCompact on a Wan row: the poster beside the video, the cost, no prompt", (() => {
    const c = jobCompact(wanRow as unknown as GenRow);
    return c.poster === `${(wanRow.image_urls as string[])[0]}.poster.jpg` && (c.cost as Obj).key_usd === 0.36 && !("prompt" in c);
  })());
  await rm.close();
}

// ── TM1 (2026-11-04 — docs/TEAM.md): mark_done / unmark_done through a token sign the mark with the token's PERSON
//    (source_marks.marked_by — dbMarks' { by }; team.ts actorOf: null before phase-by / without a person) ──
section("TM1 marks signed by the token's person");
{
  const PERSON = "99999999-9999-4999-8999-999999999999";
  marksTeams.length = 0;
  await mcp.call("list_trending", {});
  ok("TM1 the golden's own ctx (no person) → the marks store gets { by: null }", marksTeams.length > 0 && marksTeams.every((t) => (t.by ?? null) === null), marksTeams);
  const tm = await connect({ ...ctxOf(db, DEADLINE), actorId: PERSON, actorColumns: true, role: "manager" } as McpCtx);
  marksTeams.length = 0;
  const m = await tm.call("mark_done", { source: { network: "instagram", post_id: "TM1" }, character_id: CLEO });
  ok("TM1 mark_done through a member's token → the marks store is asked with { by: the person }", !m.isError && marksTeams.length > 0 && marksTeams.every((t) => t.by === PERSON), { err: textOf(m), marksTeams });
  await tm.call("unmark_done", { source: { network: "instagram", post_id: "TM1" }, character_id: CLEO });
  const pre = await connect({ ...ctxOf(db, DEADLINE), actorId: PERSON, actorColumns: false } as McpCtx);
  marksTeams.length = 0;
  await pre.call("list_trending", {});
  ok("TM1 before phase-by (actorColumns false) → { by: null }", marksTeams.length > 0 && marksTeams.every((t) => (t.by ?? null) === null), marksTeams);
  await tm.close();
  await pre.close();
}

await mcp.close();
console.log(`${pass}/${total} mcp read checks${pass === total ? "" : " — FAILED"}`);
process.exit(pass === total ? 0 : 1);
