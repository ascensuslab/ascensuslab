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
//   M  slice H4: a 300-outfit wardrobe's request has no enum (the 281-outfit "Schema is too complex" 400) and no wardrobe
//      picture (the addendum: `id · description` lines — the description / labels / name fallback), the 600 cap, the id checked in code + ONE correction retry (a stand-in client), the failure words per cause and the row a
//      failure writes (a fake admin), the client's words (the route's own; no words → Couldn't reach the server), the kept
//      inputs' save / restore / clear rules, the collapse glyph's aria + the phone's Collapse
//   N  H4: the For row always renders — the default rule (mapped → picked → the Character filter → last used → first),
//      the picker's markup (desktop + phone), the mapped row unchanged, the Status words for the chosen character
//   DM slice ST1 (2026-10-17, round 10 §8 — it replaced M1's popover): the lightbox's `Do manually in the Studio` row
//      (under Copy this reel…, above Download original — desktop rail and the phone's details sheet), its hover hint, its
//      address /studio?mode=video&reel=<id>&for=<character> (a carousel post → mode=carousel&photo=trending:<id>); no popover
//   R10 §11.1: the 14 s cap in every Copy price (the lightbox, the sheets, the set bar's fallback): a 0:15 reel ≈ $0.87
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
const { wardrobeOf, candidatesOf, cleanReason, PICK_INSTRUCTION, PICK_FRAMES, PICK_MAX_NAMES } = await import("@/lib/trending/outfitPick");
const { pickRowsOf, OUTFIT_PICKS_LINE } = await import("@/components/costs/costsModel");
import type { SupabaseClient } from "@supabase/supabase-js";
import type AnthropicT from "@anthropic-ai/sdk";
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
check("C the paid steps' names: Gemini 3.8 Flash ×1 (V1: one call), Wan 3.0 Prime billed by the clip's seconds", lineStepsOf(VIDEO as never), [
  { key: "analysis", kind: "llm", name: "Gemini 3.8 Flash" }, { key: "video", kind: "model", name: "Wan 3.0 Prime", bySeconds: true },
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
  { head: "Auto", line: "x", muted: true },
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
check("I the state per character: queued wins (the batch's short id), a settled copy = copied (its run — NOT done), a done mark alone = done (no run), none", [
  M.copyStateOf(copies, [], ELENA), M.copyStateOf(copies, [], VALE), M.copyStateOf([], [ELENA], ELENA), M.copyStateOf(undefined, [], ELENA), M.copyStateOf(copies, [], null),
], [{ kind: "queued", run: "a41c" }, { kind: "copied", run: "d07e" }, { kind: "done", run: null }, { kind: "none" }, { kind: "none" }]);
check("I Daniel's rule (Done only by hand): a MARK beats a settled copy (done); the copy alone stays copied; copied beats failed", [
  M.copyStateOf(copies, [VALE], VALE), M.copyStateOf([{ character_id: ELENA, run_id: "r2", batch_id: null, status: "done" }, { character_id: ELENA, run_id: "r1", batch_id: BATCH, status: "failed" }], [], ELENA).kind,
  M.statusWords({ kind: "copied", run: "a41c" }, "Elena/Valentine"), M.statusWords({ kind: "copied", run: "a41c" }, null),
], [{ kind: "done", run: null }, "copied", "copied · run a41c", "copied · run a41c"]);
check("I the lightbox's Status row reads the copied words (TrendingMaking: copyStateOf → statusWords → detailRowsOf)", M.detailRowsOf([{ label: "Status", value: "todo" }], { seconds: 0, addedBy: "", posted: "", status: M.statusWords(M.copyStateOf(copies, [], VALE), "Valentine") }).find((r) => r.label === "Status")?.value, "copied · run d07e");
check("I failed shows only when nothing newer made it", M.copyStateOf([{ character_id: ELENA, run_id: "r1", batch_id: BATCH, status: "failed" }], [], ELENA), { kind: "failed", run: "a41c" });
check("I Details' Status words", [
  M.statusWords({ kind: "none" }, "Elena/Valentine"), M.statusWords({ kind: "queued", run: "a41c" }, "Elena/Valentine"), M.statusWords({ kind: "done", run: null }, "Elena/Valentine"),
  M.statusWords({ kind: "failed", run: "a41c" }, null), M.statusWords({ kind: "none" }, null),
], ["not made yet for Elena/Valentine", "queued · run a41c", "done for Elena/Valentine", "failed · run a41c", "not made yet"]);
check("I the run's note (History; the settle's guard)", M.COPY_RUN_NOTE, "Copied from Trending");

// ── J ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("J the outfit pick's pure parts");
check("J the instruction (outfit-pick.json, verbatim), 6 frames, 600 outfits offered at most (H4: no wardrobe pictures)", [PICK_INSTRUCTION, PICK_FRAMES, PICK_MAX_NAMES], [
  "Pick one outfit from the wardrobe that fits the setting of the reel. Say why in one line of at most 25 words, naming the setting first.", 6, 600,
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
check("J the reason: one line, ≤ 200 characters, a full stop; over the cap it is cut at a sentence, else a word, with an ellipsis (H4 review)", [cleanReason("Beach at golden hour —\n light,  casual"), cleanReason("Gym. Sporty!"), cleanReason("x".repeat(300)), cleanReason(""), cleanReason("Evening patio walk with string lights: a relaxed grey sweat short set suits a casual stroll better than dressier options. So the outfit is a comfortable, breathable pick for the warm evening, and the colour keeps it low-key"), cleanReason(("word ".repeat(60)).trim())], [
  "Beach at golden hour — light, casual.", "Gym. Sporty!", "x".repeat(199) + "…", "", "Evening patio walk with string lights: a relaxed grey sweat short set suits a casual stroll better than dressier options.", "word ".repeat(40).trim() + "…",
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

// ── M ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("M H4: the big wardrobe (no enum), the id checked + one retry, the failure words and rows, the kept inputs, Collapse");
{
  const OP = await import("@/lib/trending/outfitPick");
  const D = await import("@/components/trending/copy/useCopyData");
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const { usageCostUsd: usageCost } = await import("@/lib/haiku/cost");
  const { createElement: h } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { default: CopySheet } = await import("@/components/trending/copy/CopySheet");
  const big = Array.from({ length: 300 }, (_, i) => w(`0000${String(i).padStart(4, "0")}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`, `Outfit ${i}`, "Elena"));
  const FR = ["https://storage.realstagram.ai/f0.jpg", "https://storage.realstagram.ai/f1.jpg"];
  const content = OP.pickContentOf(FR, "@lena.moves", OP.offeredOf(big));
  const req = OP.pickRequestOf([{ role: "user", content }]);
  const reqJson = JSON.stringify(req);
  check("M a 300-outfit wardrobe builds a request with NO enum (the 281-outfit 400 'Schema is too complex'); outfit_id a plain string", [
    reqJson.includes('"enum"'), (req.output_config as unknown as { format: { schema: typeof OP.PICK_SCHEMA } }).format.schema.properties.outfit_id, OP.PICK_SCHEMA.required, req.max_tokens, req.thinking,
  ], [false, { type: "string" }, ["outfit_id", "reason"], 300, { type: "disabled" }]);
  const texts = content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text);
  const imgUrls = content.filter((b) => b.type === "image").map((b) => ((b as { source: { url: string } }).source.url));
  const wardLines = (texts.find((t) => t.startsWith("The wardrobe")) ?? "").split("\n").slice(1);
  check("M the request carries NO wardrobe picture (the 6 frames are the only images); every candidate one `id · line`", [imgUrls, wardLines.length, wardLines[0], big.every((x) => reqJson.includes(x.id)), reqJson.includes("/w/")], [FR, 300, `${big[0]!.id} · Outfit 0`, true, false]);
  const huge = Array.from({ length: 720 }, (_, i) => ({ id: `id-${i}` }));
  check("M the list is capped at 600 (the first of the wardrobe's order — the character's folder when it has one)", [OP.PICK_MAX_NAMES, OP.offeredOf(huge).length, OP.offeredOf(huge)[599]!.id, OP.offeredOf(big).length], [600, 600, "id-599", 300]);
  const WD = await import("@/lib/wardrobeDescribe");
  const LAB = { name: "white-crop-sweat-biker", garments: ["white cropped crewneck sweatshirt with small logo", "black high-waisted seamless biker shorts"], vibe: "cozy loungewear", settings: ["home", "street day", "gym"], colors: ["white", "black"] };
  const lined = [
    { ...w("d1", "_ (86).jpeg", "Elena"), description: "white ribbed tee, light denim shorts, white sneakers" },
    { ...w("d2", "_ (87).jpeg", "Elena"), labels: LAB },
    { ...w("d3", "_ (88).jpeg", "Elena"), labels: { name: "red-slip-dress" } },
    w("d4", "_ (89).jpeg", "Elena"),
  ] as WardrobeItem[];
  const linesOf = (OP.pickContentOf(FR, "@x", lined).find((b) => b.type === "text" && (b as { text: string }).text.startsWith("The wardrobe")) as { text: string }).text.split("\n").slice(1);
  check("M the candidate line: the description, else the line its labels give, else labels.name humanized, else the file name", linesOf, [
    "d1 · white ribbed tee, light denim shorts, white sneakers",
    "d2 · white cropped crewneck sweatshirt with small logo, black high-waisted seamless biker shorts · cozy loungewear",
    "d3 · red slip dress",
    "d4 · _ (89).jpeg",
  ]);
  check("M the sheet's outfit name: the description cut at 60 (…), else labels.name humanized, else the file name", [
    WD.displayNameOf(lined[0]!), WD.displayNameOf({ name: "x.jpg", description: "a".repeat(80) }), WD.displayNameOf({ name: "x.jpg", labels: { name: "grey-hoodie-set" } }), WD.displayNameOf({ name: "_ (86).jpeg" }), WD.displayNameOf({ name: null }),
  ], ["white ribbed tee, light denim shorts, white sneakers", `${"a".repeat(59)}…`, "grey hoodie set", "_ (86).jpeg", "Outfit"]);
  check("M the id checked in code: case-insensitive, trimmed; an unknown / missing id → none", [
    OP.pickedOf({ outfit_id: big[7]!.id.toUpperCase() }, big)?.id, OP.pickedOf({ outfit_id: ` ${big[8]!.id} ` }, big)?.id, OP.pickedOf({ outfit_id: "nope" }, big), OP.pickedOf({}, big), OP.pickedOf(null, big),
  ], [big[7]!.id, big[8]!.id, undefined, undefined, undefined]);

  // askForPick with a stand-in client
  const U = (i: number, o: number) => ({ input_tokens: i, output_tokens: o, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 });
  const msg = (text: string, usage = U(1000, 40), stop = "end_turn") => ({ content: [{ type: "text", text, citations: null }], usage, stop_reason: stop }) as never;
  const script = (answers: unknown[]) => {
    const seen: AnthropicT.MessageCreateParamsNonStreaming[] = [];
    const create = async (p: AnthropicT.MessageCreateParamsNonStreaming) => {
      seen.push(JSON.parse(JSON.stringify(p)));
      const a = answers.shift();
      if (a instanceof Error) throw a;
      return a as never;
    };
    return { create, seen };
  };
  const good = JSON.stringify({ outfit_id: big[3]!.id, reason: "Night street, a casual walk: the grey hoodie keeps it easy" });
  const s1 = script([msg(good)]);
  const a1 = await OP.askForPick(s1.create, content, big);
  check("M a good id on the first call → picked, one call, the reason cleaned", [a1.cause, a1.cause === "picked" ? [a1.outfit.id, a1.reason] : null, a1.calls, s1.seen.length], ["picked", [big[3]!.id, "Night street, a casual walk: the grey hoodie keeps it easy."], 1, 1]);
  const s2 = script([msg(JSON.stringify({ outfit_id: "made-up", reason: "x" }), U(1000, 30)), msg(good, U(1200, 40))]);
  const a2 = await OP.askForPick(s2.create, content, big);
  const second = s2.seen[1]!.messages;
  check("M an id not in the list → ONE retry with the correction turn, then picked; the two calls' usage summed (each priced)", [
    a2.cause, a2.calls, second.length, second[1]!.role, second[2]!.content, OP.PICK_CORRECTION, a2.usage?.input_tokens, a2.usage?.output_tokens, usageCost(a2.usage) === usageCost(U(1000, 30)) + usageCost(U(1200, 40)),
  ], ["picked", 2, 3, "assistant", "That id is not in the wardrobe — answer with one of the ids listed.", "That id is not in the wardrobe — answer with one of the ids listed.", 2200, 70, true]);
  const s3 = script([msg(JSON.stringify({ outfit_id: "made-up", reason: "x" })), msg("not json")]);
  const a3 = await OP.askForPick(s3.create, content, big);
  check("M unknown twice → none after 2 calls (never a third); the usage kept for the row", [a3.cause, a3.calls, s3.seen.length, (a3.usage?.iterations ?? []).length], ["none", 2, 2, 2]);
  const s4 = script([msg("", U(900, 1), "refusal")]);
  const a4 = await OP.askForPick(s4.create, content, big);
  check("M a refusal → none, no retry", [a4.cause, a4.calls], ["none", 1]);
  const apiErr = new Anthropic.BadRequestError(400, { type: "error", error: { type: "invalid_request_error", message: "Schema is too complex for compilation." } }, "Schema is too complex for compilation.", new Headers());
  const s5 = script([apiErr]);
  const a5 = await OP.askForPick(s5.create, content, big);
  check("M an API error → model, its status kept for the log, no usage (the row: {} and $0)", [a5.cause, a5.cause === "model" ? a5.status : null, a5.usage, a5.calls], ["model", 400, null, 0]);
  const s6 = script([msg(JSON.stringify({ outfit_id: "made-up", reason: "x" })), new Error("socket hang up")]);
  const a6 = await OP.askForPick(s6.create, content, big);
  check("M unknown, then the retry fails → model, the first call's usage kept (it cost)", [a6.cause, a6.calls, a6.usage?.input_tokens], ["model", 1, 1000]);

  // the words per cause (verbatim, brief §2)
  check("M the failure words per cause", [OP.pickWordsOf("none"), OP.pickWordsOf("model"), OP.pickWordsOf("frames"), OP.pickWordsOf("wardrobe"), C.pickUnreachable, C.pickServer], [
    "Haiku 5.5 didn't pick one — try again or pick by hand.", "The outfit pick failed (Haiku 5.5) — try again.", "The reel's frames couldn't be read — try again.",
    "No outfits in the Library yet — add some, or choose Own clothes.", "Couldn't reach the server — try again.", "The outfit pick failed — try again.",
  ]);
  check("M the sheet shows a failed pick's OWN words (the generic line only when it has none)", [
    M.outfitWords("auto", { kind: "failed", reason: C.pickNone }, null).line, M.outfitWords("auto", { kind: "failed", reason: "@lena.moves: fetch failed" }, null).line, M.outfitWords("auto", { kind: "failed", reason: " " }, null).line,
  ], [C.pickNone, "@lena.moves: fetch failed", "Couldn't pick an outfit."]);
  const routeErr = (msg: string, status: number, words: boolean) => Object.assign(new Error(msg), { status, words });
  check("M the client: the route's words kept (the cap's 429, a 404, a copy's 502); no words (network / non-JSON) → Couldn't reach the server", [
    D.pickFailureWords(routeErr("Today's budget of $2.00 is used up.", 429, true)), D.pickFailureWords(routeErr("This reel is gone from the feed (or it is not a reel).", 404, true)),
    D.pickFailureWords(routeErr("HTTP 502", 502, false)), D.pickFailureWords(new TypeError("Failed to fetch")),
  ], ["Today's budget of $2.00 is used up.", "This reel is gone from the feed (or it is not a reel).", C.pickUnreachable, C.pickUnreachable]);

  // a failure writes its row: the empty wardrobe against a fake admin
  type Op = { table: string; op: string; payload?: unknown };
  const ops: Op[] = [];
  const chain = (table: string): unknown => {
    const st: Op = { table, op: "select" };
    const answer = () => {
      if (st.op === "insert") {
        ops.push({ ...st });
        return { data: { id: "row-1" }, error: null };
      }
      if (table === "characters") return { data: { id: ELENA, name: "Elena" }, error: null };
      return { data: [], error: null };
    };
    const b: Record<string, unknown> = {};
    for (const m of ["eq", "gte", "gt", "order", "range", "limit", "contains", "overlaps", "in"]) b[m] = () => b;
    b.select = () => b;
    b.insert = (v: unknown) => ((st.op = "insert"), (st.payload = v), b);
    b.single = b.maybeSingle = () => Promise.resolve(answer());
    b.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(answer()).then(res, rej);
    return b;
  };
  const admin = { from: chain } as unknown as SupabaseClient;
  const quiet = console.error;
  const logged: string[] = [];
  console.error = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
  const ans = await OP.pickOutfit(admin, "u", { reelId: REEL, characterId: ELENA });
  console.error = quiet;
  const row = ops[0]?.payload as Record<string, unknown> | undefined;
  check("M no outfits → the words, a row (outfit_id null, the words as reason, usage {}, $0), one log line with the stage", [
    ans, ops.length, row && [row.outfit_id, row.reason, row.usage, row.cost_usd, row.item_id, row.character_id], logged.length, /· wardrobe:/.test(logged[0] ?? ""),
  ], [{ pick_id: "row-1", outfit_id: null, reason: C.pickNoOutfits }, 1, [null, C.pickNoOutfits, {}, 0, REEL, ELENA], 1, true]);

  // the kept inputs (collapse, don't close)
  const A = "-1:1", B = "-1:2", X = "-1:3";
  const inp = (o: Partial<typeof D.EMPTY_INPUTS>) => ({ ...D.EMPTY_INPUTS, ...o });
  check("M the store's keys: a set by its reels (any order), the lightbox's by the reel", [D.inputsKey("set", [B, A]), D.inputsKey("set", [A, B]), D.inputsKey("one", [A])], [`set:${A},${B}`, `set:${A},${B}`, `one:${A}`]);
  check("M nothing kept → null (the defaults)", D.loadInputs("set", [A]), null);
  D.saveInputs(D.inputsKey("set", [A, B]), inp({ charPicked: ELENA, outfitMode: "own", notes: { [A]: "slower", [B]: "smile" }, rowMode: { [B]: "none" } }));
  const back = D.loadInputs("set", [A, B]);
  check("M collapse + reopen (same set): everything as left", [back?.charPicked, back?.outfitMode, back?.notes, back?.rowMode], [ELENA, "own", { [A]: "slower", [B]: "smile" }, { [B]: "none" }]);
  D.saveInputs(D.inputsKey("set", [A, B]), inp({ charPicked: ELENA, outfitMode: "own", notes: { [A]: "slower", [B]: "smile" } }));
  const changed = D.loadInputs("set", [A, X]);
  check("M a set whose reels changed keeps the shared settings and the notes of the reels still in it", [changed?.charPicked, changed?.outfitMode, changed?.notes], [ELENA, "own", { [A]: "slower" }]);
  D.saveInputs(D.inputsKey("set", [A, X]), inp({ charPicked: ELENA }));
  check("M one set at a time: a new set key replaces the old", D.loadInputs("set", [B])?.notes, {});
  D.clearInputs("set");
  check("M Clear / leaving Select mode clears every set key", D.loadInputs("set", [A, X]), null);
  D.saveInputs(D.inputsKey("one", [A]), inp({ charPicked: ELENA, outfitMode: "none", notes: { [A]: "a's note" } }));
  D.saveInputs(D.inputsKey("one", [B]), inp({ charPicked: WHITE, outfitMode: "auto", notes: { [A]: "a's note", [B]: "b's note" } }));
  const onA = D.loadInputs("one", [A]);
  const onX = D.loadInputs("one", [X]);
  check("M the lightbox: moving keeps the shared settings (the newest), each reel brings its own note; a new reel no note", [onA?.charPicked, onA?.outfitMode, onA?.notes, onX?.charPicked, onX?.notes], [WHITE, "auto", { [A]: "a's note" }, WHITE, {}]);
  D.clearInputs({ key: D.inputsKey("one", [B]) });
  check("M after Queue: that key only (the other reel's note stays)", [D.loadInputs("one", [A])?.notes, D.loadInputs("one", [A])?.charPicked], [{ [A]: "a's note" }, ELENA]);
  D.clearInputs("one");
  check("M the lightbox closing clears every one key", D.loadInputs("one", [A]), null);

  // Collapse, don't close: the set sheet's glyph, the phone's word; the lightbox keeps Back to details
  const reels = [{ id: A, handle: "@a", seconds: 9, thumb: null }, { id: B, handle: "@b", seconds: 12, thumb: null }];
  const setHtml = renderToStaticMarkup(h(CopySheet, { mode: "set", reels, placement: "page", onClose: () => {} }));
  const oneHtml = renderToStaticMarkup(h(CopySheet, { mode: "one", reels: [reels[0]!], placement: "rail", onClose: () => {} }));
  const phoneHtml = renderToStaticMarkup(h(CopySheet, { mode: "set", reels, placement: "page", phone: true, onClose: () => {} }));
  const head = (html: string) => html.match(/<button type="button" class="cs-x"[^>]*>.*?<\/button>/)?.[0] ?? "";
  check("M the set sheet's × is the collapse glyph (two chevrons right, 14 px), aria Collapse, title 'Collapse — your settings stay'", [
    /aria-label="Collapse"/.test(head(setHtml)), /title="Collapse — your settings stay"/.test(head(setHtml)), /width="14" height="14"/.test(head(setHtml)), head(setHtml).includes('d="M6 6l6 6-6 6 M12 6l6 6-6 6"'), head(setHtml).includes("M6 6l12 12"),
  ], [true, true, true, true, false]);
  check("M the lightbox's sheet keeps Back to details; the phone reads Collapse (was Cancel), its scrim too", [
    /aria-label="Back to details"/.test(head(oneHtml)), /class="cancel"[^>]*>Collapse<\/button>/.test(phoneHtml), phoneHtml.includes(">Cancel<"), /class="cs-scrim" aria-label="Collapse"/.test(phoneHtml),
  ], [true, true, false, true]);
  D.saveInputs(D.inputsKey("set", [A, B]), inp({ notes: { [A]: "kept note" }, outfitMode: "own" }));
  const reopened = renderToStaticMarkup(h(CopySheet, { mode: "set", reels, placement: "page", onClose: () => {} }));
  check("M a sheet mounting on a kept set renders the kept note and mode", [reopened.includes('value="kept note"'), /data-mode="own"[^>]*>|aria-checked="true" class="on" data-mode="own"/.test(reopened)], [true, true]);
  D.clearInputs("set");
}

// ── N ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("N H4: the For row always renders (Daniel 23:48: \"I still don't see the Done mark\")");
{
  const { createElement: h } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { MakingFor } = await import("@/components/trending/copy/TrendingMaking");
  const ids = [ELENA, VALE];
  check("N the default: the mapped character (no picker); else picked → the page's Character filter → the last used → the first; only ours count", [
    M.forChoiceOf({ mapped: VALE, picked: ELENA, hint: ELENA, last: ELENA, ids }), M.forChoiceOf({ mapped: null, picked: VALE, hint: ELENA, last: ELENA, ids }),
    M.forChoiceOf({ mapped: null, picked: null, hint: VALE, last: ELENA, ids }), M.forChoiceOf({ mapped: null, picked: null, hint: null, last: VALE, ids }),
    M.forChoiceOf({ mapped: null, picked: "gone", hint: "gone", last: "gone", ids }), M.forChoiceOf({ mapped: "not-ours", picked: null, hint: null, last: null, ids }),
    M.forChoiceOf({ mapped: null, picked: null, hint: null, last: null, ids: [] }),
  ], [
    { id: VALE, mapped: true }, { id: VALE, mapped: false }, { id: VALE, mapped: false }, { id: VALE, mapped: false }, { id: ELENA, mapped: false }, { id: ELENA, mapped: false }, { id: null, mapped: false },
  ]);
  const chs = [{ id: ELENA, name: "Elena/Valentine", avatar: null }, { id: VALE, name: "Isabelle", avatar: null }];
  const mk = (o: Record<string, unknown>) => ({ ready: true, reel: null, caption: null, rows: [], forChar: chs[1], forMapped: false, forChoices: chs, onFor: () => {}, doneOn: false, retired: false, price: null, onDone: () => {}, onRetire: () => {}, ...o }) as never;
  const pickHtml = renderToStaticMarkup(h(MakingFor, { m: mk({}) }));
  check("N no mapped character → the row renders with a select of ours (the chosen one selected), Done + Retire beside it", [
    /data-for="pick"/.test(pickHtml), /<select aria-label="For which character" title="Done marks this reel for the chosen character"[^>]*data-for-pick/.test(pickHtml),
    [...pickHtml.matchAll(/<option value="([^"]+)"[^>]*>([^<]+)<\/option>/g)].map((x) => [x[1], x[2]]), /<option value="[^"]+" selected="">Isabelle/.test(pickHtml), /data-done[^>]*>Done</.test(pickHtml) || />Done<\/button>/.test(pickHtml), /Retire/.test(pickHtml), /class="n"/.test(pickHtml),
  ], [true, true, [[ELENA, "Elena/Valentine"], [VALE, "Isabelle"]], true, true, true, false]);
  const mapHtml = renderToStaticMarkup(h(MakingFor, { m: mk({ forMapped: true, doneOn: true }) }));
  check("N a mapped character → the row as before (the name, no picker); Done ✓ when its mark is set", [/data-for="mapped"/.test(mapHtml), /<span class="n">Isabelle<\/span>/.test(mapHtml), /<select/.test(mapHtml), /aria-pressed="true"[^>]*>Done ✓</.test(mapHtml)], [true, true, false, true]);
  const phoneHtml = renderToStaticMarkup(h(MakingFor, { m: mk({}), phone: true }));
  check("N the phone's details sheet: the picker too (For Name), no label", [/class="mk-pfor" data-for="pick"/.test(phoneHtml), />For Isabelle<\/option>/.test(phoneHtml), /class="lab"/.test(phoneHtml)], [true, true, false]);
  check("N no characters at all → no row (nothing to mark for)", renderToStaticMarkup(h(MakingFor, { m: mk({ forChar: null }) })), "");
  check("N the Status words follow the chosen character", [M.statusWords(M.copyStateOf([], [], VALE), "Isabelle"), M.statusWords(M.copyStateOf([], [VALE], VALE), "Isabelle")], ["not made yet for Isabelle", "done for Isabelle"]);
}

// ── S ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("S SD1: Video · Seedance 2.5 in the sheet's workflow menu, with its price line");
{
  const { BUILTINS: BB } = await import("@/lib/workflows/builtins");
  const { estimateRun } = await import("@/lib/workflows/estimate");
  const { registry } = await import("@/lib/workflows/nodes/index");
  const D = await import("@/components/trending/copy/useCopyData");
  const SD = BB.seedance;
  const card = (ref: string, d: { name: string; inputs: unknown[] }) => ({ ref, id: null, slug: null, name: d.name, version: 1, readOnly: true, description: null, inputs: d.inputs, steps: [], outputs: [] }) as never;
  const menu = D.choicesOf([card("builtin:video", BB.video), card("builtin:image", BB.image), card("builtin:upscale", BB.upscale), card("builtin:carousel", BB.carousel), card("builtin:seedance", SD)], [], []);
  check("S the menu: Video · Wan 3.0 first, then Video · Seedance 2.5 (a clip and a character) — Image / Upscale / Carousel not offered", menu.map((c) => [c.ref, c.name, c.sub]), [
    ["builtin:video", "Video · Wan 3.0", "480p · sound on"], ["builtin:seedance", "Video · Seedance 2.5", "720p"],
  ]);
  const keys = M.copyInputsOf(SD.inputs as never);
  check("S its inputs as the sheet fills them: the clip, the one-character list, the note → extra; the clip cap 30 s", [keys, capOf(SD as never, "clip")], [{ clip: "clip", people: "characters", character: null, note: "extra" }, 30]);
  const names = lineStepsOf(SD as never);
  check("S the paid steps' names: the nine Gemini calls by their models, Seedance 2.5 billed by the clip's seconds", names.map((n) => [n.key, n.name, !!n.bySeconds]), [
    ["describe", "Gemini 3.5 Flash", false], ["transcribeA", "Gemini 3.5 Flash", false], ["transcribeB", "Gemini 3.1 Pro Preview", false], ["transcribeTiebreak", "Gemini 2.5 Pro", false],
    ["observe", "Gemini 3.5 Flash", false], ["listen", "Gemini 3.5 Flash", false], ["brief", "Gemini 3.7 Flash", false], ["briefRepair", "Gemini 3.7 Flash", false],
    ["write", "Gemini 3.7 Flash", false], ["video", names.find((n) => n.key === "video")?.name ?? "?", true],
  ]);
  // the engine's own estimate of one run (the run route's dry run answers it), folded on an 11 s reel by the sheet
  const e = estimateRun(SD, { clip: "https://storage.realstagram.ai/estimate/stand-in.mp4", characters: [{ characterId: ELENA }], resolution: "720p" }, [], registry);
  const dry = { steps: e.steps.map((x) => ({ key: x.key, kind: x.kind, usd: x.usd, paidBy: x.paidBy, text: x.text })), names, capSeconds: 30 } as never;
  const p = M.priceOf(dry, [11]);
  const sd = p.lines.find((l) => /Seedance/.test(l.label));
  check("S an 11 s reel: the Seedance line is 11 s × $0.30 (≈ $3.31) on the key, the Gemini lines on the app, the total ≈ their sum", [
    sd?.label.replace(/^.* · /, ""), sd?.amount, sd?.paidBy, p.lines.filter((l) => l.paidBy === "app").length > 0, Math.abs(p.total - p.lines.reduce((x, l) => x + l.usd, 0)) < 0.011,
  ], ["11 s × $0.30", "$3.31", "key", true, true]);
}

// ── DM ───────────────────────────────────────────────────────────────────────────────────────────────────────────
section("DM slice ST1 (round 10 §8): Do manually in the Studio — the row, its hint, its address; no popover");
{
  const { readFileSync } = await import("node:fs");
  const { createElement: h } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const DM = await import("@/components/trending/copy/DoManually");
  const forEl = { id: ELENA, name: "Elena/Valentine" };
  const row = renderToStaticMarkup(h(DM.DoManuallyRow, { target: { kind: "reel", id: REEL }, forChar: forEl } as never));
  check("DM the desktop row: an outline link (dl ol) with the sliders glyph, \"Do manually in the Studio\", the hint under it", [
    /<a class="dl ol mk-man" data-do-manually="true" href="\/studio\?mode=video&amp;reel=-1004285810078%3A3095&amp;for=11111111-1111-4111-8111-111111111111">/.test(row),
    row.includes('<path d="M4 7h9 M17 7h3 M4 17h3 M11 17h9 M15 4.5v5 M9 14.5v5"></path>'), />Do manually in the Studio<\/a>/.test(row),
    row.includes('<span class="mk-man-hint">Opens the Studio with this clip, for Elena/Valentine. It asks nothing here, and nothing is spent until you press Run there.</span>'),
  ], [true, true, true, true]);
  check("DM the address: /studio?mode=video&reel={id}&for={character}; no For character → no `for` (the Studio opens her picker)", [
    DM.manualRowOf({ kind: "reel", id: REEL }, forEl).href, DM.manualRowOf({ kind: "reel", id: REEL }, null).href, DM.manualRowOf({ kind: "reel", id: REEL }, null).hint,
  ], [
    `/studio?mode=video&reel=${encodeURIComponent(REEL)}&for=${ELENA}`, `/studio?mode=video&reel=${encodeURIComponent(REEL)}`,
    "Opens the Studio with this clip. It asks nothing here, and nothing is spent until you press Run there.",
  ]);
  check("DM a trending carousel post → Carousel mode with its first photo (photo=trending:{id}); a reel → Video; a story / a still reel → nothing", [
    DM.manualTargetOf({ key: "-100:77#2", video: false }, null), DM.manualRowOf({ kind: "photo", id: "-100:77" }, forEl).href,
    DM.manualTargetOf({ key: REEL, video: true }, REEL), DM.manualTargetOf({ key: "story-1", video: false }, null), DM.manualTargetOf({ key: REEL, video: true }, null),
  ], [{ kind: "photo", id: "-100:77" }, `/studio?mode=carousel&photo=${encodeURIComponent("trending:-100:77")}&for=${ELENA}`, { kind: "reel", id: REEL }, null, null]);
  // PI1 (2026-10-28 — opus5-changes/2026-10-28-saved-pictures/BRIEF.md §E): Do manually opens the slide you look at
  check("DM PI1 a post's slide (`post`) → that picture (index 0-based), the first and a single photo too; a video slide → nothing; no `post` (a highlight's story) → as before", [
    DM.manualTargetOf({ key: "-100:77#2", video: false, post: { id: "-100:77", index: 2 } }, null), DM.manualTargetOf({ key: "-100:77", video: false, post: { id: "-100:77", index: 0 } }, null),
    DM.manualTargetOf({ key: "-100:77#1", video: true, post: { id: "-100:77", index: 1 } }, null), DM.manualTargetOf({ key: "hl-1#3", video: false }, null),
  ], [{ kind: "photo", id: "-100:77", index: 2 }, { kind: "photo", id: "-100:77", index: 0 }, null, { kind: "photo", id: "hl-1" }]);
  const SVx = await import("@/components/studio/studioView");
  const CVx = await import("@/components/studio/carouselView");
  const pr = DM.manualRowOf({ kind: "photo", id: "-100:77", index: 1 }, forEl);
  check("DM PI1 the address carries the picture, 1-based (photo=trending:<id>#2) — the Studio reads it back (media[1]); the hint names it", [
    pr.href, SVx.readStudioParams(pr.href.slice(pr.href.indexOf("?"))).photo, CVx.splitPick(SVx.readStudioParams(pr.href.slice(pr.href.indexOf("?"))).photo!.id), pr.hint,
    DM.manualRowOf({ kind: "photo", id: "-100:77", index: 0 }, null).href, DM.manualRowOf({ kind: "photo", id: "-100:77" }, null).href,
  ], [
    `/studio?mode=carousel&photo=${encodeURIComponent("trending:-100:77#2")}&for=${ELENA}`, { source: "trending", id: "-100:77#2" }, { id: "-100:77", n: 2 },
    "Opens the Studio with picture 2 of this post, for Elena/Valentine. It asks nothing here, and nothing is spent until you press Run there.",
    `/studio?mode=carousel&photo=${encodeURIComponent("trending:-100:77#1")}`, `/studio?mode=carousel&photo=${encodeURIComponent("trending:-100:77")}`,
  ]);
  const ph = renderToStaticMarkup(h(DM.DoManuallyPhone, { target: { kind: "reel", id: REEL }, forChar: forEl } as never));
  check("DM the phone's row: the sheet's 48 px outline (ol big), the same words and address", [/<a class="ol big mk-man"/.test(ph), />Do manually in the Studio<\/a>/.test(ph), ph.includes("/studio?mode=video&amp;reel=")], [true, true, true]);
  // the rows' place: under Copy this reel…, above Download original (desktop rail); above Download original (phone sheet)
  const lb = readFileSync("src/components/lightbox/Lightbox.tsx", "utf8");
  const plb = readFileSync("src/components/lightbox/PhoneLightbox.tsx", "utf8");
  const at = (src: string, needle: string) => src.indexOf(needle);
  const rowTag = "<DoManuallyRow target={manualTarget} forChar={making.forChar} />";
  check("DM the desktop rail: Copy this reel… → Do manually in the Studio → Download original", [at(lb, "<CopyButton m={making}") < at(lb, rowTag) && at(lb, rowTag) < at(lb, "{LB_COPY.download}")], [true]);
  check("DM the phone's details sheet: the row above Download original (a reel), and in a carousel post's sheet", [
    at(plb, "<DoManuallyPhone target={{ kind: \"reel\", id: mk.reel.id }}") > 0 && at(plb, "<DoManuallyPhone target={{ kind: \"reel\"") < at(plb, '<button type="button" className="dl ol" onClick={download}>'),
    plb.includes("{photoTarget && <DoManuallyPhone target={photoTarget}"),
  ], [true, true]);
  const dm = readFileSync("src/components/trending/copy/DoManually.tsx", "utf8").replace(/\/\/.*$/gm, "");
  check("DM the popover and the sheet are gone (Do manually asks nothing); the lightbox keys no longer wait for it", [/createPortal|SheetView|ManualPickView|aria-haspopup/.test(dm), lb.includes("data-mk-manual")], [false, false]);
  check("DM no host name in the row's words", /atlas|openrouter|runpod/i.test(row + ph), false);
}

// ── SV1 (2026-10-19): Save to… in the lightbox — Trending's rail and the Saved tab's ─────────────────────────────────
section("SV1 the lightbox's Save to… row (under Do manually), its line after a save, the Saved tab's In: · Move to… · Remove");
{
  const { readFileSync } = await import("node:fs");
  const { createElement: h } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const SR = await import("@/components/saved/SaveRows");
  const row = renderToStaticMarkup(h(SR.SaveToRow, { itemId: REEL, characterId: ELENA }));
  check("SV the desktop row: an outline button (dl ol) with the bookmark glyph, \"Save to…\", its tooltip; no line before a save; no price", [
    /^<button type="button" class="dl ol svd-save" title="Save this reel into one of your folders — a pointer, nothing is copied" data-save-to="true">/.test(row),
    row.includes('<path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"></path>'), />Save to…<\/button>$/.test(row), /data-saved-line/.test(row), /\$/.test(row),
  ], [true, true, true, false, false]);
  const ph = renderToStaticMarkup(h(SR.SaveToRow, { itemId: REEL, characterId: null, phone: true }));
  check("SV the phone's row: the sheet's 48 px outline (ol big)", [/^<button type="button" class="ol big svd-save" data-save-to="true">/.test(ph), />Save to…<\/button>$/.test(ph)], [true, true]);
  const ctx = { inOf: () => ({ folderId: "f1", path: "Anna / walking reels" }), onRemove: () => {} };
  const inRows = renderToStaticMarkup(h(SR.SavedInRows, { itemId: REEL, ctx }));
  check("SV the Saved tab's rows: In: Anna / walking reels · Move to… · Remove from folder", [
    /<div class="kv svd-in" data-saved-in="true"><span class="l">In<\/span><span class="v" title="Anna \/ walking reels">Anna \/ walking reels<\/span><\/div>/.test(inRows),
    /class="dl ol svd-move" data-saved-move="true">.*Move to…<\/button>/.test(inRows), />Remove from folder<\/button>/.test(inRows),
  ], [true, true, true]);
  check("SV All saved: the Remove row reads \"Remove from Saved\"; a reel not in the view → no rows", [
    />Remove from Saved<\/button>/.test(renderToStaticMarkup(h(SR.SavedInRows, { itemId: REEL, ctx: { ...ctx, removeLabel: "Remove from Saved" } }))),
    renderToStaticMarkup(h(SR.SavedInRows, { itemId: REEL, ctx: { inOf: () => null } })),
  ], [true, ""]);
  check("SV Open after a save → the folder in the Saved tab", [SR.savedHref("f1"), SR.savedHref(null)], ["/saved?folder=f1", "/saved"]);
  const lb = readFileSync("src/components/lightbox/Lightbox.tsx", "utf8");
  const plb = readFileSync("src/components/lightbox/PhoneLightbox.tsx", "utf8");
  const at = (src: string, needle: string) => src.indexOf(needle);
  // PI1 repin: Trending's Save to… remounts per slide (`sv:${item.key}` — its line belongs to the picture)
  check("SV the desktop rail: Do manually → Save to… → the Saved rows → Download original; only with `saved`", [
    at(lb, "<DoManuallyRow target={manualTarget}") < at(lb, "<SaveToRow key={`sv:${item.key}`}") && at(lb, "<SaveToRow key={`sv:${item.key}`}") < at(lb, "<SavedInRows") && at(lb, "<SavedInRows") < at(lb, "{LB_COPY.download}"),
    lb.includes("{trend && saved && <SaveToRow"),
  ], [true, true]);
  check("SV the phone's details sheets: Save to… after Do manually, above Download original (a reel's and a post's)", [
    at(plb, "<DoManuallyPhone target={{ kind: \"reel\", id: mk.reel.id }}") < at(plb, "{saved && <SaveToRow") && at(plb, "{saved && <SaveToRow") < at(plb, '<button type="button" className="dl ol" onClick={download}>'),
    (plb.match(/\{saved && <SaveToRow/g) ?? []).length,
  ], [true, 2]);
  check("SV the lightbox yields its keys to the open picker", lb.includes("[data-save-picker]"), true);
  check("SV no host name, no price in the rows' words", /atlas|openrouter|runpod|\$\d/i.test(row + ph + inRows), false);
}

// ── R10 §11.1: the 14 s cap in every Copy price ───────────────────────────────────────────────────────────────────
section("R10 §11.1 the Copy prices count at most 14 s a reel (a 0:15 reel ≈ $0.87, not ≈ $0.93)");
{
  const TM = await import("@/components/trending/trendingModel");
  const lightbox = M.priceOf(DRY, [15]).totalText; // TrendingMaking.useMaking: price = priceOf(dry, [seconds]).totalText
  const setBar = M.approx(TM.setEstimateFallback([15])); // the set bar before its dry run answers
  const twoSheets = M.priceOf(DRY, [15, 15]).totalText;
  check("R10 the lightbox's Copy price, the set bar's fallback, the sheets (two 0:15 reels): min(length, 14) × $0.0612 + $0.01", [lightbox, setBar, twoSheets, TM.SET_PRICE_FALLBACK.cap], ["≈ $0.87", "≈ $0.87", "≈ $1.73", 14]);
}

// ── Z ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("Z no host names, no $0.00");
const words = JSON.stringify(C) + [C.titleSet(2), C.copies(2, "1 s"), C.over("$1.00"), C.toast(2)].join(" ") + JSON.stringify(p3) + JSON.stringify(p1);
check("Z no host name in any word of the sheet", /atlas|openrouter|runpod/i.test(words), false);
check("Z no \"$0.00\" anywhere", words.includes("$0.00"), false);

console.log(`\n${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
