// SZ1 golden (2026-11-30, Adam: "no model, photo or video, may show anything but classic resolution names anywhere in the
// app") — src/lib/models/sizeClass.ts, offline and free:
//   A  the classes: pictures by megapixels (≤ 2 → 1K, ≤ 5 → 2K, ≤ 20 → 4K, above → 8K), videos by the 16:9 height of the
//      pixel count (480p / 720p / 1080p / 1440p / 4K / 8K), K and p names, upscales, two of one class ("+", or the shape)
//   B  free text (price tiers, old labels), the engine chips, the settings labels (optionLabel), the old edit sizes
//   C  EVERY model of catalog.snapshot.json: each price tier's size / resolution value and each tier's name as shown,
//      plus every saved schema's size / resolution options (scripts/fixtures/models/schemas) — as the settings list shows
//      them and as the shape picker shows them (one shape's sizes) — none may still show pixels or an odd name.
//      SIZE_SCHEMAS=<dir> also reads every schema saved in <dir> (e.g. a full download of the live schemas).
//   npm run size:golden    exit 0 = all passed; otherwise the failures, exit 1
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { classicLabels, classicSize, classicText, imageClassOf, isSizeField, showsOddSize, sizeKindOf, videoClassOf, type SizeKind } from "@/lib/models/sizeClass";
import { normalizeSchema } from "@/lib/models/schema";
import { imageChipsOf, imageSpecOf } from "@/lib/models/imagePicker";
import { chipsOf, specOf } from "@/lib/models/videoPicker";
import { optionLabel, tierText } from "@/components/models/modelsView";
import { EDIT_MODELS } from "@/lib/imageEdit/models";
import { ratioOf, shapeOf } from "@/lib/studio/play";
import type { CatalogEntry, FieldSpec } from "@/lib/models/types";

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
const labels = (values: unknown[], kind: SizeKind, field = "size") => classicLabels(values.map((v) => ({ value: v, label: String(v) })), kind, field).map((x) => x.label);
const titles = (values: unknown[], kind: SizeKind, field = "size") => classicLabels(values.map((v) => ({ value: v, label: String(v) })), kind, field).map((x) => x.title);

// ── A · the classes ──
check("A pictures by megapixels: 2.0 MP is still 1K, 5.0 MP still 2K, 20 MP still 4K", [
  imageClassOf(768, 1024), imageClassOf(1024, 1536), imageClassOf(1000, 2000), imageClassOf(1440, 1440), imageClassOf(2048, 2048), imageClassOf(2500, 2000),
  imageClassOf(2160, 2880), imageClassOf(3840, 2160), imageClassOf(4096, 4096), imageClassOf(5000, 4000), imageClassOf(7680, 4320),
], ["1K", "1K", "1K", "2K", "2K", "2K", "4K", "4K", "4K", "4K", "8K"]);
check("A GPT Image 3:4 (Adam's example): 2160×2880 | 768×1024 → 4K | 1K, the pixels in the tip", [labels(["2160x2880", "768x1024"], "image"), titles(["2160x2880", "768x1024"], "image")], [["4K", "1K"], ["2160×2880 px", "768×1024 px"]]);
check("A the model's own K names stay (case set): 1K · 2K · 4K · 1k → 1K; 1.5K reads 2K (1536² = 2.4 MP), told from 2K by +", [labels(["1K", "2K", "4K"], "image"), labels(["1k", "2k", "4k", "8k"], "image", "resolution"), labels(["1.5K", "2K"], "image")], [["1K", "2K", "4K"], ["1K", "2K", "4K", "8K"], ["2K", "2K+"]]);
check("A one shape, two sizes of one class (Seedream 1:1): 2048² · 1536² · 1024² → 2K+ · 2K · 1K", labels(["2048*2048", "1536*1536", "1024*1024"], "image"), ["2K+", "2K", "1K"]);
check("A one class in several shapes (a flat list): the shape tells them apart", labels(["1024x1024", "1024x768", "2048x2048", "2048x1152", "2160x2880"], "image"), ["1K · 1:1", "1K · 4:3", "2K · 1:1", "2K · 16:9", "4K"]);
check("A videos by the 16:9 height of the pixel count: 832×480 · 624² · 960² · 1088×832 · 1080×1920 · 1440² · 2560×1440 · 3840×2160", [
  videoClassOf(832, 480), videoClassOf(624, 624), videoClassOf(960, 960), videoClassOf(1088, 832), videoClassOf(1080, 1920), videoClassOf(1440, 1440), videoClassOf(2560, 1440), videoClassOf(3840, 2160),
], ["480p", "480p", "720p", "720p", "1080p", "1080p", "1440p", "4K"]);
check("A video names: 720P → 720p; 768P → 720p (told from 720p by +); 540p / 360p / 240p → 480p; 2K → 1440p; 4k → 4K; 8k → 8K", [
  labels(["720P", "1080P"], "video", "resolution"), labels(["720p", "768P"], "video", "resolution"), labels(["540p"], "video", "resolution"), labels(["2k", "4k", "8k"], "video", "resolution"),
], [["720p", "1080p"], ["720p", "720p+"], ["480p"], ["1440p", "4K", "8K"]]);
check("A upscales: 1080p-esr → 1080p upscaled; 4k-SR → 4K upscaled; 1080p-esr & 60fps → 1080p upscaled · 60 fps; 2k-esr → 1440p upscaled", labels(["1080p", "1080p-esr", "4k-SR", "1080p-esr & 60fps", "2k-esr"], "video", "resolution"), ["1080p", "1080p upscaled", "4K upscaled", "1080p upscaled · 60 fps", "1440p upscaled"]);
check("A a video's bare heights (output_resolution 720 / 1080) → 720p / 1080p", labels(["720", "1080"], "video", "output_resolution"), ["720p", "1080p"]);
check("A not a size: auto · default · 16:9 · high stay as written, no tip", [labels(["auto", "default", "16:9", "high"], "image"), titles(["auto"], "image")], [["auto", "default", "16:9", "high"], [null]]);
check("A classicSize: null for a non-size; the class's base and rank", [classicSize("auto", "image"), classicSize("2048*2048", "image")?.base, classicSize("1080p-esr", "video")?.suffix], [null, "2K", " upscaled"]);

