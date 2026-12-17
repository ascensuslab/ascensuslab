// SP1 (2026-12-17): a model run that made N > 1 pictures is a generations row PER PICTURE (lib/models/splitRun.ts) — the
// lead keeps output_0 (and run.outputs = all N), picture k a sibling row with a fixed id, no prediction id and no money;
// the Studio reads the rows back as ONE try with every picture (components/blueprints/triesView.ts splitViewOf).
// `npm run split-run:golden`.
import { splitIdOf, readSplit, splitRowsOf, outputsOfRow, type SplitRow } from "../src/lib/models/splitRun";
import { tryViewsOf, tryFilesOf, type TryRow } from "../src/components/blueprints/triesView";
import { wanAtlasUsd, wanAnalysisUsd } from "../src/lib/costLedger";

let pass = 0, fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); }
};
type Obj = Record<string, unknown>;

const LEAD = "68AF2901-1111-4222-8333-444455556666";
const DIR = "https://storage.ascensuslab.com/generations/u1/68af2901";
const outs = [0, 1, 2, 3, 4].map((k) => ({ url: `${DIR}/output_${k}.png`, contentType: "image/png", bytes: 1000 + k, nsfw: false }));
const params: Obj = {
  run: { model: "openai/gpt-image-2.6/edit", kind: "image", inputs: { n: 5, prompt: "p" }, estimate: { usd: 0.5, perUnit: 0.1 }, outputs: outs },
  workflow: { runId: "run-1", stepId: "s1", key: "run", attempt: 1, final: true },
  atlasUsd: 0.5,
  analysisUsd: 0.01,
  promptMeta: { model: "x", usd: 0.002 },
  settled: { by: "webhook" },
};
const row: SplitRow = {
  id: LEAD,
  user_id: "u1",
  status: "completed",
  endpoint: "atlas",
  provider_job_id: "atlas:abc",
  model: "openai/gpt-image-2.6/edit",
  mode: "model",
  prompt: "p",
  params,
  image_urls: outs.map((o) => o.url),
  error: null,
  r2_prefix: "generations/u1/68af2901",
  created_at: "2026-12-17T16:30:00.000Z",
  completed_at: "2026-12-17T16:31:00.000Z",
  character_id: "c1",
  archived_at: null,
  trashed_at: null,
  started_by: "adam",
  run_id: "run-1",
  batch_id: null,
};
const AT = "2026-12-17T16:31:00.000Z";

// (a) the ids: fixed by the lead and k, a uuid shape, one per k, the lead's case does not matter
{
  const ids = [1, 2, 3, 4].map((k) => splitIdOf(LEAD, k));
  check("(a) a uuid shape (version 8, RFC variant)", ids.every((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)), true);
  check("(a) one id per picture", new Set(ids).size, 4);
  check("(a) the same again (a second settle / backfill writes nothing new)", [1, 2, 3, 4].map((k) => splitIdOf(LEAD, k)), ids);
  check("(a) the lead's case does not matter", splitIdOf(LEAD.toLowerCase(), 2), ids[1]);
  check("(a) never the lead's own id", ids.includes(LEAD.toLowerCase()), false);
}

// (b) nothing to split
check("(b) one output → null", splitRowsOf(row, params, outs.slice(0, 1), AT), null);
check("(b) no output → null", splitRowsOf(row, params, [], AT), null);
check("(b) a row already split → null", splitRowsOf({ ...row, params: { ...params, split: { of: LEAD.toLowerCase(), k: 0, n: 5 } } }, params, outs, AT), null);

