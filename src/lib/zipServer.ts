// The server-side zip (docs/MCP.md "export_zip"). SERVER ONLY. The agent asks for a zip of jobs / slides; the files are
// its owner's ORIGINALS on our storage, put in the zip byte for byte (STORE, no compression — they are already
// compressed media, and originals are never re-encoded) and streamed straight to our storage as one object, so neither
// the files nor the zip sit in memory whole:
//   for each file: a local header (sizes in a data descriptor after it — streaming), the bytes as they arrive, the CRC-32
//   folded in; then the central directory and its end record. No zip64: the whole zip is capped (ZIP_MAX_BYTES) below
//   4 GiB, so every size and offset fits 32 bits. ≤ ZIP_MAX_FILES files (the caller cuts and says so).
// Only our own storage is read (isOwnStorageUrl); the key is exports/<user>/<stamp>-<n>files.zip (sanitised).
import { PassThrough } from "node:stream";
import { Upload } from "@aws-sdk/lib-storage";
import * as zlib from "node:zlib";
import { isOwnStorageUrl } from "@/lib/media";
import { IMMUTABLE_CACHE, R2_BUCKET, R2_PUBLIC, r2Client } from "@/lib/r2";
import { ZIP_MAX_FILES } from "@/lib/zip";
import type { ZipLine } from "@/lib/downloads/model";

/** the whole zip at most (well under zip's 32-bit limits) */
export const ZIP_MAX_BYTES = 3 * 1024 * 1024 * 1024;

