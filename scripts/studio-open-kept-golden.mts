// OP9 (vi) (2026-12-13): the Studio's kept open answer (src/components/studio/play/openKept.ts) — painted at once on the
// next visit in this tab for the same keeper and kept session, replaced by the fresh answer (openPrimed.refreshOpen),
// never for another keeper or session, never after sign-out, never past the cap. `npm run studio-open-kept:golden`.
import { readFileSync } from "node:fs";
import { OPEN_KEPT_KEY, OPEN_KEPT_MAX_MS, clearOpenKept, isKeptShape, keepOpen, leaveRead, resetOpenKept, takeOpenKept, visitBegan } from "../src/components/studio/play/openKept";
import { onOpenEpoch, openEpoch, peekFresh, primeOpen, refreshOpen, resetPrimed, takeStrip, takeViews } from "../src/components/studio/play/openPrimed";
import { freshOver } from "../src/components/studio/play/firstRead";
import { newHold } from "../src/components/studio/play/session/holdQueue";
import type { StudioOpen } from "../src/lib/studio/openRead";
import type { TryView } from "../src/components/blueprints/triesView";

let pass = 0, fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); }
};
const text = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

/** a sessionStorage stand-in */
const storeOf = () => {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k) };
};
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const WHO = A, OTHER = `${A}~${B}`;
const S1 = "aaaaaaaa-0000-4000-8000-000000000001", S2 = "aaaaaaaa-0000-4000-8000-000000000002";
const view = (id: string, status: TryView["status"] = "done"): TryView => ({ id, status, url: `https://storage.ascensuslab.com/u/${id}.png`, kind: "image", error: null });
const answerOf = (tries: string[], views: TryView[], session = S1): StudioOpen => ({
  sessions: [{ id: session, name: "Session 1", studio: "image", earlier: true, at: 1 }],
  stripKey: `studio:${session}::`,
  strip: { tries: tries.map((id) => ({ id })), oldest: null, full: false } as unknown as NonNullable<StudioOpen["strip"]>,
  viewIds: views.map((v) => v.id),
  views: Object.fromEntries(views.map((v) => [v.id, v])),
});
const KEPT = answerOf(["t1", "t2"], [view("t1"), view("t2", "working")]);
const NOW = 1_800_000_000_000;

// ── 1. taken once, for the same keeper and kept session only ──
{
  resetOpenKept();
  const s = storeOf();
  check("kept: a clean answer is kept", keepOpen(WHO, S1, KEPT, NOW, s), true);
  check("kept: in storage under its key", [...s.m.keys()], [OPEN_KEPT_KEY]);
  check("take: same keeper + session → the answer", takeOpenKept(WHO, S1, NOW + 1, s), KEPT);
  check("take: once (memory and storage cleared)", [takeOpenKept(WHO, S1, NOW + 2, s), s.m.size], [null, 0]);
}
for (const [name, who, kept] of [
  ["another keeper (a member of the same account)", OTHER, S1],
  ["another account", B, S1],
  ["another session", WHO, S2],
  ["no session asked, one kept", WHO, null],
] as const) {
  resetOpenKept();
  const s = storeOf();
  keepOpen(WHO, S1, KEPT, NOW, s);
  check(`take: ${name} → nothing`, takeOpenKept(who, kept, NOW + 1, s), null);
  check(`take: ${name} → and the kept one is gone`, [takeOpenKept(WHO, S1, NOW + 2, s), s.m.size], [null, 0]);
}
{
  resetOpenKept();
  const s = storeOf();
  keepOpen(WHO, null, KEPT, NOW, s);
  check("take: kept with no session, asked with one → nothing", takeOpenKept(WHO, S1, NOW + 1, s), null);
  resetOpenKept();
  keepOpen(WHO, null, KEPT, NOW, s);
  check("take: kept with no session, asked with none → the answer", takeOpenKept(WHO, null, NOW + 1, s), KEPT);
}

// ── 2. the cap ──
for (const [name, at, want] of [
  ["at the cap", NOW - OPEN_KEPT_MAX_MS, KEPT],
  ["past the cap", NOW - OPEN_KEPT_MAX_MS - 1, null],
  ["from the future", NOW + 1, null],
] as const) {
  resetOpenKept();
  const s = storeOf();
  keepOpen(WHO, S1, KEPT, at, s);
  check(`cap: ${name}`, takeOpenKept(WHO, S1, NOW, s), want);
}
check("cap: about 10 minutes", OPEN_KEPT_MAX_MS, 600_000);

