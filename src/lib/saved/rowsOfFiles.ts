// The rows of outputs known by their FILES (SV2, 2026-12-03; moved out of components/feed/useSavedMarks.ts unchanged on
// 2026-12-14, SV-seed, as marksRead.ts was for F1): generations (id, image_urls) not archived whose image_urls overlap
// ≤ ROWS_OF_FILES_MAX files a read. ONE reader: useSavedFiles reads with the browser's client, the Studio's views read
// (GET /api/workflows/runs?views=1&saved=1) with the server's SESSION client (row security decides, as in the browser;
// never the service role). No client import here.
//
// SV-seed: the views answer's `saved` — the rows the DONE runs wrote and their folders (b, 2026-12-14: ONE read by run
// id, started with the views read beside its runs and steps reads), on a hook's FIRST views read only; the Studio shows
// it as a first paint until useSavedFiles' and useSavedMarks' own reads answer (withFirstMarks).


/** the most files one read asks for */
export const ROWS_OF_FILES_MAX = 50;
/** a client as the rows read calls it (the browser's, the server's session client, a golden's fake) */
export type RowsOfFilesClient = {
  from: (table: "generations") => {
    select: (cols: string) => { is: (col: "archived_at", v: null) => { filter: (col: "image_urls", op: "ov", v: string) => PromiseLike<{ data: unknown; error: { message: string } | null }> } };
  };
};

/** files as a Postgres array literal, each quoted (a URL may hold a comma) — the store's rowIdsOfUrls does the same */
export const arrayLiteral = (files: readonly string[]) => `{${files.map((u) => `"${u.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",")}}`;

/** each of `urls` that a row holds → that row's id (the first row read that holds it); a failed read throws */
export async function readRowsOfFiles(client: RowsOfFilesClient, urls: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const want = new Set(urls);
  for (let i = 0; i < urls.length; i += ROWS_OF_FILES_MAX) {
    const { data, error } = await client.from("generations").select("id, image_urls").is("archived_at", null).filter("image_urls", "ov", arrayLiteral(urls.slice(i, i + ROWS_OF_FILES_MAX)));
    if (error) throw error;
    for (const r of (data ?? []) as { id: string; image_urls: string[] | null }[]) for (const u of r.image_urls ?? []) if (want.has(u) && !out.has(u)) out.set(u, r.id);
  }
  return out;
}

// ── SV-seed (2026-12-14; b: one read by run id) ───────────────────────────────────────────────────────────────
/** the views answer's first paint of the Saved tags: file → its row, row → the folders that hold it (only rows in a
 *  folder are listed; a row found with no folder is in `rows` alone) */
export type SavedSeed = { rows: Record<string, string>; marks: Record<string, string[]> };
/** the most run ids one seed read asks for (the views read's own cap) */
export const SAVED_SEED_RUNS_MAX = 100;
/** what the seed read selects: the row, its run, its files, and its folders embedded (saved_items → generations) */
export const SAVED_SEED_COLS = "id, run_id, image_urls, saved_items(folder_id)";
/** a row as the seed read answers it */
export type SeedRow = { id: string; run_id: string | null; image_urls: string[] | null; saved_items: { folder_id: string }[] | null };
/** a client as the seed read calls it (the server's session client, a golden's fake) */
export type SeedClient = {
  from: (table: "generations") => {
    select: (cols: string) => { in: (col: "run_id", ids: string[]) => { is: (col: "archived_at", v: null) => PromiseLike<{ data: unknown; error: { message: string } | null }> } };
  };
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** SV-seed b: the rows the asked runs wrote, with their folders, in ONE read by run id (generations.run_id — OP11's
 *  `generations_user_run_id_idx`, used under row security): not archived; row security answers the account's rows and
 *  its own folders only. Asked as the views read starts, beside its runs read. A failed read throws. */
export async function readSeedRows(client: SeedClient, runIds: readonly string[]): Promise<SeedRow[]> {
  const ids = [...new Set(runIds.map((s) => s.trim().toLowerCase()).filter((s) => UUID_RE.test(s)))].slice(0, SAVED_SEED_RUNS_MAX);
  if (!ids.length) return [];
  const { data, error } = await client.from("generations").select(SAVED_SEED_COLS).in("run_id", ids).is("archived_at", null);
  if (error) throw error;
  return (data ?? []) as SeedRow[];
}

/** the seed of the rows of the runs kept (`keep` = the runs this account's runs read returned that are DONE — a live
 *  run's partial rows never seed): each file → the first row read that holds it (as readRowsOfFiles builds it), each
 *  row in a folder → its folders, once each, in the read's order. Pure. */
export function seedOfRows(rows: readonly SeedRow[], keep: ReadonlySet<string>): SavedSeed {
  const out: SavedSeed = { rows: {}, marks: {} };
  for (const r of rows) {
    if (!r.run_id || !keep.has(r.run_id.toLowerCase())) continue;
    for (const u of r.image_urls ?? []) if (typeof u === "string" && !(u in out.rows)) out.rows[u] = r.id;
    const folders: string[] = [];
    for (const m of r.saved_items ?? []) if (m && typeof m.folder_id === "string" && !folders.includes(m.folder_id)) folders.push(m.folder_id);
    if (folders.length) out.marks[r.id] = folders;
  }
  return out;
}

/** a views answer's `saved`, checked: a clean seed, or null. Pure. */
export function savedSeedOf(v: unknown): SavedSeed | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const { rows, marks } = v as { rows?: unknown; marks?: unknown };
  const isRec = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
  if (!isRec(rows) || !isRec(marks)) return null;
  if (!Object.values(rows).every((r) => typeof r === "string" && !!r)) return null;
  if (!Object.values(marks).every((f) => Array.isArray(f) && f.every((x) => typeof x === "string" && !!x))) return null;
  return { rows: rows as Record<string, string>, marks: marks as Record<string, string[]> };
}

/** several hooks' seeds as one (a later one adds what the earlier ones lack). Pure. */
export function joinSavedSeeds(...seeds: readonly (SavedSeed | null | undefined)[]): SavedSeed | null {
  const have = seeds.filter((s): s is SavedSeed => !!s);
  if (!have.length) return null;
  if (have.length === 1) return have[0];
  const rows: Record<string, string> = {};
  const marks: Record<string, string[]> = {};
  for (const s of have) {
    for (const [f, r] of Object.entries(s.rows)) if (!(f in rows)) rows[f] = r;
    for (const [r, folders] of Object.entries(s.marks)) if (!(r in marks)) marks[r] = folders;
  }
  return { rows, marks };
}
