// The Carousel's 2×2 grid golden (CB4, 2026-12-02 — docs/changes/2026-12-02-carousel-grid-cb4.md) — offline, free, NO
// network, no paid call: the owner's template (docs/carousel/C-grid-2x2.md, his "Test carousel swaps" pick) held byte for
// byte against what the app sends, the crop rule on real pixels, the run's plan with and without a grid.
//   A  the template: the reader prompt, the strict schema (key order), the grid prompt (its paragraph and its fill-in
//      lines, placeholders and all), the Atlas body (key order and values) — src/lib/carousel/grid.ts = the .md, and both
//      pinned by a hash (a change to the two together still fails here)
//   B  the fill-in on a sample reading (the trailing dots, an empty keep, a wrong shape); the built-in's two scripts
//      (grid-reading.js / grid-prompt.js) = grid.ts on the same answers; her bust picture found by its label
//   C  the crop rule: 3584×4800 → 4 × 1792×2400 at (0,0) (1792,0) (0,2400) (1792,2400); an odd size → the far panels
//      flush with the far edge (the middle column / row left out); too small → none
//   D  the split on real pixels (the worker's splitGridPngs, sharp): each panel = the source's region, pixel for pixel
//      (RGB, RGBA, a JPEG's decoded pixels), saved as lossless PNG, an ICC profile kept and the stored values unconverted
//      (ffmpeg as the second decoder)
//   E  the run's plan: the outline's `when`s and the estimate — no grid (the grid's six skipped, $0), grids 1 and 3
//      (the reading once + n × $0.056 at 4k), Grid alone (the slides' four skipped)
//   npx tsx scripts/carousel-grid-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import ffmpegPath from "ffmpeg-static";

const G = await import("@/lib/carousel/grid");
const { splitGridPngs } = await import("@/lib/workflows/nodes/media");
const readingScript = (await import("@/lib/workflows/builtins/scripts/carousel/grid-reading.js")).default as (i: Obj) => Any;
const promptScript = (await import("@/lib/workflows/builtins/scripts/carousel/grid-prompt.js")).default as (i: Obj) => Any;
const { SWAP_BUST_LABEL } = await import("@/lib/characterSwap/herBody");
const { BUILTINS } = await import("@/lib/workflows/builtins");
const { registry } = await import("@/lib/workflows/nodes/index");
const { estimateRun } = await import("@/lib/workflows/estimate");
const { whenValue } = await import("@/lib/workflows/resolve");

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail: unknown = ""): void {
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  if (ok) pass++;
  else fails.push(`${name}${d ? ` — ${d.slice(0, 600)}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && d ? ` — ${d.slice(0, 600)}` : ""}`);
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// ── A. the template ──────────────────────────────────────────────────────────────────────────────────────────────────
const MD = readFileSync(join(ROOT, "docs", "carousel", "C-grid-2x2.md"), "utf8");
/** the fenced block right after a heading (its first ``` … ```) */
const blockAfter = (heading: string, fence = "```"): string => {
  const at = MD.indexOf(`\n## ${heading}\n`);
  if (at < 0) return `(no "## ${heading}")`;
  const open = MD.indexOf(fence, at);
  const start = MD.indexOf("\n", open) + 1;
  const end = MD.indexOf("\n```", start);
  return MD.slice(start, end);
};
const reader = blockAfter("Reader prompt");
check("A the reader prompt = the template's, byte for byte (6 paragraphs)", G.GRID_READER === reader && reader.split("\n\n").length === 6,
  { app: G.GRID_READER.length, md: reader.length });
