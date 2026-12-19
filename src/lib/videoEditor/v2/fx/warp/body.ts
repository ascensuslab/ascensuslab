// Retouch (fx) — curseurs du corps → opérations sur le champ, depuis un instantané
// BodySnapshot (V, lissé). Portage de applyBody / torsoDeltas / limbOp de l'éditeur
// photo (PE L1032-1227), réécrit selon la « règle de continuité » de la spec §11.2 :
// aucune condition dure sur une valeur MESURÉE sur le chemin image par image —
// chaque branche de PE (vue de côté / de face / de dos, sens du regard, marges
// fermées…) devient un poids continu, sinon le corps « sauterait » d'une image à
// l'autre quand la mesure franchit un seuil.
//
// Poids de vue : s = views.side, b = views.back, fF(sd) = clamp(facing·sd, 0, 1)
// (ce côté est le devant), fB(sd) = clamp(−facing·sd, 0, 1) (ce côté est le dos).
// Avec des poids « purs » (0/1) et protect = 0, le résultat est celui de PE (les
// goldens de pe-parity.test.ts le vérifient à 1e-3 V près).
//
// Inchangé : mise à zéro AVANT le lissage, rampes de bout sur 5 et 7 tranches,
// équilibre G/D (kk2 = lo/0.7/hi), smooth1(2.5) entre tranches, mélange B-spline,
// tête mise à l'échelle en dernier. Pas de « untangle » (les gains anti-plis le
// remplacent, guard.ts). Protection du fond (p = protect/100) : plafond
// (0.45 − 0.25p)·(m − top), marges élargies m′ = min(m_stop, e + (m − e)(1 + 0.3p)).

import { LIMBS, LIMB_N, LIMB_SAMPLES, POSE, TOR_DT, TOR_N, TOR_T0, V_LONG, type BodySnapshot, type FxBody, type FxBodyKey, type LimbId } from "../types";
import { BW, CAP_PE, SlicePrep, attachW, bsplineW, clamp, mix, ramp, sliceSrcFree, smooth1, win } from "../math/pchip";
import { type Field, falloff } from "./field";

export interface BodyOptions {
  /** Protection du fond 0..100 (défaut : body.protect, sinon 0 = comportement PE). */
  protect?: number;
  /** Multiplicateur d'amplitude des curseurs du corps (défaut : 1 = parité PE). */
  strength?: number;
}

/** Curseurs du corps qui passent par le champ (jambes et cou passent par la table des lignes, legs.ts). */
export const FIELD_BODY_KEYS: readonly FxBodyKey[] = ["waist", "hips", "breasts", "belly", "thighs", "arms", "shoulders", "head"];

const LIMB_SEG: Record<LimbId, readonly [number, number, number]> = {
  armL: [POSE.shL, POSE.elL, POSE.wrL],
  armR: [POSE.shR, POSE.elR, POSE.wrR],
  legL: [POSE.hpL, POSE.knL, POSE.anL],
  legR: [POSE.hpR, POSE.knR, POSE.anR],
};

/** Distance (le long de dir, unitaire) à laquelle le rayon C + dir·λ sort du cadre [0,W]×[0,H]. */
function rayExit(cx: number, cy: number, dx: number, dy: number, W: number, H: number): number {
  if (cx < 0 || cy < 0 || cx > W || cy > H) return 0;
  let l = Infinity;
  if (dx > 1e-9) l = Math.min(l, (W - cx) / dx); else if (dx < -1e-9) l = Math.min(l, -cx / dx);
  if (dy > 1e-9) l = Math.min(l, (H - cy) / dy); else if (dy < -1e-9) l = Math.min(l, -cy / dy);
  return l;
}

/** Marge élargie par la protection du fond, arrêtée avant le bord du cadre et avant les lignes
 *  droites du fond (règle PE : m = max(bord + 1.5, dv − 2)) ; jamais plus petite que la marge mesurée.
 *  Les lignes comptent en douceur près de leurs extrémités (pas de saut quand le corps bouge). */
