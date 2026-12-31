// SERVER ONLY — lossless MP4 faststart (moves the moov atom to byte 0 so browsers start playing on the first 64 KB
// range request instead of seeking to the end of a 7–15 MB file) + fire-and-forget Cloudflare thumb warming on settle.

import type { ModelKind } from "@/lib/models/types";
import { posterUrlOf } from "@/lib/poster";
import { mirrorFileType, putBytesToR2, streamBodyToR2 } from "@/lib/r2";
import { thumbUrl } from "@/lib/thumb";

const FASTSTART_MAX_BYTES = 60 * 1024 * 1024;
/** what a put of the moved file is left at least, for the move to be tried (mirrorVideoToR2) */
const REMUX_PUT_MARGIN_MS = 5_000;
const WARM_ACCEPT = "image/avif,image/webp,image/apng,image/*,*/*;q=0.8";

/** Walk top-level ISO BMFF MP4 boxes: returns true when `moov` appears before `mdat` (already faststart). Pure. */
export function hasFaststartMoov(buf: Buffer): boolean {
  let offset = 0;
  const len = buf.length;
  while (offset + 8 <= len) {
    let size = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
    if (type === "moov") return true;
    if (type === "mdat") return false;
    if (size === 1) {
      if (offset + 16 > len) return false;
      const hi = buf.readUInt32BE(offset + 8);
      const lo = buf.readUInt32BE(offset + 12);
      size = hi * 4294967296 + lo;
      if (size < 16) return false;
    } else if (size === 0) {
      return false;
    } else if (size < 8) {
      return false;
    }
    offset += size;
  }
  return false;
}

/** OP12 D2 (Bartolic, 12-08: the repackaged file IS the stored original — never re-encoded). Fast start WITHOUT a
 *  remux: the index box (moov) moves to just after `ftyp` and every chunk offset in it (stco / co64) grows by the moov's
 *  size. Every other box keeps its bytes — ftyp, free, mdat, uuid (XMP, provenance manifests), anything unknown — the
 *  writer tag, the tags where they were, and the file keeps its length. An ffmpeg remux could not: it drops uuid boxes,
 *  rewrites ftyp and the writer tag and moves the tags, and `ffmpeg -i` cannot see any of it (audit, 12-08). */

/** a box: its type, where it starts, its whole size and its header's size */
type Box = { type: string; at: number; size: number; head: number };

/** the boxes from `start` to `end` of `b`; throws when one runs past its parent or bytes are left over */
function boxesOf(b: Buffer, start: number, end: number): Box[] {
  const out: Box[] = [];
  let o = start;
  while (o + 8 <= end) {
    let size = b.readUInt32BE(o);
    const type = b.toString("latin1", o + 4, o + 8);
    let head = 8;
    if (size === 1) {
      if (o + 16 > end) throw new Error("a box runs past its parent");
      size = Number(b.readBigUInt64BE(o + 8));
      head = 16;
    } else if (size === 0) {
      size = end - o;
    }
    if (size < head || o + size > end) throw new Error("a box runs past its parent");
    out.push({ type, at: o, size, head });
    o += size;
  }
  if (o !== end) throw new Error("bytes left after the last box");
  return out;
}

/** the boxes on the way to the chunk offsets (a track's sample table) */
const MOOV_PATH = new Set(["moov", "trak", "mdia", "minf", "stbl"]);
/** boxes whose own absolute offsets this move does not rewrite (a compressed index, auxiliary offsets, an item table) */
const REFUSED = ["cmov", "saio", "iloc"];
/** the uuid box usertype of a C2PA manifest (d8fec3d6-1b0e-483c-9297-5828877ec481) */
const C2PA_UUID = Buffer.from("d8fec3d61b0e483c92975828877ec481", "hex");

/** The moov moved first (pure). `{ buffer }` when moved: the same bytes in another order but for the chunk offsets;
 *  `{ why }` when the provider's bytes must be stored as sent: ftyp not first, not exactly one moov, a fragmented file
 *  (moof), no mdat, a C2PA manifest,
 *  a refused box anywhere in the moov or at the top, a chunk offset outside the span that moves, a 32-bit offset that
 *  would overflow, a box past its parent, no chunk offset found. */