const gridBlock = blockAfter("Grid prompt");
check("A the grid prompt's paragraph = the template's first paragraph, byte for byte", G.GRID_BASE === gridBlock.split("\n\n")[0], { app: G.GRID_BASE.length });
const PLACEHOLDERS = { shot: "{shot}", place: "{place}", framing: "{framing}", keep: ["{keep…}"], shots: ["{shot 1}", "{shot 2}", "{shot 3}", "{shot 4}"] as [string, string, string, string] };
check("A the fill-in with the template's own placeholders = the template's whole grid prompt, byte for byte (the blank lines, the four panels' lines in order)",
  G.gridPrompt(PLACEHOLDERS) === gridBlock, { app: G.gridPrompt(PLACEHOLDERS).slice(-300), md: gridBlock.slice(-300) });
const schemaMd = blockAfter("Reader request (OpenRouter chat completions)", "```js");
const schemaObj = new Function(`${schemaMd.replace(/^const SCHEMA = /, "return ").replace(/;\s*$/, "")}`)() as Obj;
check("A the strict schema = the template's SCHEMA, key for key (the order too); its name grid_reading", same(G.GRID_SCHEMA, schemaObj) && G.GRID_SCHEMA_NAME === "grid_reading",
  { app: G.GRID_SCHEMA, md: schemaObj });
const bodyMd = JSON.parse(blockAfter("Image request (Atlas, POST /api/v1/model/generateImage)", "```json")) as Obj;
const body = G.gridRequestBody("<grid prompt>", ["<source>", "<face ref>", "<bust ref: the character's extra labelled 'Bust, clothes grey'>"]);
check("A the Atlas body = the template's, key for key in its order, value for value (4k, 3:4, seed -1, top_p 0.95, temperature 1, thinking default, sync / web / base64 off)",
  same(body, bodyMd) && same(Object.keys(body), Object.keys(bodyMd)), { app: body, md: bodyMd });
check("A the template's numbers: $0.056 a 4k grid, 4 slides a grid, at most 3, 4k / 3:4 / edit-developer; her bust = the swap's label",
  G.CAROUSEL_GRID_USD === 0.056 && /\$0\.056 per 4k grid/.test(MD) && G.GRID_SLIDES === 4 && G.GRID_MAX === 3 && G.GRID_RESOLUTION === "4k" && G.GRID_ASPECT === "3:4" &&
  G.GRID_MODEL === "google/nano-banana-2/edit-developer" && SWAP_BUST_LABEL === "Bust, clothes grey" && MD.includes(`labelled '${SWAP_BUST_LABEL}'`));
// a change to the .md and grid.ts together still lands here (the owner's words change only on his word)
check("A PIN the owner's wording: sha256(reader) · sha256(paragraph) · sha256(schema)", same([sha(G.GRID_READER), sha(G.GRID_BASE), sha(JSON.stringify(G.GRID_SCHEMA))], [
  "e49a161494726260f108648a074ed98b1d02f487626c8217570314a276918a21",
  "8132b5ed4e8c99f8635049c6a7e666d7a958ba7969889a4359b38a4cdb1857c8",
  "3d9c3a552c8d3347e0ca34ccc90fca8a6182f607b026f2a604e7fe675e873b23",
]), [sha(G.GRID_READER), sha(G.GRID_BASE), sha(JSON.stringify(G.GRID_SCHEMA))]);
const gridStep = BUILTINS.carousel.steps.find((s) => s.key === "grid")!;
const gridRead = BUILTINS.carousel.steps.find((s) => s.key === "gridRead")!;
check("A the built-in's grid call = the template's body (but enable_* the node sets itself) and its reading = the template's request (gemini 3.8 flash, 0.4)",
  same(Object.entries(gridStep.with ?? {}).filter(([k]) => k in bodyMd && !["prompt", "images"].includes(k)), Object.entries(bodyMd).filter(([k]) => !["prompt", "images", "enable_sync_mode", "enable_base64_output"].includes(k))) &&
  gridRead.with?.model === "google/gemini-3.8-flash" && gridRead.with?.temperature === 0.4, { grid: gridStep.with, read: gridRead.with });

