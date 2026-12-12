// pageAll with `ahead` (OP8, 2026-12-07): the same rows in the same order as the sequential read, requests counted,
// failed pages handled as before. `npm run page-all:golden`.
import { pageAll } from "../src/lib/pageAll";

let pass = 0, fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); }
};
const source = (rows: number, opts: { nullAt?: number; throwAt?: number } = {}) => {
  const asked: number[] = [];
  let live = 0, peak = 0;
  const page = async (from: number, to: number) => {
    asked.push(from); live++; peak = Math.max(peak, live);
    await new Promise((r) => setTimeout(r, 1));
    live--;
    const k = from / 1000;
    if (opts.throwAt === k) throw new Error("boom " + k);
    if (opts.nullAt === k) return { data: null };
    const data: number[] = [];
    for (let i = from; i <= Math.min(to, rows - 1); i++) data.push(i);
    return { data };
  };
  return { page, asked, peak: () => peak };
};

for (const rows of [0, 1, 999, 1000, 2100, 3000, 3500]) {
  const a = source(rows), b = source(rows);
  const seq = await pageAll(a.page);
  const par = await pageAll(b.page, 1000, 20, 3);
  check(`${rows} rows: same list as sequential`, par, seq);
  check(`${rows} rows: every row once, in order`, par.length === rows && par.every((v, i) => v === i), true);
  check(`${rows} rows: no page asked twice`, new Set(b.asked).size, b.asked.length);
  check(`${rows} rows: sequential requests / ahead-3 requests / rounds`, [a.asked.length, b.asked.length, Math.ceil(b.asked.length / 3)],
    [Math.floor(rows / 1000) + 1, Math.ceil((Math.floor(rows / 1000) + 1) / 3) * 3, Math.ceil((Math.floor(rows / 1000) + 1) / 3)]);
  check(`${rows} rows: ahead 1 = one request in flight`, a.peak(), 1);
}
// maxPages kept (25,000 rows, 20 pages max): 20,000 rows, 20 requests, never page 20
{
  const a = source(25000), b = source(25000);
  const seq = await pageAll(a.page), par = await pageAll(b.page, 1000, 20, 3);
  check("maxPages 20: same 20,000 rows; 20 requests each; no page past 19", [seq.length, par.length, a.asked.length, b.asked.length, Math.max(...b.asked) / 1000], [20000, 20000, 20, 20, 19]);
}
// a failed page (data null) ends the read there, as before — a later page that answered is dropped
{
  const a = source(3500, { nullAt: 1 }), b = source(3500, { nullAt: 1 });
  check("null page 1: same 1,000 rows as sequential", [(await pageAll(b.page, 1000, 20, 3)).length, (await pageAll(a.page)).length], [1000, 1000]);
}
// a page that throws: throws when the sequential read would have asked it, not when an earlier page was short
{
  const err = async (f: () => Promise<unknown>) => { try { await f(); return "ok"; } catch (e) { return String((e as Error).message); } };
  check("throw on page 1 of 3,500: both throw", [await err(() => pageAll(source(3500, { throwAt: 1 }).page)), await err(() => pageAll(source(3500, { throwAt: 1 }).page, 1000, 20, 3))], ["boom 1", "boom 1"]);
  check("throw on page 2 of 1,500 (after the short page 1): neither throws", [await err(() => pageAll(source(1500, { throwAt: 2 }).page)), await err(() => pageAll(source(1500, { throwAt: 2 }).page, 1000, 20, 3))], ["ok", "ok"]);
}
// the callers: only batchAggs.aggsOf reads ahead (OP11 repin: fetchBatchAggs split into fetchBatchList + aggsOf, the read itself unchanged)
{
  const { readFileSync } = await import("node:fs");
  const s = readFileSync("src/components/history/batchAggs.ts", "utf8").replace(/\s+/g, " ");
  check("aggsOf: pageAll(…, 1000, 20, 3)", /\.returns<AggGen\[\]>\(\), 1000, 20, 3, \);/.test(s), true);
}

