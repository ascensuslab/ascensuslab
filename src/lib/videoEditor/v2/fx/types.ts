// Éditeur vidéo v2 — Retouch (fx) : CONTRAT PARTAGÉ du module lib/video-editor/v2/fx/.
//
// Écrit en premier par l'orchestrateur ; les paquets de travail codent contre ce
// fichier et ne le modifient pas (une modification = décision d'architecture).
// Règles du module fx/ :
//   - aucun import hors de fx/ (seuls « mediabunny » et MediaPipe chargé par URL
//     sont permis ailleurs dans fx/) ; ce fichier n'importe RIEN ;
//   - aucun accès au DOM, au GPU ni aux Workers à l'import (sûr côté serveur et
//     en test) ;
//   - copiable tel quel dans un autre outil (docs/video-fx/HANDOFF.md).
// Espace de mesure « V » : le grand côté de la source vaut V_LONG = 1280 unités
// (comme le DET_RES de l'éditeur photo : ses constantes en pixels se portent
// telles quelles). W_v = 1280·w/max(w,h), H_v = 1280·h/max(w,h).

/* ═══════════════════════ 1. Versions, URLs, constantes ═══════════════════════ */

export const FX_SCHEMA_VERSION = 1 as const;
export const FX_ENGINE_ID = "ascensus-fx@1" as const;
/** Algorithme de mesure + lissage. Le changer = nouvelle clé R2 (…/v<N>/) = nouvelle analyse partout. */
export const ANALYSIS_VERSION = 1 as const;
export const FXA_FORMAT_VERSION = 1 as const;
export const FXL_FORMAT_VERSION = 1 as const;

export const MEDIAPIPE_VERSION = "1.1.0" as const;
export const MEDIAPIPE_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.1.0" as const;
/** Modèles épinglés en version /1/ (jamais /latest/) : une analyse refaite donne le même résultat. */
export const MODEL_URLS = {
  pose: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task",
  face: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
  segmenter: "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite",
} as const;
export type FxModelKind = keyof typeof MODEL_URLS;

export const V_LONG = 1280;
/** Décodage pour l'analyse vidéo (px, grand côté). Photo : STILL_LONG_SIDE. */
export const ANALYSIS_LONG_SIDE = 720;
export const STILL_LONG_SIDE = 1280;
/** Cadence d'analyse : min(30, fps source) ; plage analysée > 60 s : min(15, fps). */
export const ANALYSIS_MAX_HZ = 30;
export const ANALYSIS_LONG_HZ = 15;
export const ANALYSIS_LONG_RANGE_S = 60;
/** Silhouette (segmenteur + profils) mesurée 1 échantillon sur 3 (10 Hz à 30 Hz), interpolée ensuite. */
export const SHAPE_EVERY = 3;
/** Média ≤ 120 s : analysé en entier ; sinon l'enveloppe des plages utilisées ± 3 s, au plus 180 s. */
export const ANALYSIS_WHOLE_MAX_S = 120;
export const ANALYSIS_RANGE_MAX_S = 180;
export const ANALYSIS_PAD_S = 3;

/** Tranches du torse (identiques à l'éditeur photo) : t = TOR_T0 + i·TOR_DT (épaules 0, hanches 1). */
export const TOR_T0 = -0.25;
export const TOR_DT = 0.025;
export const TOR_N = 73;
/** Échantillons par segment de membre ; un membre = 2 segments = LIMB_SAMPLES. */
export const LIMB_N = 13;
export const LIMB_SAMPLES = 26;
export const LIMBS = ["armL", "armR", "legL", "legR"] as const;
export type LimbId = (typeof LIMBS)[number];

/** Champ de déformation : cellules sur le grand côté (cellule = 4 V). */
export const FIELD_RES_V = 320;
/** Table des lignes (jambes / cou), comme l'éditeur photo. */
export const ROW_N = 2048;
/** Masques vivants (segmenteur) : grand côté en px. */
export const LIVE_MASK_SIZE = 256;
/** Atlas des traits du visage (yeux, lèvres…), carré, en px. */
export const FEATURE_ATLAS_SIZE = 256;

export const MAX_FX_JSON_BYTES = 8192;
export const MAX_SIDECAR_BYTES = 3_500_000;
export const MAX_SIDECAR_RAW_BYTES = 24_000_000;
export const MAX_SIDECAR_SAMPLES = 180 * 30 + 2;
export const MAX_SIDECAR_FRAMES = 180 * 60 + 2;
export const MAX_LUT_BYTES = 2_000_000;
export const MAX_LUT_SIZE = 65;

/** Garde-fous anti-plis (bornes par groupe, puis sur le composé). */
export const FOLD = {
  detMinBody: 0.55,
  shearMaxBody: 0.4,
  detMinFace: 0.8,
  shearMaxFace: 0.3,
  /** Lignes : dérivée minimale de y → y + row(y). */
  rowDerivMin: 0.8,
  detMinComposite: 0.5,
  shearMaxComposite: 0.45,
  /** Enveloppe temporelle des gains : σ en échantillons (rayon = ceil(3σ)). */
  gainSigma: 3,
} as const;