// ── B. the fill-in, the scripts ──────────────────────────────────────────────────────────────────────────────────────
const ANSWER = {
  shot: " photo taken by someone else ", place: "beach at sunset", framing: "three-quarter body, camera at chest height...",
  keep: ["white bikini", " gold anklet ", "", "the striped towel."],
  shots: ["Shot one.", "Shot two", " Shot three. ", "Shot four!"],
};
const want = `${G.GRID_BASE}\n\nImage 1: photo taken by someone else, beach at sunset, three-quarter body, camera at chest height. Keep these details from image 1 in every panel: white bikini; gold anklet; the striped towel.\n\nTop-left panel: Shot one.\nTop-right panel: Shot two\nBottom-left panel: Shot three.\nBottom-right panel: Shot four!`;
const r1 = G.checkGridReading(ANSWER);
check("B the fill-in on a sample: the fields trimmed, a field's own closing dots dropped before the template's dot, keep joined with \"; \" (an empty one left out), the shots as given",
  "reading" in r1 && G.gridPrompt(r1.reading) === want, "reading" in r1 ? G.gridPrompt(r1.reading).slice(G.GRID_BASE.length) : r1);
const r2 = G.checkGridReading({ ...ANSWER, keep: [] });
check("B no keep → the keep sentence left out", "reading" in r2 && G.gridPrompt(r2.reading).includes("chest height.\n\nTop-left panel: ") && !G.gridPrompt(r2.reading).includes("Keep these"));
check("B a wrong shape → why (3 shots, keep not a list, not an object)",
  same(G.checkGridReading({ ...ANSWER, shots: ["a", "b", "c"] }), { error: "the reader gave 3 shots, not 4" }) &&
  same(G.checkGridReading({ ...ANSWER, keep: "x" }), { error: "keep is not a list of strings" }) && same(G.checkGridReading("x"), { error: "the answer is not a JSON object" }));

const PHOTO = "https://storage.ascensuslab.com/uploads/u/her.jpg";
const FACE = "https://storage.ascensuslab.com/characters/u/c/face.png";
const BUST = "https://storage.ascensuslab.com/characters/u/c/bust.png";
const ask = readingScript({ photo: PHOTO, face: FACE, extras: [{ url: "https://storage.ascensuslab.com/x.png", label: "Left side" }, { url: BUST, label: "bust, CLOTHES grey", assetId: "a" }] });
check("B grid-reading.js: [the reader prompt, her picture at 1536] in order, strict grid_reading with grid.ts's schema; the pictures [her picture, her face, the extra labelled “Bust, clothes grey” (any case)]",
  same(ask.parts, [{ text: G.GRID_READER }, { file: PHOTO, kind: "image", image: { edge: 1536 } }]) && ask.text === G.GRID_READER &&
  same(ask.response_format, { type: "json_schema", json_schema: { name: "grid_reading", strict: true, schema: G.GRID_SCHEMA } }) && same(ask.images, [PHOTO, FACE, BUST]), ask);
const refuse = (i: Obj) => { try { readingScript(i); return ""; } catch (e) { return e instanceof Error ? e.message : String(e); } };
check("B grid-reading.js refuses before the paid reading: no bust extra (says where to add it), no face, a video",
  refuse({ photo: PHOTO, face: FACE, extras: [{ url: BUST, label: "Bust" }] }) === "The grid needs her “Bust, clothes grey” picture: add it to her extras on her page." &&
  refuse({ photo: PHOTO, extras: [{ url: BUST, label: "Bust, clothes grey" }] }) === "The grid needs her face picture." &&
  refuse({ photo: "https://storage.ascensuslab.com/a.mp4", face: FACE }) === "The photo must be a picture, not a video.");
