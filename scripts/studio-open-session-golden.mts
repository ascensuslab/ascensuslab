// OP9 A1 (2026-12-08, his answer: "switch to the try's own session"): where a try opened by its link (?open=) is shown,
// and that it shows there. `npm run studio-open-session:golden`.
import { readFileSync } from "node:fs";
import { inSession, outOfStrip, sessionOfOpened, shownInSession, type StudioSession } from "../src/lib/studio/session";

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
// unread / empty: no switch (the strip shows every try)
check("sessions unread: null", sessionOfOpened(B, null, null), null);
check("sessions empty: null", sessionOfOpened(B, [], A), null);

// shown there: cleared, taken out — the opened try shows in the session it was opened into, and only there
const fB = { id: B, earlier: false, cleared: 500, out: ["r-out"] };
const old = { id: "r-old", session: B, at: 100 };
check("made before the clear: not in the session", inSession(old, fB), false);
check("…but opened by its link: shown", shownInSession({ ...old, visit: true }, fB), true);
check("opened into B, another session open: not shown", shownInSession({ ...old, visit: true }, { id: C, earlier: false }), false);
check("opened from no stamp into A: shown in A", shownInSession({ id: "r0", session: A, at: 1, visit: true }, { id: A, earlier: true }), true);
check("taken out: left out", outOfStrip(fB, { id: "r-out" }), true);
check("taken out, a take's key: left out", outOfStrip({ out: ["r-out#2"] }, { id: "r-out", key: "r-out#2" }), true);
check("taken out but opened by its link: kept", outOfStrip(fB, { id: "r-out", key: "r-out#1", visit: true }), false);
check("not out: kept", outOfStrip(fB, { id: "r-new" }), false);
check("no visit, no change: shownInSession = inSession", [
  { id: "x", session: B, at: 600 }, { id: "x", session: B, at: 400 }, { id: "x", session: null, at: 600 }, { id: "r-out", session: B, at: 600 },
].map((t) => [shownInSession(t, fB), inSession(t, fB)]), [[true, true], [false, false], [false, false], [false, false]]);

// the hand-off: once per opened run, through the sessions, never straight into the strip
const src = readFileSync(new URL("../src/components/studio/play/StudioPlay.tsx", import.meta.url), "utf8");
check("open path waits for the sessions (setOpened, twice: try + carousel)", (src.match(/setOpened\(\{|setOpened\(t\.model/g) ?? []).length, 2);
check("no opened try added straight to the strip", /addTryRef\.current\(t\.model|addTryRef\.current\(\{ id: runId/.test(src), false);
check("once per run", src.includes("openedDone.current === opened.id") && src.includes("openedDone.current = opened.id"), true);
check("switch through the tabs' own pick", /if \(to && to !== sessOpenId\) pickSession\(to\);/.test(src), true);
check("the strip applies shownInSession + outOfStrip", src.includes("shownInSession(t, sf)") && src.includes("!outOfStrip(sf, t)"), true);
const runs = readFileSync(new URL("../src/components/studio/play/useStudioRuns.ts", import.meta.url), "utf8");
check("useStudioRuns applies them too", runs.includes("shownInSession(t, filter)") && runs.includes("outOfStrip(filter, t)"), true);

console.log(`studio-open-session golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
