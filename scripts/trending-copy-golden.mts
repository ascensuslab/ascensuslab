// Trending copy golden (slice H2, 2026-10-14 — opus5-changes/2026-10-14-trending-hub/h2/BRIEF.md §7; docs/TRENDING.md
// "The hub (H2)"): offline, pure — no network (fetch throws), no database (in-memory fakes), no Haiku, no Wan.
//   A  the copy table (CHANGES §4 / §5, verbatim — a sample of every group)
//   B  the four outfit modes → the run item (copyModel.runItemOf over builtin:video's own inputs, copyInputsOf)
//   C  builtin:video as the copy route reads it: the clip cap (14 s), the paid steps' names (lineStepsOf), the settings
//   D  the price lines from a dry-run answer (priceOf = the Run popover's estimateLines; a trimmed reel priced on 14 s)
//   E  over the balance: Queue the first N (the Run popover's firstThatFit over the key's part per reel)
//   F  the states' words: the footer (queued / nothing / refused / waiting / ready), the hint, the outfit block, Queue
//   G  the copy-run body (readCopyReq): copy-request.json's shape, every refusal in words
//   H  the settle flip (settledStatusOf, settleTrendingCopy against a fake admin: the note guard, done / failed / cancelled)
//   I  the copies field (copiesByItem, withCopies against a fake admin, copyStateOf, statusWords)
//   J  the outfit pick's pure parts (the instruction verbatim, the wardrobe by folder, Try again's exclusion + start over,
//      the reason cleaned)
//   K  Costs: the picks' ledger rows (one line "Outfit picks · Claude Haiku 5.5", never $0.00)
//   L  Details' rows (Platform · Region · Length · Added by · Posted · Status) and the lengths
//   Z  no word of the sheet names a host (/atlas|openrouter|runpod/i) and none reads "$0.00"
//                                                                     npm run trending:copy-golden   (exit 0 = N/N OK)
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`golden: no network (${url})`);
}) as typeof fetch;

const M = await import("@/components/trending/copy/copyModel");
const { definition: VIDEO } = await import("@/lib/workflows/builtins/video");
const { readCopyReq, workflowRefOf, capOf, lineStepsOf, settingsWords, COPY_CONCURRENCY } = await import("@/lib/trending/copyRun");
const { settleTrendingCopy, withCopies } = await import("@/lib/trending/copies");
const { wardrobeOf, candidatesOf, cleanReason, PICK_INSTRUCTION, PICK_FRAMES, PICK_MAX_PICTURES } = await import("@/lib/trending/outfitPick");
const { pickRowsOf, OUTFIT_PICKS_LINE } = await import("@/components/costs/costsModel");
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WardrobeItem } from "@/lib/wardrobe";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const section = (s: string) => console.log(`· ${s}`);
const C = M.CS_COPY;

const ELENA = "11111111-1111-4111-8111-111111111111";
const VALE = "22222222-2222-4222-8222-222222222222";
const WHITE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BLACK = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const RUN = "a41c0000-0000-4000-8000-000000000001";
const BATCH = "a41c9e00-0000-4000-8000-000000000000";
const REEL = "-1004285810078:3095";
const CLIP = "https://storage.realstagram.ai/trending/items/x/0.mp4";