/** Réglages calibrés par le banc (scripts/fx-bench). Seul l'orchestrateur les change, après le banc. */
export interface FxCalibration {
  /** σ du grain de luminance à amount = 100, gris moyen, en unités gamma (0..1). */
  readonly grainGain: number;
  /** Rapport chroma / luma du grain à color = 100. */
  readonly grainChroma: number;
  /** Aperçu : ajouter header.media.tsOrigin au temps de <video> (navigateurs qui commencent à 0). */
  readonly previewAddTsOrigin: boolean;
  /** true : texImage2D direct des vidéos SDR (sinon copie 2D d'abord, conversion identique au rendu classique). */
  readonly directVideoUpload: boolean;
  /** "IMAGE" si le banc mesure plus d'1 image de retard du suivi VIDEO (changer = ANALYSIS_VERSION + 1). */
  readonly poseRunningMode: "VIDEO" | "IMAGE";
}
export const FX_CALIBRATION: FxCalibration = {
  // 27/10 : 0.06 / 0.45 donnait un grain trop présent et coloré sur la peau (relecture
  // visuelle des exports) — adouci ; le curseur Quantité permet toujours de remonter.
  grainGain: 0.045,
  grainChroma: 0.28,
  previewAddTsOrigin: false,
  directVideoUpload: false,
  poseRunningMode: "VIDEO",
};

/* ═══════════════════════ 2. Réglages d'un clip (ClipFx) ═══════════════════════ */
// Forme ENREGISTRÉE (canonique) : seules les valeurs différentes du défaut sont
// présentes ; une partie dont toutes les valeurs valent le défaut disparaît ;
// ClipFx absent = neutre. Plages, défauts et libellés : fx/schema/ranges.ts.
// Sens des curseurs = éditeur photo (photo-history.tsx BODY) : « + » = côté « hi ».

export type FxPart = "body" | "face" | "skin" | "color" | "lut" | "grain" | "film" | "detail" | "stabilize";
export const FX_PARTS: readonly FxPart[] = ["body", "face", "skin", "color", "lut", "grain", "film", "detail", "stabilize"];

/** -100..100, entiers. « + » : taille plus fine, hanches plus larges, poitrine plus grosse, ventre plus plat,
 *  cuisses plus fines, bras plus fins, épaules plus étroites, jambes plus longues, cou plus long, tête plus petite. */
export interface FxBody {
  waist?: number; hips?: number; breasts?: number; belly?: number; thighs?: number;
  arms?: number; shoulders?: number; legs?: number; neck?: number; head?: number;
  /** 0..100 (défaut 0 = comportement de l'éditeur photo) : protège le fond voisin du corps. */
  protect?: number;
}
export type FxBodyKey = Exclude<keyof FxBody, "protect">;
export const FX_BODY_KEYS: readonly FxBodyKey[] = ["waist", "hips", "breasts", "belly", "thighs", "arms", "shoulders", "legs", "neck", "head"];

/** -100..100. « + » : visage plus fin, mâchoire plus fine, menton plus long, yeux plus grands,
 *  nez plus fin, lèvres plus pleines, front plus petit. */
export interface FxFace { width?: number; jaw?: number; chin?: number; eyes?: number; nose?: number; lips?: number; forehead?: number }
export type FxFaceKey = keyof FxFace;
export const FX_FACE_KEYS: readonly FxFaceKey[] = ["width", "jaw", "chin", "eyes", "nose", "lips", "forehead"];

export type SkinLookId = "natural" | "creamy" | "dewy" | "velvet";
/** 0..100 sauf glow (-100 mat .. 100 éclat). texture = finesse gardée (défaut 60). look = repère d'interface. */
export interface FxSkin {
  smooth?: number; texture?: number; even?: number; conceal?: number; glow?: number; brighten?: number; shine?: number;
  teeth?: number; eyes?: number; circles?: number;
  /** -100..100: pale ↔ tan, masked strictly to skin (EV2). */
  tone?: number;
  /** -100..100: cool/rosy ↔ golden/warm, masked strictly to skin (EV2). */
  warmth?: number;
  look?: SkinLookId;
}

export type HueBand = "red" | "orange" | "yellow" | "green" | "aqua" | "blue" | "purple" | "magenta";
export const HUE_BANDS: readonly HueBand[] = ["red", "orange", "yellow", "green", "aqua", "blue", "purple", "magenta"];
/** Centres des bandes, en degrés de teinte OKLCh (dans l'ordre de HUE_BANDS). */
export const HUE_BAND_CENTERS: readonly number[] = [25, 55, 100, 140, 195, 255, 295, 335];
/** -100..100 chacun ; h → ±30°. */
export interface FxHsl { h?: number; s?: number; l?: number }
/** Teintes 0..360, quantités 0..100, balance -100..100. */
export interface FxSplit { shadowHue?: number; shadowSat?: number; highlightHue?: number; highlightSat?: number; balance?: number }
/** 2..8 points [x, y] dans [0,1], x strictement croissants. */
export type CurvePts = [number, number][];
export interface FxCurves { master?: CurvePts; r?: CurvePts; g?: CurvePts; b?: CurvePts; preset?: string }
/** Tous -100..100 ; exposition : EV = exposure / 50. */
export interface FxColor {
  exposure?: number; temperature?: number; tint?: number; contrast?: number; highlights?: number; shadows?: number;
  whites?: number; blacks?: number; vibrance?: number; saturation?: number;
  hsl?: Partial<Record<HueBand, FxHsl>>;
  split?: FxSplit;
  curves?: FxCurves;
}
/** LUT importée : id = sha256 hex des octets FXL1 (contenu adressé, global). */
export interface FxLut { id: string; name: string; size: number; intensity?: number }

