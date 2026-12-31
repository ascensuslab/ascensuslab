// SERVER ONLY — CL1: the daily run of shrink.ts (the rule and the why are there). It lists the followed profiles' files,
// reads the posts to keep, and makes the old ones lighter IN PLACE. The only code that writes under `trends/` or deletes
// from the public bucket, and it deletes one kind of file: a reel's `_p` version, after the reel's own address was read
// back at that version's size. Stops before touching anything when the keep list can't be read or looks empty.
import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { readOriginKey } from "@/lib/originals";
import { parallel } from "@/lib/parallel";
import { R2_BUCKET, copyInR2, headR2, putBytesToR2, r2Client } from "@/lib/r2";
import { postKeyOfId, postKeyOfItem } from "@/lib/trending/postKey";
import { PROFILES_PREFIX, SLIDE_MAX_BYTES, SLIDE_WIDTH, isSmallVersionKey, planShrink, postsNamedIn, type ReelJob, type ShrinkPlan, type SlideJob, type StoredObject } from "@/lib/trending/shrink";
import { CAROUSEL_SWAP } from "@/lib/tutorials/carouselSwap";

const LIST_LANES = 16;
const REEL_LANES = 24;
const SLIDE_LANES = 8;
const PAGE = 1000;

export type ShrinkOptions = {
  /** default true: count only, change nothing */
  dryRun?: boolean;
  /** at most this many files changed in one run; the rest waits for the next */
  maxFiles?: number;
  /** no new file is started past this many ms */
  budgetMs?: number;
  /** more posts to keep: post keys, or any text naming their files */
  keep?: Iterable<string>;
  /** only these profile folders (`instagram_handle`) */
  profiles?: readonly string[];
  now?: number;
  log?: (line: string) => void;
  /** told every planned file (the key list of a dry run) */
  each?: (job: { key: string; bytes: number; small: number | null }) => void;
};
export type ShrinkResult = {
  dryRun: boolean;
  profiles: number;
  keep: number;
  planned: { reels: number; slides: number; bytes: number };
  done: { reels: number; slides: number; freed: number };
  skipped: Pick<ShrinkPlan, "kept" | "young" | "undated" | "noSmall">;
  left: number;
  errors: string[];
};