// ── A ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("A the copy table");
check("A titles, the sub-lines", [C.titleOne, C.titleSet(3), C.titleSet(1), C.subOne("@lena.moves", "0:15 → 0:14"), C.subSet("37 s")], [
  "Copy this reel", "Copy 3 reels", "Copy 1 reel", "@lena.moves · 0:15 → 0:14 · a paid run", "37 s of video · a paid run",
]);
check("A the outfit modes (desktop, phone, a row's)", [C.modes, C.modesPhone, C.rowModes], [
  { auto: "Auto", pick: "Pick…", own: "Own clothes", none: "None" },
  { auto: "Auto", pick: "Pick…", own: "Own", none: "None" },
  { auto: "Auto", pick: "Picked by hand", own: "Own clothes", none: "No outfit" },
]);
check("A the mode lines, the Auto block", [C.modeText.own, C.modeText.none, C.modeHintAuto, C.readingHead, C.readingLine, C.pickedHead("White tee + denim shorts"), C.pickCost, C.tryAgain, C.couldntPick], [
  "She keeps the clothes from the reel.", "No outfit reference. Wan follows the prompt.", "Haiku 5.5 picks one per reel from 6 of its frames · under $0.01 each.",
  "Haiku 5.5 is reading 6 frames", "Matching the reel to her wardrobe.", "Auto · White tee + denim shorts", "Outfit pick · Haiku 5.5 · under $0.01", "Try again", "Couldn't pick an outfit.",
]);
check("A the footer and the queued words", [C.copies(3, "37 s"), C.copies(1, "14 s"), C.hint, C.waiting(2), C.waiting(1), C.over("$16.34"), C.firstN(2), C.queuedSet(3), C.toast(1), C.toast(3)], [
  "3 copies · 37 s of video", "1 copy · 14 s of video", "Queue is the only step that spends. Each copy lands in History, then in the Feed.",
  "Waiting for 2 outfit picks. Queue is the only step that spends.", "Waiting for 1 outfit pick. Queue is the only step that spends.",
  "More than the $16.34 left on your key.", "Queue the first 2", "3 copies queued · run", "1 copy queued · follow them in History", "3 copies queued · follow them in History",
]);
check("A the lightbox's making words (§5)", [C.copyReel, C.copyTip, C.forLabel, C.doneOn, C.retire, C.keys, C.keysOne], ["Copy this reel…", "Copy · c", "For", "Done ✓", "Retire", "← → · i · c · esc", "i · c · esc"]);
check("A a row's mode cycles Auto → Picked by hand → Own clothes → No outfit → Auto", [M.nextMode("auto"), M.nextMode("pick"), M.nextMode("own"), M.nextMode("none")], ["pick", "own", "none", "auto"]);

// ── B ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("B the four modes → the run item");
const KEYS = M.copyInputsOf(VIDEO.inputs as never)!;
check("B builtin:video's inputs as the sheet fills them: the clip, the characters list, the extra instruction", KEYS, { clip: "clip", people: "characters", character: null, note: "extra" });
const item = (mode: "auto" | "pick" | "own" | "none", outfitId: string | null, note = "") => M.runItemOf(KEYS, { clip: CLIP, characterId: ELENA, mode, outfitId, note });
check("B auto → the picked outfit's id", item("auto", WHITE), { clip: CLIP, characters: [{ characterId: ELENA, outfitId: WHITE }] });
check("B pick → the Library outfit's id", item("pick", BLACK), { clip: CLIP, characters: [{ characterId: ELENA, outfitId: BLACK }] });
check("B own clothes → outfitId null (keep_own_clothes)", item("own", WHITE), { clip: CLIP, characters: [{ characterId: ELENA, outfitId: null }] });
check("B none → outfitId null too (an ABSENT outfitId is the character's default outfit — an outfit reference)", item("none", WHITE), { clip: CLIP, characters: [{ characterId: ELENA, outfitId: null }] });
check("B the note → extra (trimmed); an empty note sends no key", [item("own", null, "  slower turn at the end "), Object.keys(item("own", null, "   "))], [
  { clip: CLIP, characters: [{ characterId: ELENA, outfitId: null }], extra: "slower turn at the end" }, ["clip", "characters"],
]);
check("B a one-character workflow gets the id alone; a workflow without a clip input is not offered", [
  M.runItemOf({ clip: "v", people: null, character: "who", note: "notes" }, { clip: CLIP, characterId: ELENA, mode: "auto", outfitId: WHITE, note: "x" }),
  M.copyInputsOf([{ key: "who", type: "character" }]),
  M.copyInputsOf([{ key: "v", type: "video" }, { key: "who", type: "character" }, { key: "notes", type: "text", widget: "notes" }]),
], [{ v: CLIP, who: ELENA, notes: "x" }, null, { clip: "v", people: null, character: "who", note: "notes" }]);

