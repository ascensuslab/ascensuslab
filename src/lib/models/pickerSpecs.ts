// The Studio pickers' chips, server side (VP1 for video, IP1 for images, 2026-11-29): every model a Studio lists has its
// inputs read once through catalog.getModel (its schema, cached a day per model; a saved fixture when the live schema
// cannot be read) and reduced to the facts the chips show (the kind's kit: videoPicker.specOf / imagePicker.imageSpecOf).
// The whole answer is kept for 6 hours per server instance and kind, and a second caller while it is being built waits for
// the same build. A model whose inputs cannot be read has no entry (its row shows no chips) — never a guess.

import { getModel, listCatalog } from "@/lib/models/catalog";
import { ENGINE_KITS, type EngineKind } from "@/lib/models/enginePicker";
import type { ImageSpec } from "@/lib/models/imagePicker";
import type { VideoSpec } from "@/lib/models/videoPicker";

type Spec = VideoSpec | ImageSpec;
const KEEP_MS = 6 * 60 * 60 * 1000;
const PARALLEL = 12;

const kept = new Map<EngineKind, { until: number; specs: Record<string, Spec> }>();
const building = new Map<EngineKind, Promise<Record<string, Spec>>>();

async function build(kind: EngineKind): Promise<Record<string, Spec>> {
  const kit = ENGINE_KITS[kind];
  const ids = listCatalog({ all: true, kind })
    .filter(kit.listed)
    .map((e) => e.id);
  const specs: Record<string, Spec> = {};
  const queue = [...ids];
  await Promise.all(
    Array.from({ length: Math.min(PARALLEL, queue.length) }, async () => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
        const m = await getModel(id).catch(() => null);
        if (m) specs[id] = kit.specOf(m.fields, m.price);
      }
    }),
  );
  return specs;
}

/** id → its chips' facts, for every model the kind's Studio lists */
export async function pickerSpecs(kind: EngineKind): Promise<Record<string, Spec>> {
  const hit = kept.get(kind);
  if (hit && hit.until > Date.now()) return hit.specs;
  let p = building.get(kind);
  if (!p) {
    p = build(kind)
      .then((specs) => {
        kept.set(kind, { until: Date.now() + KEEP_MS, specs });
        return specs;
      })
      .finally(() => {
        building.delete(kind);
      });
    building.set(kind, p);
  }
  return p;
}

/** Video Studio's (VP1) */
export const videoSpecs = (): Promise<Record<string, VideoSpec>> => pickerSpecs("video") as Promise<Record<string, VideoSpec>>;
