// Retouch (fx) — masques vivants (masks/live.ts) : une image sans masque ne coupe pas le Worker ;
// seul un Worker sans segmenteur (« no-segmenter ») fait passer au fil principal.
// Cas du banc (scripts/fx-bench, e2eCrm puis skin) : le préchauffage de l'export (un canvas de
// 16 px jamais dessiné, que createImageBitmap refuse) comptait comme une panne du Worker, et toute
// la séance perdait ses masques du Worker.
// Lancement : npx tsx --test lib/video-editor/v2/fx/__tests__/live.test.ts
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createLiveMasks } from "../masks/live";
import type { FxWorkerClient, SegmenterLike } from "../types";

const g = globalThis as unknown as { createImageBitmap?: unknown };
let saved: unknown;
before(() => { saved = g.createImageBitmap; g.createImageBitmap = async () => ({ width: 16, height: 16, close() {} }); });
after(() => { g.createImageBitmap = saved; });

const MASK = { w: 4, h: 4, data: new Uint8Array(64).fill(200) };
const image = { width: 64, height: 64 } as unknown as CanvasImageSource;

/** Worker factice : `replies` dans l'ordre (null = aucun masque, "no-seg" = pas de segmenteur). */
function fakeWorker(replies: ("mask" | null | "no-seg")[]): { worker: FxWorkerClient; calls: () => number } {
  let n = 0;
  const worker = {
    available: true,
    async segment() {
      const r = replies[Math.min(n++, replies.length - 1)];
      if (r === "no-seg") throw Object.assign(new Error("Live segmentation isn't available in the retouch worker."), { code: "no-segmenter" });
      return r === "mask" ? { w: MASK.w, h: MASK.h, data: MASK.data.slice() } : null;
    },
  } as unknown as FxWorkerClient;
  return { worker, calls: () => n };
}

describe("masques vivants : réponses du Worker", () => {
  it("une image sans masque (préchauffage) : null, et le Worker sert encore les images suivantes", async () => {
    const w = fakeWorker([null, "mask"]);
    let mainCalls = 0;
    const lm = createLiveMasks({ worker: w.worker, segmenter: async () => { mainCalls++; return null as unknown as SegmenterLike; }, touch: false, isPlaying: () => false });
    assert.equal(await lm.exact("__warm", 0, image), null);
    lm.reset("__warm");
    const m = await lm.exact("clip|export", 1, image);
    assert.ok(m, "le Worker a servi la deuxième image");
    assert.equal(w.calls(), 2);
    assert.equal(mainCalls, 0, "jamais de repli sur le fil principal");
    assert.equal(lm.status(), "ready");
  });
  it("une image que createImageBitmap refuse (canvas jamais dessiné) : null, le Worker reste le chemin", async () => {
    const w = fakeWorker(["mask"]);
    let mainCalls = 0;
    const lm = createLiveMasks({ worker: w.worker, segmenter: async () => { mainCalls++; return null as unknown as SegmenterLike; }, touch: false, isPlaying: () => false });
    const prev = g.createImageBitmap;
    g.createImageBitmap = async () => { throw new DOMException("The ImageBitmap could not be allocated.", "InvalidStateError"); };
    try { assert.equal(await lm.exact("__warm", 0, image), null); } finally { g.createImageBitmap = prev; }
    assert.ok(await lm.exact("clip|export", 1, image), "le Worker sert l'image suivante");
    assert.equal(mainCalls, 0);
    assert.equal(w.calls(), 1);
  });
  it("Worker sans segmenteur : repli sur le fil principal", async () => {
    const w = fakeWorker(["no-seg"]);
    let mainCalls = 0;
    const lm = createLiveMasks({ worker: w.worker, segmenter: async () => { mainCalls++; return null as unknown as SegmenterLike; }, touch: false, isPlaying: () => false });
    assert.equal(await lm.exact("clip|export", 1, image), null);
    assert.equal(mainCalls, 1, "le segmenteur du fil principal est demandé");
    await lm.exact("clip|export", 2, image);
    assert.equal(w.calls(), 1, "le Worker n'est plus sollicité");
  });
});
