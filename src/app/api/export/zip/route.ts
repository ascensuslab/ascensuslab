import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { errorMessage, failed, requireActiveUser } from "@/lib/apiRoute";
import { DOWNLOAD_ERR, readDownloadBody, type DownloadBody, type PlanFile } from "@/lib/downloadSet";
import { downloadEntries, exportEntries, savedEntries, type JobEntry } from "@/lib/exportEntries";
import { ROW_COLUMNS, type GenRow } from "@/lib/jobs";
import { isOwnStorageUrl } from "@/lib/media";
import { createAdminClient } from "@/lib/supabase/server";
import type { TrendingItem } from "@/lib/trending/types";
import { ZIP_MAX_FILES, exportNames } from "@/lib/zip";

// Download a selection: the set bars' Download (Feed, Saved, Trash) around the server zip (src/lib/zipServer.ts
// zipToStorage — the owner's ORIGINALS from our storage, byte for byte, STORE, streamed into ONE object
// exports/<user>/<stamp>-<n>files.zip), names from src/lib/zip.ts exportNames. Session auth; service-role reads scoped
// to the user in code.
//   POST { ids: [row id | "<row id>#n"] | saved: [reel id | "<reel id>#n"], plan: true }
//        → { files: [{ id, url, name, bytes | null }], skipped, pattern }   FREE, writes nothing (sizes from HEAD, 8 at a time)
//   POST { ids | saved (≤ 50 files), first?, of?, pattern? }
//        → { url, files: n, skipped }   one zip (a later zip of the same download continues the plan's numbering)
//   … progress: true → the same zip, its answer NDJSON (application/x-ndjson, one src/lib/downloads/model.ts ZipLine a
//        line): { t: "p", done, bytes } as it goes (each file written, and its bytes at most every 250 ms), { t: "skip",
//        name, why } for a file not read, { t: "fin" } once the files are in (the zip's end is written), then { t: "end",
//        url, files } or { t: "err", error } (DP1, the tray's row).
//        The refusals before the zip starts (400 · 403 · 413 · 422) answer as JSON with their status, as without it.
// ids are generation rows (a trashed row still has its files); saved are reels in Saved (the store's copies on our
// storage — one still at the agency is skipped). 400 body · 403 an id not the user's (nothing written) · 413 > 50 files ·
// 422 nothing to download · 502 the zip failed. Keys and storage internals are never logged.

export const runtime = "nodejs";
// Vercel Hobby's ceiling for a function (60 s): a zip of 50 pictures streams well inside it; the client cuts a long
// download into zips of 50 files / 500 MB (src/lib/downloadSet.ts zipBatches) so one call never needs more.
export const maxDuration = 60;

const bad = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return bad(DOWNLOAD_ERR.body, 400);
  }
  const body = readDownloadBody(raw);
  if ("error" in body) return bad(body.error, 400);
  try {
    const admin = createAdminClient();
    const read = body.kind === "rows" ? await rowEntries(admin, user.id, body) : await reelEntries(admin, user.id, body);
    if (!read) return bad(DOWNLOAD_ERR.notYours, 403);
    // only our own storage is ever read (zipToStorage refuses the rest too — said here, before a plan counts them)
    const entries = read.entries.filter((e) => isOwnStorageUrl(e.url));
    const skipped = [...read.skipped, ...read.entries.filter((e) => !isOwnStorageUrl(e.url)).map((e) => ({ id: `${e.job}#${e.output}`, why: "not on our storage" }))];
    if (!entries.length) {
      return NextResponse.json({ error: DOWNLOAD_ERR.nothing, skipped }, { status: 422 });
    }
    const named = downloadEntries(entries, body.pattern ?? undefined);
    if (body.plan) {
      const names = exportNames(named.entries, named.pattern);
      const bytes = await headSizes(named.entries.map((e) => e.url));
      const files: PlanFile[] = named.entries.map((e, i) => ({ id: `${e.job}#${e.output}`, url: e.url, name: names[i], bytes: bytes[i] }));
      return NextResponse.json({ files, skipped, pattern: named.pattern });
    }
    if (named.entries.length > ZIP_MAX_FILES) return bad(DOWNLOAD_ERR.tooMany, 413);
    const names = exportNames(named.entries, named.pattern, { first: body.first, of: body.of ?? undefined });
    const files = named.entries.map((e, i) => ({ url: e.url, name: names[i] }));
    if (body.progress) return zipStream(user.id, files);
    let z: Awaited<ReturnType<typeof import("@/lib/zipServer").zipToStorage>>;
    try {
      const { zipToStorage } = await import("@/lib/zipServer");
      z = await zipToStorage(user.id, files);
    } catch (e) {
      return bad(`The zip failed: ${errorMessage(e)}`, 502);
    }
    const unread = z.skipped.map((s) => ({ id: named.entries[names.indexOf(s.name)]?.job ?? s.name, why: s.why }));
    return NextResponse.json({ url: z.url, files: z.written.length, skipped: [...skipped, ...unread] });
  } catch (err) {
    return failed(err);
  }
}

