// CL1 (2026-12-31) — old trend files become their small version. The owner, on the Cloudflare bill: "we need to get 10$
// monthyl", then "is there a way to just have a limit … so we don't have to say all of it all the time … let's just go
// with 30 days". A followed profile's reel or carousel picture posted more than KEEP_DAYS ago keeps its address and gets
// lighter, so nothing goes blank in the Lab or in Trend Hub:
//   • a reel `<post>.mp4` is replaced by its own full-length 360p version `<post>_p.mp4` (the agency's importer writes it
//     beside every reel), then the `_p` file goes — its absence is what says "done";
//   • a carousel picture `posts/<post>_<n>.jpg` over SLIDE_MAX_BYTES is replaced by a JPEG SLIDE_WIDTH wide, always under
//     that size — its size is what says "done".
// Left alone: covers, stills, a carousel's videos, highlights, trends/media, a reel with no `_p`, a post whose id gives no
// date, and every post in the keep list (shrinkRun.ts: saved, used in a run, picked by the team, shown in a tutorial).
// Pure: the reading and the writing are shrinkRun.ts. Golden: scripts/trending-shrink-golden.mts.
import { postKey } from "@/lib/trending/postKey";

export const KEEP_DAYS = 30;
export const SLIDE_MAX_BYTES = 100_000;
export const SLIDE_WIDTH = 640;
export const PROFILES_PREFIX = "trends/profiles/";

export type StoredObject = { key: string; size: number; etag: string | null };
export type ReelJob = { key: string; from: string; fromEtag: string | null; bytes: number; smallBytes: number };
export type SlideJob = { key: string; bytes: number };
export type ShrinkPlan = { reels: ReelJob[]; slides: SlideJob[]; kept: number; young: number; undated: number; noSmall: number };

const REEL_RE = /^trends\/profiles\/([a-z0-9]+)_[^/]+\/([^/]+)\.mp4$/;
const SLIDE_RE = /^trends\/profiles\/([a-z0-9]+)_[^/]+\/posts\/([^/]+)_\d+\.jpg$/;
const SMALL_SUFFIX = "_p.mp4";
const DAY_MS = 86_400_000;

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
/** when a post was made, read from its id: an Instagram shortcode's first 11 characters and a TikTok id both carry their
 *  time. null = no date in it (then the file is left alone). */
export function postedAt(network: string, post: string): number | null {
  let ms: number;
  if (network === "tiktok") {
    if (!/^\d{17,20}$/.test(post)) return null;
    ms = Number(BigInt(post) >> BigInt(32)) * 1000;
  } else if (network === "instagram") {
    const code = post.slice(0, 11);
    if (code.length < 10 || !/^[A-Za-z0-9_-]+$/.test(code)) return null;
    let id = BigInt(0);
    for (const ch of code) id = id * BigInt(64) + BigInt(B64.indexOf(ch));
    ms = Number(id >> BigInt(23)) + 1_314_220_021_721;
  } else return null;
  return ms > Date.UTC(2010, 0, 1) && ms < Date.UTC(2100, 0, 1) ? ms : null;
}

/** every post a text names by a file of a followed profile's, as post keys (a tutorial's pictures, a list of addresses) */
export function postsNamedIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/trends\/profiles\/([a-z0-9]+)_[^/"\s]+\/(posts\/)?([A-Za-z0-9_-]+)\.[a-z0-9]+/g)) {
    out.add(postKey(m[1], m[3]));
    // a picture's `<post>_<n>`, a still's `<post>_p`: the post itself too
    out.add(postKey(m[1], m[3].replace(/_(?:\d+|p|cover)$/, "")));
  }
  return [...out];
}

/** What to make lighter among one profile's files. `keep` = post keys (postKey.ts) that stay as they are. */
export function planShrink(objects: readonly StoredObject[], opts: { now: number; keep: ReadonlySet<string>; keepDays?: number }): ShrinkPlan {
  const plan: ShrinkPlan = { reels: [], slides: [], kept: 0, young: 0, undated: 0, noSmall: 0 };
  const before = opts.now - (opts.keepDays ?? KEEP_DAYS) * DAY_MS;
  const byKey = new Map(objects.map((o) => [o.key, o]));
  /** may this post's files change? (counts why not) */
  const old = (network: string, post: string): boolean => {
    const at = postedAt(network, post);
    if (at === null) plan.undated++;
    else if (at >= before) plan.young++;
    else if (opts.keep.has(postKey(network, post))) plan.kept++;
    else return true;
    return false;
  };
  for (const o of objects) {
    const reel = REEL_RE.exec(o.key);
    if (reel) {
      // a small version is one only beside its reel: about 40 real post ids end in "_p"
      if (o.key.endsWith(SMALL_SUFFIX) && byKey.has(o.key.slice(0, -SMALL_SUFFIX.length) + ".mp4")) continue;
      const small = byKey.get(o.key.slice(0, -4) + SMALL_SUFFIX);
      if (!old(reel[1], reel[2])) continue;
      // the same size = a run that stopped between the copy and the delete: done again, then the `_p` goes
      if (!small || small.size <= 0 || small.size > o.size) plan.noSmall++;
      else plan.reels.push({ key: o.key, from: small.key, fromEtag: small.etag, bytes: o.size, smallBytes: small.size });
      continue;
    }
    const slide = SLIDE_RE.exec(o.key);
    if (slide && o.size > SLIDE_MAX_BYTES && old(slide[1], slide[2])) plan.slides.push({ key: o.key, bytes: o.size });
  }
  return plan;
}

/** the one kind of file this job may delete: a reel's small version */
export const isSmallVersionKey = (key: string): boolean => REEL_RE.test(key) && key.endsWith(SMALL_SUFFIX);
