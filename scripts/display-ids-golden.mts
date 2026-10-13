// Display ids golden (slice U1, 2026-10-12 — Hairline README "Interactions & behaviour": "ids are the hand-off to the
// agent"; src/lib/displayIds.ts): offline, pure.
//   runShortId — the first 4 hex of the run's UUID, lower case, dashes skipped
//   outputDisplayId — "{run}/c-NNN" for a clip and "{run}/p-NNN" for a picture in a multi-output run; the run id alone for
//   a single-output run; the row's own first 4 hex without a run
//                                                                       npm run display-ids:golden   (exit 0 = N/N OK)
import { outputDisplayId, runShortId } from "@/lib/displayIds";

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

const RUN = "fde5da06-1561-40dd-895b-802e50eb08f7";
const ROW = "9a31c0de-0000-4000-8000-000000000001";

check("runShortId: the README's example", runShortId(RUN), "fde5");
check("runShortId: upper case → lower", runShortId(RUN.toUpperCase()), "fde5");
check("runShortId: a uuid whose 4th char sits past a dash", runShortId("ab1-2c3d"), "ab12");
check("runShortId: only hex counts", runShortId("zz-c1e4a0"), "c1e4");

check("clip 8 of a 28-output run", outputDisplayId({ rowId: ROW, picture: false, n: 8 }, { id: RUN, outputs: 28 }), "fde5/c-008");
check("picture 3 of a 4-output run", outputDisplayId({ rowId: ROW, picture: true, n: 3 }, { id: "41d2aaaa-0000-4000-8000-000000000000", outputs: 4 }), "41d2/p-003");
check("the 3-digit pad stops at 3 (item 186)", outputDisplayId({ rowId: ROW, picture: false, n: 186 }, { id: RUN, outputs: 186 }), "fde5/c-186");
check("item 1000 keeps every digit", outputDisplayId({ rowId: ROW, picture: false, n: 1000 }, { id: RUN, outputs: 1200 }), "fde5/c-1000");
check("a single-output run: the run id alone", outputDisplayId({ rowId: ROW, picture: false, n: 1 }, { id: "b07e1111-0000-4000-8000-000000000000", outputs: 1 }), "b07e");
check("a single-output picture run: the run id alone too", outputDisplayId({ rowId: ROW, picture: true, n: 1 }, { id: "31ce1111-0000-4000-8000-000000000000", outputs: 1 }), "31ce");
check("no run: the row's own first 4 hex", outputDisplayId({ rowId: ROW, picture: false, n: 1 }, null), "9a31");
check("no run (undefined) the same", outputDisplayId({ rowId: ROW, picture: true, n: 1 }, undefined), "9a31");
check("a zero / bad place is item 1", outputDisplayId({ rowId: ROW, picture: false, n: 0 }, { id: RUN, outputs: 2 }), "fde5/c-001");

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
