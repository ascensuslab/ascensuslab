// Client zip (browser only) — the one helper every "Download zip" made in the browser uses (Studio › Image's picked
// tries, a carousel try, Trending's selection bar and its highlights, a History run). Also the export NAMES (pure,
// below): the same pattern names a zip made in the browser and the one the MCP's export_zip builds on the server
// (src/lib/zipServer.ts). DP1 (2026-12-14): every zip shows its progress as a row of the running-jobs tray
// (src/lib/downloads/ — fetched N of M and the megabytes, zipping %, done, the failed files by name).

import { dlTitleOf, type DlFailed } from "@/lib/downloads/model";
import { startDownload, type DlHandle } from "@/lib/downloads/store";

/** files fetched at once (the order in the zip stays the list's) */
const FETCH_AT_ONCE = 4;

/** One file as a blob, its parts told as they come (`len` = its Content-Length, null when not sent). */
async function fetchBlob(url: string, onPart: (got: number, len: number | null) => void): Promise<Blob> {
  const res = await fetch(url, { cache: "reload", mode: "cors" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const len = Number(res.headers.get("content-length")) || null;
  if (!res.body) return res.blob();
  const reader = res.body.getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.byteLength;
    onPart(got, len);
  }
  return new Blob(parts, { type: res.headers.get("content-type") ?? "" });
}

export type ZipOptions = {
  /** rides along as manifest.json */
  manifest?: unknown;
  /** the tray row's source words ("Trending", "Carousel try 3") — the row is "<from> · 20 pictures" */
  from?: string;
  /** a row the caller already started (it copied the files first): the zip goes on in it */
  job?: DlHandle;
};

/** Client zip with the app-wide CORS/cache workaround (unique cache-buster forces an edge MISS so the copy carries
 *  CORS headers), 3 attempts each, FETCH_AT_ONCE at a time. Names are deduped in the list's order; an optional
 *  manifest.json rides along. Unfetchable files are SKIPPED — one dead R2 object that lazy loading never flagged must
 *  not abort the whole export — and NAMED: the tray row lists them (`failed`, with the reason). Throws only when nothing
 *  could be fetched (or the zip would pass ~1.2 GB); the row then says so. */
export async function zipFiles(items: { url: string; name: string }[], zipName: string, opts: ZipOptions = {}): Promise<{ skipped: number; failed: DlFailed[] }> {
  const fileName = `${zipName.replace(/\.zip$/i, "")}-${new Date().toISOString().slice(0, 10)}.zip`;
  const job = opts.job ?? startDownload({ title: dlTitleOf(opts.from ?? "Download", items.map((f) => f.name)), total: items.length, where: "browser", zipName: fileName });
  job.set({ phase: "fetch", where: "browser", total: items.length, done: 0, partial: 0, bytes: 0, zipName: fileName });
  try {
    const { default: JSZip } = await import("jszip");
    const MAX_ZIP_BYTES = 1_200 * 1024 * 1024; // blobs + the zip both live in memory
    const blobs: (Blob | null)[] = items.map(() => null);
    const failed: DlFailed[] = [];
    const onTheWay = new Map<number, number>();
    const tellParts = () => job.set({ partial: [...onTheWay.values()].reduce((a, b) => a + b, 0) });
    let totalBytes = 0;
    let next = 0;
    let stop: Error | null = null;
    const worker = async () => {
      while (next < items.length && !stop) {
        const i = next++;
        const raw = items[i].url;
        const url = `${raw}${raw.includes("?") ? "&" : "?"}cors=${Date.now()}-${i}`;
        let why = "";
        for (let attempt = 1; attempt <= 3 && !blobs[i]; attempt++) {
          try {
            blobs[i] = await fetchBlob(url, (got, len) => {
              onTheWay.set(i, len ? Math.min(1, got / len) : 0);
              tellParts();
            });
          } catch (e) {
            why = e instanceof Error ? e.message : String(e);
            onTheWay.delete(i);
            if (attempt === 3) break; // dead/missing file — skip, don't abort
            await new Promise((r) => setTimeout(r, 400 * attempt));
          }
        }
        onTheWay.delete(i);
        const blob = blobs[i];
        if (!blob) {
          const said = !why || why === "Failed to fetch" ? "could not be fetched" : why;
          failed.push({ name: items[i].name, why: said });
          job.fileFailed(items[i].name, said);
          tellParts();
          continue;
        }
        totalBytes += blob.size;
        if (totalBytes > MAX_ZIP_BYTES) stop = new Error("zip would exceed ~1.2GB — export fewer items at a time");
        job.fileDone(blob.size);
        tellParts();
      }
    };
    await Promise.all(Array.from({ length: Math.min(FETCH_AT_ONCE, items.length) }, worker));
    if (stop) throw stop;
    const zip = new JSZip();
    const used = new Set<string>();
    const dedupe = (name: string) => {
      let cand = name;
      let i = 2;
      while (used.has(cand.toLowerCase())) {
        const dot = name.lastIndexOf(".");
        cand = dot > 0 ? `${name.slice(0, dot)}-${i}${name.slice(dot)}` : `${name}-${i}`;
        i++;
      }
      used.add(cand.toLowerCase());
      return cand;
    };
    let added = 0;
    items.forEach((f, i) => {
      const blob = blobs[i];
      if (!blob) return;
      zip.file(dedupe(f.name), blob);
      added++;
    });
    if (added === 0) throw new Error("none of the selected files could be fetched");
    if (opts.manifest !== undefined) zip.file("manifest.json", JSON.stringify(opts.manifest, null, 2));
    job.set({ phase: "zip", zipPct: 0, partial: 0 });
    const out = await zip.generateAsync({ type: "blob" }, (m) => job.set({ zipPct: m.percent }));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(out);
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
    job.end();
    return { skipped: failed.length, failed };
  } catch (e) {
    job.fail(e instanceof Error ? e.message : String(e));
    throw e;
  }
}

// ── Export names. PURE and shared: the MCP's export_zip (src/lib/zipServer.ts) names its files with it, and History's
//    Download all can (its zipEntriesOf names by output id today). ──
/** A zip holds this many files at most (History's ZIP_CAP). */
export const ZIP_MAX_FILES = 50;
/** The cap sentence (History's toast words, for the agent). */
export const zipCapWords = (of: number): string =>
  `A zip holds ${ZIP_MAX_FILES} files at most — this one has the first ${ZIP_MAX_FILES} of ${of}; export the rest in another zip.`;
export const EXPORT_PATTERN_DEFAULT = "{n}_{source}_{tag}";
/** The pattern's words: {n} the file's number in the zip (zero-padded) · {id} the job's first 8 characters · {source}
 *  the name of the file the job was made from (the clip, the photo) · {tag} a carousel slide's "<style>_<n>", else the
 *  character's name, else the kind · {character} · {kind} video / image / audio · {date} the job's day (yyyy-mm-dd). */
export const EXPORT_TOKENS = ["n", "id", "source", "tag", "character", "kind", "date"] as const;
export type ExportToken = (typeof EXPORT_TOKENS)[number];
export type ExportEntry = { url: string } & Partial<Record<Exclude<ExportToken, "n">, string | null>>;

/** A pattern as given → the stored one, or the words refusing it (unknown words named; ≤ 120 characters; it must
 *  hold {n} or {id}, so two files never share a name by the pattern alone). */
export function readExportPattern(raw: unknown): { pattern: string } | { error: string } {
  if (raw === undefined || raw === null || raw === "") return { pattern: EXPORT_PATTERN_DEFAULT };
  if (typeof raw !== "string" || raw.length > 120) return { error: "pattern is text of at most 120 characters, e.g. \"{n}_{source}_{tag}\"." };
  const unknown = [...raw.matchAll(/\{([^}]*)\}/g)].map((m) => m[1]).filter((w) => !(EXPORT_TOKENS as readonly string[]).includes(w));
  if (unknown.length) {
    return { error: `pattern: unknown word${unknown.length === 1 ? "" : "s"} ${unknown.map((w) => `{${w}}`).join(", ")} — the words are ${EXPORT_TOKENS.map((t) => `{${t}}`).join(" ")}.` };
  }
  if (!/\{(n|id)\}/.test(raw)) return { error: "pattern must hold {n} or {id}, so every file gets its own name." };
  return { pattern: raw };
}

