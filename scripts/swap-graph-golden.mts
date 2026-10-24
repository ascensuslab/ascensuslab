// swap:graph golden (AR1, 2026-10-24 — opus5-changes/2026-10-24-adam-review/BRIEFS.md "AR1"): the swap's references are
// an ORDERED list (src/lib/swapGraph.ts swapRefsOf — canvas, head, body?, expressions?, solo?, full?, clothing?, extras),
// and the writer's instruction sheet follows it (src/lib/swap/sheet.ts). Offline, free, nothing is sent anywhere.
//   F  the FULL set (body + expressions, no sheets) builds the graph buildSwapGraph built BEFORE AR1, byte for byte —
//      scripts/fixtures/swap-graph/full-*.workflow.json were written from the pre-AR1 code on 2026-10-24, before any change
//   N  every subset of the optional roles (body · expressions · solo · full) × clothing on / off × 0 / 1 / 3 extras (the
//      ≤ 10 rule kept): 496's images.image_N are 1..N with no gaps, each one leads to the LoadImage holding the list's URL
//      in order, every link in the graph lands on a node, an absent template slot is gone (601+621 / 615+622)
//   R  the refusals: no face → Qwen's sentence (SWAP_NO_FACE); more than 10 pictures; 7 extra refs
//   P  parseRefAssets: the picked set (the MCP's generate_image ref_assets, the gpu step's refAssets) — ids, null = not sent
//   S  the sheet: the standard set = the template, byte for byte (+ the composed system = the swap-prompt fixture);
//      every subset: a slot line per picture that goes, none for an absent one, the BODY reference's number in every
//      body rule, Daniel's three lines unchanged but for their numbers; the workflow's message script (image/message) =
//      the TS sheet on every subset (the system text and the "Images, in order" line)
//   npm run swap:graph      exit 0 = every check OK
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SWAP_LIMITS, SWAP_NO_FACE, SwapGraphError, buildSwapGraph, swapRefsOf, type SwapGraphInput } from "@/lib/swapGraph";
import { SHEET_FULL_LINE, SHEET_NO_BODY_LINE, SHEET_SOLO_LINE, moreTagsOf, sheetFor, standardRoles, type SheetRole } from "@/lib/swap/sheet";
import { BFS_FULLBODY_TEMPLATE } from "@/lib/swap/bfsFullbodyTemplate";
import { composeSystem } from "@/lib/swapPrompt";
import { SCRIPTS } from "@/lib/workflows/builtins/scripts.generated";
import { runScript } from "@/lib/workflows/sandbox";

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
const OPT = ["body", "expressions", "solo", "full"] as const;
for (let mask = 0; mask < 16; mask++) {
  for (const clothing of [false, true]) {
    for (const nx of [0, 1, 3]) {
      const has = (r: (typeof OPT)[number]) => (mask & (1 << OPT.indexOf(r))) !== 0;
      const extraUrls = [...(clothing ? [S + "outfit.jpg"] : []), ...Array.from({ length: nx }, (_, i) => `${S}x${i + 1}.png`)];
      const input: SwapGraphInput = {
        ...base,
        ...(has("body") ? { bodyUrl: S + "body.png" } : {}),
        ...(has("expressions") ? { expressionsUrl: S + "expressions.png" } : { expressionsUrl: null }),
        ...(has("solo") ? { soloUrl: S + "solo.png" } : {}),
        ...(has("full") ? { fullUrl: S + "full.png" } : {}),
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
      const fixed = ["canvas", "head", "body", "expressions", "solo", "full", "clothing"].filter((r) => order.includes(r as never));
      if (order.join(",") !== fixed.join(",")) problems.push(`the order ${order} vs the fixed ${fixed}`);
      if (problems.length) {
        subsetFails++;
        if (subsetFails <= 6) check(`N mask ${mask.toString(2).padStart(4, "0")} clothing ${clothing} extras ${nx}`, false, problems.join("; "));
      }
    }
  }
}
check(`N every subset of body · expressions · solo · full × clothing × 0/1/3 extras (${subsets} graphs within the 10-picture rule): 1..N, no gaps, the URLs in the fixed order, no dangling node`, subsetFails === 0, `${subsetFails} failed`);
// one exact case by hand: head + expressions + full + clothing (no body, no solo)
{
  const g = buildSwapGraph({ ...base, expressionsUrl: S + "e.png", fullUrl: S + "f.png", extraUrls: [S + "o.jpg"], extraLabels: ["clothing"] }) as unknown as G;
  const keys = Object.keys(g["496"].inputs).filter((k) => k.startsWith("images."));
  check("N by hand: no body → 496 images.image_1 619 · image_2 620 · image_3 622 (expressions) · image_4 the full sheet (900→901) · image_5 the clothing (902→903), the keys in that order",
    keys.join(",") === "images.image_1,images.image_2,images.image_3,images.image_4,images.image_5"
      && JSON.stringify([g["496"].inputs["images.image_1"], g["496"].inputs["images.image_2"], g["496"].inputs["images.image_3"], g["496"].inputs["images.image_4"], g["496"].inputs["images.image_5"]])
        === JSON.stringify([["619", 0], ["620", 0], ["622", 0], ["901", 0], ["903", 0]])
      && g["900"]._meta?.title === "image_4 full" && g["902"]._meta?.title === "image_5 clothing" && g["900"].inputs.image === S + "f.png",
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
const eleven: SwapGraphInput = { ...base, bodyUrl: S + "b", expressionsUrl: S + "e", soloUrl: S + "s", fullUrl: S + "f", extraUrls: [1, 2, 3, 4, 5].map((i) => `${S}x${i}`), extraLabels: [] };
check("R 11 pictures (the photo, face, body, expressions, solo, full, 5 extras) → at most 10 in all", /at most 10 pictures in all/.test(refusal(eleven)), refusal(eleven));
check("R 10 pictures pass (no full sheet)", refusal({ ...eleven, fullUrl: null }) === "");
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
let sheetFails = 0;
let sheets = 0;
const ROLE_SETS: SheetRole[][] = [];
for (let mask = 0; mask < 16; mask++) {
  for (const clothing of [false, true]) {
    for (const nx of [0, 2]) {
      const has = (r: (typeof OPT)[number]) => (mask & (1 << OPT.indexOf(r))) !== 0;
      const roles: SheetRole[] = ["canvas", "head", ...OPT.filter(has), ...(clothing ? (["clothing"] as const) : []), ...Array.from({ length: nx }, () => "extra" as const)];
      if (roles.length > SWAP_LIMITS.pictures) continue;
      ROLE_SETS.push(roles);
    }
  }
}
for (const roles of ROLE_SETS) {
  sheets++;
  const at = (r: SheetRole) => roles.indexOf(r) + 1;
  const sh = sheetFor(T, roles);
  const lines = slotBlock(sh);
  const problems: string[] = [];
  const bodyN = at("body") || at("full");
  const bodyTag = `<image${bodyN || roles.length + 1}>`;
  // the canvas line, always byte for byte
  if (lines[0] !== T_LINES[0]) problems.push("the canvas line changed");
  // the person line: Daniel's with the body's number, else the new one
  if (bodyN ? lines[1] !== T_LINES[1].replace("<image3>", bodyTag) : lines[1] !== SHEET_NO_BODY_LINE) problems.push(`person line: ${lines[1]}`);
  // a solo / full line only when it goes, with its number
  const solo = lines.find((l) => l.includes("SOLO reference"));
  if (!!at("solo") !== !!solo || (solo && solo !== SHEET_SOLO_LINE.replace("{tag}", `<image${at("solo")}>`))) problems.push(`solo line: ${solo}`);
  const full = lines.find((l) => l.includes("FULL reference"));
  if (!!at("full") !== !!full || (full && full !== SHEET_FULL_LINE.replace("{tag}", `<image${at("full")}>`))) problems.push(`full line: ${full}`);
  // the ADDITIONAL line: Daniel's words after its numbers; none when nothing additional goes
  const moreNums = roles.flatMap((r, k) => (r === "expressions" || r === "clothing" || r === "extra" ? [k + 1] : []));
  const more = lines.find((l) => l.includes("ADDITIONAL references"));
  const wantMore = moreNums.length ? T_LINES[2].replace("<image4> onward", moreTagsOf(moreNums, roles.length)) : undefined;
  if (more !== wantMore) problems.push(`additional line: ${more?.slice(0, 60)} vs ${wantMore?.slice(0, 60)}`);
  if (lines.length !== 2 + (at("solo") ? 1 : 0) + (at("full") ? 1 : 0) + (moreNums.length ? 1 : 0)) problems.push(`${lines.length} slot lines`);
  // every body rule after the list names the BODY reference's number; nothing but the slot list and those numbers changed
  const after = (text: string) => text.slice(text.indexOf("\n\nWhen there is no"));
  if (after(sh) !== after(T).split("<image3>").join(bodyTag)) problems.push("the rules after the slot list changed beyond the body's number");
  if (sh.slice(0, sh.indexOf("- <image1> CANVAS:")) !== T.slice(0, T.indexOf("- <image1> CANVAS:"))) problems.push("the text before the slot list changed");
  // the composed system: the same steps on the system text = composeSystem of the sheet
  if (sheetFor(sysT, roles) !== composeSystem(sh).system) problems.push("sheetFor(the composed system) ≠ composeSystem(sheetFor(the template))");
  if (problems.length) {
    sheetFails++;
    if (sheetFails <= 6) check(`S ${roles.join(",")}`, false, problems.join("; "));
  }
}
check(`S every subset (${sheets} sets): a slot line per picture that goes, none for an absent one, Daniel's lines unchanged but their numbers, the BODY reference's number in every body rule`, sheetFails === 0, `${sheetFails} failed`);
// by hand: the face alone (+ the photo) — the template's own "no <image3>" case, the body's number = 3
{
  const sh = sheetFor(T, ["canvas", "head"]);
  check("S by hand: photo + face only → the no-body line, no ADDITIONAL line, the body rules read <image3> (one past the last picture — the template's own case)",
    slotBlock(sh).join("\n") === `${T_LINES[0]}\n${SHEET_NO_BODY_LINE}` && sh.includes("When there is no <image3>, or it is not a person, there is no body swap"), slotBlock(sh));
  const sh2 = sheetFor(T, ["canvas", "head", "expressions", "clothing"]);
  check("S by hand: photo + face + expressions + clothing → the expressions <image3> and the clothing <image4> are ADDITIONAL (\"<image3> onward\"), the body rules read <image5> (no such picture: no body swap)",
    slotBlock(sh2)[2] === T_LINES[2].replace("<image4> onward", "<image3> onward") && sh2.includes("When there is no <image5>, or it is not a person") && sh2.includes("ONLY shape and proportions from <image5>"), slotBlock(sh2));
  const sh3 = sheetFor(T, ["canvas", "head", "expressions", "full", "clothing"]);
  check("S by hand: no body, a full sheet <image4> → it is the BODY reference (\"<image2> FACE/HEAD reference and <image4> BODY reference\"), its FULL line, the ADDITIONAL line \"<image3>, <image5> onward\"",
    slotBlock(sh3).join("\n") === [T_LINES[0], T_LINES[1].replace("<image3>", "<image4>"), SHEET_FULL_LINE.replace("{tag}", "<image4>"), T_LINES[2].replace("<image4> onward", "<image3>, <image5> onward")].join("\n")
      && sh3.includes("ONLY shape and proportions from <image4>"), slotBlock(sh3));
  const sh4 = sheetFor(T, ["canvas", "head", "body", "expressions", "solo", "full"]);
  check("S by hand: everything → the body <image3>, the solo <image5>, the full <image6>, the expressions alone ADDITIONAL (\"<image4>\", not onward)",
    slotBlock(sh4).join("\n") === [T_LINES[0], T_LINES[1], SHEET_SOLO_LINE.replace("{tag}", "<image5>"), SHEET_FULL_LINE.replace("{tag}", "<image6>"), T_LINES[2].replace("<image4> onward", "<image4>")].join("\n"), slotBlock(sh4));
}
// the workflow's message script: the same sheet and the same "Images, in order" line on every subset
{
  const code = SCRIPTS["image/message"];
  const u = (n: string) => `https://storage.realstagram.ai/characters/u/c/refs/${n}`;
  let scriptFails = 0;
  for (const roles of ROLE_SETS) {
    const has = (r: SheetRole) => roles.includes(r);
    const nExtras = roles.filter((r) => r === "extra").length;
    const inputs = {
      photo: u("canvas.png"), face: u("head.png"), body: has("body") ? u("body.png") : null, expressions: has("expressions") ? u("e.png") : null,
      solo: has("solo") ? u("solo.png") : null, full: has("full") ? u("full.png") : null, outfit: has("clothing") ? u("o.png") : null,
      extras: Array.from({ length: nExtras }, (_, i) => u(`x${i}.png`)), task: "body swap", sheet: sysT,
    };
    const r = runScript({ code, inputs });
    if (!r.ok) {
      scriptFails++;
      if (scriptFails <= 4) check(`S message script ${roles.join(",")}`, false, String(r.error));
      continue;
    }
    const out = r.outputs as { system?: unknown; parts?: { text?: string; file?: string }[] };
    const wantSys = sheetFor(sysT, roles);
    const tags = roles.map((_, i) => `<image${i + 1}>`).join(", ");
    const lastText = out.parts?.[out.parts.length - 1]?.text;
    const files = (out.parts ?? []).filter((p) => p.file).map((p) => p.file);
    const wantFiles = [inputs.photo, inputs.face, inputs.body, inputs.expressions, inputs.solo, inputs.full, inputs.outfit, ...inputs.extras].filter(Boolean);
    if (out.system !== wantSys || lastText !== `Images, in order: ${tags}.\n\nbody swap` || JSON.stringify(files) !== JSON.stringify(wantFiles)) {
      scriptFails++;
      if (scriptFails <= 4) check(`S message script ${roles.join(",")}`, false, out.system !== wantSys ? "the system differs" : `${lastText} / ${files.length} files`);
    }
  }
  check(`S the message script (image/message) = sheetFor + the pictures in order + "Images, in order: …" on every subset (${ROLE_SETS.length} sets)`, scriptFails === 0, `${scriptFails} failed`);
}

// ── P. the picked set as the MCP's generate_image and the gpu step's refAssets take it ──────────────────────────────
{
  const { parseRefAssets } = await import("@/lib/swapSlots");
  const got = JSON.stringify([
    parseRefAssets({ face: "a", body: null, expressions: "b", solo: "s", full: null }), parseRefAssets({ face: null, body: "x" }), parseRefAssets({ voice: "v" }), parseRefAssets({ solo: 3 }), parseRefAssets(undefined) ?? "absent",
  ]);
  const want = JSON.stringify([{ face: "a", body: null, expressions: "b", solo: "s", full: null }, { body: "x" }, false, false, "absent"]);
  check("P parseRefAssets: face / body / expressions / solo / full by id; null = not sent (a null face dropped — it is required); another key or a non-id refused", got === want, got);
}

console.log(`\n${pass}/${pass + fails.length} — ${fails.length ? "FAILED" : "OK"}`);
if (fails.length) process.exit(1);
