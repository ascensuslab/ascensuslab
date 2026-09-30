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
// per-clip checkJob), the Reuse round trip (wanItemView / wanSeedOf → wanOverrideOfSeed → wanBatchBody).
// The prompt cases above are untouched; this block prints its own count. Offline, pure.
async function bulkClipChecks(): Promise<boolean> {
  const { checkJob, uploads: ups } = await import("@/lib/wan/compose");
  const { clipLookIds, readClipLooks, resolveClipLooks, wanItemJob } = await import("@/lib/bulkWan");
  const { wanItemView, wanSeedOf, wanBatchView } = await import("@/components/bulk/batchData");
  const { wanBatchBody, wanCleanProps, wanOverrideOfSeed, withClipPropAdded, withClipPropRemoved, withClipProps } = await import("@/components/bulk/useBulkStaging");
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

  // D · Reuse: wanItemView / wanSeedOf (an item without `props` = the batch's)
  ok("D wanItemView: own list / own [] / absent", eq(wanItemView({ props: [HAT] }).props, [HAT]) && eq(wanItemView({ props: [] }).props, []) && !("props" in wanItemView({ name: "c" })));
  ok("D wanItemView drops a malformed entry", eq(wanItemView({ props: [{ url: 5, label: "x" }, SHOES, { url: BAG.url, label: "" }] }).props, [SHOES]));
  const view = wanBatchView({ kind: "wan", characterId: "c1", characterName: "Aria", character: batch.character, outfitId: null, background: null, backgroundId: null, props: [BAG], notes: "", extra: "", describe: false, analyze: true, settings: { resolution: "480p", ratio: "adaptive", duration: "auto" }, costPerItem: 0, clips: 4 });
  const items = [
    { source_url: `${S}/c1.mp4`, params: { props: [HAT] } },
    { source_url: `${S}/c2.mp4`, params: { props: [] } },
    { source_url: `${S}/c3.mp4`, params: { name: "c3" } },
    { source_url: `${S}/c4.mp4`, params: { outfitId: null, props: [SHOES, BAG] } },
  ];
  const seed = view ? wanSeedOf(view, items) : null;
  ok("D wanSeedOf: the own lists ride in overrides[url].props", !!seed && eq(seed.overrides?.[`${S}/c1.mp4`], { props: [HAT] }) && eq(seed.overrides?.[`${S}/c2.mp4`], { props: [] }) && eq(seed.overrides?.[`${S}/c4.mp4`], { outfitId: null, props: [SHOES, BAG] }), seed?.overrides);
  ok("D wanSeedOf: a clip on the batch's list has no override; the batch's Misc stays the seed's", !!seed && !(`${S}/c3.mp4` in (seed.overrides ?? {})) && eq(seed.props, [BAG]));
  const old = view ? wanSeedOf(view, [{ source_url: `${S}/o.mp4`, params: { notes: "n" } }]) : null;
  ok("D a batch from before this slice: no props key (= the batch's)", !!old && eq(old.overrides?.[`${S}/o.mp4`], { notes: "n" }));

  // E · the client: the seed's override, the clean list, the body
  ok("E wanOverrideOfSeed: own list / own [] / absent / null", eq(wanOverrideOfSeed({ props: [HAT] })?.props, [HAT]) && eq(wanOverrideOfSeed({ props: [] })?.props, []) && !("props" in (wanOverrideOfSeed({ notes: "n" }) ?? {})) && wanOverrideOfSeed(null) === null);
  ok("E wanOverrideOfSeed: a foreign / unlabelled entry is dropped", eq(wanOverrideOfSeed({ props: [{ url: "https://evil.example/x.jpg", label: "x" }, HAT, { url: BAG.url, label: "@x" }] })?.props, [HAT]));
  ok("E wanCleanProps: ≤ 6, trimmed", eq(wanCleanProps(seven)?.length, 6) && eq(wanCleanProps([{ url: HAT.url, name: " hat.jpg ", label: " the straw hat " }]), [HAT]) && wanCleanProps("x") === undefined);
  const character = {
    id: "c1", user_id: U, name: "Aria", gender: "woman" as const, template_id: null, notes: "", extra: "", settings: {}, default_outfit_id: null,
    avatar_url: null, created_at: "", updated_at: "", assets: { face: [], body: [], expressions: [] }, default_outfit: null,
  };
  const form = {
    characterId: "c1", outfitId: undefined, backgroundId: null, notes: "", extra: "", describe: false, analyze: true,
    settings: { resolution: "480p" as const, ratio: "adaptive" as const, duration: "auto" as const, audio: true },
    props: [{ uid: "b1", url: BAG.url, label: BAG.label }, { uid: "b2", url: "", label: "still uploading" }], refPicks: {},
  };
  const clip = (id: string) => ({ id, url: `${S}/uploads/${U}/${id}.mp4`, name: `${id}.mp4`, duration: 6, width: 720, height: 1280 });
  const body = wanBatchBody({
    form, character, wardrobe: [],
    clips: ["c1", "c2", "c3", "c4"].map(clip),
    overrides: {
      c1: { on: false, notes: "", extra: "", duration: null, props: [HAT] },
      c2: { on: false, notes: "", extra: "", duration: null, props: [] },
      c4: { on: true, notes: "wet hair", extra: "", duration: null, outfitId: null, props: [SHOES, BAG] },
    },
  });
  ok("E wanBatchBody: the batch's Misc = its ready references", eq(body.props, [BAG]));
  ok("E wanBatchBody: clips[i].overrides.props — own / [] / none / beside a look", eq(body.clips.map((c) => c.overrides ?? null), [{ props: [HAT] }, { props: [] }, null, { outfitId: null, props: [SHOES, BAG] }]), body.clips.map((c) => c.overrides));
  // the round trip: the body → the route's read → the snapshot → Reuse → the body again
  const back = readClipLooks(body.clips as unknown as Record<string, unknown>[], lbl);
  const snap = back.ok ? resolveClipLooks(back.looks.map(({ props }) => (props ? { props } : {})), [], lbl) : null;
  const again = snap?.ok && view
    ? wanSeedOf(view, body.clips.map((c, i) => ({ source_url: c.url, params: snap.params[i] })))
    : null;
  const reOv = Object.fromEntries(body.clips.map((c) => [c.url, wanOverrideOfSeed(again?.overrides?.[c.url])?.props ?? null]));
  ok("E round trip: body → snapshot → Reuse seed → the same own lists", eq(Object.values(reOv), [[HAT], [], null, [SHOES, BAG]]), reOv);

  // F · the store's setters (pure steps): a selection of several clips, copy-on-write from the batch's
  const O0 = { on: false, notes: "", extra: "", duration: null };
  const prev = { c1: { ...O0, props: [HAT] }, c3: { ...O0, props: seven.slice(0, 6) }, c4: { ...O0, outfitId: null, notes: "n", on: true } };
  const added = withClipPropAdded(prev, ["c1", "c2", "c3", "c4"], [BAG], SHOES);
  ok("F add, select-many: own + it / the batch's copy + it / a full one untouched / a look kept", eq(added.c1.props, [HAT, SHOES]) && eq(added.c2.props, [BAG, SHOES]) &&
    added.c3 === prev.c3 && eq(added.c4, { ...prev.c4, props: [BAG, SHOES] }), added);
  ok("F add: the previous overrides are not mutated", eq(prev.c1.props, [HAT]) && !("c2" in prev));
  const removed = withClipPropRemoved(prev, ["c1", "c2"], [BAG, SHOES], 0);
  ok("F remove index 0: own [hat] → [] (none for it) · the batch's [bag, shoes] → [shoes]", eq(removed.c1.props, []) && eq(removed.c2.props, [SHOES]), removed);
  ok("F remove past a list leaves it", withClipPropRemoved(prev, ["c1"], [], 3).c1 === prev.c1);
  const set = withClipProps(prev, ["c1", "c2"], [SHOES]);
  ok("F set for every selected clip (like setClipLook)", eq(set.c1.props, [SHOES]) && eq(set.c2.props, [SHOES]) && set.c1.props !== set.c2.props);
  const toBatch = withClipProps(prev, ["c1", "c4"], undefined);
  ok("F back to the batch's: the props key goes, the rest stays", !("props" in toBatch.c1) && eq(toBatch.c4, prev.c4));

  console.log(`${pass}/${total} bulk per-clip checks (Misc per clip · batch-wan's pure parts)${pass === total ? "" : " — FAILED"}`);
  return pass === total;
}