const out = promptScript({ answer: ANSWER, grid: 3, images: [PHOTO, FACE, BUST], usd: 0.0041 });
check("B grid-prompt.js = grid.ts on the same answer: the prompt, one item per grid (3), the same pictures, the reading's cost on grid 1 only; the reading kept (the run view shows it)",
  out.prompt === want && out.grids.length === 3 && out.grids.every((g: Any, i: number) => g.n === i + 1 && g.prompt === want && same(g.images, [PHOTO, FACE, BUST])) &&
  out.grids[0].analysisUsd === 0.0041 && out.grids[1].analysisUsd === null && same(out.reading, (r1 as Any).reading), out);
check("B grid-prompt.js: a count over 3 → 3; 0 → none; the same prompt for an empty keep as grid.ts",
  promptScript({ answer: ANSWER, grid: 7, images: [PHOTO, FACE, BUST] }).grids.length === 3 && promptScript({ answer: ANSWER, grid: 0, images: [PHOTO, FACE, BUST] }).grids.length === 0 &&
  promptScript({ answer: { ...ANSWER, keep: [] }, grid: 1, images: [PHOTO, FACE, BUST] }).prompt === G.gridPrompt((r2 as Any).reading));
let wrong = "";
try { promptScript({ answer: { ...ANSWER, shots: ["a"] }, grid: 1, images: [PHOTO, FACE, BUST] }); } catch (e) { wrong = e instanceof Error ? e.message : String(e); }
check("B grid-prompt.js: a wrong shape → the words", wrong === "Couldn't read the picture for the grid: the reading came back in the wrong shape (the reader gave 1 shots, not 4)", wrong);

// ── C. the crop rule ─────────────────────────────────────────────────────────────────────────────────────────────────
check("C 3584×4800 (the 4k 3:4 grid) → 4 × 1792×2400 at (0,0) (1792,0) (0,2400) (1792,2400), in slide order TL TR BL BR", same(G.gridCrops(3584, 4800), [
  { left: 0, top: 0, width: 1792, height: 2400 }, { left: 1792, top: 0, width: 1792, height: 2400 },
  { left: 0, top: 2400, width: 1792, height: 2400 }, { left: 1792, top: 2400, width: 1792, height: 2400 },
]), G.gridCrops(3584, 4800));
check("C an odd size 3585×4801 → 4 × 1792×2400; the right / bottom panels flush with the far edge (x 1793, y 2401): the middle column and row left out", same(G.gridCrops(3585, 4801), [
  { left: 0, top: 0, width: 1792, height: 2400 }, { left: 1793, top: 0, width: 1792, height: 2400 },
  { left: 0, top: 2401, width: 1792, height: 2400 }, { left: 1793, top: 2401, width: 1792, height: 2400 },
]), G.gridCrops(3585, 4801));
check("C every box inside the picture, none overlapping; too small (1×1) → none", [[3584, 4800], [3585, 4801], [17, 9], [2, 2]].every(([W, H]) => {
  const b = G.gridCrops(W, H);
  return b.length === 4 && b.every((x) => x.left >= 0 && x.top >= 0 && x.left + x.width <= W && x.top + x.height <= H) && b[1].left >= b[0].width && b[2].top >= b[0].height;
}) && G.gridCrops(1, 1).length === 0 && G.gridCrops(0, 4800).length === 0);

