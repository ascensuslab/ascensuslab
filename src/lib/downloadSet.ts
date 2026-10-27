// Download a selection (DL1, 2026-10-27 — opus5-changes/2026-10-27-download-set/BRIEF.md; docs/HAIRLINE_2026-10.md §12).
// Daniel: "when content is selected basically … have an option to download too". PURE and CLIENT-SAFE: the client flow
// (src/components/feed/useDownloadSet.ts), the route (POST /api/export/zip) and scripts/feed-ui-golden.mts read it.
//   the plan       the route's free answer: every file of the set (its "<id>#n", our storage URL, its name, its bytes)
//   zipBatches     the plan's files cut into zips IN ORDER: at most 50 files and 500 MB a zip (a file over the byte cap
//                  goes alone in its own zip — a zip is never refused for one big video)
//   isSingle       exactly one file → it downloads directly (the original, as the lightbox's Download does), no zip
//   downloadWords  the toast's line for several zips ("Downloading 120 files in 3 zips"); one zip → none
//   readDownloadBody  the route's body: { ids | saved, plan?, first?, of?, pattern? } → what it asks, or the words refusing it
import { ZIP_MAX_FILES } from "@/lib/zip";

/** one file of the plan: "<row id>#<n>" (or "<saved reel id>#<n>"), our storage URL, its name in the zip, its size */
export type PlanFile = { id: string; url: string; name: string; bytes: number | null };
export type DownloadPlan = { files: PlanFile[]; skipped: { id: string; why: string }[]; pattern: string };

/** a zip's byte cap on the client side of the cut (the server's own ceiling is ZIP_MAX_BYTES, 3 GiB) */
export const DOWNLOAD_MAX_BYTES = 500 * 1024 * 1024;
/** how many ids one plan reads (a Select all on a long Feed) */
export const PLAN_MAX_IDS = 200;

/** The files cut into zips in order (see the header). `bytes` null counts 0. Pure. */
export function zipBatches<F extends { bytes: number | null }>(files: readonly F[], cap: { maxFiles: number; maxBytes: number } = { maxFiles: ZIP_MAX_FILES, maxBytes: DOWNLOAD_MAX_BYTES }): F[][] {
  const out: F[][] = [];
  let cur: F[] = [];
  let size = 0;
  for (const f of files) {
    const b = Math.max(0, f.bytes ?? 0);
    if (b > cap.maxBytes) {
      if (cur.length) out.push(cur);
      out.push([f]);
      cur = [];
      size = 0;
      continue;
    }
    if (cur.length && (cur.length >= cap.maxFiles || size + b > cap.maxBytes)) {
      out.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(f);
    size += b;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** exactly one file: the direct download (no zip) */
export const isSingle = (plan: Pick<DownloadPlan, "files">): boolean => plan.files.length === 1;

const count = (n: number) => n.toLocaleString("en-US");
/** the toast's line for a download of several zips; one zip (or none) → null */
export function downloadWords(n: number, zips: number): string | null {
  if (zips <= 1) return null;
  return `Downloading ${count(n)} ${n === 1 ? "file" : "files"} in ${count(zips)} zips`;
}
/** the line for the set's rows that are not done (running / failed — left out of the zip) */
export const leftOutWords = (n: number): string => `${count(n)} not finished, left out`;

/** the route's refusals in words (the toast shows them) */
export const DOWNLOAD_ERR = {
  body: `Send { ids: [job ids] } or { saved: [reel ids] } — 1 to ${PLAN_MAX_IDS}, "<id>#<n>" for one output.`,
  notYours: "Some of these are not in your account — nothing was zipped.",
  tooMany: `Ask for at most ${ZIP_MAX_FILES} files a zip`,
  nothing: "Nothing finished to download",
} as const;

const UUID_HASH = /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})(?:#([1-9][0-9]{0,2}))?$/;
/** a saved reel's id (the trending store's ITEM_ID_RE) + "#n" */
const ITEM_HASH = /^((?=[^#]*[A-Za-z0-9])[A-Za-z0-9._:-]{1,200})(?:#([1-9][0-9]{0,2}))?$/;
const PATTERNS = ["{n}_{character}_{tag}", "{n}_{source}_{tag}"] as const;

export type DownloadBody = {
  /** what the ids are: generation rows (the Feed, the Trash) or saved reels (Saved) */
  kind: "rows" | "saved";
  wants: { id: string; output: number | null }[];
  plan: boolean;
  /** a later zip of the same download: the number its first file takes, the files in all, the plan's pattern */
  first: number;
  of: number | null;
  pattern: string | null;
};
const posInt = (v: unknown, max: number): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= max ? v : null);

/** The body as sent → what it asks, or the words refusing it (400). Pure. */
export function readDownloadBody(raw: unknown): DownloadBody | { error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: DOWNLOAD_ERR.body };
  const b = raw as Record<string, unknown>;
  const rows = b.ids !== undefined;
  const list = rows ? b.ids : b.saved;
  if ((b.ids !== undefined && b.saved !== undefined) || !Array.isArray(list) || !list.length || list.length > PLAN_MAX_IDS) return { error: DOWNLOAD_ERR.body };
  const re = rows ? UUID_HASH : ITEM_HASH;
  const wants: DownloadBody["wants"] = [];
  for (const v of list) {
    const m = typeof v === "string" ? re.exec(v.trim()) : null;
    if (!m) return { error: DOWNLOAD_ERR.body };
    wants.push({ id: rows ? m[1].toLowerCase() : m[1], output: m[2] ? Number(m[2]) : null });
  }
  if (b.plan !== undefined && b.plan !== true) return { error: DOWNLOAD_ERR.body };
  const first = b.first === undefined ? 1 : posInt(b.first, 100_000);
  const of = b.of === undefined ? null : posInt(b.of, 100_000);
  if (first === null || (b.of !== undefined && of === null)) return { error: DOWNLOAD_ERR.body };
  const pattern = b.pattern === undefined ? null : (PATTERNS as readonly unknown[]).includes(b.pattern) ? (b.pattern as string) : undefined;
  if (pattern === undefined) return { error: DOWNLOAD_ERR.body };
  return { kind: rows ? "rows" : "saved", wants, plan: b.plan === true, first, of, pattern };
}