/** DP1: the zip with its steps streamed (NDJSON — src/lib/zipServer.ts zipProgressStream). The status is 200 once the
 *  stream starts: a failure is its last line. */
async function zipStream(userId: string, files: { url: string; name: string }[]): Promise<Response> {
  const { zipProgressStream, zipToStorage } = await import("@/lib/zipServer");
  const body = zipProgressStream((on) => zipToStorage(userId, files, new Date(), on), (e) => `The zip failed: ${errorMessage(e)}`);
  return new Response(body, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}

/** The rows asked, the user's: → the entries, or null when one id is not the user's row */
async function rowEntries(admin: SupabaseClient, userId: string, body: DownloadBody): Promise<{ entries: JobEntry[]; skipped: { id: string; why: string }[] } | null> {
  const ids = [...new Set(body.wants.map((w) => w.id))];
  const rows = new Map<string, GenRow>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await admin.from("generations").select(ROW_COLUMNS).eq("user_id", userId).in("id", ids.slice(i, i + 100));
    if (error) throw new Error(`generations read: ${error.message}`);
    for (const r of (data ?? []) as unknown as GenRow[]) rows.set(r.id, r);
  }
  if (ids.some((id) => !rows.has(id))) return null;
  const chars = [...new Set([...rows.values()].map((r) => r.character_id).filter((x): x is string => !!x))];
  const names = new Map<string, string>();
  if (chars.length) {
    const { data, error } = await admin.from("characters").select("id, name").eq("user_id", userId).in("id", chars.slice(0, 200));
    // a name is a convenience: the files still go in
    if (!error) for (const r of (data ?? []) as { id: string; name: string }[]) names.set(r.id, r.name);
  }
  return exportEntries(body.wants, rows, new Map(), names);
}

/** The saved reels asked (each must be in one of the user's folders): → the entries, or null when one is not saved */
async function reelEntries(admin: SupabaseClient, userId: string, body: DownloadBody): Promise<{ entries: JobEntry[]; skipped: { id: string; why: string }[] } | null> {
  const ids = [...new Set(body.wants.map((w) => w.id))];
  const mine = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await admin.from("saved_items").select("item_id").eq("user_id", userId).in("item_id", ids.slice(i, i + 100));
    if (error) throw new Error(`saved read: ${error.message}`);
    for (const r of (data ?? []) as { item_id: string | null }[]) if (r.item_id) mine.add(r.item_id);
  }
  if (ids.some((id) => !mine.has(id))) return null;
  const { ITEM_READ_COLS, itemOut } = await import("@/lib/trending/stored");
  const items = new Map<string, TrendingItem>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await admin.from("trending_items").select(ITEM_READ_COLS).in("id", ids.slice(i, i + 100));
    if (error) throw new Error(`trending store read: ${error.message}`);
    for (const r of (data ?? []) as Parameters<typeof itemOut>[0][]) {
      const it = itemOut(r);
      if (it) items.set(it.id, it);
    }
  }
  return savedEntries(body.wants, items, await pinnedFiles(admin, userId, body.wants));
}

/** SV2b: the pictures asked alone that keep their own stored file (saved_items.file) → by address. Without the column
 *  (or on a failed read) none: every picture by position, as before. */
async function pinnedFiles(admin: SupabaseClient, userId: string, wants: DownloadBody["wants"]): Promise<Map<string, { url: string; kind: "image" | "video" }>> {
  const posts = [...new Set(wants.filter((w) => w.output !== null).map((w) => w.id))];
  if (!posts.length) return new Map();
  const { savedFileReady, savedPicturesReady } = await import("@/lib/saved/store");
  if (!(await savedPicturesReady(admin)) || !(await savedFileReady(admin))) return new Map();
  const { pinnedByPicture } = await import("@/lib/saved/pinned");
  const rows: { item_id: string | null; media_index: number | null; file: unknown; created_at: string | null }[] = [];
  for (let i = 0; i < posts.length; i += 100) {
    const { data, error } = await admin.from("saved_items").select("item_id, media_index, file, created_at").eq("user_id", userId).in("item_id", posts.slice(i, i + 100)).gte("media_index", 0).not("file", "is", null);
    if (error) return new Map();
    rows.push(...((data ?? []) as typeof rows));
  }
  return pinnedByPicture(rows);
}

/** content-length of each of OUR storage files (a HEAD, 8 at a time); a failed one → null */
async function headSizes(urls: readonly string[]): Promise<(number | null)[]> {
  const out: (number | null)[] = urls.map(() => null);
  let next = 0;
  const worker = async () => {
    while (next < urls.length) {
      const i = next++;
      const url = urls[i];
      if (!isOwnStorageUrl(url)) continue;
      try {
        const res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(10_000) });
        const n = Number(res.headers.get("content-length"));
        out[i] = res.ok && Number.isFinite(n) && n >= 0 ? n : null;
      } catch {
        out[i] = null;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, urls.length) }, worker));
  return out;
}