export function moveMoovFirst(b: Buffer): { buffer: Buffer; why?: undefined } | { buffer?: undefined; why: string } {
  try {
    const top = boxesOf(b, 0, b.length);
    const types = top.map((x) => x.type);
    if (types.filter((t) => t === "moov").length !== 1) return { why: "not exactly one moov" };
    if (types.includes("moof")) return { why: "a fragmented file (moof)" };
    if (!types.includes("mdat")) return { why: "no mdat" };
    if (types[0] !== "ftyp") return { why: "ftyp is not the first box" };
    const mi = types.indexOf("moov");
    if (types.indexOf("mdat") > mi) return { why: "the moov is already first" };
    // a refused box at the top, or named inside any top-level box but the media (a meta's item table, say), or inside
    // the moov: refused, never guessed (conservative: its name anywhere in those bytes)
    const named = (from: number, to: number) => REFUSED.find((r) => {
      const i = b.indexOf(r, from, "latin1");
      return i >= 0 && i < to;
    });
    for (const x of top) {
      if (REFUSED.includes(x.type)) return { why: `a ${x.type} box` };
      // a C2PA provenance manifest signs the file's bytes (and holds an absolute offset): moving the moov would leave a
      // signature that no longer verifies — kept as sent (other uuid boxes move with the file)
      if (x.type === "uuid" && x.size >= x.head + 16 && b.subarray(x.at + x.head, x.at + x.head + 16).equals(C2PA_UUID)) return { why: "a C2PA manifest (signed bytes)" };
      const r = x.type === "mdat" ? undefined : named(x.at + 8, x.at + x.size);
      if (r) return { why: `a ${r} box in ${x.type}` };
    }
    const mv = top[mi];
    const ins = top[0].at + top[0].size;
    const moov = Buffer.from(b.subarray(mv.at, mv.at + mv.size));
    let n = 0;
    const walk = (start: number, end: number) => {
      for (const x of boxesOf(moov, start, end)) {
        if (MOOV_PATH.has(x.type)) walk(x.at + x.head, x.at + x.size);
        else if (x.type === "stco" || x.type === "co64") {
          const body = x.at + x.head;
          const w = x.type === "stco" ? 4 : 8;
          if (body + 8 > x.at + x.size) throw new Error(`a short ${x.type}`);
          const count = moov.readUInt32BE(body + 4);
          if (body + 8 + count * w > x.at + x.size) throw new Error(`a ${x.type} past its box`);
          for (let k = 0; k < count; k++) {
            const p = body + 8 + k * w;
            const v = w === 4 ? moov.readUInt32BE(p) : Number(moov.readBigUInt64BE(p));
            if (!(v >= ins && v < mv.at)) throw new Error("a chunk outside the span that moves");
            const nv = v + mv.size;
            if (w === 4) {
              if (nv > 0xffffffff) throw new Error("a 32-bit offset would overflow");
              moov.writeUInt32BE(nv, p);
            } else moov.writeBigUInt64BE(BigInt(nv), p);
            n++;
          }
        }
      }
    };
    walk(mv.head, mv.size);
    if (n === 0) return { why: "no chunk offset found" };
    const out = Buffer.concat([b.subarray(0, ins), moov, b.subarray(ins, mv.at), b.subarray(mv.at + mv.size)]);
    if (out.length !== b.length) return { why: "the length changed" };
    return { buffer: out };
  } catch (e) {
    return { why: errorWords(e) };
  }
}

/** what ensureFaststartBuffer did: `why` says, when the provider's bytes are stored as they are, the reason (for the log) */
export type Faststart = { buffer: Buffer; remuxed: boolean; why?: string };

/** Fast start for a provider's mp4 whose moov sits after its mdat: moveMoovFirst. Never throws; the original buffer
 *  (with `why`) when the move refuses; untouched when it is already fast start or too large. Pure and synchronous in
 *  effect (no process, no temp file); async for its callers. `remuxed` keeps its name: the file was repackaged. */
export async function ensureFaststartBuffer(buf: Buffer): Promise<Faststart> {
  if (buf.length < 32 || buf.length > FASTSTART_MAX_BYTES || hasFaststartMoov(buf)) return { buffer: buf, remuxed: false };
  const moved = moveMoovFirst(buf);
  return moved.buffer ? { buffer: moved.buffer, remuxed: true } : { buffer: buf, remuxed: false, why: moved.why };
}

