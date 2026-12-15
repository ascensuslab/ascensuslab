// HB1 golden (2026-12-14): a workflow_runs Realtime event that moves nothing History reads starts no live re-read
// (src/components/history/historyLive.ts runEventMovesNothing; wired in useHistoryRuns' history-runs channel).
//   A  the rule: an UPDATE of a held run or batch child whose every carried column, but the quiet ones, equals the row's
//      last event → skipped; an INSERT, a first event, `errors`, a row not held, nothing read yet, a DELETE → re-read;
//      an absent column = unchanged; the image merges; key order aside; the cap
//   B  the tie to History's selects: RUN_COLS_BY and KID_COLS parsed; every column they read is a workflow_runs column
//      (or item_count's items); none of them is quiet; each one moved alone re-reads (a run, a child); every other
//      non-quiet column of the table moved alone re-reads too
//   C  the replay of pg_stat_statements' UPDATE mix (prod, since 10-29): exactly the heartbeat and lease shapes skip
//   D  the wiring: the channel's handler, the (re)join forgetting the images, the hook's event + status; generations
//      events and the 10 s poll unchanged
// Run: npm run history-run-event:golden

import { readFileSync } from "node:fs";
import { RUN_EVENT_QUIET, RUN_IMAGES_MAX, runEventMovesNothing, type HeldRows, type RunEvent, type RunImages } from "@/components/history/historyLive";
import { KID_COLS, RUN_COLS, RUN_COLS_BY } from "@/lib/history/read";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g?.slice(0, 700)}\n  want ${w?.slice(0, 700)}`);
  }
}
type Obj = Record<string, unknown>;

// workflow_runs' columns on prod (information_schema, 2026-12-14), in table order
const TABLE = [
  "id", "user_id", "workflow_id", "workflow_slug", "workflow_version", "definition", "preset_id", "parent_run_id", "item_index", "inputs", "items",
  "concurrency", "status", "outputs", "error", "cost", "counts", "params", "stop_after", "lease_until", "lease_token", "lease_by", "next_wake_at",
  "created_at", "started_at", "finished_at", "updated_at", "started_by",
];
/** PostgREST computed fields History selects → the column they read */
const COMPUTED: Record<string, string> = { item_count: "items" };
/** the columns Realtime may leave out of an UPDATE when unchanged (large values: TOAST) */
const LARGE = ["definition", "inputs", "items", "outputs", "params", "cost", "counts"];

const RUN = "11111111-1111-4111-8111-111111111111";
const KID = "22222222-2222-4222-8222-222222222222";
const ACC = "561c2781-0000-4000-8000-000000000000";
const runRow = (): Obj => ({
  id: RUN, user_id: ACC, workflow_id: "33333333-3333-4333-8333-333333333333", workflow_slug: "character-swap", workflow_version: 3,
  definition: { name: "Character swap", nodes: [{ id: "a", type: "describe" }, { id: "b", type: "swap" }], edges: [["a", "b"]] },
  preset_id: null, parent_run_id: null, item_index: null,
  inputs: { characterId: "c-aria", clip: "https://storage.ascensuslab.com/trending/ig/abc123/1.mp4", model: "seedream-5.5", prompt: "x" },
  items: null, concurrency: 1, status: "running", outputs: null, error: null, cost: { usd: 0.11 }, counts: { done: 0, total: 1 },
  params: { note: "Studio · Character swap", model: "seedream-5.5" }, stop_after: null,
  lease_until: "2026-12-14T19:50:00+00:00", lease_token: "t1", lease_by: "task_1", next_wake_at: "2026-12-14T19:45:10+00:00",
  created_at: "2026-12-14T19:44:00+00:00", started_at: "2026-12-14T19:44:02+00:00", finished_at: null, updated_at: "2026-12-14T19:44:02+00:00",
  started_by: "57ca70db-0000-4000-8000-000000000000",
});
const kidRow = (): Obj => ({ ...runRow(), id: KID, parent_run_id: RUN, item_index: 0, definition: null, params: {}, outputs: { clean: { kept: 1 } } });
const held = (): HeldRows =>
  ({
    wf: {
      runs: [{ id: RUN, status: "running", workflow_id: null, workflow_slug: "character-swap", name: "Character swap", itemCount: null, error: null, cost: null, characterId: "c-aria", created_at: "", started_at: null }],
      kids: [{ id: KID, parent_run_id: RUN, item_index: 0, status: "running", error: null }],
      gens: [],
      more: false,
    },
    bar: { rows: [], more: false },
    trashed: new Set<string>(),
  }) as unknown as HeldRows;

/** an UPDATE as Realtime sends it: every small column, the large ones only when `carry` names them */
const upd = (row: Obj, set: Obj, carry: readonly string[] = []): RunEvent => {
  const out: Obj = {};
  for (const [k, v] of Object.entries({ ...row, ...set })) if (!LARGE.includes(k) || carry.includes(k) || k in set) out[k] = v;
  return { eventType: "UPDATE", new: out, errors: [] };
};
const ins = (row: Obj): RunEvent => ({ eventType: "INSERT", new: { ...row }, errors: [] });
const moveOf = (v: unknown): unknown =>
  v === null ? { moved: 1 } : typeof v === "string" ? `${v}-moved` : typeof v === "number" ? v + 1 : typeof v === "boolean" ? !v : Array.isArray(v) ? [...v, "moved"] : { ...(v as Obj), moved: 1 };
const beat = (row: Obj, n = 1) => upd(row, { next_wake_at: `2026-12-14T19:46:${String(10 + n).padStart(2, "0")}+00:00` });

// ── A: the rule ──────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const raw = held();
  const im: RunImages = new Map();
  const r = runRow();
  const seq = [runEventMovesNothing(raw, ins(r), im), runEventMovesNothing(raw, beat(r, 1), im), runEventMovesNothing(raw, beat(r, 2), im)];
  const afterBeats = [Object.keys(im.get(RUN) ?? {}).length, (im.get(RUN) as Obj).next_wake_at, (im.get(RUN) as Obj).definition !== undefined];
  seq.push(runEventMovesNothing(raw, upd(r, { lease_until: "2026-12-14T19:55:00+00:00", lease_token: "t2", lease_by: "task_2", updated_at: "2026-12-14T19:46:30+00:00" }), im));
  check("A1 an INSERT re-reads (and seeds the image); heartbeats after it and a lease write move nothing", seq, [false, true, true, true]);
  check("A2 the INSERT's image is the whole row; a heartbeat lays its columns over it and keeps the ones it left out", [afterBeats, (im.get(RUN) as Obj).lease_token], [[TABLE.length, "2026-12-14T19:46:12+00:00", true], "t2"]);

  const im2: RunImages = new Map();
  check("A3 a row's first event (no image) re-reads; the next heartbeat then moves nothing", [runEventMovesNothing(raw, beat(r, 1), im2), runEventMovesNothing(raw, beat(r, 2), im2)], [false, true]);
  check("A4 a column the event leaves out is unchanged (the large ones absent from both)", runEventMovesNothing(raw, upd(r, { next_wake_at: "z" }, []), im2), true);
  check("A5 a large column the image lacks re-reads when an event carries it, then is the image's", [runEventMovesNothing(raw, upd(r, { next_wake_at: "y" }, ["params"]), im2), runEventMovesNothing(raw, upd(r, { next_wake_at: "w" }, ["params"]), im2)], [false, true]);

  const im3: RunImages = new Map([[RUN, { ...r }]]);
  const e413: RunEvent = { ...beat(r, 3), errors: ["Error 413: Payload Too Large"] };
  check("A6 errors (Realtime cut the large values) → re-read, and the image is dropped (the next heartbeat re-reads too)", [runEventMovesNothing(raw, e413, im3), im3.has(RUN), runEventMovesNothing(raw, beat(r, 4), im3)], [false, false, false]);

  const other = { ...r, id: "99999999-9999-4999-8999-999999999999" };
  const im4: RunImages = new Map([[other.id as string, { ...other }], [RUN, { ...r }], [KID, kidRow()]]);
  check("A7 a row History does not hold re-reads (even a heartbeat); nothing read yet → re-read; a held child's heartbeat moves nothing", [
    runEventMovesNothing(raw, beat(other), im4), runEventMovesNothing(null, beat(r), im4), runEventMovesNothing(raw, beat(kidRow()), im4),
  ], [false, false, true]);
  check("A8 no event type, a DELETE, no id → re-read; a DELETE drops the image", [
    runEventMovesNothing(raw, { new: { ...r, next_wake_at: "q" } }, new Map([[RUN, { ...r }]])),
    (() => { const m: RunImages = new Map([[RUN, { ...r }]]); return [runEventMovesNothing(raw, { eventType: "DELETE", new: { id: RUN }, errors: [] }, m), m.has(RUN)]; })(),
    runEventMovesNothing(raw, { eventType: "UPDATE", new: { next_wake_at: "q" }, errors: [] }, new Map()),
  ], [false, [false, false], false]);

  const im5: RunImages = new Map([[RUN, { ...r }]]);
  const reordered = { ...r, params: { model: "seedream-5.5", note: "Studio · Character swap" }, cost: { usd: 0.11 } };
  check("A9 equal JSON with its keys in another order moves nothing; a nested change does; an equal copy (arrays of objects) moves nothing", [
    runEventMovesNothing(raw, upd(reordered, { next_wake_at: "k1" }, ["params", "cost"]), im5),
    runEventMovesNothing(raw, upd(r, { next_wake_at: "k2", params: { note: "Studio · Character swap", model: "seedream-5.6" } }), im5),
    runEventMovesNothing(raw, upd(r, { next_wake_at: "k3", definition: { ...(r.definition as Obj), nodes: [] } }), im5),
    runEventMovesNothing(raw, upd(r, { next_wake_at: "k4", definition: JSON.parse(JSON.stringify({ ...(r.definition as Obj), nodes: [] })) }), im5),
    runEventMovesNothing(raw, upd(r, { next_wake_at: "k5", definition: JSON.parse(JSON.stringify(r.definition)) }), new Map([[RUN, { ...r }]])),
  ], [true, false, false, true, true]);

  check("A11 an INSERT always re-reads, even one equal to an image the row already has", runEventMovesNothing(raw, ins(r), new Map([[RUN, { ...r }]])), false);

  // the audit's owed pins (19:51Z): a same-length array with one element changed, and a number that becomes the same
  // digits as a string, both re-read
  const listed = { ...r, inputs: { ...(r.inputs as Obj), characters: [{ characterId: "c-aria" }, { characterId: "c-elena" }] }, params: { ...(r.params as Obj), tags: ["a", "b"] }, cost: { usd: 1 }, item_index: 0 };
  const moves = (set: Obj) => runEventMovesNothing(raw, upd(listed, { next_wake_at: "p1", ...set }, ["inputs", "params", "cost"]), new Map([[RUN, { ...listed }]]));
  check("A12 a same-length array with one element changed re-reads (a list of strings, a list of objects); the same arrays move nothing", [
    moves({ params: { ...(listed.params as Obj), tags: ["a", "c"] } }),
    moves({ inputs: { ...(listed.inputs as Obj), characters: [{ characterId: "c-aria" }, { characterId: "c-katzu" }] } }),
    moves({}),
  ], [false, false, true]);
  check("A13 a number that becomes the same digits as a string re-reads (cost 1 → \"1\", item_index 0 → \"0\"); null → \"null\" too", [
    moves({ cost: { usd: "1" } }), moves({ item_index: "0" }), moves({ error: "null" }),
  ], [false, false, false]);

  const im6: RunImages = new Map();
  for (let i = 0; i < RUN_IMAGES_MAX + 10; i++) runEventMovesNothing(raw, ins({ ...r, id: `row-${i}` }), im6);
  runEventMovesNothing(raw, beat(r), im6);
  check("A10 the images are capped (the oldest goes first; a row's event makes it the newest)", [im6.size, im6.has("row-0"), im6.has("row-10"), im6.has("row-11"), [...im6.keys()].at(-1)], [RUN_IMAGES_MAX, false, false, true, RUN]);
}

// ── B: the tie to History's selects ──────────────────────────────────────────────────────────────────────────────────
const sourcesOf = (cols: string): string[] =>
  cols.split(",").map((c) => c.trim()).filter(Boolean).map((c) => {
    const expr = c.includes(":") ? c.slice(c.indexOf(":") + 1) : c;
    const col = expr.split("->")[0]!.trim();
    return COMPUTED[col] ?? col;
  });
{
  const runSrc = sourcesOf(RUN_COLS_BY);
  const kidSrc = sourcesOf(KID_COLS);
  check("B1 RUN_COLS_BY is RUN_COLS + started_by; the selects parse (aliases, -> / ->> paths, item_count)", [RUN_COLS_BY.startsWith(RUN_COLS), RUN_COLS_BY.endsWith(", started_by"), runSrc.length, kidSrc.length], [true, true, 16, 6]);
  check("B2 every column History selects is a workflow_runs column (or a computed field's)", [...runSrc, ...kidSrc].filter((c) => !TABLE.includes(c)), []);
  check("B3 none of them is quiet — a column History shows can never be skipped (also not the filters: parent_run_id, workflow_slug)", [...runSrc, ...kidSrc, "parent_run_id", "workflow_slug"].filter((c) => (RUN_EVENT_QUIET as readonly string[]).includes(c)), []);
  check("B4 the quiet columns are the table's (a misspelt one would make nothing quiet) and only the bookkeeping", [RUN_EVENT_QUIET.filter((c) => !TABLE.includes(c)), [...RUN_EVENT_QUIET]], [[], ["next_wake_at", "lease_until", "lease_token", "lease_by", "updated_at"]]);
  const raw = held();
  const movedAlone = (row: Obj, col: string) => {
    const im: RunImages = new Map([[String(row.id), { ...row }]]);
    return runEventMovesNothing(raw, upd(row, { [col]: moveOf(row[col]), next_wake_at: "b-moved" }), im);
  };
  check("B5 each column a run's select reads, moved alone (with a heartbeat), re-reads", [...new Set(runSrc)].filter((c) => c !== "id" && movedAlone(runRow(), c)), []);
  check("B6 each column a child's select reads, moved alone, re-reads", [...new Set(kidSrc)].filter((c) => c !== "id" && movedAlone(kidRow(), c)), []);
  check("B7 every other non-quiet column of the table moved alone re-reads too (status, outputs, counts, finished_at …)", TABLE.filter((c) => c !== "id" && !(RUN_EVENT_QUIET as readonly string[]).includes(c) && movedAlone(runRow(), c)), []);
  check("B8 a column the table does not have yet (a new one) re-reads when it first comes, and when it moves", (() => {
    const r = runRow();
    const im: RunImages = new Map([[RUN, { ...r }]]);
    return [runEventMovesNothing(raw, upd(r, { next_wake_at: "n1", shown_new: 1 }), im), runEventMovesNothing(raw, upd(r, { next_wake_at: "n2", shown_new: 1 }), im), runEventMovesNothing(raw, upd(r, { next_wake_at: "n3", shown_new: 2 }), im)];
  })(), [false, true, false]);
}

// ── C: the replay of the UPDATE mix ──────────────────────────────────────────────────────────────────────────────────
// pg_stat_statements on prod (2026-12-14 19:4xZ, since the 10-29 reset): each PostgREST UPDATE of workflow_runs by the
// columns it sets, with its calls (one row each)
const MIX: [number, string[]][] = [
  [30095, ["next_wake_at"]], [3124, ["params"]], [2279, ["cost", "counts", "error", "finished_at", "next_wake_at", "outputs", "status", "updated_at"]],
  [2067, ["started_at", "status", "updated_at"]], [283, ["cost", "counts", "error", "finished_at", "next_wake_at", "outputs", "started_at", "status", "updated_at"]],
  [173, ["next_wake_at", "started_at", "status", "updated_at"]], [173, ["next_wake_at"]], [172, ["lease_by", "lease_token", "lease_until", "updated_at"]],
  [110, ["cost", "counts", "error", "finished_at", "next_wake_at", "status", "updated_at"]],
  [93, ["cost", "counts", "error", "finished_at", "lease_by", "lease_token", "lease_until", "next_wake_at", "outputs", "started_at", "status", "updated_at"]],
  [93, ["cost", "counts", "error", "finished_at", "lease_by", "lease_token", "lease_until", "next_wake_at", "outputs", "status", "updated_at"]],
  [90, ["params"]], [53, ["params"]], [40, ["error", "next_wake_at", "status", "stop_after", "updated_at"]], [29, ["started_at", "status", "updated_at"]],
  [20, ["lease_by", "lease_token", "lease_until", "updated_at"]], [4, ["params"]], [3, ["cost", "counts", "updated_at"]], [2, ["params"]],
];
{
  const raw = held();
  let skipped = 0;
  let total = 0;
  const shapes: string[] = [];
  for (const [calls, cols] of MIX) {
    const r = runRow();
    const im: RunImages = new Map([[RUN, { ...r }]]);
    const set: Obj = {};
    for (const c of cols) set[c] = moveOf(r[c]);
    total += calls;
    if (runEventMovesNothing(raw, upd(r, set), im)) {
      skipped += calls;
      shapes.push(cols.join("+"));
    }
  }
  check("C1 the replay: the heartbeat and lease shapes skip, nothing else — 30,460 of 38,903 UPDATE events (78.3 %)", [skipped, total, Math.round((skipped / total) * 1000) / 10, shapes], [30460, 38903, 78.3, ["next_wake_at", "next_wake_at", "lease_by+lease_token+lease_until+updated_at", "lease_by+lease_token+lease_until+updated_at"]]);
}

// ── D: the wiring ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const src = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const hook = src("src/components/history/useHistoryRuns.ts");
  const chan = src("src/lib/useUserRowsChannel.ts");
  check("D1 the history-runs channel: soon() only when runEventMovesNothing(rawRef.current, the event, the images) is false; a (re)join or error forgets the images", [
    /if \(!runEventMovesNothing\(rawRef\.current, \{ eventType: ev\.eventType, new: row, errors: ev\.errors \}, runImages\.current\)\) soon\(\);/.test(hook),
    /useUserRowsChannel<\{ id: string \}>\("workflow_runs", "history-runs", onRunEvent, async/.test(hook),
    /\}, forgetRunImages\);/.test(hook),
    /const forgetRunImages = useCallback\(\(\) => runImages\.current\.clear\(\), \[\]\);/.test(hook),
    (hook.match(/runEventMovesNothing\(/g) ?? []).length,
  ], [true, true, true, true, 1]);
  check("D2 unchanged: the generations channel (a held row laid over its copy, else soon()) and the 10 s poll while a shown run is live", [
    /useUserRowsChannel<\{ id: string \}>\("generations", "history-rows", \(row\) => onGeneration\(row\), \(\) => \{\}\);/.test(hook),
    /const next = cur \? patchRows\(cur, row\) : null;/.test(hook),
    /const POLL_MS = 10_000;/.test(hook),
    /setInterval\(/.test(hook),
  ], [true, true, true, true]);
  check("D3 the channel hook hands each row its event (type + Realtime's errors) and each subscribe status to onStatus", [
    /onRowRef\.current\(row, \{ eventType: payload\.eventType, errors: Array\.isArray\(payload\.errors\) \? payload\.errors : \[\] \}\);/.test(chan),
    /\.subscribe\(\(status\) => statusRef\.current\?\.\(status\)\);/.test(chan),
    /statusRef\.current = onStatus;/.test(chan),
  ], [true, true, true]);
}

console.log(`history-run-event golden: ${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
