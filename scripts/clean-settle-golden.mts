// OP10 (2026-12-08, LIB-4): while a Clean outfits batch runs, the Library (≈ 750 kB, 0.6–0.8 s a read, measured live) and the
// pairs are read again at most once per SETTLE_READ_MS, and once at the batch's end — not once per settled photo.
// Pins settleReadOf (src/components/library/cleanBatchModel.ts) and its one call in CleanPanel.tsx.
// Run: npm run clean-settle:golden
import { readFileSync } from "node:fs";
import * as C from "@/components/library/cleanBatchModel";

let ok = 0;
let bad = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) ok++;
  else {
    bad++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const R = (owed: boolean, settled: number, busy: boolean, lastAt: number, now: number) => C.settleReadOf({ owed, settled, busy, lastAt, now });

check("(a) 15 s", C.SETTLE_READ_MS, 15000);
check("(b) nothing settled, nothing owed → no read, whatever the clock", [R(false, 0, true, 0, 1e9), R(false, 0, false, 0, 1e9)], [{ read: false, owed: false }, { read: false, owed: false }]);
check("(b) the first photo since the mount (lastAt 0) → read at once", R(false, 1, true, 0, 100_000), { read: true, owed: false });
check("(b) settled 4 s after a read, batch still busy → owed, no read", R(false, 1, true, 100_000, 104_000), { read: false, owed: true });
check("(b) owed, 14.999 s after → still owed; 15 s after → read", [R(true, 0, true, 100_000, 114_999), R(true, 0, true, 100_000, 115_000)], [{ read: false, owed: true }, { read: true, owed: false }]);
check("(b) the batch ends (nothing busy) with a read owed → read at once, even 1 s after the last", R(true, 0, false, 100_000, 101_000), { read: true, owed: false });
check("(b) the last photo settles as the batch ends → read at once", R(false, 1, false, 100_000, 101_000), { read: true, owed: false });
check("(b) nothing owed when the batch ends → no read", R(false, 0, false, 100_000, 101_000), { read: false, owed: false });

// (c) a 100-photo batch, one photo settling per 4 s poll (the slowest case for the old rule: a read per photo)
function simulate(settleAt: (tick: number) => number, ticks: number) {
  let owed = false;
  let lastAt = 0;
  let reads = 0;
  let settledTotal = 0;
  let lastReadTick = -1;
  for (let t = 1; t <= ticks; t++) {
    const now = 1_000_000 + t * C.CLEAN_POLL_MS;
    const settled = settleAt(t);
    settledTotal += settled;
    const busy = t < ticks;
    const r = C.settleReadOf({ owed, settled, busy, lastAt, now });
    owed = r.owed;
    if (r.read) {
      reads++;
      lastAt = now;
      lastReadTick = t;
    }
  }
  return { reads, settledTotal, owedAtEnd: owed, readOnLastTick: lastReadTick === ticks };
}
check("(c) 100 photos, one per poll (400 s): 100 reads before → 26, the last on the batch's end", simulate(() => 1, 100), { reads: 26, settledTotal: 100, owedAtEnd: false, readOnLastTick: true });
check("(c) 100 photos settling in 3 polls: 3 reads at most → 2", simulate((t) => (t <= 3 ? [0, 40, 40, 20][t] : 0), 3), { reads: 2, settledTotal: 100, owedAtEnd: false, readOnLastTick: true });
check("(c) a single photo: one read, at once", simulate((t) => (t === 1 ? 1 : 0), 1), { reads: 1, settledTotal: 1, owedAtEnd: false, readOnLastTick: true });

// (d) the wiring: the one Library read of the poll goes through settleReadOf; the read time is kept
const panel = readFileSync(new URL("../src/components/library/CleanPanel.tsx", import.meta.url), "utf8");
check("(d) CleanPanel: settleReadOf decides; the read stamps readAt; the pairs dropped with it; no other refresh in the poll", [
  /const r = settleReadOf\(\{ owed: readOwed\.current, settled: settled\.done\.length, busy, lastAt: readAt\.current, now: Date\.now\(\) \}\);\s*readOwed\.current = r\.owed;\s*if \(r\.read\) \{\s*readAt\.current = Date\.now\(\);\s*invalidate\(OUTFIT_PAIRS_KEY\);\s*void libNow\.current\.refresh\(true\);/.test(panel),
  (panel.match(/libNow\.current\.refresh\(/g) ?? []).length,
], [true, 1]);

console.log(`${ok}/${ok + bad} OK`);
if (bad) process.exit(1);