// ── B · text, chips, settings ──
check("B free text: pixels → class; dropped when a K is named; odd p / K names → class", [
  classicText("Low · 1024×1536", "image"), classicText("Square HD (1024×1024)", "image"), classicText("Square 2K · 1152×1152", "image"), classicText("768P · Sound enabled", "video"),
  classicText("1K / 1.5K · one input image", "image"), classicText("2 MP output · total", "image"), classicText("Per image, 4K (total pixels <= 8.29 MP)", "image"),
], ["Low · 1K", "Square HD (1K)", "Square 2K", "720p · Sound enabled", "1K / 2K · one input image", "2 MP output · total", "Per image, 4K (total pixels <= 8.29 MP)"]);
check("B tierText: only picture and video models are rewritten", [tierText("Low · 1024×1024", "image"), tierText("1024x1024 tokens", "audio")], ["Low · 1K", "1024x1024 tokens"]);
const sizeField = (name: string, values: string[]): FieldSpec => ({ name, label: name, description: "", kind: "select", required: false, options: values.map((v) => ({ value: v, label: v })) }) as FieldSpec;
check("B image engine chip: classes only (Seedream 4.x sizes 1K–4K; K names 1K–4K; a single 2K)", [
  imageChipsOf(imageSpecOf([sizeField("size", ["1024*1024", "2048*2048", "4096*4096"])]))[0],
  imageChipsOf(imageSpecOf([sizeField("resolution", ["1k", "2k", "4k"])]))[0].label,
  imageChipsOf(imageSpecOf([sizeField("size", ["2048*2048", "1536*1536"])]))[0].label,
], [{ key: "size", label: "1K–4K", title: "Output 1K–4K" }, "1K–4K", "2K"]);
check("B video engine chip: classic names (768P → 720p; 2K → 1440p; 540p–1080p → 480p–1080p; one class once)", [
  chipsOf(specOf([sizeField("resolution", ["768P", "1080P"])]))[0].label,
  chipsOf(specOf([sizeField("resolution", ["1080p", "2k"])]))[0].label,
  chipsOf(specOf([sizeField("quality", ["540p", "720p", "1080p"])]))[0].label,
  chipsOf(specOf([sizeField("resolution", ["720p", "768P"])]))[0].label,
], ["720p–1080p", "1080p–1440p", "480p–1080p", "720p"]);
const vres = sizeField("resolution", ["480p", "768P", "1080p-esr"]);
check("B optionLabel: a size field's options read their class (the model's kind, else read from the options); other fields as written", [
  vres.options!.map((o) => optionLabel(vres, o)), optionLabel(sizeField("size", ["2160x2880", "768x1024"]), { value: "2160x2880", label: "2160x2880" }, "image"),
  optionLabel(sizeField("style", ["1024x1024"]), { value: "1024x1024", label: "1024x1024" }, "image"),
], [["480p", "720p", "1080p upscaled"], "4K", "1024x1024"]);
const gpt = EDIT_MODELS.find((m) => m.key === "gpt")!.settings.find((x) => x.key === "size")!;
check("B the old Image mode's GPT sizes read class · shape, never pixels", gpt.options.map((o) => o.label), [
  "1K · 1:1", "1K · 4:3", "1K · 3:4", "1K · 2:3", "1K · 3:2", "2K · 1:1", "2K · 16:9", "2K · 9:16", "2K · 21:9", "2K · 9:21", "4K · 4:3", "4K · 3:4", "4K · 16:9", "4K · 9:16",
]);
check("B showsOddSize: pixels, 768P, 1.5K, 540p, 4k, 720P are odd; the classic set, + and words are not", [
  ["2160×2880", "768P", "1.5K", "540p", "4k", "720P", "3K"].map(showsOddSize), ["1K", "2K+", "4K · 3:4", "720p upscaled · 60 fps", "1440p", "Square HD (1K)", "auto", "8K"].map(showsOddSize),
], [[true, true, true, true, true, true, true], [false, false, false, false, false, false, false, false]]);