// ── 3a. the same document: memory answers even when storage could not keep it (a full or private storage) ──
{
  resetOpenKept();
  const full = { getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); }, removeItem: () => {} };
  check("memory: kept though storage refused", keepOpen(WHO, S1, KEPT, NOW, full), true);
  check("memory: the take answers from memory", takeOpenKept(WHO, S1, NOW + 1, storeOf()), KEPT);
}
// ── 3. a new document: storage only (memory empty) ──
{
  resetOpenKept();
  const s = storeOf();
  s.setItem(OPEN_KEPT_KEY, JSON.stringify({ who: WHO, kept: S1, at: NOW, answer: KEPT }));
  check("storage: the answer from sessionStorage", takeOpenKept(WHO, S1, NOW + 5, s), KEPT);
  s.setItem(OPEN_KEPT_KEY, JSON.stringify({ who: B, kept: S1, at: NOW, answer: KEPT }));
  check("storage: another keeper's entry → nothing", takeOpenKept(WHO, S1, NOW + 5, s), null);
  s.setItem(OPEN_KEPT_KEY, "{not json");
  check("storage: unreadable → nothing, cleared", [takeOpenKept(WHO, S1, NOW, s), s.m.size], [null, 0]);
  s.setItem(OPEN_KEPT_KEY, JSON.stringify({ who: WHO, kept: S1, at: String(NOW), answer: KEPT }));
  check("storage: a time that is not a number → nothing", takeOpenKept(WHO, S1, NOW, s), null);
}

// ── 4. sign-out ──
{
  resetOpenKept();
  const s = storeOf();
  keepOpen(WHO, S1, KEPT, NOW, s);
  clearOpenKept(s);
  check("sign-out: nothing left in storage", s.m.size, 0);
  check("sign-out: nothing to take", takeOpenKept(WHO, S1, NOW + 1, s), null);
  const text1 = text("src/components/shell/AccountMenu.tsx");
  const out = text1.slice(text1.indexOf("async function signOut()"), text1.indexOf("router.push(\"/login\")", text1.indexOf("async function signOut()")));
  const at = out.search(/\n\s*clearOpenKept\(\);/);
  check("sign-out: AccountMenu clears it after auth.signOut, before leaving", [out.includes("await createClient().auth.signOut();"), at > out.indexOf("auth.signOut()")], [true, true]);
}

// ── 5. the shape check ──
for (const [name, b] of [
  ["no sessions", { strip: KEPT.strip, stripKey: KEPT.stripKey }],
  ["sessions not a list", { sessions: {} }],
  ["a session without a name", { sessions: [{ id: S1 }] }],
  ["a strip without its key", { sessions: KEPT.sessions, strip: KEPT.strip }],
  ["a strip try without an id", { sessions: KEPT.sessions, stripKey: "k", strip: { tries: [{}], oldest: null, full: false } }],
  ["viewIds not strings", { sessions: KEPT.sessions, viewIds: [1] }],
  ["views a list", { sessions: KEPT.sessions, views: [] }],
  ["null", null],
] as const) {
  resetOpenKept();
  const s = storeOf();
  check(`shape: ${name} → refused`, [isKeptShape(b), keepOpen(WHO, S1, b, NOW, s), s.m.size], [false, false, 0]);
  s.setItem(OPEN_KEPT_KEY, JSON.stringify({ who: WHO, kept: S1, at: NOW, answer: b }));
  check(`shape: ${name} in storage → nothing`, takeOpenKept(WHO, S1, NOW, s), null);
}
check("shape: sessions only (no strip read) → fine", isKeptShape({ sessions: KEPT.sessions }), true);
check("shape: the full answer → fine", isKeptShape(KEPT), true);

// ── 6. keepers that are no keeper ──
{
  resetOpenKept();
  const s = storeOf();
  check("keeper: 'me' is never kept for", keepOpen("me", S1, KEPT, NOW, s), false);
  check("keeper: '' is never kept for", keepOpen("", S1, KEPT, NOW, s), false);
  keepOpen(WHO, S1, KEPT, NOW, s);
  check("keeper: a take as 'me' (no keeper yet) takes nothing and drops nothing", [takeOpenKept("me", S1, NOW, s), s.m.size], [null, 1]);
  check("keeper: the real keeper then takes it", takeOpenKept(WHO, S1, NOW, s), KEPT);
  check("kept id: not a session id → refused", keepOpen(WHO, "S1", KEPT, NOW, s), false);
}

