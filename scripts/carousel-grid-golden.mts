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
//   F  CM1 (2026-12-12): the models — carouselCallFields' default = today's bytes (slides 1k, grid 4k), a Seedream / GPT /
//      catalog pick its own fields, Nano at 2k; the reader check; the recipe on fakes (no pick = every request as before);
//      the cut slides' rows (shape, $0 in every money reader, in the Feed's set, ids per step / grid / panel)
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
const body = G.gridRequestBody("<grid prompt>", ["<source>", "<face ref>", "<bust ref: the character's Bust-up, slot 06 (NG1)>"]);
check("A the Atlas body = the template's, key for key in its order, value for value (4k, 3:4, seed -1, top_p 0.95, temperature 1, thinking default, sync / web / base64 off)",
  same(body, bodyMd) && same(Object.keys(body), Object.keys(bodyMd)), { app: body, md: bodyMd });
check("A the template's numbers: $0.056 a 4k grid, 4 slides a grid, at most 3, 4k / 3:4 / edit-developer; her bust = her Bust-up 06 (NG1)",
  G.CAROUSEL_GRID_USD === 0.056 && /\$0\.056 per 4k grid/.test(MD) && G.GRID_SLIDES === 4 && G.GRID_MAX === 3 && G.GRID_RESOLUTION === "4k" && G.GRID_ASPECT === "3:4" &&
  G.GRID_MODEL === "google/nano-banana-2/edit-developer" && MD.includes("character's Bust-up (slot 06"));
