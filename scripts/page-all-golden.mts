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

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
