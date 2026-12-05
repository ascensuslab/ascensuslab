// Retouch (fx) — mesure d'un échantillon du corps : portage TS de detectBody.build de
// l'éditeur photo (PE L1571-1919), ligne à ligne, dans l'espace V (grand côté 1280 =
// DET_RES de PE : ses constantes en pixels se portent telles quelles). Les masques
// (720 px en vidéo) sont lus en V par x·aw/W (règle « ×1280/720 » de la spec).
// Changements de la spec §6.4 (rien d'autre) :
//   - buste seul : épaules vues mais une hanche non → hanche prédite (raw0), « partial » ;
//   - vues en SCORES continus (swRaw/T, dos, sens du regard) : l'hystérésis est temporelle ;
//   - jambes : test PE de legsBand par côté (validité), plus « pieds hors cadre » ;
//   - bras contre le torse : les DEUX tuples (libre et bras, kA de PE), choisis plus tard
//     avec hystérésis ; tw / th en extrema doux (soft-argmin / soft-argmax) ;
//   - pas de recadrage ni de nouvel essai à confiance basse (le suivi VIDEO les remplace) :
//     une image ratée devient un trou ; crochet `retry` réservé (phase 2) ;
//   - les lignes du fond s'appliquent aux marges APRÈS le lissage (temporal.ts), une fois
//     les lignes du plan connues.
// Pur : aucun DOM. Les coordonnées de sortie sont en V.

import { LIMBS, LIMB_N, LIMB_SAMPLES, POSE, POSE_N, TOR_DT, TOR_N, TOR_T0, type Vec2 } from "../types";
import {
  clamp, gatePerson, guidedFilter, keepTorsoBlob, maskAt, profFillGaps, profMedian5, profRunMin, profSmooth1, ramp, refineMaskRGB, resampleMask,
  type NormLm,
} from "./masks-cpu";

/** Bornes représentables des positions (canaux i16 : 640 ± 32767·0.05), marge comprise. */
export const POS_MIN = -990;
export const POS_MAX = 2270;

/* ─────────────── Cinématique (chaque échantillon) ─────────────── */

export interface Kinematics {
  /** PE construirait un instantané (épaules, hanches vues ou prédites, T ≥ 0.04·dL). */
  valid: boolean;
  /** Présence de la pose : 1 dès que Pose Landmarker en rend une (il filtre déjà sous 0.5). */
  presence: number;
  /** Visibilité minimale des épaules (0 hors cadre). */
  shVis: number;
  /** Visibilité minimale des hanches dans le cadre (0 si hors cadre). */
  hipVis: number;
  partial: boolean;
  S: Vec2;
  Hc: Vec2;
  T: number;
  sw: number;
  swRaw: number;
  angle: number;
  /** swRaw/T (vue de côté sous 0.45). */
  side: number;
  /** Score « de dos » (négatif = de dos). */
  back: number;
  /** Sens du regard le long de p : +1, −1, 0 inconnu. */
  facing: number;
  /** Test PE de jambe debout par côté (1/0). */
  legL: number;
  legR: number;
  /** Score « pieds hors cadre » : y de la cheville / H des jambes valides (2 si invisible), NaN sans jambe. */
  openScore: number;
  /** Repères en V (positions brutes, même prédites) et visibilités (× dans le cadre). */
  lm: Float32Array;
  vis: Float32Array;
  /** Présence par repère (score du modèle, 1 sans score) : poids = présence × visibilité. */
  pres: Float32Array;
}

const visOf = (q: NormLm | undefined): number => (q ? (q.visibility == null ? 1 : q.visibility) : 0);
const inFrame = (q: NormLm): boolean => q.x > -0.05 && q.x < 1.05 && q.y > -0.05 && q.y < 1.05;

/** pt() de PE : repère visible (> vis) dans le cadre, en V. */
function ptOf(lm: readonly (NormLm | undefined)[], W: number, H: number, i: number, vis = 0.3): Vec2 | null {
  const q = lm[i];
  return q && (q.visibility == null || q.visibility > vis) && inFrame(q) ? [q.x * W, q.y * H] : null;
}

/** Hanche prédite (raw0 de PE) : gardée si y < 2.5 et x dans [−0.5, 1.5]. */
function raw0Of(lm: readonly (NormLm | undefined)[], W: number, H: number, i: number): Vec2 | null {
  const q = lm[i];
  return q && q.y < 2.5 && q.x > -0.5 && q.x < 1.5 ? [q.x * W, q.y * H] : null;
}

