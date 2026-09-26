// Gate A of the Wan 3.0 port (docs/WAN30_PORT.md): the TypeScript composer must reproduce the six
// golden prompts of WAN3.0/prompts/wan30-replace-template/golden BYTE FOR BYTE (trailing newline
// included) and their upload order (subject = char + 1). Offline, free, no network.
//   npm run wan:golden        exit 0 = 6/6; otherwise a unified diff per failing case, exit 1
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { compose } from "@/lib/wan/compose";
import type { WanJob } from "@/lib/wan/types";

type Case = { name: string; about: string; job: WanJob };
type Upload = { token: string; role: string; subject: number | null };
const DIR = fileURLToPath(new URL("../src/lib/wan/golden/", import.meta.url));
const cases = JSON.parse(readFileSync(DIR + "cases.json", "utf8")) as Case[];
const expected = JSON.parse(readFileSync(DIR + "expected_uploads.json", "utf8")) as Record<string, Upload[]>;

/** A unified diff of two texts, by line (LCS), with 3 lines of context. */
function unifiedDiff(a: string, b: string, aName: string, bName: string): string {
  const A = a.split("\n"), B = b.split("\n");
  const L = A.map(() => new Array<number>(B.length + 1).fill(0));
  L.push(new Array<number>(B.length + 1).fill(0));
  for (let i = A.length - 1; i >= 0; i--) {
    for (let j = B.length - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  }
  const ops: { t: " " | "-" | "+"; line: string; ai: number; bi: number }[] = [];
  for (let i = 0, j = 0; i < A.length || j < B.length;) {
    if (i < A.length && j < B.length && A[i] === B[j]) ops.push({ t: " ", line: A[i], ai: i++, bi: j++ });
    else if (i < A.length && (j === B.length || L[i + 1][j] >= L[i][j + 1])) ops.push({ t: "-", line: A[i], ai: i++, bi: j });
    else ops.push({ t: "+", line: B[j], ai: i, bi: j++ });
  }
  const out = [`--- ${aName}`, `+++ ${bName}`];
  for (let k = 0; k < ops.length;) {
    if (ops[k].t === " ") { k++; continue; }
    let last = k; // changes at most 6 context lines apart share a hunk
    for (let j = k + 1; j < ops.length && j - last <= 6; j++) if (ops[j].t !== " ") last = j;
    const start = Math.max(0, k - 3), end = Math.min(ops.length, last + 4);
    const hunk = ops.slice(start, end);
    out.push(`@@ -${hunk[0].ai + 1},${hunk.filter((o) => o.t !== "+").length} +${hunk[0].bi + 1},${hunk.filter((o) => o.t !== "-").length} @@`);
    out.push(...hunk.map((o) => o.t + o.line));
    k = end;
  }
  return out.join("\n");
}

let promptsOk = 0, ordersOk = 0;
console.log(`wan golden · src/lib/wan/golden · ${cases.length} cases`);
for (const c of cases) {
  const want = readFileSync(`${DIR}${c.name}.txt`);
  let prompt: string, uploads: Upload[];
  try {
    const out = compose(structuredClone(c.job));
    prompt = out.prompt;
    uploads = out.uploads.map((u) => ({ token: u.token, role: u.role, subject: u.char === null ? null : u.char + 1 }));
  } catch (e) {
    console.log(`  FAIL  ${c.name}: compose() threw ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`);
    continue;
  }
  const got = Buffer.from(prompt, "utf8");
  if (process.argv.includes("--update") && !got.equals(want)) {
    writeFileSync(`${DIR}${c.name}.txt`, got); // reviewed wording change: rewrite the golden (2026-09-26)
    console.log(`  UPD   ${c.name}: golden rewritten (${want.length} → ${got.length} bytes)`);
  }
  const promptOk = got.equals(want);
  const exp = expected[c.name] ?? [];
  const orderOk = uploads.length === exp.length
    && uploads.every((u, k) => u.token === exp[k].token && u.role === exp[k].role && u.subject === exp[k].subject);
  promptsOk += promptOk ? 1 : 0;
  ordersOk += orderOk ? 1 : 0;
  console.log(`  ${promptOk && orderOk ? "ok  " : "FAIL"}  ${c.name.padEnd(36)} ${got.length} bytes${promptOk ? "" : ` (golden ${want.length})`} · ${uploads.length} uploads${orderOk ? "" : " — ORDER DIFFERS"}`);
  if (!promptOk) {
    let at = 0;
    while (at < Math.min(got.length, want.length) && got[at] === want[at]) at++;
    const around = (b: Buffer) => JSON.stringify(b.subarray(Math.max(0, at - 40), at + 40).toString("utf8"));
    console.log(`        first difference at byte ${at}\n        golden:    ${around(want)}\n        compose(): ${around(got)}`);
    console.log(unifiedDiff(want.toString("utf8"), prompt, `golden/${c.name}.txt`, "compose()").replace(/^/gm, "        "));
  }
  if (!orderOk) console.log(`        golden:    ${JSON.stringify(exp)}\n        compose(): ${JSON.stringify(uploads)}`);
}
const all = promptsOk === cases.length && ordersOk === cases.length && cases.length > 0;
console.log(`${promptsOk}/${cases.length} prompts byte for byte · ${ordersOk}/${cases.length} upload orders${all ? "" : " — FAILED"}`);
process.exit(all ? 0 : 1);
