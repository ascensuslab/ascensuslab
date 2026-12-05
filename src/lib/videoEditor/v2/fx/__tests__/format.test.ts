// Retouch (fx) — fichier FXA1 (sidecar/format.ts) : aller-retour à scale/2 près, octets
// identiques à chaque encodage, rejets (magie, CRC, version, troncature, taille, NaN),
// version périmée signalée, photo (n = 1), taille de 450 échantillons du corps.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gunzipSync } from "node:zlib";
import {
  ANALYSIS_VERSION, FX_ENGINE_ID, FxSidecarError, MAX_SIDECAR_BYTES, MAX_SIDECAR_RAW_BYTES, fxaChannels, mulberry32,
  type FxAnalysisData, type FxAnalysisLevel, type FxaChannelId, type FxaHeader,
} from "../types";
import { decodeSidecar, decodeSidecarFull, encodeSidecar, readSidecarCrc, readSidecarHeader } from "../sidecar/format";

/** Analyse synthétique : des courbes douces (comme une vraie analyse lissée) plus un peu de bruit. */
export function syntheticData(n: number, level: FxAnalysisLevel, o: { rate?: number; seed?: number; shots?: number[] } = {}): FxAnalysisData {
  const rate = o.rate ?? 30, rnd = mulberry32(o.seed ?? 1);
  const ts = Float32Array.from({ length: n }, (_, k) => (rate > 0 ? k / rate : 0));
  const channels: Partial<Record<FxaChannelId, Float32Array>> = {};
  for (const c of fxaChannels(level)) {
    const arr = new Float32Array(c.dims * n);
    for (let d = 0; d < c.dims; d++) {
      const ph = rnd() * 6.28, amp = c.type === "u8" ? 0.4 : c.offset ? 200 : 20, base = c.type === "u8" ? 0.5 : c.offset ? 600 + 300 * rnd() : 40 + 40 * rnd();
      for (let k = 0; k < n; k++) {
        const t = ts[k];
        let v = base + amp * Math.sin(0.7 * t + ph) * (c.type === "u8" ? 1 : 0.5) + (rnd() - 0.5) * (c.type === "u8" ? 0.01 : 0.6);
        if (c.id === "ts") v = t;
        if (c.id === "faceAngles" || c.id === "angle" || c.id === "twth") v = 0.3 * Math.sin(0.5 * t + ph);
        if (c.type === "u8") v = Math.min(1, Math.max(0, v));
        arr[d * n + k] = v;
      }
    }
    channels[c.id] = arr;
  }
  const starts = [0, ...(o.shots ?? [])];
  const header: FxaHeader = {
    v: ANALYSIS_VERSION, engine: FX_ENGINE_ID, level,
    models: { vision: "1.1.0", face: "face_landmarker/float16/1", ...(level === "body" ? { pose: "pose_landmarker_full/float16/1", seg: "selfie_multiclass_256x256/float32/1" } : {}) },
    delegate: "CPU", runningMode: "VIDEO",
    media: { w: 464, h: 848, dur: n / (rate || 30), fps: 30, hdr: false, tsOrigin: 0, rotation: 0, colorSpace: { primaries: "bt709", transfer: "bt709", matrix: "bt709", fullRange: false } },
    space: { L: 1280, W: 1280 * 464 / 848, H: 1280 },
    t0: 0, t1: rate > 0 ? n / rate : 0, rate, n, frames: n,
    shots: starts.map((k0, i) => {
      const k1 = (i + 1 < starts.length ? starts[i + 1] : n) - 1;
      return { k0, k1, t0: ts[k0], t1: ts[k1], static: i === 0, lines: i === 0 ? [100, 0, 1280, 0.01] : [] };
    }),
    channels: fxaChannels(level).slice(),
    stats: { coverage: 0.97, faceCoverage: 1, ms: 1234 },
    createdAt: "2026-10-26T10:00:00.000Z",
  };
  return { header, frameTs: Float64Array.from(ts), channels };
}

