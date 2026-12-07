// Feed lite golden (OP8 · D1, 2026-12-07): the Feed's list reads take `params:params_lite` (src/lib/jobs.ts
// LITE_ROW_COLUMNS; supabase/op8-feed-params-lite-2026-12-07.sql). A lite row must draw the SAME tile as its whole row;
// the Lightbox reads the whole row on open (FeedNext). Offline for A–C; D reads real rows, read-only, when a .env.local
// with the service key is present (skipped otherwise).                    npm run feed:lite-golden (exit 0 = passed)
import { existsSync, readFileSync } from "node:fs";
import { LITE_ROW_COLUMNS, ROW_COLUMNS, isLiteParams, mergeRows, type GenRow, type Job } from "@/lib/jobs";
import { feedItemsOf, lightboxItemsOf, type FeedItem } from "@/components/feed/feedItems";
import { rowCharacterOf } from "@/lib/saved/model";
import { quickSaveHomeOf } from "@/components/feed/useSavedMarks";

let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) console.log(`ok   ${name}`);
  else {
    fail++;
    console.log(`FAIL ${name}\n     got  ${g.slice(0, 600)}\n     want ${w.slice(0, 600)}`);
  }
};
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** the SQL function params_lite, mirrored (the file is the source; D checks the mirror against the database) */
function liteOf(p: unknown): unknown {
  if (!isObj(p) || !isObj(p.run) || !(isObj(p.run.inputs) || isObj(p.run.sent))) return p;
  const pick = (o: unknown, keys: string[]) => Object.fromEntries(Object.entries(isObj(o) ? o : {}).filter(([k]) => keys.includes(k)));
  const { atlasKey: _k, ...top } = p;
  void _k;
  const { inputs, sent, estimate, ...run } = p.run;
  return {
    ...top,
    run: {
      ...run,
      ...(isObj(inputs) ? { inputs: pick(inputs, ["aspect_ratio", "ratio", "duration"]) } : {}),
      ...(isObj(sent) ? { sent: pick(sent, ["aspect_ratio", "duration"]) } : {}),
      ...(isObj(estimate) ? { estimate: estimate.usd == null ? {} : { usd: estimate.usd } } : {}),
      lite: true,
    },
  };
}

// ── A · the columns ──
eq("A1 the lite columns = the whole ones with params read through params_lite", LITE_ROW_COLUMNS, ROW_COLUMNS.replace(" params,", " params:params_lite,"));
eq("A2 isLiteParams", [isLiteParams({ run: { lite: true } }), isLiteParams({ run: {} }), isLiteParams(null), isLiteParams({ lite: true })], [true, false, false, false]);

