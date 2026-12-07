// SF1b golden: the Studio's folded "Settings" line names what Generate sends, for every catalog model (offline).
import { readFileSync } from "node:fs";
import type { CatalogEntry, CatalogModel } from "@/lib/models/types";
import type { StudioValue } from "@/lib/studio/play";
import type { FormValues } from "@/components/models/modelsView";
const { normalizeSchema } = await import("@/lib/models/schema");
const view = await import("@/components/models/modelsView");
const pg = await import("@/components/playground/modelPageView");
const play = await import("@/lib/studio/play");
const snapshot = (await import("@/lib/models/catalog.snapshot.json")).default as unknown as { models: CatalogEntry[] };

function modelOf(id: string): CatalogModel {
  const slug = id.replaceAll("/", "-");
  const entry = snapshot.models.find((e) => e.id === id)!;
  if (!entry) throw new Error(`no entry ${id}`);
  const n = normalizeSchema(entry, JSON.parse(readFileSync(`scripts/fixtures/models/schemas/${slug}.json`, "utf8")));
  return { ...entry, ...n, exampleInputs: null } as CatalogModel;
}
const { settingsLineOf } = await import("@/lib/studio/settingsLine");

// SF1b: the folded Settings line says what Generate sends (shape as sent, Picture 1, Auto · N s, switches by name)
function lineFor(id: string, settings: Record<string, StudioValue>, refSeconds: number | null | undefined | false, first: { w: number; h: number } | null | undefined) {
  const model = modelOf(id);
  const kind = (model.kind === "video" ? "video" : "image") as "image" | "video";
  const all = { ...play.studioStarts(model.fields, kind), ...settings };
  const dur = play.autoDurationOf(model.kind === "video" ? model.fields : [], all, refSeconds);
  const formValues = { ...view.initialValues(model.fields), ...play.studioDefaults(model.fields), ...dur.shown } as FormValues;
  const panel0 = pg.panelOf(model, formValues);
  const rows = play.withAutoDuration(panel0.settings, dur);
  const sent = play.sentSettings(model.fields, dur.sent, first, kind);
  return settingsLineOf(rows, formValues, sent.settings);
}

let fail = 0;
const check = (name: string, line: string, ok: (l: string) => boolean) => {
  const pass = ok(line);
  if (!pass) fail++;
  console.log(`${pass ? "ok  " : "FAIL"} ${name}: ${line}`);
};
const parts = (l: string) => l.split(" · ");
const ids = snapshot.models.map((e) => e.id);
const tall = { w: 1080, h: 1920 };
type Size = { w: number; h: number };
// exact lines (drafted by the audit thread, each read and judged right)
const SEEDREAM = "bytedance/seedream-v5.5/edit", WAN = "alibaba/wan-3.0-prime/reference-to-video", KLING = "kwaivgi/kling-v4.0/reference-to-video", NANO = "google/nano-banana-2.1-developer/edit";
// [what, model, the settings set by hand, the reference video (false none · undefined still read · seconds), picture 1 (null none · undefined still read), the line]
const PINS: [string, string, Record<string, StudioValue>, number | undefined | false, Size | null | undefined, string][] = [
  ["a shape never picked: the start shape, as sent", SEEDREAM, {}, false, tall, "2K · 3:4 · png · auto"],
  ["a shape picked by hand", SEEDREAM, { size: "2048*2048" }, false, tall, "2K · 1:1 · png · auto"],
  ["Picture 1", SEEDREAM, { size: "match" }, false, tall, "Picture 1 · png · auto"],
  ["Picture 1 while its size is read", SEEDREAM, { size: "match" }, false, undefined, "Picture 1 · png · auto"],
  ["a video start: 9:16, Smart, the switches by name", WAN, {}, false, tall, "1080p · Smart · 9:16 · Sound · Enable thinking"],
  ["a menu Duration on Auto", WAN, {}, 9, tall, "1080p · Auto · 9 s · 9:16 · Sound · Enable thinking"],
  ["a switch off is left out", WAN, { ratio: "16:9", audio: false, duration: 5 }, false, tall, "1080p · 5 s · 16:9 · Enable thinking"],
  ["Picture 1 with no picture", WAN, { ratio: "match" }, false, null, "1080p · Smart · Picture 1 · Sound · Enable thinking"],
  ["a range Duration on Auto", KLING, {}, 9, tall, "Auto · 9 s · 9:16 · 1080p · sdr"],
  ["a range Duration on Auto while the length is read", KLING, {}, undefined, tall, "Auto · 9:16 · 1080p · sdr"],
  ["a range Duration set by hand", KLING, { duration: 7 }, 9, tall, "7 s · 9:16 · 1080p · sdr"],
  ["five words at most, a switch on by name", NANO, { enable_web_search: true }, false, tall, "3:4 · 1K · high · Enable web search · high"],
];
for (const [what, id, own, ref, first, want] of PINS) check(`pin · ${what}`, lineFor(id, own, ref, first), (l) => l === want);
// a typed row never becomes a word
check("pin · a typed json row is left out", lineFor(KLING, { elements: '[{"a":1}]' }, false, tall), (l) => !l.includes("{"));
for (const id of process.argv.slice(2).length ? process.argv.slice(2) : ids) {
  let m: CatalogModel;
  try { m = modelOf(id); } catch { continue; }
  const kind = m.kind === "video" ? "video" : "image";
  const line = lineFor(id, {}, false, tall);
  check(`${id} start`, line, (l) => !parts(l).some((p) => /^(adaptive|match|like-video|On|Off)$/i.test(p)));
  const shape = m.fields.find((f) => play.isShapeField(f));
  if (shape) {
    check(`${id} shape = picture 1`, lineFor(id, { [shape.name]: play.LIKE_PICTURE }, false, tall), (l) => parts(l).includes("Picture 1") || parts(l).includes("9:16"));
    const begin = play.startShapeOf(shape, kind);
    if (begin !== undefined) check(`${id} shape start sent`, line, (l) => l.includes(kind === "video" ? "9:16" : "3:4") && !l.includes("1:1"));
  }
  if (m.kind === "video") check(`${id} reference video 9 s`, lineFor(id, {}, 9, tall), (l) => !parts(l).includes("like-video"));
}
console.log(fail ? `${fail} failed` : "all ok");
process.exit(fail ? 1 : 0);
