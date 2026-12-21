// Trending copy golden (slice H2, 2026-10-14 — opus5-changes/2026-10-14-trending-hub/h2/BRIEF.md §7; docs/TRENDING.md
// "The hub (H2)"): offline, pure — no network (fetch throws), no database (in-memory fakes), no model call, no Wan.
// AN1 (2026-10-29, Daniel: "We don't need the guessing of the outfits"): the outfit pick is gone — its sections (J the
// pick's pure parts, K the Costs line, M's request / retry / failure words) and the Auto words went with it.
//   A  the making part's words (For, Done, Retire, Collapse); CR1/CR2: no Copy sheet words or maths left, the clip cap
//   F  THE outfit default rule (her ★ default outfit, else None — copyModel.outfitNowOf, the Studio's); CR2: the Copy
//      routes are gone, the making part's read stays
//   (CR2, 2026-12-13: B the run item, C the route's reading of builtin:video, D/E the price, F's footer and outfit block,
//   G the copy-run body, S SD1's sheet menu, R10's Copy prices and P5's price wait went with the Copy routes)
//   H  the settle flip (settledStatusOf, settleTrendingCopy against a fake admin: the note guard, done / failed / cancelled)
//   I  the copies field (copiesByItem, withCopies against a fake admin, copyStateOf, statusWords)
//   L  Details' rows (Platform · Region · Length · Added by · Posted · Status) and the clock
//   M  slice H4: the sheet's outfit name (displayNameOf), the kept inputs' save / restore / clear rules, the collapse
//      glyph's aria + the phone's Collapse
//   N  H4: the For row always renders — the default rule (mapped → picked → the Character filter → last used → first),
//      the picker's markup (desktop + phone), the mapped row unchanged, the Status words for the chosen character
//   DM slice ST1 (2026-10-17, round 10 §8 — it replaced M1's popover): the lightbox's `Do manually in the Studio` row
//      (under Copy this reel…, above Download original — desktop rail and the phone's details sheet), its hover hint, its
//      address /studio/wan?reel=<id>&for=<character> (a carousel post → /studio/carousel?photo=trending:<id> — round 11 SR1: the paths); no popover
//   P5 CR1: the Lightbox's making part asks no price
//   Z  no word of the making part names a host (/atlas|openrouter|runpod/i) and none reads "$0.00"
//                                                                     npm run trending:copy-golden   (exit 0 = N/N OK)
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`golden: no network (${url})`);
}) as typeof fetch;

const M = await import("@/components/trending/copy/copyModel");
const { definition: VIDEO } = await import("@/lib/workflows/builtins/video");
const { capOf } = await import("@/components/studio/prepareView");
const { existsSync } = await import("node:fs");
const { settleTrendingCopy, withCopies } = await import("@/lib/trending/copies");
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
// CR1 REPIN (2026-12-12, Bartolic's pick "Remove it from the Lightbox"): no Copy this reel…, no `c` key in the lightbox.
// CR2 REPIN (2026-12-13): the Copy routes are gone (the Queue, the price) and with them the sheet's words, its price
// maths (D, E), the run items (B), the copy-run body (G) and the route's reading of builtin:video (C, but the cap: below).
section("A the making part's words");
check("A the lightbox's making words (§5)", [C.forLabel, C.collapse, C.collapseTip], ["For", "Collapse", "Collapse — your settings stay"]);
// DONE-GONE (2026-12-20, CRM Trend Hub §8): no Done / Retire words left (C.done stays: the phone sheet's close button)
check("A DONE-GONE no Done ✓ / Retire / Retired words left", ["doneOn", "retire", "retired"].filter((k) => k in C), []);
check("A CR1 no Copy this reel… / Copy · c / c key words left", ["copyReel", "copyTip", "keys", "keysOne"].filter((k) => k in C), []);
check("A CR2 none of the sheet's words left (titles, Queue, the price, the outfit modes)", ["titleOne", "titleSet", "queue", "hint", "over", "firstN", "toast", "modes", "rowModes", "modeText", "openLibrary"].filter((k) => k in C), []);
check("A CR2 none of the price / run-item / footer maths left", ["priceOf", "queueLabel", "overOf", "footerOf", "runItemOf", "copyInputsOf", "priceWaitOf", "outfitWords", "nextMode", "OUTFIT_MODES"].filter((k) => k in M), []);
check("A CR2 the clip cap Prepare trims to (prepareView.capOf, from lib/trending/copyRun.ts): builtin:video's 14 s", capOf(VIDEO, "clip"), 14);