// ── B · what a tile reads, whole vs lite (fixtures in the shapes the code reads) ──
const at = (m: number) => new Date(Date.UTC(2026, 11, 7, 10, m)).toISOString();
const run = (over: Obj = {}) => ({
  model: "openai/gpt-image-2.6/edit",
  name: "GPT Image 2.6 Edit",
  kind: "image",
  task: "edit",
  endpoint: "generateImage",
  resultPath: "prediction",
  inputs: { prompt: "a long prompt ".repeat(40), images: ["https://storage.ascensuslab.com/uploads/a/1.png", "https://storage.ascensuslab.com/uploads/a/2.png"], aspect_ratio: "2:3", quality: "medium" },
  sent: { prompt: "a long prompt ".repeat(40), image_urls: ["https://x/1.png"], aspect_ratio: "2:3", size: "1024x1536" },
  estimate: { usd: 0.037, row: "Medium · 1024×1536", text: "Medium · $0.037", unit: "/image", units: 1 },
  outputs: [{ url: "https://storage.ascensuslab.com/generations/u/r1/0.png", contentType: "image/png", bytes: 2_000_000 }],
  characterId: "c1",
  vertical: [],
  ...over,
});
const fixtures: GenRow[] = [
  { id: "00000000-0000-4000-8000-000000000001", provider_job_id: "p1", status: "completed", prompt: "p", mode: "model", model: "openai/gpt-image-2.6/edit", params: { run: run(), workflow: { runId: "11111111-0000-4000-8000-000000000001", stepId: "s", key: "run" }, atlasKey: { id: "k", name: "K", last4: "1234" } }, image_urls: ["https://storage.ascensuslab.com/generations/u/r1/0.png"], error: null, created_at: at(1), completed_at: at(2), character_id: null },
  { id: "00000000-0000-4000-8000-000000000002", provider_job_id: "p2", status: "completed", prompt: "p", mode: "model", model: "wan", params: { run: run({ model: "alibaba/wan-3.0/prime", name: "Wan 3.0 Prime", kind: "video", endpoint: "generateVideo", inputs: { prompt: "x", duration: 8, resolution: "720p", refers: [] }, sent: { duration: 8 } }) }, image_urls: ["https://storage.ascensuslab.com/generations/u/r2/0.mp4"], error: null, created_at: at(3), completed_at: at(4), character_id: "c2" },
  { id: "00000000-0000-4000-8000-000000000003", provider_job_id: "p3", status: "completed", prompt: "swap", mode: "swap", model: "qwen21-bfs", params: { swap: { canvasUrl: "https://storage.ascensuslab.com/u/c.png", refs: { head: "h" }, seed: 3 }, width: 1024, height: 1536 }, image_urls: ["https://storage.ascensuslab.com/generations/u/r3/0.png"], error: null, created_at: at(5), completed_at: at(6), character_id: "c3" },
  { id: "00000000-0000-4000-8000-000000000004", provider_job_id: "p4", status: "generating", prompt: "p", mode: "model", model: "m", params: { run: run({ outputs: [] }), progress: { phase: "rendering", pct: 40 } }, image_urls: null, error: null, created_at: at(7), completed_at: null, character_id: null },
];
const liteRows = (rows: GenRow[]): GenRow[] => rows.map((r) => ({ ...r, params: liteOf(r.params) as GenRow["params"] }));
/** an item as a tile and the page draw it: everything but the row itself (the job carries the params) */
const tileOf = (it: FeedItem) => {
  const { job, ...rest } = it;
  return { ...rest, character: rowCharacterOf({ character_id: job.characterId ?? null, params: job.params ?? null }), home: quickSaveHomeOf(job, [{ id: "c1", name: "Aria" }], [{ name: "Aria", character_id: "c1" }]) };
};
/** the Lightbox's item minus what it reads whole on open (Made from, Info) */
const lbOf = (items: FeedItem[]) => lightboxItemsOf(items, items).map(({ sources: _s, info: _i, ...rest }) => (void _s, void _i, rest));
const compare = (label: string, rows: GenRow[], lite: GenRow[]) => {
  const a = feedItemsOf(mergeRows([], rows), new Map());
  const b = feedItemsOf(mergeRows([], lite), new Map());
  eq(`${label}: the same tiles (${a.length})`, b.map(tileOf), a.map(tileOf));
  eq(`${label}: the same Lightbox items but Made from / Info (${a.length})`, lbOf(b), lbOf(a));
  return { a, b };
};
compare("B1 fixtures", fixtures, liteRows(fixtures));
eq("B2 a lite row is lite; a row with no run is left as it is", [isLiteParams(liteOf(fixtures[0].params)), liteOf(fixtures[2].params) === fixtures[2].params], [true, true]);
// OP8 D1 follow-up (the audit's ask): while a row is lite its Info has no setting rows and Made from is empty — nothing cut
// shown as if complete; the whole row (read on open) brings them back
{
  const whole = lightboxItemsOf(feedItemsOf(mergeRows([], [fixtures[0]]), new Map()), []);
  const lite = lightboxItemsOf(feedItemsOf(mergeRows([], liteRows([fixtures[0]])), new Map()), []);
  const labels = (rows: { label: string }[]) => rows.map((r) => r.label);
  const settingRows = (rows: { label: string }[]) => labels(rows).slice(labels(rows).indexOf("Model") + 1).filter((l) => !["Cost", "File"].includes(l));
  eq("B3 lite: Model shown, no setting rows; whole: its setting rows", [labels(lite[0].info).includes("Model"), settingRows(lite[0].info), settingRows(whole[0].info).length > 0], [true, [], true]);
  const wholeW = lightboxItemsOf(feedItemsOf(mergeRows([], [fixtures[1]]), new Map()), []);
  const liteW = lightboxItemsOf(feedItemsOf(mergeRows([], liteRows([fixtures[1]])), new Map()), []);
  eq("B4 lite: no Made from; whole: Made from as read", [lite[0].sources.length, liteW[0].sources.length, whole[0].sources.length + wholeW[0].sources.length > 0], [0, 0, true]);
}

