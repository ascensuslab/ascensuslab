// The rows of outputs known by their FILES (SV2, 2026-12-03; moved out of components/feed/useSavedMarks.ts unchanged on
// 2026-12-14, SV-seed, as marksRead.ts was for F1): generations (id, image_urls) not archived whose image_urls overlap
// ≤ ROWS_OF_FILES_MAX files a read. ONE reader: useSavedFiles reads with the browser's client, the Studio's views read
// (GET /api/workflows/runs?views=1&saved=1) with the server's SESSION client (row security decides, as in the browser;
// never the service role). No client import here.
//
// SV-seed: the views answer's `saved` — the rows of the DONE runs' output files and their folders, read beside the
// steps read on a hook's FIRST views read only; the Studio shows it as a first paint until useSavedFiles' and
// useSavedMarks' own reads answer (withFirstMarks).

import { readSavedMarks, type MarksReadClient } from "@/lib/saved/marksRead";
import { readInLanes } from "@/lib/parallel";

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

// ── SV-seed (2026-12-14) ─────────────────────────────────────────────────────────────────────────────────────────
/** the views answer's first paint of the Saved tags: file → its row, row → the folders that hold it (only rows in a
 *  folder are listed; a row found with no folder is in `rows` alone) */
export type SavedSeed = { rows: Record<string, string>; marks: Record<string, string[]> };
/** the most files one seed reads (4 reads of ROWS_OF_FILES_MAX); the rest are read by the browser as before */
export const SAVED_SEED_FILES_MAX = 200;
/** the reads of one seed side by side */
export const SAVED_SEED_LANES = 4;
const HTTP_RE = /^https?:\/\//;

/** the files the seed reads: every http(s) string in the outputs of the runs that are `done` (a live run's outputs are
 *  not written yet; failed / cancelled / paused runs show no file), in the runs' order, once each, at most
 *  SAVED_SEED_FILES_MAX. Pure. */
export function seedFilesOf(runs: readonly { status: string; outputs: unknown }[]): string[] {
  const out = new Set<string>();
  const walk = (v: unknown): void => {
    if (out.size >= SAVED_SEED_FILES_MAX) return;
    if (typeof v === "string") {
      if (HTTP_RE.test(v)) out.add(v);
    } else if (Array.isArray(v)) {
      for (const x of v) walk(x);
    } else if (v && typeof v === "object") {
      for (const x of Object.values(v as Record<string, unknown>)) walk(x);
    }
  };
  for (const r of runs) if (r.status === "done") walk(r.outputs);
  return [...out];
}

/** the seed of `files`: their rows (ROWS_OF_FILES_MAX a read, SAVED_SEED_LANES side by side, joined in the files' order
 *  — the same answer as one read after the other), then those rows' marks (readSavedMarks). A failed read throws. */
export async function readSavedSeed(client: RowsOfFilesClient & MarksReadClient, files: readonly string[]): Promise<SavedSeed> {
  const parts: string[][] = [];
  for (let i = 0; i < files.length; i += ROWS_OF_FILES_MAX) parts.push(files.slice(i, i + ROWS_OF_FILES_MAX));
  const answers = await readInLanes(parts, SAVED_SEED_LANES, async (part) => [await readRowsOfFiles(client, part)]);
  const rows: Record<string, string> = {};
  for (const a of answers) for (const [f, r] of a) if (!(f in rows)) rows[f] = r;
  const ids = [...new Set(Object.values(rows))];
  const marks: Record<string, string[]> = {};
  if (ids.length) for (const [r, folders] of await readSavedMarks(client, ids)) if (folders.length) marks[r] = folders;
  return { rows, marks };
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
