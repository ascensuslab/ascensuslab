// Retouch (fx) — jambes plus longues et cou : remappage des LIGNES (ligne de sortie →
// ligne de la source) qui GARDE LA TAILLE DU CADRE : la place vient du fond au-dessus
// de la tête et sous les pieds, jamais du visage. Portage de legsBand / legsRowMap de
// l'éditeur photo (PE L1233-1324), en V, avec la règle de continuité de la spec §11.2 :
//   - validité par jambe = poids continus views.legL / views.legR (calculés à l'analyse
//     avec l'hystérésis) ; genou k0 = Σ w·kn / Σ w ;
//   - pieds hors cadre : fondu des deux tables mix(fermée, ouverte, views.open), qui reste
//     monotone (mélange de deux remappages croissants) ; « plus courtes pieds dehors »
//     disparaît avec l'ouverture ;
//   - début de bande mix(.35, .45, max(s, (1−s)·b)) ; bords doux 0.03·H (PE 0.02) ;
//   - vL × gate × max(legL, legR) × (1 − partial), vN × gate ; seuils PE (genou sous la
//     hanche, cheville sous le genou, épaules sous le menton) en rampes.
// Table : ROW_N décalages Δy/H ; la première et la dernière ligne restent en place.
//
// Cou d'une vidéo au buste (`neckRoom: "below"`, choisi par plan dans build.ts) : la place du
// cou plus long ne vient PAS du fond au-dessus de la tête (PE) mais du bas du cadre : la tête
// reste en place, le buste descend et son bas sort du cadre (comme des pieds hors cadre).
// Sur un selfie au buste, la tête frôle le haut du cadre : la place au-dessus d'elle apparaît
// et disparaît d'une image à l'autre, et la règle de PE faisait monter puis redescendre la tête
// ET tout le fond à côté d'elle (banc : glissement du fond 0.56 px en moyenne, 3.1 px p95 pour
// cou 30). Le cou plus court garde la règle de PE (rien ne peut entrer par le bas du cadre).
//
// Position des échantillons : `centers: "gpu"` (défaut, produits) met l'échantillon o en
// y = o/(ROW_N − 1)·H, comme le shader du moteur (uRowT, spec §10.4) ; `centers: "pe"`
// le met en (o + 0.5)/ROW_N·H comme PE (parité seulement).

import { POSE, ROW_N, type BodySnapshot, type FxBody } from "../types";
import { clamp, mix, ramp } from "../math/pchip";

export interface LegsOptions {
  /** Bord doux de la bande des jambes, fraction de H (défaut 0.03 ; PE 0.02). */
  soft?: number;
  /** Position des échantillons de la table (voir l'en-tête). */
  centers?: "gpu" | "pe";
  /** D'où vient la place d'un cou plus long : "pe" (défaut) le fond au-dessus de la tête ;
   *  "below" le bas du cadre (la tête reste en place, le buste sort par le bas). */
  neckRoom?: "pe" | "below";
}

interface Band { a: number; b: number; k: number; open: boolean; neck: boolean; exit?: boolean }

/** Bande des jambes (milieu de cuisse → chevilles) depuis l'instantané, poids continus. */
export function legsBand(snap: BodySnapshot, H: number): { a: number; bClosed: number; kOk: number; abOk: number; k0: number; a0: number } | null {
  const wl = clamp(snap.views.legL, 0, 1), wr = clamp(snap.views.legR, 0, 1), ws = wl + wr;
  if (!(ws > 0)) return null;
  const lm = snap.lm, hip = snap.Hc[1];
  const k0 = (wl * lm[2 * POSE.knL + 1] + wr * lm[2 * POSE.knR + 1]) / ws;
  const a0 = (wl * lm[2 * POSE.anL + 1] + wr * lm[2 * POSE.anR + 1]) / ws;
  if (!Number.isFinite(k0) || !Number.isFinite(a0)) return null;
  const s = clamp(snap.views.side, 0, 1), b = clamp(snap.views.back, 0, 1);
  // De côté ou de dos, les fesses descendent plus bas : l'étirement commence plus bas sur la cuisse.
  const a = hip + mix(0.35, 0.45, Math.max(s, (1 - s) * b)) * (k0 - hip);
  return {
    a,
    bClosed: Math.min(H, a0 + 0.015 * H),
    // PE : rien si le genou n'est pas 3 % de H sous la hanche (assis, à genoux) ; ici une rampe
    // qui FINIT au seuil de PE (au-delà, exactement PE).
    kOk: ramp(k0 - hip, 0.02 * H, 0.03 * H),
    // PE : rien si la cheville n'est pas 3 % de H sous le genou (jambes repliées) ; idem.
    abOk: ramp(a0 - k0, 0.02 * H, 0.03 * H),
    k0, a0,
  };
}

