// Retouch (fx) — analyse chargée (FxAnalysis) : lecture à l'exécution d'un FXA1 décodé
// (spec §7 « Runtime track »). Toutes les méthodes sont pures et synchrones : la même
// image (frameTime) donne les mêmes échantillons dans l'aperçu et à l'export.
//   snapFrame(t)  plus grand horodatage d'image ≤ t + 1e-3 (règle de ForwardReader.prepare) ;
//   sampleAt(f)   k0 = plus grand échantillon ≤ f + 1e-4, k1 = k0 + 1 dans le même plan ;
//                 à cheval sur une coupe : l'échantillon le plus proche, sans mélange ;
//   body/face(k)  instantanés reconstruits depuis les canaux (LRU de 64 chacun) ;
//   faceAt(f)     visage interpolé en Catmull-Rom (k−1..k+2, bornés au plan).

import {
  FACE_N, LIMB_SAMPLES, POSE_N, TOR_N,
  type BodySnapshot, type FaceSnapshot, type FxAnalysis, type FxAnalysisData, type FxaChannelId, type FxSampleRef,
} from "../types";
import { decodeSidecarFull } from "./format";

const SNAP_EPS = 1e-3;
const SAMPLE_EPS = 1e-4;
const LRU_MAX = 64;

class Lru<V> {
  private m = new Map<number, V>();
  constructor(private max: number) {}
  get(k: number): V | undefined {
    const v = this.m.get(k);
    if (v !== undefined) { this.m.delete(k); this.m.set(k, v); }
    return v;
  }
  set(k: number, v: V): void {
    this.m.set(k, v);
    while (this.m.size > this.max) this.m.delete(this.m.keys().next().value as number);
  }
}