/** Ramène Hc le long de l'axe dans la plage représentable (hanches prédites très bas). */
function fitAxis(S: Vec2, Hc: Vec2): Vec2 {
  let k = 1;
  const dx = Hc[0] - S[0], dy = Hc[1] - S[1];
  const lim = (s: number, d: number): number => (d > 0 ? (POS_MAX - s) / d : d < 0 ? (POS_MIN - s) / d : Infinity);
  k = Math.min(k, lim(S[0], dx), lim(S[1], dy));
  k = Math.max(0, k);
  return k < 1 ? [S[0] + dx * k, S[1] + dy * k] : Hc;
}

/** Cinématique d'un échantillon (repères normalisés de Pose Landmarker), en V. */
export function measureKinematics(lm: readonly (NormLm | undefined)[], W: number, H: number): Kinematics {
  const dL = Math.max(W, H);
  const lmV = new Float32Array(2 * POSE_N), vis = new Float32Array(POSE_N), pres = new Float32Array(POSE_N);
  for (let i = 0; i < POSE_N; i++) {
    const q = lm[i];
    if (!q) continue;
    lmV[2 * i] = clamp(q.x * W, POS_MIN, POS_MAX); lmV[2 * i + 1] = clamp(q.y * H, POS_MIN, POS_MAX);
    vis[i] = inFrame(q) ? clamp(visOf(q), 0, 1) : 0;
    pres[i] = q.presence == null ? 1 : clamp(q.presence, 0, 1);
  }
  const k: Kinematics = {
    valid: false, presence: lm.length ? 1 : 0, shVis: Math.min(vis[POSE.shL], vis[POSE.shR]),
    hipVis: Math.min(vis[POSE.hpL], vis[POSE.hpR]), partial: false,
    S: [0, 0], Hc: [0, 0], T: 0, sw: 0, swRaw: 0, angle: 0, side: NaN, back: NaN, facing: 0, legL: 0, legR: 0, openScore: NaN,
    lm: lmV, vis, pres,
  };
  const pt = (i: number, v = 0.3): Vec2 | null => ptOf(lm, W, H, i, v);
  const shL = pt(POSE.shL), shR = pt(POSE.shR);
  let hpL = pt(POSE.hpL), hpR = pt(POSE.hpR);
  // Buste seul : les hanches hors du cadre — leur place prédite donne encore l'axe du torse.
  if (shL && shR && (!hpL || !hpR)) { hpL = hpL || raw0Of(lm, W, H, POSE.hpL); hpR = hpR || raw0Of(lm, W, H, POSE.hpR); k.partial = true; }
  if (!shL || !shR || !hpL || !hpR) return k;
  const S: Vec2 = [(shL[0] + shR[0]) / 2, (shL[1] + shR[1]) / 2];
  const Hc = fitAxis(S, [(hpL[0] + hpR[0]) / 2, (hpL[1] + hpR[1]) / 2]);
  const T = Math.hypot(Hc[0] - S[0], Hc[1] - S[1]);
  if (T < 0.04 * dL) return k;
  const a: Vec2 = [(Hc[0] - S[0]) / T, (Hc[1] - S[1]) / T], p: Vec2 = [a[1], -a[0]];
  const dot = (u: Vec2, v2: Vec2): number => u[0] * v2[0] + u[1] * v2[1];
  const swRaw = Math.hypot(shL[0] - shR[0], shL[1] - shR[1]), sw = Math.max(swRaw, 0.45 * T);
  k.valid = true; k.S = S; k.Hc = Hc; k.T = T; k.sw = sw; k.swRaw = swRaw; k.angle = Math.atan2(Hc[1] - S[1], Hc[0] - S[0]);
  // Vue de côté : swRaw/T (PE). Buste seul, T vient de hanches PRÉDITES (souvent très bas sur un selfie
  // en gros plan) et swRaw/T y crie « de côté » à tort ; on y lit plutôt la profondeur des épaules
  // (z de Pose Landmarker, même échelle que x) : cos de l'angle des épaules avec le plan de l'image,
  // × 0.9 pour garder les seuils de PE (côté sous 0.45 ⇔ épaules tournées de plus de 60°). Mélange
  // continu selon la visibilité des hanches.
  k.side = swRaw / T;
  const qL = lm[POSE.shL], qR = lm[POSE.shR];
  if (qL && qR && Number.isFinite(qL.z) && Number.isFinite(qR.z)) {
    const along = Math.abs(dot([shL[0] - shR[0], shL[1] - shR[1]], p)), dz = Math.abs((qL.z! - qR.z!) * W);
    const cos3 = along / Math.max(1e-6, Math.hypot(along, dz));
    const pw = 1 - ramp(k.hipVis, 0.3, 0.5);
    k.side = k.side + (0.9 * cos3 - k.side) * pw;
  }
  // Dos : l'épaule gauche à gauche de l'image ; de côté, les hanches comptent aussi (en douceur).
  const sideW = 1 - ramp(k.side, 0.45, 0.55);
  k.back = dot([shL[0] - shR[0], shL[1] - shR[1]], p) / T + sideW * dot([hpL[0] - hpR[0], hpL[1] - hpR[1]], p) / T;
  // Sens du regard (PE) : nez − oreille le long de p, sinon pointe − talon.
  const nose = pt(POSE.nose, 0.4), earM = pt(POSE.earL, 0.2) || pt(POSE.earR, 0.2);
  if (nose) k.facing = dot([nose[0] - (earM ? earM[0] : S[0]), nose[1] - (earM ? earM[1] : S[1])], p) >= 0 ? 1 : -1;
  else {
    const toe = pt(POSE.toeL, 0.2) || pt(POSE.toeR, 0.2), heel = pt(POSE.heelL, 0.2) || pt(POSE.heelR, 0.2);
    k.facing = toe && heel ? (dot([toe[0] - heel[0], toe[1] - heel[1]], p) >= 0 ? 1 : -1) : 0;
  }
  // Jambes debout, par côté (PE legsBand) ; pieds hors cadre.
  let open = NaN;
  const sides: [number, number, number, "legL" | "legR"][] = [[POSE.hpL, POSE.knL, POSE.anL, "legL"], [POSE.hpR, POSE.knR, POSE.anR, "legR"]];
  for (const [h, kn, an, key] of sides) {
    const hp = pt(h) || Hc, kq = pt(kn), aq = pt(an);
    if (!kq) continue;
    const th = Math.hypot(kq[0] - hp[0], kq[1] - hp[1]);
    if (!(th > 0) || kq[1] - hp[1] < 0.75 * th || kq[1] > H * 0.96) continue;
    if (aq && aq[1] < H * 1.02) {
      const sh = Math.hypot(aq[0] - kq[0], aq[1] - kq[1]);
      if (aq[1] - hp[1] > 0.82 * (th + sh) && aq[1] - kq[1] > 0.7 * sh) { k[key] = 1; open = Math.max(Number.isFinite(open) ? open : -Infinity, aq[1] / H); }
    } else { k[key] = 1; open = Math.max(Number.isFinite(open) ? open : -Infinity, aq ? aq[1] / H : 2); }
  }
  k.openScore = open;
  return k;
}

