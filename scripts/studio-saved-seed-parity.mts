// SV-seed (2026-12-14; b the same day): run BY HAND, READ ONLY — the views answer's Saved seed (lib/saved/rowsOfFiles.ts
// readSeedRows by run id with the folders embedded, then seedOfRows kept to the DONE runs — the real code) against what the
// Studio's own browser reads answer for the same tiles (readRowsOfFiles over the tiles' files, then readSavedMarks over the
// rows found — the same two readers), on the production data. It is not part of the app and no golden runs it.
//   - the runs: `--runs <id,id,…>` (one account's engine tries, as a strip asks them) or `--recent <n>` (the account's
//     newest n top-level runs of the Studio's engines, any status); `--account <uuid>` = whose rows and marks are read.
//   - row security is played by the SQL: every generations / saved_items read is the account's rows only (the browser's
//     and the session client's `user_id = acting_account_id()`), the embed included (PostgREST's saved_items(folder_id)
//     as a json_agg of the account's marks of each row).
//   - the tiles' files: each engine run's child steps' output file (`swaps`, a map step: outputs.url / .image), the
//     carousel's slides and the video swap's video come from the same run outputs (counted, not compared, when absent).
//   - compared, file by file: the seed's row = the browser's row; the seed's folders for that row = the browser's (sorted);
//     a tile file the browser finds a row for that the seed lacks is a MISS (the browser then reads it as before — a miss
//     is no wrong tag, only a later one); a seed row the browser does not find is a DIFF.
// Reads through the Supabase Management API (SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF from the environment; nothing is
// printed of them). Every statement is a SELECT / WITH (checked before it is sent).
//     npx tsx scripts/studio-saved-seed-parity.mts --account <uuid> (--runs <ids> | --recent <n>)    (exit 0 = no DIFF)
import { readRowsOfFiles, readSeedRows, seedOfRows, SAVED_SEED_COLS, type RowsOfFilesClient, type SeedClient } from "@/lib/saved/rowsOfFiles";
import { readSavedMarks, type MarksReadClient } from "@/lib/saved/marksRead";

const TOKEN = process.env.SUPABASE_ACCESS_TOKEN;
const REF = process.env.SUPABASE_PROJECT_REF;
if (!TOKEN || !REF) throw new Error("SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF must be set");
const arg = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const account = arg("account") ?? "";
if (!UUID.test(account)) throw new Error("--account <uuid>");

async function sql<T = Record<string, unknown>>(query: string): Promise<T[]> {
  if (!/^\s*(select|with)\b/i.test(query)) throw new Error("read-only statements only");
  let res: Response;
  for (let wait = 2000; ; wait *= 2) {
    res = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    });
    if (res.status !== 429 || wait > 64_000) break; // the Management API's rate limit: wait and ask again
    await new Promise((r) => setTimeout(r, wait));
  }
  const body = (await res.json().catch(() => null)) as T[] | { message?: string } | null;
  if (!res.ok || !Array.isArray(body)) throw new Error(`query failed: HTTP ${res.status} ${(body as { message?: string } | null)?.message ?? ""}`.trim());
  return body;
}
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** the two readers' queries as SQL, the account's rows only (row security) */
let reads = 0;
const client: RowsOfFilesClient & MarksReadClient & SeedClient = {
  from(table: string) {
    if (table === "generations")
      return {
        select: (cols: string) => ({
          is: (col: string, v: null) => ({
            filter: (fcol: string, op: string, arr: string) => {
              if (cols !== "id, image_urls" || col !== "archived_at" || v !== null || fcol !== "image_urls" || op !== "ov") throw new Error("unexpected generations read");
              reads++;
              return sql(`select id, image_urls from generations where user_id = ${lit(account)} and archived_at is null and image_urls && ${lit(arr)}::text[]`).then((data) => ({ data, error: null }));
            },
          }),
          // SV-seed b: by run id, saved_items(folder_id) embedded — the account's marks of each row (row security)
          in: (col: string, ids: string[]) => ({
            is: (icol: string, v: null) => {
              if (cols !== SAVED_SEED_COLS || col !== "run_id" || icol !== "archived_at" || v !== null || !ids.every((x) => UUID.test(x))) throw new Error("unexpected generations read");
              reads++;
              return sql(
                `select g.id, g.run_id, g.image_urls, coalesce((select json_agg(json_build_object('folder_id', s.folder_id)) from saved_items s where s.generation_id = g.id and s.user_id = ${lit(account)}), '[]'::json) as saved_items from generations g where g.user_id = ${lit(account)} and g.archived_at is null and g.run_id = any(array[${ids.map(lit).join(",")}]::text[])`,
              ).then((data) => ({ data, error: null }));
            },
          }),
        }),
      };
    if (table === "saved_items")
      return {
        select: (cols: string) => ({
          in: (col: string, ids: string[]) => {
            if (cols !== "generation_id, folder_id" || col !== "generation_id" || !ids.every((x) => UUID.test(x))) throw new Error("unexpected saved_items read");
            reads++;
            return sql(`select generation_id, folder_id from saved_items where user_id = ${lit(account)} and generation_id = any(array[${ids.map(lit).join(",")}]::uuid[])`).then((data) => ({ data, error: null }));
          },
        }),
      };
    throw new Error(`unexpected table ${table}`);
  },
} as never;