// ── 7. the leave read ──
{
  resetOpenKept();
  const s = storeOf();
  check("leave: a clean answer is kept", await leaveRead(WHO, S1, async () => KEPT, s, () => NOW), true);
  check("leave: …for the next visit", takeOpenKept(WHO, S1, NOW + 1, s), KEPT);
  check("leave: a failed read keeps nothing", [await leaveRead(WHO, S1, async () => { throw new Error("401"); }, s, () => NOW), s.m.size], [false, 0]);
  check("leave: a bad answer keeps nothing", [await leaveRead(WHO, S1, async () => ({ error: "x" }), s, () => NOW), s.m.size], [false, 0]);
  // a sign-out while the read is on its way
  let answer!: (v: unknown) => void;
  const p = leaveRead(WHO, S1, () => new Promise((r) => (answer = r)), s, () => NOW);
  clearOpenKept(s);
  answer(KEPT);
  check("leave: a sign-out meanwhile → nothing kept", [await p, s.m.size, takeOpenKept(WHO, S1, NOW + 1, s)], [false, 0, null]);
  // a new visit begun while the read is on its way: that visit reads its own
  const end = visitBegan();
  check("leave: a visit begun meanwhile → nothing kept", [await leaveRead(WHO, S1, async () => KEPT, s, () => NOW), s.m.size], [false, 0]);
  end();
  end(); // twice: counted once
  check("leave: the visit over → kept again", await leaveRead(WHO, S1, async () => KEPT, s, () => NOW), true);
  // two visits (a strict-mode remount, two Studio views): one ending leaves the other open
  const v1 = visitBegan(), v2 = visitBegan();
  v1();
  check("leave: one of two visits over → still nothing kept", await leaveRead(WHO, S1, async () => KEPT, s, () => NOW), false);
  v2();
  let t = NOW;
  const clock = () => (t += 500);
  await leaveRead(WHO, S1, async () => KEPT, s, clock);
  check("leave: the time kept is the read's start, not its landing", JSON.parse(s.m.get(OPEN_KEPT_KEY)!).at, NOW + 500);
  check("leave: no keeper → no read at all", await leaveRead("me", S1, async () => { throw new Error("must not read"); }, s, () => NOW), false);
}

// ── 8. the fresh answer replaces the kept one (openPrimed.refreshOpen) ──
{
  resetPrimed();
  const key = KEPT.stripKey!;
  let told = 0;
  const off = onOpenEpoch(() => told++);
  primeOpen({ stripKey: key, strip: KEPT.strip!, viewIds: KEPT.viewIds!, views: KEPT.views! }, NOW);
  check("paint: the strip takes the kept page", takeStrip(key, NOW + 1)?.tries.map((t) => t.id), ["t1", "t2"]);
  check("paint: the states take the kept ones", takeViews(["t1", "t2"], NOW + 1).byId.t2?.status, "working");
  check("epoch: 0 before any fresh answer", openEpoch(), 0);
  const FRESH = answerOf(["t3", "t2"], [view("t3", "working"), view("t2", "done")]);
  refreshOpen({ stripKey: key, strip: FRESH.strip!, viewIds: FRESH.viewIds!, views: FRESH.views! }, NOW + 300);
  check("epoch: moved on, the hooks told", [openEpoch(), told], [1, 1]);
  check("fresh: the strip takes the fresh page", takeStrip(key, NOW + 301)?.tries.map((t) => t.id), ["t3", "t2"]);
  const peek = peekFresh(["t1", "t2", "t3"], 1);
  check("fresh: its states over the ids it read (t1 not read: its tile goes with the fresh strip)", [peek.covered, Object.keys(peek.byId), peek.byId.t2.status, peek.all], [["t2", "t3"], ["t2", "t3"], "done", false]);
  check("fresh: never taken by a peek (a second reader sees it too)", peekFresh(["t2"], 1).covered, ["t2"]);
  check("fresh: an older epoch sees nothing", peekFresh(["t2"], 0).covered, []);
  check("fresh: later reads take the fresh states", takeViews(["t3"], NOW + 302).byId.t3?.status, "working");
  // empty: the fresh answer wins even when it brings no tries
  primeOpen({ stripKey: key, strip: KEPT.strip!, viewIds: KEPT.viewIds!, views: KEPT.views! }, NOW + 400);
  const EMPTY = answerOf([], []);
  refreshOpen({ stripKey: key, strip: EMPTY.strip!, viewIds: [], views: {} }, NOW + 500);
  check("fresh empty: the strip takes the EMPTY page, not the kept one", takeStrip(key, NOW + 501)?.tries, []);
  // a failed fresh read (or one without a strip): nothing primed, nothing kept stands
  primeOpen({ stripKey: key, strip: KEPT.strip!, viewIds: KEPT.viewIds!, views: KEPT.views! }, NOW + 600);
  refreshOpen(null, NOW + 700);
  check("fresh failed: the strip reads the database (nothing primed)", takeStrip(key, NOW + 701), null);
  check("fresh failed: the states read the database", takeViews(["t1", "t2"], NOW + 701).rest, ["t1", "t2"]);
  check("fresh failed: every id is covered (all)", peekFresh(["t1"], 3).all, true);
  check("epoch: 3 after three fresh answers, three tells", [openEpoch(), told], [3, 3]);
  off();
  refreshOpen(null, NOW + 800);
  check("epoch: an unsubscribed hook is not told", told, 3);
  resetPrimed();
}

