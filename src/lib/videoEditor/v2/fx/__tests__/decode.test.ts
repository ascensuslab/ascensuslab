// Retouch (fx) — sondes du décodage de l'analyse (analysis/decode.ts) : tsOrigin est le premier
// horodatage de la piste VIDÉO, jamais celui du fichier entier (l'AAC commence avant la vidéo :
// −2112/44100 s d'amorçage sur les fichiers du banc, IG-REELS_IMG_8032 / 8041).
// Lancement : npx tsx --test lib/video-editor/v2/fx/__tests__/decode.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analysisRate, coverageRange, probeVideo, type ProbeInput, type ProbeTrack } from "../analysis/decode";

const AAC_PRIMING = -2112 / 44100;

/** Fichier factice : une piste vidéo qui commence à `videoFirst`, un fichier dont la piste la plus
 *  précoce (le son) commence à AAC_PRIMING. */
function fakeFile(videoFirst: number): { input: ProbeInput & { getFirstTimestamp(): Promise<number>; calls: number }; track: ProbeTrack } {
  const input = {
    calls: 0,
    async computeDuration() { return 7; },
    async getFirstTimestamp() { input.calls++; return Math.min(AAC_PRIMING, videoFirst); },
  };
  const track: ProbeTrack = {
    async getDisplayWidth() { return 464; },
    async getDisplayHeight() { return 848; },
    async getRotation() { return 0; },
    async getFirstTimestamp() { return videoFirst; },
    async computePacketStats() { return { averagePacketRate: 30 }; },
    async hasHighDynamicRange() { return false; },
    async getColorSpace() { return { primaries: "bt709", transfer: "bt709", matrix: "bt709", fullRange: false }; },
  };
  return { input, track };
}

describe("probeVideo : tsOrigin = début de la piste vidéo", () => {
  it("une vidéo avec du son AAC : 0 (la piste vidéo), pas l'amorçage du son", async () => {
    const { input, track } = fakeFile(0);
    const p = await probeVideo(input, track);
    assert.equal(p.tsOrigin, 0);
    assert.equal(input.calls, 0, "input.getFirstTimestamp() (toutes pistes) n'est jamais lu");
    assert.deepEqual({ w: p.w, h: p.h, dur: p.dur, fps: p.fps, hdr: p.hdr, rotation: p.rotation }, { w: 464, h: 848, dur: 7, fps: 30, hdr: false, rotation: 0 });
    assert.deepEqual(p.colorSpace, { primaries: "bt709", transfer: "bt709", matrix: "bt709", fullRange: false });
  });
  it("une piste vidéo décalée (liste d'édition) garde son propre début", async () => {
    const { input, track } = fakeFile(1 / 30);
    assert.equal((await probeVideo(input, track)).tsOrigin, 1 / 30);
  });
  it("début illisible : 0", async () => {
    const { input, track } = fakeFile(Number.NaN);
    assert.equal((await probeVideo(input, track)).tsOrigin, 0);
  });
});

describe("règles de couverture et de cadence (spec §6.1)", () => {
  it("entier jusqu'à 120 s, sinon l'enveloppe des plages ± 3 s, 180 s au plus", () => {
    assert.deepEqual(coverageRange(7), [0, 7]);
    assert.deepEqual(coverageRange(300, [[100, 110], [150, 160]]), [97, 163]);
    assert.equal(coverageRange(300, [[0, 10], [250, 260]]), "too-long");
    assert.equal(coverageRange(300), "too-long");
  });
  it("cadence : min(30, fps), min(15, fps) au-delà de 60 s analysées", () => {
    assert.equal(analysisRate(30, 7), 30);
    assert.equal(analysisRate(60, 7), 30);
    assert.equal(analysisRate(24, 7), 24);
    assert.equal(analysisRate(30, 90), 15);
  });
});