// OP11 (2026-12-08): readInLanes — History's chunk reads, 4 at a time: the same rows in the same order as one chunk after
// the other, never more than `limit` at once, and the same error as the sequential read (its first failing chunk)
{
  const { readInLanes } = await import("../src/lib/parallel");
  const lanes = (n: number, delays: number[], opts: { throwAt?: number[]; shortAt?: number } = {}) => {
    const started: number[] = [];
    let live = 0, peak = 0;
    const parts = Array.from({ length: n }, (_, i) => i);
    const read = async (i: number) => {
      started.push(i); live++; peak = Math.max(peak, live);
      await new Promise((r) => setTimeout(r, delays[i % delays.length]));
      live--;
      if (opts.throwAt?.includes(i)) throw new Error("chunk " + i);
      return i === opts.shortAt ? [] : [i * 10, i * 10 + 1];
    };
    return { parts, read, started, peak: () => peak };
  };
  const seqOf = async (parts: number[], read: (i: number) => Promise<number[]>) => { const out: number[] = []; for (const p of parts) out.push(...(await read(p))); return out; };
  const err = async (f: () => Promise<unknown>) => { try { await f(); return "ok"; } catch (e) { return String((e as Error).message); } };
  // the slow chunks first: a later chunk answers before an earlier one, the join is still in chunk order
  const a = lanes(12, [9, 1, 5, 2, 7, 3]), b = lanes(12, [9, 1, 5, 2, 7, 3]);
  check("OP11 readInLanes: 12 chunks, answers out of order, joined in chunk order = the sequential read", [await readInLanes(a.parts, 4, a.read), a.peak()], [await seqOf(b.parts, b.read), 4]);
  const c = lanes(0, [1]);
  check("OP11 readInLanes: no chunks = nothing read", [await readInLanes(c.parts, 4, c.read), c.started.length], [[], 0]);
  const d = lanes(3, [1], { shortAt: 1 }), e = lanes(3, [1], { shortAt: 1 });
  check("OP11 readInLanes: an empty answer (a failed page reads as empty) keeps the others in place", await readInLanes(d.parts, 4, d.read), await seqOf(e.parts, e.read));
  // two chunks throw; the later one throws FIRST in time: the error is the earlier chunk's, as the sequential read's
  const f = lanes(12, [1, 8, 1, 1], { throwAt: [1, 2] });
  check("OP11 readInLanes: chunks 1 and 2 throw (2 first): throws chunk 1's error, like the sequential read", await err(() => readInLanes(f.parts, 4, f.read)), "chunk 1");
  const g = lanes(12, [1], { throwAt: [2] });
  const gErr = await err(() => readInLanes(g.parts, 4, g.read));
  check("OP11 readInLanes: after a throw no new chunk starts (only those already running finish)", [gErr, Math.max(...g.started) <= 2 + 3, g.started.length < 12], ["chunk 2", true, true]);
  const h = lanes(5, [1]);
  check("OP11 readInLanes: limit 1 = one after the other", [await readInLanes(h.parts, 1, h.read), h.peak()], [[0, 1, 10, 11, 20, 21, 30, 31, 40, 41], 1]);
}
// OP11: History's chunked reads (outputs, children, reel handles, an opened batch's outputs) go through readChunks (4 lanes);
// no chunk loop awaits one read after the other; the reel handles stop at the first failed chunk, as before
{
  const { readFileSync } = await import("node:fs");
  const h = readFileSync("src/lib/history/read.ts", "utf8"); // repin: the readers moved to lib/history/read.ts (OP11, the same-origin read)
  check("OP11 History reads its chunks 4 at a time", [
    /const CHUNK_LANES = 4;/.test(h),
    (h.match(/await readChunks\(chunks\(/g) ?? []).length,
    /for \(const \w+ of chunks\(/.test(h),
    /for \(const rows of got\) \{\s*if \(!rows\) return out;/.test(h),
    /const handlesP = readReelHandles\([^;]*\.catch\(\(\) => new Map<string, string>\(\)\);/.test(h),
    /const handles = await handlesP;/.test(h),
  ], [true, 4, false, true, true, true]);
}
// OP11: History's row links never prefetch (a Show older drew ≈ 30 Open in Studio links, each an RSC request)
{
  const { readFileSync } = await import("node:fs");
  const v = readFileSync("src/components/history/HistoryViews.tsx", "utf8");
  check("OP11 History row links: every <Link> is prefetch={false}", [(v.match(/<Link\b/g) ?? []).length, (v.match(/<Link prefetch=\{false\} /g) ?? []).length], [8, 8]);
}

// OP11 (2026-12-12): readTopRows — the first `limit` rows past the 1,000-row clamp, pages at once, cut at a short page,
// an error answered (not read as empty) unless a short page came before it
{
  const { readTopRows } = await import("@/lib/pageAll");
  const clamp = (total: number, failAt: number[] = []) => {
    const asked: [number, number][] = [];
    const page = async (from: number, to: number) => {
      asked.push([from, to]);
      if (failAt.includes(from)) return { data: null, error: { message: `page ${from}` } };
      const end = Math.min(to + 1, from + 1000, total);
      return { data: Array.from({ length: Math.max(0, end - from) }, (_, i) => from + i), error: null };
    };
    return { asked, page };
  };
  const a = clamp(5000); const ra = await readTopRows(1920, a.page);
  const b = clamp(1500); const rb = await readTopRows(1920, b.page);
  const c = clamp(700); const rc = await readTopRows(120, c.page);
  const d = clamp(5000, [1000]); const rd = await readTopRows(2500, d.page);
  const e = clamp(800, [1000]); const re = await readTopRows(2500, e.page);
  check("OP11 readTopRows: 1,920 of 5,000 = 2 pages at once, all 1,920 in order; 1,500 rows → 1,500 (a short page ends it); 120 → one page", [
    ra.data.length, ra.data.every((x, i) => x === i), a.asked, rb.data.length, rb.error, rc.data.length, c.asked,
  ], [1920, true, [[0, 999], [1000, 1919]], 1500, null, 120, [[0, 119]]]);
  check("OP11 readTopRows: an error on a page the read needs is answered (the rows before it kept); one after a short page is not", [
    rd.error, rd.data.length, re.error, re.data.length,
  ], [{ message: "page 1000" }, 1000, null, 800]);
  // a row written at the top during the read: page 2 starts with page 1's last row (offsets shifted by one)
  const rowsAt = (from: number, to: number, shift: number) => Array.from({ length: to - from + 1 }, (_, i) => ({ id: `r${from + i - shift}` }));
  const shifted = await readTopRows(1920, async (from, to) => ({ data: rowsAt(from, to, from >= 1000 ? 1 : 0), error: null }));
  const ids = shifted.data.map((r) => r.id);
  const plain = await readTopRows(3, async () => ({ data: [7, 7, 8], error: null }));
  check("OP11 readTopRows: the boundary row that comes twice (a page shifted by a new row) is kept once, the first; rows without an id are all kept", [
    ids.length, new Set(ids).size, ids[999], ids[1000], ids.filter((x) => x === "r999").length, plain.data,
  ], [1919, 1919, "r999", "r1000", 1, [7, 7, 8]]);
  const short = await readTopRows(1920, async (from, to) => ({ data: rowsAt(from, Math.min(to, 1499), 0), error: null }));
  const exact = await readTopRows(2000, async (from, to) => ({ data: rowsAt(from, to, 0), error: null }));
  check("OP11 readTopRows' full: the shifted read is full (1,919 rows, full true); a real short read is not (1,500 of 1,920); every page whole at the limit is full; an error is not", [
    shifted.full, short.data.length, short.full, exact.data.length, exact.full, rd.full, re.full,
  ], [true, 1500, false, 2000, true, false, false]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