/* ─────────────── Silhouette et forme (échantillons de forme) ─────────────── */

/** Un tuple de tranche (PE put(e, g, o, a, m)), en V. */
export interface TorsoProfile { e: Float32Array; g: Float32Array; o: Float32Array; a: Float32Array; m: Float32Array }

export interface Shape {
  /** Tuple « libre » (sans bras contre le torse), profils nettoyés comme PE. */
  free: TorsoProfile;
  /** Tuple de PE (bras contre le torse là où il est trouvé), profils nettoyés. */
  arm: TorsoProfile;
  /** 1 = bras trouvé contre cette tranche (côté·TOR_N + i). */
  armHas: Uint8Array;
  limb: { a: Float32Array; b: Float32Array; ma: Float32Array; mb: Float32Array };
  head: { c: Vec2; r: number; p: Vec2 } | null;
  top: number;
  bot: number;
  tw: number;
  th: number;
}

export interface SegMasks {
  w: number;
  h: number;
  /** 1 − fond. */
  person: Float32Array;
  /** Cheveux (classe 1), ou null. */
  hair: Float32Array | null;
}

export interface ShapeInput {
  /** Repères normalisés de la pose. */
  lm: readonly (NormLm | undefined)[];
  kin: Kinematics;
  /** Espace V. */
  W: number;
  H: number;
  /** Image d'analyse : RGBA aw×ah (même cadrage que la vidéo affichée). */
  pixels: ArrayLike<number>;
  aw: number;
  ah: number;
  seg: SegMasks | null;
  /** Masque du modèle de pose (raw de PE), ou null. */
  poseMask: { w: number; h: number; data: Float32Array } | null;
}