// ── C · merging: whole over lite, lite over whole ──
const lite0 = liteRows([fixtures[0]])[0];
const lite3 = liteRows([fixtures[3]])[0];
const j0: Job[] = mergeRows([], [lite0]);
const whole0 = mergeRows(j0, [fixtures[0]]);
eq("C1 a whole read replaces a lite row", isLiteParams(whole0[0].params), false);
eq("C2 a later lite read leaves a FINISHED row whole", isLiteParams(mergeRows(whole0, [lite0])[0].params), false);
const live = mergeRows([], [fixtures[3]]);
const moved = { ...lite3, params: { ...(lite3.params as Obj), progress: { phase: "rendering", pct: 80 } } as GenRow["params"] };
eq("C3 a row still in flight takes the lite read (its progress lives in params)", (mergeRows(live, [moved])[0].params as Obj).progress, { phase: "rendering", pct: 80 });
const done = { ...lite0, status: "failed" as const };
eq("C4 a status change takes the new row", mergeRows(whole0, [done])[0].status, "error");

// ── D · real rows (read-only, service key; skipped without a .env.local) ──
const envPath = ".env.local";
if (!existsSync(envPath)) console.log("skip D (no .env.local)");
else {
  const env = Object.fromEntries(
    readFileSync(envPath, "utf8")
      .split("\n")
      .filter((l) => l.includes("="))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
  const { createClient } = await import("@supabase/supabase-js");
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data: prof } = await db.from("profiles").select("id, account_id").eq("username", "admin").maybeSingle();
  const account = (prof?.account_id as string | null) ?? (prof?.id as string | undefined);
  if (!account) console.log("skip D (no admin profile)");
  else {
    const read = (cols: string) => db.from("generations").select(cols).eq("user_id", account).is("archived_at", null).is("dismissed_at", null).order("created_at", { ascending: false }).limit(300);
    const [w, l] = await Promise.all([read(ROW_COLUMNS), read(LITE_ROW_COLUMNS)]);
    if (w.error || l.error) {
      fail++;
      console.log(`FAIL D read: ${w.error?.message ?? ""} ${l.error?.message ?? ""}`);
    } else {
      const whole = w.data as unknown as GenRow[];
      const lite = l.data as unknown as GenRow[];
      // jsonb keeps its keys sorted: compare with sorted keys
      const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon) : isObj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
      eq("D1 the database's params_lite = the mirror, every row", lite.map((r) => JSON.stringify(canon(r.params))), whole.map((r) => JSON.stringify(canon(liteOf(r.params)))));
      const bytes = (x: unknown) => JSON.stringify(x).length;
      console.log(`     ${whole.length} rows: whole ${bytes(whole)} B, lite ${bytes(lite)} B (newest 100: ${bytes(whole.slice(0, 100))} → ${bytes(lite.slice(0, 100))})`);
      compare("D2 the account's newest 300 rows", whole, lite);
    }
  }
}

console.log(fail ? `${fail} FAILED` : "all passed");
process.exit(fail ? 1 : 0);
