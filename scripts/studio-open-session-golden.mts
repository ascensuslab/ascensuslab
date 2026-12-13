// OP9 A1 (2026-12-08, his answer: "switch to the try's own session"): where a try opened by its link (?open=) is shown,
// and that it shows there. `npm run studio-open-session:golden`.
import { readFileSync } from "node:fs";
import { holderOf, inSession, isOut, outOfStrip, sessionOfOpened, shownInSession, unvisited, visitOf, withOut, type StudioSession } from "../src/lib/studio/session";

let pass = 0, fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); }
};
const A = "aaaaaaaa-0000-4000-8000-000000000001"; // Session 1 (earlier), image
const B = "bbbbbbbb-0000-4000-8000-000000000002"; // video, cleared at 500, one try taken out
const C = "cccccccc-0000-4000-8000-000000000003"; // image, holds a merged earlier id
const M = "dddddddd-0000-4000-8000-000000000004"; // merged into C
const GONE = "eeeeeeee-0000-4000-8000-000000000005"; // a deleted session
const s = (id: string, more: Partial<StudioSession> = {}): StudioSession => ({ id, name: id.slice(0, 4), studio: "image", earlier: false, at: 1, ...more });
const all = [s(A, { earlier: true }), s(B, { studio: "video", cleared: 500, out: ["r-out"] }), s(C, { mergedIds: [M] })];

// the try's own session
check("stamped: its session, from another open one", sessionOfOpened(B, all, C), B);
check("stamped, already open: stays", sessionOfOpened(C, all, C), C);
check("stamp case does not matter", sessionOfOpened(B.toUpperCase(), all, A), B);
check("a merged id: the session that folded it in", sessionOfOpened(M, all, A), C);
// no stamp: the first session (the open one if it is a first session)
check("no stamp: the first session", sessionOfOpened(null, all, C), A);
check("no stamp, undefined too", sessionOfOpened(undefined, all, B), A);
const twoFirst = [s(A, { earlier: true }), s(B, { earlier: true, studio: "video" })];
check("no stamp, the open one is a first session: stays", sessionOfOpened(null, twoFirst, B), B);
check("no stamp, no first session left: the open one", sessionOfOpened(null, [s(B), s(C)], B), B);
// a session no tab holds: deleted, or another Studio's (scope)
check("deleted session: the open one", sessionOfOpened(GONE, all, B), B);
check("deleted session, kept id gone too: the newest (useSessions' rule)", sessionOfOpened(GONE, all, "nope"), C);
check("deleted session, nothing kept: the newest", sessionOfOpened(GONE, all, null), C);
const imageOnly = all.filter((x) => x.studio === "image");
check("image scope, a video session's try: the open one", sessionOfOpened(B, imageOnly, A), A);
check("video scope list, its try: its session", sessionOfOpened(B, all.filter((x) => x.studio === "video"), null), B);
// BS1 (12-13): which session holds a try — none = its session is gone: it joins the session you are in (adopt)
const idOf = (x: StudioSession | null) => x?.id ?? null;
check("holderOf: its stamp's; a folded id's; a deleted one's none", [idOf(holderOf(B, all)), idOf(holderOf(M, all)), idOf(holderOf(GONE, all))], [B, C, null]);
check("holderOf: no stamp → a first session (the open one when it is one); none left → none", [
  idOf(holderOf(null, all)),
  idOf(holderOf(null, twoFirst, B)),
  idOf(holderOf(undefined, [s(B), s(C)], B)),
], [A, B, null]);
// unread / empty: no switch (the strip shows every try)
check("sessions unread: null", sessionOfOpened(B, null, null), null);
check("sessions empty: null", sessionOfOpened(B, [], A), null);

