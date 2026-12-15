// SZ1 golden (2026-11-30, Adam: "no model, photo or video, may show anything but classic resolution names anywhere in the
// app") — src/lib/models/sizeClass.ts, offline and free:
//   A  the classes: pictures by megapixels (≤ 2 → 1K, ≤ 5 → 2K, ≤ 20 → 4K, above → 8K), videos by the 16:9 height of the
//      pixel count (480p / 720p / 1080p / 1440p / 4K / 8K), K and p names, upscales, two of one class (the shape; never
//      a "+" — SZ1b)
//   B  free text (price tiers, old labels), the engine chips, the settings labels (optionLabel), the old edit sizes
//   C  EVERY model of catalog.snapshot.json: each price tier's size / resolution value and each tier's name as shown,
//      plus every saved schema's size / resolution options (scripts/fixtures/models/schemas) — as the settings list shows
//      them and as the shape picker shows them (one shape's sizes) — none may still show pixels or an odd name.
//      SIZE_SCHEMAS=<dir> also reads every schema saved in <dir> (e.g. a full download of the live schemas).
//      SZ1b: no label is ever "2K+" / "720p+", and every (model, shape) offers at most one option per class.
//   D  SZ1b (Adam: "garde le vrai 2K") — one option per class in a shape: pictures the true one (Seedream 5.5 Edit 2K · 1K,
//      2K = 2048²; a 4K class of ≈ 8.3 MP frames: the largest), videos the largest (MiniMax 768P kept, read "720p", tip
//      "768P · 1366×768"; 720P hidden), hidden values mapped to the
//      kept one for display, selection and sending (ShapePicker's / panelOf's value, sentSettings, inputsOf)
//   E  SZ1c (Adam: "all the upscale options etc. must stay visible in the Playground") — `mode` "playground": every saved
//      schema's size field offers ALL its options (count = the schema's), every label + detail is unique in its list and
//      in each shape, no main label shows pixels or an odd name, a value is selected and sent as it is; Seedream 5.5 Edit
//      1:1 "2K 2048² · 2K 1536² · 1K", Seedance 2.5's 12 options, MiniMax 720P · 768P, the upscaler's 240p–540p. The
//      Studios' rule (A–D) is unchanged: "studio" is the default everywhere.
//   npm run size:golden    exit 0 = all passed; otherwise the failures, exit 1
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { classicLabels, classicSize, classicText, imageClassOf, isSizeField, keptSizeValue, offeredSizeField, offeredSizeValue, showsOddSize, shownSizeOptions, sizeChoices, sizeKindOf, videoClassOf, type SizeKind } from "@/lib/models/sizeClass";
import { normalizeSchema } from "@/lib/models/schema";
import { imageChipsOf, imageSpecOf } from "@/lib/models/imagePicker";
import { chipsOf, specOf } from "@/lib/models/videoPicker";
import { inputsOf, optionDetail, optionLabel, tierText } from "@/components/models/modelsView";
import { panelOf } from "@/components/playground/modelPageView";
import { EDIT_MODELS } from "@/lib/imageEdit/models";
import { likeTiersOf, ratioOf, sentSettings, shapeOf, startShapeOf } from "@/lib/studio/play";
import { settingsLineOf } from "@/lib/studio/settingsLine";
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
check("A the model's own K names stay (case set): 1K · 2K · 4K · 1k → 1K; 1.5K reads 2K (1536² = 2.4 MP) — no + (SZ1b: only 2K is offered)", [labels(["1K", "2K", "4K"], "image"), labels(["1k", "2k", "4k", "8k"], "image", "resolution"), labels(["1.5K", "2K"], "image")], [["1K", "2K", "4K"], ["1K", "2K", "4K", "8K"], ["2K", "2K"]]);
check("A one shape, two sizes of one class (Seedream 1:1): 2048² · 1536² · 1024² read 2K · 2K · 1K (no +; SZ1b hides 1536²)", labels(["2048*2048", "1536*1536", "1024*1024"], "image"), ["2K", "2K", "1K"]);
check("A one class in several shapes (a flat list): the shape tells them apart", labels(["1024x1024", "1024x768", "2048x2048", "2048x1152", "2160x2880"], "image"), ["1K · 1:1", "1K · 4:3", "2K · 1:1", "2K · 16:9", "4K"]);
check("A videos by the 16:9 height of the pixel count: 832×480 · 624² · 960² · 1088×832 · 1080×1920 · 1440² · 2560×1440 · 3840×2160", [
  videoClassOf(832, 480), videoClassOf(624, 624), videoClassOf(960, 960), videoClassOf(1088, 832), videoClassOf(1080, 1920), videoClassOf(1440, 1440), videoClassOf(2560, 1440), videoClassOf(3840, 2160),
], ["480p", "480p", "720p", "720p", "1080p", "1080p", "1440p", "4K"]);
check("A video names: 720P → 720p; 768P → 720p (no +; SZ1b hides it); 540p / 360p / 240p → 480p; 2K → 1440p; 4k → 4K; 8k → 8K", [
  labels(["720P", "1080P"], "video", "resolution"), labels(["720p", "768P"], "video", "resolution"), labels(["540p"], "video", "resolution"), labels(["2k", "4k", "8k"], "video", "resolution"),
], [["720p", "1080p"], ["720p", "720p"], ["480p"], ["1440p", "4K", "8K"]]);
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
// PL3 REPIN (2026-12-15): "1.5K" is Seedream's own tier name, no longer odd ("1.5k" written small still is)
check("B showsOddSize: pixels, 768P, 1.5k, 540p, 4k, 720P and SZ1's old 2K+ / 720p+ are odd; the classic set, Seedream's 1.5K and words are not", [
  ["2160×2880", "768P", "1.5k", "540p", "4k", "720P", "3K", "2K+", "720p+"].map(showsOddSize), ["1K", "4K · 3:4", "720p upscaled · 60 fps", "1440p", "Square HD (1K)", "auto", "8K", "Low · 1K", "1.5K · 3:4"].map(showsOddSize),
], [[true, true, true, true, true, true, true, true, true], [false, false, false, false, false, false, false, false, false]]);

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
const twice: string[] = [];
const upOffered: string[] = [];
const upHidden = new Map<string, string[]>();
const lostPairs = new Set<string>();
let hiddenOpts = 0;
const pgLost: string[] = [];
const pgTwins: string[] = [];
const marked: string[] = []; // PL3: the models whose size field is marked ownTiers
let pgOptions = 0;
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
      if (f.ownTiers) marked.push(m.id);
      // as the settings list shows them (optionLabel over the whole list)
      for (const o of f.options) {
        options++;
        const shown = optionLabel(f, o, m.kind);
        if (!classicSize(o.value, sizeKindOf(f.options, m.kind), f.name)) notSizes.add(`${f.name}=${String(o.value)} (${o.label})`);
        if (showsOddSize(shown)) odd.push(`${m.id} ${f.name}=${String(o.value)} → "${shown}"`);
      }
      // as the shape picker shows them (SZ1b: the offered options only): one shape's sizes together, the loose ones
      // together — at most one option per class in each
      const k = sizeKindOf(f.options, m.kind);
      const t = !!f.ownTiers; // PL3: Seedream's own tiers (1.5K a class of its own)
      const offered = offeredSizeField(f, m.kind).options ?? [];
      const groups = new Map<string, typeof f.options>();
      const allGroups = new Map<string, number>();
      for (const o of f.options) {
        const s = shapeOf(o.value);
        const key = s ? ratioOf(s.w, s.h) : "loose";
        allGroups.set(key, (allGroups.get(key) ?? 0) + 1);
        if (offered.includes(o)) groups.set(key, [...(groups.get(key) ?? []), o]);
      }
      for (const [key, g] of groups) {
        const ls = classicLabels(g, k, f.name, "studio", t);
        ls.forEach((x, i) => {
          if (showsOddSize(x.label)) odd.push(`${m.id} ${f.name}=${String(g[i].value)} (shape picker) → "${x.label}"`);
        });
        const names = g.map((o) => classicSize(o.value, k, f.name, t)).filter((c) => !!c).map((c) => `${c!.ratio ?? ""}|${c!.base}${c!.suffix}`);
        if (new Set(names).size !== names.length) twice.push(`${m.id} ${f.name} ${key}: ${ls.map((x) => x.label).join(" · ")}`);
        if ((allGroups.get(key) ?? 0) > g.length) {
          lostPairs.add(`${m.id} · ${key}`);
          hiddenOpts += (allGroups.get(key) ?? 0) - g.length;
        }
      }
      // every hidden option maps to an offered one of its shape and class — an upscale to a native one (Higgsfield's way:
      // no upscale among a model's resolutions unless the list has nothing else, a dedicated upscaler)
      const { keptAt, shown } = sizeChoices(f.options, k, f.name, "studio", t);
      const up = (c: ReturnType<typeof classicSize>) => !!c && c.suffix.startsWith(" upscaled");
      const reads = f.options.map((o) => classicSize(o.value, k, f.name, t));
      const native = reads.some((c) => c && !up(c));
      f.options.forEach((o, i) => {
        const a = reads[i];
        const b = reads[keptAt[i]];
        if (!shown[keptAt[i]]) twice.push(`${m.id} ${f.name}=${String(o.value)} maps to a hidden option`);
        if (up(a) && native) {
          if (shown[i]) upOffered.push(`${m.id} ${f.name}=${String(o.value)}`);
          else {
            upHidden.set(m.id, [...(upHidden.get(m.id) ?? []), String(o.value)]);
            if (up(b)) twice.push(`${m.id} ${f.name}=${String(o.value)} → ${String(f.options![keptAt[i]].value)} (an upscale)`);
          }
          return;
        }
        if (a && b && (a.base !== b.base || a.ratio !== b.ratio || a.suffix !== b.suffix)) twice.push(`${m.id} ${f.name}=${String(o.value)} → ${String(f.options![keptAt[i]].value)} (another class or shape)`);
      });
    }
    // SZ1c · the Playground: every option offered (the field, panelOf's row, the shape picker), each told apart
    for (const f of fields) {
      if (!isSizeField(f.name) || !f.options?.length) continue;
      const k = sizeKindOf(f.options, m.kind);
      const pgField = offeredSizeField(f, m.kind, "playground");
      const row = panelOf({ fields: [f], kind: m.kind }, {}, "playground").settings.find((r) => r.field.name === f.name);
      pgOptions += f.options.length;
      if (pgField !== f || (row && row.options.length !== f.options.length)) pgLost.push(`${m.id} ${f.name}: ${f.options.length} → ${pgField.options?.length} / row ${row?.options.length}`);
      const flat = f.options.map((o) => {
        const label = optionLabel(f, o, m.kind, "playground");
        if (showsOddSize(label)) odd.push(`${m.id} ${f.name}=${String(o.value)} (Playground) → "${label}"`);
        return `${label}|${optionDetail(f, o, m.kind, "playground") ?? ""}`;
      });
      if (new Set(flat).size !== flat.length) pgTwins.push(`${m.id} ${f.name} (list): ${flat.join(" · ")}`);
      const groups = new Map<string, typeof f.options>();
      for (const o of f.options) {
        const z = shapeOf(o.value);
        const key = z ? ratioOf(z.w, z.h) : "loose";
        groups.set(key, [...(groups.get(key) ?? []), o]);
      }
      for (const [key, g] of groups) {
        const ls = classicLabels(g, k, f.name, "playground", !!f.ownTiers);
        ls.forEach((x, i) => {
          if (showsOddSize(x.label)) odd.push(`${m.id} ${f.name}=${String(g[i].value)} (Playground shape picker) → "${x.label}"`);
        });
        const names = ls.map((x) => `${x.label}|${x.detail ?? ""}`);
        if (new Set(names).size !== names.length) pgTwins.push(`${m.id} ${f.name} ${key}: ${names.join(" · ")}`);
      }
      for (const o of f.options) {
        if (offeredSizeValue(f, o.value, m.kind, "playground") !== o.value) pgLost.push(`${m.id} ${f.name}=${String(o.value)} is not selected as itself`);
        const sent = inputsOf([f], { [f.name]: o.value }, m.kind, "playground").inputs[f.name];
        if (sent !== o.value) pgLost.push(`${m.id} ${f.name}=${String(o.value)} is sent as ${String(sent)}`);
      }
    }
    if (any) sizeModels++;
  }
}
check("C no displayed size anywhere still shows pixels, an odd name or a +", odd.slice(0, 20), []);
check("C SZ1b every (model, shape) offers at most one option per class, and a hidden one maps into its own shape and class (an upscale: to a native one)", twice.slice(0, 20), []);
check("C SZ1b no upscale option is offered by a model that has native resolutions (only a dedicated upscaler keeps them)", upOffered.slice(0, 20), []);
check("E SZ1c the Playground offers every option of every saved schema's size field (the field, panelOf's row), and selects / sends each as itself", pgLost.slice(0, 20), []);
check("E SZ1c in the Playground no two options read the same (label + detail), in the list or in a shape", pgTwins.slice(0, 20), []);
console.log(`size-class golden: SZ1c — the Playground offers all ${pgOptions} size / resolution options of the saved schemas`);
console.log(`size-class golden: SZ1b — upscales hidden on ${upHidden.size} models (${[...upHidden.values()].reduce((a, v) => a + v.length, 0)} options)`);
if (process.env.SIZE_LOST) console.log([...upHidden].map(([id, v]) => `${id}: ${v.join(" ")}`).sort().join("\n"));
console.log(`size-class golden: SZ1b — ${lostPairs.size} (model, shape) pairs lost an option (${hiddenOpts} options hidden) over the saved schemas`);
if (process.env.SIZE_LOST) console.log([...lostPairs].sort().join("\n"));
// ── D · SZ1b, one per class ──
const seedFile = "scripts/fixtures/models/schemas/bytedance-seedream-v5.5-edit.json";
const seedEntry = media.find((e) => e.id === "bytedance/seedream-v5.5/edit")!;
const seedSize = normalizeSchema(seedEntry, JSON.parse(readFileSync(seedFile, "utf8"))).fields.find((f) => f.name === "size")!;
const shapeOpts = (f: FieldSpec, ratio: string) => (offeredSizeField(f, "image").options ?? []).filter((o) => { const z = shapeOf(o.value); return !!z && ratioOf(z.w, z.h) === ratio; });
const seed11 = shapeOpts(seedSize, "1:1");
// PL3 REPIN (2026-12-15, Bartolic: "seedream 5.5 still doesnt have 4k, 2k 1.5k 1k … like everywhere where seedream is
// used it must show all of this"): a Seedream size field keeps its own tiers (ownTiers) — 1536² / 1344×1792 are its 1.5K,
// never hidden behind its 2K; every other model keeps SZ1b's one per class (checked below on the same options without the flag)
const plainSeed = { ...seedSize, ownTiers: undefined } as FieldSpec;
check("D Seedream 5.5 Edit 1:1 offers 4K · 2K · 1.5K · 1K (its own tiers), the tips the pixels", [seedSize.ownTiers, seed11.map((o) => o.value), classicLabels(seed11, "image", "size", "studio", true).map((x) => `${x.label} (${x.title})`)], [true, ["2880*2880", "2048*2048", "1536*1536", "1024*1024"], ["4K (2880×2880 px)", "2K (2048×2048 px)", "1.5K (1536×1536 px)", "1K (1024×1024 px)"]]);
check("D Seedream 5.5 Edit: every shape 4K · 2K · 1.5K · 1K; the default (2048²) kept; 32 options (8 shapes × 4) all offered", [
  ["3:4", "9:16", "4:3", "16:9", "2:3", "3:2", "21:9"].map((r) => classicLabels(shapeOpts(seedSize, r), "image", "size", "studio", true).map((x) => x.label).join(" · ")),
  offeredSizeField(seedSize, "image").default, seedSize.options!.length, offeredSizeField(seedSize, "image").options!.length,
], [["4K · 2K · 1.5K · 1K", "4K · 2K · 1.5K · 1K", "4K · 2K · 1.5K · 1K", "4K · 2K · 1.5K · 1K", "4K · 2K · 1.5K · 1K", "4K · 2K · 1.5K · 1K", "4K · 2K · 1.5K · 1K"], "2048*2048", 32, 32]);
check("D Seedream: a saved 1536² (or 1792×1344) stays itself (its 1.5K); the start shape and Like picture 1 pick offered sizes", [
  offeredSizeValue(seedSize, "1536*1536", "image"), offeredSizeValue(seedSize, "1792*1344", "image"), offeredSizeValue(seedSize, "1024*1024", "image"), offeredSizeValue(seedSize, "match", "image"),
  sentSettings([seedSize], { size: "1536*1536" }, null, "image").settings.size, startShapeOf(offeredSizeField(seedSize, "image"), "image"),
], ["1536*1536", "1792*1344", "1024*1024", "match", "1536*1536", "2448*3264"]); // the start shape = 3:4's largest (AR1) — its 4K
check("D SZ1b unchanged for a model without its own tiers (the same options, no flag): 4K · 2K · 1K, 1536² → 2048², 32 → 24", [
  classicLabels(shapeOpts(plainSeed, "1:1"), "image", "size").map((x) => x.label).join(" · "), offeredSizeValue(plainSeed, "1536*1536", "image"), offeredSizeField(plainSeed, "image").options!.length,
], ["4K · 2K · 1K", "2048*2048", 24]);
check("D PL3 only Seedream's size fields are marked (the 5.0 Pro too, its 1.5K presets); no other model's", [
  [...seen].filter((id) => /^bytedance\/seedream-/.test(id)).length > 0,
  normalizeSchema(media.find((e) => e.id === "bytedance/seedream-v5.0-pro/edit")!, JSON.parse(readFileSync("scripts/fixtures/models/schemas/bytedance-seedream-v5.0-pro-edit.json", "utf8"))).fields.find((f) => f.name === "size")?.ownTiers,
  classicLabels(shapeOpts(normalizeSchema(media.find((e) => e.id === "bytedance/seedream-v5.0-pro/edit")!, JSON.parse(readFileSync("scripts/fixtures/models/schemas/bytedance-seedream-v5.0-pro-edit.json", "utf8"))).fields.find((f) => f.name === "size")!, "3:4"), "image", "size", "studio", true).map((x) => x.label).join(" · "),
  marked.filter((id) => !/^bytedance\/seedream-/.test(id)),
], [true, true, "2K · 1.5K", []]);
const pic34 = { w: 1080, h: 1440 };
check("D PL3 Like picture 1 kept to a tier: match@1.5K / @2K / @1K / @4K on a 3:4 picture → 1344×1792 / 1776×2368 / 864×1152 / 2448×3264; plain match = the largest; a tier the shape lacks = the largest; the tiers offered 4K · 2K · 1.5K · 1K", [
  ["match@1.5K", "match@2K", "match@1K", "match@4K", "match", "match@8K"].map((v) => sentSettings([seedSize], { size: v }, pic34, "image").settings.size),
  sentSettings([seedSize], { size: "match@1.5K" }, { w: 1080, h: 1920 }, "image").settings.size,
  sentSettings([seedSize], { size: "match@1.5K" }, undefined, "image"),
  likeTiersOf(offeredSizeField(seedSize, "image").options!, pic34, seedSize), likeTiersOf(offeredSizeField(seedSize, "image").options!, null, seedSize),
], [["1344*1792", "1776*2368", "864*1152", "2448*3264", "2448*3264", "2448*3264"], "1152*2048", { settings: {}, waiting: true }, ["4K", "2K", "1.5K", "1K"], ["4K", "2K", "1.5K", "1K"]]);
const seedRow = { field: seedSize, label: "Size", options: [] as { value: string; label: string; on: boolean }[] };
check("D PL3 the folded line: Picture 1 kept to a tier reads \"Picture 1 · 1.5K\", plain \"Picture 1\"", [
  settingsLineOf([seedRow], { size: "match@1.5K" }, {}), settingsLineOf([seedRow], { size: "match" }, {}),
], ["Picture 1 · 1.5K", "Picture 1"]);
// MiniMax H3 as its live schema has it (the saved one has no 720P): 480P · 720P · 768P · 1440p-sr · 4k-sr, default 768P
const mm = { name: "resolution", label: "Resolution", description: "", kind: "select", required: false, default: "768P", options: ["480P", "720P", "768P", "1440p-sr", "4k-sr"].map((v) => ({ value: v, label: v })) } as FieldSpec;
check("D MiniMax 720P · 768P → 768P kept, the larger (720P hidden); the upscales 1440p-sr / 4k-sr hidden: 480p · 720p, tip 768P · 1366×768; the default 768P stays", [
  shownSizeOptions(mm.options!, "video", "resolution").map((o) => o.value), classicLabels(shownSizeOptions(mm.options!, "video", "resolution"), "video", "resolution").map((x) => x.label), offeredSizeField(mm, "video").default,
  classicLabels(shownSizeOptions(mm.options!, "video", "resolution"), "video", "resolution")[1].title,
], [["480P", "768P"], ["480p", "720p"], "768P", "768P · 1366×768"]);
const mmPanel = (v: string) => panelOf({ fields: [mm], kind: "video" }, { resolution: v }).settings[0].options;
check("D MiniMax: a saved 720P selects 720p (= 768P; never nothing) and is sent as 768P (Studio sentSettings, Playground inputsOf); the default 768P goes as it is; 480P stays; a saved 4k-sr / 1440p-sr → 768P (no native 4K: the highest native)", [
  mmPanel("720P").filter((o) => o.on).map((o) => `${o.label}=${String(o.value)}`), mmPanel("768P").filter((o) => o.on).map((o) => `${o.label}=${String(o.value)}`), mmPanel("720P").map((o) => o.label),
  sentSettings([mm], {}, null, "video").settings, sentSettings([mm], { resolution: "720P" }, null, "video").settings, sentSettings([mm], { resolution: "480P" }, null, "video").settings,
  inputsOf([mm], { resolution: "720P" }, "video").inputs, inputsOf([mm], { resolution: "768P" }, "video").inputs, inputsOf([mm], { resolution: "720P" }).inputs,
  mmPanel("4k-sr").filter((o) => o.on).map((o) => String(o.value)), sentSettings([mm], { resolution: "1440p-sr" }, null, "video").settings,
], [["720p=768P"], ["720p=768P"], ["480p", "720p"], {}, { resolution: "768P" }, { resolution: "480P" }, { resolution: "768P" }, { resolution: "768P" }, { resolution: "720P" }, ["768P"], { resolution: "768P" }]);
check("D the rule: pictures nearest the class's true size in MP (log) — 4K of ≈ 8.3 MP frames keeps the largest; videos the largest of the class (540p over 480p); upscales hidden beside native ones", [
  shownSizeOptions(["3840x2160", "3200x1800", "1920x1080"].map((value) => ({ value })), "image").map((o) => o.value),
  shownSizeOptions(["4096*4096", "4400*4400", "3072*3072"].map((value) => ({ value })), "image").map((o) => o.value),
  shownSizeOptions(["1024*1024", "768*768", "1408*1408"].map((value) => ({ value })), "image").map((o) => o.value),
  shownSizeOptions(["540p", "480p", "1080p", "1080p-esr"].map((value) => ({ value })), "video", "resolution").map((o) => o.value),
  shownSizeOptions(["1280*720", "1088*612", "1920*1080"].map((value) => ({ value })), "video", "size").map((o) => o.value),
  shownSizeOptions(["720p-sr", "720p-esr", "1080p"].map((value) => ({ value })), "video", "resolution").map((o) => o.value),
], [["3840x2160", "1920x1080"], ["4096*4096"], ["1024*1024"], ["540p", "1080p"], ["1280*720", "1920*1080"], ["1080p"]]);
// Seedance 2.5 as its saved schema has it: 480p 720p 720p-sr 720p-esr 1080p 1080p-sr 1080p-esr "1080p-esr & 60fps" 1440p-sr 1440p-esr 4k-esr 4k
const sd = ["480p", "720p", "720p-sr", "720p-esr", "1080p", "1080p-sr", "1080p-esr", "1080p-esr & 60fps", "1440p-sr", "1440p-esr", "4k-esr", "4k"].map((value) => ({ value }));
check("D upscales (Higgsfield's way): Seedance 2.5 offers 480p · 720p · 1080p · 4K only; 720p-esr → 720p, 1080p-esr & 60fps → 1080p, 1440p-sr → 4k (no native 1440p: the highest native), 4k-esr → 4k; a list of upscales only keeps them", [
  shownSizeOptions(sd, "video", "resolution").map((o) => o.value),
  ["720p-esr", "1080p-esr & 60fps", "1440p-sr", "4k-esr"].map((v) => keptSizeValue(sd, v, "video", "resolution")),
  shownSizeOptions(["1080p-sr", "4k-sr"].map((value) => ({ value })), "video", "resolution").map((o) => o.value),
], [["480p", "720p", "1080p", "4k"], ["720p", "1080p", "4k", "4k"], ["1080p-sr", "4k-sr"]]);
check("D a flat list of several shapes loses nothing (1K · 1:1, 1K · 4:3 are not twins); non-sizes always offered", [
  gpt.options.length, shownSizeOptions(["1024x1024", "1024x768", "auto"].map((value) => ({ value })), "image").length, keptSizeValue([{ value: "auto" }], "auto", "image"),
], [14, 3, "auto"]);
// ── E · SZ1c, the Playground: every option ──
const pgShown = (opts: readonly { value: unknown; label: string }[], kind: SizeKind, field: string, tiers = false) => classicLabels(opts, kind, field, "playground", tiers).map((x) => (x.detail ? `${x.label} [${x.detail}]` : x.label));
const pgShape = (f: FieldSpec, ratio: string) => (offeredSizeField(f, "image", "playground").options ?? []).filter((o) => { const z = shapeOf(o.value); return !!z && ratioOf(z.w, z.h) === ratio; });
check("E Seedream 5.5 Edit in the Playground: all 32 options; 1:1 reads 4K · 2K · 1.5K · 1K (PL3: its own tiers, no twins); 3:4 alike; the default and a saved 1536² stay themselves", [
  offeredSizeField(seedSize, "image", "playground").options!.length, pgShown(pgShape(seedSize, "1:1"), "image", "size", true), pgShown(pgShape(seedSize, "3:4"), "image", "size", true),
  offeredSizeField(seedSize, "image", "playground").default, offeredSizeValue(seedSize, "1536*1536", "image", "playground"), inputsOf([seedSize], { size: "1536*1536" }, "image", "playground").inputs,
], [32, ["4K", "2K", "1.5K", "1K"], ["4K", "2K", "1.5K", "1K"], "2048*2048", "1536*1536", { size: "1536*1536" }]);
const sdL = sd.map((o) => ({ ...o, label: String(o.value) }));
check("E Seedance 2.5 in the Playground: all 12 options, the upscales read as such with the model's method", pgShown(sdL, "video", "resolution"), [
  "480p", "720p", "720p upscale [SR]", "720p upscale [ESR]", "1080p", "1080p upscale [SR]", "1080p upscale [ESR]", "1080p upscale [ESR 60fps]", "1440p upscale [SR]", "1440p upscale [ESR]", "4K upscale [ESR]", "4K",
]);
const mmPg = (v: string) => panelOf({ fields: [mm], kind: "video" }, { resolution: v }, "playground").settings[0].options;
check("E MiniMax in the Playground: 480p · 720p [720P] · 720p [768P] · 1440p upscale [SR] · 4K upscale [SR]; a saved 720P selects 720P and is sent as 720P; a 4k-sr as 4k-sr", [
  mmPg("768P").map((o) => (o.detail ? `${o.label} [${o.detail}]` : o.label)), mmPg("720P").filter((o) => o.on).map((o) => String(o.value)),
  inputsOf([mm], { resolution: "720P" }, "video", "playground").inputs, inputsOf([mm], { resolution: "4k-sr" }, "video", "playground").inputs, offeredSizeField(mm, "video", "playground").default,
], [["480p", "720p [720P]", "720p [768P]", "1440p upscale [SR]", "4K upscale [SR]"], ["720P"], { resolution: "720P" }, { resolution: "4k-sr" }, "768P"]);
check("E the upscaler's plain targets in the Playground: 240p–540p all offered, told apart by their own name", pgShown(["240p", "360p", "480p", "540p", "720p", "1080p"].map((v) => ({ value: v, label: v })), "video", "target_resolution"), [
  "480p [240p]", "480p [360p]", "480p [480p]", "480p [540p]", "720p", "1080p",
]);
check("E the Studios keep SZ1b (the default mode): Seedream's 32 (PL3: its own tiers) — 24 without them, MiniMax 480p · 720p, no detail", [
  [offeredSizeField(seedSize, "image").options!.length, offeredSizeField(plainSeed, "image").options!.length], mmPanel("768P").map((o) => o.label), mmPanel("768P").some((o) => o.detail), optionDetail(mm, mm.options![1], "video"),
], [[32, 24], ["480p", "720p"], false, null]);
check("E still alike after the detail: the value as written; a K name's detail its square", [
  pgShown(["1080p-sr", "1080P-SR", "1080p"].map((v) => ({ value: v, label: v })), "video", "resolution"), pgShown(["1.5K", "2K", "1K"].map((v) => ({ value: v, label: v })), "image", "resolution"),
], [["1080p upscale [1080p-sr]", "1080p upscale [1080P-SR]", "1080p"], ["2K [1536²]", "2K [2048²]", "1K"]]);
console.log(`size-class golden: coverage — ${media.length} picture / video models in the snapshot: ${tierNames} price tier names, ${tierValues} tier size values over ${tierModels.size} models; ${schemaModels} saved schemas (${dirs.join(" + ")}): ${options} size / resolution options over ${sizeModels} models`);
if (notSizes.size) console.log(`size-class golden: left as written (not sizes): ${[...notSizes].sort().join(" · ")}`);
console.log(`size-class golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