/** Table des lignes pour les curseurs jambes / cou ; null = aucun changement. */
export function legsRowMap(body: Pick<FxBody, "legs" | "neck"> | undefined, snap: BodySnapshot | null, W: number, H: number, opts: LegsOptions = {}): Float32Array | null {
  if (!body || !snap) return null;
  const gate = clamp(Number.isFinite(snap.gate) ? snap.gate : 0, 0, 1);
  let vL = clamp(body.legs || 0, -100, 100) / 100 * gate;
  let vN = clamp(body.neck || 0, -100, 100) / 100 * gate;
  if (!vL && !vN) return null;
  const soft = opts.soft ?? 0.03, centers = opts.centers ?? "gpu";
  const lm = snap.lm, views = snap.views;
  const ysh = clamp(snap.S[1], 0, H);
  let lb: ReturnType<typeof legsBand> = null;
  if (vL) {
    lb = legsBand(snap, H);
    vL *= Math.max(clamp(views.legL, 0, 1), clamp(views.legR, 0, 1)) * (1 - clamp(views.partial, 0, 1)) * (lb ? lb.kOk : 0);
  }
  // Cou : du menton aux épaules, jusqu'à +25 %.
  const chin = snap.head && snap.head.r > 0 ? snap.head.p[1] : lm[2 * POSE.nose + 1] + 0.06 * H;
  // PE : épaules au moins 1.5 % de H sous le menton ; rampe qui finit à ce seuil.
  if (vN) vN *= Number.isFinite(chin) ? ramp(ysh - chin, 0.01 * H, 0.015 * H) : 0;
  if (!vL && !vN) return null;
  const open = clamp(views.open, 0, 1);
  // Cou plus long « par le bas » : bande ouverte (son surplus sort du cadre par le bas, comme des
  // jambes pieds hors cadre), sans rampe de fin pour la place (b reste aux épaules).
  const neckBelow = opts.neckRoom === "below" && vN > 0;
  const neck: Band | null = vN ? { a: chin, b: ysh, k: 1 + 0.25 * vN, open: false, neck: true, exit: neckBelow } : null;
  const variant = (isOpen: boolean): Float32Array | null => {
    const bands: Band[] = [];
    if (lb && vL) {
      if (!isOpen) {
        const k = vL * lb.abOk;
        if (k) bands.push({ a: lb.a, b: lb.bClosed, k: 1 + 0.12 * k, open: false, neck: false });
      } else if (vL > 0) {
        // Pieds hors cadre : plus longues seulement (plus courtes inventerait des jambes).
        bands.push({ a: lb.a, b: H, k: 1 + 0.12 * vL, open: true, neck: false });
      }
    }
    if (neck) bands.push({ ...neck });
    return bands.length ? rowLut(bands, snap, H, soft, centers) : null;
  };
  const closed = open < 1 ? variant(false) : null;
  const opened = open > 0 ? variant(true) : null;
  if (!closed && !opened) return null;
  if (!opened) return open > 0 ? scaleLut(closed!, 1 - open) : closed;
  if (!closed) return open < 1 ? scaleLut(opened, open) : opened;
  const out = new Float32Array(ROW_N);
  for (let i = 0; i < ROW_N; i++) out[i] = closed[i] + (opened[i] - closed[i]) * open;
  return out;
}

/** Mélange avec l'identité (table nulle) : t·lut. */
function scaleLut(lut: Float32Array, t: number): Float32Array {
  const out = new Float32Array(ROW_N);
  for (let i = 0; i < ROW_N; i++) out[i] = lut[i] * t;
  return out;
}

