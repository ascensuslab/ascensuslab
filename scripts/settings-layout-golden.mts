// LY1 golden (2026-12-18): the Studio's open Settings in one layout for every model (lib/studio/settingsLayout) —
// every row kept once with its values, the fixed order, one name per setting, the option words, a resolution low to
// high, the rare rows under More settings, Pictures / Duration as the Studio draws them, "Generate N". Offline.
import { readFileSync } from "node:fs";
import type { CatalogEntry, CatalogModel } from "@/lib/models/types";
import type { FormValues } from "@/components/models/modelsView";
const { normalizeSchema } = await import("@/lib/models/schema");
const view = await import("@/components/models/modelsView");
const pg = await import("@/components/playground/modelPageView");
const play = await import("@/lib/studio/play");
const ly = await import("@/lib/studio/settingsLayout");
const snapshot = (await import("@/lib/models/catalog.snapshot.json")).default as unknown as { models: CatalogEntry[] };

function modelOf(id: string): CatalogModel {
  const slug = id.replaceAll("/", "-");
  const entry = snapshot.models.find((e) => e.id === id);
  if (!entry) throw new Error(`no entry ${id}`);
  const n = normalizeSchema(entry, JSON.parse(readFileSync(`scripts/fixtures/models/schemas/${slug}.json`, "utf8")));
  return { ...entry, ...n, exampleInputs: null } as CatalogModel;
}
/** the Studio's rows for a model, as StudioPlay builds them (start values, Auto from a reference video of `ref` s) */
function rowsOf(id: string, ref: number | false = false) {
  const model = modelOf(id);
  const kind = (model.kind === "video" ? "video" : "image") as "image" | "video";
  const all = { ...play.studioStarts(model.fields, kind) };
  const dur = play.autoDurationOf(model.kind === "video" ? model.fields : [], all, ref === false ? false : ref);
  const fv = { ...view.initialValues(model.fields), ...play.studioDefaults(model.fields), ...dur.shown } as FormValues;
  return play.withAutoDuration(pg.panelOf(model, fv).settings, dur);
}

let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  const pass = g === w;
  if (!pass) fail++;
  console.log(`${pass ? "ok  " : "FAIL"} ${name}: ${g}${pass ? "" : `  (want ${w})`}`);
};
const labels = (rows: readonly { label: string }[]) => rows.map((r) => r.label);
const words = (rows: readonly { field: { name: string }; options: readonly { label: string }[] }[], name: string) => rows.find((r) => r.field.name === name)?.options.map((o) => o.label) ?? null;

// ── the words ──
eq("tierRank 480p", ly.tierRank("480p"), 480);
eq("tierRank 1.5K", ly.tierRank("1.5K"), 1500);
eq("tierRank 4k", ly.tierRank("4k"), 4000);
eq("tierRank not a tier", ly.tierRank("auto"), null);
eq("optionWord", ["auto", "png", "jpeg", "webp", "xhigh", "1k", "768P", "Opaque", "match_input", "9:16"].map(ly.optionWord), ["Auto", "PNG", "JPEG", "WebP", "XHigh", "1K", "768p", "Opaque", "Match input", "9:16"]);
eq("picturesOf n 4", ly.picturesOf({ n: 4 }), 4);
eq("picturesOf num_images as text", ly.picturesOf({ num_images: "2" }), 2);
eq("picturesOf one", ly.picturesOf({ n: 1, size: "1024x1024" }), 1);
eq("picturesOf none", ly.picturesOf({ quality: "high" }), 1);