export type GrainResponse = "film" | "flat" | "shadows";
export type GrainCadence = 30 | 24 | 18 | 12;
export const GRAIN_CADENCES: readonly GrainCadence[] = [30, 24, 18, 12];
/** 0..100. Taille de cellule = (1.5 + 2.5·size/100) px pour un cadre de 1080 de petit côté (jamais < 1.5 px). */
export interface FxGrain { amount?: number; size?: number; roughness?: number; color?: number; response?: GrainResponse; cadence?: GrainCadence }

/** 0..100 sauf vignette (-100..100), leakHue (0..360), leakSeed (0..9999). */
export interface FxFilm {
  fade?: number; bloom?: number; bloomRadius?: number; bloomThreshold?: number; halation?: number; aberration?: number;
  vignette?: number; vignetteFeather?: number; vignetteRoundness?: number;
  leak?: number; leakHue?: number; leakSpeed?: number; leakSeed?: number;
}
/** sharpen, denoise 0..100 ; clarity -100..100 ; protectSkin (défaut true). */
export interface FxDetail { sharpen?: number; clarity?: number; denoise?: number; protectSkin?: boolean }

export type StabMode = "off" | "smooth" | "lock";
export type StabTarget = "face" | "body";
/** strength 0..100 (50), maxZoom 0..20 % (10), rotation (false), target (face). */
export interface FxStabilize { mode?: StabMode; target?: StabTarget; strength?: number; maxZoom?: number; rotation?: boolean }

export interface ClipFx {
  v?: 1;
  /** false = retouche en pause (valeurs gardées, rendu classique). */
  on?: boolean;
  /** Dernière carte appliquée (repère d'interface ; les valeurs font foi). */
  preset?: string;
  body?: FxBody; face?: FxFace; skin?: FxSkin; color?: FxColor; lut?: FxLut;
  grain?: FxGrain; film?: FxFilm; detail?: FxDetail; stabilize?: FxStabilize;
}

/** Modification : chaque partie fusionnée clé par clé (hsl par bande, split fusionné, courbes remplacées) ; null retire. */
export interface ClipFxPatch {
  on?: boolean;
  preset?: string | null;
  body?: FxBody | null;
  face?: FxFace | null;
  skin?: FxSkin | null;
  color?: (Omit<FxColor, "hsl" | "split" | "curves"> & { hsl?: Partial<Record<HueBand, FxHsl>> | null; split?: FxSplit | null; curves?: FxCurves | null }) | null;
  lut?: FxLut | { intensity: number } | null;
  grain?: FxGrain | null;
  film?: FxFilm | null;
  detail?: FxDetail | null;
  stabilize?: FxStabilize | null;
}

/** Une ligne de FX_RANGES (fx/schema/ranges.ts) : la seule source des plages, défauts, libellés et noms MCP. */
export interface FxRangeSpec {
  /** "body.waist", "color.hsl.red.h", "color.split.shadowHue", "grain.cadence"… */
  path: string;
  part: FxPart;
  kind: "int" | "number" | "bool" | "enum";
  min?: number;
  max?: number;
  step?: number;
  def: number | boolean | string;
  values?: readonly (string | number)[];
  /** Libellé anglais à majuscule (« Body waist »), utilisé dans les erreurs. */
  label: string;
  /** Nom snake_case pour le connecteur Claude (« bloom_radius », « protect_background »…). */
  snake: string;
}

export type FxAnalysisLevel = "face" | "body";

/** Ce dont un ClipFx a besoin (fx/schema/needs.ts fxNeeds). */
export interface FxNeeds {
  /** Au moins un effet visible. */
  active: boolean;
  /** Analyse requise pour un export exact (null = aucune). body inclut face. */
  level: FxAnalysisLevel | null;
  /** Corps, lignes ou visage déformés. */
  geometry: boolean;
  /** Stabilisation active (vidéo seulement). */
  stabilize: boolean;
  /** Masques des traits du visage (dents, yeux, cernes, exclusion pour la peau). */
  features: boolean;
  /** Masque vivant du segmenteur (peau, cheveux, personne). */
  liveMask: boolean;
  lut: boolean;
  parts: FxPart[];
}

/* ═══════════════════════ 3. Repères MediaPipe ═══════════════════════ */

/** Pose (33 points) : indices utilisés. L/R = côté de la personne. */
export const POSE = {
  nose: 0, earL: 7, earR: 8, shL: 11, shR: 12, elL: 13, elR: 14, wrL: 15, wrR: 16, idxL: 19, idxR: 20,
  hpL: 23, hpR: 24, knL: 25, knR: 26, anL: 27, anR: 28, heelL: 29, heelR: 30, toeL: 31, toeR: 32,
} as const;
export const POSE_N = 33;

/** Boucles du maillage du visage (indices MediaPipe 0..477), vérifiées par le banc contre
 *  FaceLandmarker.FACE_LANDMARKS_* de tasks-vision 1.1.0. */
