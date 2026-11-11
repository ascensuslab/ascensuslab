// The reviews golden (Hairline A1, 2026-10-12; docs/REVIEWS.md) — offline, free, NO network (every fetch throws), the
// database the in-memory fake (scripts/reviews-fake-db.ts), the engine a fake behind setReviewsDeps:
//   A  the shapes: one valid item of each kind; the refusals (every problem listed, keys unique, a done output has its url,
//      options unique), the review's settings
//   B  the estimate (CHANGES §5 "Pricing maths": 16 mock clips → 10 approved $6.86, + to mark $10.22, all $10.74), the
//      re-price factor (null = no price), the budget cap's "Queue the first N", the primary's labels (never a zero)
//   C  the marks: press = move, press again = undo, no → yes directly, Compare sides / Neither, rank append / remove,
//      the bulk buttons, Results' failed outputs always "no", "this photo will keep failing"
//   D  the state machine (waiting → marked | queued → done | cancelled), Send / Queue refusals
//   E  the store: numbering per (user, kind) with the clash retried, the character check, a plan needs its workflow, the
//      marks merged (null clears, a clash merges again, locked → 409), seg settings + the re-price through the engine
//   F  Send → marked + locked; Queue → locked first, ONE run (the items' values derived, the outfit applied, the shared
//      settings), run_ids, queued_keys; a second Queue refused; a refused run → the plan waits again
//   G  the settle: the run ended → the plan done + the app's Results review (created_by app, the run id, the outputs mapped
//      by child index, ids {run}/c-NNN), made once; settleDue on read; get_review's view ("not picked = no" once sent)
//   UI4 (2026-11-11) the cards' avatar (namesFor): slot 01's original, else avatar_url, else none; before phase-cf avatar_url (2 new)
//   npm run reviews:golden        exit 0 = all passed; otherwise the failures, exit 1
globalThis.fetch = (async (input: RequestInfo | URL) => {
  throw new Error(`reviews golden is offline: fetch ${String(input)}`);
}) as typeof fetch;

