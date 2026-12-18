// useTries' row mapping (OP8, 2026-12-07): tryViewsOf over the three reads, which carry `run_id` / `final` instead of
// the whole params. `npm run tries-view:golden`.
import { readFileSync } from "node:fs";
import { tryFilesOf, tryViewsOf, type TryRow } from "../src/components/blueprints/triesView";

let pass = 0, fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); }
};
const S = "https://storage.ascensuslab.com/u/x";
const row = (id: string, status: string, url: string | null, more: Partial<TryRow> = {}): TryRow => ({ id, status, image_urls: url ? [url] : [], error: null, ...more });

// a step row (final false) alone stands for the run; with the result row present it does not (either order)
{
  const step = row("g1", "completed", `${S}/step.png`, { run_id: "r1", final: false });
  const result = row("g2", "completed", `${S}/out.mp4`, { run_id: "r1", final: true });
  // MS1 repin (2026-12-17): a step row stands in only once its run is done — while the run goes on the try works (Adam's
  // Skeleton try read "done" with its SAM 3 mask, its later steps "Stopped"); a run that failed after it stays failed
  check("step row while its run goes on: working", ["queued", "running", "paused"].map((st) => tryViewsOf([{ id: "r1", status: st, error: null }], [], [step]).r1), ["queued", "running", "paused"].map(() => ({ id: "r1", status: "working", url: null, kind: "image", error: null })));
  check("step row alone stands in once its run is done", tryViewsOf([{ id: "r1", status: "done", error: null }], [], [step]).r1, { id: "r1", status: "done", url: `${S}/step.png`, kind: "image", error: null });
  check("step row of a failed run: the run's failure", tryViewsOf([{ id: "r1", status: "failed", error: "driver died" }], [], [step]).r1, { id: "r1", status: "failed", url: null, kind: "image", error: "driver died" });
  check("step row with its run not read (older reads): stands in", tryViewsOf([], [], [step]).r1.status, "done");
  check("step then a result still working: the result's state", tryViewsOf([{ id: "r1", status: "done", error: null }], [], [step, row("g5", "processing", null, { run_id: "r1", final: true })]).r1.status, "working");
  check("result then step: the result stays", tryViewsOf([], [], [result, step]).r1, { id: "r1", status: "done", url: `${S}/out.mp4`, kind: "video", error: null });
  check("step then result: the result wins", tryViewsOf([], [], [step, result]).r1.url, `${S}/out.mp4`);
  check("a result row with no final (older rows) stands for the run", tryViewsOf([], [], [row("g3", "completed", `${S}/a.png`, { run_id: "r2" })]).r2.status, "done");
  // `final` arrives as its own value: true / null (a row from before FG1, read as JSON null) / absent stand for the
  // run and replace an earlier row; only false gives way to a row with a url
  const first = row("g0", "completed", `${S}/first.png`, { run_id: "r3", final: true });
  check("final true / null / absent after a done row: replaces it; false: gives way", [true, null, undefined, false].map((f) =>
    tryViewsOf([], [], [first, row("g4", "completed", `${S}/later.png`, { run_id: "r3", ...(f === undefined ? {} : { final: f }) })]).r3.url,
  ), [`${S}/later.png`, `${S}/later.png`, `${S}/later.png`, `${S}/first.png`]);
}
// own rows (a try that is a row of its own, OS2)
check("own row: its own id, done", tryViewsOf([], [row("o1", "completed", `${S}/o.jpg`)], []).o1, { id: "o1", status: "done", url: `${S}/o.jpg`, kind: "image", error: null });
// failed and cancelled runs with no row
check("failed / cancelled / running run without a row", Object.values(tryViewsOf([
  { id: "f", status: "failed", error: "bad" }, { id: "c", status: "cancelled", error: null }, { id: "w", status: "running", error: null },
], [], [])).map((v) => [v.id, v.status, v.error]), [["f", "failed", "bad"], ["c", "failed", "The run failed."], ["w", "working", null]]);
// a row's state beats its run's
check("failed row: its error, else the default", [
  tryViewsOf([{ id: "r", status: "running", error: null }], [], [row("g", "failed", null, { run_id: "r", error: "nsfw" })]).r.error,
  tryViewsOf([], [], [row("g", "failed", null, { run_id: "r" })]).r.error,
], ["nsfw", "The run failed."]);
// a row without a url: completed but no url = working; empty strings skipped
check("completed without a url = working; first non-empty url", [
  tryViewsOf([], [], [row("g", "completed", null, { run_id: "r" })]).r.status,
  tryViewsOf([], [], [{ id: "g", status: "completed", image_urls: ["", `${S}/b.png`], error: null, run_id: "r" }]).r.url,
  tryViewsOf([], [], [{ id: "g", status: "completed", image_urls: null, error: null, run_id: "r" }]).r.status,
], ["working", `${S}/b.png`, "working"]);
check("a row without a run id is skipped", tryViewsOf([], [], [row("g", "completed", `${S}/c.png`, { run_id: null })]), {});
// PN1 (2026-12-17, Adam's GPT Image try with N = 5 showed one picture): a run's result row → every file, in order; a row
// of its own (a swap's graded + raw pair) and a step standing in → their first, as before
{
  const five = [0, 1, 2, 3, 4].map((k) => `${S}/output_${k}.png`);
  const n5 = tryViewsOf([{ id: "r", status: "done", error: null }], [], [{ id: "g", status: "completed", image_urls: ["", ...five], error: null, run_id: "r", final: true }]).r;
  check("a result row of N pictures: url = the first, urls = all N", n5, { id: "r", status: "done", url: five[0], urls: five, kind: "image", error: null });
  check("one file: no urls (the view as before)", Object.keys(tryViewsOf([], [], [row("g", "completed", `${S}/a.png`, { run_id: "r" })]).r), ["id", "status", "url", "kind", "error"]);
  check("still working with files: no urls", tryViewsOf([], [], [{ id: "g", status: "processing", image_urls: five, error: null, run_id: "r", final: true }]).r.urls, undefined);
  check("own row of two (graded + raw): its first only", tryViewsOf([], [{ id: "o", status: "completed", image_urls: [`${S}/output_0.png`, `${S}/raw_0.png`], error: null }], []).o.urls, undefined);
  check("a step row standing in: its first only", tryViewsOf([{ id: "r", status: "done", error: null }], [], [{ id: "g", status: "completed", image_urls: five, error: null, run_id: "r", final: false }]).r.urls, undefined);
  // SP1 (2026-12-17): a run split into a row per picture (lib/models/splitRun.ts) — one view over its rows, in output_<k>
  // order whatever order the read gave them; rows of other names (another engine's two results) stay as before
  const split = tryViewsOf([{ id: "r", status: "done", error: null }], [], [
    { id: "s2", status: "completed", image_urls: [five[2]], error: null, run_id: "r", final: true },
    { id: "lead", status: "completed", image_urls: [five[0]], error: null, run_id: "r", final: true },
    { id: "s1", status: "completed", image_urls: [five[1]], error: null, run_id: "r", final: true },
  ]).r;
  check("SP1 split rows → one view, urls in output order", split, { id: "r", status: "done", url: five[0], urls: five.slice(0, 3), kind: "image", error: null });
  check("SP1 two result rows of other names: the last one, as before", tryViewsOf([], [], [
    { id: "a", status: "completed", image_urls: [`${S}/dub.mp4`], error: null, run_id: "r", final: true },
    { id: "b", status: "completed", image_urls: [`${S}/synced.mp4`], error: null, run_id: "r", final: true },
  ]).r.url, `${S}/synced.mp4`);
  check("SP1 output rows of two folders: not merged", tryViewsOf([], [], [
    { id: "a", status: "completed", image_urls: [`${S}/x/output_0.png`], error: null, run_id: "r", final: true },
    { id: "b", status: "completed", image_urls: [`${S}/y/output_1.png`], error: null, run_id: "r", final: true },
  ]).r.urls, undefined);
  check("tryFilesOf: N · one · working · failed · nothing", [
    tryFilesOf(n5),
    tryFilesOf({ status: "done", url: `${S}/a.png` }),
    tryFilesOf({ status: "working", url: null }),
    tryFilesOf({ status: "failed", url: null }),
    tryFilesOf(undefined),
  ], [five, [`${S}/a.png`], [], [], []]);
}
// the reads: no whole params
{
  // OP9 A2 repin: the three reads moved into triesView.ts readTryViews (the browser's and the server's open read)
  const s = readFileSync("src/components/blueprints/triesView.ts", "utf8");
  check("useTries selects run_id / final, never params whole", [
    // OP11 / OP9: by the plain run_id column, the expression kept as the fallback for a database without it
    // OP9 (iii): by the column, the run's rows and the own rows in ONE read (or(run_id.in, id.in)), split by splitTryRows
    s.includes(`select("id, status, image_urls, error, run_id, final:params->workflow->final").or(parts.join(","))`) &&
      s.includes(`select("id, status, image_urls, error, run_id:params->workflow->>runId, final:params->workflow->final").in("params->workflow->>runId", list)`),
    s.includes(`select("id, status, image_urls, error")`),
    /select\("[^"]*\bparams\b(?!->)/.test(s),
  ], [true, true, false]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