// ── D. the split on real pixels ──────────────────────────────────────────────────────────────────────────────────────
const TMP = mkdtempSync(join(tmpdir(), "carousel-grid-golden-"));
try {
  const noise = (n: number, seed: number) => {
    const b = Buffer.alloc(n);
    let x = seed;
    for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) >>> 0; b[i] = x >>> 24; }
    return b;
  };
  const regionOf = (raw: Buffer, W: number, ch: number, box: { left: number; top: number; width: number; height: number }) => {
    const out = Buffer.alloc(box.width * box.height * ch);
    for (let y = 0; y < box.height; y++) raw.copy(out, y * box.width * ch, ((box.top + y) * W + box.left) * ch, ((box.top + y) * W + box.left + box.width) * ch);
    return out;
  };
  const rawOf = async (input: string | Buffer) => {
    const { data, info } = await sharp(input).raw().toBuffer({ resolveWithObject: true });
    return { data, info };
  };
  for (const [label, W, H, ch, fmt] of [["RGB PNG 37×29 (odd)", 37, 29, 3, "png"], ["RGBA PNG 40×52", 40, 52, 4, "png"], ["JPEG 61×45", 61, 45, 3, "jpeg"]] as const) {
    const file = join(TMP, `src-${W}x${H}.${fmt}`);
    const img = sharp(noise(W * H * ch, W * 7 + H), { raw: { width: W, height: H, channels: ch } });
    writeFileSync(file, fmt === "png" ? await img.png().toBuffer() : await img.jpeg({ quality: 80 }).toBuffer());
    const src = await rawOf(file);
    const cut = await splitGridPngs(file);
    const boxes = G.gridCrops(W, H);
    const panels = await Promise.all(cut.pngs.map(async (p) => ({ meta: await sharp(p).metadata(), raw: await rawOf(p) })));
    check(`D ${label}: four panels, each a lossless PNG of floor(W/2)×floor(H/2), its pixels = the source's region byte for byte (the channels kept)`,
      cut.pngs.length === 4 && cut.width === Math.floor(W / 2) && cut.height === Math.floor(H / 2) &&
      panels.every((p, i) => p.meta.format === "png" && p.meta.width === boxes[i].width && p.meta.height === boxes[i].height && p.raw.info.channels === src.info.channels &&
        p.raw.data.equals(regionOf(src.data, W, src.info.channels, boxes[i]))),
      panels.map((p) => [p.meta.format, p.meta.width, p.meta.height, p.raw.info.channels]));
  }
  // an ICC profile (Display P3): kept, and the stored values unconverted — ffmpeg reads the files without colour management
  {
    const W = 48, H = 64;
    const file = join(TMP, "p3.png");
    writeFileSync(file, await sharp(noise(W * H * 3, 99), { raw: { width: W, height: H, channels: 3 } }).withIccProfile("p3").png().toBuffer());
    const cut = await splitGridPngs(file);
    const stored = (f: string, w: number, h: number) => {
      const r = spawnSync(ffmpegPath as unknown as string, ["-v", "error", "-i", f, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 26 });
      return r.status === 0 && r.stdout.length === w * h * 3 ? r.stdout : Buffer.alloc(0);
    };
    const src = stored(file, W, H);
    const iccSrc = (await sharp(file).metadata()).icc;
    const boxes = G.gridCrops(W, H);
    const ok = await Promise.all(cut.pngs.map(async (p, i) => {
      const f = join(TMP, `p3-${i}.png`);
      writeFileSync(f, p);
      const icc = (await sharp(p).metadata()).icc;
      return !!iccSrc && !!icc && icc.equals(iccSrc) && src.length > 0 && stored(f, boxes[i].width, boxes[i].height).equals(regionOf(src, W, 3, boxes[i]));
    }));
    check("D a Display P3 PNG: each panel keeps the ICC profile byte for byte and its stored values = the source's region (no conversion to sRGB)", ok.every(Boolean), ok);
  }
  {
    const file = join(TMP, "tiny.png");
    writeFileSync(file, await sharp(noise(12 * 12 * 3, 5), { raw: { width: 12, height: 12, channels: 3 } }).png().toBuffer());
    let why = "";
    try { await splitGridPngs(file); } catch (e) { why = e instanceof Error ? e.message : String(e); }
    check("D a picture too small to be a grid (12×12 → 6 px panels) → \"The grid is not a picture.\"", why === "The grid is not a picture.", why);
  }
} finally {
  rmSync(TMP, { recursive: true, force: true });
}