export const FACE_LOOPS = {
  oval: [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109],
  lipsOuter: [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185],
  lipsInner: [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191],
  eyeR: [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
  eyeL: [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466],
  browR: [46, 53, 52, 65, 55, 70, 63, 105, 66, 107],
  browL: [276, 283, 282, 295, 285, 300, 293, 334, 296, 336],
  irisR: [468, 469, 470, 471, 472],
  irisL: [473, 474, 475, 476, 477],
  nose: [1, 2, 4, 5, 6, 168, 195, 197, 98, 327, 129, 358, 48, 278, 64, 294],
} as const;
export type FaceLoop = keyof typeof FACE_LOOPS;
export const FACE_LOOP_ORDER: readonly FaceLoop[] = ["oval", "lipsOuter", "lipsInner", "eyeR", "eyeL", "browR", "browL", "irisR", "irisL", "nose"];
/** Sous-ensemble stocké, dans cet ordre exact (format FXA1) : 154 points. */
export const FACE_IDX: readonly number[] = FACE_LOOP_ORDER.reduce<number[]>((acc, k) => acc.concat(FACE_LOOPS[k] as readonly number[]), []);
export const FACE_N = FACE_IDX.length;
/** Contour de la mâchoire (tous dans « oval »), de l'oreille droite à la gauche. */
export const JAW_MESH: readonly number[] = [234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323, 454];
/** Position d'un indice MediaPipe dans FACE_IDX (−1 si absent). */
export function faceSlot(meshIndex: number): number {
  return FACE_IDX.indexOf(meshIndex);
}

/* ═══════════════════════ 4. Fichier d'analyse FXA1 ═══════════════════════ */
// Disposition (petit-boutiste) :
//   0  "FXA1" | 4 u16 FXA_FORMAT_VERSION | 6 u16 flags (bit0 gzip = 1, bit1 source HDR)
//   8  u32 N | 12 N octets JSON UTF-8 (FxaHeader, clés dans l'ordre de l'interface) | zéros jusqu'à un multiple de 4
//   .. u32 payloadBytes | u32 rawBytes | u32 crc32(raw) | payload = gzip(raw)
//   raw = frameTs (f32 × header.frames) puis chaque canal de header.channels, dims-major (dims × n) ;
//   i16/u8 : q = round((x − offset)/scale), codés en écart dans le temps (d[0]=q[0], d[k]=q[k]−q[k−1], modulo 2^16/2^8).
// Pas de masque dans le fichier. Même FxAnalysisData → mêmes octets (createdAt est une entrée).

export type FxaChannelId =
  | "ts" | "faceGate" | "face" | "faceAngles" | "faceSize"
  | "gate" | "view" | "pose" | "poseVis" | "axis" | "scaleT" | "angle" | "twth" | "tor" | "torA" | "limb" | "head" | "ext";
export interface FxaChannelSpec { id: FxaChannelId; dims: number; type: "f32" | "i16" | "u8"; scale: number; offset: number }

/** Canaux du niveau « face » (dans cet ordre). */
export const FXA_CHANNELS_FACE: readonly FxaChannelSpec[] = [
  { id: "ts", dims: 1, type: "f32", scale: 1, offset: 0 },
  { id: "faceGate", dims: 1, type: "u8", scale: 1 / 255, offset: 0 },
  // x0,y0,x1,y1… (V) dans l'ordre FACE_IDX.
  { id: "face", dims: 2 * FACE_N, type: "i16", scale: 0.05, offset: 640 },
  // yaw, pitch, roll (rad).
  { id: "faceAngles", dims: 3, type: "i16", scale: 1e-4, offset: 0 },
  // iod (distance entre centres des iris 468–473), faceH (|P10 − P152|), en V.
  { id: "faceSize", dims: 2, type: "i16", scale: 0.05, offset: 0 },
];
/** Canaux du niveau « body » : ceux du visage puis ceux-ci (dans cet ordre). */
export const FXA_CHANNELS_BODY_EXTRA: readonly FxaChannelSpec[] = [
  { id: "gate", dims: 1, type: "u8", scale: 1 / 255, offset: 0 },
  // side, back, facing01 (facing = 2·v − 1), partial, legL, legR, open — poids continus 0..1.
  { id: "view", dims: 7, type: "u8", scale: 1 / 255, offset: 0 },
  { id: "pose", dims: 2 * POSE_N, type: "i16", scale: 0.05, offset: 640 },
  { id: "poseVis", dims: POSE_N, type: "u8", scale: 1 / 255, offset: 0 },
  // S.x, S.y (milieu des épaules), Hc.x, Hc.y (milieu des hanches, prédit si hors cadre).
  { id: "axis", dims: 4, type: "i16", scale: 0.05, offset: 640 },
  // T (longueur du torse), sw (largeur d'épaules retenue).
  { id: "scaleT", dims: 2, type: "i16", scale: 0.05, offset: 0 },
  // Angle de l'axe du torse (rad, atan2 de Hc − S).
  { id: "angle", dims: 1, type: "i16", scale: 1e-4, offset: 0 },
  // tw (taille), th (hanches), en t de tranche.
  { id: "twth", dims: 2, type: "i16", scale: 1e-4, offset: 0 },
  // [côté 0=gauche image, 1=droite][tranche 0..72][e, g, o, m] → ((côté·73 + i)·4 + f), V.
  { id: "tor", dims: 2 * TOR_N * 4, type: "i16", scale: 0.05, offset: 0 },
  // [côté][tranche] poids « attaché » a.
  { id: "torA", dims: 2 * TOR_N, type: "u8", scale: 1 / 255, offset: 0 },
  // [membre LIMBS][échantillon 0..25][a, b, ma, mb] → ((l·26 + s)·4 + f), V.
  { id: "limb", dims: 4 * LIMB_SAMPLES * 4, type: "i16", scale: 0.05, offset: 0 },
  // c.x, c.y, r, p.x, p.y (r = 0 : pas de tête mesurée).
  { id: "head", dims: 5, type: "i16", scale: 0.05, offset: 640 },
  // top, bot (étendue verticale de la personne).
  { id: "ext", dims: 2, type: "i16", scale: 0.05, offset: 640 },
];
export function fxaChannels(level: FxAnalysisLevel): readonly FxaChannelSpec[] {
  return level === "body" ? FXA_CHANNELS_FACE.concat(FXA_CHANNELS_BODY_EXTRA) : FXA_CHANNELS_FACE;
}

export interface FxaShot {
  k0: number; k1: number; t0: number; t1: number;
  /** Plan fixe : lignes du fond calculées une fois sur une plaque de fond médiane. */
  static: boolean;
  /** Lignes du fond [x à y0, y0, y1, pente dx/dy] × ≤ 80, en V, à plat. */
  lines: number[];
}
export interface FxaHeader {
  v: number;                                    // ANALYSIS_VERSION
  engine: typeof FX_ENGINE_ID;
  level: FxAnalysisLevel;
  models: { vision: typeof MEDIAPIPE_VERSION; face: string; pose?: string; seg?: string };
  delegate: "GPU" | "CPU";
  runningMode: "VIDEO" | "IMAGE";
  media: {
    w: number; h: number;                       // affichage (rotation appliquée), px
    // tsOrigin : premier horodatage de la piste VIDÉO (s), celui des images de frameTs.
    dur: number; fps: number; hdr: boolean; tsOrigin: number; rotation: 0 | 90 | 180 | 270;
    colorSpace?: { primaries?: string; transfer?: string; matrix?: string; fullRange?: boolean };
  };
  space: { L: typeof V_LONG; W: number; H: number };
  t0: number; t1: number;                       // plage couverte (s, temps du média)
  rate: number;                                 // Hz visés (0 = photo)
  n: number;                                    // échantillons
  frames: number;                               // horodatages d'images stockés
  shots: FxaShot[];
  channels: FxaChannelSpec[];
  stats: { coverage: number; faceCoverage: number; ms: number };
  createdAt: string;
}
/** Contenu décodé (ou à encoder) d'un FXA1. Canaux en Float32Array dims-major. */
export interface FxAnalysisData {
  header: FxaHeader;
  frameTs: Float64Array;
  channels: Partial<Record<FxaChannelId, Float32Array>>;
}

/* ═══════════════════════ 5. Analyse à l'exécution ═══════════════════════ */

export type Vec2 = [number, number];
export interface FxSampleRef { k0: number; k1: number; a: number; shot: number }

/** Un échantillon du corps (instantané v2 de l'éditeur photo, en V et lissé). */
export interface BodySnapshot {
  k: number; t: number;
  gate: number;
  views: { side: number; back: number; facing: number; partial: number; legL: number; legR: number; open: number };
  S: Vec2; Hc: Vec2; T: number; sw: number; angle: number; tw: number; th: number;
  lm: Float32Array;      // 2·POSE_N
  vis: Float32Array;     // POSE_N
  tor: { e: Float32Array; g: Float32Array; o: Float32Array; m: Float32Array; a: Float32Array }; // [côté·TOR_N + i]
  limb: { a: Float32Array; b: Float32Array; ma: Float32Array; mb: Float32Array };                // [l·LIMB_SAMPLES + s]
  head: { c: Vec2; r: number; p: Vec2 } | null;
  top: number; bot: number;
  /** Lignes du fond du plan : [x à y0, y0, y1, pente] × n, en V. */
  lines: Float32Array;
}
/** Un échantillon du visage (V, lissé). */
export interface FaceSnapshot {
  k: number; t: number;
  gate: number;
  pts: Float32Array;     // 2·FACE_N, ordre FACE_IDX
  yaw: number; pitch: number; roll: number;
  iod: number; faceH: number;
}

/** Analyse chargée (fx/sidecar/track.ts). Toutes les méthodes sont pures et synchrones. */
export interface FxAnalysis {
  /** `${level}:${crc32 hex du brut}` — identité du contenu (clés de cache). */
  readonly id: string;
  readonly header: FxaHeader;
  readonly level: FxAnalysisLevel;
  readonly n: number;
  readonly ts: Float64Array;
  readonly frameTs: Float64Array;
  channel(id: FxaChannelId): Float32Array | null;
  /** Plus grand horodatage d'image ≤ t + 1e-3 (même règle que ForwardReader.prepare), sinon le premier. */
  snapFrame(t: number): number;
  /** Échantillons encadrant l'image (jamais à cheval sur une coupe) ; null hors de [t0, t1]. */
  sampleAt(frameTime: number): FxSampleRef | null;
  covers(t0: number, t1: number): boolean;
  body(k: number): BodySnapshot | null;
  face(k: number): FaceSnapshot | null;
  /** Visage interpolé (Catmull-Rom dans le plan) à l'instant de l'image. */
  faceAt(frameTime: number): FaceSnapshot | null;
}

export type AnalysisStage = "models" | "decode" | "analyze" | "smooth" | "encode";
export interface AnalyzeOptions {
  level: FxAnalysisLevel;
  /** Plages à couvrir (s) ; absent = tout le média (≤ ANALYSIS_WHOLE_MAX_S). */
  ranges?: [number, number][];
  signal?: AbortSignal;
  onProgress?: (p: number, stage: AnalysisStage) => void;
  delegate?: "GPU" | "CPU";
  createdAt?: string;
}
export interface AnalysisFrame { image: TexImageSource; timestamp: number }
export interface AnalysisFrameInfo {
  width: number; height: number; duration: number; fps: number;
  rotation?: 0 | 90 | 180 | 270; hdr?: boolean; tsOrigin?: number; still?: boolean;
}
/** Analyse (moteur complet seulement). Renvoie les octets FXA1. */
export interface FxAnalyzer {
  analyze(src: Blob | ImageBitmap, opts: AnalyzeOptions): Promise<Uint8Array>;
  /** Images venues de n'importe quel décodeur (outil tiers), dans l'ordre de présentation. */
  analyzeFrames(frames: AsyncIterable<AnalysisFrame>, info: AnalysisFrameInfo, opts: AnalyzeOptions): Promise<Uint8Array>;
  /** Pause entre deux images (lecture en cours sur téléphone). */
  pause(on: boolean): void;
  dispose(): void;
}
export type FxAnalysisState =
  | "idle" | "queued" | "models" | "analyzing" | "paused" | "ready"
  | "no-person" | "no-face" | "too-long" | "error" | "local-only" | "unavailable";
export interface FxMediaStatus {
  state: FxAnalysisState;
  level: FxAnalysisLevel | null;
  /** 0..1 pendant models / analyzing. */
  progress: number;
  /** Phrase anglaise prête à afficher (t()). */
  message?: string;
  /** Plan anti-plis en cours (aperçu provisoire « Optimizing… »). */
  planPending?: boolean;
  /** Source sans CORS : retouche invisible dans l'aperçu tant que la copie locale n'est pas prête. */
  tainted?: boolean;
}

/* ═══════════════════════ 6. Cache et stockage partagé des analyses ═══════════════════════ */

export type MediaIdentity =
  | { kind: "r2"; key: string }
  | { kind: "ct"; contentId: string }
  | { kind: "local"; fileKey: string };
export interface SidecarListing { level: FxAnalysisLevel; t0: number; t1: number; size: number; url: string }
/** Côté hôte (CRM : /api/editor/fx/analysis). Écriture UNE fois : "exists" = un autre appareil a gagné. */
export interface SidecarRemote {
  list(mediaId: string): Promise<SidecarListing[] | "local-only">;
  put(mediaId: string, bytes: Uint8Array): Promise<{ status: "created" } | { status: "exists"; url: string } | { status: "local-only" }>;
}
export interface SidecarNeed { mediaId: string; identity: MediaIdentity | null; level: FxAnalysisLevel; t0: number; t1: number }
/** fx/cache/store.ts : mémoire → IndexedDB « ascensus-fx-v1 » → distant → calcul. */
export interface FxSidecarCache {
  /** Synchrone, mémoire seulement. */
  peek(need: SidecarNeed): FxAnalysis | null;
  /** Sans calcul : mémoire → IndexedDB → distant. */
  resolve(need: SidecarNeed, signal?: AbortSignal): Promise<FxAnalysis | null>;
  /** resolve, sinon calcule, enregistre, publie (et adopte le gagnant si "exists"). Une seule tâche par besoin. */
  ensure(need: SidecarNeed, compute: (signal: AbortSignal) => Promise<Uint8Array>, signal?: AbortSignal): Promise<FxAnalysis>;
  /** Média local devenu R2 (même mediaId) : copie les entrées et les publie. */
  alias(mediaId: string, from: MediaIdentity, to: MediaIdentity): Promise<void>;
  /** Une analyse a changé (gagnant adopté, téléchargement fini). */
  subscribe(fn: (mediaId: string) => void): () => void;
  /** Renvoie les envois en attente (hors ligne). */
  flush(): Promise<void>;
}

/* ═══════════════════════ 7. Géométrie ═══════════════════════ */

export type FxGainGroup = "body" | "rows" | "face";
export interface SampleGains { body: number; rows: number; face: number; composite: number }
export interface FieldMetrics { minDet: number; maxShear: number; maxDispV: number; minRowDeriv: number }
/** Produits d'un échantillon (fx/warp/build.ts buildSample), gains compris. */
export interface SampleProducts {
  analysisId: string;
  k: number;
  geoHash: string;
  gainsKey: string;
  /** Grille du champ : gw × gh nœuds, pas = V_LONG / FIELD_RES_V. */
  gw: number; gh: number;
  /** Déplacement « où lire la source » en uv : [dx/W_v, dy/H_v] par nœud ; null = rien ne bouge. */
  field: Float32Array | null;
  /** ROW_N décalages Δy/H_v (lignes : jambes, cou) ; null = aucun. */
  row: Float32Array | null;
  gains: SampleGains;
  metrics: FieldMetrics;
}
/** Chemin de stabilisation par échantillon (V, rad), zoom constant pour tout le média. */
export interface StabPath {
  target: StabTarget;
  zoom: number;
  /** Atténuation globale (cap de zoom atteint). */
  k: number;
  dx: Float32Array; dy: Float32Array; dth: Float32Array;
  /** Centre suivi (V) par échantillon. */
  cx: Float32Array; cy: Float32Array;
}
/** Plan d'un (média analysé, réglages de géométrie) : enveloppes des gains + stabilisation. Indépendant du clip. */
export interface FxClipPlan {
  key: string;
  analysisId: string;
  geoHash: string;
  stabHash: string;
  gains: { body: Float32Array; rows: Float32Array; face: Float32Array; composite: Float32Array };
  stab: StabPath | null;
  /** Hauteur médiane du visage (V) sur le média ; 0 sans visage. */
  faceMedianV: number;
}
/** 2×3 affine, ordre de setTransform : x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Affine2x3 = [number, number, number, number, number, number];
/** Mouvement V→V entre deux instants (similitude du torse ou du visage), pour recaler un masque. */
export type MaskMotion = (tFrom: number, tTo: number) => Affine2x3 | null;

/* ═══════════════════════ 8. Masques vivants ═══════════════════════ */

/** Masque du segmenteur en espace source (orientation d'affichage), grand côté LIVE_MASK_SIZE.
 *  RGBA8 : R peau (corps + visage), G personne (1 − fond), B cheveux, A peau du visage. */
export interface LiveMask { w: number; h: number; data: Uint8Array; t: number; version: number }
/** Segmenteur IMAGE partagé (ex. celui du Détourage), forme minimale de tasks-vision. */
export interface SegmenterLike {
  segment(image: TexImageSource): {
    confidenceMasks?: { width: number; height: number; getAsFloat32Array(): Float32Array; close(): void }[];
    close?(): void;
  };
}
export interface LiveMaskProvider {
  status(): "idle" | "loading" | "ready" | "error" | "unavailable";
  /** Synchrone : dernier masque (recalé par `motion`), lance un calcul si dû ; null si aucun. */
  preview(layerKey: string, frameTime: number, image: CanvasImageSource | null, motion?: MaskMotion | null): LiveMask | null;
  /** Export : masque exact de cette image, lissé par la même règle EMA. */
  exact(layerKey: string, frameTime: number, image: CanvasImageSource | null, motion?: MaskMotion | null): Promise<LiveMask | null>;
  reset(layerKey?: string): void;
  /** Nouveau masque d'aperçu prêt → redessiner. */
  subscribe(fn: () => void): () => void;
}

/* ═══════════════════════ 9. LUT ═══════════════════════ */
// FXL1 (petit-boutiste) : "FXL1" | u16 FXL_FORMAT_VERSION | u16 N | f32×3 domainMin | f32×3 domainMax |
// N³ × RGB en demi-flottants IEEE (R le plus rapide, puis G, puis B). Taille 32 + 6·N³. id = sha256 hex.

export interface FxLutData {
  size: number;
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  /** Demi-flottants RGB, size³ × 3. */
  data: Uint16Array;
  title?: string;
}
export interface FxLutHandle { id: string; size: number }

/* ═══════════════════════ 10. Moteur (rendu GPU) ═══════════════════════ */

export interface NRect { x: number; y: number; w: number; h: number }
export interface PxRect { sx: number; sy: number; sw: number; sh: number }
export type FxEngineStatus = "idle" | "compiling" | "ready" | "lost" | "unsupported";
export type FxOptionalPass = "bloom" | "cas" | "aberration";
export interface FxCaps {
  webgl2: boolean;
  /** "16f" : cibles RGBA16F (EXT_color_buffer_float) ; "8" : RGBA8 + tramage. */
  tier: "16f" | "8";
  offscreen: boolean;
  maxTexture: number;
  parallelCompile: boolean;
  /** Passes facultatives qui n'ont pas compilé sur ce pilote. */
  disabled: FxOptionalPass[];
}
export interface FxRenderRequest {
  /** Cache de textures par calque (ex. `${itemId}|preview`). */
  key: string;
  mode: "preview" | "export";
  /** Image après incrustation / détourage. */
  source: CanvasImageSource;
  /** Partie de `source` à utiliser (px de source). */
  sourceCrop: PxRect;
  /** Partie du média ENTIER que `source` montre (média entier = {0,0,1,1} ; après incrustation = recadrage du clip). */
  srcRect: NRect;
  /** Partie du média montrée par le calque (recadrage du clip, sinon le média entier). */
  region: NRect;
  /** Taille d'affichage du média entier (px). */
  mediaSize: { w: number; h: number };
  /** Taille de traitement (px). */
  out: { w: number; h: number };
  /** Cadre de destination ; toFrame : px de sortie (origine en haut à gauche) → px du cadre. */
  frame: { w: number; h: number; toFrame: Affine2x3 };
  fx: ClipFx;
  analysis: FxAnalysis | null;
  /** null = gains instantanés (aperçu en attendant le plan) ; l'export passe toujours un plan. */
  plan: FxClipPlan | null;
  /** Horodatage média de l'image dans `source` (s) — jamais layer.sourceTime. */
  frameTime: number;
  /** Temps de la timeline (s) : graines du grain et des fuites de lumière. */
  timelineTime: number;
  mask: LiveMask | null;
  lut: FxLutHandle | null;
  still: boolean;
}
export type FxWarning = "analysis-missing" | "plan-pending" | "mask-missing" | "lut-missing" | "features-missing" | "pass-disabled";
export type FxFailReason = "neutral" | "not-ready" | "context-lost" | "unsupported" | "tainted";
export type FxRenderOutcome =
  | { ok: true; canvas: OffscreenCanvas | HTMLCanvasElement; crop: PxRect; warnings: FxWarning[] }
  | { ok: false; reason: FxFailReason; warnings: FxWarning[] };

/** Client du Worker fx (analyse, masques, plans). available = false → tout tourne sur le fil principal. */
export interface FxWorkerClient {
  readonly available: boolean;
  analyze(src: Blob | ImageBitmap, opts: Omit<AnalyzeOptions, "signal" | "onProgress">, onProgress?: (p: number, stage: AnalysisStage) => void, signal?: AbortSignal): Promise<Uint8Array>;
  /** Masque d'une image (≤ LIVE_MASK_SIZE) ; null si le segmenteur manque. */
  segment(image: ImageBitmap): Promise<{ w: number; h: number; data: Uint8Array } | null>;
  plan(analysisId: string, bytes: Uint8Array, fx: ClipFx, signal?: AbortSignal): Promise<FxClipPlan>;
  sample(analysisId: string, bytes: Uint8Array | null, k: number, fx: ClipFx, gains: SampleGains): Promise<SampleProducts>;
  pauseAnalysis(on: boolean): void;
  terminate(): void;
}

export interface FxEngineOptions {
  canvas?: OffscreenCanvas | HTMLCanvasElement;
  maxGpuBytes?: number;
  /** Écran tactile (iPhone) : budgets réduits, pas de segmentation sur le fil principal pendant la lecture. */
  touch?: boolean;
  /** Worker fx (moteur complet). null = pas de Worker. */
  workerFactory?: (() => Worker) | null;
  /** Segmenteur IMAGE partagé, pour le repli sur le fil principal. `delegate` : celui que le moteur
   *  demande (« CPU » quand un plantage du GPU a été constaté sur cet appareil) ; à suivre si possible. */
  segmenter?: (o?: { delegate: "GPU" | "CPU" }) => Promise<SegmenterLike | null>;
  mediapipe?: { cdn?: string; models?: Partial<Record<FxModelKind, string>>; delegate?: "GPU" | "CPU" };
  onStatus?: (s: FxEngineStatus) => void;
  log?: (event: string, data?: Record<string, unknown>) => void;
}
export interface FxEngine {
  readonly status: FxEngineStatus;
  /** Contexte et programmes de base prêts (false = WebGL2 indisponible). */
  ready(): Promise<boolean>;
  caps(): FxCaps;
  /** Ressource prête (plan, échantillon, LUT, contexte rétabli) → redessiner. */
  subscribe(fn: () => void): () => void;
  loadAnalysis(bytes: Uint8Array | ArrayBuffer): Promise<FxAnalysis>;
  plans: {
    peek(an: FxAnalysis, fx: ClipFx): FxClipPlan | null;
    ensure(an: FxAnalysis, fx: ClipFx, signal?: AbortSignal): Promise<FxClipPlan>;
  };
  luts: {
    get(id: string): FxLutHandle | null;
    add(data: FxLutData | Uint8Array): Promise<FxLutHandle>;
    ensure(id: string, fetchBytes: () => Promise<Uint8Array | null>): Promise<FxLutHandle | null>;
  };
  /** Prépare les produits des échantillons de [frameTime, frameTime + ahead images] (l'export l'attend). */
  prefetch(an: FxAnalysis, fx: ClipFx, plan: FxClipPlan | null, frameTime: number, ahead?: number): Promise<void>;
  /** Synchrone. Le canvas rendu ne vaut que jusqu'à l'appel suivant. */
  render(req: FxRenderRequest): FxRenderOutcome;
  /** Raccourci de l'intégration tierce (D14) : média entier, sortie outW×outH = cadre. */
  renderFrame(source: CanvasImageSource, params: ClipFx, analysis: FxAnalysis | null, t: number, outW: number, outH: number, opts?: Partial<FxRenderRequest>): FxRenderOutcome;
  /** Moteur complet seulement (fx/full.ts). */
  readonly analyzer: FxAnalyzer | null;
  readonly masks: LiveMaskProvider | null;
  /** D14 : analyse un fichier (moteur complet). */
  analyzeMedia?(src: Blob | File | ImageBitmap, onProgress?: (p: number, stage: AnalysisStage) => void, opts?: Partial<AnalyzeOptions>): Promise<FxAnalysis>;
  /** Libère les cibles d'aperçu (avant un export) et rétrécit le canvas. */
  trim(): void;
  dispose(): void;
}

/* ═══════════════════════ 11. Erreurs ═══════════════════════ */
// Messages anglais à majuscule, < 300 caractères, sans null/undefined/token/storage/fetch (explain() du MCP).

/** Export : réessayer cette image (contexte perdu, ressource pas prête). */
export class FxRetryableError extends Error {
  readonly code: string;
  constructor(message: string, code = "retry") {
    super(message);
    this.name = "FxRetryableError";
    this.code = code;
  }
}
/** Export : arrêter avec ce message (WebGL2 absent, LUT introuvable, analyse impossible). */
export class FxFatalError extends Error {
  readonly code: string;
  constructor(message: string, code = "fatal") {
    super(message);
    this.name = "FxFatalError";
    this.code = code;
  }
}
export class FxSidecarError extends Error {
  readonly reason: "corrupt" | "outdated" | "too-large";
  constructor(reason: "corrupt" | "outdated" | "too-large", message?: string) {
    super(message ?? (reason === "outdated" ? "This analysis is outdated." : reason === "too-large" ? "This analysis is too large." : "The analysis file is invalid."));
    this.name = "FxSidecarError";
    this.reason = reason;
  }
}

/* ═══════════════════════ 12. Petits utilitaires purs partagés ═══════════════════════ */

let CRC_TABLE: Uint32Array | null = null;
/** CRC-32 (IEEE 802.3). */
export function crc32(bytes: Uint8Array): number {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** FNV-1a 32 bits d'une chaîne, en hexadécimal (8 caractères). */
export function fnv1a32(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
/** JSON aux clés triées (empreintes stables). */
export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`).join(",")}}`;
}
/** Générateur déterministe (mulberry32), valeurs dans [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
