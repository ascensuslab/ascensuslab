// Video Studio's picker chips, server side (VP1, 2026-11-29): every Studio video model's inputs read once through
// catalog.getModel (its schema, cached a day per model; a saved fixture when the live schema cannot be read) and reduced
// to the facts the chips show (videoPicker.specOf). The whole answer is kept for 6 hours per server instance, and a
// second caller while it is being built waits for the same build. A model whose inputs cannot be read has no entry
// (its row shows no chips) — never a guess.

import { getModel, listCatalog } from "@/lib/models/catalog";
import { specOf, takesPictures, type VideoSpec } from "@/lib/models/videoPicker";

const KEEP_MS = 6 * 60 * 60 * 1000;
const PARALLEL = 12;

let kept: { until: number; specs: Record<string, VideoSpec> } | null = null;
let building: Promise<Record<string, VideoSpec>> | null = null;

async function build(): Promise<Record<string, VideoSpec>> {
  const ids = listCatalog({ all: true, kind: "video" })
    .filter(takesPictures)
    .map((e) => e.id);
  const specs: Record<string, VideoSpec> = {};
  const queue = [...ids];
  await Promise.all(
    Array.from({ length: Math.min(PARALLEL, queue.length) }, async () => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
        const m = await getModel(id).catch(() => null);
        if (m) specs[id] = specOf(m.fields, m.price);
      }
    }),
  );
  return specs;
}

/** id → its chips' facts, for every video model the Studio lists */
export async function videoSpecs(): Promise<Record<string, VideoSpec>> {
  if (kept && kept.until > Date.now()) return kept.specs;
  building ??= build()
    .then((specs) => {
      kept = { until: Date.now() + KEEP_MS, specs };
      return specs;
    })
    .finally(() => {
      building = null;
    });
  return building;
}
