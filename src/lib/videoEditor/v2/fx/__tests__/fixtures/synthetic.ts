// Retouch (fx) — analyses synthétiques pour les tests de la géométrie (WP3), le script
// des goldens PE (scripts/fx-pe-golden.mjs) et le banc (WP7) : silhouettes de face, de
// côté, de dos, buste seul (partiel, comme les selfies du banc), à genoux, petite
// silhouette lointaine, bras collés au corps ; visage (154 points FACE_IDX).
// Tout est en V (grand côté 1280), construit analytiquement avec les règles de mesure
// de PE (marges m = e + max(0.9e, 0.2T), arrêtées au cadre et aux lignes du fond…).

import {
  FACE_IDX, FACE_LOOPS, LIMBS, LIMB_N, LIMB_SAMPLES, POSE, POSE_N, TOR_DT, TOR_N, TOR_T0, V_LONG,
  type BodySnapshot, type FaceSnapshot, type FxAnalysis, type FxAnalysisLevel, type FxaHeader, type FxaShot, type FxSampleRef, type Vec2,
} from "../../types";

export const SYN_W = 720;
export const SYN_H = 1280;

export type PoseKind = "front" | "side" | "back" | "chestUp" | "kneeling" | "small" | "attached";

/* ─────────────── outils ─────────────── */

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
/** Interpolation linéaire par morceaux dans une table [(t, v)…] (t croissants), bords prolongés. */
function pl(tab: readonly (readonly [number, number])[], t: number): number {
  if (t <= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i++) {
    if (t <= tab[i][0]) { const [t0, v0] = tab[i - 1], [t1, v1] = tab[i]; return v0 + (v1 - v0) * (t - t0) / (t1 - t0); }
  }
  return tab[tab.length - 1][1];
}
function rayExit(cx: number, cy: number, dx: number, dy: number, W: number, H: number): number {
  if (cx < 0 || cy < 0 || cx > W || cy > H) return 0;
  let l = Infinity;
  if (dx > 1e-9) l = Math.min(l, (W - cx) / dx); else if (dx < -1e-9) l = Math.min(l, -cx / dx);
  if (dy > 1e-9) l = Math.min(l, (H - cy) / dy); else if (dy < -1e-9) l = Math.min(l, -cy / dy);
  return l;
}
/** Où une ligne [x à y0, y0, y1, pente] croise le rayon C + dir·dv (PE lineHit). */
function lineHit(ln: readonly number[], cx: number, cy: number, dx: number, dy: number): number | null {
  const sl = ln[3] || 0, den = dx - sl * dy;
  if (Math.abs(den) < 0.3) return null;
  const dv = (ln[0] + sl * (cy - ln[1]) - cx) / den, yy = cy + dy * dv;
  return yy >= ln[1] && yy <= ln[2] ? dv : null;
}

/* ─────────────── profils du torse (demi-largeur, V à l'échelle 1) ─────────────── */
// Plateaux autour de tw = 0.6875 (tranches 0.675 / 0.7) et th = 1.1375 (1.125 / 1.15) : la
// version continue (interpolation) et PE (arrondi à la tranche) lisent la même largeur.

const FRONT_PROFILE: readonly (readonly [number, number])[] = [
  [-0.25, 48], [-0.12, 95], [0, 126], [0.15, 121], [0.3, 116], [0.5, 100], [0.675, 88], [0.7, 88],
  [0.88, 102], [1.0, 118], [1.125, 128], [1.15, 128], [1.3, 122], [1.55, 108],
];
const SIDE_FRONT_PROFILE: readonly (readonly [number, number])[] = [
  [-0.25, 30], [0, 60], [0.3, 95], [0.5, 70], [0.675, 62], [0.7, 62], [0.84, 72], [1.0, 66], [1.125, 64], [1.15, 64], [1.3, 60], [1.55, 55],
];
const SIDE_BACK_PROFILE: readonly (readonly [number, number])[] = [
  [-0.25, 35], [0, 70], [0.3, 72], [0.5, 60], [0.675, 55], [0.7, 55], [0.9, 70], [1.125, 92], [1.15, 92], [1.3, 80], [1.55, 62],
];

/* ─────────────── silhouettes ─────────────── */