// (c) the plan
const plan = splitRowsOf(row, params, outs, AT)!;
{
  const of = LEAD.toLowerCase();
  check("(c) the lead keeps the first picture", plan.lead.image_urls, [outs[0].url]);
  check("(c) the lead's run.outputs = every output (the step's outputs read it)", (plan.lead.params.run as Obj).outputs, outs);
  check("(c) the lead's split stamp", plan.lead.params.split, { of, k: 0, n: 5 });
  check("(c) the lead keeps the run's money", [plan.lead.params.atlasUsd, plan.lead.params.analysisUsd, (plan.lead.params.promptMeta as Obj).usd], [0.5, 0.01, 0.002]);
  check("(c) 4 siblings", plan.siblings.length, 4);
  const s = plan.siblings;
  check("(c) sibling ids", s.map((x) => x.id), [1, 2, 3, 4].map((k) => splitIdOf(of, k)));
  check("(c) sibling k = output_k alone", s.map((x) => x.image_urls), outs.slice(1).map((o) => [o.url]));
  check("(c) completed, no error, no prediction id", s.map((x) => [x.status, x.error, x.provider_job_id]), s.map(() => ["completed", null, null]));
  check("(c) created k ms after the lead, completed at the settle", s.map((x) => [x.created_at, x.completed_at]), [1, 2, 3, 4].map((k) => [new Date(Date.parse(row.created_at) + k).toISOString(), AT]));
  const cols = ["user_id", "endpoint", "model", "mode", "prompt", "r2_prefix", "character_id", "archived_at", "trashed_at", "started_by", "run_id", "batch_id"];
  check("(c) the lead's columns copied", s.map((x) => cols.map((c) => x[c])), s.map(() => cols.map((c) => row[c])));
  check("(c) no column the lead lacks", s.every((x) => Object.keys(x).every((k) => k in row)), true);
  const sp = s.map((x) => x.params as Obj);
  check("(c) the split stamps", sp.map((p) => p.split), [1, 2, 3, 4].map((k) => ({ of, k, n: 5 })));
  check("(c) run.outputs = its own output", sp.map((p) => (p.run as Obj).outputs), outs.slice(1).map((o) => [o]));
  check("(c) no money: atlasUsd / analysisUsd gone, promptMeta.usd 0, estimate.usd 0", sp.map((p) => [p.atlasUsd, p.analysisUsd, (p.promptMeta as Obj).usd, ((p.run as Obj).estimate as Obj).usd]), sp.map(() => [undefined, undefined, 0, 0]));
  check("(c) the rest of the estimate kept", ((sp[0].run as Obj).estimate as Obj).perUnit, 0.1);
  check("(c) the workflow stamp copied (final, the run)", sp.map((p) => p.workflow), sp.map(() => params.workflow));
  check("(c) the run's inputs and model kept", sp.map((p) => [(p.run as Obj).model, (p.run as Obj).inputs]), sp.map(() => [(params.run as Obj).model, (params.run as Obj).inputs]));
  check("(c) the settle stamp kept", sp[3].settled, params.settled);
  check("(c) the row and its params untouched", [row.image_urls, (row.params as Obj).split, params.atlasUsd, ((params.run as Obj).estimate as Obj).usd, (params.promptMeta as Obj).usd], [outs.map((o) => o.url), undefined, 0.5, 0.5, 0.002]);
  // the costs add up rows: the run's once
  const all = [{ mode: "model", params: plan.lead.params }, ...s.map((x) => ({ mode: "model", params: x.params as Obj }))];
  check("(c) key spend over the rows = the run's", all.reduce((n, r) => n + wanAtlasUsd(r), 0), 0.5);
  check("(c) app spend over the rows = the run's", all.reduce((n, r) => n + wanAnalysisUsd(r), 0), 0.01);
  check("(c) readSplit", [readSplit(plan.lead.params), readSplit(sp[1]), readSplit(params), readSplit({ split: { of: 1, k: 0, n: 2 } })], [{ of, k: 0, n: 5 }, { of, k: 2, n: 5 }, null, null]);
  // a row with no created_at that parses: the settle's time
  const odd = splitRowsOf({ ...row, created_at: "?" }, params, outs.slice(0, 2), AT)!;
  check("(c) an unreadable created_at → the settle's time + k", odd.siblings[0].created_at, new Date(Date.parse(AT) + 1).toISOString());
}

// (d) the backfill's source
check("(d) outputsOfRow: run.outputs when they are the files", outputsOfRow(row), outs);
check("(d) outputsOfRow: the files when run.outputs differ", outputsOfRow({ image_urls: [`${DIR}/output_0.png`, `${DIR}/output_1.png`], params: { run: { outputs: [outs[0]] } } }), [{ url: `${DIR}/output_0.png` }, { url: `${DIR}/output_1.png` }]);
check("(d) outputsOfRow: no params", outputsOfRow({ image_urls: ["a", "b"] }), [{ url: "a" }, { url: "b" }]);

// (e) the Studio reads the split rows back as ONE try with every picture, in output order — whatever order they come in
{
  const tr = (id: string, urls: string[]): TryRow => ({ id, status: "completed", image_urls: urls, error: null, run_id: "run-1", final: true });
  const rows = [tr(LEAD.toLowerCase(), plan.lead.image_urls), ...plan.siblings.map((x) => tr(String(x.id), x.image_urls as string[]))];
  const shuffled = [rows[3], rows[0], rows[4], rows[2], rows[1]];
  const v = tryViewsOf([{ id: "run-1", status: "done", error: null }], [], shuffled)["run-1"];
  check("(e) one try, every picture in order", tryFilesOf(v), outs.map((o) => o.url));
  check("(e) the try's first picture", v.url, outs[0].url);
  // a run before SP1 (one row of N): the same view
  const before = tryViewsOf([{ id: "run-1", status: "done", error: null }], [], [tr(LEAD, outs.map((o) => o.url))])["run-1"];
  check("(e) the same as the unsplit row", tryFilesOf(before), tryFilesOf(v));
  // between the split's two writes (siblings written, the lead not yet): every picture once
  const mid = tryViewsOf([], [], [tr(LEAD.toLowerCase(), outs.map((o) => o.url)), ...rows.slice(1)])["run-1"];
  check("(e) siblings written, the lead not yet: every picture once", tryFilesOf(mid), outs.map((o) => o.url));
}

console.log(`split-run: ${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