// ── 9. freshOver: the fresh state over each covered id, or none; the rest as it was ──
check("freshOver: covered with a state → the fresh one", freshOver({ a: view("a", "working"), b: view("b") }, ["a"], { a: view("a", "done") }), { a: view("a", "done"), b: view("b") });
check("freshOver: covered without a state → the kept one goes", freshOver({ a: view("a"), b: view("b") }, ["a"], {}), { b: view("b") });
check("freshOver: all covered (a failed fresh read) → nothing kept", freshOver({ a: view("a"), b: view("b") }, ["a", "b"], {}), {});
check("freshOver: never changes what it was given", (() => { const prev = { a: view("a") }; freshOver(prev, ["a"], {}); return Object.keys(prev); })(), ["a"]);
// the empty-fresh case above, read properly: an EMPTY fresh answer covers nothing it did not read — t1's tile goes with
// the empty strip, and nothing reads t1 any more (useTries' ids follow the strip)
check("fresh empty: the empty strip leaves no ids to cover", answerOf([], []).viewIds, []);

// ── 9b. the held session changes (holdQueue): made, in order, once the fresh answer is in ──
{
  const h = newHold();
  const ran: string[] = [];
  h.at(() => ran.push("now"));
  check("hold: nothing held → made at once", [ran, h.holding()], [["now"], false]);
  h.start();
  h.at(() => ran.push("add"));
  h.at(() => ran.push("rename"));
  check("hold: while a kept answer shows → held, not made", [ran, h.holding()], [["now"], true]);
  h.release();
  check("hold: the fresh answer in → every held change made, in the order asked", [ran, h.holding()], [["now", "add", "rename"], false]);
  h.release();
  check("hold: a second release makes nothing twice", ran, ["now", "add", "rename"]);
  h.at(() => ran.push("after"));
  check("hold: after the release → made at once", ran, ["now", "add", "rename", "after"]);
  h.start();
  h.at(() => ran.push("dropped"));
  h.drop();
  h.release();
  check("hold: dropped (the visit's read went away) → never made, nothing held", [ran.includes("dropped"), h.holding()], [false, false]);
  const order: string[] = [];
  h.start();
  h.at(() => { order.push("a"); h.at(() => order.push("c")); });
  h.at(() => order.push("b"));
  h.release();
  check("hold: a change made by a released one runs at once (nothing held any more)", order, ["a", "c", "b"]);
}

