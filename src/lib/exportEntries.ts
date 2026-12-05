// The export ENTRIES — what a set of ids asks to be zipped, file by file. The MCP's export_zip and the session route
// POST /api/export/zip read the same rules. PURE (the goldens run it on fake rows).
//   exportEntries   generation rows + the ids asked (a job, a carousel, "<id>#n") → the entries (every output URL of a row,
//                   in order, with its 1-based place in the row) + the skipped ones with why
//   savedEntries    Saved's reels (trending items the user saved — a pointer, their files our stored copies) → the
//                   entries; a file not on our storage yet is skipped ("not copied to our storage yet")
//   downloadEntries the route's naming — the pattern ("{n}_{character}_{tag}" when an entry has a character, else
//                   EXPORT_PATTERN_DEFAULT), a job's tag its short id (not the character's name twice)
import { readCarouselParams } from "@/lib/carousel/types";
import { runShortId } from "@/lib/displayIds";
import { isVideoJob, rowToJob, type GenRow } from "@/lib/jobs";
import { isOwnStorageUrl } from "@/lib/media";
import { readRunParams } from "@/lib/models/types";
import type { TrendingItem } from "@/lib/trending/types";
import { EXPORT_PATTERN_DEFAULT, type ExportEntry } from "@/lib/zip";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** a row's outputs (a swap's GRADED images; a model run's outputs) and its kind: "video" | "image" | a run's kind */
function outputsOf(row: GenRow): { urls: string[]; kind: string } {
  const job = rowToJob(row);
  const p: Obj = isObj(row.params) ? row.params : {};
  const run = readRunParams(p);
  const swap = !run && (row.mode === "swap" || isObj(p.swap));
  const kind = run ? run.kind : swap ? "image" : isVideoJob(job) || p.wan === true ? "video" : "image";
  const urls = (job.images ?? run?.outputs?.map((o) => o.url) ?? []).filter((u): u is string => typeof u === "string" && !!u);
  return { urls, kind };
}
const STATUS_WORD: Record<string, string> = { pending: "queued", processing: "running" };

/** The file a job was made from, as a name (the clip, the photo, the canvas, an upscale's source, a run's first file):
 *  its base name without the extension; none → null. Pure. */