// ── E. the run's plan with and without a grid ────────────────────────────────────────────────────────────────────────
const C = BUILTINS.carousel;
const GRID_KEYS = ["gridRefs", "gridReading", "gridRead", "gridPlan", "grid", "split"];
const SLIDE_KEYS = ["reading", "read", "plan", "edit"];
const base = { photo: "https://storage.ascensuslab.com/uploads/u/her.jpg", characterId: "00000000-0000-4000-8000-000000000001", plan: { styles: ["now", "big", "moment", "pro"], perStyle: 2 } };
const est = (v: Obj) => estimateRun(C, { ...base, ...v }, [], registry);
const by = (e: Any, k: string) => e.steps.find((s: Any) => s.key === k);
const skipped = (e: Any, keys: string[]) => keys.every((k) => by(e, k).usd === 0 && /^skipped/.test(by(e, k).text));
const e0 = est({});
const e1 = est({ grid: 1, bust: "00000000-0000-4000-8000-0000000000b0" });
const e3 = est({ grid: 3, bust: "00000000-0000-4000-8000-0000000000b0" });
const eAlone = est({ plan: { styles: [], perStyle: 2 }, grid: 2 });
check("E no grid (the default 0 — the MCP's carousel, the Run sheet as before): the grid's six steps skipped by their `when`s, $0; the 8 slides priced at 1k",
  skipped(e0, GRID_KEYS) && Math.abs(by(e0, "edit").usd - 8 * 0.028) < 1e-9 && !skipped(e0, SLIDE_KEYS), e0.steps);
check("E grid 1 / grid 3: the grid's reading once, n × $0.056 (4k) on the key, the cut free; the slides unchanged",
  [[e1, 1], [e3, 3]].every(([e, n]) => by(e, "gridRead").usd > 0 && Math.abs(by(e, "grid").usd - (n as number) * 0.056) < 1e-9 && by(e, "split").usd === 0 && Math.abs(by(e, "edit").usd - by(e0, "edit").usd) < 1e-9),
  [e1.steps, e3.steps]);
check("E Grid alone (a plan with no style): the slides' reading, plan and edits skipped ($0); two grids priced",
  skipped(eAlone, SLIDE_KEYS) && Math.abs(by(eAlone, "grid").usd - 2 * 0.056) < 1e-9, eAlone.steps);
const scope = (inputs: Obj, steps: Obj = {}) => ({ inputs: { grid: 0, ...inputs }, steps, run: { id: "" } }) as Any;
const whenOf = (k: string) => C.steps.find((s) => s.key === k)!.when as string;
check("E the `when`s: the grid's first two on $inputs.grid (0 → no; 1–3 → yes), each later one on the step before it (her bust missing → the pictures step skips → nothing after it is sent); the slides' on $inputs.plan.styles",
  !whenValue(whenOf("gridRefs"), scope({ grid: 0 })) && whenValue(whenOf("gridRefs"), scope({ grid: 2 })) && whenOf("gridReading") === "$inputs.grid" &&
  same(["gridRead", "gridPlan", "grid", "split"].map(whenOf), ["$steps.gridReading.outputs.parts", "$steps.gridRead.outputs.json", "$steps.gridPlan.outputs.grids", "$steps.grid.outputs.image"]) &&
  !whenValue(whenOf("gridRead"), scope({ grid: 1 }, { gridReading: { outputs: null } })) && whenValue(whenOf("gridRead"), scope({ grid: 1 }, { gridReading: { outputs: { parts: [{ text: "x" }] } } })) &&
  SLIDE_KEYS.every((k) => whenOf(k) === "$inputs.plan.styles") && !whenValue(whenOf("edit"), scope({ plan: { styles: [] } })) && whenValue(whenOf("edit"), scope({ plan: { styles: ["now"] } })),
  C.steps.map((s) => [s.key, s.when]));

console.log(`\n${pass}/${pass + fails.length} passed`);
if (fails.length) {
  console.log("FAILED:\n  " + fails.join("\n  "));
  process.exit(1);
}