// ── C · every model ──
type Snap = { models: (CatalogEntry & { price: { rows: { label: string; quoteDefaults?: Record<string, unknown> }[] } })[] };
const snap = JSON.parse(readFileSync("src/lib/models/catalog.snapshot.json", "utf8")) as Snap;
const media = snap.models.filter((m) => m.kind === "image" || m.kind === "video");
const odd: string[] = [];
const notSizes = new Set<string>();
let tierValues = 0;
let tierNames = 0;
const tierModels = new Set<string>();
for (const m of media) {
  const kind = m.kind as SizeKind;
  const byKey = new Map<string, unknown[]>();
  for (const r of m.price.rows) {
    tierNames++;
    const shown = tierText(r.label, kind);
    if (showsOddSize(shown)) odd.push(`${m.id} tier "${r.label}" → "${shown}"`);
    for (const [k, v] of Object.entries(r.quoteDefaults ?? {})) {
      if (!isSizeField(k) || (typeof v !== "string" && typeof v !== "number")) continue;
      const at = byKey.get(k) ?? [];
      if (!at.some((x) => String(x) === String(v))) at.push(v);
      byKey.set(k, at);
    }
  }
  for (const [k, vals] of byKey) {
    tierModels.add(m.id);
    const ls = labels(vals, sizeKindOf(vals.map((value) => ({ value })), kind), k);
    vals.forEach((v, i) => {
      tierValues++;
      if (!classicSize(v, kind, k)) notSizes.add(`${k}=${String(v)}`);
      if (showsOddSize(ls[i])) odd.push(`${m.id} ${k}=${String(v)} → "${ls[i]}"`);
    });
  }
}

const dirs = ["scripts/fixtures/models/schemas", ...(process.env.SIZE_SCHEMAS ? [process.env.SIZE_SCHEMAS] : [])];
const seen = new Set<string>();
let schemaModels = 0;
let options = 0;
let sizeModels = 0;
for (const dir of dirs) {
  if (!existsSync(dir)) continue;
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".json")) continue;
    const m = media.find((e) => `${e.id.replaceAll("/", "-")}.json` === file);
    if (!m || seen.has(m.id)) continue;
    seen.add(m.id);
    let fields: FieldSpec[];
    try {
      fields = normalizeSchema(m, JSON.parse(readFileSync(`${dir}/${file}`, "utf8"))).fields;
    } catch {
      continue;
    }
    schemaModels++;
    let any = false;
    for (const f of fields) {
      if (!isSizeField(f.name) || !f.options?.length) continue;
      any = true;
      // as the settings list shows them (optionLabel over the whole list)
      for (const o of f.options) {
        options++;
        const shown = optionLabel(f, o, m.kind);
        if (!classicSize(o.value, sizeKindOf(f.options, m.kind), f.name)) notSizes.add(`${f.name}=${String(o.value)} (${o.label})`);
        if (showsOddSize(shown)) odd.push(`${m.id} ${f.name}=${String(o.value)} → "${shown}"`);
      }
      // as the shape picker shows them: one shape's sizes together, the loose ones together
      const groups = new Map<string, typeof f.options>();
      for (const o of f.options) {
        const s = shapeOf(o.value);
        const key = s ? ratioOf(s.w, s.h) : "loose";
        groups.set(key, [...(groups.get(key) ?? []), o]);
      }
      for (const g of groups.values()) {
        classicLabels(g, sizeKindOf(f.options, m.kind), f.name).forEach((x, i) => {
          if (showsOddSize(x.label)) odd.push(`${m.id} ${f.name}=${String(g[i].value)} (shape picker) → "${x.label}"`);
        });
      }
    }
    if (any) sizeModels++;
  }
}
check("C no displayed size anywhere still shows pixels or an odd name", odd.slice(0, 20), []);
console.log(`size-class golden: coverage — ${media.length} picture / video models in the snapshot: ${tierNames} price tier names, ${tierValues} tier size values over ${tierModels.size} models; ${schemaModels} saved schemas (${dirs.join(" + ")}): ${options} size / resolution options over ${sizeModels} models`);
if (notSizes.size) console.log(`size-class golden: left as written (not sizes): ${[...notSizes].sort().join(" · ")}`);
console.log(`size-class golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