/** Cœur de PE legsRowMap (verbatim, bords doux paramétrés). */
function rowLut(bands: Band[], snap: BodySnapshot, H: number, soft: number, centers: "gpu" | "pe"): Float32Array | null {
  const lgB = bands.filter((bd) => !bd.neck)[0];
  const ysh = clamp(snap.S[1], 0, H);
  const top = clamp(snap.top || 0, 0, H), bot = clamp(snap.bot || H, 0, H);
  const N = 1024, dy = H / N, f = new Float64Array(N);
  const padT = Math.max(0, top - 0.025 * H), padB = Math.min(H, bot + 0.02 * H);
  const bw = bands.map(() => new Float64Array(N)), wT = new Float64Array(N), wM = new Float64Array(N), wB = new Float64Array(N);
  let IT = 0, IM = 0, IB = 0;
  const IBand = bands.map(() => 0);
  for (let i = 0; i < N; i++) {
    const y = (i + 0.5) * dy;
    bands.forEach((bd, n) => {
      const sft = bd.neck ? 0.008 * H : soft * H;
      bw[n][i] = ramp(y, bd.a - sft, bd.a + sft) * (bd.open ? 1 : 1 - ramp(y, bd.b - sft, bd.b + sft));
      IBand[n] += bw[n][i] * dy;
    });
    // La place : le fond au-dessus de la tête, sous les pieds ; un peu du torse (épaules →
    // cuisses) seulement pour les jambes et seulement s'il le faut — jamais la tête.
    wT[i] = padT > 0 ? 1 - ramp(y, padT - 0.02 * H, padT) : 0;
    wB[i] = padB < H ? ramp(y, padB, padB + 0.02 * H) : 0;
    wM[i] = lgB ? ramp(y, ysh + 0.04 * H, ysh + 0.07 * H) * (1 - ramp(y, lgB.a - 0.04 * H, lgB.a)) : 0;
    IT += wT[i] * dy; IM += wM[i] * dy; IB += wB[i] * dy;
  }
  // Une bande ouverte (pieds hors cadre) plus longue : son surplus sort du cadre par le bas.
  let E = 0, over = 0;
  bands.forEach((bd, n) => { const x = (bd.k - 1) * IBand[n]; if ((bd.open || bd.exit) && x > 0) over += x; else E += x; });
  let xT = 0, xB = 0, xM = 0;
  if (E >= 0) {
    // Les pieds restent en place : d'abord le fond au-dessus de la tête, puis sous les pieds,
    // puis 3 % du torse ; au-delà, l'effet est plafonné.
    xT = Math.min(E, 0.5 * IT); let rem = E - xT;
    xB = Math.min(rem, 0.5 * IB); rem -= xB;
    xM = Math.min(rem, 0.03 * IM); rem -= xM;
    if (rem > 1e-6) { const keep = (E - rem) / E; bands.forEach((bd) => { if (!((bd.open || bd.exit) && bd.k > 1)) bd.k = 1 + (bd.k - 1) * keep; }); }
  } else {
    // Plus courtes : le fond autour rend la place (jamais le corps).
    const IA = IT + IB;
    if (IA < 1e-6) return null;
    xT = E * IT / IA; xB = E * IB / IA;
  }
  for (let i = 0; i < N; i++) {
    let sum = 1;
    bands.forEach((bd, n) => { sum += (bd.k - 1) * bw[n][i]; });
    f[i] = sum - (IT ? xT / IT * wT[i] : 0) - (IM ? xM / IM * wM[i] : 0) - (IB ? xB / IB * wB[i] : 0);
  }
  // Cumul : ligne de la source → ligne de sortie ; inversé en table sortie → source.
  const cum = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) cum[i + 1] = cum[i] + f[i] * dy;
  const scale = H / (cum[N] - over);
  const lut = new Float32Array(ROW_N);
  let j2 = 0;
  for (let o = 0; o < ROW_N; o++) {
    const yn = centers === "pe" ? (o + 0.5) / ROW_N : o / (ROW_N - 1);
    const yo = yn * H / scale;
    while (j2 < N - 1 && cum[j2 + 1] < yo) j2++;
    const seg = cum[j2 + 1] - cum[j2], ys2 = (j2 + (seg > 0 ? (yo - cum[j2]) / seg : 0)) * dy;
    lut[o] = ys2 / H - yn;
  }
  return lut;
}

/** Décalage (fraction de H) de la table au point y (V), interpolé comme le shader (centers "gpu"). */
export function rowAt(lut: Float32Array, y: number, H: number): number {
  const f = clamp(y / H, 0, 1) * (ROW_N - 1), i = Math.min(ROW_N - 2, Math.floor(f)), w = f - i;
  return lut[i] + (lut[i + 1] - lut[i]) * w;
}