function spreadMargin(m: number, e: number, edgeOut: number, spread: number, cx: number, cy: number, dx: number, dy: number, W: number, H: number, lines: Float32Array): number {
  if (!(spread > 1) || !(m > e)) return m;
  let cand = e + (m - e) * spread;
  cand = Math.min(cand, rayExit(cx, cy, dx, dy, W, H) - 1);
  for (let l = 0; l + 3 < lines.length; l += 4) {
    const x0 = lines[l], y0 = lines[l + 1], y1 = lines[l + 2], sl = lines[l + 3] || 0;
    const den = dx - sl * dy, wDen = ramp(Math.abs(den), 0.3, 0.4);
    if (!wDen) continue;
    const dv = (x0 + sl * (cy - y0) - cx) / den, yy = cy + dy * dv;
    const w = wDen * ramp(yy - y0, -2, 2) * ramp(y1 - yy, -2, 2) * ramp(dv - (edgeOut - 1), 0, 2);
    if (!w) continue;
    cand = mix(cand, Math.min(cand, Math.max(edgeOut + 1.5, dv - 2)), w);
  }
  return Math.max(m, cand);
}

/** Curseurs du corps (body) → opérations sur `field` (V), depuis l'instantané `snap`.
 *  Renvoie true si au moins une opération a tourné. Les jambes et le cou sont dans legs.ts. */