/** A value as a file-name part: lowercase letters, digits, "-" (accents dropped, ≤ 40 characters); "" when none. */
export const namePart = (v: string | null | undefined): string =>
  (v ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");

const extOfUrl = (url: string): string => (url.split(/[?#]/)[0].match(/\.([a-z0-9]{1,5})$/i)?.[1] ?? "bin").toLowerCase();

/** Every entry's file name by the pattern, in order: the words filled (an empty word and the separator before it
 *  drop out — "{n}_{source}_{tag}" with no source = "01_elena"), the URL's extension kept, a repeat made unique
 *  ("-2"). `at`: one zip of several — {n} counts on from `first` (1-based) and is padded for `of` files in all, so the
 *  second zip of a download goes on "51_…"; default the entries alone. Pure. */
export function exportNames(entries: readonly ExportEntry[], pattern = EXPORT_PATTERN_DEFAULT, at: { first?: number; of?: number } = {}): string[] {
  const first = at.first ?? 1;
  const width = Math.max(2, String(Math.max(at.of ?? 0, first - 1 + entries.length)).length);
  const used = new Set<string>();
  return entries.map((e, i) => {
    const words: Record<string, string> = {
      n: String(first + i).padStart(width, "0"),
      id: namePart(e.id).slice(0, 8),
      source: namePart(e.source),
      tag: namePart(e.tag),
      character: namePart(e.character),
      kind: namePart(e.kind),
      date: (e.date ?? "").slice(0, 10).replace(/[^0-9-]/g, ""),
    };
    // fill, then drop the separators an empty word left behind
    const filled = pattern.replace(/\{([a-z]+)\}/g, (_m, w: string) => words[w] ?? "");
    let base = filled
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
      .replace(/([_\-. ])[_\-. ]+/g, "$1")
      .replace(/^[_\-. ]+|[_\-. ]+$/g, "");
    if (!base) base = words.n;
    let name = `${base}.${extOfUrl(e.url)}`;
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base}-${k}.${extOfUrl(e.url)}`;
    used.add(name.toLowerCase());
    return name;
  });
}
