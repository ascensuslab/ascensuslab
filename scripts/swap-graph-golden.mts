// swap:graph golden (AR1, 2026-10-24 — opus5-changes/2026-10-24-adam-review/BRIEFS.md "AR1"; EX1, 2026-10-25 —
// opus5-changes/2026-10-25-extras/BRIEFS.md "EX1"): the swap's references are an ORDERED list (src/lib/swapGraph.ts
// swapRefsOf — canvas, head, body?, expressions?, clothing?, extras), and the writer's instruction sheet follows it
// (src/lib/swap/sheet.ts). Offline, free, nothing is sent anywhere.
//   F  the FULL set (body + expressions) builds the graph buildSwapGraph built BEFORE AR1, byte for byte —
//      scripts/fixtures/swap-graph/full-*.workflow.json were written from the pre-AR1 code on 2026-10-24, before any change
//      (EX1: unchanged — they never carried a sheet pair)
//   N  every subset of the optional slots (body · expressions) × clothing on / off × 0 / 1 / 3 / 6 extra refs: 496's
//      images.image_N are 1..N with no gaps, each one leads to the LoadImage holding the list's URL in order, every link
//      in the graph lands on a node, an absent template slot is gone (601+621 / 615+622)
//   R  the refusals: no face → Qwen's sentence (SWAP_NO_FACE); 7 extra refs (10 pictures in all is the most there can be)
//   P  parseRefAssets: the picked set (the MCP's generate_image ref_assets, the gpu step's refAssets) — ids, null = not sent;
//      EX1: an old solo / full key is dropped
//   S  the sheet: the standard set = the template, byte for byte (+ the composed system = the swap-prompt fixture, + the
//      standard set with each slot's own kind named); every set (the slots × clothing × hand extras × her extras × a slot
//      holding another kind): a slot line per picture that goes, none for an absent one, the BODY reference's number in
//      every body rule, Daniel's three lines unchanged but for their numbers, EX1's "kind ≠ slot" line right under the
//      line naming the slot, an EXTRA line per extra of hers; by hand the brief's exact words; the workflow's message
//      script (image/message) = the TS sheet on every set (the system text, the pictures, "Images, in order", the extras
//      it hands the gpu step)
//   npm run swap:graph      exit 0 = every check OK
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SWAP_LIMITS, SWAP_NO_FACE, SwapGraphError, buildSwapGraph, swapRefsOf, type SwapGraphInput } from "@/lib/swapGraph";
import { SHEET_CROSS_LINES, SHEET_EXTRA_LINE, SHEET_NO_BODY_LINE, crossLineOf, moreTagsOf, sheetFor, standardRoles, type SheetItem, type SheetKind, type SheetPicture, type SheetRole } from "@/lib/swap/sheet";
import { BFS_FULLBODY_TEMPLATE } from "@/lib/swap/bfsFullbodyTemplate";
import { composeSystem } from "@/lib/swapPrompt";
import message from "@/lib/workflows/builtins/scripts/image/message.js";

