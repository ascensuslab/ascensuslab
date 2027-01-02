// Trending — an item's files onto OUR storage before anything uses them. SERVER-ONLY.
// Originals, untouched: the file is streamed byte for byte (no re-encode, no resize — the size cap below only
// refuses) to uploads/{user}/trending/{item}/{n}.{ext} (every segment sanitized). HEAD first: a key that exists
// is reused (a second Send of the same item copies nothing). A file already on our storage (the mock's
// every file) passes through unchanged. The item is the SOURCE's (the route re-reads it by id) — the
// client never sends a URL; anything not a public http(s) address is refused before a fetch.
// Failures are TrendingSourceError: an expired / refused signed link (401 / 403) says so in words;
// the caller stages nothing unless every requested file landed.
// copyMany takes several items (≤ MAX_COPY_ITEMS, ≤ MAX_COPY_TOTAL files) in one call, the same 4 lanes over every
// file; the first failure fails the call as "@handle: <reason>" (with the item's id), files already copied stay on R2
// (reused next time). copyItemMedia is copyMany of one.
// Hardening: (1) a size cap — TRENDING_MAX_COPY_BYTES, default 512 MB: the GET's content-length is read before the body
// ("file 1 is 1.3 GB — over the 512 MB copy limit"); no length → the stream is counted in a Transform and aborted past
// the cap (nothing lands). (2) the address by RESOLUTION, not just the literal: dns lookup (all) before every fetch,
// refused when ANY address is loopback / private / link-local / CGNAT / multicast / reserved (v4 and v6: ::1, fc00::/7,
// fe80::/10, ff00::/8, ::ffff:v4-mapped), one log line per refusal; redirects are followed by hand (≤ MAX_HOPS), each
// hop checked the same way. (The lookup and the fetch resolve separately — a rebinding DNS could still answer
// differently in between; pinning the address would need a custom dispatcher. The URLs come from the agency's API, not
// from users.)
// Every copy is put immutable (IMMUTABLE_CACHE — the key is written once, a second Send reuses it), and a video on our
// storage — a fresh copy or a reused one — gets its still next to it (posterServer.ensurePoster; a HEAD when it is
// already there). A still that could not be made never fails the copy.
// The store (docs/TRENDING.md "Stored"): ONE shared copy per agency item, made by the Trigger.dev task trending-copy
// through this same copier with `keyFor` (the shared keys below: trending/{network}/{id}/{n}.{ext},
// trending/highlights/{handle}/{id.stamp}/{n}.{ext}, trending/profiles/{network}/{handle}/avatar.{ext}). The per-user
// key stays the default for the copy route / the MCP / the batch — but copyMany first asks the store: a file whose
// stored copy was made from the same agency URL is answered at once (no per-user copy, no download).

import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { createHash } from "node:crypto";
import * as dns from "node:dns";
import { isIP } from "node:net";
import { IMMUTABLE_CACHE, R2_BUCKET, R2_PUBLIC, r2Client } from "@/lib/r2";
import { isOwnStorageUrl } from "@/lib/media";
import { mediaType, typeOfExt } from "@/lib/mediaTypes";
import { posterUrlOf } from "@/lib/poster";
import { ensurePoster } from "@/lib/posterServer";
import { parallel } from "@/lib/parallel";
import { TrendingSourceError } from "@/lib/trending/errors";
import { ownFileOf } from "@/lib/trending/agencyFile";
import { fmtBytes } from "@/lib/trending/format";
import { MAX_COPY_TOTAL, type TrendingCopiedItemFile, type TrendingItem, type TrendingMedia } from "@/lib/trending/types";

/** at most this many files per copy (a carousel's slides) */
export const MAX_COPY_FILES = 20;
const LANES = 4;

/** a storage path segment: letters, digits, _ and - only */
const seg = (s: string): string => s.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80) || "x";
/** the sanitizer, for the store's keys (every segment of a shared key goes through it) */
export const storageSegment = seg;

/** what a key builder gets: the item, the media index, the file's extension → the bucket key */
export type KeyFor = (item: TrendingItem, n: number, ext: string) => string;

/** The store's shared key of an agency item's file: trending/{network}/{id}/{n}.{ext} — `n` is the key's index
*  (a media change is copied under new indexes; the old keys stay — originals are sacred). */
export const sharedItemKey = (network: string, id: string, n: number, ext: string): string => `trending/${seg(network)}/${seg(id)}/${n}.${seg(ext)}`;
/** …a highlight's story file: trending/highlights/{handle}/{id.stamp}/{n}.{ext} (`copyId` = shape.highlightAsItem's id,
 *  which carries scraped_at — a re-scrape never reuses an old file) */