export interface BodyOpts {
  W?: number;
  H?: number;
  /** Échelle de la silhouette (1 = corps entier ~1160 V de haut). */
  scale?: number;
  /** Centre horizontal (V). */
  cx?: number;
  /** Décalage vertical (V). */
  dy?: number;
  /** Côté du regard en vue de côté (+1 vers la droite de l'image). */
  facing?: -1 | 1;
  /** Ligne verticale du fond à cette abscisse (V), ou null. */
  lineX?: number | null;
  /** Objet juste à gauche du corps (sac, autre personne) : marge du torse ≤ bord + roomL (V). */
  roomL?: number;
  /** Perturbation additive des bords e (V) — tests de continuité. */
  ePlus?: number;
  /** Poids de vue imposés (sinon ceux de la pose). */
  views?: Partial<BodySnapshot["views"]>;
  gate?: number;
  k?: number;
  t?: number;
}

interface Landmarks { lm: Float32Array; vis: Float32Array }
function setLm(L: Landmarks, i: number, x: number, y: number, v = 1): void { L.lm[2 * i] = x; L.lm[2 * i + 1] = y; L.vis[i] = v; }

/** Test PE (legsBand) d'une jambe debout : la cuisse descend, la cheville couvre la jambe ; et
 *  « pieds hors cadre ». Comme le calcule l'analyse (WP2) avant l'hystérésis. */
export function peLegValidity(lm: Float32Array, vis: Float32Array, Hc: Vec2, H: number): { legL: number; legR: number; open: number } {
  const out = { legL: 0, legR: 0, open: 0 };
  const sides: [number, number, number, "legL" | "legR"][] = [[POSE.hpL, POSE.knL, POSE.anL, "legL"], [POSE.hpR, POSE.knR, POSE.anR, "legR"]];
  for (const [h, kn, an, key] of sides) {
    const hp: Vec2 = vis[h] > 0.3 ? [lm[2 * h], lm[2 * h + 1]] : Hc;
    if (!(vis[kn] > 0.3)) continue;
    const kq: Vec2 = [lm[2 * kn], lm[2 * kn + 1]];
    const th = Math.hypot(kq[0] - hp[0], kq[1] - hp[1]);
    if (!(th > 0) || kq[1] - hp[1] < 0.75 * th || kq[1] > H * 0.96) continue;
    if (vis[an] > 0.3 && lm[2 * an + 1] < H * 1.02) {
      const aq: Vec2 = [lm[2 * an], lm[2 * an + 1]], sh = Math.hypot(aq[0] - kq[0], aq[1] - kq[1]);
      if (aq[1] - hp[1] > 0.82 * (th + sh) && aq[1] - kq[1] > 0.7 * sh) out[key] = 1;
    } else { out[key] = 1; out.open = 1; }
  }
  return out;
}