// a change to the .md and grid.ts together still lands here (the owner's words change only on his word — NG1 12-15:
// "its grey clothes" → "its clothes", the bust picture being his Bust-up 06 since his "no grey bikinis" ask)
check("A PIN the owner's wording: sha256(reader) · sha256(paragraph) · sha256(schema)", same([sha(G.GRID_READER), sha(G.GRID_BASE), sha(JSON.stringify(G.GRID_SCHEMA))], [
  "e49a161494726260f108648a074ed98b1d02f487626c8217570314a276918a21",
  "fc29236a274cf493fe61a5809392848b750a334e5f0f9d9f8758be025ae38abd",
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
const ask = readingScript({ photo: PHOTO, face: FACE, extras: [{ url: BUST, label: "Bust-up", assetId: "a" }] });
check("B grid-reading.js: [the reader prompt, her picture at 1536] in order, strict grid_reading with grid.ts's schema; the pictures [her picture, her face, the bust extra the run was given (NG1: her Bust-up 06, any label)]",
  same(ask.parts, [{ text: G.GRID_READER }, { file: PHOTO, kind: "image", image: { edge: 1536 } }]) && ask.text === G.GRID_READER &&
  same(ask.response_format, { type: "json_schema", json_schema: { name: "grid_reading", strict: true, schema: G.GRID_SCHEMA } }) && same(ask.images, [PHOTO, FACE, BUST]), ask);
const refuse = (i: Obj) => { try { readingScript(i); return ""; } catch (e) { return e instanceof Error ? e.message : String(e); } };
check("B grid-reading.js refuses before the paid reading: no bust extra (says where to add it), no face, a video",
  refuse({ photo: PHOTO, face: FACE, extras: [] }) === "The grid needs her Bust-up picture (06): add it on her page." && refuse({ photo: PHOTO, face: FACE, extras: [{ label: "Bust-up" }] }) === "The grid needs her Bust-up picture (06): add it on her page." &&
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

// ── F. CM1 (2026-12-12): the models — the default run sends today's bytes; a pick sends its own fields; the cut rows ────
{
  const M = await import("@/lib/carousel/makers");
  const { carousel: recipe, SETTINGS } = await import("@/lib/recipes/carousel");
  const { NANO_EDIT_MODEL } = await import("@/lib/carousel/types");
  const { listLlmModels, getLlmModel } = await import("@/lib/workflows/llmCatalog");
  const { MODELS } = await import("@/lib/llm-models");
  const CU = await import("@/lib/carousel/cutRows");
  const { spendRowUsd, searchBarMoney, guardRowSpendUsd } = {
    spendRowUsd: (await import("@/lib/useSpend")).rowUsd,
    searchBarMoney: (await import("@/lib/search/server")).barMoney,
    guardRowSpendUsd: (await import("@/lib/mcp/guard")).rowSpendUsd,
  };
  const { galleryOf } = await import("@/components/feed/jobsView");
  const { isModelRunRow } = await import("@/lib/models/types");
  const { readWorkflowParams } = await import("@/lib/workflows/types");

  check("F the defaults: Nano Banana 2 (= NANO_EDIT_MODEL = GRID_MODEL = the recipe's), Gemini 3.8 Flash, 3:4@1k slides, 3:4@4k grid, 2 / 3 pictures",
    M.CAROUSEL_MAKER === NANO_EDIT_MODEL && M.CAROUSEL_MAKER === G.GRID_MODEL && M.CAROUSEL_MAKER === SETTINGS.slideModel && M.CAROUSEL_READER === MODELS.carouselRead &&
    M.CAROUSEL_SLIDE_SIZE === `${SETTINGS.aspectRatio}@${SETTINGS.resolution}` && M.CAROUSEL_GRID_SIZE === `${G.GRID_ASPECT}@${G.GRID_RESOLUTION}` && M.SLIDE_PICTURES === 2 && M.GRID_PICTURES === 3);

  // today's fields, as the recipe wrote them before CM1 (the literal, key for key)
  const today = (res: string, prompt: string, images: string[], usd: unknown) => ({
    model: NANO_EDIT_MODEL, prompt, images, resolution: res, aspect_ratio: "3:4", seed: -1, top_p: 0.95, temperature: 1, thinking_level: "default",
    enable_web_search: false, characterId: "C1", analysisUsd: usd,
  });
  const imgs = ["https://storage.ascensuslab.com/uploads/u/her.jpg", "https://storage.ascensuslab.com/characters/c/face.png"];
  const call = (k: "slide" | "grid", more: Obj = {}) => M.carouselCallFields(k, { prompt: "P", images: imgs, characterId: "C1", analysisUsd: 0.004, ...more });
  check("F carouselCallFields, no pick: the slide = today's bytes (1k), the grid = today's bytes (4k)",
    JSON.stringify(call("slide")) === JSON.stringify(today("1k", "P", imgs, 0.004)) && JSON.stringify(call("grid")) === JSON.stringify(today("4k", "P", imgs, 0.004)),
    [call("slide"), call("grid")]);
  check("F carouselCallFields, Nano Banana 2 picked by id at 2k / 9:16@4k: today's fields with only the ratio and resolution changed; a size it does not offer → the default's part",
    JSON.stringify(call("slide", { maker: NANO_EDIT_MODEL, size: "3:4@2k" })) === JSON.stringify(today("2k", "P", imgs, 0.004)) &&
    (call("slide", { size: "9:16@4k" }) as Obj).aspect_ratio === "9:16" && (call("slide", { size: "9:16@4k" }) as Obj).resolution === "4k" &&
    (call("grid", { size: "7:5@8k" }) as Obj).aspect_ratio === "3:4" && (call("grid", { size: "7:5@8k" }) as Obj).resolution === "4k",
    call("slide", { maker: NANO_EDIT_MODEL, size: "3:4@2k" }));
  check("F carouselCallFields, an unknown / bad maker id → Nano Banana 2 (never generators' Seedream default)",
    JSON.stringify(call("slide", { maker: "not a model" })) === JSON.stringify(today("1k", "P", imgs, 0.004)) && JSON.stringify(call("slide", { maker: "" })) === JSON.stringify(today("1k", "P", imgs, 0.004)));
  const sd = call("slide", { maker: "bytedance/seedream-v5.5/edit", size: "1728*2304" });
  check("F carouselCallFields, Seedream 5.5 Edit: its own fields (reference_images, W*H size, png) + analysisUsd",
    JSON.stringify(sd) === JSON.stringify({ model: "bytedance/seedream-v5.5/edit", reference_images: imgs, prompt: "P", size: "1728*2304", output_format: "png", characterId: "C1", analysisUsd: 0.004 }), sd);
  const gp = call("grid", { maker: "openai/gpt-image-2.6-flare/edit", size: "1024x1536", images: [...imgs, "https://storage.ascensuslab.com/characters/c/bust.png"] });
  check("F carouselCallFields, GPT Image 2.6 Flare on the grid: images (3), size, its fixed quality / moderation / format + analysisUsd",
    JSON.stringify(gp) === JSON.stringify({ model: "openai/gpt-image-2.6-flare/edit", images: [...imgs, "https://storage.ascensuslab.com/characters/c/bust.png"], prompt: "P", size: "1024x1536", quality: "high", moderation: "low", output_format: "png", characterId: "C1", analysisUsd: 0.004 }), gp); // ST6: high
  const spec = call("slide", { maker: "vendor/some-model/edit", makerSpec: "image_urls|1|ratio", size: "3:4@2k" });
  check("F carouselCallFields, a picked catalog model by its spec (at most 1 picture, ratio): its field, the first picture only, the ratio + resolution",
    JSON.stringify(spec) === JSON.stringify({ model: "vendor/some-model/edit", image_urls: [imgs[0]], prompt: "P", aspect_ratio: "3:4", resolution: "2k", characterId: "C1", analysisUsd: 0.004 }), spec);
  const grok = M.carouselMakerOf("xai/grok-imagine-image-2.0-developer/edit");
  check("F makerRefusedFor: a slide (2) fits Grok (3), a grid (3) fits; a one-picture model refuses both in words; Nano fits",
    M.makerRefusedFor(grok, M.SLIDE_PICTURES) === null && M.makerRefusedFor(grok, M.GRID_PICTURES) === null &&
    /takes at most 1 picture; this sends 3 \(her picture, her face, her bust\)/.test(M.makerRefusedFor(M.carouselMakerOf("v/x/edit", "image|1|none||1"), 3) ?? "") &&
    M.makerRefusedFor(M.carouselMakerOf(undefined), M.GRID_PICTURES) === null);

  const all = listLlmModels({ all: true });
  const fit = all.find((m) => m.id !== MODELS.carouselRead && m.vision && m.structuredOutputs)!;
  const blind = all.find((m) => !m.vision && m.structuredOutputs)!;
  const loose = all.find((m) => m.vision && !m.structuredOutputs)!;
  check("F carouselReaderOf: a listed model that sees pictures and answers a schema is called; blind / schema-less / unlisted / empty → Gemini 3.8 Flash",
    M.carouselReaderOf(fit.id, getLlmModel) === fit.id && M.carouselReaderOf(blind?.id, getLlmModel) === MODELS.carouselRead &&
    M.carouselReaderOf(loose?.id, getLlmModel) === MODELS.carouselRead && M.carouselReaderOf("nobody/none", getLlmModel) === MODELS.carouselRead &&
    M.carouselReaderOf(undefined, getLlmModel) === MODELS.carouselRead && M.carouselReaderOf("", getLlmModel) === MODELS.carouselRead, { fit: fit?.id, blind: blind?.id, loose: loose?.id });

  // the recipe on fakes: every node's / map item's fields as sent
  const runRecipe = async (inputs: Obj) => {
    const sent: Record<string, unknown[]> = {};
    const put = (k: string, v: unknown) => (sent[k] ??= []).push(v);
    await recipe.run({
      input: (k: string) => inputs[k],
      outline: C,
      skip: async () => {},
      node: async (k: string, f: Obj) => {
        put(k, f);
        if (k === "who" || k === "gridRefs") return { job: { characters: [{ face: { url: imgs[1] } }] }, extras: [{ url: "https://storage.ascensuslab.com/characters/c/bust.png", label: "Bust-up" }] };
        if (k === "read" || k === "gridRead") return { json: { ok: true }, usd: 0.004 };
        if (k === "split") return { urls: ["a", "b", "c", "d"] };
        return {};
      },
      code: async (k: string, _fn: unknown, f: Obj) => {
        put(k, f);
        if (k === "reading") return { parts: [{ text: "R" }], response_format: { type: "json_schema" }, styles: [], slides: [], templates: null };
        if (k === "plan") return { slides: [{ prompt: "S1", images: imgs, analysisUsd: 0.004 }, { prompt: "S2", images: imgs, analysisUsd: null }] };
        if (k === "gridReading") return { parts: [{ text: "G" }], response_format: { type: "json_schema" }, images: imgs, template: null };
        if (k === "gridPlan") return { grids: [{ prompt: "G1", images: imgs, analysisUsd: 0.004 }] };
        return {};
      },
      map: async (k: string, items: unknown, fieldsOf: (item: Obj, i: number) => Obj) => {
        (items as Obj[]).forEach((it, i) => put(k, fieldsOf(it, i)));
        return { image: (items as Obj[]).map((_, i) => `https://storage.ascensuslab.com/x/${k}-${i}.png`) };
      },
    } as Any);
    return sent;
  };
  const base1 = { photo: imgs[0], characterId: "C1", faceAssetId: "F1", plan: { styles: ["now"], perStyle: 2 }, grid: 1, bust: "B1" };
  const d = await runRecipe(base1);
  check("F the recipe with none of the new inputs: both readings on Gemini 3.8 Flash (the fields as before), the slides and the grid = today's bytes",
    JSON.stringify(d.read) === JSON.stringify([{ model: MODELS.carouselRead, parts: [{ text: "R" }], temperature: SETTINGS.readTemperature, response_format: { type: "json_schema" }, usdOnRow: true }]) &&
    JSON.stringify(d.gridRead) === JSON.stringify([{ model: MODELS.carouselRead, parts: [{ text: "G" }], temperature: SETTINGS.readTemperature, response_format: { type: "json_schema" }, usdOnRow: true }]) &&
    JSON.stringify(d.edit) === JSON.stringify([today("1k", "S1", imgs, 0.004), today("1k", "S2", imgs, null)]) &&
    JSON.stringify(d.grid) === JSON.stringify([today("4k", "G1", imgs, 0.004)]) && JSON.stringify(d.split) === JSON.stringify([{ op: "split", grids: ["https://storage.ascensuslab.com/x/grid-0.png"] }]),
    d);
  const p = await runRecipe({ ...base1, reader: fit.id, readerName: "R", maker: "bytedance/seedream-v5.5/edit", makerName: "Seedream", size: "1728*2304", gridMaker: NANO_EDIT_MODEL, gridSize: "3:4@2k" });
  check("F the recipe with picks: the reader on both readings, Seedream's fields on the slides, Nano at 2k on the grid",
    (d.read[0] as Obj).model === MODELS.carouselRead && (p.read[0] as Obj).model === fit.id && (p.gridRead[0] as Obj).model === fit.id &&
    JSON.stringify(p.edit[0]) === JSON.stringify({ model: "bytedance/seedream-v5.5/edit", reference_images: imgs, prompt: "S1", size: "1728*2304", output_format: "png", characterId: "C1", analysisUsd: 0.004 }) &&
    JSON.stringify(p.grid[0]) === JSON.stringify(today("2k", "G1", imgs, 0.004)), p);
  check("F the recipe's finals: the slides and the cut slides (the 4K grid is a step on the way)", same(recipe.finals, ["edit", "split"]));

  // the cut rows
  const stamp = { workflow: { runId: "R1", stepId: "S1", key: "split", attempt: 2, final: true }, note: "Studio · Carousel" };
  const row = CU.gridCutRow({ id: "00000000-0000-4000-8000-00000000c001", userId: "U1", characterId: "C1", url: "https://storage.ascensuslab.com/uploads/U1/grid-R1-split-2-1-2.png", grid: 1, panel: 2, of: "https://storage.ascensuslab.com/x/grid-0.png", width: 1792, height: 2400, now: "2026-12-12T08:00:00.000Z", extraParams: stamp });
  check("F a cut slide's row: completed, the character's, mode / endpoint \"edit\", model grid-cut, \"Grid 1 · 2/4\", image_urls = the panel, the step's stamp (final) and gridCut",
    row.status === "completed" && row.user_id === "U1" && row.character_id === "C1" && row.mode === "edit" && row.endpoint === "edit" && row.model === CU.CUT_MODEL && row.prompt === "Grid 1 · 2/4" &&
    same(row.image_urls, ["https://storage.ascensuslab.com/uploads/U1/grid-R1-split-2-1-2.png"]) && readWorkflowParams(row.params)?.final === true && (row.params as Obj).note === "Studio · Carousel" &&
    same(CU.gridCutOf(row.params), { grid: 1, panel: 2, of: "https://storage.ascensuslab.com/x/grid-0.png" }) && CU.gridCutOf({}) === null, row);
  const spendRow = { mode: row.mode as string, prompt: row.prompt as string, params: row.params as Obj, image_urls: row.image_urls as string[] };
  check("F a cut slide is $0 in every money reader (useSpend rowUsd, search barMoney, the guard's rowSpendUsd) — never a model run, never Nano Banana's",
    spendRowUsd(spendRow) === 0 && searchBarMoney({ mode: spendRow.mode, params: spendRow.params } as Any) === 0 && guardRowSpendUsd({ mode: spendRow.mode, status: "completed" } as Any) === 0 &&
    !isModelRunRow(spendRow) && row.model !== NANO_EDIT_MODEL);
  const job = { id: "j", dbId: "j", seed: 0, prompt: row.prompt, width: 1792, height: 2400, status: "done", startedAt: 1, images: row.image_urls, params: row.params, mode: row.mode, model: row.model } as Any;
  check("F a cut slide is in the Feed's set (galleryOf: as an edit row is)", galleryOf([job]).length === 1);
  const { cutGenerationId } = await import("@/lib/workflows/ids");
  check("F the cut rows' ids: per (step, grid, panel), the same on every attempt; distinct per panel",
    cutGenerationId("S1", 1, 2) === cutGenerationId("S1", 1, 2) && new Set([1, 2, 3, 4].flatMap((pn) => [1, 2].map((g) => cutGenerationId("S1", g, pn)))).size === 8 && cutGenerationId("S1", 1, 2) !== cutGenerationId("S2", 1, 2));
}

// ── G. wave 4 A11 (2026-12-12): a retry of the split leaves no file without a row ─────────────────────────────────────
// The cut rows' ids are the same on every attempt (F above), but each panel's file was keyed by the attempt
// (grid-<run>-<step>-<attempt>-<g>-<i>.png): a retry wrote new files and moved the rows onto them, so the first
// attempt's files were left with no row pointing at them. Forward only: one key per (run, step, grid, panel), and a
// retry that finds its panel stored uses it (no second upload, nothing overwritten, no stored file deleted).
{
  const { readFileSync } = await import("node:fs");
  const media = readFileSync("src/lib/workflows/nodes/media.ts", "utf8");
  const split = media.slice(media.indexOf('if (op === "split") {'), media.indexOf('if (op === "maskcut") {'));
  const keys = [...split.matchAll(/`uploads\/\$\{ctx\.userId\}\/grid-[^`]*`/g)].map((m) => m[0]);
  check("G the split names each panel's file once: the step's full id, grid, panel — not the attempt", split.length > 200 && keys.length === 1 && !keys[0].includes("ctx.attempt") && /\$\{g \+ 1\}-\$\{i \+ 1\}\.png`$/.test(keys[0]), keys);
  check("G a retry finds its panel stored (headR2) and uses it: one upload per panel ever", /await headR2\(panelKey\)/.test(split) && /putBytesToR2\(panelKey, png, "image\/png"\)/.test(split), split.slice(0, 200));
}

// ── H. the audit's read of PR 342 (A11): the split on fakes — each panel's file is the STEP's (its full id: the same on
// every attempt, distinct per run and per map item). Two runs of one account whose ids share their first 8 hex and
// whose split has the same key each store their own panels (before: run 2 found run 1's and used them as its slides);
// a retry of the same step stores nothing (each panel found stored: 0 puts, the same files).
{
  const { r2Client, R2_PUBLIC } = await import("@/lib/r2");
  const bucket = new Map<string, number>();
  const puts: string[] = [];
  const client = r2Client() as Any;
  const send0 = client.send;
  client.send = async (command: Any) => {
    const name = command?.constructor?.name;
    const key = String(command?.input?.Key ?? "");
    if (name === "HeadObjectCommand") {
      if (!bucket.has(key)) throw Object.assign(new Error("NotFound"), { name: "NotFound", $metadata: { httpStatusCode: 404 } });
      return { ContentLength: bucket.get(key), ContentType: "image/png" };
    }
    if (name === "PutObjectCommand") {
      puts.push(key);
      bucket.set(key, (command.input.Body as Buffer).length);
      return {};
    }
    throw new Error(`unexpected ${name}`);
  };
  const UID = "user-h1";
  const gridUrl = `${R2_PUBLIC()}/uploads/${UID}/grid-source.png`;
  const W = 64, H = 96;
  const gridPng = await sharp(Buffer.alloc(W * H * 3, 128), { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
  const fetch0 = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL) => String(u) === gridUrl
    ? new Response(new Uint8Array(gridPng), { headers: { "content-type": "image/png", "content-length": String(gridPng.length) } })
    : new Response("no", { status: 404 })) as typeof fetch;
  const node = registry.media;
  const split = async (runId: string, stepId: string, attempt: number) => {
    const upserts: Obj[][] = [];
    const ctx = {
      admin: { from: () => ({ upsert: async (rows: Obj[]) => (upserts.push(rows), { error: null }) }) },
      userId: UID, runId, stepId, stepKey: "grid_cut", attempt, characterId: null, now: () => Date.parse("2026-12-12T15:00:00Z"),
      generationId: () => "g", deadlineMs: Date.now() + 60_000,
      extraParams: { workflow: { runId, stepId, key: "grid_cut", attempt } },
    } as Any;
    const before = puts.length;
    const r = (await node.start(ctx, { op: "split", grids: [gridUrl] })) as Any;
    return { ok: r?.ok === true, urls: (r?.outputs?.urls ?? []) as string[], puts: puts.length - before, rows: upserts.flat().length, error: r?.error };
  };
  try {
    const a1 = await split("abcdef12-0000-4000-8000-000000000001", "11111111-aaaa-4aaa-8aaa-000000000001", 1);
    const b1 = await split("abcdef12-0000-4000-8000-000000000002", "22222222-bbbb-4bbb-8bbb-000000000002", 1);
    const a2 = await split("abcdef12-0000-4000-8000-000000000001", "11111111-aaaa-4aaa-8aaa-000000000001", 2);
    check("H the first split: four panels stored, four rows", a1.ok && a1.urls.length === 4 && new Set(a1.urls).size === 4 && a1.puts === 4 && a1.rows === 4, a1);
    check("H another run, same 8-hex prefix and step key: its own four files (none of the first run's reused)",
      b1.ok && b1.puts === 4 && b1.urls.length === 4 && b1.urls.every((u) => !a1.urls.includes(u)), { a1: a1.urls, b1 });
    check("H a retry of the first run's step: each panel found stored — 0 puts, the same four files", a2.ok && a2.puts === 0 && same(a2.urls, a1.urls) && a2.rows === 4, a2);
  } finally {
    client.send = send0;
    globalThis.fetch = fetch0;
  }
}

console.log(`\n${pass}/${pass + fails.length} passed`);
if (fails.length) {
  console.log("FAILED:\n  " + fails.join("\n  "));
  process.exit(1);
}