/** Plus grand indice i avec a[i] ≤ x (−1 si aucun). */
function floorIndex(a: ArrayLike<number>, x: number): number {
  let lo = 0, hi = a.length - 1, r = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] <= x) { r = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return r;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Catmull-Rom uniforme entre p1 et p2 (p0, p3 voisins), paramètre a ∈ [0, 1]. */
function cr(p0: number, p1: number, p2: number, p3: number, a: number): number {
  const a2 = a * a, a3 = a2 * a;
  return 0.5 * (2 * p1 + (-p0 + p2) * a + (2 * p0 - 5 * p1 + 4 * p2 - p3) * a2 + (-p0 + 3 * p1 - 3 * p2 + p3) * a3);
}

/** FxAnalysis d'un FXA1 décodé ; `rawCrc` = CRC du brut (identité du contenu). */
export function createAnalysis(d: FxAnalysisData, rawCrc: number): FxAnalysis {
  const header = d.header, n = header.n, level = header.level;
  const id = `${level}:${(rawCrc >>> 0).toString(16).padStart(8, "0")}`;
  const tsCh = d.channels.ts;
  const ts = tsCh ? Float64Array.from(tsCh) : new Float64Array(n);
  const frameTs = d.frameTs;
  const shots = header.shots;
  // Plan de chaque échantillon.
  const shotOf = new Int32Array(n);
  shots.forEach((s, i) => { for (let k = s.k0; k <= s.k1 && k < n; k++) shotOf[k] = i; });
  const shotLines = shots.map((s) => Float32Array.from(s.lines));

  const ch = (cid: FxaChannelId): Float32Array | null => d.channels[cid] ?? null;
  /** Valeur de la dimension `dim` du canal à l'échantillon k (dims-major). */
  const at = (c: Float32Array, dim: number, k: number): number => c[dim * n + k];

  const C = {
    faceGate: ch("faceGate"), face: ch("face"), faceAngles: ch("faceAngles"), faceSize: ch("faceSize"),
    gate: ch("gate"), view: ch("view"), pose: ch("pose"), poseVis: ch("poseVis"), axis: ch("axis"), scaleT: ch("scaleT"),
    angle: ch("angle"), twth: ch("twth"), tor: ch("tor"), torA: ch("torA"), limb: ch("limb"), head: ch("head"), ext: ch("ext"),
  };

  const faceCache = new Lru<FaceSnapshot | null>(LRU_MAX);
  const bodyCache = new Lru<BodySnapshot | null>(LRU_MAX);

  const face = (k: number): FaceSnapshot | null => {
    if (!(k >= 0 && k < n) || !Number.isInteger(k)) return null;
    const hit = faceCache.get(k);
    if (hit !== undefined) return hit;
    let snap: FaceSnapshot | null = null;
    if (C.face && C.faceGate && C.faceAngles && C.faceSize) {
      const pts = new Float32Array(2 * FACE_N);
      for (let i = 0; i < 2 * FACE_N; i++) pts[i] = at(C.face, i, k);
      snap = {
        k, t: ts[k], gate: clamp01(at(C.faceGate, 0, k)), pts,
        yaw: at(C.faceAngles, 0, k), pitch: at(C.faceAngles, 1, k), roll: at(C.faceAngles, 2, k),
        iod: at(C.faceSize, 0, k), faceH: at(C.faceSize, 1, k),
      };
    }
    faceCache.set(k, snap);
    return snap;
  };

  const body = (k: number): BodySnapshot | null => {
    if (level !== "body" || !(k >= 0 && k < n) || !Number.isInteger(k)) return null;
    const hit = bodyCache.get(k);
    if (hit !== undefined) return hit;
    const c = C;
    if (!c.gate || !c.view || !c.pose || !c.poseVis || !c.axis || !c.scaleT || !c.angle || !c.twth || !c.tor || !c.torA || !c.limb || !c.head || !c.ext) {
      bodyCache.set(k, null);
      return null;
    }
    const lm = new Float32Array(2 * POSE_N), vis = new Float32Array(POSE_N);
    for (let i = 0; i < 2 * POSE_N; i++) lm[i] = at(c.pose, i, k);
    for (let i = 0; i < POSE_N; i++) vis[i] = at(c.poseVis, i, k);
    const tn = 2 * TOR_N;
    const tor = { e: new Float32Array(tn), g: new Float32Array(tn), o: new Float32Array(tn), m: new Float32Array(tn), a: new Float32Array(tn) };
    for (let j = 0; j < tn; j++) {
      tor.e[j] = at(c.tor, j * 4, k);
      tor.g[j] = at(c.tor, j * 4 + 1, k);
      tor.o[j] = at(c.tor, j * 4 + 2, k);
      tor.m[j] = at(c.tor, j * 4 + 3, k);
      tor.a[j] = clamp01(at(c.torA, j, k));
    }
    const ln = 4 * LIMB_SAMPLES;
    const limb = { a: new Float32Array(ln), b: new Float32Array(ln), ma: new Float32Array(ln), mb: new Float32Array(ln) };
    for (let j = 0; j < ln; j++) {
      limb.a[j] = at(c.limb, j * 4, k);
      limb.b[j] = at(c.limb, j * 4 + 1, k);
      limb.ma[j] = at(c.limb, j * 4 + 2, k);
      limb.mb[j] = at(c.limb, j * 4 + 3, k);
    }
    const hr = at(c.head, 2, k);
    const snap: BodySnapshot = {
      k, t: ts[k],
      gate: clamp01(at(c.gate, 0, k)),
      views: {
        side: clamp01(at(c.view, 0, k)), back: clamp01(at(c.view, 1, k)), facing: 2 * clamp01(at(c.view, 2, k)) - 1,
        partial: clamp01(at(c.view, 3, k)), legL: clamp01(at(c.view, 4, k)), legR: clamp01(at(c.view, 5, k)), open: clamp01(at(c.view, 6, k)),
      },
      S: [at(c.axis, 0, k), at(c.axis, 1, k)],
      Hc: [at(c.axis, 2, k), at(c.axis, 3, k)],
      T: at(c.scaleT, 0, k), sw: at(c.scaleT, 1, k),
      angle: at(c.angle, 0, k),
      tw: at(c.twth, 0, k), th: at(c.twth, 1, k),
      lm, vis, tor, limb,
      head: hr > 0 ? { c: [at(c.head, 0, k), at(c.head, 1, k)], r: hr, p: [at(c.head, 3, k), at(c.head, 4, k)] } : null,
      top: at(c.ext, 0, k), bot: at(c.ext, 1, k),
      lines: shotLines[shotOf[k]] ?? new Float32Array(0),
    };
    bodyCache.set(k, snap);
    return snap;
  };

  const sampleAt = (f: number): FxSampleRef | null => {
    if (!n || !Number.isFinite(f) || f < header.t0 - SAMPLE_EPS || f > header.t1 + SAMPLE_EPS) return null;
    let k0 = floorIndex(ts, f + SAMPLE_EPS);
    if (k0 < 0) k0 = 0;
    const sh = shotOf[k0];
    if (k0 + 1 < n && shotOf[k0 + 1] !== sh && f > ts[k0]) {
      // Entre la fin d'un plan et le début du suivant : l'échantillon le plus proche, jamais un mélange.
      const k = f - ts[k0] <= ts[k0 + 1] - f ? k0 : k0 + 1;
      return { k0: k, k1: k, a: 0, shot: shotOf[k] };
    }
    const k1 = k0 + 1 < n && shotOf[k0 + 1] === sh ? k0 + 1 : k0;
    if (k1 === k0) return { k0, k1, a: 0, shot: sh };
    let a = (f - ts[k0]) / (ts[k1] - ts[k0]);
    a = a < 0 ? 0 : a > 1 ? 1 : a;
    if (a < 1e-3) a = 0;
    if (a > 1 - 1e-3) return { k0: k1, k1, a: 0, shot: sh };
    return { k0, k1, a, shot: sh };
  };

  const faceAt = (f: number): FaceSnapshot | null => {
    const r = sampleAt(f);
    if (!r) return null;
    const B = face(r.k0);
    if (!B) return null;
    if (r.a === 0 || r.k1 === r.k0) return B;
    const s = shots[r.shot];
    const A = face(Math.max(s.k0, r.k0 - 1)) ?? B, Cc = face(r.k1) ?? B, D = face(Math.min(s.k1, r.k1 + 1)) ?? Cc;
    const a = r.a;
    const pts = new Float32Array(2 * FACE_N);
    for (let i = 0; i < pts.length; i++) pts[i] = cr(A.pts[i], B.pts[i], Cc.pts[i], D.pts[i], a);
    const lerp = (x: number, y: number): number => x + (y - x) * a;
    return {
      k: r.k0, t: f,
      gate: clamp01(lerp(B.gate, Cc.gate)),
      pts,
      yaw: cr(A.yaw, B.yaw, Cc.yaw, D.yaw, a),
      pitch: cr(A.pitch, B.pitch, Cc.pitch, D.pitch, a),
      roll: cr(A.roll, B.roll, Cc.roll, D.roll, a),
      iod: Math.max(0, cr(A.iod, B.iod, Cc.iod, D.iod, a)),
      faceH: Math.max(0, cr(A.faceH, B.faceH, Cc.faceH, D.faceH, a)),
    };
  };

  return {
    id,
    header,
    level,
    n,
    ts,
    frameTs,
    channel: (cid) => d.channels[cid] ?? null,
    snapFrame(t: number): number {
      if (!frameTs.length) return t;
      const i = floorIndex(frameTs, t + SNAP_EPS);
      return frameTs[i < 0 ? 0 : i];
    },
    sampleAt,
    covers(t0: number, t1: number): boolean {
      return t0 >= header.t0 - SNAP_EPS && t1 <= header.t1 + SNAP_EPS;
    },
    body,
    face,
    faceAt,
  };
}

/** Décode et charge un FXA1 (lève FxSidecarError). */
export async function loadAnalysis(bytes: Uint8Array | ArrayBuffer): Promise<FxAnalysis> {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const { data, rawCrc } = await decodeSidecarFull(u8);
  return createAnalysis(data, rawCrc);
}
