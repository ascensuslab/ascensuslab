// The Studio pickers' chips, server side (VP1 for video, IP1 for images, 2026-11-29): every model a Studio lists has its
// inputs read once through catalog.getModel (its schema; a saved fixture when the live schema cannot be read) and reduced
// to the facts the chips show (the kind's kit: videoPicker.specOf / imagePicker.imageSpecOf). A model whose inputs cannot
// be read has no entry (its row shows no chips) — never a guess.
//
// Where the answer is kept (OP4b, audit C1: in instance memory only, every new instance and deploy rebuilt it: 6 s):
//   - the platform's shared cache (unstable_cache), 6 h, one entry per kind AND per listed-ids fingerprint — a model
//     added to or removed from the catalog is a new key at once; the entry outlives instances and deploys. The answer
//     is the same for every user (no user in it). A change to specOf / imageSpecOf / normalizeSchema needs SHARED_KEY's
//     version bumped, or old answers live on for up to 6 h.
//   - a COMPLETE build only: more than MAX_MISSING models unread (a provider hiccup) → nothing shared; that partial
//     answer is kept PARTIAL_MS in this instance and the next caller after that builds again. Production misses 2 of
//     277 video and 1 of 184 image models (12-07).
//   - this instance's memory in front of it; a second caller while it is being built waits for the same build.
// Inside unstable_cache Next forces every fetch to no-store, so a shared-cache miss always costs the full build (6–12 s,
// two provider fetches a model); getModel's own fetch cache helps only callers outside it (the model card, the readme).
// Outside a Next server (a script) the shared cache is not there and the build runs directly.

import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import { getModel, listCatalog } from "@/lib/models/catalog";
import { ENGINE_KITS, type EngineKind } from "@/lib/models/enginePicker";
import type { ImageSpec } from "@/lib/models/imagePicker";
import type { VideoSpec } from "@/lib/models/videoPicker";

type Spec = VideoSpec | ImageSpec;
type Specs = Record<string, Spec>;
const KEEP_MS = 6 * 60 * 60 * 1000;
const PARTIAL_MS = 5 * 60 * 1000;
const PARALLEL = 12;
/** unread models a build may have and still be shared (see the header) */
export const MAX_MISSING = 5;
const SHARED_KEY = "picker-specs-v1";

const kept = new Map<EngineKind, { until: number; specs: Specs }>();
const building = new Map<EngineKind, Promise<{ specs: Specs; keepMs: number }>>();

/** the ids the kind's Studio lists */
const listedIds = (kind: EngineKind): string[] =>
  listCatalog({ all: true, kind })
    .filter(ENGINE_KITS[kind].listed)
    .map((e) => e.id);

/** a short fingerprint of the listed ids (order-free) — part of the shared cache's key */
export const idsFingerprint = (ids: readonly string[]): string => createHash("sha1").update([...ids].sort().join("\n")).digest("hex").slice(0, 16);

async function build(kind: EngineKind, ids: readonly string[]): Promise<{ specs: Specs; missing: number }> {
  const kit = ENGINE_KITS[kind];
  const specs: Specs = {};
  let missing = 0;
  const queue = [...ids];
  await Promise.all(
    Array.from({ length: Math.min(PARALLEL, queue.length) }, async () => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
        const m = await getModel(id).catch(() => null);
        if (m) specs[id] = kit.specOf(m.fields, m.price);
        else missing++;
      }
    }),
  );
  if (missing) console.warn(`[models] picker specs (${kind}): ${missing} of ${ids.length} models unread`);
  return { specs, missing };
}

/** a build with too many models unread: never stored in the shared cache (unstable_cache keeps no thrown answer) */
class IncompleteBuild extends Error {
  constructor(readonly specs: Specs) {
    super("incomplete picker specs");
  }
}

const sharedBuild = unstable_cache(
  async (kind: EngineKind, fingerprint: string): Promise<Specs> => {
    void fingerprint; // the key only
    const r = await build(kind, listedIds(kind));
    if (r.missing > MAX_MISSING) throw new IncompleteBuild(r.specs);
    return r.specs;
  },
  [SHARED_KEY],
  { revalidate: KEEP_MS / 1000 },
);

/** the answer and how long this instance keeps it */
async function buildOnce(kind: EngineKind): Promise<{ specs: Specs; keepMs: number }> {
  const ids = listedIds(kind);
  try {
    return { specs: await sharedBuild(kind, idsFingerprint(ids)), keepMs: KEEP_MS };
  } catch (e) {
    if (e instanceof IncompleteBuild) return { specs: e.specs, keepMs: PARTIAL_MS };
    // no shared cache here (a script): the build itself
    const r = await build(kind, ids);
    return { specs: r.specs, keepMs: r.missing > MAX_MISSING ? PARTIAL_MS : KEEP_MS };
  }
}

/** id → its chips' facts, for every model the kind's Studio lists */
export async function pickerSpecs(kind: EngineKind): Promise<Specs> {
  const hit = kept.get(kind);
  if (hit && hit.until > Date.now()) return hit.specs;
  let p = building.get(kind);
  if (!p) {
    p = buildOnce(kind)
      .then((r) => {
        kept.set(kind, { until: Date.now() + r.keepMs, specs: r.specs });
        return r;
      })
      .finally(() => {
        building.delete(kind);
      });
    building.set(kind, p);
  }
  return (await p).specs;
}

/** Video Studio's (VP1) */
export const videoSpecs = (): Promise<Record<string, VideoSpec>> => pickerSpecs("video") as Promise<Record<string, VideoSpec>>;