export function sourceNameOf(p: Obj): string | null {
  const c = readCarouselParams(p);
  const job = isObj(p.job) ? p.job : null;
  const clip = job ? (isObj(job.clip) ? str(job.clip.url) : str(job.clip)) : "";
  const swap = isObj(p.swap) ? str(p.swap.canvasUrl) : "";
  const up = isObj(p.upscale) ? str(p.upscale.sourceUrl) : "";
  const run = isObj(p.run) && isObj(p.run.inputs) ? Object.values(p.run.inputs).find((v) => typeof v === "string" && /^https?:\/\//.test(v)) : undefined;
  const url = c?.photoUrl || clip || swap || up || (typeof run === "string" ? run : "");
  if (!url) return null;
  const base = url.split(/[?#]/)[0].split("/").pop() ?? "";
  return base.replace(/\.[a-z0-9]{1,5}$/i, "") || null;
}

/** one id asked: a job / a carousel / a saved reel, or ONE of its outputs (1-based) */
export type Want = { id: string; output: number | null };
/** an entry: the file, the job (or the saved reel) it is of, its 1-based place there (the "<id>#n" that asks for it alone) */
export type JobEntry = ExportEntry & { job: string; output: number };

/** The entries the ids ask for, in order, from the rows read (pure: the golden runs it on fake rows). */
export function exportEntries(
  wants: readonly Want[],
  rows: ReadonlyMap<string, GenRow>,
  carousels: ReadonlyMap<string, GenRow[]>,
  names: ReadonlyMap<string, string>,
): { entries: JobEntry[]; skipped: { id: string; why: string }[] } {
  const entries: JobEntry[] = [];
  const skipped: { id: string; why: string }[] = [];
  const add = (row: GenRow, output: number | null, asked: string) => {
    const { urls, kind } = outputsOf(row);
    if (row.status !== "completed" || !urls.length) {
      skipped.push({ id: asked, why: row.status === "failed" ? "failed — no output" : row.status === "completed" ? "no output" : `still ${STATUS_WORD[row.status] ?? row.status}` });
      return;
    }
    const pick = output === null ? urls.map((u, i) => [u, i + 1] as const) : urls[output - 1] ? [[urls[output - 1], output] as const] : [];
    if (!pick.length) {
      skipped.push({ id: asked, why: `it has ${urls.length} output${urls.length === 1 ? "" : "s"}, not #${output}` });
      return;
    }
    const p: Obj = isObj(row.params) ? row.params : {};
    const c = readCarouselParams(p);
    const character = row.character_id ? (names.get(row.character_id) ?? null) : null;
    for (const [url, k] of pick) {
      entries.push({
        url,
        job: row.id,
        output: k,
        id: row.id,
        source: sourceNameOf(p),
        tag: c ? `${c.style}_${c.n}` : character || kind,
        character,
        kind,
        date: row.created_at,
      });
    }
  };
  for (const w of wants) {
    const row = rows.get(w.id);
    if (row) {
      add(row, w.output, w.output ? `${w.id}#${w.output}` : w.id);
      continue;
    }
    const slides = carousels.get(w.id);
    if (slides) for (const s of slides) add(s, null, s.id);
  }
  return { entries, skipped };
}

/** Saved's reels → the entries (a reel's every file, or the one asked), in the order asked. The files are the store's
 *  copies on our storage (stored.ts chooseMedia); a file still at the agency is skipped — nothing foreign is read.
 *  `{source}` = the reel's author, `{tag}` its kind. SV2b: `pinned` = a saved picture's OWN stored file by its address
 *  ("<id>#<n>", saved/pinned.ts pinnedByPicture): a picture asked alone that has one is THAT file (whatever the post
 *  holds at #n now); absent = by position, as before. Pure. */
export function savedEntries(wants: readonly Want[], items: ReadonlyMap<string, TrendingItem>, pinned: ReadonlyMap<string, { url: string; kind: "image" | "video" }> = new Map()): { entries: JobEntry[]; skipped: { id: string; why: string }[] } {
  const entries: JobEntry[] = [];
  const skipped: { id: string; why: string }[] = [];
  for (const w of wants) {
    const it = items.get(w.id);
    if (!it) {
      skipped.push({ id: w.id, why: "no file in the store" });
      continue;
    }
    const own = w.output !== null ? pinned.get(`${w.id}#${w.output}`) : undefined;
    if (own && isOwnStorageUrl(own.url)) {
      entries.push({ url: own.url, job: it.id, output: w.output!, id: it.id, source: it.author_handle, tag: own.kind, character: null, kind: own.kind, date: it.created_at });
      continue;
    }
    const media = it.media.map((m, i) => [m, i + 1] as const).filter(([m]) => !!m.url);
    const pick = w.output === null ? media : media.filter(([, k]) => k === w.output);
    if (!pick.length) {
      skipped.push({ id: w.output ? `${w.id}#${w.output}` : w.id, why: media.length ? `it has ${media.length} file${media.length === 1 ? "" : "s"}, not #${w.output}` : "no file in the store" });
      continue;
    }
    for (const [m, k] of pick) {
      if (!isOwnStorageUrl(m.url)) {
        skipped.push({ id: `${it.id}#${k}`, why: "not copied to our storage yet" });
        continue;
      }
      entries.push({ url: m.url, job: it.id, output: k, id: it.id, source: it.author_handle, tag: m.kind, character: null, kind: m.kind, date: it.created_at });
    }
  }
  return { entries, skipped };
}

/** the session route's names — "{n}_{character}_{tag}" (History's) when any entry has a character, a job's tag then
 *  being its short id ("01_elena_fde5.png" — a carousel slide keeps "<style>_<n>"); else the MCP's default pattern
 *  ("{n}_{source}_{tag}"). `pattern` given (a later zip of the same download): that one. → the pattern and the entries
 *  to name with it. Pure. */
export function downloadEntries(entries: readonly JobEntry[], pattern?: string): { pattern: string; entries: JobEntry[] } {
  const p = pattern ?? (entries.some((e) => !!e.character) ? DOWNLOAD_PATTERN_CHARACTER : EXPORT_PATTERN_DEFAULT);
  if (!p.includes("{character}")) return { pattern: p, entries: [...entries] };
  return { pattern: p, entries: entries.map((e) => (e.tag && e.tag !== e.character && e.tag !== e.kind ? e : { ...e, tag: runShortId(e.job) })) };
}
/** History's pattern (historyModel zipEntriesOf) */
export const DOWNLOAD_PATTERN_CHARACTER = "{n}_{character}_{tag}";
