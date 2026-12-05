// Retouch (fx) — plan d'un (média analysé, réglages de géométrie) : enveloppes
// temporelles des gains anti-plis + chemin de stabilisation (spec §11.4, §11.5).
//
// Deux passes :
//   1. bornes brutes par groupe (corps, visage, lignes) à chaque échantillon, puis
//      enveloppe g̃ ≤ g par plan (guard.ts) ;
//   2. gain composé g_c recalculé avec les gains lissés des groupes, puis enveloppé de
//      la même façon. Un contrôle final revérifie le composé là où l'enveloppe a fait
//      descendre g_c entre deux paliers (les bornes tiennent donc à chaque échantillon,
//      pas seulement aux paliers essayés).
// Le plan ne dépend pas du clip : clé = an.id|geoHash|stabHash, partagée par les clips
// coupés d'un même média. Déterministe (mêmes octets à chaque calcul). `yieldEvery`
// rend la main au fil principal (repli sans Worker) tous les N échantillons ; `yieldMs`
// la rend après au moins N ms de calcul (Worker : son message « abort » passe ainsi).

import type { ClipFx, FxAnalysis, FxClipPlan } from "../types";
import { fxGeoHash, fxStabHash } from "../schema/needs";
import { compositeAt, compositeGain, geoParams, groupBounds, rawGroups } from "./build";
import { compositeOk, gainEnvelope } from "./guard";
import { computeStab } from "./stabilize";

export function planKey(an: FxAnalysis, fx: ClipFx): string {
  return `${an.id}|${fxGeoHash(fx)}|${fxStabHash(fx)}`;
}

/** Hauteur médiane du visage (V) sur les échantillons où il est bien vu ; 0 sans visage. */
export function faceMedianV(an: FxAnalysis): number {
  const hs: number[] = [];
  for (let k = 0; k < an.n; k++) {
    const f = an.face(k);
    if (f && f.gate > 0.5 && f.faceH > 0) hs.push(f.faceH);
  }
  if (!hs.length) return 0;
  hs.sort((a, b) => a - b);
  const m = hs.length >> 1;
  return hs.length % 2 ? hs[m] : (hs[m - 1] + hs[m]) / 2;
}

function abortError(signal: AbortSignal): unknown {
  if (signal.reason !== undefined) return signal.reason;
  const e = new Error("The operation was aborted.");
  e.name = "AbortError";
  return e;
}

const clock = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

export async function computePlan(an: FxAnalysis, fx: ClipFx, o: { signal?: AbortSignal; yieldEvery?: number; yieldMs?: number } = {}): Promise<FxClipPlan> {
  const n = an.n, shots = an.header.shots;
  const g = geoParams(fx);
  const ones = (): Float32Array => new Float32Array(n).fill(1);
  let body = ones(), rows = ones(), face = ones(), composite = ones();
  let ticks = 0, lastYield = clock();
  const step = async (): Promise<void> => {
    if (o.signal?.aborted) throw abortError(o.signal);
    const due = o.yieldEvery && o.yieldEvery > 0 ? ++ticks % o.yieldEvery === 0
      : !!(o.yieldMs && o.yieldMs > 0 && clock() - lastYield >= o.yieldMs);
    if (due) {
      // Une tâche (setTimeout), pas une microtâche : les messages et minuteries en attente passent.
      await new Promise<void>((r) => setTimeout(r, 0));
      lastYield = clock();
      if (o.signal?.aborted) throw abortError(o.signal);
    }
  };
  const geometry = (g.bodyField || g.rows) && an.level === "body" || g.faceField;
  if (geometry && n > 0) {
    // Passe 1 : bornes brutes des groupes, puis enveloppes.
    const rb = new Float32Array(n), rf = new Float32Array(n), rr = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      await step();
      const gb = groupBounds(rawGroups(an, k, fx));
      rb[k] = gb.body; rf[k] = gb.face; rr[k] = gb.rows;
    }
    body = gainEnvelope(rb, shots); face = gainEnvelope(rf, shots); rows = gainEnvelope(rr, shots);
    // Passe 2 : gain composé avec les gains lissés, puis enveloppe.
    const rc = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      await step();
      rc[k] = compositeGain(rawGroups(an, k, fx), body[k], face[k], rows[k]);
    }
    composite = gainEnvelope(rc, shots);
    // Contrôle : là où l'enveloppe est descendue sous le palier vérifié, on revérifie à la valeur
    // finale ; en cas d'échec, le palier brut descend sous cette valeur et on recommence (chaque
    // tour ne fait que baisser des gains : fin assurée, au pire 0 = rien ne bouge).
    const okAt = new Float32Array(n).fill(-1);
    for (let round = 0; ; round++) {
      let changed = false;
      for (let k = 0; k < n; k++) {
        const c = composite[k];
        if (c >= rc[k] || okAt[k] === c) continue;
        await step();
        const raw = rawGroups(an, k, fx);
        if (c === 0 || compositeOk(compositeAt(raw, body[k] * c, face[k] * c, rows[k] * c))) { okAt[k] = c; continue; }
        // Garde-fou (cas pathologique, jamais vu) : après 40 tours, ce qui reste non vérifié s'éteint.
        rc[k] = round < 40 ? compositeGain(raw, body[k], face[k], rows[k], c) : 0;
        changed = true;
      }
      if (!changed) break;
      composite = gainEnvelope(rc, shots);
    }
  }
  return {
    key: planKey(an, fx),
    analysisId: an.id,
    geoHash: fxGeoHash(fx),
    stabHash: fxStabHash(fx),
    gains: { body, rows, face, composite },
    stab: computeStab(an, fx),
    faceMedianV: faceMedianV(an),
  };
}