// ── C ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("C builtin:video as the copy route reads it");
check("C the clip cap: 14 s (CLIP_MAX_SECONDS)", capOf(VIDEO as never, "clip"), 14);
check("C the paid steps' names: Gemini 3.8 Flash ×2, Wan 3.0 Prime billed by the clip's seconds", lineStepsOf(VIDEO as never), [
  { key: "analysis", kind: "llm", name: "Gemini 3.8 Flash" }, { key: "bodies", kind: "llm", name: "Gemini 3.8 Flash" }, { key: "video", kind: "model", name: "Wan 3.0 Prime", bySeconds: true },
]);
check("C the settings words, the batch's concurrency", [settingsWords({ resolution: "480p", audio: true }), settingsWords({ resolution: "720p", audio: false }), settingsWords({}), COPY_CONCURRENCY], ["480p · sound on", "720p · sound off", "", 8]);

// ── D ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("D the price from a dry-run answer");
// ONE run's estimate as the dry run words it (the stand-in 14 s clip, one Gemini call, the free script steps)
const DRY: import("@/components/trending/copy/copyModel").DryPrice = {
  steps: [
    { key: "analysis", kind: "llm", usd: 0.01, paidBy: "app", text: "≈ $0.01" },
    { key: "video", kind: "model", usd: 0.8568, paidBy: "key", text: "480P · $0.0612 /s × 14 s ≈ $0.86 · your key" },
    { key: "prompt", kind: "script", usd: 0, paidBy: "none", text: "free" },
  ],
  names: [{ key: "analysis", kind: "llm", name: "Gemini 3.8 Flash" }, { key: "video", kind: "model", name: "Wan 3.0 Prime", bySeconds: true }],
  capSeconds: 14,
};
const p3 = M.priceOf(DRY, [12, 15, 11]);
check("D three reels (12 s, 15 s → 14 s, 11 s = 37 s): CHANGES §4's lines, each rounded, the total their sum", [p3.lines.map((l) => [l.label, l.amount, l.paidBy]), p3.totalText, p3.seconds, p3.secondsSum], [
  [["Wan 3.0 Prime · 37 s × $0.0612", "$2.26", "key"], ["Gemini 3.8 Flash · 3 × prompt enhance", "$0.03", "app"]], "≈ $2.29", [12, 14, 11], 37,
]);
const p1 = M.priceOf(DRY, [15]);
check("D one reel of 0:15 → priced on 14 s: \"Gemini 3.8 Flash · prompt enhance\", Queue · ≈ $0.87", [p1.lines.map((l) => [l.label, l.amount]), M.queueLabel(true, 1, p1.total)], [
  [["Wan 3.0 Prime · 14 s × $0.0612", "$0.86"], ["Gemini 3.8 Flash · prompt enhance", "$0.01"]], "Queue · ≈ $0.87",
]);
check("D the phone's one line; Queue 3", [M.phoneLine(p3), M.queueLabel(false, 3, p3.total)], ["Wan 3.0 Prime $2.26 · Gemini 3.8 Flash $0.03", "Queue 3 · ≈ $2.29"]);
check("D no dry run yet / no reel → no lines, no total (a zero price is never displayed); Queue alone", [M.priceOf(null, [12]).lines, M.priceOf(DRY, []).totalText, M.queueLabel(false, 0, 0), M.queueLabel(true, 1, 0)], [[], "", "Queue", "Queue"]);
check("D money never reads $0.00", [M.money(0), M.money(-1), M.money(NaN), M.approx(0), M.money(0.004), M.money(2.286)], [null, null, null, null, null, "$2.29"]);

// ── E ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("E over the balance: Queue the first N");
check("E within the balance → not over, every reel fits", M.overOf(p3, 16.34), { over: false, fit: 3 });
check("E the key's part ($2.26) over $1.50 → refused; $0.73 + $0.86 = $1.59 > $1.50 → the first 1 fits", M.overOf(p3, 1.5), { over: true, fit: 1 });
check("E over $1.60 → the first 2 fit ($0.73 + $0.86 on the key; the app-billed Gemini is not on the key)", M.overOf(p3, 1.6), { over: true, fit: 2 });
check("E no balance known → never refused", M.overOf(p3, null), { over: false, fit: 3 });

