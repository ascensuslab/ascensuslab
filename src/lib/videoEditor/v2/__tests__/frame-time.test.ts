// Éditeur vidéo v2 — image affichée par une vidéo à l'arrêt et son frameTime (frame-time.ts).
// Modèle de Chrome mesuré par le banc (scripts/fx-bench, « timestamps », 121 seeks sur 122 pile
// sur un début d'image ; le 122e montre l'image elle-même, d'où rVFC d'abord et l'avance de 1 ms
// des seeks à l'arrêt, que le banc vérifie à 122/122) : temps média en µs entières, currentTime
// TRONQUÉ, horodatages d'image ARRONDIS, image affichée = dernière dont l'horodatage arrondi
// ≤ currentTime ; mediaTime (rVFC) = horodatage arrondi de l'image affichée.
// Lancement : npx tsx --test lib/video-editor/v2/__tests__/frame-time.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { displayedFrameTime, FRAME_EPS, frameIndexAt, frameTimeFromCurrentTime, PAUSED_SEEK_LEAD } from "../frame-time";

/** Seek de Chrome à t : currentTime, image affichée, mediaTime de rVFC. */
function chromeSeek(ts: number[], t: number): { currentTime: number; shown: number; mediaTime: number } {
  const us = Math.floor(t * 1e6 + 1e-6);
  let shown = 0;
  for (let i = 0; i < ts.length; i++) if (Math.round(ts[i] * 1e6) <= us) shown = i;
  return { currentTime: us / 1e6, shown, mediaTime: Math.round(ts[shown] * 1e6) / 1e6 };
}
/** Horodatages d'images (comme mediabunny : rationnels exacts en double). */
const frames = (fps: number, n: number): number[] => Array.from({ length: n }, (_, i) => i / fps);
const RATES = [30, 24, 25, 60, 30000 / 1001, 24000 / 1001];

describe("frameTime de l'image affichée (paused seek)", () => {
  it("l'ancienne règle (currentTime + 1 ms) nomme l'image suivante sur un seek pile au début d'une image", () => {
    // Le cas du banc : 19 seeks sur 122 sur IG-REELS_IMG_8032 (30 i/s, images 0..60).
    const ts = frames(30, 61);
    let misses = 0;
    for (let i = 0; i < ts.length; i++) { const s = chromeSeek(ts, ts[i]); if (frameIndexAt(ts, s.currentTime) !== s.shown) misses++; }
    assert.ok(misses >= 19, `${misses}`);
  });
  for (const fps of RATES) {
    it(`${fps.toFixed(3)} i/s : currentTime (sans rVFC) et mediaTime (rVFC) nomment l'image affichée, au début, au milieu et à la fin d'une image`, () => {
      const ts = frames(fps, 600);
      for (let i = 0; i < ts.length - 1; i++) {
        const dur = ts[i + 1] - ts[i];
        for (const t of [ts[i], ts[i] + 0.4 * dur, ts[i] + dur - 2e-6, ts[i] + 1e-7]) {
          const s = chromeSeek(ts, t);
          assert.equal(frameIndexAt(ts, displayedFrameTime(s.currentTime, null, false)), s.shown, `currentTime, image ${i}, t ${t}`);
          assert.equal(frameIndexAt(ts, displayedFrameTime(s.currentTime, s.mediaTime, false)), s.shown, `rVFC, image ${i}, t ${t}`);
        }
      }
    });
    it(`${fps.toFixed(3)} i/s : à l'arrêt, chercher t + PAUSED_SEEK_LEAD affiche l'image que l'export rend à t`, () => {
      const ts = frames(fps, 600);
      for (let i = 0; i < ts.length - 1; i++) {
        const dur = ts[i + 1] - ts[i];
        for (const t of [ts[i], ts[i] + 0.5 * dur, ts[i] - 2e-4]) {
          const s = chromeSeek(ts, t + PAUSED_SEEK_LEAD);
          assert.equal(s.shown, Math.max(0, frameIndexAt(ts, t)), `image ${i}, t ${t}`);
          // …et la géométrie (frameTime) nomme la même image.
          assert.equal(frameIndexAt(ts, displayedFrameTime(s.currentTime, null, false)), s.shown);
        }
      }
    });
  }
  it("en lecture, un mediaTime loin de currentTime (boucle, saut) n'est plus celui de cette position", () => {
    assert.equal(displayedFrameTime(2, 1.5, true), frameTimeFromCurrentTime(2));
    assert.equal(displayedFrameTime(2, 1.99, true), 1.99);
    assert.equal(displayedFrameTime(2, 1.5, false), 1.5, "à l'arrêt, l'image présentée depuis le dernier seek fait foi");
    assert.equal(displayedFrameTime(2, Number.NaN, false), frameTimeFromCurrentTime(2));
  });
  it("frameIndexAt suit la règle de l'export (≤ t + 1 ms)", () => {
    const ts = [0, 0.04, 0.08];
    assert.equal(frameIndexAt(ts, -0.5), -1);
    assert.equal(frameIndexAt(ts, 0.039), 1);
    assert.equal(frameIndexAt(ts, 0.0385), 0);
    assert.equal(frameIndexAt(ts, 1), 2);
    assert.equal(FRAME_EPS, 1e-3);
  });
});