// ── F ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("F THE outfit default rule (the Studio's)");
const DEFAULT_OUTFIT = { id: WHITE, name: "White tee + denim shorts", url: "u" };
const HAND = { id: BLACK, name: "Black slip dress", url: "b" };
check("F THE default rule (AN1): nothing chosen → her ★ default outfit (Pick… with it); none of hers → None; a mode chosen stays; Pick… with no hand pick wears her ★ default; a hand pick wins", [
  M.outfitNowOf(null, null, DEFAULT_OUTFIT), M.outfitNowOf(null, null, null), M.outfitNowOf("own", null, DEFAULT_OUTFIT).mode, M.outfitNowOf("none", HAND, DEFAULT_OUTFIT),
  M.outfitNowOf("pick", null, DEFAULT_OUTFIT).isDefault, M.outfitNowOf("pick", HAND, DEFAULT_OUTFIT), M.outfitNowOf("pick", { ...HAND, id: WHITE }, DEFAULT_OUTFIT).isDefault,
], [
  { mode: "pick", outfit: DEFAULT_OUTFIT, isDefault: true }, { mode: "none", outfit: null, isDefault: false }, "own", { mode: "none", outfit: null, isDefault: false },
  true, { mode: "pick", outfit: HAND, isDefault: false }, true,
]);
check("F CR2 the Copy routes are gone; the making part's read stays", ["route.ts", "price/route.ts", "_lib/post.ts", "context/route.ts", "_lib/making.ts"].map((f) => existsSync(`src/app/api/trending/copy-run/${f}`)).concat(existsSync("src/lib/trending/copyRun.ts")), [false, false, false, true, true, false]);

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

// ── L ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("L Details' rows and the lengths");
// CR2 REPIN (2026-12-13): the sheet's trimmed length / words / sent seconds went with the price maths; clock stays
check("L clocks", [M.clock(15), M.clock(65), M.clock(0), M.clock(NaN)], ["0:15", "1:05", "0:00", "0:00"]);
check("L Posted, the phone's short name", [M.postedOf("2026-10-12T08:00:00Z"), M.postedOf("nope"), M.shortName("Elena/Valentine"), M.shortName("Mara")], ["12 Oct", "", "Elena", "Mara"]);
check("L the rows in §5's order (the page's own kept, the missing added, the page's others after; Status replaced)", M.detailRowsOf(
  [{ label: "Views", value: "1.2M" }, { label: "Platform", value: "Instagram" }, { label: "Region", value: "US" }, { label: "Status", value: "todo" }],
  { seconds: 15, addedBy: "Telegram", posted: "12 Oct", status: "queued · run a41c" },
).map((r) => `${r.label}=${r.value}`), ["Platform=Instagram", "Region=US", "Length=0:15", "Added by=Telegram", "Posted=12 Oct", "Status=queued · run a41c", "Views=1.2M"]);