export interface ShapeResult {
  shape: Shape;
  /** Silhouette nette (aw×ah) et cheveux (aw×ah), pour les lignes du fond. */
  M: Float32Array;
  hair: Float32Array | null;
}

const LIMB_IDX: Record<(typeof LIMBS)[number], readonly [number, number, number]> = {
  armL: [POSE.shL, POSE.elL, POSE.wrL], armR: [POSE.shR, POSE.elR, POSE.wrR], legL: [POSE.hpL, POSE.knL, POSE.anL], legR: [POSE.hpR, POSE.knR, POSE.anR],
};

/** Silhouette nette de PE (segmenteur ⨯ masque de pose, filtre guidé couleur, blob du torse) et cheveux. */
export function silhouette(inp: ShapeInput): { M: Float32Array; M0: Float32Array; hair: Float32Array | null } | null {
  const { aw: w, ah: h, seg, poseMask, pixels, lm } = inp;
  if (!seg && !poseMask) return null;
  const dLm = Math.max(w, h);
  const raw = poseMask ? resampleMask(poseMask.data, poseMask.w, poseMask.h, w, h) : null;
  let M: Float32Array;
  if (seg) {
    let mc = resampleMask(seg.person, seg.w, seg.h, w, h);
    if (raw) mc = gatePerson(mc, raw, w, h, 0.025 * dLm);
    M = keepTorsoBlob(refineMaskRGB(mc, pixels, w, h, Math.max(4, Math.round(12 * dLm / 1536)), 1e-4, 2), w, h, lm);
  } else {
    const gray = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) gray[i] = (0.299 * pixels[i * 4] + 0.587 * pixels[i * 4 + 1] + 0.114 * pixels[i * 4 + 2]) / 255;
    M = guidedFilter(gray, raw!, w, h, Math.max(2, Math.round(dLm / 230)), 6e-4);
  }
  // Les cheveux longs à côté du corps ne sont pas son contour.
  let hair: Float32Array | null = null, M0 = M;
  if (seg && seg.hair) {
    hair = resampleMask(seg.hair, seg.w, seg.h, w, h);
    M0 = M.slice();
    for (let i = 0; i < w * h; i++) M[i] *= 1 - ramp(hair[i], 0.45, 0.75);
  }
  return { M, M0, hair };
}