export const sharedHighlightKey = (handle: string, copyId: string, n: number, ext: string): string =>
  `trending/highlights/${seg(handle)}/${seg(copyId)}/${n}.${seg(ext)}`;
/** …a followed profile's avatar: trending/profiles/{network}/{handle}/avatar-{hash of the agency's URL}.{ext} — the hash
 *  because a new avatar must land under a new key (every server write is immutable, docs/INSTANT.md rule 3; HEAD-and-
 *  reuse would keep answering the old picture under a fixed name) */
export const sharedAvatarKey = (network: string, handle: string, src: string, ext: string): string =>
  `trending/profiles/${seg(network)}/${seg(handle)}/avatar-${createHash("sha1").update(src).digest("hex").slice(0, 10)}.${seg(ext)}`;
/** …a highlight's cover: next to its stories, trending/highlights/{handle}/{id.stamp}/cover.{ext} */
export const sharedCoverKey = (handle: string, copyId: string, ext: string): string => `trending/highlights/${seg(handle)}/${seg(copyId)}/cover.${seg(ext)}`;

const TYPE_EXT: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/heic": "heic",
};

export function extOf(m: Pick<TrendingMedia, "content_type" | "url" | "kind">): string {
  const byType = TYPE_EXT[m.content_type.split(";")[0].trim().toLowerCase()];
  if (byType) return byType;
  const fromUrl = m.url.split("?")[0].match(/\.([a-z0-9]{2,4})$/i)?.[1]?.toLowerCase();
  if (fromUrl && Object.values(TYPE_EXT).includes(fromUrl)) return fromUrl;
  if (fromUrl === "jpeg") return "jpg";
  return m.kind === "video" ? "mp4" : "jpg";
}

/** true for a public http(s) address — no credentials, no localhost / private / link-local literal */
function fetchable(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.password) return false;
  const h = u.hostname.toLowerCase();
  if (h === "localhost" || /\.(localhost|local|internal)$/.test(h) || h.startsWith("[")) return false;
  const ip = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(h);
  if (ip) {
    const [a, b] = [Number(ip[1]), Number(ip[2])];
    if (a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) {
      return false;
    }
  }
  return true;
}

/** the copy's size cap (TRENDING_MAX_COPY_BYTES, default 512 MB) */
const maxBytes = (): number => {
  const v = Number(process.env.TRENDING_MAX_COPY_BYTES);
  return Number.isFinite(v) && v > 0 ? v : 512 * 1024 * 1024;
};
/** redirects followed by hand, each hop checked */
const MAX_HOPS = 3;

/** a v4 address outside the public internet: this network, private, loopback, CGNAT, link-local, multicast, reserved */
function privateV4(a: string): boolean {
  const o = a.split(".").map(Number);
  if (o.length !== 4 || o.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return true;
  const [p, q] = o;
  return p === 0 || p === 10 || p === 127 || p >= 224 || (p === 169 && q === 254) || (p === 172 && q >= 16 && q <= 31) || (p === 192 && q === 168) || (p === 100 && q >= 64 && q <= 127);
}
/** a v6 address outside the public internet: ::, ::1, fc00::/7, fe80::/10, ff00::/8, and v4-mapped / -compatible ones by their v4 */
function privateV6(a: string): boolean {
  const x = a.toLowerCase().split("%")[0];
  if (x === "::" || x === "::1") return true;
  const mapped = /^::(ffff:)?(\d+\.\d+\.\d+\.\d+)$/.exec(x);
  if (mapped) return privateV4(mapped[2]);
  const hexMapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(x);
  if (hexMapped) {
    const hi = parseInt(hexMapped[1], 16);
    const lo = parseInt(hexMapped[2], 16);
    return privateV4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  const first = parseInt(x.split(":")[0] || "0", 16);
  return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00;
}
const privateAddress = (a: string): boolean => (isIP(a) === 6 ? privateV6(a) : privateV4(a));

/** GET the file, checking every hop: the literal (fetchable), then every address the host resolves to; a
 *  redirect is followed by hand (≤ MAX_HOPS). → the final non-redirect answer. */
/** a public file's GET, every hop checked (see the header); exported for the Studio's voice samples (AU1) */
export async function safeGet(url: string, n: number): Promise<Response> {
  let at = url;
  for (let hop = 0; ; hop++) {
    if (!fetchable(at)) throw new TrendingSourceError(`The feed's link to file ${n + 1} isn't a public http(s) address — not fetched.`, 422);
    const host = new URL(at).hostname.replace(/^\[|\]$/g, "");
    let addrs: { address: string }[];
    try {
      addrs = await dns.promises.lookup(host, { all: true, verbatim: true });
    } catch (e) {
      throw new TrendingSourceError(`File ${n + 1}'s host doesn't resolve (${e instanceof Error ? e.message : String(e)}).`, 502);
    }
    const bad = addrs.find((a) => privateAddress(a.address));
    if (bad || addrs.length === 0) {
      console.warn(`trending copy: refused ${host} → ${bad?.address ?? "no address"} (not a public address)`);
      throw new TrendingSourceError(`The feed's link to file ${n + 1} leads to a non-public address — not fetched.`, 422);
    }
    const res = await fetch(at, { redirect: "manual" });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      await res.body?.cancel().catch(() => {});
      if (hop >= MAX_HOPS) throw new TrendingSourceError(`The feed's link to file ${n + 1} redirects more than ${MAX_HOPS} times — not followed.`, 502);
      at = new URL(res.headers.get("location")!, at).toString();
      continue;
    }
    return res;
  }
}

/** Stream the answer's body to R2 under `key`, counted: past the cap it stops and nothing is stored. → bytes */
export async function streamToR2(res: Response, key: string, contentType: string, n: number): Promise<number> {
  const cap = maxBytes();
  const len = Number(res.headers.get("content-length"));
  if (Number.isFinite(len) && len > cap) {
    await res.body?.cancel().catch(() => {});
    throw new TrendingSourceError(`file ${n + 1} is ${fmtBytes(len)} — over the ${fmtBytes(cap)} copy limit`, 422);
  }
  let bytes = 0;
  let over = false;
  const counted = res.body!.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, ctl) {
        bytes += chunk.byteLength;
        if (bytes > cap) {
          over = true;
          ctl.error(new Error("over the copy limit"));
        } else ctl.enqueue(chunk);
      },
    }),
  );
  try {
    await new Upload({
      client: r2Client(),
      params: { Bucket: R2_BUCKET(), Key: key, Body: counted, ContentType: contentType, CacheControl: IMMUTABLE_CACHE },
    }).done();
  } catch (e) {
    if (over) throw new TrendingSourceError(`file ${n + 1} is over the ${fmtBytes(cap)} copy limit (stopped at ${fmtBytes(cap)}, nothing stored)`, 422);
    throw e;
  }
  return bytes;
}