// ── 10. the wiring (text pins) ──
{
  const us = text("src/components/studio/play/session/useSessions.ts");
  const read = us.slice(us.indexOf("const early = studio === \"all\" ? takeStarted(who, kept) : null;"), us.indexOf("}, [studio, who, key]);"));
  check("wiring: the kept answer is taken for the same keeper + kept session, the unified Studio only", read.includes("const prior = studio === \"all\" ? takeOpenKept(who, kept) : null;"), true);
  check("wiring: the kept paint waits for what is queued (a fresh answer in hand paints instead)", /setTimeout\(\(\) => \{\s*if \(!live \|\| answered\) return;\s*painted = true;/.test(read), true);
  check("wiring: the fresh read is ALWAYS made (no branch skips it)", /\n    \(early \? early\.catch\(\(\) => call<StudioOpen>\(url\)\) : call<StudioOpen>\(url\)\)\n/.test(read), true);
  check("wiring: after a kept paint the fresh answer replaces it; else primed as before", read.includes("if (painted) refreshOpen(p);\n        else if (p) primeOpen(p);"), true);
  check("wiring: the fresh sessions replace the kept list (no merge)", (read.match(/setList\(b\.sessions\);/g) ?? []).length, 1);
  check("wiring: a failed or late fresh read leaves nothing kept standing", /if \(painted\) \{\s*refreshOpen\(null\);/.test(read) && read.includes(".catch(unread);") && read.includes("setTimeout(() => unread("), true);
  check("wiring: a late fresh answer is ignored once the failure path ran", read.includes(".then((b) => {\n        if (answered) return;"), true);
  const leave = us.slice(us.indexOf("const end = visitBegan();"), us.indexOf("}, [studio, who]);"));
  check("wiring: the leave read runs in the cleanup, for the session open on leaving, not on a keeper change", [leave.includes("return () => {\n      end();\n      if (whoNow.current !== who) return;"), leave.includes("const keptNow = keptSessionOf(studio, who);"), leave.includes("leaveRead(who, keptNow,")], [true, true, true]);
  check("wiring: the session changes wait while a kept answer shows", ["add: () => at(", "rename: (id: string, name: string) => at(", "clear: (id: string) => at(", "remove: (id: string) => at(", "removeTries: (id: string, keys: readonly string[]) => at(", "setMine: (on: boolean) => at("].every((x) => us.includes(x)), true);
  check("wiring: the held changes are made once the fresh answer is in (the effect on freshIn releases)", /useEffect\(\(\) => \{\s*if \(freshIn\) hold\.release\(\);\s*\}, \[freshIn, hold\]\);/.test(us), true);
  check("wiring: freshIn moves after a painted fresh answer and after a failed one", [read.includes("if (painted) setFreshIn((n) => n + 1);"), /if \(painted\) \{\s*refreshOpen\(null\);\s*setFreshIn\(\(n\) => n \+ 1\);/.test(read)], [true, true]);
  check("wiring: the kept paint starts holding; a read that went away drops what it held; every change goes through the hold", [read.includes("hold.start();"), read.includes("if (painted && !answered) hold.drop();"), us.includes("const at = (run: () => void) => hold.at(run);")], [true, true, true]);
  check("wiring: only a session PICKED while the kept answer showed stays open over the fresh one", [us.includes("if (hold.holding()) picked.current = true;"), read.includes("const stay = painted && picked.current;")], [true, true]);
  check("wiring: the hook hands out the waiting ones", us.includes("add: later.add, rename: later.rename, clear: later.clear, remove: later.remove, removeTries: later.removeTries, running, adopt };"), true);
  const runs = text("src/components/studio/play/useStudioRuns.ts");
  check("wiring: the strip reads its first page again on a fresh answer", runs.includes("}, [key, page, sid, earlier, cleared, mergedIds, epoch]);") && runs.includes("const epoch = useOpenEpoch();"), true);
  const tries = text("src/components/blueprints/useTries.ts");
  check("wiring: the states put the fresh ones over the covered ids", [tries.includes("}, [key, tick, epoch]);"), tries.includes("const f = peekFresh(list, replaced);"), tries.includes("const covered = f.all ? list : f.covered;"), tries.includes("setById((prev) => freshOver(prev, covered, f.byId));")], [true, true, true, true]);
  check("wiring: a covered id's settled mark comes from the fresh state only (un-set, then set when it is done or failed)", /for \(const id of covered\) \{\s*settled\.current\.delete\(id\);\s*delete missing\.current\[id\];\s*const v = f\.byId\[id\];\s*if \(v && \(v\.status === "done" \|\| v\.status === "failed"\)\) settled\.current\.add\(id\);/.test(tries), true);
  const kept = text("src/components/studio/play/openKept.ts");
  check("wiring: sessionStorage, never localStorage", [kept.includes("window.sessionStorage"), kept.includes("localStorage")], [true, false]);
  check("wiring: no server, no write: the kept module never fetches", /\bfetch\(/.test(kept), false);
}

// ── 11. OP9 (vii): the router keeps a page 180 s (his yes 04:43Z) — the kept paint shows on a return only while the
// router still has the Studio's page; the lock window is written beside the value ──
{
  const cfg = text("next.config.ts");
  const m = /staleTimes: \{ dynamic: (\d+), static: (\d+) \}/.exec(cfg);
  check("staleTimes: dynamic 180 and static 180, set once", [m ? [+m[1], +m[2]] : null, (cfg.match(/staleTimes/g) ?? []).length], [[180, 180], 1]);
  check("staleTimes: the comment names the 180 s and the lock window", [cfg.includes("180 s for every page (dynamic was 30)"), cfg.includes("The lock window: a cached return makes no server request"), cfg.includes("every /api route still refuses it at once")], [true, true, true]);
}

console.log(`studio-open-kept golden: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