// CRC-32 (zip's): node's zlib.crc32 when there (22.2+), else a table
const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const nativeCrc = (zlib as unknown as { crc32?: (d: Uint8Array, v?: number) => number }).crc32;
export function crc32(chunk: Uint8Array, prev = 0): number {
  if (nativeCrc) return nativeCrc(chunk, prev) >>> 0;
  let c = (prev ^ 0xffffffff) >>> 0;
  for (let i = 0; i < chunk.length; i++) c = TABLE[(c ^ chunk[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** DOS time / date of `d` (zip's local fields) */
function dosTime(d: Date): { time: number; date: number } {
  return {
    time: ((d.getUTCHours() & 31) << 11) | ((d.getUTCMinutes() & 63) << 5) | ((d.getUTCSeconds() / 2) & 31),
    date: (((d.getUTCFullYear() - 1980) & 127) << 9) | (((d.getUTCMonth() + 1) & 15) << 5) | (d.getUTCDate() & 31),
  };
}

export type ZipSource = { name: string; read: () => Promise<AsyncIterable<Uint8Array>> };
/** DP1: what the writer tells as it goes (POST /api/export/zip streams it to the tray): a file's bytes as they arrive,
 *  a file written whole, a file skipped */
export type ZipEvent = { t: "bytes"; n: number } | { t: "file"; name: string; size: number } | { t: "skip"; name: string; why: string };
type Written = { name: Buffer; crc: number; size: number; offset: number };

/** Write a STORE zip of `files` into `out` (a sink taking Buffers); a file that cannot be read is SKIPPED (its name
 *  returned) — one dead object must not sink the rest. → the names written and skipped, and the bytes. `on` hears each
 *  step (DP1). Pure over its inputs (the golden reads the result back with a real unzip). */
export async function writeStoreZip(
  files: readonly ZipSource[],
  write: (b: Buffer) => Promise<void>,
  now = new Date(),
  maxBytes = ZIP_MAX_BYTES,
  on: (e: ZipEvent) => void = () => {},
): Promise<{ written: string[]; skipped: { name: string; why: string }[]; bytes: number }> {
  const { time, date } = dosTime(now);
  const done: Written[] = [];
  const skipped: { name: string; why: string }[] = [];
  let offset = 0;
  const put = async (b: Buffer) => {
    offset += b.length;
    if (offset > maxBytes) throw new Error(`the zip would pass ${Math.round(maxBytes / 1024 ** 3)} GB — export fewer files at a time`);
    await write(b);
  };
  for (const f of files) {
    let body: AsyncIterable<Uint8Array>;
    try {
      body = await f.read();
    } catch (e) {
      skipped.push({ name: f.name, why: e instanceof Error ? e.message : String(e) });
      on({ t: "skip", ...skipped[skipped.length - 1] });
      continue;
    }
    const name = Buffer.from(f.name, "utf8");
    const start = offset;
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4); // version needed
    head.writeUInt16LE(0x0808, 6); // bit 3: sizes in the data descriptor · bit 11: UTF-8 names
    head.writeUInt16LE(0, 8); // STORE
    head.writeUInt16LE(time, 10);
    head.writeUInt16LE(date, 12);
    // crc / sizes 0 here (the descriptor carries them)
    head.writeUInt16LE(name.length, 26);
    head.writeUInt16LE(0, 28);
    await put(head);
    await put(name);
    let crc = 0;
    let size = 0;
    for await (const chunk of body) {
      const b = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
      crc = crc32(b, crc);
      size += b.length;
      await put(b);
      on({ t: "bytes", n: b.length });
    }
    const desc = Buffer.alloc(16);
    desc.writeUInt32LE(0x08074b50, 0);
    desc.writeUInt32LE(crc, 4);
    desc.writeUInt32LE(size, 8);
    desc.writeUInt32LE(size, 12);
    await put(desc);
    done.push({ name, crc, size, offset: start });
    on({ t: "file", name: f.name, size });
  }
  const cdStart = offset;
  for (const w of done) {
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4); // made by
    c.writeUInt16LE(20, 6); // needed
    c.writeUInt16LE(0x0808, 8);
    c.writeUInt16LE(0, 10);
    c.writeUInt16LE(time, 12);
    c.writeUInt16LE(date, 14);
    c.writeUInt32LE(w.crc, 16);
    c.writeUInt32LE(w.size, 20);
    c.writeUInt32LE(w.size, 24);
    c.writeUInt16LE(w.name.length, 28);
    // extra 0, comment 0, disk 0, internal 0, external 0
    c.writeUInt32LE(w.offset, 42);
    await put(c);
    await put(w.name);
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(done.length, 8);
  end.writeUInt16LE(done.length, 10);
  end.writeUInt32LE(offset - cdStart, 12);
  end.writeUInt32LE(cdStart, 16);
  await put(end);
  return { written: done.map((w) => w.name.toString("utf8")), skipped, bytes: offset };
}

/** One of OUR storage files as a stream (never a foreign host: the URL rule first). */
async function readOwn(url: string): Promise<AsyncIterable<Uint8Array>> {
  if (!isOwnStorageUrl(url)) throw new Error("not on our storage");
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  return res.body as unknown as AsyncIterable<Uint8Array>;
}

const SAFE = (s: string) => s.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 80);

/** Zip these files (≤ ZIP_MAX_FILES, already named) of the user's into one object on our storage. → its URL, what went
 *  in, what was skipped, the size. Throws when nothing could be read or the storage refused. `on` hears each step, and
 *  "finish" once the files are in and the upload's end is awaited (DP1). */
export async function zipToStorage(
  userId: string,
  files: readonly { url: string; name: string }[],
  now = new Date(),
  on: (e: ZipEvent | { t: "finish" }) => void = () => {},
): Promise<{ url: string; key: string; written: string[]; skipped: { name: string; why: string }[]; bytes: number }> {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error("unexpected user id");
  const list = files.slice(0, ZIP_MAX_FILES);
  const stamp = now.toISOString().replace(/[:.]/g, "-").replace(/Z$/, "");
  const key = `exports/${SAFE(userId)}/${SAFE(`${stamp}-${list.length}files`)}.zip`;
  const pass = new PassThrough();
  const upload = new Upload({
    client: r2Client(),
    params: { Bucket: R2_BUCKET(), Key: key, Body: pass, ContentType: "application/zip", CacheControl: IMMUTABLE_CACHE },
  });
  const uploaded = upload.done();
  const write = (b: Buffer) =>
    new Promise<void>((resolve, reject) => {
      if (pass.write(b)) return resolve();
      pass.once("drain", resolve);
      pass.once("error", reject);
    });
  let res: Awaited<ReturnType<typeof writeStoreZip>>;
  try {
    res = await writeStoreZip(list.map((f) => ({ name: f.name, read: () => readOwn(f.url) })), write, now, ZIP_MAX_BYTES, on);
    if (!res.written.length) throw new Error("none of the files could be read");
  } catch (e) {
    // nothing is left behind: the upload is aborted before its body ends (no object, no part kept)
    await upload.abort().catch(() => {});
    pass.destroy();
    await uploaded.catch(() => {});
    throw e;
  }
  pass.end();
  on({ t: "finish" });
  await uploaded;
  return { url: `${R2_PUBLIC()}/${key}`, key, ...res };
}

/** how often the bytes of a file on its way are told (a file written, a skip and the end are told at once) */
export const ZIP_TELL_MS = 250;

/** DP1: a zip's steps as NDJSON (POST /api/export/zip { …, progress: true }; src/lib/downloads/model.ts ZipLine, read
 *  by useDownloadSet): `make` builds the zip hearing each step (zipToStorage) — { t: "p", done, bytes } for each file
 *  written and its bytes at most every ZIP_TELL_MS, { t: "skip" } for a file not read, { t: "fin" } once the files are
 *  in, then { t: "end", url, files } or { t: "err", error: words(e) }. */
export function zipProgressStream(
  make: (on: (e: ZipEvent | { t: "finish" }) => void) => Promise<{ url: string; written: readonly string[] }>,
  words: (e: unknown) => string = (e) => (e instanceof Error ? e.message : String(e)),
): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(c) {
      const line = (o: ZipLine) => c.enqueue(enc.encode(`${JSON.stringify(o)}\n`));
      let done = 0;
      let bytes = 0;
      let told = 0;
      try {
        const z = await make((e) => {
          if (e.t === "skip") return line({ t: "skip", name: e.name, why: e.why });
          if (e.t === "finish") return line({ t: "fin" });
          if (e.t === "bytes") {
            bytes += e.n;
            if (Date.now() - told < ZIP_TELL_MS) return;
          } else done++;
          told = Date.now();
          line({ t: "p", done, bytes });
        });
        line({ t: "end", url: z.url, files: z.written.length });
      } catch (e) {
        line({ t: "err", error: words(e) });
      }
      c.close();
    },
  });
}