/** Forme d'un échantillon (PE build, sans les lignes) ; null si le torse ne se mesure pas. */
export function measureShape(inp: ShapeInput, sil = silhouette(inp)): ShapeResult | null {
  const kin = inp.kin;
  if (!kin.valid || !sil) return null;
  const { W, H, aw: w, ah: h } = inp;
  const kx = w / W, ky = h / H;
  const { M, M0 } = sil;
  // Grand côté de l'espace V (= 1280 = DET_RES de PE) : les pas de PE s'y expriment tels quels.
  const dL = Math.max(W, H);
  const mAt = (x: number, y: number): number => maskAt(M, w, h, x * kx, y * ky);
  const pt = (i: number, vis = 0.3): Vec2 | null => ptOf(inp.lm, W, H, i, vis);
  const S = kin.S, Hc = kin.Hc, T = kin.T, sw = kin.sw;
  const a: Vec2 = [(Hc[0] - S[0]) / T, (Hc[1] - S[1]) / T], p: Vec2 = [a[1], -a[0]];

  // Bras : capsules épaule → coude → poignet, rayon mesuré sur le masque.
  const walkOut = (P0: Vec2, dir: Vec2, maxD: number, step: number): number => {
    for (let d0 = 0; d0 <= maxD; d0 += step) { const v0 = mAt(P0[0] + dir[0] * d0, P0[1] + dir[1] * d0); if (v0 < 0.5) return d0; }
    return maxD;
  };
  const arms: { segs: [Vec2, Vec2][]; r: number }[] = [];
  for (const kk of [[POSE.shL, POSE.elL, POSE.wrL, POSE.idxL], [POSE.shR, POSE.elR, POSE.wrR, POSE.idxR]]) {
    const s0 = pt(kk[0]), e0 = pt(kk[1]), w0 = pt(kk[2]), hand = pt(kk[3], 0.2);
    if (!s0 || !e0) continue;
    const len = Math.hypot(e0[0] - s0[0], e0[1] - s0[1]);
    if (len < 4) continue;
    const dd: Vec2 = [(e0[0] - s0[0]) / len, (e0[1] - s0[1]) / len], nn: Vec2 = [dd[1], -dd[0]], mid: Vec2 = [(s0[0] + e0[0]) / 2, (s0[1] + e0[1]) / 2];
    // Demi-largeur = la marche la plus courte : côté torse, un bras posé contre lui ne « sort » jamais.
    const r = clamp(Math.min(walkOut(mid, nn, 0.4 * len, dL / 1500), walkOut(mid, [-nn[0], -nn[1]], 0.4 * len, dL / 1500)), 0.03 * T, 0.14 * T);
    const segs: [Vec2, Vec2][] = [[s0, e0]];
    if (w0) { segs.push([e0, w0]); segs.push([w0, hand || [w0[0] + (w0[0] - e0[0]) * 0.35, w0[1] + (w0[1] - e0[1]) * 0.35]]); }
    arms.push({ segs, r });
  }
  const segDist = (q: Vec2, A: Vec2, B: Vec2): number => {
    const vx = B[0] - A[0], vy = B[1] - A[1], l2 = vx * vx + vy * vy, t = l2 ? clamp(((q[0] - A[0]) * vx + (q[1] - A[1]) * vy) / l2, 0, 1) : 0;
    return Math.hypot(q[0] - A[0] - vx * t, q[1] - A[1] - vy * t);
  };
  const inArm = (q: Vec2): boolean => {
    for (const arm of arms) for (const sg of arm.segs) if (segDist(q, sg[0], sg[1]) < arm.r * 1.2) return true;
    return false;
  };

  // Tranches du torse : les deux tuples (libre / bras), sans les lignes du fond.
  const step = dL / 1000;
  const N2 = 2 * TOR_N;
  const F = { e: new Float64Array(N2), g: new Float64Array(N2), o: new Float64Array(N2), a: new Float64Array(N2), m: new Float64Array(N2) };
  const A = { e: new Float64Array(N2), g: new Float64Array(N2), o: new Float64Array(N2), a: new Float64Array(N2), m: new Float64Array(N2) };
  const armHas = new Uint8Array(N2);
  for (let i = 0; i < TOR_N; i++) {
    const t = TOR_T0 + i * TOR_DT, C: Vec2 = [S[0] + a[0] * t * T, S[1] + a[1] * t * T];
    const R = 2.6 * sw + 0.4 * T, K = Math.ceil(R / step), vals = new Float32Array(2 * K + 1);
    for (let k = -K; k <= K; k++) vals[k + K] = mAt(C[0] + p[0] * k * step, C[1] + p[1] * k * step);
    let k0: number | null = null;
    for (let q = 0; q <= Math.ceil(0.35 * sw / step) && k0 == null; q++) { if (vals[K + q] >= 0.5) k0 = q; else if (vals[K - q] >= 0.5) k0 = -q; }
    for (const sd of [-1, 1]) {
      const at = (sd < 0 ? 0 : 1) * TOR_N + i;
      const putF = (e: number, g: number, o: number, aa: number, m: number): void => { F.e[at] = e; F.g[at] = g; F.o[at] = o; F.a[at] = aa; F.m[at] = m; };
      const putA = (e: number, g: number, o: number, aa: number, m: number): void => { A.e[at] = e; A.g[at] = g; A.o[at] = o; A.a[at] = aa; A.m[at] = m; };
      if (k0 == null) { putF(0, 0, 0, 0, 0); putA(0, 0, 0, 0, 0); continue; }
      let kk = k0, kA: number | null = null;
      while (Math.abs(kk + sd) <= K && vals[kk + sd + K] >= 0.5) {
        kk += sd;
        if (kA == null && t > 0.12 && inArm([C[0] + p[0] * kk * step, C[1] + p[1] * kk * step])) kA = kk;
      }
      const border = Math.abs(kk + sd) > K || vals[kk + sd + K] < 0;
      const vin = vals[kk + K], vout = Math.abs(kk + sd) <= K ? vals[kk + sd + K] : 0;
      const exitD = (Math.abs(kk) + (vin - 0.5) / Math.max(1e-3, vin - Math.max(0, vout))) * step;
      // Coupée par le cadre : rien ne bouge de ce côté.
      if (border) { putF(exitD, 0, 0, 0, exitD); putA(exitD, 0, 0, 0, exitD); continue; }
      const minStrip = 0.08 * T;
      let kb = kk + sd;
      while (Math.abs(kb) <= K && vals[kb + K] >= 0) kb += sd;
      const borderD = Math.abs(kb) * step - 1;
      const nextPerson = (kFrom: number): number | null => {
        let kq = kFrom;
        while (Math.abs(kq) <= K && vals[kq + K] >= 0 && vals[kq + K] < 0.5) kq += sd;
        return Math.abs(kq) <= K && vals[kq + K] >= 0.5 ? kq : null;
      };
      const endOf = (kFrom: number): number => { let kq = kFrom; while (Math.abs(kq + sd) <= K && vals[kq + sd + K] >= 0.5) kq += sd; return kq; };
      /** Fin du tuple PE à partir de (e, g, o, aa) : marge m (cadre et personne suivante). */
      const finish = (e: number, g: number, o: number, aa: number, put: typeof putF): void => {
        const maxMe = Math.max(0.9 * e, 0.2 * T);
        let m: number;
        const kn = nextPerson(kk + sd);
        if (!aa && kn != null && Math.abs(kn) * step - exitD < minStrip) {
          // Quelque chose contre le corps (main sur la hanche, bras, cheveux, sac…) : il bouge AVEC
          // le bord — une bande fine de fond n'est jamais étirée.
          const ke = endOf(kn);
          g = Math.abs(kn) * step; o = Math.abs(ke) * step; aa = clamp(1.4 - (g - exitD) / minStrip, 0, 1);
          if (o - g > 0.6 * T) o = g + 0.6 * T;
        }
        if (aa) {
          const kn2 = nextPerson(Math.round(o / step) * sd + sd);
          const room = Math.max(0.12 * T, 0.5 * (o - e));
          m = o + (kn2 != null ? Math.min(0.8 * (Math.abs(kn2) * step - o), room) : room);
        } else m = kn != null ? exitD + Math.min(0.85 * (Math.abs(kn) * step - exitD), maxMe) : exitD + maxMe;
        m = Math.min(m, borderD);
        put(e, g, o, aa, m);
      };
      // Tuple libre : le bord est la sortie de la silhouette.
      finish(exitD, 0, 0, 0, putF);
      // Bras contre le torse (partie extérieure seulement — des bras croisés devant ne comptent pas).
      if (kA != null && Math.abs(kA) * step > 0.28 * sw && Math.abs(kA) > 0.5 * Math.abs(kk)) {
        armHas[at] = 1;
        const e = Math.abs(kA) * step;
        finish(e, e, exitD, 1, putA);
      } else {
        A.e[at] = F.e[at]; A.g[at] = F.g[at]; A.o[at] = F.o[at]; A.a[at] = F.a[at]; A.m[at] = F.m[at];
      }
    }
  }
  // Profils lissés ; tranches inconnues comblées par leurs voisines (PE), pour chaque tuple.
  const clean = (P: typeof F): boolean => {
    for (let c = 0; c < 2; c++) {
      const e = Array.from(P.e.subarray(c * TOR_N, (c + 1) * TOR_N));
      for (let j0 = 0; j0 < TOR_N; j0++) if (e[j0] > 1.15 * sw) e[j0] = 0;
      if (!profFillGaps(e)) return false;
      // Tendance robuste (médiane large) : les tranches loin d'elle sont recomblées par leurs voisines.
      const tr = e.slice();
      for (let r0 = 0; r0 < 2; r0++) profMedian5(tr);
      for (let j1 = 0; j1 < TOR_N; j1++) if (e[j1] > 1.3 * tr[j1] || e[j1] < 0.65 * tr[j1]) e[j1] = 0;
      if (!profFillGaps(e)) return false;
      profMedian5(e); profSmooth1(e, 1.5);
      const mm = Array.from(P.m.subarray(c * TOR_N, (c + 1) * TOR_N));
      for (let j = 0; j < TOR_N; j++) if (!(mm[j] > 0)) mm[j] = e[j];
      profRunMin(mm, 1); profSmooth1(mm, 2);
      const aa = Array.from(P.a.subarray(c * TOR_N, (c + 1) * TOR_N));
      profSmooth1(aa, 2);
      for (let j2 = 0; j2 < TOR_N; j2++) {
        if (mm[j2] < e[j2]) mm[j2] = e[j2];
        if (P.o[c * TOR_N + j2] < e[j2]) aa[j2] = 0;
        P.e[c * TOR_N + j2] = e[j2]; P.m[c * TOR_N + j2] = mm[j2]; P.a[c * TOR_N + j2] = aa[j2];
      }
    }
    return true;
  };
  if (!clean(F) || !clean(A)) return null;
  const f32 = (P: typeof F): TorsoProfile => ({ e: Float32Array.from(P.e), g: Float32Array.from(P.g), o: Float32Array.from(P.o), a: Float32Array.from(P.a), m: Float32Array.from(P.m) });
  const free = f32(F), arm = f32(A);

  // Taille et hanches : extrema DOUX du profil de largeur (continus quand deux tranches se valent).
  const widthAt = (j: number): number => arm.e[j] + arm.e[TOR_N + j];
  const soft = (t0: number, t1: number, minimum: boolean, def: number): number => {
    let ext = minimum ? Infinity : -Infinity;
    const js: number[] = [];
    for (let j = 0; j < TOR_N; j++) { const tt = TOR_T0 + j * TOR_DT; if (tt >= t0 - 1e-9 && tt <= t1 + 1e-9) { js.push(j); const v = widthAt(j); ext = minimum ? Math.min(ext, v) : Math.max(ext, v); } }
    if (!js.length || !(ext > 0)) return def;
    let s = 0, ws = 0;
    for (const j of js) {
      const v = widthAt(j), wgt = Math.exp(-(minimum ? v - ext : ext - v) / (0.03 * ext));
      s += (TOR_T0 + j * TOR_DT) * wgt; ws += wgt;
    }
    return ws > 0 ? s / ws : def;
  };
  const tw = soft(0.55, 0.85, true, 0.66), th = soft(0.95, 1.35, false, 1.12);

  // Membres : largeurs des deux côtés de chaque segment, marges dans le fond (sans les lignes).
  const limb = { a: new Float32Array(4 * LIMB_SAMPLES), b: new Float32Array(4 * LIMB_SAMPLES), ma: new Float32Array(4 * LIMB_SAMPLES), mb: new Float32Array(4 * LIMB_SAMPLES) };
  // Genou sous le cadre (miroir coupé à mi-cuisse) : sa place prédite donne encore la direction.
  const kneeOut = (i: number): Vec2 | null => {
    const q = inp.lm[i], hq = inp.lm[i - 2];
    return q && hq && hq.y < 1 && q.y >= 1 && q.y < 2 && q.x > -0.2 && q.x < 1.2 ? [q.x * W, q.y * H] : null;
  };
  LIMBS.forEach((name, l) => {
    const ks = LIMB_IDX[name];
    for (let sgi = 0; sgi < 2; sgi++) {
      const P0 = pt(ks[sgi]);
      let Q0 = pt(ks[sgi + 1]);
      if (!Q0 && sgi === 0 && name.startsWith("leg") && P0) Q0 = kneeOut(ks[1]);
      const len = P0 && Q0 ? Math.hypot(Q0[0] - P0[0], Q0[1] - P0[1]) : 0;
      for (let j = 0; j < LIMB_N; j++) {
        const at = l * LIMB_SAMPLES + sgi * LIMB_N + j;
        if (len < 6 || !P0 || !Q0) continue;
        const s = j / (LIMB_N - 1), d: Vec2 = [(Q0[0] - P0[0]) / len, (Q0[1] - P0[1]) / len], nn: Vec2 = [d[1], -d[0]];
        const A0: Vec2 = [P0[0] + (Q0[0] - P0[0]) * s, P0[1] + (Q0[1] - P0[1]) * s], maxW = (name.startsWith("arm") ? 0.4 : 0.48) * len, st = dL / 1500;
        for (const sd of [1, -1]) {
          const dir: Vec2 = [nn[0] * sd, nn[1] * sd];
          let e = 0, m = 0;
          if (mAt(A0[0], A0[1]) >= 0.5) {
            let d0 = 0;
            while (d0 <= maxW && mAt(A0[0] + dir[0] * d0, A0[1] + dir[1] * d0) >= 0.5) d0 += st;
            if (d0 <= maxW && mAt(A0[0] + dir[0] * d0, A0[1] + dir[1] * d0) >= 0) {
              e = d0;
              const mx = Math.max(0.8 * e, 0.1 * len);
              let d1 = d0;
              while (d1 <= e + mx && mAt(A0[0] + dir[0] * d1, A0[1] + dir[1] * d1) >= 0 && mAt(A0[0] + dir[0] * d1, A0[1] + dir[1] * d1) < 0.5) d1 += st;
              const stop = mAt(A0[0] + dir[0] * d1, A0[1] + dir[1] * d1);
              m = stop >= 0.5 ? e + 0.8 * (d1 - e) : stop < 0 ? d1 - 1 : e + mx;
              if (m <= e + 1) { e = 0; m = 0; }
            }
          }
          if (sd > 0) { limb.a[at] = e; limb.ma[at] = m; } else { limb.b[at] = e; limb.mb[at] = m; }
        }
      }
    }
  });

  // Tête : centre, taille mesurée sur le masque AVEC les cheveux (de dos, la tête est surtout des cheveux), pivot près du menton.
  let head: Shape["head"] = null;
  (() => {
    const ears = [pt(POSE.earL, 0.2), pt(POSE.earR, 0.2)].filter(Boolean) as Vec2[], eyes = [pt(2, 0.3), pt(5, 0.3)].filter(Boolean) as Vec2[], nose = pt(POSE.nose, 0.3);
    const pts2 = ears.length === 2 ? ears : eyes.concat(nose ? [nose] : []);
    if (!pts2.length) return;
    const c: Vec2 = [pts2.reduce((s2, q2) => s2 + q2[0], 0) / pts2.length, pts2.reduce((s2, q2) => s2 + q2[1], 0) / pts2.length];
    const cx0 = clamp(Math.round(c[0] * kx), 0, w - 1), cy0 = clamp(Math.round(c[1] * ky), 0, h - 1);
    if (M0[cy0 * w + cx0] < 0.5) return;
    const up: Vec2 = [-a[0], -a[1]];
    const walk0 = (dir: Vec2, maxD: number): number => {
      for (let d0 = 0, st0 = dL / 1500; d0 <= maxD; d0 += st0) {
        const X = Math.round((c[0] + dir[0] * d0) * kx), Y = Math.round((c[1] + dir[1] * d0) * ky);
        if (X < 0 || Y < 0 || X >= w || Y >= h || M0[Y * w + X] < 0.5) return d0;
      }
      return maxD;
    };
    const rTop = walk0(up, 0.9 * T), rL = Math.min(walk0([-p[0], -p[1]], 0.7 * T), 1.3 * rTop + 1), rR = Math.min(walk0(p, 0.7 * T), 1.3 * rTop + 1);
    const r = clamp(Math.max(rTop, (rL + rR) / 2) * 1.05, 0.06 * T, 0.7 * T);
    // Menton : sous la bouche de 1.2 × la distance nez → bouche, sinon depuis la taille de la tête.
    const mL = pt(9, 0.3), mR = pt(10, 0.3);
    let chin: Vec2 = [c[0] + a[0] * 0.85 * r, c[1] + a[1] * 0.85 * r];
    if (mL && mR && nose) {
      const mo: Vec2 = [(mL[0] + mR[0]) / 2, (mL[1] + mR[1]) / 2], dv: Vec2 = [mo[0] - nose[0], mo[1] - nose[1]];
      if (Math.hypot(dv[0], dv[1]) > 0.01 * r) chin = [mo[0] + 1.2 * dv[0], mo[1] + 1.2 * dv[1]];
    }
    head = { c, r, p: chin };
  })();

  // Étendue verticale de la personne (jambes plus longues : la place est prise hors d'elle).
  let top = h, bot = 0;
  for (let y3 = 0; y3 < h; y3++) {
    let rowHas = false;
    for (let x3 = 0; x3 < w; x3 += 2) if (M[y3 * w + x3] > 0.5) { rowHas = true; break; }
    if (rowHas) { if (y3 < top) top = y3; bot = y3; }
  }
  return {
    shape: { free, arm, armHas, limb, head, top: top / ky, bot: bot / ky, tw, th },
    M: sil.M,
    hair: sil.hair,
  };
}

/** Échantillon complet (cinématique + forme si demandée). `retry` : crochet de la phase 2 (nouvel essai
 *  sur une image ratée) — jamais une confiance plus basse au premier essai (règle PE). */
export interface MeasureOptions {
  shape: boolean;
  retry?: (reason: "no-pose" | "no-shape") => ShapeInput | null;
}
export function measureSample(inp: ShapeInput | null, o: MeasureOptions): { kin: Kinematics | null; shape: ShapeResult | null } {
  let cur = inp;
  if (!cur && o.retry) cur = o.retry("no-pose");
  if (!cur) return { kin: null, shape: null };
  let shape = o.shape && cur.kin.valid ? measureShape(cur) : null;
  if (o.shape && cur.kin.valid && !shape && o.retry) {
    const again = o.retry("no-shape");
    if (again && again.kin.valid) { cur = again; shape = measureShape(again); }
  }
  return { kin: cur.kin, shape };
}