/** Instantané du corps synthétique (V). */
export function syntheticBody(kind: PoseKind, o: BodyOpts = {}): BodySnapshot {
  const W = o.W ?? SYN_W, H = o.H ?? SYN_H;
  const sc = (o.scale ?? (kind === "small" ? 0.45 : kind === "chestUp" ? 1.6 : 1));
  const cx = o.cx ?? W / 2;
  // Buste seul : épaules vers y = 800, hanches (prédites) sous le cadre, comme les selfies du banc.
  const y0 = (o.dy ?? 0) + (kind === "small" ? 380 : kind === "chestUp" ? 384 : 0);
  const side = kind === "side", back = kind === "back";
  const facing = side ? (o.facing ?? 1) : 0;
  const L: Landmarks = { lm: new Float32Array(2 * POSE_N), vis: new Float32Array(POSE_N) };
  const X = (x: number): number => cx + x * sc, Y = (y: number): number => y0 + y * sc;
  // Repère du corps entier (échelle 1) : épaules y = 260, hanches 620, genoux 900, chevilles 1180.
  const flip = back ? -1 : 1;            // de dos, la gauche de la personne est à gauche de l'image
  const shw = side ? 38 : 130, hpw = side ? 20 : 62;
  const lx = (x: number): number => X(flip * x);
  setLm(L, POSE.nose, X(side ? facing * 55 : 0), Y(150), back ? 0.1 : 1);
  setLm(L, 2, lx(side ? facing * 40 : 20), Y(130), back ? 0.1 : 1);
  setLm(L, 5, lx(side ? facing * 40 : -20), Y(130), back ? 0.1 : 1);
  setLm(L, POSE.earL, lx(side ? -10 : 45), Y(140), side ? 0.9 : 1);
  setLm(L, POSE.earR, lx(side ? -10 : -45), Y(140), side ? 0.1 : 1);
  setLm(L, 9, lx(10), Y(178)); setLm(L, 10, lx(-10), Y(178));
  setLm(L, POSE.shL, lx(shw), Y(260)); setLm(L, POSE.shR, lx(-shw), Y(260));
  const kneel = kind === "kneeling";
  // Bras écartés d'environ 20° (jamais collés au torse, sauf « attached »).
  const att = kind === "attached";
  const elx = att ? 128 : side ? 30 : 175, wrx = att ? 132 : side ? 45 : 215;
  setLm(L, POSE.elL, lx(elx), Y(470)); setLm(L, POSE.elR, lx(-elx), Y(470));
  setLm(L, POSE.wrL, lx(wrx), Y(650)); setLm(L, POSE.wrR, lx(-wrx), Y(650));
  setLm(L, POSE.idxL, lx(wrx + 5), Y(715), 0.8); setLm(L, POSE.idxR, lx(-wrx - 5), Y(715), 0.8);
  setLm(L, POSE.hpL, lx(hpw), Y(620)); setLm(L, POSE.hpR, lx(-hpw), Y(620));
  if (kneel) {
    // À genoux : cuisses vers l'avant (à l'horizontale), tibias repliés en arrière.
    setLm(L, POSE.knL, lx(70), Y(760)); setLm(L, POSE.knR, lx(-70), Y(760));
    setLm(L, POSE.anL, lx(60), Y(790)); setLm(L, POSE.anR, lx(-60), Y(790));
  } else {
    setLm(L, POSE.knL, lx(side ? 25 : 58), Y(900)); setLm(L, POSE.knR, lx(side ? -5 : -58), Y(900));
    setLm(L, POSE.anL, lx(side ? 20 : 52), Y(1180)); setLm(L, POSE.anR, lx(side ? -10 : -52), Y(1180));
  }
  setLm(L, POSE.heelL, lx(side ? 10 - 15 * facing : 52), Y(1205), 0.8); setLm(L, POSE.heelR, lx(side ? -10 - 15 * facing : -52), Y(1205), 0.8);
  setLm(L, POSE.toeL, lx(side ? 10 + 40 * facing : 60), Y(1215), 0.8); setLm(L, POSE.toeR, lx(side ? -10 + 40 * facing : -60), Y(1215), 0.8);
  // Hors cadre → invisible (comme pt() de PE), la position prédite reste.
  for (let i = 0; i < POSE_N; i++) {
    const x = L.lm[2 * i], y = L.lm[2 * i + 1];
    if (x < -0.05 * W || x > 1.05 * W || y < -0.05 * H || y > 1.05 * H) L.vis[i] = 0;
  }
  const shL: Vec2 = [L.lm[2 * POSE.shL], L.lm[2 * POSE.shL + 1]], shR: Vec2 = [L.lm[2 * POSE.shR], L.lm[2 * POSE.shR + 1]];
  const hpL: Vec2 = [L.lm[2 * POSE.hpL], L.lm[2 * POSE.hpL + 1]], hpR: Vec2 = [L.lm[2 * POSE.hpR], L.lm[2 * POSE.hpR + 1]];
  const S: Vec2 = [(shL[0] + shR[0]) / 2, (shL[1] + shR[1]) / 2], Hc: Vec2 = [(hpL[0] + hpR[0]) / 2, (hpL[1] + hpR[1]) / 2];
  const T = Math.hypot(Hc[0] - S[0], Hc[1] - S[1]);
  const ax = (Hc[0] - S[0]) / T, ay = (Hc[1] - S[1]) / T, px = ay, py = -ax;
  const swRaw = Math.hypot(shL[0] - shR[0], shL[1] - shR[1]), sw = Math.max(swRaw, 0.45 * T);
  const partial = !!(L.vis[POSE.shL] > 0.3 && L.vis[POSE.shR] > 0.3 && (!(L.vis[POSE.hpL] > 0.3) || !(L.vis[POSE.hpR] > 0.3)));
  const lineX = o.lineX === undefined ? null : o.lineX;
  const lines = lineX == null ? new Float32Array(0) : new Float32Array([lineX, 0, H, 0]);

  // Torse : 73 tranches par côté, règles de PE.
  const tor = { e: new Float32Array(2 * TOR_N), g: new Float32Array(2 * TOR_N), o: new Float32Array(2 * TOR_N), m: new Float32Array(2 * TOR_N), a: new Float32Array(2 * TOR_N) };
  for (let c = 0; c < 2; c++) {
    const sd = c === 0 ? -1 : 1;
    let lastE = 0;
    for (let i = 0; i < TOR_N; i++) {
      const t = TOR_T0 + i * TOR_DT, Cx = S[0] + ax * t * T, Cy = S[1] + ay * t * T;
      const k = c * TOR_N + i;
      const prof = side ? (sd === facing ? SIDE_FRONT_PROFILE : SIDE_BACK_PROFILE) : FRONT_PROFILE;
      const e = pl(prof, t) * sc + (o.ePlus ?? 0);
      if (Cx < 0 || Cy < 0 || Cx > W || Cy > H) {
        // Centre de la tranche hors cadre : PE ne mesure rien (comblé par les voisines), rien ne bouge.
        tor.e[k] = lastE; tor.m[k] = lastE; continue;
      }
      const border = rayExit(Cx, Cy, px * sd, py * sd, W, H);
      if (e >= border - 1) { tor.e[k] = border - 1; tor.m[k] = border - 1; lastE = border - 1; continue; }
      let g = 0, ob = 0, a = 0, m: number;
      if (att && t >= 0.35 && t <= 0.95) {
        // Bras contre la taille : il bouge AVEC le bord (PE kA).
        g = e; ob = e + 44 * sc; a = 1;
        m = ob + Math.max(0.12 * T, 0.5 * (ob - e));
      } else if (att && t >= 1.0 && t <= 1.1) {
        // Main près de la hanche, petit écart : la bande suit le bord.
        g = e + 5 * sc; ob = g + 30 * sc; a = 1;
        m = ob + Math.max(0.12 * T, 0.5 * (ob - e));
      } else m = e + Math.max(0.9 * e, 0.2 * T);
      const edgeOut = a ? ob : e;
      if (c === 0 && o.roomL != null) m = Math.min(m, edgeOut + o.roomL);
      m = Math.min(m, border - 1);
      for (let l = 0; l + 3 < lines.length; l += 4) {
        const dv = lineHit(Array.from(lines.subarray(l, l + 4)), Cx, Cy, px * sd, py * sd);
        if (dv != null && dv > edgeOut - 1 && dv < m) m = Math.max(edgeOut + 1.5, dv - 2);
      }
      tor.e[k] = e; tor.g[k] = g; tor.o[k] = ob; tor.a[k] = a; tor.m[k] = Math.max(m, e);
      lastE = e;
    }
  }

  // Membres : demi-largeurs de chaque côté du segment, marges dans le fond.
  const limb = { a: new Float32Array(4 * LIMB_SAMPLES), b: new Float32Array(4 * LIMB_SAMPLES), ma: new Float32Array(4 * LIMB_SAMPLES), mb: new Float32Array(4 * LIMB_SAMPLES) };
  const segIdx: Record<string, [number, number, number]> = {
    armL: [POSE.shL, POSE.elL, POSE.wrL], armR: [POSE.shR, POSE.elR, POSE.wrR], legL: [POSE.hpL, POSE.knL, POSE.anL], legR: [POSE.hpR, POSE.knR, POSE.anR],
  };
  LIMBS.forEach((name, l) => {
    const ks = segIdx[name], arm = name.startsWith("arm");
    for (let seg = 0; seg < 2; seg++) {
      const P = ks[seg], Q = ks[seg + 1];
      if (!(L.vis[P] > 0.3) || !(L.vis[Q] > 0.3)) continue;
      if (kneel && !arm) continue;
      const P0 = L.lm[2 * P], P1 = L.lm[2 * P + 1], Q0 = L.lm[2 * Q], Q1 = L.lm[2 * Q + 1];
      const len = Math.hypot(Q0 - P0, Q1 - P1);
      if (len < 6) continue;
      const nx = (Q1 - P1) / len, ny = -(Q0 - P0) / len;
      for (let j = 0; j < LIMB_N; j++) {
        const s = j / (LIMB_N - 1), A0 = P0 + (Q0 - P0) * s, A1 = P1 + (Q1 - P1) * s;
        if (A0 < 0 || A1 < 0 || A0 > W || A1 > H) continue;
        const hw = (arm ? (seg === 0 ? 24 - 5 * s : 19 - 4 * s) : (seg === 0 ? 50 - 16 * s : 30 - 11 * s)) * sc + (o.ePlus ?? 0);
        for (const sd of [1, -1]) {
          const border = rayExit(A0, A1, nx * sd, ny * sd, W, H);
          if (hw >= border - 1) continue;
          const mx = Math.max(0.8 * hw, 0.1 * len);
          let m = Math.min(hw + mx, border - 1);
          for (let li = 0; li + 3 < lines.length; li += 4) {
            const dv = lineHit(Array.from(lines.subarray(li, li + 4)), A0, A1, nx * sd, ny * sd);
            if (dv != null && dv > hw + 1 && dv < m) m = Math.max(hw + 2, dv - 2);
          }
          if (m <= hw + 1) continue;
          const at = l * LIMB_SAMPLES + seg * LIMB_N + j;
          if (sd > 0) { limb.a[at] = hw; limb.ma[at] = m; } else { limb.b[at] = hw; limb.mb[at] = m; }
        }
      }
    }
  });

  const head = { c: [X(side ? facing * 10 : 0), Y(140)] as Vec2, r: 70 * sc, p: [X(side ? facing * 30 : 0), Y(205)] as Vec2 };
  const legs = kneel ? { legL: 0, legR: 0, open: 0 } : peLegValidity(L.lm, L.vis, Hc, H);
  const views = {
    side: side ? 1 : 0, back: back ? 1 : 0, facing, partial: partial ? 1 : 0,
    legL: legs.legL, legR: legs.legR, open: legs.open, ...(o.views ?? {}),
  };
  return {
    k: o.k ?? 0, t: o.t ?? 0, gate: o.gate ?? 1, views,
    S, Hc, T, sw, angle: Math.atan2(Hc[1] - S[1], Hc[0] - S[0]),
    tw: 0.6875, th: 1.1375,
    lm: L.lm, vis: L.vis, tor, limb,
    head: head.c[1] - head.r < H ? head : null,
    top: clamp(Y(60), 0, H), bot: clamp(Y(1220), 0, H),
    lines,
  };
}

