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
function lineFor(id: string, settings: Record<string, StudioValue>, refSeconds: number | null | false, first: { w: number; h: number } | null) {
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
for (const id of process.argv.slice(2).length ? process.argv.slice(2) : ids) {
  let m: CatalogModel;
  try { m = modelOf(id); } catch { continue; }
  const kind = m.kind === "video" ? "video" : "image";
  const line = lineFor(id, {}, false, tall);
  check(`${id} start`, line, (l) => !parts(l).some((p) => /^(adaptive|match|like-video|On|Off)$/i.test(p)));
  const shape = m.fields.find((f) => play.isShapeField(f));
  if (shape) {
    check(`${id} shape = picture 1`, lineFor(id, { [shape.name]: play.LIKE_PICTURE }, false, tall), (l) => parts(l).includes("Picture 1") || parts(l).includes("9:16"));
    check(`${id} shape start sent`, line, (l) => l.includes(kind === "video" ? "9:16" : "3:4") && !l.includes("1:1"));
  }
  if (m.kind === "video") check(`${id} reference video 9 s`, lineFor(id, {}, 9, tall), (l) => !parts(l).includes("like-video"));
}
console.log(fail ? `${fail} failed` : "all ok");
process.exit(fail ? 1 : 0);
