// Retouch (fx) — plan (warp/plan.ts) : déterministe au bit près, clé = an.id|geoHash|stabHash
// (change avec chaque réglage de géométrie, jamais avec la couleur), indépendant du clip,
// même résultat avec ou sans pauses (repli sur le fil principal), interruption propre.
// Lancement : npx tsx --test lib/video-editor/v2/fx/__tests__/plan.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computePlan, faceMedianV, planKey } from "../warp/plan";
import { buildSample, rawGains } from "../warp/build";
import { FX_BODY_KEYS, FX_FACE_KEYS, type ClipFx, type FxAnalysis, type FxClipPlan } from "../types";
import { SYN_W, syntheticAnalysis, syntheticBody, syntheticFace } from "./fixtures/synthetic";

function movingAnalysis(id = "body:plan-test", n = 24): FxAnalysis {
  return syntheticAnalysis({
    n, rate: 30, id, shotStarts: [15],
    body: (k) => syntheticBody("front", { cx: SYN_W / 2 + 8 * Math.sin(k / 4), dy: 4 * Math.cos(k / 3), ePlus: 0.5 * Math.sin(k / 2), k, t: k / 30 }),
    face: (k) => ({ ...syntheticFace({ cx: SYN_W / 2 + 8 * Math.sin(k / 4), cy: 128, iod: 44, yaw: 0.15 * Math.sin(k / 5) }), k, t: k / 30 }),
  });
}
const FX: ClipFx = { body: { waist: 80, hips: -60, breasts: 70, legs: 60, neck: -40, protect: 30 }, face: { jaw: 90, eyes: -70, width: 60 }, stabilize: { mode: "smooth", strength: 60 } };
const bytes = (a: Float32Array | null): string => (a ? Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64") : "null");
const planBytes = (p: FxClipPlan): string => JSON.stringify({
  key: p.key, g: [p.gains.body, p.gains.rows, p.gains.face, p.gains.composite].map(bytes),
  s: p.stab ? [p.stab.zoom, p.stab.k, bytes(p.stab.dx), bytes(p.stab.dy), bytes(p.stab.dth), bytes(p.stab.cx), bytes(p.stab.cy)] : null, f: p.faceMedianV,
});

describe("plan : déterminisme", () => {
  it("deux calculs donnent les mêmes octets (gains, stabilisation, produits)", async () => {
    const an = movingAnalysis();
    const a = await computePlan(an, FX);
    const prodA = Array.from({ length: an.n }, (_, k) => buildSample(an, k, FX, { body: a.gains.body[k], rows: a.gains.rows[k], face: a.gains.face[k], composite: a.gains.composite[k] }));
    // Autre analyse identique (nouvel objet, caches froids).
    const an2 = movingAnalysis();
    const b = await computePlan(an2, FX);
    assert.equal(planBytes(a), planBytes(b));
    for (let k = 0; k < an.n; k++) {
      const p = buildSample(an2, k, FX, { body: b.gains.body[k], rows: b.gains.rows[k], face: b.gains.face[k], composite: b.gains.composite[k] });
      assert.equal(bytes(p.field), bytes(prodA[k].field), `champ k ${k}`);
      assert.equal(bytes(p.row), bytes(prodA[k].row), `lignes k ${k}`);
      assert.equal(p.gainsKey, prodA[k].gainsKey);
      assert.deepEqual(p.metrics, prodA[k].metrics);
    }
  });

  it("avec des pauses (fil principal, yieldEvery) : exactement le même plan", async () => {
    const an = movingAnalysis();
    let ticks = 0;
    const timer = setInterval(() => { ticks++; }, 0);
    const a = await computePlan(an, FX, { yieldEvery: 4 });
    clearInterval(timer);
    const b = await computePlan(movingAnalysis(), FX);
    assert.equal(planBytes(a), planBytes(b));
    assert.ok(ticks > 0, "le fil principal a repris la main");
  });

  it("les gains du plan ne dépassent jamais les bornes instantanées", async () => {
    const an = movingAnalysis(), p = await computePlan(an, FX);
    for (let k = 0; k < an.n; k++) {
      const r = rawGains(an, k, FX);
      assert.ok(p.gains.body[k] <= r.body && p.gains.face[k] <= r.face && p.gains.rows[k] <= r.rows, `k ${k}`);
    }
  });
});

describe("plan : clé", () => {
  const an = movingAnalysis("body:key-test", 4);
  const base: ClipFx = { body: { waist: 20 }, face: { jaw: 10 }, stabilize: { mode: "smooth" }, color: { exposure: 10 } };
  const key0 = planKey(an, base);
  it("forme an.id|geoHash|stabHash", () => {
    const parts = key0.split("|");
    assert.equal(parts.length, 3);
    assert.equal(parts[0], an.id);
    assert.match(parts[1], /^[0-9a-f]{8}$/); assert.match(parts[2], /^[0-9a-f]{8}$/);
  });
  it("change avec chaque curseur du corps (protection comprise) et du visage", () => {
    for (const k of [...FX_BODY_KEYS, "protect" as const]) assert.notEqual(planKey(an, { ...base, body: { ...base.body, [k]: 37 } }), key0, `body.${k}`);
    for (const k of FX_FACE_KEYS) assert.notEqual(planKey(an, { ...base, face: { ...base.face, [k]: 37 } }), key0, `face.${k}`);
  });
  it("change avec chaque réglage de stabilisation", () => {
    for (const s of [{ mode: "lock" }, { mode: "smooth", target: "body" }, { mode: "smooth", strength: 80 }, { mode: "smooth", maxZoom: 4 }, { mode: "smooth", rotation: true }] as ClipFx["stabilize"][]) {
      assert.notEqual(planKey(an, { ...base, stabilize: s }), key0, JSON.stringify(s));
    }
  });
  it("ne change pas avec la couleur, la peau, le grain, le film, le détail, la LUT", () => {
    const others: ClipFx[] = [
      { color: { exposure: 50, contrast: 20, hsl: { red: { h: 10 } } } },
      { skin: { smooth: 60, teeth: 30 } }, { grain: { amount: 40 } }, { film: { bloom: 30, vignette: -20 } },
      { detail: { sharpen: 40 } }, { lut: { id: "a".repeat(64), name: "Teal", size: 33 } }, { preset: "curvy" },
    ];
    for (const o of others) assert.equal(planKey(an, { ...base, ...o }), key0, JSON.stringify(o));
  });
  it("une analyse différente donne une autre clé", () => {
    assert.notEqual(planKey(movingAnalysis("body:other", 4), base), key0);
  });
});

describe("plan : indépendant du clip", () => {
  it("le plan ne lit que (analyse, géométrie) : la couleur ne change ni la clé ni les gains", async () => {
    const an = movingAnalysis("body:clip-test", 12);
    const a = await computePlan(an, FX), b = await computePlan(an, { ...FX, color: { exposure: 40 }, grain: { amount: 30 } });
    assert.equal(planBytes(a), planBytes(b));
  });
  it("sans géométrie : gains à 1, pas de stabilisation", async () => {
    const an = movingAnalysis("body:none", 6);
    const p = await computePlan(an, { color: { exposure: 20 } });
    for (const g of [p.gains.body, p.gains.rows, p.gains.face, p.gains.composite]) { assert.equal(g.length, an.n); assert.ok(g.every((x) => x === 1)); }
    assert.equal(p.stab, null);
  });
});

describe("plan : interruption, visage médian", () => {
  it("un signal déjà interrompu rejette (AbortError)", async () => {
    const ac = new AbortController();
    ac.abort();
    await assert.rejects(computePlan(movingAnalysis(), FX, { signal: ac.signal }), (e: unknown) => (e as Error).name === "AbortError");
  });
  it("interrompu en cours de route (fil principal)", async () => {
    const ac = new AbortController();
    const p = computePlan(movingAnalysis("body:abort", 30), FX, { signal: ac.signal, yieldEvery: 2 });
    setTimeout(() => ac.abort(), 0);
    await assert.rejects(p, (e: unknown) => (e as Error).name === "AbortError");
  });
  it("Worker (yieldMs) : un abandon envoyé par une tâche est vu en cours de calcul ; sans abandon, même plan", async () => {
    const ac = new AbortController();
    const p = computePlan(movingAnalysis("body:abort-ms", 30), FX, { signal: ac.signal, yieldMs: 0.01 });
    setTimeout(() => ac.abort(), 0);
    await assert.rejects(p, (e: unknown) => (e as Error).name === "AbortError");
    const a = await computePlan(movingAnalysis(), FX, { yieldMs: 0.01 });
    assert.equal(planBytes(a), planBytes(await computePlan(movingAnalysis(), FX)));
  });
  it("faceMedianV : hauteur médiane du visage bien vu, 0 sans visage", () => {
    const an = syntheticAnalysis({ n: 5, id: "face:median", face: (k) => ({ ...syntheticFace({ iod: 40 + 10 * k }), gate: k === 4 ? 0.2 : 1 }) });
    const hs = [0, 1, 2, 3].map((k) => an.face(k)!.faceH).sort((a, b) => a - b);
    assert.ok(Math.abs(faceMedianV(an) - (hs[1] + hs[2]) / 2) < 1e-9);
    assert.equal(faceMedianV(syntheticAnalysis({ n: 3, id: "face:none", face: () => null })), 0);
  });
});