/* ─────────────── conversion vers l'instantané v2 de PE (normalisé par 1280) ─────────────── */

const PE_LM: [string, number][] = [
  ["nose", 0], ["earL", 7], ["earR", 8], ["shL", 11], ["shR", 12], ["elL", 13], ["elR", 14], ["wrL", 15], ["wrR", 16],
  ["hpL", 23], ["hpR", 24], ["knL", 25], ["knR", 26], ["anL", 27], ["anR", 28],
];
/** Instantané v2 de PE (positions / 1280), pour des poids de vue purs. */
export function toPeSnapshot(b: BodySnapshot): Record<string, unknown> {
  const n = (x: number): number => x / V_LONG;
  const nv = (v: Vec2): [number, number] => [n(v[0]), n(v[1])];
  const view = b.views.side > 0.5 ? "side" : b.views.back > 0.5 ? "back" : "front";
  const lm: Record<string, [number, number]> = {};
  for (const [name, i] of PE_LM) if (b.vis[i] > 0.3) lm[name] = [n(b.lm[2 * i]), n(b.lm[2 * i + 1])];
  const side = (arr: Float32Array, c: number, norm: boolean): number[] => Array.from(arr.subarray(c * TOR_N, (c + 1) * TOR_N), (x) => (norm ? n(x) : x));
  const limb: Record<string, Record<string, number[]>> = {};
  LIMBS.forEach((name, l) => {
    const sl = (arr: Float32Array): number[] => Array.from(arr.subarray(l * LIMB_SAMPLES, (l + 1) * LIMB_SAMPLES), n);
    const a = sl(b.limb.a), bb = sl(b.limb.b);
    if (a.some((x) => x > 0) || bb.some((x) => x > 0)) limb[name] = { a, b: bb, ma: sl(b.limb.ma), mb: sl(b.limb.mb) };
  });
  const lines: number[][] = [];
  for (let i = 0; i + 3 < b.lines.length; i += 4) lines.push([n(b.lines[i]), n(b.lines[i + 1]), n(b.lines[i + 2]), b.lines[i + 3]]);
  return {
    v: 2, view, face: view === "side" ? Math.sign(b.views.facing) : 0, back: b.views.back > 0.5, partial: b.views.partial > 0.5,
    sm: nv(b.S), hm: nv(b.Hc), T: n(b.T), sw: n(b.sw), tw: b.tw, th: b.th, lm,
    tor: {
      el: side(b.tor.e, 0, true), er: side(b.tor.e, 1, true), gl: side(b.tor.g, 0, true), gr: side(b.tor.g, 1, true),
      ol: side(b.tor.o, 0, true), or: side(b.tor.o, 1, true), al: side(b.tor.a, 0, false), ar: side(b.tor.a, 1, false),
      ml: side(b.tor.m, 0, true), mr: side(b.tor.m, 1, true),
    },
    limb,
    head: b.head ? { c: nv(b.head.c), r: n(b.head.r), p: nv(b.head.p) } : null,
    top: n(b.top), bot: n(b.bot), lines,
  };
}

