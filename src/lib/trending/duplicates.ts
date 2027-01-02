// SERVER ONLY. TD1: the second copies under `trending/` of files we already have under `trends/` (agencyFile.ts says how
// they were made). One run, by hand (src/trigger/trendingDuplicates.ts):
//   1. lists both prefixes and reads every stored item's `files`;
//   2. a file whose twin under `trends/` is byte for byte the same (size + MD5) is re-pointed to the twin — only with
//      `apply`; the poster stays where it is;
//   3. reads every other table that can hold a file's address and notes the copies still named there: those stay;
//   4. writes the list of the copies nothing names any more into the PRIVATE bucket.
// It deletes NOTHING. The list is reviewed, and the files go by hand on the owner's word (CLAUDE.md "originals are sacred").
import { createHash } from "node:crypto";
import { GetObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parallel } from "@/lib/parallel";
import { R2_BACKUP_BUCKET, R2_BUCKET, putBytesToBucket, r2Client } from "@/lib/r2";
import { keyOfOwn, ownAddressOf } from "@/lib/trending/agencyFile";
import type { StoredFile } from "@/lib/trending/store";

export type Stored = { size: number; etag: string | null };
export type Objects = Map<string, Stored>;

/** a copy this run looks at: trending/<network>/<item>/<n>.<ext> — no poster, highlight or avatar */
const COPY_RE = /^trending\/(?!profiles\/|highlights\/)[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/\d+\.[a-z0-9]{2,5}$/;
const COPY_IN_TEXT = /trending\/(?!profiles\/|highlights\/)[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/\d+\.[a-z0-9]{2,5}/g;
export const isCopyKey = (key: string): boolean => COPY_RE.test(key);

/** every copy a text names (a row as JSON; an address written inside another one too). A poster's name counts as its video. */
export const copiesNamedIn = (text: string): string[] => [...new Set(text.replace(/%2F/gi, "/").match(COPY_IN_TEXT) ?? [])];

/** where the file came from, when that is a file of our own bucket under `trends/` → its address and key */
export function twinOf(f: Pick<StoredFile, "key" | "src">): { url: string; key: string } | null {
  if (!isCopyKey(f.key)) return null;
  const url = ownAddressOf(f.src) ?? f.src;
  const key = keyOfOwn(url);
  return key?.startsWith("trends/") ? { url, key } : null;
}

const multipart = (o: Stored): boolean => !!o.etag && o.etag.includes("-");
/** same size and the same MD5 (an upload in parts has no MD5 in its ETag: `md5` reads the file) */
export async function sameFile(a: [string, Stored], b: [string, Stored], md5: (key: string) => Promise<string>): Promise<boolean> {
  if (!(a[1].size > 0) || a[1].size !== b[1].size || !a[1].etag || !b[1].etag) return false;
  if (a[1].etag === b[1].etag) return true;
  if (!multipart(a[1]) && !multipart(b[1])) return false;
  const sum = (x: [string, Stored]) => (multipart(x[1]) ? md5(x[0]) : Promise.resolve(x[1].etag!));
  const [x, y] = await Promise.all([sum(a), sum(b)]);
  return x === y;
}

// ── the tools (the golden passes fakes) ──

async function list(prefix: string, delimiter?: string): Promise<{ folders: string[]; objects: [string, Stored][] }> {
  const folders: string[] = [];
  const objects: [string, Stored][] = [];
  let token: string | undefined;
  do {
    const out = await r2Client().send(new ListObjectsV2Command({ Bucket: R2_BUCKET(), Prefix: prefix, Delimiter: delimiter, ContinuationToken: token }));
    for (const p of out.CommonPrefixes ?? []) if (p.Prefix) folders.push(p.Prefix);
    for (const o of out.Contents ?? []) if (o.Key) objects.push([o.Key, { size: o.Size ?? 0, etag: o.ETag?.replace(/"/g, "") ?? null }]);
    token = out.IsTruncated ? out.NextContinuationToken : undefined;
  } while (token);
  return { folders, objects };
}

/** both prefixes, folder by folder */
export async function listAll(): Promise<{ copies: Objects; ours: Objects }> {
  const copies: Objects = new Map();
  const ours: Objects = new Map();
  const top = (await Promise.all([list("trends/", "/"), list("trends/profiles/", "/"), list("trending/", "/")])).flatMap((r) => r.folders);
  const folders = top.filter((p) => !["trends/profiles/", "trending/profiles/", "trending/highlights/"].includes(p));
  await parallel(folders, 16, async (folder) => {
    for (const [k, o] of (await list(folder)).objects) {
      if (k.startsWith("trends/")) ours.set(k, o);
      else if (isCopyKey(k)) copies.set(k, o);
    }
  });
  return { copies, ours };
}

async function md5OfObject(key: string): Promise<string> {
  for (let tries = 1; ; tries++) {
    try {
      const out = await r2Client().send(new GetObjectCommand({ Bucket: R2_BUCKET(), Key: key }));
      const h = createHash("md5");
      for await (const part of out.Body as AsyncIterable<Uint8Array>) h.update(part);
      return h.digest("hex");
    } catch (e) {
      // a read cut off half way: twice more, then the run stops (it can be started again)
      if (tries >= 3) throw e;
    }
  }
}

export type DuplicatesDeps = {
  listAll: () => Promise<{ copies: Objects; ours: Objects }>;
  md5: (key: string) => Promise<string>;
  save: (name: string, text: string) => Promise<unknown>;
  log: (line: string) => void;
};
const realDeps: DuplicatesDeps = {
  listAll,
  md5: md5OfObject,
  save: (name, text) => putBytesToBucket(R2_BACKUP_BUCKET(), name, Buffer.from(text), "text/csv"),
  log: (line) => console.info(line), // read at the call: the worker puts its own console in later
};

/** every table that can hold a file's address, by its id (trending_items is read on its own) */
export const TABLES_WITH_FILES = [
  "generations", "workflow_runs", "workflow_steps", "workflow_presets", "workflows", "characters", "character_assets",
  "wardrobe_items", "saved_folders", "saved_items", "trash_items", "copy_jobs", "bulk_batches", "bulk_items", "carousels",
  "carousel_slides", "profiles", "trending_highlights", "trending_copies",
] as const;
/** tables no code reads any more, but still there (the schema's fingerprint): read too, skipped when dropped since */
export const OLD_TABLES_WITH_FILES = ["reviews", "outfit_picks", "agent_threads", "agent_messages"] as const;
const GONE = new Set(["42P01", "PGRST205"]);
/** rows in these prove the right database was read: none at all stops the run */
const NEVER_EMPTY = ["generations", "workflow_runs", "saved_items"];

const PAGE = 500;
/** a table's rows by id, page by page; throws when it can't be read */
async function eachPage<T extends { id: string }>(admin: SupabaseClient, table: string, cols: string, take: (rows: T[]) => Promise<void> | void): Promise<number> {
  let last: string | null = null;
  for (let n = 0; ; ) {
    let q = admin.from(table).select(cols).order("id").limit(PAGE);
    if (last !== null) q = q.gt("id", last);
    const { data, error } = await q;
    if (error && GONE.has(error.code) && (OLD_TABLES_WITH_FILES as readonly string[]).includes(table)) return 0;
    if (error) throw new Error(`${table} could not be read: ${error.message}`);
    const rows = (data ?? []) as unknown as T[];
    n += rows.length;
    if (rows.length) {
      await take(rows);
      last = rows[rows.length - 1].id;
    }
    if (rows.length < PAGE) return n;
  }
}

export type DuplicatesResult = {
  applied: boolean;
  copies: number;
  copiesGB: number;
  /** items whose files name a copy / re-pointed (or to re-point, without `apply`) / changed meanwhile */
  items: { withCopies: number; repointed: number; changed: number };
  /** files left where they are: no twin under trends/, or a twin that differs */
  files: { repointed: number; noTwin: number; differ: number };
  /** the hosts the copies were downloaded from */
  sources: Record<string, number>;
  /** copies named by other tables (they stay) */
  named: Record<string, number>;
  removable: { files: number; GB: number };
  list: string;
};

const gb = (n: number): number => Math.round(n / 1e7) / 100;
const hostOf = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return "?";
  }
};

export async function findDuplicates(admin: SupabaseClient, opts: { apply?: boolean; stamp?: string } = {}, d: DuplicatesDeps = realDeps): Promise<DuplicatesResult> {
  const apply = opts.apply === true;
  const { copies, ours } = await d.listAll();
  let bytes = 0;
  for (const o of copies.values()) bytes += o.size;
  d.log(`${copies.size} copies (${gb(bytes)} GB), ${ours.size} files under trends/`);
  const res: DuplicatesResult = {
    applied: apply, copies: copies.size, copiesGB: gb(bytes),
    items: { withCopies: 0, repointed: 0, changed: 0 }, files: { repointed: 0, noTwin: 0, differ: 0 },
    sources: {}, named: {}, removable: { files: 0, GB: 0 }, list: "",
  };
  const named = new Set<string>();
  /** copy → its twin, once shown to be the same file */
  const twins = new Map<string, string>();

  // 2. the stored items
  type Row = { id: string; files: StoredFile[] | null; agency_updated_at: string };
  const rowsRead = await eachPage<Row>(admin, "trending_items", "id, files, agency_updated_at", (rows) =>
    parallel(rows, 6, async (row) => {
      const files = Array.isArray(row.files) ? row.files : [];
      if (!files.some((f) => isCopyKey(f.key))) return;
      res.items.withCopies++;
      let moved = 0;
      const next: StoredFile[] = [];
      for (const f of files) {
        next.push(f);
        if (!isCopyKey(f.key)) continue;
        const host = hostOf(f.src);
        res.sources[host] = (res.sources[host] ?? 0) + 1;
        const twin = twinOf(f);
        const a = copies.get(f.key);
        const b = twin && ours.get(twin.key);
        if (!twin || !a || !b) {
          res.files.noTwin++;
          continue;
        }
        if (!(await sameFile([f.key, a], [twin.key, b], d.md5))) {
          res.files.differ++;
          continue;
        }
        twins.set(f.key, twin.key);
        next[next.length - 1] = { ...f, key: twin.key, url: twin.url };
        moved++;
      }
      let keep: readonly StoredFile[] = next;
      if (moved) {
        let ok = true;
        if (apply) {
          const { data, error } = await admin.from("trending_items").update({ files: next }).eq("id", row.id).eq("agency_updated_at", row.agency_updated_at).select("id");
          if (error) throw new Error(`trending_items could not be written: ${error.message}`);
          ok = !!data?.length;
        }
        if (ok) {
          res.items.repointed++;
          res.files.repointed += moved;
        } else {
          res.items.changed++;
          keep = files;
        }
      }
      for (const f of keep) for (const k of copiesNamedIn(`${f.key} ${f.url}`)) named.add(k);
    }),
  );
  if (!rowsRead) throw new Error("no stored item was read (a wrong database?): nothing listed");
  d.log(`${rowsRead} items read, ${res.items.withCopies} with copies, ${res.items.repointed} ${apply ? "re-pointed" : "to re-point"}`);

  // 3. the other tables
  for (const table of [...TABLES_WITH_FILES, ...OLD_TABLES_WITH_FILES]) {
    const here = new Set<string>();
    const n = await eachPage<{ id: string }>(admin, table, "*", (rows) => {
      for (const k of copiesNamedIn(JSON.stringify(rows))) here.add(k);
    });
    if (!n && NEVER_EMPTY.includes(table)) throw new Error(`${table} is empty (a wrong database?): nothing listed`);
    for (const k of here) named.add(k);
    if (here.size) res.named[table] = here.size;
    d.log(`${table}: ${n} rows, ${here.size} copies named`);
  }

  // 4. the list: the same file is under trends/ (shown above, or by size + MD5 for a copy no item names) and nothing names it
  const bySum = new Map<string, string>();
  for (const [k, o] of ours) if (o.etag && !multipart(o)) bySum.set(`${o.size}:${o.etag}`, k);
  // a copy uploaded in parts that no item names (an earlier run re-pointed it): its twin is looked for among the files of its size
  const left = [...copies].filter(([k, o]) => o.size > 0 && !named.has(k) && !twins.has(k) && !(o.etag && bySum.has(`${o.size}:${o.etag}`)));
  const bySize = new Map<number, string[]>(left.map(([, o]) => [o.size, []]));
  for (const [k, o] of ours) bySize.get(o.size)?.push(k);
  await parallel(left, 6, async ([k, o]) => {
    for (const c of bySize.get(o.size) ?? []) {
      if (await sameFile([k, o], [c, ours.get(c)!], d.md5)) {
        twins.set(k, c);
        return;
      }
    }
  });
  const lines = ["file,bytes,same_file_that_stays"];
  let free = 0;
  for (const [k, o] of copies) {
    const twin = twins.get(k) ?? (o.size > 0 && o.etag && !multipart(o) ? bySum.get(`${o.size}:${o.etag}`) : undefined);
    if (!twin || named.has(k)) continue;
    lines.push(`${k},${o.size},${twin}`);
    free += o.size;
  }
  res.removable = { files: lines.length - 1, GB: gb(free) };
  res.list = `cleanup/trending-duplicates-${opts.stamp ?? new Date().toISOString().replace(/[:.]/g, "-")}${apply ? "-applied" : ""}.csv`;
  await d.save(res.list, `${lines.join("\n")}\n`);
  d.log(`${res.removable.files} copies nothing names any more (${res.removable.GB} GB): ${res.list}`);
  return res;
}
