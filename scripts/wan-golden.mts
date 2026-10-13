// Gate A of the Wan 3.0 port (docs/WAN30_PORT.md): the TypeScript composer must reproduce the six
// golden prompts of WAN3.0/prompts/wan30-replace-template/golden BYTE FOR BYTE (trailing newline
// included) and their upload order (subject = char + 1). Offline, free, no network.
//   npm run wan:golden        exit 0 = 6/6; otherwise a unified diff per failing case, exit 1
// Then (2026-09-30, per-clip Misc) its own block, "N/N bulk per-clip checks": batch-wan's pure parts for a clip's
// own references (bulkClipChecks at the end) — the prompt cases above are not touched by it; both must pass.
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
const bulk = await bulkClipChecks();
process.exit(all && bulk ? 0 : 1);

// ── Bulk › Clips: a clip's own references (per-clip Misc, 2026-09-30) ─────────────────────────
// batch-wan's pure parts (docs/CHARACTERS_BULK_WAN.md "Per-clip Misc"; opus5-changes/2026-09-30-bulk-clip-misc):
// readClipLooks → resolveClipLooks → the item snapshot → wanItemJob (the tokens renumber per clip; the
// per-clip checkJob). (The Reuse round trip through Bulk's monitor and staging went with Bulk — U8.)
// The prompt cases above are untouched; this block prints its own count. Offline, pure.
async function bulkClipChecks(): Promise<boolean> {
  const { checkJob, uploads: ups } = await import("@/lib/wan/compose");
  const { clipLookIds, readClipLooks, resolveClipLooks, wanItemJob } = await import("@/lib/bulkWan");
  type WanItemParams = import("@/lib/bulkWan").WanItemParams;
  type WanBatchParams = import("@/lib/bulkWan").WanBatchParams;
  let pass = 0, total = 0;
  const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const ok = (name: string, cond: boolean, got?: unknown) => {
    total++;
    if (cond) pass++;
    else console.log(`  FAIL  bulk · ${name}${got === undefined ? "" : `\n        got ${JSON.stringify(got)}`}`);
  };
  const S = "https://storage.realstagram.ai";
  const U = "11111111-1111-4111-8111-111111111111";
  const pic = (n: string) => `${S}/wardrobe/${U}/misc/${n}.jpg`;
  const BAG = { url: pic("bag"), label: "the red bag" };
  const HAT = { url: pic("hat"), name: "hat.jpg", label: "the straw hat" };
  const SHOES = { url: pic("shoes"), label: "the white sneakers" };
  const lbl = (i: number) => `Clip ${i + 1}`;
  const errOf = (r: { ok: boolean; error?: string }) => (r.ok ? null : r.error);

  // A · readClipLooks: overrides.props
  const r0 = readClipLooks([{}, { overrides: null }, { overrides: { outfitId: null } }], lbl);
  ok("A absent / null overrides / looks only → no props key", r0.ok && eq(r0.looks, [{}, {}, { outfitId: null }]), r0);
  const r1 = readClipLooks([{ overrides: { props: [] } }], lbl);
  ok("A props [] → the clip's own, empty", r1.ok && eq(r1.looks[0], { props: [] }), r1);
  const r2 = readClipLooks([{ overrides: { props: [{ ...BAG, label: "  the red bag  " }, HAT] } }], lbl);
  ok("A props list → read as readWanProps reads it (label trimmed, name kept)", r2.ok && eq(r2.looks[0].props, [BAG, HAT]), r2);
  const r3 = readClipLooks([{ overrides: { outfitId: null, backgroundId: U, props: [SHOES] } }], lbl);
  ok("A props beside a look", r3.ok && eq(r3.looks[0], { outfitId: null, backgroundId: U, props: [SHOES] }), r3);
  ok("A clipLookIds ignores the references", r3.ok && eq(clipLookIds(r3.looks), [U]));
  const LIST_ERR = "the references must be a list of pictures (an empty list = none).";
  ok("A props null → 400 (absent = the batch's, [] = none)", errOf(readClipLooks([{ overrides: { props: null } }], lbl)) === `Clip 1: ${LIST_ERR}`);
  ok("A props not a list → 400", errOf(readClipLooks([{}, { overrides: { props: { url: BAG.url, label: "x" } } }], lbl)) === `Clip 2: ${LIST_ERR}`);
  const seven = Array.from({ length: 7 }, (_, i) => ({ url: pic(`p${i}`), label: `thing ${i}` }));
  ok("A 7 references → 400 with the clip", errOf(readClipLooks([{}, { overrides: { props: seven } }], lbl)) === "Clip 2: a job takes at most 6 references.");
  ok("A not our file → 400", errOf(readClipLooks([{ overrides: { props: [{ url: "https://evil.example/x.jpg", label: "x" }] } }], lbl)) === "Clip 1: reference 1 must be one of your uploaded files.");
  ok("A a label with @ → 400 (PROP_LABEL_ERROR)", errOf(readClipLooks([{ overrides: { props: [{ url: BAG.url, label: "see @Image2" }] } }], lbl)) === "Clip 1: give the reference a short label, e.g. 'the red Porsche'.");
  ok("A no picture → 400", /^Clip 1: reference 1 /.test(errOf(readClipLooks([{ overrides: { props: [{ label: "the bag" }] } }], lbl)) ?? ""));
  ok("A the route's clip label (a named clip)", errOf(readClipLooks([{ overrides: { props: 5 } }], () => `"IMG_1.mov"`)) === `"IMG_1.mov": ${LIST_ERR}`);

  // B · resolveClipLooks: the props go into the item snapshot as read (no wardrobe read)
  const looks = [{}, { props: [HAT, SHOES] }, { props: [] }];
  const res = resolveClipLooks(looks, [], lbl);
  ok("B absent → no props key; a list → the snapshot; [] → []", res.ok && eq(res.params, [{}, { props: [HAT, SHOES] }, { props: [] }]), res);
  if (res.ok) {
    looks[1].props!.push(BAG);
    ok("B the snapshot is a copy", res.params[1].props!.length === 2);
  }

  // C · the item snapshot (the route: `Object.assign(p, looks.params[i])`) → wanItemJob
  const batch: Pick<WanBatchParams, "character" | "background" | "notes" | "extra" | "describe" | "props"> = {
    character: {
      name: "Aria", gender: "woman", face: { url: `${S}/f.jpg` }, body: { url: `${S}/b.jpg` }, expressions: { url: `${S}/e.jpg` },
      outfit: { url: `${S}/wardrobe/${U}/outfit/dress.jpg`, name: "dress" },
    },
    background: { url: `${S}/wardrobe/${U}/background/bg.jpg` }, notes: "", extra: "", describe: false, props: [BAG],
  };
  const item = (p: WanItemParams) => ({ source_url: `${S}/uploads/${U}/c.mp4`, params: p });
  const toks = (p: WanItemParams) => ups(wanItemJob(item(p), batch)).map((u) => `${u.token}:${u.role}${u.role === "prop" ? `=${u.label}` : ""}`).join(" ");
  ok("C absent → the batch's references", eq(wanItemJob(item({}), batch).props, [BAG]));
  ok("C own list → instead of the batch's (replace, not append)", eq(wanItemJob(item({ props: [HAT, SHOES] }), batch).props, [HAT, SHOES]));
  ok("C own [] → no references at all", !("props" in wanItemJob(item({ props: [] }), batch)));
  ok("C the batch snapshot is not mutated", eq(batch.props, [BAG]));
  ok("C tokens: the batch's → @Image7", toks({}) === "@Video1:video @Image1:face @Image2:body @Image3:expressions @Image4:outfit @Image5:background @Image6:prop=the red bag", toks({}));
  ok("C tokens: own two → @Image6, @Image7", toks({ props: [HAT, SHOES] }).endsWith("@Image5:background @Image6:prop=the straw hat @Image7:prop=the white sneakers"), toks({ props: [HAT, SHOES] }));
  ok("C tokens renumber per clip: no outfit + own → @Image5", toks({ outfit: null, props: [HAT] }).endsWith("@Image3:expressions @Image4:background @Image5:prop=the straw hat"), toks({ outfit: null, props: [HAT] }));
  ok("C an older batch without props + own → the own", eq(wanItemJob(item({ props: [HAT] }), { ...batch, props: undefined }).props, [HAT]));
  // the per-clip 10-picture cap: face + body + expressions + outfit + background + 6 own = 11
  const six = seven.slice(0, 6);
  let cap = "";
  try {
    checkJob(wanItemJob(item({ props: six }), batch));
  } catch (e) {
    cap = e instanceof Error ? e.message : String(e);
  }
  ok("C 6 own references + 5 pictures → the clip's own 10-picture refusal", /^This job needs 11 pictures; Wan 3\.0 takes at most 10\. .*references: 6\)$/.test(cap), cap);
  let fine = true;
  try {
    checkJob(wanItemJob(item({ props: six, outfit: null }), batch));
  } catch {
    fine = false;
  }
  ok("C the same six with no outfit → 10 pictures, fine", fine);

  // (D · Reuse and E / F · the staging — Bulk's batchData / useBulkStaging — went with Bulk, Hairline U8 2026-10-13;
  // batch-wan's pure parts in lib/bulkWan stay: the MCP's carousel batches build on them)

  console.log(`${pass}/${total} bulk per-clip checks (Misc per clip · batch-wan's pure parts)${pass === total ? "" : " — FAILED"}`);
  return pass === total;
}