/** Les 6 silhouettes de la parité PE et les 12 jeux de curseurs (scripts/fx-pe-golden.mjs). */
export const PARITY_POSES: readonly { id: string; kind: PoseKind; opts?: BodyOpts }[] = [
  { id: "front", kind: "front" },
  { id: "side", kind: "side", opts: { facing: 1 } },
  { id: "back", kind: "back" },
  { id: "chestUp", kind: "chestUp" },
  { id: "small", kind: "small" },
  // Objet collé au côté gauche : ce côté manque de place, l'équilibre G/D de PE s'enclenche.
  { id: "attached", kind: "attached", opts: { roomL: 10 } },
];
export const PARITY_SLIDERS: readonly Record<string, number>[] = [
  { waist: 100 },
  { waist: -100 },
  { hips: 100 },
  { hips: -80, waist: 60 },
  { breasts: 100 },
  { breasts: -100, belly: 100 },
  { belly: -70, shoulders: 100 },
  { shoulders: -100, arms: 100 },
  { arms: -100, thighs: 100, legs: -100 },
  { thighs: -100, head: 100 },
  { head: -100, legs: 100, neck: 50 },
  { waist: 35, hips: -15, belly: 30, thighs: 30, arms: 30, shoulders: 10, legs: 25 },
];

/* ─────────────── visage ─────────────── */