export function applyBody(field: Field, body: FxBody | undefined, snap: BodySnapshot | null, opts: BodyOptions = {}): boolean {
  if (!body || !snap) return false;
  const gate = clamp(Number.isFinite(snap.gate) ? snap.gate : 0, 0, 1);
  if (!(gate > 0) || !FIELD_BODY_KEYS.some((k) => body[k])) return false;
  const W = field.W, H = field.H;
  const p = clamp(opts.protect ?? body.protect ?? 0, 0, 100) / 100;
  const cap = CAP_PE - 0.25 * p, spread = 1 + 0.3 * p;
  const tor = snap.tor, lines = snap.lines ?? new Float32Array(0);
  const Sm = snap.S, Hm = snap.Hc;
  const T = Math.max(1, Math.hypot(Hm[0] - Sm[0], Hm[1] - Sm[1]));
  const ax = (Hm[0] - Sm[0]) / T, ay = (Hm[1] - Sm[1]) / T, px = ay, py = -ax;
  // Petite silhouette (corps entier, loin) : jusqu'à 1.4× plus fort (PE boost, continu en T lissé).
  const boost = clamp(0.28 / Math.max(0.05, (snap.T || 0.3 * V_LONG) / V_LONG), 1, 1.4);
  const strength = opts.strength ?? 1;
  const v = (k: FxBodyKey): number => clamp(body[k] || 0, -100, 100) / 100 * gate;
  const sv = (k: FxBodyKey, pos: number, neg: number): number => { const x = v(k); return x * (x > 0 ? pos : neg) * boost * strength; };
  const s = clamp(snap.views.side, 0, 1), b = clamp(snap.views.back, 0, 1), facing = clamp(snap.views.facing, -1, 1);
  const fF = (sd: number): number => clamp(facing * sd, 0, 1);
  const fB = (sd: number): number => clamp(-facing * sd, 0, 1);
  const sw = snap.sw;
  let ran = false;

  // Vue de côté (robe, bras croisés) : pas de tranche la plus étroite nette → la taille revient à
  // sa place habituelle, monte moins haut et serre un peu moins (PE L1093-1100), mélangé par s.
  const wAtI = (i: number): number => tor.e[i] + tor.e[TOR_N + i];
  const wAtLin = (t: number): number => {
    const f = clamp((t - TOR_T0) / TOR_DT, 0, TOR_N - 1), i = Math.min(TOR_N - 2, Math.floor(f)), w = f - i;
    return wAtI(i) * (1 - w) + wAtI(i + 1) * w;
  };
  const tw0 = snap.tw || 0.68, th0 = snap.th || 1.12;
  let tw = tw0, wUp = 0.22, wK = 1;
  if (s > 0) {
    const wmin = wAtLin(tw0), B = tw0 - 0.1;
    let up = 0;
    for (let i = Math.round((0.3 - TOR_T0) / TOR_DT); i < TOR_N; i++) {
      const inc = clamp(1 + 2 * (B - (TOR_T0 + i * TOR_DT)) / TOR_DT, 0, 1);
      if (inc <= 0) break;
      up = Math.max(up, inc * wAtI(i));
    }
    const clar = wmin > 0 && up > 0 ? clamp((Math.min(up, wAtLin(th0)) / wmin - 1) / 0.12, 0, 1) : 0;
    tw = mix(tw0, clar * tw0 + (1 - clar) * 0.68, s);
    wUp = mix(0.22, 0.12 + 0.1 * clar, s);
    wK = mix(1, 0.8 + 0.2 * clar, s);
  }

  /** Déplacement du bord (V, + vers l'extérieur) de la tranche i du côté sd (PE torsoDeltas). */
  const torsoDelta = (sd: number, i: number, e: number): number => {
    const t = TOR_T0 + i * TOR_DT;
    let d = 0;
    // Taille : pincement en sablier centré sur la tranche la plus étroite, des deux côtés.
    if (body.waist) d -= sv("waist", 0.14, 0.1) * wK * win(t, tw, t < tw ? wUp : 0.3) * e;
    // Hanches : la tranche la plus large sous la ligne des hanches ; de côté surtout le dos (la courbe).
    if (body.hips) {
      const hk = 1 + s * (fF(sd) * (0.3 - 1) + fB(sd) * (1.3 - 1));
      d += sv("hips", 0.11, 0.09) * win(t, th0, 0.32) * e * hk;
    }
    // Ventre : de côté le bord avant rentre ; de face un léger aplatissement.
    if (body.belly) {
      d -= (s * fF(sd) * (1 - b) * sv("belly", 0.15, 0.1) * win(t, 0.84, 0.3) + (1 - s) * (1 - b) * sv("belly", 0.045, 0.035) * win(t, 0.86, 0.28)) * e;
    }
    // Poitrine de côté : le bord avant de la poitrine.
    if (body.breasts) d += s * fF(sd) * (1 - b) * sv("breasts", 0.15, 0.1) * win(t, 0.3, 0.25) * e;
    // Épaules : la ligne extérieure aux épaules (les bras suivent) ; PE « e < 0.8·sw » en douceur.
    if (body.shoulders) d -= sv("shoulders", 0.09, 0.08) * win(t, -0.02, 0.2) * e * (1 - ramp(e / Math.max(1e-6, sw), 0.75, 0.85));
    return d;
  };

  // 1. Tranches du torse : un remappage par côté et par tranche, interpolé entre tranches.
  const torsoOn = !!(body.waist || body.hips || body.belly || body.shoulders || (body.breasts && s > 0));
  if (torsoOn) {
    const SE = [new Float64Array(TOR_N), new Float64Array(TOR_N)], SG = [new Float64Array(TOR_N), new Float64Array(TOR_N)];
    const SO = [new Float64Array(TOR_N), new Float64Array(TOR_N)], SA = [new Float64Array(TOR_N), new Float64Array(TOR_N)];
    const SM = [new Float64Array(TOR_N), new Float64Array(TOR_N)], SD = [new Float64Array(TOR_N), new Float64Array(TOR_N)];
    const RAW = [new Float64Array(TOR_N), new Float64Array(TOR_N)];
    let reach = 0, maxD = 0;
    for (let c = 0; c < 2; c++) {
      const sd = c === 0 ? -1 : 1;
      for (let i = 0; i < TOR_N; i++) {
        const e = tor.e[c * TOR_N + i], g = tor.g[c * TOR_N + i], o = tor.o[c * TOR_N + i], aa = tor.a[c * TOR_N + i];
        const top = e + attachW(aa) * (Math.max(o, e) - e);
        let m = tor.m[c * TOR_N + i];
        if (p > 0) {
          const t = TOR_T0 + i * TOR_DT;
          m = spreadMargin(m, e, top, spread, Sm[0] + ax * t * T, Sm[1] + ay * t * T, px * sd, py * sd, W, H, lines);
        }
        let d = e > 0 ? torsoDelta(sd, i, e) : 0;
        RAW[c][i] = Math.abs(d);
        // Là où rien ne peut bouger (cadre, pas de place), le déplacement vaut 0 AVANT le lissage :
        // il s'installe sur les voisines au lieu de s'arrêter sur une couture (PE), ici en douceur.
        d *= ramp(m - e, 1, 3);
        if (d > 0) d = Math.min(d, cap * (m - top));
        d *= ramp(i, 0, 5) * (1 - ramp(i, TOR_N - 7, TOR_N - 1));
        SE[c][i] = e; SG[c][i] = g; SO[c][i] = o; SA[c][i] = aa; SM[c][i] = m; SD[c][i] = d;
        if (m > reach) reach = m;
        if (Math.abs(d) > maxD) maxD = Math.abs(d);
      }
    }
    // Les deux côtés pareils : là où un côté a moins de place (un bras, une barre, le cadre),
    // l'autre ne va pas deux fois plus loin (des hanches de travers se voient tout de suite).
    // Inclusion de chaque tranche pondérée (marges ouvertes, les deux côtés veulent bouger).
    let gotL = 0, gotR = 0, wantL = 0, wantR = 0;
    for (let i = 0; i < TOR_N; i++) {
      const w = ramp(SM[0][i] - SE[0][i], 1, 3) * ramp(SM[1][i] - SE[1][i], 1, 3) * ramp(RAW[0][i], 0, 0.005) * ramp(RAW[1][i], 0, 0.005);
      if (!w) continue;
      gotL += w * Math.abs(SD[0][i]); wantL += w * RAW[0][i]; gotR += w * Math.abs(SD[1][i]); wantR += w * RAW[1][i];
    }
    if (wantL > 0 && wantR > 0) {
      const aL = gotL / wantL, aR = gotR / wantR, hi = aL > aR ? 0 : 1, lo2 = Math.min(aL, aR), hi2 = Math.max(aL, aR);
      if (hi2 > 0 && lo2 / hi2 < 0.7) {
        const kk2 = mix(1, lo2 / 0.7 / hi2, ramp(Math.min(wantL, wantR), 0, 0.5));
        for (let i = 0; i < TOR_N; i++) SD[hi][i] *= kk2;
      }
    }
    // Déplacements lissés de tranche en tranche : jamais de marche entre voisines.
    smooth1(SD[0], 2.5); smooth1(SD[1], 2.5);
    if (maxD > 0.05) {
      const t0 = TOR_T0 * T, t1 = (TOR_T0 + (TOR_N - 1) * TOR_DT) * T;
      const xs: number[] = [], ys: number[] = [];
      for (const [ct, cv] of [[t0, -reach], [t0, reach], [t1, -reach], [t1, reach]]) { xs.push(Sm[0] + ax * ct + px * cv); ys.push(Sm[1] + ay * ct + py * cv); }
      // Remappage de chaque tranche préparé une fois (points de contrôle + pentes), évalué ensuite
      // à chaque nœud : mêmes nombres que sliceSrc, sans tout refaire 4 fois par nœud.
      const prep = [0, 1].map((c) => Array.from({ length: TOR_N }, (_, j) => new SlicePrep().set(SE[c][j], SG[c][j], SO[c][j], SA[c][j], SM[c][j], SD[c][j], cap)));
      field.apply(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), maxD * 1.2, (qx, qy, out) => {
        const rx = qx - Sm[0], ry = qy - Sm[1], tt = (rx * ax + ry * ay) / T, vv = rx * px + ry * py;
        const fi = (tt - TOR_T0) / TOR_DT;
        if (fi < 0 || fi > TOR_N - 1) return false;
        const i = Math.min(TOR_N - 2, Math.floor(fi)), w = fi - i, c = vv < 0 ? 0 : 1, av = Math.abs(vv), P = prep[c];
        // Le remappage de chaque tranche, mélangé sur 4 tranches par des poids B-spline cubiques
        // (≥ 0, somme 1) : des remappages monotones donnent un remappage monotone et C2.
        bsplineW(w);
        let src = 0;
        for (let k3 = 0; k3 < 4; k3++) src += BW[k3] * P[clamp(i - 1 + k3, 0, TOR_N - 1)].src(av);
        const dv = (src - av) * (c === 0 ? -1 : 1);
        if (Math.abs(dv) < 1e-3) return false;
        out[0] = px * dv; out[1] = py * dv; return true;
      });
      ran = true;
    }
  }

  // 2. Membres (bras, cuisses) : le même remappage en travers de chaque segment, vers son axe.
  const lm = snap.lm;
  const limbOp = (l: number, seg: number, amt: number, taper: (s: number) => number): void => {
    const ks = LIMB_SEG[LIMBS[l]];
    const P0 = lm[2 * ks[seg]], P1 = lm[2 * ks[seg] + 1], Q0 = lm[2 * ks[seg + 1]], Q1 = lm[2 * ks[seg + 1] + 1];
    if (!Number.isFinite(P0 + P1 + Q0 + Q1)) return;
    const len = Math.hypot(Q0 - P0, Q1 - P1);
    // PE : rien sous 6 V ; ici en douceur entre 6 et 12 V (raccourci par la perspective).
    amt *= ramp(len, 6, 12);
    if (!amt) return;
    const dx = (Q0 - P0) / len, dy = (Q1 - P1) / len, nx = dy, ny = -dx;
    const base = l * LIMB_SAMPLES + seg * LIMB_N;
    const EA = new Float64Array(LIMB_N), EB = new Float64Array(LIMB_N), MA = new Float64Array(LIMB_N), MB = new Float64Array(LIMB_N);
    let reach = 0, maxD = 0;
    for (let j = 0; j < LIMB_N; j++) {
      EA[j] = snap.limb.a[base + j]; EB[j] = snap.limb.b[base + j];
      MA[j] = snap.limb.ma[base + j]; MB[j] = snap.limb.mb[base + j];
      if (p > 0) {
        const fs = j / (LIMB_N - 1), cx = P0 + (Q0 - P0) * fs, cy = P1 + (Q1 - P1) * fs;
        MA[j] = spreadMargin(MA[j], EA[j], EA[j], spread, cx, cy, nx, ny, W, H, lines);
        MB[j] = spreadMargin(MB[j], EB[j], EB[j], spread, cx, cy, -nx, -ny, W, H, lines);
      }
      reach = Math.max(reach, MA[j], MB[j]);
      maxD = Math.max(maxD, Math.abs(amt) * Math.max(EA[j], EB[j]));
    }
    if (!reach || maxD < 0.05) return;
    const ext = 0.12 * len;
    const x0 = Math.min(P0, Q0) - reach - ext, x1 = Math.max(P0, Q0) + reach + ext, y0 = Math.min(P1, Q1) - reach - ext, y1 = Math.max(P1, Q1) + reach + ext;
    field.apply(x0, y0, x1, y1, maxD * 1.2, (qx, qy, out) => {
      const rx = qx - P0, ry = qy - P1, sl = (rx * dx + ry * dy) / len, vv = rx * nx + ry * ny;
      const w = taper(sl);
      if (!w) return false;
      const fj = clamp(sl, 0, 1) * (LIMB_N - 1), j = Math.min(LIMB_N - 2, Math.floor(fj)), f = fj - j;
      const pos = vv >= 0, E = pos ? EA : EB, M = pos ? MA : MB, av = Math.abs(vv);
      bsplineW(f);
      let src = 0;
      for (let k3 = 0; k3 < 4; k3++) {
        const k = clamp(j - 1 + k3, 0, LIMB_N - 1), e = E[k];
        src += BW[k3] * (e > 0 ? sliceSrcFree(e, M[k], -amt * w * e, av, cap) : av);
      }
      const dv = (src - av) * (pos ? 1 : -1);
      if (Math.abs(dv) < 1e-3) return false;
      out[0] = nx * dv; out[1] = ny * dv; return true;
    });
    ran = true;
  };
  // Les articulations s'effacent : coude, genou et épaule gardent leur forme.
  const mid = (sl: number): number => ramp(sl, -0.1, 0.22) * (1 - ramp(sl, 0.8, 1.08));
  if (body.arms) {
    for (const l of [0, 1]) { limbOp(l, 0, sv("arms", 0.15, 0.1), mid); limbOp(l, 1, sv("arms", 0.11, 0.08), mid); }
  }
  if (body.thighs) {
    // Corps coupé à la poitrine (hanches hors cadre) : pas de cuisses.
    const kp = 1 - clamp(snap.views.partial, 0, 1);
    for (const l of [2, 3]) {
      limbOp(l, 0, sv("thighs", 0.11, 0.07) * kp, (sl) => ramp(sl, 0.05, 0.3) * (1 - ramp(sl, 0.82, 1.08)));
      limbOp(l, 1, sv("thighs", 0.05, 0.04) * kp, mid);
    }
  }

  // 3. Poitrine : de face une échelle radiale douce de chaque côté de la poitrine ; de côté, au
  //    devant seulement. Jamais de dos (× (1 − b)).
  const at = (t: number): [number, number] => [Sm[0] + ax * t * T, Sm[1] + ay * t * T];
  const torE = (c: number, t: number): number => {
    const e = tor.e[c * TOR_N + clamp(Math.round((t - TOR_T0) / TOR_DT), 0, TOR_N - 1)];
    return mix(0.5 * sw, e, ramp(e, 0, 2));
  };
  if (body.breasts) {
    for (const sd of [-1, 1]) {
      const ws = s * fF(sd) * (1 - b);
      if (!ws) continue;
      const ef = torE(sd < 0 ? 0 : 1, 0.3), cs = at(0.32);
      field.scale([cs[0] + px * sd * 0.55 * ef, cs[1] + py * sd * 0.55 * ef], 0.5 * ef, sv("breasts", 0.11, 0.08) * ws);
      ran = true;
    }
    const wf = (1 - s) * (1 - b);
    if (wf) {
      for (const sd of [-1, 1]) {
        const e = torE(sd < 0 ? 0 : 1, 0.3), c = at(0.33);
        field.scale([c[0] + px * sd * 0.5 * e, c[1] + py * sd * 0.5 * e], 0.58 * e, sv("breasts", 0.32, 0.16) * wf);
      }
      ran = true;
    }
  }
  // 4. Ventre de face : le ventre s'aplatit (radial, doux).
  if (body.belly) {
    const wf = (1 - s) * (1 - b);
    if (wf) {
      const eb2 = Math.min(torE(0, 0.85), torE(1, 0.85));
      field.scale(at(0.84), 0.75 * eb2, -sv("belly", 0.11, 0.08) * wf);
      ran = true;
    }
  }
  // 5. Tête : mise à l'échelle vers le menton, le cou reste attaché (échelle pure, en dernier).
  const head = snap.head;
  if (body.head && head && head.r > 0) {
    const hc = head.c, hr = head.r, pv = head.p;
    const ha = sv("head", 0.09, 0.06), R = 1.55 * hr;
    if (ha) {
      field.apply(hc[0] - R, hc[1] - R, hc[0] + R, hc[1] + R, Math.abs(ha) * R * 1.2, (qx, qy, out) => {
        const w = falloff(Math.hypot(qx - hc[0], qy - hc[1]) / R);
        if (!w) return false;
        out[0] = (qx - pv[0]) * ha * w; out[1] = (qy - pv[1]) * ha * w; return true;
      });
      ran = true;
    }
  }
  return ran;
}