type Rows<T> = PromiseLike<{ data: unknown; error: { message: string } | null }> & { __rows?: T };
async function pages<T>(what: string, read: (from: number, to: number) => Rows<T>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await read(from, from + PAGE - 1);
    if (error) throw new Error(`the ${what} could not be read: ${error.message}`);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

/** The posts whose files stay as they are, as post keys: saved by anyone, used in a run, picked by the team (the Trending
 *  tab), shown in a tutorial. Throws when a list can't be read, or when nothing is saved or picked (a wrong database). */
export async function keepPosts(admin: SupabaseClient): Promise<Set<string>> {
  const [saves, runs, picks] = await Promise.all([
    pages<{ item_id: string }>("saves", (a, b) => admin.from("saved_items").select("item_id").not("item_id", "is", null).order("id").range(a, b)),
    pages<{ originals: unknown }>("runs", (a, b) => admin.from("workflow_runs").select("originals:params->originals").not("params->originals", "is", null).order("id").range(a, b)),
    pages<{ id: string; original_url: string }>("team's picks", (a, b) => admin.from("trending_items").select("id, original_url").neq("source", "profile").order("id").range(a, b)),
  ]);
  if (!saves.length || !picks.length) throw new Error(`the keep list looks wrong (${saves.length} saves, ${picks.length} team picks): nothing changed`);
  const keep = new Set<string>(postsNamedIn(JSON.stringify(CAROUSEL_SWAP)));
  const add = (k: string | null) => void (k && keep.add(k));
  for (const s of saves) add(postKeyOfId(s.item_id));
  for (const r of runs) if (Array.isArray(r.originals)) for (const o of r.originals) add(postKeyOfId(readOriginKey(o)?.id ?? ""));
  // a save or a use of a team's pick names the pick's own id: every pick is here, so its post is kept too
  for (const p of picks) add(postKeyOfItem(p));
  return keep;
}

async function list(prefix: string, delimiter?: string): Promise<{ folders: string[]; objects: StoredObject[] }> {
  const folders: string[] = [];
  const objects: StoredObject[] = [];
  let token: string | undefined;
  do {
    const out = await r2Client().send(new ListObjectsV2Command({ Bucket: R2_BUCKET(), Prefix: prefix, Delimiter: delimiter, ContinuationToken: token }));
    for (const p of out.CommonPrefixes ?? []) if (p.Prefix) folders.push(p.Prefix);
    for (const o of out.Contents ?? []) if (o.Key) objects.push({ key: o.Key, size: o.Size ?? 0, etag: o.ETag ? o.ETag.replace(/"/g, "") : null });
    token = out.IsTruncated ? out.NextContinuationToken : undefined;
  } while (token);
  return { folders, objects };
}

/** the reel's address now answers its small version → the bytes freed */
async function shrinkReel(job: ReelJob): Promise<number> {
  if (!isSmallVersionKey(job.from)) throw new Error("not a small version");
  await copyInR2(job.from, job.key, { contentType: "video/mp4", ifMatch: job.fromEtag });
  const now = await headR2(job.key);
  if (now?.size !== job.smallBytes) throw new Error(`reads ${now?.size ?? "nothing"} after the copy, not ${job.smallBytes}`);
  await r2Client().send(new DeleteObjectCommand({ Bucket: R2_BUCKET(), Key: job.from }));
  return job.bytes;
}

/** a carousel picture SLIDE_WIDTH wide, under SLIDE_MAX_BYTES */
export async function smallSlide(bytes: Uint8Array): Promise<Buffer> {
  for (const [width, quality] of [[SLIDE_WIDTH, 72], [SLIDE_WIDTH, 55], [480, 50], [320, 45]] as const) {
    const out = await sharp(bytes).rotate().resize({ width, withoutEnlargement: true }).jpeg({ quality, mozjpeg: true }).toBuffer();
    if (out.length < SLIDE_MAX_BYTES) return out;
  }
  throw new Error("no small version under the limit");
}
async function shrinkSlide(job: SlideJob): Promise<number> {
  const got = await r2Client().send(new GetObjectCommand({ Bucket: R2_BUCKET(), Key: job.key }));
  if (!got.Body) throw new Error("the picture was not read");
  const small = await smallSlide(await got.Body.transformToByteArray());
  await putBytesToR2(job.key, small, "image/jpeg");
  return job.bytes - small.length;
}

export async function shrinkOldTrends(admin: SupabaseClient, opts: ShrinkOptions = {}): Promise<ShrinkResult> {
  const { dryRun = true, maxFiles = 40_000, budgetMs = 45 * 60_000, now = Date.now(), log = () => {} } = opts;
  const started = Date.now();
  const keep = await keepPosts(admin);
  for (const k of opts.keep ?? []) {
    if (k.startsWith("post:")) keep.add(k);
    else for (const p of postsNamedIn(k)) keep.add(p);
  }
  const folders = opts.profiles?.map((p) => `${PROFILES_PREFIX}${p}/`) ?? (await list(PROFILES_PREFIX, "/")).folders;
  const res: ShrinkResult = {
    dryRun, profiles: folders.length, keep: keep.size,
    planned: { reels: 0, slides: 0, bytes: 0 }, done: { reels: 0, slides: 0, freed: 0 },
    skipped: { kept: 0, young: 0, undated: 0, noSmall: 0 }, left: 0, errors: [],
  };
  const reels: ReelJob[] = [];
  const slides: SlideJob[] = [];
  await parallel(folders, LIST_LANES, async (folder) => {
    try {
      const plan = planShrink((await list(folder)).objects, { now, keep });
      for (const j of plan.reels) reels.push(j);
      for (const j of plan.slides) slides.push(j);
      for (const k of ["kept", "young", "undated", "noSmall"] as const) res.skipped[k] += plan[k];
    } catch (e) {
      res.errors.push(`${folder}: ${e instanceof Error ? e.message : String(e)}`);
    }
  });
  res.planned = { reels: reels.length, slides: slides.length, bytes: [...reels, ...slides].reduce((n, j) => n + j.bytes, 0) };
  if (opts.each) {
    for (const j of reels) opts.each({ key: j.key, bytes: j.bytes, small: j.smallBytes });
    for (const j of slides) opts.each({ key: j.key, bytes: j.bytes, small: null });
  }
  log(`${folders.length} profiles, ${keep.size} posts kept: ${reels.length} reels and ${slides.length} pictures to make lighter (${(res.planned.bytes / 1e9).toFixed(1)} GB)`);
  if (dryRun) return res;

  let room = maxFiles;
  const run = async <J extends { key: string }>(jobs: readonly J[], lanes: number, kind: "reels" | "slides", work: (j: J) => Promise<number>) => {
    const take = jobs.slice(0, Math.max(0, room));
    room -= take.length;
    await parallel(take, lanes, async (job) => {
      if (Date.now() - started > budgetMs) return;
      try {
        res.done.freed += await work(job);
        res.done[kind]++;
      } catch (e) {
        res.errors.push(`${job.key}: ${e instanceof Error ? e.message : String(e)}`);
      }
    });
  };
  await run(reels, REEL_LANES, "reels", shrinkReel);
  await run(slides, SLIDE_LANES, "slides", shrinkSlide);
  res.left = reels.length + slides.length - res.done.reels - res.done.slides;
  log(`${res.done.reels} reels and ${res.done.slides} pictures made lighter, ${(res.done.freed / 1e9).toFixed(1)} GB freed, ${res.left} left, ${res.errors.length} errors`);
  return res;
}