/** Gabarit du visage (unités IOD, origine = milieu des iris, x vers la droite de l'image,
 *  y vers le bas) avec une profondeur z (pour le lacet). */
function faceTemplate(): Map<number, [number, number, number]> {
  const T = new Map<number, [number, number, number]>();
  FACE_LOOPS.oval.forEach((m, i) => {
    const ph = (2 * Math.PI * i) / FACE_LOOPS.oval.length, co = Math.cos(ph), si = Math.sin(ph);
    T.set(m, [1.15 * si * (co < 0 ? 1 + 0.25 * co : 1), 0.35 - 1.55 * co, -0.5 * Math.abs(si)]);
  });
  const eye = (loop: readonly number[], cx: number, dir: number): void => loop.forEach((m, i) => {
    const th = (Math.PI * i) / 8, s = Math.sin(th);
    T.set(m, [cx - dir * 0.27 * Math.cos(th), s >= 0 ? 0.08 * s : 0.11 * s, 0]);
  });
  eye(FACE_LOOPS.eyeR, -0.5, 1); eye(FACE_LOOPS.eyeL, 0.5, -1);
  const iris = (loop: readonly number[], cx: number): void => loop.forEach((m, i) => {
    if (i === 0) T.set(m, [cx, 0, 0.02]);
    else { const th = (Math.PI / 2) * (i - 1); T.set(m, [cx + 0.17 * Math.cos(th), 0.17 * Math.sin(th), 0.02]); }
  });
  iris(FACE_LOOPS.irisR, -0.5); iris(FACE_LOOPS.irisL, 0.5);
  const brow = (loop: readonly number[], dir: number): void => loop.forEach((m, i) => {
    const up = i >= 5, f = (i % 5) / 4, x = dir * (0.85 - 0.65 * f);
    T.set(m, [x, (up ? -0.46 : -0.38) - 0.05 * Math.sin(Math.PI * f), 0.05]);
  });
  brow(FACE_LOOPS.browR, -1); brow(FACE_LOOPS.browL, 1);
  FACE_LOOPS.lipsOuter.forEach((m, i) => {
    const th = (Math.PI * i) / 10, s = Math.sin(th);
    T.set(m, [-0.42 * Math.cos(th), 1.25 + (s >= 0 ? 0.2 : 0.16) * s, 0.25]);
  });
  FACE_LOOPS.lipsInner.forEach((m, i) => {
    const th = (Math.PI * i) / 10;
    T.set(m, [-0.33 * Math.cos(th), 1.25 + 0.04 * Math.sin(th), 0.22]);
  });
  const nose: Record<number, [number, number, number]> = {
    1: [0, 0.78, 0.6], 2: [0, 0.9, 0.5], 4: [0, 0.7, 0.6], 5: [0, 0.58, 0.45], 6: [0, 0.12, 0.3], 168: [0, -0.05, 0.25],
    195: [0, 0.45, 0.4], 197: [0, 0.3, 0.35], 98: [-0.2, 0.86, 0.3], 327: [0.2, 0.86, 0.3], 129: [-0.24, 0.8, 0.28], 358: [0.24, 0.8, 0.28],
    48: [-0.19, 0.7, 0.3], 278: [0.19, 0.7, 0.3], 64: [-0.26, 0.85, 0.25], 294: [0.26, 0.85, 0.25],
  };
  for (const [m, p] of Object.entries(nose)) T.set(Number(m), p);
  return T;
}
const FACE_T = faceTemplate();