// ── F ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("F the states");
check("F the footer's state in order: queued > nothing > refused > waiting > ready", [
  M.footerOf({ queued: true, n: 3, over: true, waiting: 2 }), M.footerOf({ queued: false, n: 0, over: false, waiting: 0 }), M.footerOf({ queued: false, n: 3, over: true, waiting: 2 }),
  M.footerOf({ queued: false, n: 3, over: false, waiting: 2 }), M.footerOf({ queued: false, n: 3, over: false, waiting: 0 }),
], ["queued", "nothing", "refused", "waiting", "ready"]);
check("F the hint names the picks still waiting", [M.hintOf("waiting", 2), M.hintOf("ready", 0)], [C.waiting(2), C.hint]);
const picked = { kind: "picked" as const, pickId: "p", outfit: { id: WHITE, name: "White tee + denim shorts", url: "u" }, reason: "Beach at golden hour — light, casual.", frames: [] };
check("F Queue waits for every Auto pick (a failed pick holds its reel) and for a Pick… with no outfit", M.waitingOf([
  { mode: "auto", pick: picked }, { mode: "auto", pick: { kind: "reading" } }, { mode: "auto", pick: { kind: "failed", reason: "x" } }, { mode: "auto", pick: null },
  { mode: "pick", pick: null, byHand: null }, { mode: "pick", pick: null, byHand: BLACK }, { mode: "own", pick: null }, { mode: "none", pick: null },
]), 4);
check("F the outfit block: reading, picked, failed, by hand, own, none", [
  M.outfitWords("auto", { kind: "reading" }, null), M.outfitWords("auto", picked, null), M.outfitWords("auto", { kind: "failed", reason: "x" }, null),
  M.outfitWords("pick", null, { name: "Black slip dress" }), M.outfitWords("own", null, null).line, M.outfitWords("none", null, null).head,
], [
  { head: "Haiku 5.5 is reading 6 frames", line: "Matching the reel to her wardrobe.", muted: true },
  { head: "Auto · White tee + denim shorts", line: "Beach at golden hour — light, casual.", muted: false },
  { head: "Auto", line: "Couldn't pick an outfit.", muted: true },
  { head: "Picked · Black slip dress", line: "Chosen by hand in the Library.", muted: true },
  "She keeps the clothes from the reel.", "No outfit",
]);