/** A response body read whole, but never past `max` bytes whatever its Content-Length said: past it the read is
 *  cancelled and this throws (the caller then streams the provider's file instead). */
export async function readBounded(body: ReadableStream<Uint8Array>, max: number): Promise<Buffer> {
  const reader = body.getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) {
      await reader.cancel().catch(() => {});
      throw new Error(`the body passed ${Math.round(max / 1048576)} MB (its Content-Length said less)`);
    }
    parts.push(value);
  }
  return Buffer.concat(parts, n);
}

/** mirrorVideoToR2's clocks. `budgetMs` = the whole call's default when the caller gives none — the smallest a settle
 *  has (/api/reconcile: a 60 s function whose sweep starts rows for 20 s); `bufferedMs` = the most the buffered try
 *  may take of it (the request AND reading the body; at most half the call's budget). A golden shortens them; nothing
 *  else writes them. */
export const videoMirrorLimits = { budgetMs: 25_000, bufferedMs: 45_000, maxBufferedBytes: FASTSTART_MAX_BYTES };

/** Where a mirrored video goes: a fixed key and type (a Wan / upscale row's output_0.mp4), or a model run's
 *  `<keyBase>.<ext>` with the extension and type read from the provider's answer (mirrorFileType). */
export type VideoMirrorTarget = { key: string; contentType: string } | { keyBase: string; kind: ModelKind };
export type VideoMirror = {
  url: string;
  key: string;
  contentType: string;
  bytes: number;
  /** buffered = read whole, faststart remux when the file needs it; streamed = the provider's bytes piped through
   *  (no or a large Content-Length); fallback = the buffered copy failed, the provider's bytes streamed instead */
  via: "buffered" | "streamed" | "fallback";
};

/** THE copy of a finished provider video to OUR storage (both Atlas settles, NE-5). The faststart remux is an
 *  optimisation only, never a condition of saving a paid result:
 *    - a provider answer that is not 2xx throws at once (the settle keeps the row in flight; nothing is retried here);
 *    - no Content-Length, an unreadable one, or over maxBufferedBytes → the open body is streamed as is (no remux);
 *    - otherwise the body is read whole within the buffered limit, remuxed when its moov sits at the end (mp4), put;
 *    - ANY failure of that buffered copy (time-out, body read, put) → the provider's file is fetched again and streamed
 *      to the SAME key in the same attempt.
 *  `opts.budgetMs` bounds the WHOLE call (each settle passes what its function leaves; default videoMirrorLimits):
 *  every request and every stream is aborted when it ends, and the call throws — into the settle's catch, which keeps
 *  the row in flight and fails it with words past GIVE_UP_MS. A function is never left to be killed mid-copy by the
 *  platform with the settle's catch unrun. Nothing reaches the key before an upload completes (an aborted upload
 *  leaves no object), so the next settle copies it again. */