export interface FaceOpts { cx?: number; cy?: number; iod?: number; yaw?: number; roll?: number; gate?: number; k?: number; t?: number }

/** Instantané du visage synthétique (V). yaw > 0 : le nez part vers la droite de l'image. */
export function syntheticFace(o: FaceOpts = {}): FaceSnapshot {
  const cx = o.cx ?? SYN_W / 2, cy = o.cy ?? 420, iod = o.iod ?? 64, yaw = o.yaw ?? 0, roll = o.roll ?? 0;
  const cy_ = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll);
  const pts = new Float32Array(2 * FACE_IDX.length);
  FACE_IDX.forEach((m, i) => {
    const [x, y, z] = FACE_T.get(m)!;
    const xp = x * cy_ + z * sy;
    pts[2 * i] = cx + iod * (xp * cr - y * sr);
    pts[2 * i + 1] = cy + iod * (xp * sr + y * cr);
  });
  const at = (m: number): Vec2 => { const i = FACE_IDX.indexOf(m); return [pts[2 * i], pts[2 * i + 1]]; };
  const cen = (loop: readonly number[]): Vec2 => {
    let x = 0, y = 0;
    for (const m of loop) { const p = at(m); x += p[0]; y += p[1]; }
    return [x / loop.length, y / loop.length];
  };
  const r = cen(FACE_LOOPS.irisR), l = cen(FACE_LOOPS.irisL), p10 = at(10), p152 = at(152);
  return {
    k: o.k ?? 0, t: o.t ?? 0, gate: o.gate ?? 1, pts, yaw, pitch: 0, roll,
    iod: Math.hypot(l[0] - r[0], l[1] - r[1]), faceH: Math.hypot(p152[0] - p10[0], p152[1] - p10[1]),
  };
}

/* ─────────────── analyse complète (FxAnalysis) ─────────────── */

export interface AnalysisOpts {
  n: number;
  rate?: number;
  level?: FxAnalysisLevel;
  W?: number;
  H?: number;
  id?: string;
  /** Débuts de plans (k0), 0 compris ou non. */
  shotStarts?: number[];
  body?: (k: number, t: number) => BodySnapshot | null;
  face?: (k: number, t: number) => FaceSnapshot | null;
}