// ── M ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("M H4: the sheet's outfit name, the kept inputs, Collapse");
{
  const D = await import("@/components/trending/copy/useCopyData");
  const { createElement: h } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const WD = await import("@/lib/wardrobeDescribe");
  const w = (id: string, name: string) => ({ id, name, folder: "Elena", kind: "outfit", url: `https://storage.realstagram.ai/w/${id}.jpg` }) as unknown as WardrobeItem;
  const described = { ...w("d1", "_ (86).jpeg"), description: "white ribbed tee, light denim shorts, white sneakers" } as WardrobeItem;
  check("M the sheet's outfit name: the description cut at 60 (…), else labels.name humanized, else the file name", [
    WD.displayNameOf(described), WD.displayNameOf({ name: "x.jpg", description: "a".repeat(80) }), WD.displayNameOf({ name: "x.jpg", labels: { name: "grey-hoodie-set" } }), WD.displayNameOf({ name: "_ (86).jpeg" }), WD.displayNameOf({ name: null }),
  ], ["white ribbed tee, light denim shorts, white sneakers", `${"a".repeat(59)}…`, "grey hoodie set", "_ (86).jpeg", "Outfit"]);

  // the kept inputs (collapse, don't close)
  const A = "-1:1", B = "-1:2", X = "-1:3";
  const inp = (o: Partial<typeof D.EMPTY_INPUTS>) => ({ ...D.EMPTY_INPUTS, ...o });
  check("M the store's keys: a set by its reels (any order), the lightbox's by the reel", [D.inputsKey("set", [B, A]), D.inputsKey("set", [A, B]), D.inputsKey("one", [A])], [`set:${A},${B}`, `set:${A},${B}`, `one:${A}`]);
  check("M nothing kept → null (the defaults: AN1 — no outfit mode chosen, i.e. her ★ default outfit, else None)", [D.loadInputs("set", [A]), D.EMPTY_INPUTS.outfitMode], [null, null]);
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
  D.saveInputs(D.inputsKey("one", [B]), inp({ charPicked: WHITE, outfitMode: "pick", notes: { [A]: "a's note", [B]: "b's note" } }));
  const onA = D.loadInputs("one", [A]);
  const onX = D.loadInputs("one", [X]);
  check("M the lightbox: moving keeps the shared settings (the newest), each reel brings its own note; a new reel no note", [onA?.charPicked, onA?.outfitMode, onA?.notes, onX?.charPicked, onX?.notes], [WHITE, "pick", { [A]: "a's note" }, WHITE, {}]);
  D.clearInputs({ key: D.inputsKey("one", [B]) });
  check("M after Queue: that key only (the other reel's note stays)", [D.loadInputs("one", [A])?.notes, D.loadInputs("one", [A])?.charPicked], [{ [A]: "a's note" }, ELENA]);
  D.clearInputs("one");
  check("M the lightbox closing clears every one key", D.loadInputs("one", [A]), null);

  // CR1 REPIN (2026-12-12): the Copy sheet itself is gone (no paid run starts from the Lightbox); the store above stays for
  // the set panel's picks
  const { existsSync } = await import("node:fs");
  check("M CR1 the Copy sheet is gone (CopySheet.tsx)", existsSync("src/components/trending/copy/CopySheet.tsx"), false);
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
  const mk = (o: Record<string, unknown>) => ({ ready: true, reelId: null, caption: null, rows: [], forChar: chs[1], forMapped: false, forChoices: chs, onFor: () => {}, ...o }) as never;
  const pickHtml = renderToStaticMarkup(h(MakingFor, { m: mk({}) }));
  check("N no mapped character → the row renders with a select of ours (the chosen one selected), no Done / Retire (DONE-GONE)", [
    /data-for="pick"/.test(pickHtml), /<select aria-label="For which character" title="The character this reel is for"[^>]*data-for-pick/.test(pickHtml),
    [...pickHtml.matchAll(/<option value="([^"]+)"[^>]*>([^<]+)<\/option>/g)].map((x) => [x[1], x[2]]), /<option value="[^"]+" selected="">Isabelle/.test(pickHtml), /data-done[^>]*>Done</.test(pickHtml) || />Done<\/button>/.test(pickHtml), /Retire/.test(pickHtml), /class="n"/.test(pickHtml),
  ], [true, true, [[ELENA, "Elena/Valentine"], [VALE, "Isabelle"]], true, false, false, false]);
  const mapHtml = renderToStaticMarkup(h(MakingFor, { m: mk({ forMapped: true }) }));
  check("N a mapped character → the row as before (the name, no picker); no Done ✓ (DONE-GONE)", [/data-for="mapped"/.test(mapHtml), /<span class="n">Isabelle<\/span>/.test(mapHtml), /<select/.test(mapHtml), /Done ✓/.test(mapHtml)], [true, true, false, false]);
  const phoneHtml = renderToStaticMarkup(h(MakingFor, { m: mk({}), phone: true }));
  check("N the phone's details sheet: the picker too (For Name), no label", [/class="mk-pfor" data-for="pick"/.test(phoneHtml), />For Isabelle<\/option>/.test(phoneHtml), /class="lab"/.test(phoneHtml)], [true, true, false]);
  check("N no characters at all → no row (nothing to mark for)", renderToStaticMarkup(h(MakingFor, { m: mk({ forChar: null }) })), "");
  check("N the Status words follow the chosen character", [M.statusWords(M.copyStateOf([], [], VALE), "Isabelle"), M.statusWords(M.copyStateOf([], [VALE], VALE), "Isabelle")], ["not made yet for Isabelle", "done for Isabelle"]);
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
    /<a class="dl ol mk-man" data-do-manually="true" href="\/studio\/wan\?reel=-1004285810078%3A3095&amp;for=11111111-1111-4111-8111-111111111111">/.test(row),
    row.includes('<path d="M4 7h9 M17 7h3 M4 17h3 M11 17h9 M15 4.5v5 M9 14.5v5"></path>'), />Do manually in the Studio<\/a>/.test(row),
    row.includes('<span class="mk-man-hint">Opens the Studio with this clip, for Elena/Valentine. It asks nothing here, and nothing is spent until you press Run there.</span>'),
  ], [true, true, true, true]);
  check("DM the address: /studio/wan?reel={id}&for={character} (round 11 SR1 REPIN: the path); no For character → no `for` (the Studio opens her picker)", [
    DM.manualRowOf({ kind: "reel", id: REEL }, forEl).href, DM.manualRowOf({ kind: "reel", id: REEL }, null).href, DM.manualRowOf({ kind: "reel", id: REEL }, null).hint,
  ], [
    `/studio/wan?reel=${encodeURIComponent(REEL)}&for=${ELENA}`, `/studio/wan?reel=${encodeURIComponent(REEL)}`,
    "Opens the Studio with this clip. It asks nothing here, and nothing is spent until you press Run there.",
  ]);
  // CB1 REPIN (2026-12-01): a post → the Image Studio's Carousel engine with the post's slides (the Carousels page was removed)
  // CB2 REPIN (2026-12-01): a post → the Image Studio's Character swap with the post's slides (swap first, then the Carousel)
  check("DM a trending carousel post → the Image Studio's Character swap with its slides (carousel={id}); a reel → Video; a story / a still reel → nothing", [
    DM.manualTargetOf({ key: "-100:77#2", video: false }, null), DM.manualRowOf({ kind: "photo", id: "-100:77" }, forEl).href,
    DM.manualTargetOf({ key: REEL, video: true }, REEL), DM.manualTargetOf({ key: "story-1", video: false }, null), DM.manualTargetOf({ key: REEL, video: true }, null),
  ], [{ kind: "photo", id: "-100:77" }, `/studio?engine=character-swap&carousel=${encodeURIComponent("-100:77")}&for=${ELENA}&kind=image`, { kind: "reel", id: REEL }, null, null]);
  // PI1 (2026-10-28 — opus5-changes/2026-10-28-saved-pictures/BRIEF.md §E): Do manually opens the slide you look at
  check("DM PI1 a post's slide (`post`) → that picture (index 0-based), the first and a single photo too; a video slide → nothing; no `post` (a highlight's story) → as before", [
    DM.manualTargetOf({ key: "-100:77#2", video: false, post: { id: "-100:77", index: 2 } }, null), DM.manualTargetOf({ key: "-100:77", video: false, post: { id: "-100:77", index: 0 } }, null),
    DM.manualTargetOf({ key: "-100:77#1", video: true, post: { id: "-100:77", index: 1 } }, null), DM.manualTargetOf({ key: "hl-1#3", video: false }, null),
  ], [{ kind: "photo", id: "-100:77", index: 2 }, { kind: "photo", id: "-100:77", index: 0 }, null, { kind: "photo", id: "hl-1" }]);
  // CB1 REPIN (2026-12-01): the Carousel engine takes the whole post (its slides in order), whichever picture is on show
  // CB2 REPIN (2026-12-01): Character swap takes the whole post (one swap each); a result then goes to the Carousel
  const CEx = await import("@/lib/studio/carouselEngine");
  const pr = DM.manualRowOf({ kind: "photo", id: "-100:77", index: 1 }, forEl);
  check("DM PI1 + CB2 a post's picture → the whole post on Character swap (the Studio reads the id back); the hint says so", [
    pr.href, CEx.handedCarousel(new URLSearchParams(pr.href.slice(pr.href.indexOf("?"))).get("carousel")), pr.hint,
    DM.manualRowOf({ kind: "photo", id: "-100:77", index: 0 }, null).href, DM.manualRowOf({ kind: "photo", id: "-100:77" }, null).href,
  ], [
    `/studio?engine=character-swap&carousel=${encodeURIComponent("-100:77")}&for=${ELENA}&kind=image`, "-100:77",
    "Opens the Image Studio's Character swap with this post's slides, one swap each, for Elena/Valentine; then put a result in the Carousel for her positions. It asks nothing here, and nothing is spent until you press Generate there.",
    `/studio?engine=character-swap&carousel=${encodeURIComponent("-100:77")}&kind=image`, `/studio?engine=character-swap&carousel=${encodeURIComponent("-100:77")}&kind=image`,
  ]);
  const ph = renderToStaticMarkup(h(DM.DoManuallyPhone, { target: { kind: "reel", id: REEL }, forChar: forEl } as never));
  check("DM the phone's row: the sheet's 48 px outline (ol big), the same words and address", [/<a class="ol big mk-man"/.test(ph), />Do manually in the Studio<\/a>/.test(ph), ph.includes("/studio/wan?reel=")], [true, true, true]);
  // the rows' place: above Download original (desktop rail); CR1: the phone's reel bar (in Copy this reel…'s place)
  const lb = readFileSync("src/components/lightbox/Lightbox.tsx", "utf8");
  const plb = readFileSync("src/components/lightbox/PhoneLightbox.tsx", "utf8");
  const at = (src: string, needle: string) => src.indexOf(needle);
  const rowTag = "<DoManuallyRow target={manualTarget} forChar={making.forChar} />";
  // CR1 REPIN (2026-12-12, Bartolic: "Remove it from the Lightbox"): no Copy this reel… on the rail, no Copy sheet
  check("DM the desktop rail: Do manually in the Studio → Download original; no Copy this reel… or its sheet", [
    at(lb, rowTag) > 0 && at(lb, rowTag) < at(lb, "{LB_COPY.download}"), /CopyButton|MakingSheet|setSheet|sheetOn/.test(lb), /\(e\.key === "c" \|\| e\.key === "C"\) && making/.test(lb),
  ], [true, false, false]);
  const bar = plb.slice(plb.indexOf("data-making-bar"), plb.indexOf("{info && mk && ("));
  check("DM the phone: the reel's bottom bar holds Do manually (its black button, in Copy's place); a carousel post's sheet keeps its row; no Copy button or sheet", [
    bar.includes("<DoManuallyPhone target={{ kind: \"reel\", id: mk.reelId }} forChar={mk.forChar} bar />"),
    plb.includes("{photoTarget && <DoManuallyPhone target={photoTarget}"), /CopyButton|MakingSheet|onSheet/.test(plb),
    /<a class="mk-pcopy mk-man"[^>]*data-do-manually[^>]*>.*<span class="t">Do manually in the Studio<\/span><\/a>$/.test(renderToStaticMarkup(h(DM.DoManuallyPhone, { target: { kind: "reel", id: REEL }, forChar: forEl, bar: true } as never))),
  ], [true, true, false, true]);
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
  // CR1 REPIN: a reel's Do manually is its bottom bar's (drawn before the details sheet)
  check("SV the phone's details sheets: Save to… after Do manually, above Download original (a reel's and a post's)", [
    at(plb, "<DoManuallyPhone target={{ kind: \"reel\", id: mk.reelId }}") < at(plb, "{saved && <SaveToRow") && at(plb, "{saved && <SaveToRow") < at(plb, '<button type="button" className="dl ol" onClick={download}>'),
    (plb.match(/\{saved && <SaveToRow/g) ?? []).length,
  ], [true, 2]);
  check("SV the lightbox yields its keys to the open picker", lb.includes("[data-save-picker]"), true);
  check("SV no host name, no price in the rows' words", /atlas|openrouter|runpod|\$\d/i.test(row + ph + inRows), false);
}