// shown there: cleared, taken out — BEFORE the open: the opened try shows in the session it was opened into, and only
// there; a Clear or a Remove pressed AFTER the open treats it like any other try
const fB = { id: B, earlier: false, cleared: 500, out: ["r-out"] };
const old = { id: "r-old", session: B, at: 100 };
const OPEN_AT = 1000;
const v = (id: string, f: { out?: string[] } = fB) => visitOf(id, f, OPEN_AT);
check("visitOf: the time + its keys already out (id and takes; not another run's)", visitOf("r-out", { out: ["r-out", "r-out#2", "r-outer", "x#1"] }, 7), { at: 7, out: ["r-out", "r-out#2"] });
check("visitOf: no session / nothing out", [visitOf("r", null, 1), visitOf("r", {}, 1)], [{ at: 1, out: [] }, { at: 1, out: [] }]);
check("made before the clear: not in the session", inSession(old, fB), false);
check("…but opened by its link after that clear: shown", shownInSession({ ...old, visit: v("r-old") }, fB), true);
check("…and a Clear pressed AFTER the open takes it out", shownInSession({ ...old, visit: v("r-old") }, { ...fB, cleared: 1500 }), false);
check("…a Clear at the very moment of the open counts as after", shownInSession({ ...old, visit: v("r-old") }, { ...fB, cleared: OPEN_AT }), false);
check("a try made after a later clear stays (as any try)", shownInSession({ id: "n", session: B, at: 2000, visit: v("n") }, { ...fB, cleared: 1500 }), true);
check("opened into B, another session open: not shown", shownInSession({ ...old, visit: v("r-old") }, { id: C, earlier: false }), false);
check("opened from no stamp into A: shown in A", shownInSession({ id: "r0", session: A, at: 1, visit: visitOf("r0", null, OPEN_AT) }, { id: A, earlier: true }), true);
check("taken out: left out", outOfStrip(fB, { id: "r-out" }), true);
check("taken out, a take's key: left out", outOfStrip({ out: ["r-out#2"] }, { id: "r-out", key: "r-out#2" }), true);
check("taken out before the open, then opened: kept", outOfStrip(fB, { id: "r-out", key: "r-out#1", visit: v("r-out") }), false);
check("a take out before the open: kept; another take removed after: left out", [
  outOfStrip({ out: ["r#2", "r#1"] }, { id: "r", key: "r#2", visit: v("r", { out: ["r#2"] }) }),
  outOfStrip({ out: ["r#2", "r#1"] }, { id: "r", key: "r#1", visit: v("r", { out: ["r#2"] }) }),
], [false, true]);
check("Removed AFTER the open (not out at the open): left out", outOfStrip(fB, { id: "r-out", visit: v("r-out", { out: [] }) }), true);
{
  // out before the open, opened, removed again (withOut leaves `out` as it was): left out — whole try and one take
  const out = ["r", "q#1"];
  const vr = visitOf("r", { out }, 1000), vq = visitOf("q", { out }, 1000);
  const after = withOut(out, ["r", "q#1"]);
  check("out before, opened: kept", [outOfStrip({ out }, { id: "r", visit: vr }), outOfStrip({ out }, { id: "q", key: "q#1", visit: vq })], [false, false]);
  check("out before the open, opened, removed again: left out", [
    outOfStrip({ out: after }, { id: "r", visit: unvisited(vr, ["r", "q#1"]) }),
    outOfStrip({ out: after }, { id: "q", key: "q#1", visit: unvisited(vq, ["r", "q#1"]) }),
  ], [true, true]);
  check("unvisited: other keys stay overlooked; none named → the same visit", [unvisited({ at: 1, out: ["a", "a#2"] }, ["a"]).out, unvisited(vr, ["zz"]) === vr], [["a#2"], true]);
}
check("not out: kept", outOfStrip(fB, { id: "r-new" }), false);
check("no visit, no change: shownInSession = inSession", [
  { id: "x", session: B, at: 600 }, { id: "x", session: B, at: 400 }, { id: "x", session: null, at: 600 }, { id: "r-out", session: B, at: 600 },
].map((t) => [shownInSession(t, fB), inSession(t, fB)]), [[true, true], [false, false], [false, false], [false, false]]);
check("no visit: outOfStrip = isOut", [["r-out", undefined], ["r-out", "r-out#1"], ["q", "q#1"]].map(([id, key]) => outOfStrip(fB, { id: id!, key }) === isOut(fB, id!, key)), [true, true, true]);

// the hand-off: once per hand-off, through the sessions, never straight into the strip
const src = readFileSync(new URL("../src/components/studio/play/StudioPlay.tsx", import.meta.url), "utf8");
// NT1 repin (12-12): ?show=<run> (a click on the running-jobs tray) goes through setOpened too, try + carousel
check("open path waits for the sessions (setOpened, four times: ?open= try + carousel, ?show= try + carousel)", (src.match(/setOpened\(\{|setOpened\(t\.model|setOpened\(t\)/g) ?? []).length, 4);
check("no opened try added straight to the strip", /addTryRef\.current\(t\.model|addTryRef\.current\(\{ id: runId/.test(src), false);
// once per hand-off, keyed by the opened object: the same run opened again later (after a tab tap) switches again
check("once per hand-off (not per run id)", src.includes("openedDone.current === opened)") && src.includes("openedDone.current = opened;") && !src.includes("openedDone.current === opened.id"), true);
check("a Remove ends the exemption for its keys", src.includes("sessions.removeTries(open.id, [...picked]);\n                            runs.unvisit([...picked]);"), true);
check("the visit carries the time and the keys out at the open", src.includes("visit: visitOf(opened.id, sessList.find((x) => x.id === to), Date.now())"), true);
check("switch through the tabs' own pick", /if \(to && to !== sessOpenId\) pickSession\(to\);/.test(src), true);
check("the strip applies shownInSession + outOfStrip", src.includes("shownInSession(t, sf)") && src.includes("!outOfStrip(sf, t)"), true);
const runs = readFileSync(new URL("../src/components/studio/play/useStudioRuns.ts", import.meta.url), "utf8");
check("useStudioRuns' unvisit maps every visit try through unvisited", runs.includes("(t.visit ? { ...t, visit: unvisited(t.visit, keys) } : t)"), true);
check("useStudioRuns applies them too", runs.includes("shownInSession(t, filter)") && runs.includes("outOfStrip(filter, t)"), true);

console.log(`studio-open-session golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