/** FxAnalysis synthétique (méthodes pures, comme sidecar/track.ts). */
export function syntheticAnalysis(o: AnalysisOpts): FxAnalysis {
  const n = o.n, rate = o.rate ?? 30, level = o.level ?? (o.body ? "body" : "face");
  const W = o.W ?? SYN_W, H = o.H ?? SYN_H;
  const ts = new Float64Array(n);
  for (let k = 0; k < n; k++) ts[k] = rate > 0 ? k / rate : 0;
  const starts = Array.from(new Set([0, ...(o.shotStarts ?? [])])).filter((k) => k >= 0 && k < n).sort((a, b) => a - b);
  const shots: FxaShot[] = starts.map((k0, i) => {
    const k1 = (i + 1 < starts.length ? starts[i + 1] : n) - 1;
    return { k0, k1, t0: ts[k0], t1: ts[k1], static: true, lines: [] };
  });
  const shotOf = (k: number): number => { let s = 0; for (let i = 0; i < shots.length; i++) if (shots[i].k0 <= k) s = i; return s; };
  const header: FxaHeader = {
    v: 1, engine: "ascensus-fx@1", level,
    models: { vision: "1.1.0", face: "synthetic" },
    delegate: "CPU", runningMode: "VIDEO",
    media: { w: W, h: H, dur: n / (rate || 1), fps: rate || 30, hdr: false, tsOrigin: 0, rotation: 0 },
    space: { L: 1280, W, H },
    t0: ts[0] ?? 0, t1: ts[n - 1] ?? 0, rate, n, frames: n, shots,
    channels: [], stats: { coverage: 1, faceCoverage: 1, ms: 0 }, createdAt: "2026-10-26T00:00:00.000Z",
  };
  const bodyMemo = new Map<number, BodySnapshot | null>(), faceMemo = new Map<number, FaceSnapshot | null>();
  const body = (k: number): BodySnapshot | null => {
    if (level !== "body" || !o.body || k < 0 || k >= n) return null;
    if (!bodyMemo.has(k)) bodyMemo.set(k, o.body(k, ts[k]));
    return bodyMemo.get(k)!;
  };
  const face = (k: number): FaceSnapshot | null => {
    if (!o.face || k < 0 || k >= n) return null;
    if (!faceMemo.has(k)) faceMemo.set(k, o.face(k, ts[k]));
    return faceMemo.get(k)!;
  };
  const sampleAt = (f: number): FxSampleRef | null => {
    if (!n || f < header.t0 - 1e-4 || f > header.t1 + 1e-4) return null;
    let k0 = 0;
    for (let k = 0; k < n; k++) if (ts[k] <= f + 1e-4) k0 = k;
    const sh = shotOf(k0);
    const k1 = k0 + 1 < n && shotOf(k0 + 1) === sh ? k0 + 1 : k0;
    let a = k1 > k0 ? clamp((f - ts[k0]) / (ts[k1] - ts[k0]), 0, 1) : 0;
    if (a < 1e-3) a = 0;
    if (a > 1 - 1e-3) return { k0: k1, k1, a: 0, shot: sh };
    return { k0, k1, a, shot: sh };
  };
  return {
    id: o.id ?? `${level}:synthetic`,
    header, level, n, ts, frameTs: ts,
    channel: () => null,
    snapFrame: (t: number) => { let r = ts[0] ?? 0; for (let k = 0; k < n; k++) if (ts[k] <= t + 1e-3) r = ts[k]; return r; },
    sampleAt,
    covers: (t0: number, t1: number) => t0 >= header.t0 - 1e-4 && t1 <= header.t1 + 1e-4,
    body,
    face,
    faceAt: (f: number) => {
      const r = sampleAt(f);
      if (!r) return null;
      const A = face(r.k0), B = face(r.k1);
      if (!A || !B) return A ?? B;
      if (r.a === 0) return A;
      const m = (x: number, y: number): number => x + (y - x) * r.a, pts = new Float32Array(A.pts.length);
      for (let i = 0; i < pts.length; i++) pts[i] = m(A.pts[i], B.pts[i]);
      return { k: r.k0, t: f, gate: m(A.gate, B.gate), pts, yaw: m(A.yaw, B.yaw), pitch: m(A.pitch, B.pitch), roll: m(A.roll, B.roll), iod: m(A.iod, B.iod), faceH: m(A.faceH, B.faceH) };
    },
  };
}
