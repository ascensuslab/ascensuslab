// Tests des outils PCM purs (pcm.ts) : mélange mono + rééchantillonnage d'une
// plage, WAV 16 bits lisible par le contrôle de /api/editor/transcribe.
// Lancement : npx tsx --test lib/video-editor/v2/__tests__/*.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MonoAccumulator, encodeWavBytes } from "../pcm";

describe("MonoAccumulator", () => {
  it("mélange deux canaux et rééchantillonne 48 kHz → 16 kHz", () => {
    const n = 48000;
    const l = new Float32Array(n).fill(0.5);
    const r = new Float32Array(n).fill(-0.1);
    const acc = new MonoAccumulator(16000, 0, 1);
    acc.add([l, r], 48000, 0);
    const out = acc.finish();
    assert.equal(out.length, 16000);
    assert.ok(Math.abs(out[100] - 0.2) < 1e-6);
  });

  it("place un bloc au bon endroit de la plage (temps source)", () => {
    const acc = new MonoAccumulator(1000, 10, 12);
    acc.add([new Float32Array(500).fill(1)], 1000, 11);
    const out = acc.finish();
    assert.equal(out[999], 0, "avant le bloc : silence");
    assert.equal(out[1000], 1);
    assert.equal(out[1499], 1);
  });
});

describe("encodeWavBytes", () => {
  it("écrit un WAV PCM 16 bits mono à la bonne fréquence", () => {
    const wav = encodeWavBytes(new Float32Array([0, 1, -1, 0.5]), 16000);
    const dv = new DataView(wav.buffer);
    assert.equal(String.fromCharCode(...wav.slice(0, 4)), "RIFF");
    assert.equal(dv.getUint16(22, true), 1);
    assert.equal(dv.getUint32(24, true), 16000);
    assert.equal(dv.getUint16(34, true), 16);
    assert.equal(dv.getUint32(40, true), 8);
    assert.equal(dv.getInt16(46, true), 32767);
    assert.equal(dv.getInt16(48, true), -32767);
  });
});