// ── G ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("G the copy-run body");
const body = (over: Record<string, unknown> = {}) => ({
  workflow: { id: "system/video-wan-3.0" },
  character: { id: ELENA.toUpperCase() },
  items: [
    { reel_id: REEL, outfit: { mode: "auto", outfit_id: WHITE, pick_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }, note: "  slower \n turn " },
    { reel_id: "-1004285810078:3096", outfit: { mode: "own" } },
  ],
  ...over,
});
check("G copy-request.json's shape → the request (system/video-wan-3.0 = builtin:video, ids lowered, the note on one line)", readCopyReq(body()), {
  ok: true,
  req: {
    workflow: "builtin:video", presetId: null, characterId: ELENA,
    items: [
      { reel_id: REEL, mode: "auto", outfit_id: WHITE, pick_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", note: "slower turn" },
      { reel_id: "-1004285810078:3096", mode: "own", outfit_id: null, pick_id: null, note: "" },
    ],
    dryRun: false, id: null,
  },
});
check("G the workflow refs", [workflowRefOf(undefined), workflowRefOf("builtin:video"), workflowRefOf(BATCH.toUpperCase()), workflowRefOf("../x"), workflowRefOf(3)], ["builtin:video", "builtin:video", BATCH, null, null]);
check("G a dry run needs no items", readCopyReq({ character: { id: ELENA }, dryRun: true }).ok, true);
const err = (v: unknown) => {
  const r = readCopyReq(v);
  return r.ok ? null : r.error;
};
check("G every refusal in words", [
  err(null), err(body({ workflow: { id: "nope!" } })), err(body({ character: { id: "elena" } })), err(body({ items: [] })),
  err(body({ items: [{ reel_id: "x y" }] })), err(body({ items: [{ reel_id: REEL, outfit: { mode: "naked" } }] })),
  err(body({ items: [{ reel_id: REEL, outfit: { mode: "auto" } }] })), err(body({ items: [{ reel_id: REEL, outfit: { mode: "pick" } }] })),
  err(body({ items: [{ reel_id: REEL, outfit: { mode: "own" }, note: "x".repeat(1001) }] })),
  err(body({ items: [{ reel_id: REEL, outfit: { mode: "own" } }, { reel_id: REEL, outfit: { mode: "none" } }] })),
  err(body({ items: Array.from({ length: 51 }, (_, i) => ({ reel_id: `-1:${i}`, outfit: { mode: "own" } })) })),
], [
  "Send the copy as { workflow, character, items }.", "workflow.id is builtin:video or one of your workflows' ids.", "character.id is one of your characters' ids.",
  "Nothing to queue: items is empty.", "items[0].reel_id is a feed item's id.", "items[0].outfit.mode is auto, pick, own or none.",
  "items[0]: the outfit pick has not landed — pick one first.", "items[0]: no outfit picked — pick one first.", "items[0].note is at most 1000 characters.",
  "A reel is listed twice.", "At most 50 reels per queue.",
]);

// ── H ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("H the settle flip");
check("H a run's terminal status → the row's (cancelled never makes the reel; live = not settled)", ["done", "failed", "cancelled", "running", "queued", "waiting"].map(M.settledStatusOf), ["done", "failed", "failed", null, null, null]);
type Call = { table: string; op: string; args: unknown[] };
function fakeAdmin(rows: unknown[], calls: Call[]): SupabaseClient {
  const chain = (table: string, op: string) => {
    const q: Record<string, unknown> = {};
    const rec = (name: string) => (...args: unknown[]) => {
      calls.push({ table, op: name, args });
      return q;
    };
    for (const n of ["update", "select", "eq", "in", "gte", "gt", "limit", "order"]) q[n] = rec(n);
    q.then = (res: (v: unknown) => void) => res({ data: rows, error: null });
    calls.push({ table, op, args: [] });
    return q;
  };
  return { from: (t: string) => chain(t, "from") } as unknown as SupabaseClient;
}
{
  const calls: Call[] = [];
  await settleTrendingCopy(fakeAdmin([], calls), { id: RUN, user_id: "u", params: { note: "Something else" } }, "done");
  await settleTrendingCopy(fakeAdmin([], calls), { id: RUN, user_id: "u", params: {} }, "failed");
  await settleTrendingCopy(fakeAdmin([], calls), { id: RUN, user_id: "u", params: { note: M.COPY_RUN_NOTE } }, "running");
  check("H the guard: a run without the copy note, or not terminal, never reaches the table (0 queries)", calls.length, 0);
}
{
  const calls: Call[] = [];
  await settleTrendingCopy(fakeAdmin([{ item_id: REEL, character_id: ELENA, user_id: "u" }], calls), { id: RUN, user_id: "u", params: { note: M.COPY_RUN_NOTE } }, "cancelled");
  const upd = calls.find((c) => c.op === "update")?.args[0] as { status: string; settled_at: string } | undefined;
  check("H a cancelled copy → failed, on its run, only while queued (one update, no mark)", [
    calls.filter((c) => c.op === "from").map((c) => c.table), upd?.status, typeof upd?.settled_at, calls.filter((c) => c.op === "eq").map((c) => c.args),
  ], [["trending_copies"], "failed", "string", [["run_id", RUN], ["status", "queued"]]]);
}
{
  const calls: Call[] = [];
  await settleTrendingCopy(fakeAdmin([], calls), { id: RUN, user_id: "u", params: { note: M.COPY_RUN_NOTE } }, "done");
  check("H done with no queued row left (already settled) → the update alone, no Done mark", [calls.filter((c) => c.op === "from").map((c) => c.table), (calls.find((c) => c.op === "update")?.args[0] as { status: string }).status], [["trending_copies"], "done"]);
}

// ── I ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("I the copies field");
const rows = [
  { item_id: REEL, character_id: ELENA, run_id: "r1", batch_id: BATCH, status: "failed", created_at: "2026-10-14T10:00:00Z" },
  { item_id: REEL, character_id: ELENA, run_id: RUN, batch_id: BATCH, status: "queued", created_at: "2026-10-14T11:00:00Z" },
  { item_id: REEL, character_id: VALE, run_id: "d07e0000-0000-4000-8000-000000000003", batch_id: null, status: "done", created_at: "2026-10-14T09:00:00Z" },
  { item_id: "-1:2", character_id: ELENA, run_id: "r4", batch_id: null, status: "weird", created_at: "2026-10-14T09:00:00Z" },
];
const by = M.copiesByItem(rows);
check("I per item, newest first, the shape of the contract; an unknown status is dropped", [by.get(REEL), by.has("-1:2")], [[
  { character_id: ELENA, run_id: RUN, batch_id: BATCH, status: "queued" },
  { character_id: ELENA, run_id: "r1", batch_id: BATCH, status: "failed" },
  { character_id: VALE, run_id: "d07e0000-0000-4000-8000-000000000003", batch_id: null, status: "done" },
], false]);
{
  const calls: Call[] = [];
  const out = await withCopies("u", [{ id: REEL }, { id: "-9:9" }], fakeAdmin(rows.slice(0, 3), calls));
  check("I withCopies: one read on the user's rows for the page's items, the field only where there are copies", [out[0].copies?.length, "copies" in out[1], calls.filter((c) => c.op === "eq").map((c) => c.args), calls.find((c) => c.op === "in")?.args], [3, false, [["user_id", "u"]], ["item_id", [REEL, "-9:9"]]]);
  const broken = { from: () => { throw new Error("relation \"trending_copies\" does not exist"); } } as unknown as SupabaseClient;
  const warn = console.warn;
  console.warn = () => {};
  const same = await withCopies("u", [{ id: REEL }], broken);
  console.warn = warn;
  check("I a failed read leaves the field off (the page never breaks on it); no items → no read", [same, await withCopies("u", [], broken)], [[{ id: REEL }], []]);
}
const copies = by.get(REEL)!;
check("I the state per character: queued wins (the batch's short id), done (its run), a done mark alone (no run), none", [
  M.copyStateOf(copies, [], ELENA), M.copyStateOf(copies, [], VALE), M.copyStateOf([], [ELENA], ELENA), M.copyStateOf(undefined, [], ELENA), M.copyStateOf(copies, [], null),
], [{ kind: "queued", run: "a41c" }, { kind: "done", run: "d07e" }, { kind: "done", run: null }, { kind: "none" }, { kind: "none" }]);
check("I failed shows only when nothing newer made it", M.copyStateOf([{ character_id: ELENA, run_id: "r1", batch_id: BATCH, status: "failed" }], [], ELENA), { kind: "failed", run: "a41c" });
check("I Details' Status words", [
  M.statusWords({ kind: "none" }, "Elena/Valentine"), M.statusWords({ kind: "queued", run: "a41c" }, "Elena/Valentine"), M.statusWords({ kind: "done", run: null }, "Elena/Valentine"),
  M.statusWords({ kind: "failed", run: "a41c" }, null), M.statusWords({ kind: "none" }, null),
], ["not made yet for Elena/Valentine", "queued · run a41c", "done for Elena/Valentine", "failed · run a41c", "not made yet"]);
check("I the run's note (History; the settle's guard)", M.COPY_RUN_NOTE, "Copied from Trending");

// ── J ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("J the outfit pick's pure parts");
check("J the instruction (outfit-pick.json, verbatim), 6 frames, 24 pictures at most", [PICK_INSTRUCTION, PICK_FRAMES, PICK_MAX_PICTURES], [
  "Pick one outfit from the wardrobe that fits the setting of the reel. Say why in one line, naming the setting first.", 6, 24,
]);
const w = (id: string, name: string, folder: string, kind = "outfit") => ({ id, name, folder, kind, url: `https://storage.realstagram.ai/w/${id}.jpg` }) as unknown as WardrobeItem;
const LIB = [w("o1", "White tee", "Elena/Summer"), w("o2", "Slip dress", "elena"), w("o3", "Suit", "Valentine"), w("b1", "Beach", "Elena", "background")];
check("J the wardrobe: outfits under a folder named like the character (any level, any case, the first name), else all outfits", [
  wardrobeOf(LIB, "Elena/Valentine").map((x) => x.id), wardrobeOf(LIB, "Valentine").map((x) => x.id), wardrobeOf(LIB, "Mara").map((x) => x.id),
], [["o1", "o2"], ["o3"], ["o1", "o2", "o3"]]);
const ward = wardrobeOf(LIB, "Elena");
check("J Try again: the outfits already offered left out; none left → the whole wardrobe again (start over)", [
  candidatesOf(ward, ["O1"]), candidatesOf(ward, ["o1", "o2"]).list.map((x) => x.id), candidatesOf(ward, ["o1", "o2"]).startedOver, candidatesOf(ward, []).startedOver,
].map((x) => (Array.isArray(x) || typeof x === "boolean" ? x : { list: x.list.map((y) => y.id), startedOver: x.startedOver })), [
  { list: ["o2"], startedOver: false }, ["o1", "o2"], true, false,
]);
check("J the reason: one line, ≤ 200 characters, a full stop", [cleanReason("Beach at golden hour —\n light,  casual"), cleanReason("Gym. Sporty!"), cleanReason("x".repeat(300)).length, cleanReason("")], [
  "Beach at golden hour — light, casual.", "Gym. Sporty!", 201, "",
]);

// ── K ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("K Costs: the picks' ledger rows");
const ledger = pickRowsOf(
  [
    { id: "p1", created_at: "2026-10-14T10:00:00Z", cost_usd: "0.0021", character_id: ELENA },
    { id: "p2", created_at: "2026-10-14T10:05:00Z", cost_usd: 0, character_id: ELENA },
    { id: "p3", created_at: "2026-10-14T10:06:00Z", cost_usd: null, character_id: null },
  ],
  new Map([[ELENA, { name: "Elena/Valentine", avatar: null }]]),
);
check("K one row per paid pick, billed by the app, under one named line; a free / unknown pick has no row", [OUTFIT_PICKS_LINE, ledger.map((r) => [r.id, r.appUsd, r.keyUsd, r.workflow, r.character, r.video])], [
  "Outfit picks · Claude Haiku 5.5", [["p1", 0.0021, 0, "Outfit picks · Claude Haiku 5.5", "Elena/Valentine", false]],
]);

// ── L ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("L Details' rows and the lengths");
check("L clocks, the trimmed length, the words", [M.clock(15), M.clock(65), M.lengthOf(15, 14), M.lengthOf(14, 14), M.lengthOf(14.04, 14), M.lengthWords(37), M.lengthWords(64), M.sentSeconds(15.4, 14), M.sentSeconds(9.6, null)], [
  "0:15", "1:05", "0:15 → 0:14", "0:14", "0:14", "37 s", "1 min 4 s", 14, 10,
]);
check("L Posted, the phone's short name", [M.postedOf("2026-10-12T08:00:00Z"), M.postedOf("nope"), M.shortName("Elena/Valentine"), M.shortName("Mara")], ["12 Oct", "", "Elena", "Mara"]);
check("L the rows in §5's order (the page's own kept, the missing added, the page's others after; Status replaced)", M.detailRowsOf(
  [{ label: "Views", value: "1.2M" }, { label: "Platform", value: "Instagram" }, { label: "Region", value: "US" }, { label: "Status", value: "todo" }],
  { seconds: 15, addedBy: "Telegram", posted: "12 Oct", status: "queued · run a41c" },
).map((r) => `${r.label}=${r.value}`), ["Platform=Instagram", "Region=US", "Length=0:15", "Added by=Telegram", "Posted=12 Oct", "Status=queued · run a41c", "Views=1.2M"]);

// ── Z ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("Z no host names, no $0.00");
const words = JSON.stringify(C) + [C.titleSet(2), C.copies(2, "1 s"), C.over("$1.00"), C.toast(2)].join(" ") + JSON.stringify(p3) + JSON.stringify(p1);
check("Z no host name in any word of the sheet", /atlas|openrouter|runpod/i.test(words), false);
check("Z no \"$0.00\" anywhere", words.includes("$0.00"), false);

console.log(`\n${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
