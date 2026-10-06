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
//   F  read tools over the protocol: list_characters (every version, has_face), list_wardrobe (kinds, folders),
//      trim_clip's refusal before ffmpeg, reconcile on an empty account, presign_upload (the route's rules and key;
//      signing is local — throwaway R2 credentials below, nothing is uploaded)
//   npx tsx scripts/mcp-read-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { GenRow } from "@/lib/jobs";
import { READ_SHAPES, jobSummary, jobView, listJobs, registerRead, waitForJob } from "@/lib/mcp/tools/read";
import { TRENDING_SHAPES, registerTrendingWith, type TrendingDeps } from "@/lib/mcp/tools/trending";
import { PROMPT_SHAPES, registerPromptWith, writeVideoPrompt, type PromptDeps } from "@/lib/mcp/tools/prompt";
import { buildWanJob } from "@/lib/mcp/wanJobBuild";
import { McpRefusal, type Guard, type McpCtx } from "@/lib/mcp/types";
import { estWanUsd } from "@/lib/pricing";
import { TrendingSourceError } from "@/lib/trending/errors";
import type { TrendingSource } from "@/lib/trending/source";
import type { TrendingItem, TrendingPage, TrendingQuery } from "@/lib/trending/types";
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
    ward(OUTFIT, "outfit", "gym", wpic("outfit", "dress"), "gym set"),
    ward(BG, "background", "beach", wpic("background", "beach"), "beach"),
    ward(MISC_CAR, "misc", "cars", wpic("misc", "porsche"), "porsche"),
    ward(MISC_BAG, "misc", "bags/black", wpic("misc", "bag"), "black bag"),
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
const promptDeps: PromptDeps = {
  build: buildWanJob,
  analyze: async (_job, deadline) => {
    spies.analyze++;
    spies.deadline = deadline;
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
const items: Record<string, TrendingItem> = {};
const calls: { list: TrendingQuery[]; setModelsDone: [string, string[]][]; setStatus: [string, string][]; copy: number } = { list: [], setModelsDone: [], setStatus: [], copy: 0 };
let feedDown: TrendingSourceError | null = null;
let patchAnswer: "ok" | "unsupported" = "ok";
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
      return { countries: [], networks: [], tags: [], models: [], added_by: [] };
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
      calls.setModelsDone.push([id, names]);
      return patchAnswer;
    },
  };
};
const trendingDeps: TrendingDeps = {
  source: () => fakeSource(),
  copy: async (_userId, it, which) => {
    calls.copy++;
    if (copyFails) throw copyFails;
    const idx = which === "all" ? it.media.map((_, i) => i) : [...new Set(which)].filter((n) => n < it.media.length);
    return idx.map((n) => ({ id: it.id, url: `${S}/uploads/${U}/trending/${it.id.replace(/[^A-Za-z0-9_-]/g, "_")}/${n}.${it.media[n].kind === "video" ? "mp4" : "jpg"}`, kind: it.media[n].kind, width: 1080, height: 1920, seconds: it.media[n].duration_seconds, name: `anna-${n + 1}`, bytes: 1234 }));
  },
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
    "copy_trending_media", "get_job", "get_trending_item", "list_characters", "list_jobs", "list_profile_library", "list_profiles",
    "list_trending", "list_wardrobe", "mark_trending", "presign_upload", "reconcile", "trim_clip", "wait_for_job", "write_video_prompt",
  ];
  ok("B the 15 read-slice tools, no more", eq(names, want), names);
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
  const one = await mcp.call("get_trending_item", { id: "C3" });
  ok("E get_trending_item", ((one.structuredContent as Obj).item as Obj).id === "C3" && eq(((one.structuredContent as Obj).item as Obj).models_done, ["Aria"]));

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

// ── F. read tools over the protocol ──────────────────────────────────────────
section("F list_characters, list_wardrobe, trim_clip, reconcile");
{
  const ch = await mcp.call("list_characters");
  const list = (ch.structuredContent as Obj).characters as Obj[];
  ok("F the user's characters only, newest first", eq(list.map((c) => c.name), ["Aria", "Bea", "Cleo"]), list.map((c) => c.name));
  const aria = list[0];
  const faces = (aria.assets as Obj).face as Obj[];
  ok("F every face version (id, url, name, is_default, sort), in sort order", eq(faces.map((f) => [f.id, f.is_default, f.sort]), [[FACE1, true, 0], [FACE2, false, 1]]) && faces[1].url === pic(ARIA, "face2"), faces);
  ok("F default_assets + default_outfit (with its folder)", (aria.default_assets as Obj).face === FACE1 && eq(aria.default_outfit, { id: OUTFIT, name: "gym set", url: wpic("outfit", "dress"), folder: "gym" }), { d: aria.default_assets, o: aria.default_outfit });
  ok("F a character without a face: has_face false", list[2].has_face === false && list[0].has_face === true && (list[2].default_assets as Obj).face === null, list[2]);

  const all = await mcp.call("list_wardrobe", {});
  const w = all.structuredContent as Obj;
  ok("F list_wardrobe all: the user's items only, every kind", (w.items as Obj[]).length === 4 && eq(Object.keys(w.folders as Obj), ["outfit", "background", "misc"]), w);
  ok("F folders per kind (ancestors included)", eq((w.folders as Obj).misc, ["bags", "bags/black", "cars"]) && eq((w.folders as Obj).outfit, ["gym"]), w.folders);
  const bags = await mcp.call("list_wardrobe", { kind: "misc", folder: "bags" });
  ok("F kind misc + folder bags (subfolders included)", eq(((bags.structuredContent as Obj).items as Obj[]).map((i) => i.id), [MISC_BAG]) && eq(Object.keys((bags.structuredContent as Obj).folders as Obj), ["misc"]), bags.structuredContent);
  const badFolder = await mcp.call("list_wardrobe", { folder: "a/../b" });
  ok("F an invalid folder → words", badFolder.isError === true && /not valid/.test(textOf(badFolder)), textOf(badFolder));

  const trim = await mcp.call("trim_clip", { url: "https://evil.example/c.mp4" });
  ok("F trim_clip: not our file → words (before any ffmpeg)", trim.isError === true && textOf(trim).startsWith("The clip must be one of your uploaded files.") && /copy_trending_media/.test(textOf(trim)), textOf(trim));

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
  ok("F presign: no extension → the route's default (.png / .mp4)", (await scoped({ filename: "noext", content_type: "image/png", size_bytes: 9 })).endsWith(".png") && (await scoped({ filename: "noext", content_type: "video/webm", size_bytes: 9 })).endsWith(".mp4"));

  const empty = await connect(ctxOf(new FakeDb()));
  const rec = await empty.call("reconcile");
  // the whole answer is { generations } — the describes half went with the Describe page (2026-10-06)
  ok("F reconcile on an account with nothing in flight: { generations } only", !rec.isError && eq(rec.structuredContent, { generations: { checked: 0, completed: 0, failed: 0, skipped: 0 } }), rec.structuredContent);
  const noChars = await empty.call("list_characters");
  ok("F list_characters on an empty account", eq(noChars.structuredContent, { characters: [], count: 0 }), noChars.structuredContent);
  await empty.close();
}

await mcp.close();
console.log(`${pass}/${total} mcp read checks${pass === total ? "" : " — FAILED"}`);
process.exit(pass === total ? 0 : 1);