// ── the team's models (the 12-17 favourites and the last two weeks' tries) ──
const GPT = "openai/gpt-image-2.6-sunburst/edit";
const GROK = "xai/grok-imagine-image-2.0-developer/edit";
const SEEDREAM = "bytedance/seedream-v5.5/edit";
const NB2 = "google/nano-banana-2/edit-developer";
const WAN27 = "alibaba/wan-2.7-pro/image-edit";
const WAN3 = "alibaba/wan-3.0/reference-to-video";
const SEEDANCE = "bytedance/seedance-2.5/reference-to-video";
const HAPPYWAN = "alibaba/happywan/reference-to-video";
const MINIMAX = "minimax/h3-developer/reference-to-video";
const PINS: [string, string[], string[]][] = [
  [GPT, ["Quality", "Shape", "Pictures"], ["Format", "Background", "Complexity", "Moderation"]],
  [GROK, ["Quality", "Shape", "Resolution", "Pictures"], []],
  [SEEDREAM, ["Shape"], ["Format", "Background"]],
  [NB2, ["Shape", "Resolution"], ["Thinking", "Web search", "Top p", "Temperature"]],
  [WAN27, ["Resolution", "Pictures"], ["Thinking"]],
  [WAN3, ["Shape", "Resolution", "Duration", "Sound"], ["Thinking", "Link"]],
  [SEEDANCE, ["Shape", "Resolution", "Duration", "Sound"], ["Format", "Watermark", "Return last frame", "Draft"]],
  [HAPPYWAN, ["Shape", "Resolution", "Duration", "Sound"], ["Format", "Watermark", "Return last frame"]],
  [MINIMAX, ["Shape", "Resolution", "Duration"], ["Prompt rewrite"]],
];
for (const [id, main, more] of PINS) {
  const l = ly.settingsLayout(rowsOf(id));
  eq(`${id} main rows`, labels(l.main), main);
  eq(`${id} More settings`, labels(l.more), more);
}
{
  const l = ly.settingsLayout(rowsOf(GPT));
  const q = l.main.find((r) => r.field.name === "quality")!;
  eq("GPT Quality as buttons", [q.control, q.options.map((o) => o.label)], ["seg", ["Auto", "Low", "Medium", "High", "XHigh", "Max"]]);
  eq("GPT More line", ly.moreLineOf(l.more), "Format PNG · Background Auto · Complexity High");
  eq("GPT Pictures steps", ly.pictureSteps(l.main.find((r) => r.field.name === "n")!), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  eq("GPT Generate 3", ly.picturesOf({ n: 3 }), 3);
}
{
  const l = ly.settingsLayout(rowsOf(GROK));
  eq("Grok Resolution words", words(l.main, "resolution"), ["1K", "2K"]);
  eq("Grok Pictures steps", ly.pictureSteps(l.main.find((r) => r.field.name === "num_images")!), [1, 2, 3, 4]);
}
{
  const l = ly.settingsLayout(rowsOf(SEEDANCE));
  eq("Seedance Resolution low to high", words(l.main, "resolution"), ["480p", "720p", "1080p", "4K"]);
  const d = ly.durationParts(l.main.find((r) => r.field.name === "duration")!);
  eq("Seedance Duration: Smart, 4 to 30 s", d && [d.modes.map((o) => o.label), d.lengths[0].label, d.lengths[d.lengths.length - 1].label], [["Smart"], "4 s", "30 s"]);
  const withRef = ly.settingsLayout(rowsOf(SEEDANCE, 8));
  const d8 = ly.durationParts(withRef.main.find((r) => r.field.name === "duration")!);
  eq("Seedance Duration with a reference video: Auto · 8 s, Smart", d8?.modes.map((o) => o.label), ["Auto · 8 s", "Smart"]);
  eq("Seedance More line", ly.moreLineOf(l.more), "Format MP4 · Watermark Off · Return last frame Off");
}
// the folded line: a count = "N pictures", left out at one
{
  const { settingsLineOf } = await import("@/lib/studio/settingsLine");
  const lineOf = (id: string, own: Record<string, string | number | boolean>) => {
    const model = modelOf(id);
    const all = { ...play.studioStarts(model.fields, "image"), ...own };
    const dur = play.autoDurationOf([], all, false);
    const fv = { ...view.initialValues(model.fields), ...play.studioDefaults(model.fields), ...dur.shown } as FormValues;
    const rows = pg.panelOf(model, fv).settings;
    return settingsLineOf(ly.lineRowsOf(rows), fv, play.sentSettings(model.fields, dur.sent, { w: 1080, h: 1440 }, "image").settings);
  };
  eq("GPT line, one picture", lineOf(GPT, {}).split(" · ").includes("1"), false);
  eq("GPT line, 4 pictures", lineOf(GPT, { n: 4 }).includes("4 pictures"), true);
  eq("Grok line, 3 pictures", lineOf(GROK, { num_images: 3 }), "Medium · 3:4 · 1K · 3 pictures");
}
eq("MiniMax 768P reads 720p", words(ly.settingsLayout(rowsOf(MINIMAX)).main, "resolution"), ["480p", "720p"]);

// ── every catalog model with a schema: each row once, its values untouched, the fixed order ──
let models = 0;
for (const e of snapshot.models) {
  let rows;
  try {
    rows = rowsOf(e.id);
  } catch {
    continue;
  }
  models++;
  const l = ly.settingsLayout(rows);
  const names = (rs: readonly { field: { name: string } }[]) => rs.map((r) => r.field.name).sort();
  const before = names(rows).join(",");
  const after = names([...l.main, ...l.more]).join(",");
  if (before !== after) eq(`${e.id} every row once`, after, before);
  for (const r of [...l.main, ...l.more]) {
    const src = rows.find((x) => x.field.name === r.field.name)!;
    const vals = (os: readonly { value: unknown; on: boolean }[]) => os.map((o) => `${String(o.value)}${o.on ? "*" : ""}`).sort().join(",");
    if (vals(src.options) !== vals(r.options)) eq(`${e.id} ${r.field.name} values untouched`, vals(r.options), vals(src.options));
  }
  const at = l.main.map((r) => ly.MAIN_ORDER.indexOf(ly.placeOf(r.field)));
  if (at.some((x, i) => i > 0 && x < at[i - 1])) eq(`${e.id} main order`, labels(l.main), "in MAIN_ORDER");
  // a count row only where the schema has one (never added)
  const counts = l.main.filter((r) => ly.placeOf(r.field) === "pictures").length;
  const own = rows.filter((r) => play.isCountSetting(r.field.name)).length;
  if (counts !== own) eq(`${e.id} Pictures only from the schema`, counts, own);
  // a lone Pictures / Sound / Shape name: no two main rows with one label
  const ls = labels(l.main);
  if (new Set(ls).size !== ls.length) eq(`${e.id} one name per row`, ls, "unique");
}
console.log(`${models} catalog models read`);
console.log(fail ? `${fail} failed` : "all ok");
process.exit(fail ? 1 : 0);
