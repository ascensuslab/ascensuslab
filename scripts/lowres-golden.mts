// The 480p warning's rule (src/lib/models/lowRes.ts): when Generate asks first. Pure, offline.
//   npx tsx scripts/lowres-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import type { FieldSpec } from "@/lib/models/types";

const { lowResCheck } = await import("@/lib/models/lowRes");

const res = (values: string[], def = values[0]): FieldSpec => ({ name: "resolution", label: "Resolution", description: "", kind: "select", required: false, default: def, options: values.map((v) => ({ value: v, label: v })) });
const dur = (def: number, options?: number[]): FieldSpec => ({ name: "duration", label: "Duration", description: "", kind: options ? "select" : "integer", required: false, default: def, ...(options ? { options: options.map((v) => ({ value: v, label: String(v) })) } : {}) });
const wan = [res(["480p", "720p", "1080p"]), dur(-1, [-1, 5, 10, 15])];

let bad = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` — got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};
const up = (v: string, label = v) => ({ field: "resolution", up: v, upLabel: label });

eq("480p + Smart length asks, offers 720p", lowResCheck(wan, { resolution: "480p", duration: -1 }), up("720p"));
eq("480p + 10 s asks", lowResCheck(wan, { resolution: "480p", duration: 10 }), up("720p"));
eq("480p + 5 s is a test: no ask", lowResCheck(wan, { resolution: "480p", duration: 5 }), null);
eq("480p + 3 s is a test: no ask", lowResCheck(wan, { resolution: "480p", duration: "3" }), null);
eq("720p: no ask", lowResCheck(wan, { resolution: "720p", duration: 10 }), null);
eq("1080p: no ask", lowResCheck(wan, { resolution: "1080p", duration: -1 }), null);
eq("unset resolution falls back to the default (480p) and asks", lowResCheck(wan, { duration: 10 }), up("720p"));
eq("unset duration falls back to the default (Smart) and asks", lowResCheck(wan, { resolution: "480p" }), up("720p"));
eq("upper-case values keep the model's own spelling", lowResCheck([res(["480P", "720P"]), dur(10)], { resolution: "480P" }), up("720P", "720p"));
eq("no 720p: the next step up", lowResCheck([res(["480p", "1080p"]), dur(10)], { resolution: "480p" }), up("1080p"));
eq("only 480p: nothing to offer, no ask", lowResCheck([res(["480p"]), dur(10)], { resolution: "480p" }), null);
eq("no resolution field: no ask", lowResCheck([dur(10)], { duration: 10 }), null);
eq("a model with no duration field asks at 480p", lowResCheck([res(["480p", "720p"])], { resolution: "480p" }), up("720p"));
eq("a hidden resolution field: no ask", lowResCheck([{ ...res(["480p", "720p"]), hidden: true }, dur(10)], { resolution: "480p" }), null);

console.log(bad ? `\n${bad} failed` : "\nall passed");
process.exit(bad ? 1 : 0);