export async function mirrorVideoToR2(url: string, target: VideoMirrorTarget, opts: { budgetMs?: number } = {}): Promise<VideoMirror> {
  const budgetMs = Math.max(1, opts.budgetMs ?? videoMirrorLimits.budgetMs);
  const endsAt = Date.now() + budgetMs;
  const outOfTime = () => new Error(`the copy took over ${Math.round(budgetMs / 1000)} s`);
  // the whole call's clock: every request below listens to it
  const total = new AbortController();
  const totalTimer = setTimeout(() => total.abort(outOfTime()), budgetMs);
  try {
    // the buffered try's own clock (at most half the call's budget), on top of the whole call's
    const bufferedMs = Math.min(videoMirrorLimits.bufferedMs, Math.floor(budgetMs / 2));
    const first = new AbortController();
    const onTotal = () => first.abort(total.signal.reason);
    total.signal.addEventListener("abort", onTotal, { once: true });
    const bufTimer = setTimeout(() => first.abort(new Error(`the download took over ${Math.round(bufferedMs / 1000)} s`)), bufferedMs);
    let firstError: unknown;
    try {
      let res: Response | null = null;
      try {
        res = await fetch(url, { signal: first.signal });
      } catch (e) {
        firstError = e; // no answer at all (network, time-out before the headers): the streamed copy below tries once more
      }
      if (res) {
        if (!res.ok || !res.body) {
          await res.body?.cancel().catch(() => {});
          throw new Error(`fetch ${res.status}`);
        }
        const { key, contentType } = targetOf(target, res, url);
        const len = Number(res.headers.get("content-length") ?? "");
        if (!(Number.isFinite(len) && len > 0 && len <= videoMirrorLimits.maxBufferedBytes)) {
          clearTimeout(bufTimer); // the stream answers to the whole call's clock only
          console.warn(`video mirror: ${len > 0 ? `${Math.round(len / 1048576)} MB` : "no Content-Length"} → the provider's bytes streamed, no faststart copy (${key.split("/").pop()})`);
          const put = await streamBodyToR2(res.body, key, contentType, total.signal);
          return { url: put.url, key, contentType, bytes: put.bytes, via: "streamed" };
        }
        try {
          // OP12 D2: never past the buffered limit, whatever the Content-Length said
          const raw = await readBounded(res.body, videoMirrorLimits.maxBufferedBytes);
          clearTimeout(bufTimer);
          // OP12 D2: the move is pure and takes milliseconds, so it needs no reserve of its own: it runs whenever a put
          // still fits in what is left (REMUX_PUT_MARGIN_MS) — else the provider's bytes are stored as sent, said
          const mp4 = key.endsWith(".mp4");
          const fits = endsAt - Date.now() > REMUX_PUT_MARGIN_MS;
          const fast: Faststart = mp4 && fits ? await ensureFaststartBuffer(raw) : { buffer: raw, remuxed: false, ...(mp4 ? { why: "too little time left for the put" } : {}) };
          // a file kept as the provider sent it, for a reason: said, never silent
          if (fast.why) console.warn(`video mirror: stored as the provider sent it, no faststart copy (${fast.why}) (${key.split("/").pop()})`);
          const buffer = fast.buffer;
          if (total.signal.aborted) throw total.signal.reason;
          const put = await putBytesToR2(key, buffer, contentType, total.signal);
          return { url: put.url, key, contentType, bytes: put.bytes, via: "buffered" };
        } catch (e) {
          firstError = e;
        }
      }
    } finally {
      clearTimeout(bufTimer);
      total.signal.removeEventListener("abort", onTotal);
    }
    // the buffered copy failed: the provider's own bytes, streamed, to the same key — within what is left
    if (total.signal.aborted || Date.now() >= endsAt) throw outOfTime();
    console.warn(`video mirror: the buffered copy failed (${errorWords(firstError)}); streaming the provider's file instead`);
    const res = await fetch(url, { signal: total.signal });
    if (!res.ok || !res.body) {
      await res.body?.cancel().catch(() => {});
      throw new Error(`fetch ${res.status}`);
    }
    const { key, contentType } = targetOf(target, res, url);
    const put = await streamBodyToR2(res.body, key, contentType, total.signal);
    return { url: put.url, key, contentType, bytes: put.bytes, via: "fallback" };
  } catch (e) {
    // a request or a stream cut by the whole call's clock: say so (the settle logs it and keeps the row in flight)
    if (total.signal.aborted) throw outOfTime();
    throw e;
  } finally {
    clearTimeout(totalTimer);
  }
}

function targetOf(target: VideoMirrorTarget, res: Response, url: string): { key: string; contentType: string } {
  if ("key" in target) return target;
  const { ext, contentType } = mirrorFileType(res.headers.get("content-type") ?? "", url, target.kind);
  return { key: `${target.keyBase}.${ext}`, contentType };
}

function errorWords(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Fire-and-forget pre-warm of the grids' 400 px picture (thumb.ts: our stored copy, else Cloudflare's) for newly settled outputs.
 *  Runs only on Vercel production so offline unit/golden tests never observe unexpected fetches. */
export function warmSettledThumbs(urls: readonly string[]): void {
  if (process.env.VERCEL !== "1" || !urls.length) return;
  const targets = new Set<string>();
  for (const raw of urls) {
    if (typeof raw !== "string" || !raw) continue;
    const still = posterUrlOf(raw) ?? raw;
    const th = thumbUrl(still, 400);
    if (th !== still) targets.add(th);
  }
  for (const url of [...targets].slice(0, 6)) {
    void fetch(url, { headers: { Accept: WARM_ACCEPT }, signal: AbortSignal.timeout(8_000) })
      .then((r) => r.body?.cancel().catch(() => {}))
      .catch(() => {});
  }
}