const T = await import("@/lib/reviews/types");
const L = await import("@/lib/reviews/logic");
const S = await import("@/lib/reviews/store");
const { FakeDb } = await import("./reviews-fake-db");

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail: unknown = ""): void {
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  if (ok) pass++;
  else fails.push(`${name}${d ? ` — ${d.slice(0, 500)}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && d ? ` — ${d.slice(0, 500)}` : ""}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const U = "11111111-1111-4111-8111-111111111111";
const ELENA = "22222222-2222-4222-8222-222222222222";
const S3 = "https://storage.realstagram.ai";

// ── fixtures (the shapes of data/*.json) ─────────────────────────────────────────────────────────────────────────────
const MOCK = [
  ["069f", "street", 14.5], ["239d", "café", 9.6], ["7b02", "sidewalk", 11.2], ["c3f8", "counter", 8.4], ["5e1d", "balcony", 12.0],
  ["a1f0", "mirror", 10.1], ["b27c", "bathroom", 13.3], ["d913", "marble", 9.0], ["e45a", "hallway", 11.8], ["f08b", "marble", 7.6],
  ["1c6e", "mirror", 12.4], ["2d71", "studio", 10.6], ["3e82", "close-up", 9.9], ["4f93", "window", 13.0], ["5a04", "window", 8.8], ["6b15", "crossing", 11.5],
] as const;
const outfit = (n: number) => ({ id: `o-${n}`, name: `outfit-${n}`, url: `${S3}/wardrobe/${U}/outfit/${n}.jpeg` });
const planItem = (i: number): Any => ({
  key: MOCK[i][0], label: `${MOCK[i][0]} · ${MOCK[i][1]}`,
  source: { kind: "clip", url: `${S3}/uploads/${U}/${MOCK[i][0]}.mp4`, seconds: MOCK[i][2] },
  outfit: outfit(i), outfit_alternatives: [outfit(i + 20), outfit(i + 40)], keep_own_clothes: false,
  estimate_usd: MOCK[i][2] * 0.0612 + 0.007, choice: "approve",
});
const planBody = (): Any => ({
  kind: "plan", title: "Plan · 16 clips for Elena", character_id: ELENA, workflow_id: "builtin:video", model: "Wan 3.0 · one call",
  settings: { fields: [
    { key: "resolution", label: "Resolution", kind: "seg", options: ["480p", "720p", "1080p"], value: "480p", reprices: true },
    { key: "duration", label: "Length", kind: "value", value: "auto" },
    { key: "concurrency_note", label: "At a time", kind: "value", value: "8 at a time" },
  ] },
  items: MOCK.map((_, i) => planItem(i)),
  note: "16 clips. Nothing is queued until you press Queue.",
});
const resultsBody = (): Any => ({
  kind: "results", title: "Results · run 41d2", character_id: ELENA,
  items: [
    { key: "a", label: "069f · street", source: { url: `${S3}/u/a.jpg`, poster: `${S3}/u/a.jpg` }, choice: "yes_no",
      outputs: [{ id: "41d2/p-001", url: `${S3}/g/1.png`, status: "done", label: "before" }, { id: "41d2/p-002", url: `${S3}/g/2.png`, status: "done", label: "corrected · 28 Sep sheet" }] },
    { key: "b", label: "239d · café", source: { url: `${S3}/u/b.jpg`, poster: `${S3}/u/b.jpg` }, choice: "yes_no",
      outputs: [{ id: "41d2/p-003", url: null, status: "failed", error: "Content violates platform security policy and has been blocked" }, { id: "41d2/p-004", url: null, status: "failed", error: "declined by the moderation" }] },
  ],
});

// ── A. the shapes ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const ok = T.validateItems("plan", planBody().items);
  check("A plan: 16 valid items (data/plan-item-wan.json's shape)", ok.ok === true && (ok as Any).items.length === 16);
  const qwen = T.validateItems("plan", [{ key: "068", label: "068 · Daj2vK6EkzC_2", source: { kind: "frame", url: `${S3}/u/f.jpg` }, outfit: outfit(1), outfit_alternatives: [outfit(2), outfit(3)],
    references: { face: { assetId: "a1", url: `${S3}/r/f.png` }, expressions: { assetId: "a3", url: `${S3}/r/e.png`, label: "28 Sep sheet" } }, reason: "street · white set · (was black dress)", estimate_usd: 0.118, choice: "approve" }]);
  check("A plan: a picture plan with references + the reason line (plan-item-qwen.json)", qwen.ok === true);
  check("A sources / results / compare / custom: valid", [
    T.validateItems("sources", [{ key: "s", label: "069f", source: { url: `${S3}/v.mp4`, poster: `${S3}/v.jpg`, seconds: 15, platform: "instagram", handle: "@chxrryxft", views: 2100000 }, done_for: [ELENA], choice: "use" }]),
    T.validateItems("results", resultsBody().items),
    T.validateItems("compare", [{ key: "c", label: "069f · street", before: { id: "3c07/p-001", url: `${S3}/a.png`, poster: `${S3}/a.png`, label: "before" }, after: { id: "41d2/p-001", url: `${S3}/b.png`, poster: `${S3}/b.png`, label: "28 Sep sheet" }, choice: "pick_one" }]),
    T.validateItems("custom", [{ key: "r", label: "069f · street", media: { url: `${S3}/v.mp4`, poster: `${S3}/v.jpg`, seconds: 15 }, options: [1, 2, 3, 4].map((n) => ({ id: `o${n}`, url: `${S3}/o${n}.jpg`, label: `Outfit ${n}` })), choice: "rank", note: true }]),
  ].every((r) => r.ok));
  // U10 (2026-10-14): a Sources review straight from the feed — the agency's media host is shown as it is; any other host is refused
  const AG = "https://ascensus-storage.adam-mgmt-pro.workers.dev";
  const feed = T.validateItems("sources", [{ key: "profile:instagram:DAbc123", label: "c123 · @chxrryxft", source: { url: `${AG}/reels/x.mp4`, poster: `${AG}/reels/x.jpg`, seconds: 12, platform: "instagram", handle: "@chxrryxft" }, choice: "use" }]);
  const elsewhere = T.validateItems("sources", [{ key: "s", label: "s", source: { url: "https://cdn.example.com/x.mp4", poster: `http://${AG.slice(8)}/x.jpg` }, choice: "use" }]);
  check("A U10 sources: the feed's own media host passes; another host (and http) is refused, url and poster each named", feed.ok === true && elsewhere.ok === false && (elsewhere as Any).problems.length === 2 && (elsewhere as Any).problems.every((p: string) => /our storage or the feed's own media/.test(p)), (elsewhere as Any).problems);
  const bad = T.validateItems("plan", [{ key: "a", label: "a", choice: "approve" }, { ...planItem(0) }, { ...planItem(0) }, { ...planItem(1), choice: "use" }]);
  const probs = (bad as Any).problems as string[];
  check("A plan refusals: every problem listed (source missing, a key twice, the wrong choice)", bad.ok === false && probs.some((p) => /items\[0\]\.source/.test(p)) && probs.some((p) => /used twice/.test(p)) && probs.some((p) => /items\[3\]\.choice/.test(p)), probs);
  const r2 = T.validateItems("results", [{ ...resultsBody().items[0], outputs: [{ id: "x", status: "done" }, { id: "x", url: `${S3}/a.png`, status: "done" }] }]);
  check("A results refusals: a done output needs its url; an output id twice", r2.ok === false && (r2 as Any).problems.some((p: string) => /has its url/.test(p)) && (r2 as Any).problems.some((p: string) => /"x" is used twice/.test(p)), (r2 as Any).problems);
  const c2 = T.validateItems("custom", [{ key: "r", label: "r", options: [{ id: "o", url: `${S3}/a.png`, label: "a" }, { id: "o", url: `${S3}/b.png`, label: "b" }], choice: "rank" }]);
  check("A custom refusals: every option its own id", c2.ok === false);
  check("A the review id as people see it: rv_ + the first 4 hex", T.reviewShortId("3C1A0000-0000-4000-8000-000000000000") === "rv_3c1a");
  check("A PresentInput: a kind, a title, 1–200 items", T.PresentInput.safeParse({ kind: "plan", title: "x", items: [] }).success === false && T.PresentInput.safeParse({ kind: "nope", title: "x", items: [{}] }).success === false);
}

// ── B. the estimate and the primary ──────────────────────────────────────────────────────────────────────────────────
{
  const items = planBody().items as Any[];
  const approved = ["069f", "239d", "5e1d", "a1f0", "b27c", "d913", "e45a", "f08b", "1c6e", "2d71"];
  const d: Any = { items: Object.fromEntries([...approved.map((k) => [k, { decision: "approved" }]), ["c3f8", { decision: "rejected" }]]), settings_changes: {} };
  const r: Any = { kind: "plan", items, decisions: d, status: "waiting", locked_at: null, settings: {} };
  check("B 10 approved → ≈ $6.86 (the spec's figure), the primary \"Queue 10 · ≈ $6.86\"", L.approx(L.planEstimate(items, d)!) === "≈ $6.86" && L.primaryOf(r).label === "Queue 10 · ≈ $6.86" && L.primaryOf(r).live, L.primaryOf(r));
  const all15: Any = { ...d, items: { ...d.items, ...L.bulkYes("plan", items, d) } };
  check("B Approve all → Queue 15 · ≈ $10.22 (rejected kept)", L.primaryOf({ ...r, decisions: all15 }).label === "Queue 15 · ≈ $10.22" && all15.items.c3f8.decision === "rejected");
  const all16 = Object.fromEntries(items.map((it) => [it.key, { decision: "approved" }]));
  check("B all 16 → ≈ $10.74 (the agent's estimate_run line)", L.approx(L.planEstimate(items, { items: all16, settings_changes: {} })!) === "≈ $10.74");
  check("B zero approved → \"Queue\" (no count, no price), not live", eq(L.primaryOf({ ...r, decisions: { items: {}, settings_changes: {} } }), { label: "Queue", live: false, count: 0, usd: null }));
  check("B the re-price factor: × 1.5; null → no price shown (never a wrong one)", Math.abs(L.planEstimate(items, { ...d, estimate_factor: 1.5 })! - 6.86 * 1.5) < 0.01 &&
    L.primaryOf({ ...r, decisions: { ...d, estimate_factor: null } }).label === "Queue 10");
  const capped: Any = { ...r, settings: { budget_cap_usd: 3 } };
  const fit = L.capFit(items, d, 3);
  check("B over the cap: the approved in order while ≤ $3 → \"Queue the first 4 · ≈ $…\"", fit.over && fit.keys.length === 4 && eq(fit.keys, ["069f", "239d", "5e1d", "a1f0"]) && /^Queue the first 4 · ≈ \$2\.\d\d$/.test(L.primaryOf(capped).label), L.primaryOf(capped));
  check("B the cap not passed → no warning, the plain label", L.capFit(items, d, 25).over === false);
  check("B locked plan → \"Queued\"", L.primaryOf({ ...r, status: "queued", locked_at: "x" }).label === "Queued");
  const src: Any = { kind: "sources", items: [{ key: "a" }, { key: "b" }], decisions: { items: { a: { decision: "use" } }, settings_changes: {} }, status: "waiting", locked_at: null, settings: {} };
  check("B sources (U10): \"Send 1 pick\"; none → \"Send picks\" (never 0); sent → \"Sent\"", L.primaryOf(src).label === "Send 1 pick" && L.primaryOf({ ...src, decisions: { items: {}, settings_changes: {} } }).label === "Send picks" && L.primaryOf({ ...src, status: "marked", locked_at: "x" }).label === "Sent");
  const res: Any = { kind: "results", items: resultsBody().items, decisions: { items: { "41d2/p-001": { decision: "yes" } }, settings_changes: {} }, status: "waiting", locked_at: null, settings: {} };
  check("B results: \"Send 1 pick\" (the singular), 2 → \"Send 2 picks\", 0 → \"Send picks\"", L.primaryOf(res).label === "Send 1 pick" &&
    L.primaryOf({ ...res, decisions: { items: { "41d2/p-001": { decision: "yes" }, "41d2/p-002": { decision: "yes" } }, settings_changes: {} } }).label === "Send 2 picks" &&
    L.primaryOf({ ...res, decisions: { items: {}, settings_changes: {} } }).label === "Send picks");
  const cust: Any = { kind: "custom", items: [{ key: "r1", choice: "rank", options: [{ id: "a" }, { id: "b" }] }, { key: "r2", choice: "rank", options: [{ id: "a" }, { id: "b" }] }], decisions: { items: { r1: { rank: ["a", "b"] }, r2: { rank: ["a"] } }, settings_changes: {} }, status: "waiting", locked_at: null, settings: {} };
  check("B custom rank: only fully ranked rows count → \"Send rankings · 1 of 2\"", L.primaryOf(cust).label === "Send rankings · 1 of 2");
  check("B m:ss lengths (0:15, 1:05 — past a minute too)", L.clock(14.5) === "0:15" && L.clock(65) === "1:05" && L.clock(0) === "" && L.clock(null) === "");
}

// ── C. the marks ─────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const a = L.pressYesNo("plan", undefined, "yes");
  const b = L.pressYesNo("plan", a, "yes");
  const c = L.pressYesNo("plan", { decision: "rejected", note: "n" }, "yes");
  check("C press yes = approved; again = cleared (undo); yes on a rejected moves it straight over, the note kept", a.decision === "approved" && b.decision === undefined && c.decision === "approved" && c.note === "n");
  check("C sources use / skip, results yes / no", L.pressYesNo("sources", undefined, "no").decision === "skip" && L.pressYesNo("results", undefined, "yes").decision === "yes");
  const s1 = L.pressSide(undefined, "before");
  check("C compare: a side picks, the other switches, again clears; Neither toggles, a side replaces it",
    s1.pick === "before" && L.pressSide(s1, "after").pick === "after" && L.pressSide(s1, "before").pick === undefined &&
    L.pressSide(L.pressSide(undefined, "neither"), "neither").pick === undefined && L.pressSide({ pick: "neither" }, "after").pick === "after");
  const r1 = L.pressRank(L.pressRank(L.pressRank(undefined, "a"), "b"), "c");
  check("C rank: click order 1-2-3; clicking 2 removes it and 3 moves up", eq(r1.rank, ["a", "b", "c"]) && eq(L.pressRank(r1, "b").rank, ["a", "c"]) && L.pressRank({ rank: ["a"] }, "a").rank === undefined);
  check("C pick one: again clears", L.pressPick({ pick: "a" }, "a").pick === undefined && L.pressPick(undefined, "a").pick === "a");
  const items = planBody().items.slice(0, 3) as Any[];
  const cols = L.columnsOf("plan", items, { items: { "239d": { decision: "approved" }, "7b02": { decision: "rejected" } }, settings_changes: {} });
  check("C columns: the agent's order kept per column", eq(cols.todo.map((x) => x.key), ["069f"]) && eq(cols.yes.map((x) => x.key), ["239d"]) && eq(cols.no.map((x) => x.key), ["7b02"]));
  const comp: Any[] = [{ key: "p1" }, { key: "p2" }];
  check("C After for all: every undecided pair → after", eq(L.bulkYes("compare", comp, { items: { p2: { pick: "neither" } }, settings_changes: {} }), { p1: { pick: "after" } }));
  check("C results: no bulk; failed outputs always in Not picked", eq(L.bulkYes("results", resultsBody().items, { items: {}, settings_changes: {} }), {}) &&
    L.resultsColumns(resultsBody().items, { items: {}, settings_changes: {} }).no[0].outputs.length === 2);
  const rb = resultsBody().items[1];
  check("C declined twice → \"this photo will keep failing\"; a timeout does not", L.keepsFailing(rb, rb.outputs[0]) && !L.keepsFailing({ ...rb, outputs: [{ id: "x", status: "failed", error: "Ran out of time sending the files; nothing was generated." }] } as Any, { id: "x", status: "failed", error: "Ran out of time sending the files; nothing was generated." } as Any));
  const it0 = planItem(0);
  check("C the outfit now: the agent's proposal; a pick; own clothes (null); a Library id → looked up", L.effectiveOutfit(it0, undefined)?.id === "o-0" && L.effectiveOutfit(it0, { outfit: "o-20" })?.id === "o-20" &&
    L.effectiveOutfit(it0, { outfit: null, keep_own_clothes: true }) === null && L.effectiveOutfit(it0, { outfit: "lib-9" })?.url === "" && L.effectiveOutfit({ ...it0, keep_own_clothes: true }, undefined) === null);
}

// ── D. the state machine ─────────────────────────────────────────────────────────────────────────────────────────────
{
  check("D waiting → marked | queued | cancelled | done; marked / queued → done | cancelled; done / cancelled are final",
    L.canMove("waiting", "marked") && L.canMove("waiting", "queued") && L.canMove("queued", "done") && L.canMove("marked", "cancelled") && !L.canMove("done", "waiting") && !L.canMove("cancelled", "done") && !L.canMove("queued", "marked"));
  check("D refusals: only a plan is queued, a plan is not sent, an acted-on review is not acted on again",
    !!L.sendRefusal({ kind: "results", status: "waiting" }, "queue") && !!L.sendRefusal({ kind: "plan", status: "waiting" }, "send") && !!L.sendRefusal({ kind: "plan", status: "queued" }, "queue") && L.sendRefusal({ kind: "plan", status: "waiting" }, "queue") === null);
  check("D state words: Waiting for you → Queued (plan) / Sent to the agent; a settled plan Done", L.stateWord({ kind: "plan", status: "queued" }) === "Queued" && L.stateWord({ kind: "results", status: "marked" }) === "Sent to the agent" && L.stateWord({ kind: "plan", status: "done" }) === "Done");
}

// ── E–G. the store on the fake database, the engine faked ────────────────────────────────────────────────────────────
const db = new FakeDb();
db.tables.characters.push({ id: ELENA, user_id: U, name: "Elena/Valentine", avatar_url: null });
const admin = db as Any;
const started: Any[] = [];
const runs: Record<string, Any> = {};
let clock = Date.parse("2026-10-12T13:54:00.000Z");
let startFails = false;
S.setReviewsDeps({
  now: () => (clock += 1000),
  workflowInputs: async (_a, _u, wf) => (wf === "builtin:video" ? ["clip", "characters", "resolution", "duration", "promptOverride"] : null),
  estimateOne: async (_a, _u, _wf, inputs) => (inputs.resolution === "720p" ? 0.9 : inputs.resolution === "1080p" ? null : 0.6),
  startRun: async (_a, _u, run) => {
    if (startFails) return { error: "Not run: items[0].clip: not one of your files", status: 400 };
    started.push(run);
    return { id: "fde5da06-0000-4000-8000-000000000001" };
  },
  readRun: async (_a, _u, id) => runs[id] ?? null,
  readChildren: async () => [
    { itemIndex: 0, status: "done", error: null, outputs: [{ url: `${S3}/g/v1.mp4`, posterUrl: `${S3}/g/v1.mp4.poster.jpg`, status: "completed", error: null }] },
    { itemIndex: 1, status: "failed", error: "Ran out of time sending the files; nothing was generated.", outputs: [{ url: null, posterUrl: null, status: "failed", error: "Ran out of time sending the files; nothing was generated." }] },
  ],
});

let plan: Any;
{
  plan = await S.createReview(admin, U, planBody());
  const plan2 = await S.createReview(admin, U, planBody());
  const res1 = await S.createReview(admin, U, resultsBody());
  check("E numbering per (user, kind): Plan 1, Plan 2, Results 1; waiting, created by the agent", plan.number === 1 && plan2.number === 2 && res1.number === 1 && plan.status === "waiting" && plan.created_by === "agent");
  // a clash: someone took number 3 between the read and the insert → the next number
  db.tables.reviews.push({ id: "clash", user_id: U, kind: "plan", number: 3, status: "done", created_at: "2026-10-12T00:00:00.000Z", items: [], decisions: {}, settings: {}, run_ids: [] });
  const plan4 = await S.createReview(admin, U, planBody());
  check("E a number clash (the unique index) → the next number", plan4.number === 4, plan4.number);
  db.tables.reviews = db.tables.reviews.filter((r) => r.id !== "clash");
  const refuse = async (body: Any) => S.createReview(admin, U, body).then(() => "saved").catch((e: Error) => e.message);
  check("E a character not of this account → refused, nothing saved", /No character/.test(await refuse({ ...planBody(), character_id: "33333333-3333-4333-8333-333333333333" })));
  check("E a plan without its workflow → refused", /names the workflow/.test(await refuse({ ...planBody(), workflow_id: undefined })));
  check("E a seg field whose value is not an option → refused", /seg field/.test(await refuse({ ...planBody(), settings: { fields: [{ key: "r", label: "R", kind: "seg", options: ["a"], value: "b" }] } })));
  check("E bad items → the problems listed", /Not presented — fix these:\n- items\[0\]/.test(await refuse({ kind: "sources", title: "x", items: [{ key: "a" }] })));

  let r = await S.patchReview(admin, U, plan.id, { items: { "069f": { decision: "approved" }, "239d": { decision: "approved", note: "more options next time" }, c3f8: { decision: "rejected" } } });
  r = await S.patchReview(admin, U, plan.id, { items: { "069f": { decision: "approved", outfit: "o-20", keep_own_clothes: false }, "239d": { decision: "approved", outfit: null, keep_own_clothes: true, note: "more options next time" } } });
  check("E marks merged (one PATCH after another), marked_at set", r.decisions.items["069f"].outfit === "o-20" && r.decisions.items.c3f8.decision === "rejected" && !!r.marked_at);
  r = await S.patchReview(admin, U, plan.id, { items: { c3f8: null } });
  check("E null clears a mark (back to To mark)", !("c3f8" in r.decisions.items));
  db.loseNext = 1; // another mark landed between the read and the write
  r = await S.patchReview(admin, U, plan.id, { items: { c3f8: { decision: "rejected" } } });
  check("E a clash on the version → merged again (no mark lost)", r.decisions.items.c3f8.decision === "rejected" && r.decisions.items["069f"].outfit === "o-20");
  const err = async (p: Any, id = plan.id) => S.patchReview(admin, U, id, p).then(() => "saved").catch((e: Error) => e.message);
  check("E wrong words refused: a plan is approved / rejected; an unknown item; a value field cannot change",
    /approved or rejected/.test(await err({ items: { "069f": { decision: "yes" } } })) && /not an item/.test(await err({ items: { zzz: { decision: "approved" } } })) && /only a seg field/.test(await err({ settings_changes: { duration: 5 } })));
  check("E a failed output cannot be marked", /cannot be marked/.test(await err({ items: { "41d2/p-003": { decision: "yes" } } }, res1.id)));
  r = await S.patchReview(admin, U, plan.id, { settings_changes: { resolution: "720p" } });
  check("E Resolution 720p re-prices through the engine (0.9 ÷ 0.6 = × 1.5)", r.decisions.settings_changes.resolution === "720p" && r.decisions.estimate_factor === 1.5, r.decisions);
  r = await S.patchReview(admin, U, plan.id, { settings_changes: { resolution: "1080p" } });
  check("E 1080p the engine cannot price → factor null (no price shown)", r.decisions.estimate_factor === null && L.primaryOf(r).label === "Queue 2");
  r = await S.patchReview(admin, U, plan.id, { settings_changes: { resolution: "480p" } });
  check("E back to the agent's value → the change dropped, factor 1", !("resolution" in r.decisions.settings_changes) && r.decisions.estimate_factor === 1);
  plan = r;

  // ── F. Send and Queue ──
  check("F a plan is not sent", /queued, not sent/.test(await S.sendReview(admin, U, plan.id).then(() => "").catch((e: Error) => e.message)));
  check("F Send with nothing picked → refused", /Nothing is picked/.test(await S.sendReview(admin, U, res1.id).then(() => "").catch((e: Error) => e.message)));
  await S.patchReview(admin, U, res1.id, { items: { "41d2/p-001": { decision: "yes" } } });
  const sent = await S.sendReview(admin, U, res1.id);
  check("F Send → marked, locked", sent.status === "marked" && !!sent.locked_at && !!sent.marked_at);
  check("F a sent review's marks cannot change (409)", /can no longer change/.test(await err({ items: { "41d2/p-002": { decision: "yes" } } }, res1.id)));
  const view = S.agentView(sent) as Any;
  const outs = view.items.flatMap((x: Any) => x.outputs);
  check("F get_review's view once sent: yes / the unmarked a no / failed", eq(outs.map((o: Any) => o.decision), ["yes", "no", "failed", "failed"]) && view.status === "marked", outs);

  startFails = true;
  const refused = await S.queueReview(admin, U, plan.id).then(() => "").catch((e: Error) => e.message);
  const back = await S.readReview(admin, U, plan.id);
  check("F a refused run → \"Not queued — …\", the plan waits again with its marks", /Not queued — Not run/.test(refused) && back!.status === "waiting" && !back!.locked_at && back!.decisions.items["069f"].decision === "approved", refused);
  startFails = false;
  const q = await S.queueReview(admin, U, plan.id);
  const run0 = started[0];
  check("F Queue → ONE run, queued, run_ids, queued_keys in order", started.length === 1 && q.review.status === "queued" && eq(q.review.run_ids, ["fde5da06-0000-4000-8000-000000000001"]) && eq(q.review.decisions.queued_keys, ["069f", "239d", "c3f8"].filter((k) => k !== "c3f8")), q.review);
  check("F the items' values: the clip + the character, the outfit applied (a pick → characters[0].outfitId; own clothes → none)",
    run0.workflow === "builtin:video" && run0.items[0].clip === `${S3}/uploads/${U}/069f.mp4` && run0.items[0].characters[0].characterId === ELENA && run0.items[0].characters[0].outfitId === "o-20" &&
    !("outfitId" in run0.items[1].characters[0]) && run0.characterId === ELENA, run0);
  check("F the shared settings are the workflow's inputs only (resolution, duration — not the display line)", eq(run0.inputs, { resolution: "480p", duration: "auto" }), run0.inputs);
  // SD1 (2026-10-15): only Video · Seedance 2.5 pauses after its prompt (PLAN_STOP_AFTER) — a Wan plan runs straight through
  check("F a Wan plan's run has no stopAfter; PLAN_STOP_AFTER names builtin:seedance → patches only", run0.stopAfter === undefined && eq(S.PLAN_STOP_AFTER, { "builtin:seedance": "patches" }), [run0.stopAfter, S.PLAN_STOP_AFTER]);
  check("F a second Queue → refused (409), still one run", /already acted on/.test(await S.queueReview(admin, U, plan.id).then(() => "").catch((e: Error) => e.message)) && started.length === 1);
  const own: Any = { ...planItem(2), inputs: { clip: `${S3}/x.mp4`, characters: [{ characterId: ELENA, outfitId: "keep" }], notes: "hi" } };
  check("F an item's own `inputs` win; the outfit decision still applies", eq(S.itemInputs({ workflow_id: "builtin:video", character_id: ELENA }, own, { keep_own_clothes: true }, ["clip", "characters", "notes"]), { clip: `${S3}/x.mp4`, characters: [{ characterId: ELENA }], notes: "hi" }));

  // ── G. the settle ──
  runs["fde5da06-0000-4000-8000-000000000001"] = { id: "fde5da06-0000-4000-8000-000000000001", status: "running", parentRunId: null, items: 2, itemsDone: 1, paidUsd: 0.6, estimatedUsd: 1.4 };
  runs["child-1"] = { id: "child-1", status: "done", parentRunId: "fde5da06-0000-4000-8000-000000000001", items: 0, itemsDone: 0, paidUsd: 0.6, estimatedUsd: 0.7 };
  const early = await S.afterRunSettled(admin, U, "child-1");
  check("G a child settled while the batch still runs → nothing yet", early.closed.length === 0 && early.made.length === 0 && (await S.readReview(admin, U, plan.id))!.status === "queued");
  runs["fde5da06-0000-4000-8000-000000000001"].status = "done";
  runs["fde5da06-0000-4000-8000-000000000001"].paidUsd = 1.2;
  const done = await S.afterRunSettled(admin, U, "child-1");
  const p2 = await S.readReview(admin, U, plan.id);
  const made = await S.readReview(admin, U, done.made[0]);
  check("G the run ended → the plan done", p2!.status === "done" && eq(done.closed, [plan.id]));
  check("G the app's Results review: created_by app, the run id, \"Results 2 · run fde5\", the settle line", !!made && made.created_by === "app" && made.kind === "results" && eq(made.run_ids, ["fde5da06-0000-4000-8000-000000000001"]) &&
    made.title === "Results 2 · run fde5" && made.note === "Run fde5 settled: 1 finished, 1 failed, $1.20.", made);
  const mi = made!.items as Any[];
  check("G its items: child i = queued_keys[i], the source beside, ids fde5/c-001 · c-002, the failed one with its error", mi.length === 2 && mi[0].key === "069f" && mi[0].outputs[0].id === "fde5/c-001" && mi[0].outputs[0].status === "done" && mi[0].outputs[0].poster === `${S3}/g/v1.mp4.poster.jpg` &&
    mi[1].key === "239d" && mi[1].outputs[0].status === "failed" && /Ran out of time/.test(mi[1].outputs[0].error) && mi[0].source.url === `${S3}/uploads/${U}/069f.mp4`, mi);
  check("G the spent figure rides on the review (spent_usd $1.20)", L.spentOf(made!) === 1.2);
  const again = await S.afterRunSettled(admin, U, "child-1");
  check("G made once: a second settle changes nothing", again.closed.length === 0 && again.made.length === 0 && db.tables.reviews.filter((x) => x.created_by === "app").length === 1);
  // settleDue: a plan whose run ended outside a settle closes on read
  const lone = await S.createReview(admin, U, planBody());
  await S.patchReview(admin, U, lone.id, { items: { "069f": { decision: "approved" } } });
  started.length = 0;
  const lq = await S.queueReview(admin, U, lone.id);
  check("G (setup) a second plan queued on the same run id", lq.review.status === "queued");
  const changed = await S.settleDue(admin, U, [lq.review]);
  check("G settleDue on read: the ended run closes that plan too (its Results review already exists → not made twice)", changed && (await S.readReview(admin, U, lone.id))!.status === "done" && db.tables.reviews.filter((x) => x.created_by === "app").length === 1);
  const closed = await S.closeReview(admin, U, res1.id, "done", ["aaaaaaaa-0000-4000-8000-000000000001"]);
  check("G close_review: done with the run ids; closing again → the same answer", closed.status === "done" && eq(closed.run_ids, ["aaaaaaaa-0000-4000-8000-000000000001"]) && (await S.closeReview(admin, U, res1.id, "done")).status === "done");
  const page = await S.listReviews(admin, U, { limit: 2 });
  const page2 = await S.listReviews(admin, U, { limit: 2, cursor: page.next_cursor });
  check("G list: newest first, a cursor to the older page", page.reviews.length === 2 && !!page.next_cursor && page2.reviews.length >= 1 && page2.reviews[0].created_at < page.reviews[1].created_at);
  check("G list by status / kind", (await S.listReviews(admin, U, { status: "done", kind: "plan" })).reviews.every((x) => x.status === "done" && x.kind === "plan"));
}

// ── UI4 (2026-11-11 — opus5-changes/2026-11-11-reference-slots, DECISIONS 6): the board's and the page's avatar (namesFor) is
//    lib/characters characterAvatar's rule — slot 01's original, else avatar_url, else none (src/lib/characterAvatarServer.ts) ──
{
  const fdb = new FakeDb();
  const [A, B, C, D] = [1, 2, 3, 4].map((i) => `33333333-3333-4333-8333-00000000000${i}`);
  const O = "99999999-9999-4999-8999-999999999999";
  const thumb = (id: string) => `${S3}/characters/${U}/${id}/thumb.jpg`;
  fdb.tables.characters.push(
    { id: A, user_id: U, name: "Anna", avatar_url: thumb(A) },
    { id: B, user_id: U, name: "Bea", avatar_url: thumb(B) },
    { id: C, user_id: U, name: "Cleo", avatar_url: null },
    { id: D, user_id: U, name: "Dana", avatar_url: null },
  );
  fdb.tables.character_assets = [
    { character_id: A, user_id: U, role: "face", url: `${S3}/a-01.jpg`, nobg_url: `${S3}/a-01-nobg.png`, is_default: true, slot: 1 },
    { character_id: A, user_id: U, role: "extra", url: `${S3}/a-02.jpg`, is_default: false, slot: 2 },
    { character_id: B, user_id: U, role: "face", url: `${S3}/b-old.jpg`, is_default: true, slot: null },
    { character_id: C, user_id: U, role: "face", url: `${S3}/c-01.jpg`, is_default: true, slot: 1 },
    { character_id: D, user_id: U, role: "face", url: `${S3}/d-old.jpg`, is_default: true, slot: null },
    { character_id: D, user_id: O, role: "face", url: `${S3}/o-01.jpg`, is_default: true, slot: 1 },
  ];
  const reviewRows = [A, B, C, D].map((character_id) => ({ character_id, workflow_id: null, kind: "results", run_ids: [] })) as Any;
  const avatars = async (adm: Any) => {
    const n = await S.namesFor(adm, U, reviewRows);
    return Object.entries(n.characters).map(([id, v]) => [id, v.name, v.avatar]);
  };
  const got = await avatars(fdb);
  check("UI4 the Reviews' avatar: 01's original (not its copy, not the thumbnail she also has, never 02) · no 01 → the thumbnail · a 01 and no thumbnail → the 01 · an unslotted ★ face and another user's 01 → none",
    eq(got, [[A, "Anna", `${S3}/a-01.jpg`], [B, "Bea", thumb(B)], [C, "Cleo", `${S3}/c-01.jpg`], [D, "Dana", null]]), got);
  // before phase-cf: the slot column is missing, the read answers an error → no faces, every avatar is avatar_url; the names still come
  const failing: Any = {
    select: () => failing, eq: () => failing, in: () => failing, limit: () => failing,
    then: (ok: Any, bad: Any) => Promise.resolve({ data: null, error: { message: "column character_assets.slot does not exist", code: "42703" } }).then(ok, bad),
  };
  const before = await avatars({ from: (t: string) => (t === "character_assets" ? failing : fdb.from(t)) });
  check("UI4 before phase-cf (the slot read fails): every avatar is avatar_url, the names as before", eq(before, [[A, "Anna", thumb(A)], [B, "Bea", thumb(B)], [C, "Cleo", null], [D, "Dana", null]]), before);
}

console.log(`\n${pass}/${pass + fails.length} passed`);
if (fails.length) {
  console.log(`FAILURES:\n- ${fails.join("\n- ")}`);
  process.exit(1);
}