const notFound = (e: unknown): boolean =>
  (e as { name?: string })?.name === "NotFound" || (e as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode === 404;

/** a file as the copy answers it (the name and the sizes from the item; url / bytes added by the caller) */
function fileBase(item: TrendingItem, n: number): Omit<TrendingCopiedItemFile, "url" | "bytes"> {
  const m = item.media[n];
  const who = item.author_handle.replace(/^@/, "") || "trending";
  return {
    id: item.id,
    kind: m.kind,
    width: m.width,
    height: m.height,
    seconds: m.duration_seconds,
    name: item.media.length > 1 ? `${who}-${n + 1}` : who,
  };
}

/** the per-user key (the copy route, the MCP, the batch — the default) */
const userKey = (userId: string): KeyFor => (item, n, ext) => `uploads/${seg(userId)}/trending/${seg(item.id)}/${n}.${ext}`;

async function copyOne(keyFor: KeyFor, item: TrendingItem, n: number): Promise<TrendingCopiedItemFile> {
  const m = item.media[n];
  const base = fileBase(item, n);
  if (!m.url) throw new TrendingSourceError(`File ${n + 1} of this item has no link.`, 422);
  if (isOwnStorageUrl(m.url)) return { ...base, url: m.url, bytes: m.bytes };
  // TD1: the agency's Worker address of a file it also wrote into our bucket → that file, no second copy
  const own = await ownFileOf(m.url, m.bytes);
  if (own) return { ...base, ...own };
  if (!fetchable(m.url)) throw new TrendingSourceError(`The feed's link to file ${n + 1} isn't a public http(s) address — not fetched.`, 422);

  const key = keyFor(item, n, extOf(m));
  const head = await r2Client()
    .send(new HeadObjectCommand({ Bucket: R2_BUCKET(), Key: key }))
    .catch((e: unknown) => {
      if (notFound(e)) return null;
      throw e;
    });
  const url = `${R2_PUBLIC()}/${key}`;
  // a video's still (see the header) — awaited inside the lane, never a failure of the copy
  const still = async () => {
    if (posterUrlOf(url)) await ensurePoster(url);
  };
  if (head) {
    await still();
    return { ...base, url, bytes: head.ContentLength ?? m.bytes };
  }

  const res = await safeGet(m.url, n);
  if (res.status === 401 || res.status === 403) {
    await res.body?.cancel().catch(() => {});
    throw new TrendingSourceError(
      `The feed's link to file ${n + 1} was refused (HTTP ${res.status}) — it has probably expired. Refresh the feed and try again.`,
      502,
    );
  }
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => {});
    throw new TrendingSourceError(`Fetching file ${n + 1} from the feed failed (HTTP ${res.status}).`, 502);
  }
  // stored only as a media type of the allowlist — the feed's declared one, else the answer's, else the key's extension's
  // (an HTML error page or an SVG served for a picture is stored as the picture type: inert, never text/html)
  const declared = /^(video|image)\//i.test(m.content_type) ? m.content_type : (res.headers.get("content-type") ?? "");
  const type = mediaType(declared, ["image", "video"]) ?? typeOfExt(key.split(".").pop()) ?? (m.kind === "video" ? "video/mp4" : "image/jpeg");
  let bytes: number;
  try {
    bytes = await streamToR2(res, key, type, n);
  } catch (e) {
    if (e instanceof TrendingSourceError) throw e;
    throw new TrendingSourceError(`Copying file ${n + 1} to your storage failed (${e instanceof Error ? e.message : String(e)}).`, 502);
  }
  await still();
  return { ...base, url, bytes: bytes || m.bytes };
}