/** the message script as the recipe runs it (src/lib/recipes/image.ts): its module, JSON in and out */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function runScript({ code, inputs }: { code: (i: any) => unknown; inputs: Record<string, unknown> }): { ok: true; outputs: unknown } | { ok: false; error: string } {
  try {
    return { ok: true, outputs: JSON.parse(JSON.stringify(code(JSON.parse(JSON.stringify(inputs))))) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

const FIX = fileURLToPath(new URL("./fixtures/swap-graph/", import.meta.url));
const SP_FIX = fileURLToPath(new URL("./fixtures/swap-prompt/", import.meta.url));
let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, d: unknown = "") => {
  if (ok === true) pass++;
  else fails.push(`${name}${d ? ` — ${String(typeof d === "string" ? d : JSON.stringify(d)).slice(0, 400)}` : ""}`);
  console.log(`${ok === true ? "PASS" : "FAIL"}  ${name}${ok !== true && d ? ` — ${String(typeof d === "string" ? d : JSON.stringify(d)).slice(0, 400)}` : ""}`);
};
type G = Record<string, { inputs: Record<string, unknown>; class_type: string; _meta?: { title?: string } }>;

// ── F. the full set, byte for byte ────────────────────────────────────────────────────────────────────────────────
for (const k of ["full-a", "full-b", "full-c", "full-d", "full-e"]) {
  const input = JSON.parse(readFileSync(`${FIX}${k}.input.json`, "utf8")) as SwapGraphInput;
  const want = readFileSync(`${FIX}${k}.workflow.json`, "utf8").replace(/\n$/, "");
  const got = JSON.stringify(buildSwapGraph(input));
  check(`F ${k}: the full set's graph = the pre-AR1 graph, byte for byte (${got.length} bytes)`, got === want, got === want ? "" : `first difference at ${[...got].findIndex((c, i) => c !== want[i])}`);
}

// ── N. every subset: numbered 1..N, no gaps, the URLs in order ──────────────────────────────────────────────────
const S = "https://storage.realstagram.ai/characters/u/c/refs/";
const base = { canvasUrl: "https://storage.realstagram.ai/generations/u/canvas.webp", headUrl: S + "head.png", prompt: "a prompt", seed: 7 };
/** 496's image links in key order → [n, the LoadImage's URL] (following each link back through its resize) */
function wired(g: G): { n: number; url: string; load: string }[] {
  const out: { n: number; url: string; load: string }[] = [];
  for (const [k, v] of Object.entries(g["496"].inputs)) {
    const m = /^images\.image_(\d+)$/.exec(k);
    if (!m || !Array.isArray(v)) continue;
    let id = String(v[0]);
    for (let hop = 0; hop < 4 && g[id] && g[id].class_type !== "LoadImage"; hop++) {
      const src = g[id].inputs.input ?? g[id].inputs.image;
      id = Array.isArray(src) ? String(src[0]) : "";
    }
    out.push({ n: Number(m[1]), url: String(g[id]?.inputs.image ?? ""), load: id });
  }
  return out;
}
const links = (g: G): string[] => {
  const bad: string[] = [];
  for (const [id, n] of Object.entries(g)) for (const [k, v] of Object.entries(n.inputs)) {
    if (Array.isArray(v) && v.length === 2 && typeof v[0] === "string" && typeof v[1] === "number" && !(v[0] in g)) bad.push(`${id}.${k} → ${v[0]}`);
  }
  return bad;
};
let subsets = 0;
let subsetFails = 0;
const OPT = ["body", "expressions"] as const;
for (let mask = 0; mask < 4; mask++) {
  for (const clothing of [false, true]) {
    for (const nx of [0, 1, 3, 6]) {
      if (nx + (clothing ? 1 : 0) > SWAP_LIMITS.extraRefs) continue;
      const has = (r: (typeof OPT)[number]) => (mask & (1 << OPT.indexOf(r))) !== 0;
      const extraUrls = [...(clothing ? [S + "outfit.jpg"] : []), ...Array.from({ length: nx }, (_, i) => `${S}x${i + 1}.png`)];
      const input: SwapGraphInput = {
        ...base,
        ...(has("body") ? { bodyUrl: S + "body.png" } : {}),
        ...(has("expressions") ? { expressionsUrl: S + "expressions.png" } : { expressionsUrl: null }),
        extraUrls,
        extraLabels: [...(clothing ? ["clothing"] : []), ...Array.from({ length: nx }, () => "")],
      };
      const list = swapRefsOf(input);
      if (list.length > SWAP_LIMITS.pictures) continue;
      subsets++;
      const g = buildSwapGraph(input) as unknown as G;
      const w = wired(g);
      const problems: string[] = [];
      if (w.map((x) => x.n).join(",") !== list.map((x) => x.n).join(",")) problems.push(`images.image_* ${w.map((x) => x.n)} vs 1..${list.length}`);
      if (w.map((x) => x.url).join("|") !== list.map((x) => x.url).join("|")) problems.push(`URLs ${w.map((x) => x.url.split("/").pop())} vs ${list.map((x) => x.url.split("/").pop())}`);
      const loads = Object.values(g).filter((n) => n.class_type === "LoadImage").length;
      if (loads !== list.length) problems.push(`${loads} LoadImage nodes for ${list.length} pictures`);
      const dangling = links(g);
      if (dangling.length) problems.push(`links to nowhere: ${dangling.join(", ")}`);
      if (("601" in g) !== has("body") || ("621" in g) !== has("body")) problems.push("601/621 present iff the body goes");
      if (("615" in g) !== has("expressions") || ("622" in g) !== has("expressions")) problems.push("615/622 present iff the expressions go");
      if (list[0].role !== "canvas" || list[1].role !== "head") problems.push("starts with the canvas and the head");
      const order = list.map((x) => x.role).filter((r) => r !== "extra");
      const fixed = ["canvas", "head", "body", "expressions", "clothing"].filter((r) => order.includes(r as never));
      if (order.join(",") !== fixed.join(",")) problems.push(`the order ${order} vs the fixed ${fixed}`);
      if (problems.length) {
        subsetFails++;
        if (subsetFails <= 6) check(`N mask ${mask.toString(2).padStart(2, "0")} clothing ${clothing} extras ${nx}`, false, problems.join("; "));
      }
    }
  }
}
check(`N every subset of body · expressions × clothing × 0/1/3/6 extras (${subsets} graphs within the 6-extra-ref rule): 1..N, no gaps, the URLs in the fixed order, no dangling node`, subsetFails === 0, `${subsetFails} failed`);
// one exact case by hand: head + expressions + an extra of hers (her full sheet, EX1) + clothing (no body)
{
  const g = buildSwapGraph({ ...base, expressionsUrl: S + "e.png", extraUrls: [S + "o.jpg", S + "f.png"], extraLabels: ["clothing", ""] }) as unknown as G;
  const keys = Object.keys(g["496"].inputs).filter((k) => k.startsWith("images."));
  check("N by hand: no body → 496 images.image_1 619 · image_2 620 · image_3 622 (expressions) · image_4 the clothing (900→901) · image_5 her full-sheet extra (902→903), the keys in that order",
    keys.join(",") === "images.image_1,images.image_2,images.image_3,images.image_4,images.image_5"
      && JSON.stringify([g["496"].inputs["images.image_1"], g["496"].inputs["images.image_2"], g["496"].inputs["images.image_3"], g["496"].inputs["images.image_4"], g["496"].inputs["images.image_5"]])
        === JSON.stringify([["619", 0], ["620", 0], ["622", 0], ["901", 0], ["903", 0]])
      && g["900"]._meta?.title === "image_4 clothing" && g["902"]._meta?.title === "image_5 ref5" && g["902"].inputs.image === S + "f.png",
    JSON.stringify({ keys, t900: g["900"]?._meta, t902: g["902"]?._meta }));
  // the encoder's other inputs keep their places (prompt, negative_prompt, resolution, clip, the images, vae)
  const all = Object.keys(g["496"].inputs);
  check("N by hand: 496's other keys keep their order around the renumbered images (prompt · negative_prompt · resolution · clip · image_1 · vae · …)",
    all.slice(0, 6).join(",") === "prompt,negative_prompt,resolution,clip,images.image_1,vae", all.join(","));
}

// ── R. the refusals ─────────────────────────────────────────────────────────────────────────────────────────────
const refusal = (input: SwapGraphInput): string => {
  try {
    buildSwapGraph(input);
    return "";
  } catch (e) {
    return e instanceof SwapGraphError ? e.message : `not a SwapGraphError: ${String(e)}`;
  }
};
check(`R no face → "${SWAP_NO_FACE}"`, refusal({ ...base, headUrl: "" }) === SWAP_NO_FACE, refusal({ ...base, headUrl: "" }));
check("R a face of spaces → the same sentence", refusal({ ...base, headUrl: "  " }) === SWAP_NO_FACE);
check("R no face and no body → the face first", refusal({ ...base, headUrl: undefined as unknown as string }) === SWAP_NO_FACE);
// EX1: with the sheet pairs gone, the most a swap can hold is 10 (the photo, face, body, expressions, 6 extra refs)
const ten: SwapGraphInput = { ...base, bodyUrl: S + "b", expressionsUrl: S + "e", extraUrls: [1, 2, 3, 4, 5, 6].map((i) => `${S}x${i}`), extraLabels: [] };
check("R 10 pictures pass (the photo, face, body, expressions, 6 extra refs — the most there can be)", refusal(ten) === "", refusal(ten));
check("R 7 extra refs → at most 6", /at most 6 extra reference pictures/.test(refusal({ ...base, extraUrls: [1, 2, 3, 4, 5, 6, 7].map((i) => `${S}x${i}`) })));

// ── S. the sheet ────────────────────────────────────────────────────────────────────────────────────────────────
const T = BFS_FULLBODY_TEMPLATE;
const sysFile = readFileSync(`${SP_FIX}system.txt`, "utf8").replace(/\n$/, "");
for (const o of [{}, { clothing: true }, { extras: 3 }, { clothing: true, extras: 5 }]) {
  const r = standardRoles(o);
  check(`S the standard set ${JSON.stringify(o)} → the template, byte for byte`, sheetFor(T, r) === T);
  check(`S the standard set ${JSON.stringify(o)} → composeSystem's system = the swap-prompt fixture (system.txt)`, composeSystem(sheetFor(T, r)).system === sysFile);
}
const sysT = composeSystem(T).system;
const slotBlock = (text: string) => {
  const ls = text.split("\n");
  const i = ls.findIndex((l) => l.startsWith("- <image1> CANVAS:"));
  const out: string[] = [];
  for (let k = i; k < ls.length && ls[k].startsWith("- "); k++) out.push(ls[k]);
  return out;
};
const T_LINES = slotBlock(T);
// the standard set with each slot's own kind named (the Studio's default picks): no "kind ≠ slot" line — the template
{
  const named: SheetItem[] = ["canvas", { role: "head", kind: "face" }, { role: "body", kind: "body" }, { role: "expressions", kind: "expressions" }, "clothing", "extra"];
  check("S the standard set with each slot's own kind named → the template, byte for byte (no crossing line)", sheetFor(T, named) === T);
}
/** EX1: the sets — the optional slots × clothing × hand extras × her extras (labelled) × a slot holding another kind */
type Cross = "none" | "head-extra" | "head-body" | "body-extra" | "body-face" | "expr-extra" | "expr-body";
const CROSSES: Cross[] = ["none", "head-extra", "head-body", "body-extra", "body-face", "expr-extra", "expr-body"];
const SETS: { items: SheetPicture[]; cross: Cross }[] = [];
for (let mask = 0; mask < 4; mask++) {
  for (const clothing of [false, true]) {
    for (const nx of [0, 2]) {
      for (const nh of [0, 2]) {
        for (const cross of CROSSES) {
          const has = (r: (typeof OPT)[number]) => (mask & (1 << OPT.indexOf(r))) !== 0;
          if ((cross.startsWith("body") && !has("body")) || (cross.startsWith("expr") && !has("expressions"))) continue;
          const kindAt = (slot: "head" | "body" | "expressions"): SheetPicture => {
            const c = cross.split("-");
            const mine = c[0] === (slot === "expressions" ? "expr" : slot);
            if (!mine) return { role: slot };
            return c[1] === "extra" ? { role: slot, kind: "extra", label: "Full sheet" } : { role: slot, kind: c[1] as SheetKind };
          };
          const items: SheetPicture[] = [
            { role: "canvas" }, kindAt("head"), ...(has("body") ? [kindAt("body")] : []), ...(has("expressions") ? [kindAt("expressions")] : []),
            ...(clothing ? [{ role: "clothing" as const }] : []),
            ...Array.from({ length: nh }, (_, i): SheetPicture => ({ role: "extra", kind: "extra", label: i === 0 ? "Tattoo" : "Left profile" })),
            ...Array.from({ length: nx }, (): SheetPicture => ({ role: "extra" })),
          ];
          if (items.length > SWAP_LIMITS.pictures) continue;
          SETS.push({ items, cross });
        }
      }
    }
  }
}
let sheetFails = 0;
let sheets = 0;
for (const { items } of SETS) {
  sheets++;
  const roles = items.map((x) => x.role);
  const at = (r: SheetRole) => roles.indexOf(r) + 1;
  const sh = sheetFor(T, items);
  const lines = slotBlock(sh);
  const problems: string[] = [];
  const bodyN = at("body");
  const bodyTag = `<image${bodyN || roles.length + 1}>`;
  const labelled = (x: SheetPicture) => x.role === "extra" && !!x.label;
  // the expected slot block, line by line
  const want: string[] = [T_LINES[0]];
  want.push(bodyN ? T_LINES[1].replace("<image3>", bodyTag) : SHEET_NO_BODY_LINE);
  for (const r of ["head", "body"] as const) {
    const n = at(r);
    const l = n ? crossLineOf(items[n - 1], n) : null;
    if (l) want.push(l);
  }
  const moreNums = items.flatMap((x, k) => (x.role === "expressions" || x.role === "clothing" || (x.role === "extra" && !labelled(x)) ? [k + 1] : []));
  if (moreNums.length) want.push(T_LINES[2].replace("<image4> onward", moreTagsOf(moreNums, roles.length)));
  {
    const n = at("expressions");
    const l = n ? crossLineOf(items[n - 1], n) : null;
    if (l) want.push(l);
  }
  items.forEach((x, k) => {
    if (labelled(x)) want.push(SHEET_EXTRA_LINE.replace("{tag}", `<image${k + 1}>`).replace("{label}", x.label!));
  });
  if (lines.join("\n") !== want.join("\n")) problems.push(`slot block:\n${lines.join("\n").slice(0, 300)}\nvs\n${want.join("\n").slice(0, 300)}`);
  // a crossing line only for a slot holding another kind; Daniel's three lines unchanged but for their numbers
  for (const l of lines) if (l.includes(" — here ") && !items.some((x) => x.kind && x.kind !== ({ head: "face", body: "body", expressions: "expressions" } as Record<string, string>)[x.role])) problems.push(`a crossing line with no crossing: ${l}`);
  // every body rule after the list names the BODY reference's number; nothing but the slot list and those numbers changed
  const after = (text: string) => text.slice(text.indexOf("\n\nWhen there is no"));
  if (after(sh) !== after(T).split("<image3>").join(bodyTag)) problems.push("the rules after the slot list changed beyond the body's number");
  if (sh.slice(0, sh.indexOf("- <image1> CANVAS:")) !== T.slice(0, T.indexOf("- <image1> CANVAS:"))) problems.push("the text before the slot list changed");
  // the composed system: the same steps on the system text = composeSystem of the sheet
  if (sheetFor(sysT, items) !== composeSystem(sh).system) problems.push("sheetFor(the composed system) ≠ composeSystem(sheetFor(the template))");
  if (problems.length) {
    sheetFails++;
    if (sheetFails <= 6) check(`S ${items.map((x) => `${x.role}${x.kind ? `:${x.kind}` : ""}`).join(",")}`, false, problems.join("; "));
  }
}
check(`S every set (${sheets} sets: slots × clothing × extras × her extras × a slot holding another kind): the slot block as built line by line, Daniel's lines unchanged but their numbers, the crossing line under its slot's line, an EXTRA line per extra of hers, the BODY reference's number in every body rule`, sheetFails === 0, `${sheetFails} failed`);
// by hand: the face alone (+ the photo) — the template's own "no <image3>" case, the body's number = 3
{
  const sh = sheetFor(T, ["canvas", "head"]);
  check("S by hand: photo + face only → the no-body line, no ADDITIONAL line, the body rules read <image3> (one past the last picture — the template's own case)",
    slotBlock(sh).join("\n") === `${T_LINES[0]}\n${SHEET_NO_BODY_LINE}` && sh.includes("When there is no <image3>, or it is not a person, there is no body swap"), slotBlock(sh));
  const sh2 = sheetFor(T, ["canvas", "head", "expressions", "clothing"]);
  check("S by hand: photo + face + expressions + clothing → the expressions <image3> and the clothing <image4> are ADDITIONAL (\"<image3> onward\"), the body rules read <image5> (no such picture: no body swap)",
    slotBlock(sh2)[2] === T_LINES[2].replace("<image4> onward", "<image3> onward") && sh2.includes("When there is no <image5>, or it is not a person") && sh2.includes("ONLY shape and proportions from <image5>"), slotBlock(sh2));
}
// by hand (EX1): the brief's exact words — kind ≠ slot, and an extra of hers
{
  const full = { kind: "extra" as const, label: "Full sheet" };
  const a = sheetFor(T, ["canvas", { role: "head", ...full }, "body", "expressions"]);
  check('S EX1 by hand: her "Full sheet" in the Face slot → under Daniel\'s person line: - <image2> — here her "Full sheet"; use the face on it.',
    slotBlock(a).join("\n") === [T_LINES[0], T_LINES[1], '- <image2> — here her "Full sheet"; use the face on it.', T_LINES[2]].join("\n") && a.endsWith(T.slice(T.indexOf("\n\nWhen there is no"))), slotBlock(a));
  const b = sheetFor(T, ["canvas", "head", { role: "body", ...full }]);
  check('S EX1 by hand: her "Full sheet" in the Body slot → - <image3> — here her "Full sheet"; use the body on it. (the body rules read <image3>, as the template)',
    slotBlock(b).join("\n") === [T_LINES[0], T_LINES[1], '- <image3> — here her "Full sheet"; use the body on it.'].join("\n"), slotBlock(b));
  const c = sheetFor(T, ["canvas", "head", "body", { role: "expressions", kind: "extra", label: "Solo sheet" }]);
  check('S EX1 by hand: her "Solo sheet" in the Expressions slot → under the ADDITIONAL line: - <image4> — here her "Solo sheet"; use the expressions on it.',
    slotBlock(c).join("\n") === [T_LINES[0], T_LINES[1], T_LINES[2], '- <image4> — here her "Solo sheet"; use the expressions on it.'].join("\n"), slotBlock(c));
  const d = sheetFor(T, ["canvas", { role: "head", kind: "body" }, "expressions"]);
  check("S EX1 by hand: her body picture in the Face slot (no body slot) → the no-body line, then - <image2> — here her body picture; use the face on it.",
    slotBlock(d).join("\n") === [T_LINES[0], SHEET_NO_BODY_LINE, "- <image2> — here her body picture; use the face on it.", T_LINES[2].replace("<image4> onward", "<image3> onward")].join("\n"), slotBlock(d));
  const e = sheetFor(T, ["canvas", "head", { role: "body", kind: "face" }, { role: "expressions", kind: "body" }]);
  check("S EX1 by hand: the other crossings, the same shape — her face picture in the Body slot, her body picture in the Expressions slot",
    slotBlock(e).includes("- <image3> — here her face picture; use the body on it.") && slotBlock(e).includes("- <image4> — here her body picture; use the expressions on it."), slotBlock(e));
  const f = sheetFor(T, ["canvas", "head", "body", "expressions", "clothing", { role: "extra", kind: "extra", label: "Tattoo" }, "extra"]);
  check('S EX1 by hand: an extra of hers <image6> → - <image6>: an EXTRA reference, "Tattoo" — used for what it shows (the notes say what).; the clothing and the plain extra stay ADDITIONAL ("<image4>, <image5>, <image7> onward")',
    slotBlock(f).join("\n") === [T_LINES[0], T_LINES[1], T_LINES[2].replace("<image4> onward", "<image4>, <image5>, <image7> onward"), '- <image6>: an EXTRA reference, "Tattoo" — used for what it shows (the notes say what).'].join("\n"), slotBlock(f));
  check("S EX1 the new lines' constants", SHEET_EXTRA_LINE === '- {tag}: an EXTRA reference, "{label}" — used for what it shows (the notes say what).'
    && SHEET_CROSS_LINES.head === "- {tag} — here {what}; use the face on it." && SHEET_CROSS_LINES.body === "- {tag} — here {what}; use the body on it." && SHEET_CROSS_LINES.expressions === "- {tag} — here {what}; use the expressions on it.");
  check('S EX1 a label with "$" in it stays as it is (split / join, never replace)', slotBlock(sheetFor(T, ["canvas", { role: "head", kind: "extra", label: "$1 sheet $&" }])).includes('- <image2> — here her "$1 sheet $&"; use the face on it.'));
}
// the workflow's message script: the same sheet, the same pictures, the same "Images, in order" line and the extras for
// the gpu step on every set
{
  const code = message;
  const u = (n: string) => `https://storage.realstagram.ai/characters/u/c/refs/${n}`;
  let scriptFails = 0;
  for (const { items } of SETS) {
    const at = (r: SheetRole) => items.find((x) => x.role === r);
    const kindOf = (x: SheetPicture | undefined) => (x?.kind ? { kind: x.kind, ...(x.label ? { label: x.label } : {}) } : undefined);
    const her = items.filter((x) => x.role === "extra" && x.label).map((x, i) => ({ url: u(`her${i}.png`), label: x.label! }));
    const hand = items.filter((x) => x.role === "extra" && !x.label).map((_, i) => u(`x${i}.png`));
    const kinds = Object.fromEntries(([["face", "head"], ["body", "body"], ["expressions", "expressions"]] as const).flatMap(([slot, role]) => {
      const k = kindOf(at(role));
      return k ? [[slot, k]] : [];
    }));
    const inputs = {
      photo: u("canvas.png"), face: u("head.png"), body: at("body") ? u("body.png") : null, expressions: at("expressions") ? u("e.png") : null,
      outfit: at("clothing") ? u("o.png") : null, herExtras: her, extras: hand, kinds, task: "body swap", sheet: sysT,
    };
    const r = runScript({ code, inputs });
    if (!r.ok) {
      scriptFails++;
      if (scriptFails <= 4) check(`S message script ${items.map((x) => x.role).join(",")}`, false, String(r.error));
      continue;
    }
    const out = r.outputs as { system?: unknown; parts?: { text?: string; file?: string }[]; extras?: unknown };
    const wantSys = sheetFor(sysT, items);
    const tags = items.map((_, i) => `<image${i + 1}>`).join(", ");
    const lastText = out.parts?.[out.parts.length - 1]?.text;
    const files = (out.parts ?? []).filter((p) => p.file).map((p) => p.file);
    const wantFiles = [inputs.photo, inputs.face, inputs.body, inputs.expressions, inputs.outfit, ...her.map((x) => x.url), ...hand].filter(Boolean);
    const wantExtras = [...her.map((x) => x.url), ...hand];
    if (out.system !== wantSys || lastText !== `Images, in order: ${tags}.\n\nbody swap` || JSON.stringify(files) !== JSON.stringify(wantFiles) || JSON.stringify(out.extras) !== JSON.stringify(wantExtras)) {
      scriptFails++;
      if (scriptFails <= 4) check(`S message script ${items.map((x) => x.role).join(",")}`, false, out.system !== wantSys ? "the system differs" : `${lastText} / ${files.length} files / extras ${JSON.stringify(out.extras)}`);
    }
  }
  check(`S the message script (image/message) = sheetFor + the pictures in order + "Images, in order: …" + the gpu step's extras (hers first) on every set (${SETS.length} sets)`, scriptFails === 0, `${scriptFails} failed`);
  // a typed prompt skips the writer and still hands the gpu step every extra, hers first; six extras are refused
  const typed = runScript({ code, inputs: { photo: u("p"), face: u("f"), herExtras: [{ url: u("h"), label: "Tattoo" }], extras: [u("x")], override: "my prompt" } });
  check("S the message script on a typed prompt: no writer, the extras hers first", typed.ok && JSON.stringify((typed.outputs as { extras?: unknown }).extras) === JSON.stringify([u("h"), u("x")]) && (typed.outputs as { needWriter?: unknown }).needWriter === false, typed);
  const six = runScript({ code, inputs: { photo: u("p"), face: u("f"), herExtras: [1, 2, 3].map((i) => ({ url: u(`h${i}`), label: `L${i}` })), extras: [u("x1"), u("x2"), u("x3")], task: "", sheet: sysT } });
  check("S the message script refuses six extras (hers and the others together — the worker takes five)", !six.ok && /At most 5 extra pictures/.test(String(six.error)), six);
}

// ── P. the picked set as the MCP's generate_image and the gpu step's refAssets take it ──────────────────────────────
{
  const { parseRefAssets } = await import("@/lib/swapSlots");
  const got = JSON.stringify([
    parseRefAssets({ face: "a", body: null, expressions: "b", solo: "s", full: null }), parseRefAssets({ face: null, body: "x" }), parseRefAssets({ voice: "v" }), parseRefAssets({ body: 3 }), parseRefAssets(undefined) ?? "absent",
  ]);
  const want = JSON.stringify([{ face: "a", body: null, expressions: "b" }, { body: "x" }, false, false, "absent"]);
  check("P parseRefAssets: face / body / expressions by id (EX1: any picture of hers; an old solo / full key dropped); null = not sent (a null face dropped — it is required); another key or a non-id refused", got === want, got);
}

console.log(`\n${pass}/${pass + fails.length} — ${fails.length ? "FAILED" : "OK"}`);
if (fails.length) process.exit(1);