// ── P5 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
// CR1 REPIN (2026-12-12): the Lightbox asks no price at all now (the Copy button and sheet are gone): no usePrice, no
// /api/trending/copy-run/price from the client. CR2 REPIN (2026-12-13): the routes themselves are gone (F); R10's Copy
// prices, P5's priceWaitOf and Z's sheet words went with the price maths.
section("P5 CR1: the Lightbox asks no price");
{
  const { readFileSync } = await import("node:fs");
  const data = readFileSync("src/components/trending/copy/useCopyData.ts", "utf8") + readFileSync("src/components/trending/copy/TrendingMaking.tsx", "utf8");
  check("P5 CR1 the Lightbox's making part asks no price (no usePrice, no copy-run/price, no Queue call)", /usePrice|copy-run\/price|queueCopy|"\/api\/trending\/copy-run"/.test(data), false);
}

// ── Z ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("Z no host names, no $0.00");
const words = JSON.stringify(C) + C.forPhone("Elena");
check("Z no host name in any word of the making part", /atlas|openrouter|runpod/i.test(words), false);
check("Z no \"$0.00\" anywhere", words.includes("$0.00"), false);

// ── S ── the sheet's look travels with it (2026-12-03: the Studio's Trending tab opened the lightbox's Copy sheet bare —
// copySheet.css was loaded by the Trending and Saved pages only — and the sheet's .cs-in / .cs-foot were also the
// Character swap's class names, so loading the sheet's look in the Studio would have squashed the swap's boxes)
section("S the Copy sheet's stylesheet: on every page with a Trending lightbox, its names its own");
{
  const { readFileSync, existsSync, readdirSync, statSync } = await import("node:fs");
  const { dirname, join, normalize } = await import("node:path");
  const pages: string[] = [];
  const walk = (d: string) => { for (const n of readdirSync(d)) { const f = join(d, n); if (statSync(f).isDirectory()) walk(f); else if (n === "page.tsx") pages.push(f); } };
  walk("src/app");
  const resolve = (from: string, spec: string): string | null => {
    const base = spec.startsWith("@/") ? join("src", spec.slice(2)) : spec.startsWith(".") ? normalize(join(dirname(from), spec)) : null;
    if (!base) return null;
    for (const f of [base, `${base}.tsx`, `${base}.ts`, join(base, "index.tsx"), join(base, "index.ts")]) if (existsSync(f) && statSync(f).isFile()) return f;
    return null;
  };
  const IMPORT_RE = /^\s*(?:import|export)\s+(?!type\s)(?:[^'";]*?\s+from\s+)?["']([^"']+)["']/gm;
  const LAZY_RE = /\bimport\(\s*["']([^"']+)["']\s*\)/g;
  const reach = (page: string) => {
    const seen = new Set<string>(); const css = new Set<string>(); const todo = [page];
    while (todo.length) {
      const f = todo.pop()!; if (seen.has(f)) continue; seen.add(f);
      // OP3 (2026-12-07): the Studio loads the Hub on demand (`dynamic(() => import(…))`) — followed like a static import
      for (const m of [...readFileSync(f, "utf8").matchAll(IMPORT_RE), ...readFileSync(f, "utf8").matchAll(LAZY_RE)]) {
        if (m[1].endsWith(".css")) { css.add(m[1]); continue; }
        const to = resolve(f, m[1]); if (to && /\.tsx?$/.test(to)) todo.push(to);
      }
    }
    return { seen, css };
  };
  // the lightbox's Trending variant (the Copy sheet, Recreate) opens from the Hub (Trending, the Studio's Trending tab) and Saved
  const hosts = ["src/components/trending/TrendingPage.tsx", "src/components/saved/SavedPage.tsx"].map((f) => join(f));
  const withSheet = pages.map((p) => ({ p, ...reach(p) })).filter((r) => hosts.some((h) => r.seen.has(h)));
  check("S every page that can open the Copy sheet loads copySheet.css", withSheet.filter((r) => ![...r.css].some((c) => c.endsWith("trending/copy/copySheet.css"))).map((r) => r.p), []);
  check("S …and they include the unified Studio", withSheet.some((r) => r.p.endsWith("studio/page.tsx")), true);
  // no class of the sheet's stylesheet is also a Studio part's (a stylesheet is global once loaded: a shared name restyles both)
  const sheetCss = readFileSync("src/components/trending/copy/copySheet.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const names = [...new Set([...sheetCss.matchAll(/\.((?:cs|rc)-[\w-]+)/g)].map((m) => m[1]))];
  const studioFiles: string[] = [];
  const walk2 = (d: string) => { for (const n of readdirSync(d)) { const f = join(d, n); if (statSync(f).isDirectory()) walk2(f); else if (/\.(tsx?|css)$/.test(n)) studioFiles.push(f); } };
  walk2("src/components/studio");
  const studioText = studioFiles.map((f) => readFileSync(f, "utf8")).join("\n");
  check("S none of the sheet's class names is a Studio part's (it was .cs-in and .cs-foot: now .cs-input, .cs-sheetfoot)", names.filter((n) => new RegExp(`(^|[^\\w-])${n}(?![\\w-])`).test(studioText)), []);
}

console.log(`\n${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