/** the file indexes `which` names on this item (deduped, in range, in the order asked) */
const indexesOf = (item: TrendingItem, which: number[] | "all"): number[] =>
  which === "all" ? item.media.map((_, i) => i) : [...new Set(which)].filter((n) => Number.isInteger(n) && n >= 0 && n < item.media.length);

/** The store's copies of these items' files: per item id, per media index, the stored file — only when it was copied
*  from the URL the item has now. Never throws: no table, no env, a failed read → nothing (the copy goes on). Loaded
*  lazily (the poster golden imports this file with no database). */
async function storedFiles(items: TrendingItem[]): Promise<Map<string, Map<number, { url: string; bytes: number | null }>>> {
  const want = items.filter((it) => it.media.some((m) => m.url && !isOwnStorageUrl(m.url)));
  if (!want.length || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return new Map();
  try {
    const { storedCopiesOf } = await import("@/lib/trending/stored");
    return await storedCopiesOf(want);
  } catch (e) {
    console.warn(`trending copy: the store's copies could not be read (${e instanceof Error ? e.message : String(e)}) — copying as before`);
    return new Map();
  }
}

/** Copy several items' files → every file in the order asked (item by item, index by index). Throws the
 *  first failure as a TrendingSourceError "@handle: <reason>" carrying the item's id — files already copied
 *  stay (reused next time), none is returned.
 *  `opts.keyFor` (the store's copier): where each file goes — and then the store is not asked (it IS the store).
 *  Without it: the per-user key, and a file the store already holds (copied from the same URL) is answered at once. */
export async function copyMany(
  userId: string,
  reqs: { item: TrendingItem; which: number[] | "all" }[],
  opts: { keyFor?: KeyFor } = {},
): Promise<TrendingCopiedItemFile[]> {
  const jobs: { item: TrendingItem; n: number }[] = [];
  for (const { item, which } of reqs) {
    const idx = indexesOf(item, which);
    if (idx.length === 0) throw new TrendingSourceError(`${item.author_handle}: nothing to copy — no such file.`, 422, item.id);
    if (idx.length > MAX_COPY_FILES) throw new TrendingSourceError(`${item.author_handle}: at most ${MAX_COPY_FILES} files per item.`, 422, item.id);
    for (const n of idx) jobs.push({ item, n });
  }
  if (jobs.length > MAX_COPY_TOTAL) throw new TrendingSourceError(`At most ${MAX_COPY_TOTAL} files per copy (asked for ${jobs.length}).`, 422);
  const out: (TrendingCopiedItemFile | null)[] = jobs.map(() => null);
  const keyFor = opts.keyFor ?? userKey(userId);
  const stored = opts.keyFor ? new Map() : await storedFiles(reqs.map((r) => r.item));
  jobs.forEach(({ item, n }, k) => {
    const hit = stored.get(item.id)?.get(n);
    if (hit) out[k] = { ...fileBase(item, n), url: hit.url, bytes: hit.bytes ?? item.media[n].bytes };
  });
  let first: TrendingSourceError | null = null;
  await parallel(jobs, LANES, async ({ item, n }, k) => {
    if (first || out[k]) return;
    try {
      out[k] = await copyOne(keyFor, item, n);
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      first ??= new TrendingSourceError(`${item.author_handle}: ${why}`, e instanceof TrendingSourceError ? e.status : 502, item.id);
    }
  });
  if (first) throw first;
  return out as TrendingCopiedItemFile[];
}

/** Copy `which` of ONE item's files (the single Send / Use as Studio canvas) — copyMany of one. */
export async function copyItemMedia(userId: string, item: TrendingItem, which: number[] | "all", opts: { keyFor?: KeyFor } = {}): Promise<TrendingCopiedItemFile[]> {
  return copyMany(userId, [{ item, which }], opts);
}