describe("FXA1 : aller-retour et déterminisme", () => {
  for (const level of ["face", "body"] as const) {
    it(`${level} : chaque canal revient à scale/2 près, l'en-tête à l'identique`, async () => {
      const d = syntheticData(90, level, { shots: [40] });
      const bytes = await encodeSidecar(d);
      const back = await decodeSidecar(bytes);
      assert.deepEqual(back.header, d.header);
      assert.deepEqual(Array.from(back.frameTs), Array.from(d.frameTs));
      for (const c of fxaChannels(level)) {
        const a = d.channels[c.id]!, b = back.channels[c.id]!;
        assert.equal(b.length, a.length, c.id);
        let worst = 0;
        for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]));
        const tol = c.type === "f32" ? 0 : c.scale / 2 + 1e-4 * Math.max(1, Math.abs(c.offset));
        assert.ok(worst <= tol, `${c.id}: ${worst} > ${tol}`);
      }
    });
  }

  it("deux encodages donnent les mêmes octets ; l'ordre des clés de l'entrée ne compte pas", async () => {
    const d = syntheticData(60, "body");
    const a = await encodeSidecar(d);
    const shuffled = { ...d, header: JSON.parse(JSON.stringify(d.header, Object.keys(d.header).reverse())) as FxaHeader };
    shuffled.header = { ...d.header, stats: { ms: d.header.stats.ms, faceCoverage: d.header.stats.faceCoverage, coverage: d.header.stats.coverage } } as FxaHeader;
    const b = await encodeSidecar(shuffled);
    assert.deepEqual(Buffer.from(a), Buffer.from(b));
    // Ré-encoder le décodé redonne les mêmes octets.
    const c = await encodeSidecar(await decodeSidecar(a));
    assert.deepEqual(Buffer.from(c), Buffer.from(a));
  });

  it("le serveur décode avec zlib.gunzipSync injecté ; en-tête et CRC lisibles sans décompresser", async () => {
    const d = syntheticData(30, "face");
    const bytes = await encodeSidecar(d);
    const back = await decodeSidecarFull(bytes, { gunzip: (b) => gunzipSync(b) });
    assert.deepEqual(back.data.header, d.header);
    assert.deepEqual(readSidecarHeader(bytes), d.header);
    assert.equal(readSidecarCrc(bytes), back.rawCrc);
  });

  it("photo : n = 1, rate 0, frameTs = [0]", async () => {
    const d = syntheticData(1, "body", { rate: 0 });
    d.header.t1 = 0;
    const back = await decodeSidecar(await encodeSidecar(d));
    assert.equal(back.header.n, 1);
    assert.equal(back.header.rate, 0);
    assert.deepEqual(Array.from(back.frameTs), [0]);
  });

  it("450 échantillons du corps : moins de 700 Ko", async () => {
    const bytes = await encodeSidecar(syntheticData(450, "body"));
    assert.ok(bytes.byteLength < 700_000, `${bytes.byteLength} octets`);
  });

  it("au-delà du plafond d'envoi (3.5 Mo), l'analyse reste lisible en local", async () => {
    // Bruit fort : peu compressible.
    const d = syntheticData(1800, "body", { seed: 7 });
    const rnd = mulberry32(5);
    for (const id of ["tor", "limb"] as const) { const a = d.channels[id]!; for (let i = 0; i < a.length; i++) a[i] = 400 * rnd(); }
    const bytes = await encodeSidecar(d);
    assert.ok(bytes.byteLength > MAX_SIDECAR_BYTES, `${bytes.byteLength}`);
    assert.equal((await decodeSidecar(bytes)).header.n, 1800);
  });
});

describe("FXA1 : rejets", () => {
  const reason = async (p: Promise<unknown>): Promise<string> => {
    try { await p; return "ok"; } catch (e) { assert.ok(e instanceof FxSidecarError, String(e)); return (e as FxSidecarError).reason; }
  };

  it("magie, CRC, version du format, troncature", async () => {
    const good = await encodeSidecar(syntheticData(30, "face"));
    const magic = good.slice(); magic[0] = 0x47;
    assert.equal(await reason(decodeSidecar(magic)), "corrupt");
    const crc = good.slice(); crc[crc.length - 5] ^= 0xff;
    assert.equal(await reason(decodeSidecar(crc)), "corrupt");
    const ver = good.slice(); ver[4] = 0; ver[5] = 0;
    assert.equal(await reason(decodeSidecar(ver)), "corrupt");
    const fut = good.slice(); fut[4] = 9;
    assert.equal(await reason(decodeSidecar(fut)), "outdated");
    assert.equal(await reason(decodeSidecar(good.subarray(0, good.length - 7))), "corrupt");
    assert.equal(await reason(decodeSidecar(good.subarray(0, 10))), "corrupt");
    assert.equal(await reason(decodeSidecar(new Uint8Array(MAX_SIDECAR_RAW_BYTES + 2_000_000))), "too-large");
  });

  it("une analyse d'une autre version est signalée « outdated »", async () => {
    const d = syntheticData(10, "face");
    d.header.v = ANALYSIS_VERSION + 1;
    // L'encodeur écrit ce qu'on lui donne ; le décodeur refuse.
    const bytes = await encodeSidecar(d);
    assert.equal(await reason(decodeSidecar(bytes)), "outdated");
    assert.throws(() => readSidecarHeader(bytes), (e: unknown) => e instanceof FxSidecarError && e.reason === "outdated");
  });

  it("NaN refusé à l'encodage ; horodatages non croissants refusés au décodage", async () => {
    const d = syntheticData(10, "face");
    d.channels.face![5] = NaN;
    assert.equal(await reason(encodeSidecar(d)), "corrupt");
    const e = syntheticData(10, "face");
    e.channels.ts![4] = e.channels.ts![3];
    assert.equal(await reason(decodeSidecar(await encodeSidecar(e))), "corrupt");
  });

  it("table des canaux, plans et dimensions vérifiés", async () => {
    const d = syntheticData(20, "body");
    d.header.shots = [{ k0: 0, k1: 10, t0: 0, t1: 0.33, static: true, lines: [] }];
    assert.equal(await reason(decodeSidecar(await encodeSidecar(d))), "corrupt", "plans qui ne couvrent pas n");
    const big = syntheticData(20, "face");
    big.header.media.w = 9000;
    assert.equal(await reason(decodeSidecar(await encodeSidecar(big))), "corrupt", "taille de source hors [16, 8192]");
    const short = syntheticData(20, "face");
    short.channels.faceSize = new Float32Array(3);
    assert.equal(await reason(encodeSidecar(short)), "corrupt");
  });

  it("valeurs hors de la plage i16 : bornées, pas repliées", async () => {
    const d = syntheticData(5, "face");
    d.channels.face![0] = 1e6;
    const back = await decodeSidecar(await encodeSidecar(d));
    assert.ok(Math.abs(back.channels.face![0] - (640 + 32767 * 0.05)) < 1e-3);
  });
});