const ENGINES = ["describe-generate", "character-swap", "krea2-i2i", "qwen21-swap", "builtin:carousel", "character-swap-video", "happywan-swap", "voice-engine", "seedance-creative"];
type Run = { id: string; workflow_slug: string | null; status: string; outputs: unknown };
const runIds = (arg("runs") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const recent = Number(arg("recent") ?? 0);
if (!runIds.length && !(recent > 0)) throw new Error("--runs <ids> or --recent <n>");
if (!runIds.every((x) => UUID.test(x))) throw new Error("--runs: run ids");
const runs = await sql<Run>(
  runIds.length
    ? `select id, workflow_slug, status, outputs from workflow_runs where user_id = ${lit(account)} and id = any(array[${runIds.map(lit).join(",")}]::uuid[])`
    : `select id, workflow_slug, status, outputs from workflow_runs where user_id = ${lit(account)} and parent_run_id is null and workflow_slug = any(array[${ENGINES.map(lit).join(",")}]) order by created_at desc limit ${Math.min(60, Math.round(recent))}`,
);
// the tiles' files: the map steps' output files (Character swap · Describe & generate · Krea 2 · Qwen: `swaps`), and for
// the carousel and the video swap the files their run outputs name (their tiles read the run's view of those)
const steps = await sql<{ run_id: string; outputs: { url?: unknown; image?: unknown } | null }>(
  `select run_id, outputs from workflow_steps where run_id = any(array[${runs.map((r) => lit(r.id)).join(",") || "null"}]::uuid[]) and map_index is not null and key = 'swaps'`,
);
const tileFiles = new Set<string>();
const own = (v: unknown): v is string => typeof v === "string" && /^https?:\/\//.test(v);
const filesOf = (v: unknown, out: Set<string>) => {
  if (own(v)) out.add(v);
  else if (Array.isArray(v)) for (const x of v) filesOf(x, out);
  else if (v && typeof v === "object") for (const x of Object.values(v)) filesOf(x, out);
};
for (const s of steps) for (const u of [s.outputs?.url, s.outputs?.image]) if (own(u)) tileFiles.add(u);
for (const r of runs) if (r.status === "done" && (r.workflow_slug === "builtin:carousel" || r.workflow_slug === "character-swap-video")) filesOf(r.outputs, tileFiles);

// the route's way: ONE read by the asked run ids, then only the rows of this account's DONE runs (the runs read above is
// the account's own, as the route's is)
const t0 = performance.now();
const seedRows = await readSeedRows(client, runs.map((r) => r.id));
const seed = seedOfRows(seedRows, new Set(runs.filter((r) => r.status === "done").map((r) => r.id.toLowerCase())));
const seedMs = performance.now() - t0;
const seedReads = reads;
const browserRows = await readRowsOfFiles(client, [...tileFiles].sort());
const browserMarks = await readSavedMarks(client, [...new Set(browserRows.values())]);
const byStatus: Record<string, number> = {};
for (const r of runs) byStatus[`${r.workflow_slug}:${r.status}`] = (byStatus[`${r.workflow_slug}:${r.status}`] ?? 0) + 1;

let same = 0;
let miss = 0;
let diff = 0;
const notes: string[] = [];
for (const f of [...tileFiles].sort()) {
  const b = browserRows.get(f);
  const s = seed.rows[f];
  if (!s) {
    if (b) {
      miss++;
      notes.push(`MISS ${f.slice(-60)} (browser row ${b.slice(0, 8)})`);
    }
    continue;
  }
  const bf = [...(browserMarks.get(b ?? "") ?? [])].sort().join(",");
  const sf = [...(seed.marks[s] ?? [])].sort().join(",");
  if (s === b && sf === bf) same++;
  else {
    diff++;
    notes.push(`DIFF ${f.slice(-60)} seed ${s.slice(0, 8)} [${sf}] vs browser ${(b ?? "none").slice(0, 8)} [${bf}]`);
  }
}
const tilesWithRow = [...tileFiles].filter((f) => browserRows.has(f)).length;
const tagged = [...tileFiles].filter((f) => (browserMarks.get(browserRows.get(f) ?? "") ?? []).length).length;
console.log(JSON.stringify({ runs: runs.length, byStatus, seedRowsRead: seedRows.length, seedFiles: Object.keys(seed.rows).length, seedRows: new Set(Object.values(seed.rows)).size, seedRowsInFolders: Object.keys(seed.marks).length, seedReads, seedMs: Math.round(seedMs), tileFiles: tileFiles.size, tilesWithRow, tilesInAFolder: tagged, same, miss, diff }, null, 1));
for (const n of notes.slice(0, 20)) console.log(n);
process.exit(diff ? 1 : 0);
