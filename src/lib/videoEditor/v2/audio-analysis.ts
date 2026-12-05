// Éditeur vidéo v2 — analyse du son (étape 2, « parité Edits »).
//
// Fonctions PURES sur des échantillons PCM mono (Float32Array) : aucun accès
// au DOM, testées en Node avec des signaux synthétiques. Le décodage (fichier →
// PCM) se fait côté navigateur (components/dashboard/editor-v2/audio-tools.ts),
// une seule fois par média.
//
//   - detectSilences : enveloppe RMS (fenêtres de 20 ms, pas de 10 ms), seuil
//     en dBFS, silence retenu à partir de 0,35 s, 0,08 s gardés de chaque côté
//     de la parole (une coupe « au ras » mange les attaques des mots).
//   - silenceCuts : silences (temps SOURCE d'un média) → plages de la timeline
//     à retirer sur la piste principale (ops.removeRanges, une étape d'annulation).
//   - detectBeats : repères de beat par détection d'attaques (« onsets ») sur
//     l'énergie : différence positive du log-RMS, seuil adaptatif (moyenne +
//     k × écart-type sur ~0,5 s), maxima locaux espacés d'au moins 0,2 s.
//
// Gratuit et local : rien ne part sur un serveur.
import { type MediaItem, type Project, itemEnd } from "./model";
import { MIN_DURATION } from "./ops";

export interface TimeRange {
  start: number;
  end: number;
}

export interface Envelope {
  /** Niveau RMS de chaque fenêtre, en dBFS (≤ 0 ; -120 = silence numérique). */
  db: Float32Array;
  /** Pas entre deux fenêtres (s). La fenêtre i couvre [i × hop, i × hop + win]. */
  hop: number;
  win: number;
}

const FLOOR_DB = -120;

/** Enveloppe RMS en dBFS. */
export function rmsEnvelope(pcm: Float32Array, rate: number, win = 0.02, hop = 0.01): Envelope {
  const W = Math.max(1, Math.round(win * rate));
  const H = Math.max(1, Math.round(hop * rate));
  const n = pcm.length >= W ? Math.floor((pcm.length - W) / H) + 1 : pcm.length > 0 ? 1 : 0;
  const db = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = i * H;
    const b = Math.min(pcm.length, a + W);
    let sum = 0;
    for (let k = a; k < b; k++) sum += pcm[k] * pcm[k];
    const rms = Math.sqrt(sum / Math.max(1, b - a));
    db[i] = rms > 1e-6 ? Math.max(FLOOR_DB, 20 * Math.log10(rms)) : FLOOR_DB;
  }
  return { db, hop: H / rate, win: W / rate };
}

function percentile(values: Float32Array, q: number): number {
  if (!values.length) return FLOOR_DB;
  const sorted = Float32Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];
}

/** Seuil automatique : 26 dB sous le niveau de la parole (95e centile),
 *  borné entre -55 et -28 dBFS. Une voix enregistrée près du micro est vers
 *  -20/-10 dBFS, le bruit d'une pièce vers -60/-50. */
export function autoThreshold(env: Envelope): number {
  const loud = percentile(env.db, 0.95);
  return Math.min(-28, Math.max(-55, loud - 26));
}

export interface SilenceOptions {
  /** Seuil (dBFS) ; défaut : autoThreshold. */
  thresholdDb?: number;
  /** Durée minimale d'un silence (s). */
  minSilence?: number;
  /** Silence gardé de chaque côté de la parole (s). */
  padding?: number;
}

export const SILENCE_DEFAULTS = { minSilence: 0.35, padding: 0.08 } as const;

/** Silences à retirer (s, relatifs au début du PCM), déjà raccourcis de la
 *  marge de chaque côté. Un silence en tout début (ou fin) n'est raccourci que
 *  du côté de la parole. */
export function detectSilences(pcm: Float32Array, rate: number, opts: SilenceOptions = {}): TimeRange[] {
  const env = rmsEnvelope(pcm, rate);
  return silencesFromEnvelope(env, pcm.length / rate, opts);
}

export function silencesFromEnvelope(env: Envelope, total: number, opts: SilenceOptions = {}): TimeRange[] {
  const thr = opts.thresholdDb ?? autoThreshold(env);
  const minSil = opts.minSilence ?? SILENCE_DEFAULTS.minSilence;
  const pad = opts.padding ?? SILENCE_DEFAULTS.padding;
  const out: TimeRange[] = [];
  const n = env.db.length;
  // Une fenêtre est « parlée » si elle dépasse le seuil ; la parole s'étend
  // sur toute la fenêtre (win), le silence commence après elle.
  let runStart: number | null = null;
  const close = (a: number, b: number) => {
    if (b - a < minSil - 1e-9) return;
    const s = a <= 1e-9 ? 0 : a + pad;
    const e = b >= total - 1e-9 ? total : b - pad;
    if (e - s > 0.02) out.push({ start: round3(s), end: round3(e) });
  };
  for (let i = 0; i < n; i++) {
    const loud = env.db[i] > thr;
    if (!loud && runStart === null) runStart = i === 0 ? 0 : (i - 1) * env.hop + env.win;
    if (loud && runStart !== null) {
      close(runStart, Math.max(runStart, i * env.hop));
      runStart = null;
    }
  }
  if (runStart !== null) close(runStart, total);
  return out;
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

/** Somme des durées. */
export const totalLength = (ranges: readonly TimeRange[]): number => ranges.reduce((a, r) => a + (r.end - r.start), 0);

// ── Silences → plages de la timeline ────────────────────────────────────

export interface TimelineCut {
  /** Élément de la piste principale concerné. */
  id: string;
  /** Plage de la timeline (s). */
  from: number;
  to: number;
}

/** Éléments de la piste principale dont le son est analysable : vidéo avec
 *  son, lecture normale (ni arrêt sur image ni marche arrière). Un plan au son
 *  coupé reste analysé : on coupe le blanc de la personne qui parle même si le
 *  son passe par un élément « son extrait ». */
export function silenceCandidates(p: Project): MediaItem[] {
  const main = p.tracks[0];
  if (!main) return [];
  return main.items.filter((it): it is MediaItem => {
    if (it.type !== "media" || it.freeze || it.reverse) return false;
    const m = p.media[it.mediaId];
    return Boolean(m && m.kind === "video" && m.hasAudio !== false);
  });
}

/** Silences d'un média (temps SOURCE) → plages de la timeline à retirer, pour
 *  chaque élément de la piste principale qui utilise ce média. Les plages plus
 *  courtes que la durée minimale d'un élément sont ignorées. */
export function silenceCuts(p: Project, silencesByMedia: Record<string, readonly TimeRange[]>): TimelineCut[] {
  const out: TimelineCut[] = [];
  for (const it of silenceCandidates(p)) {
    const ranges = silencesByMedia[it.mediaId];
    if (!ranges?.length) continue;
    const lo = it.inPoint, hi = it.inPoint + it.duration * it.speed;
    for (const r of ranges) {
      const a = Math.max(lo, r.start), b = Math.min(hi, r.end);
      if (b <= a) continue;
      const from = it.start + (a - lo) / it.speed;
      const to = Math.min(itemEnd(it), it.start + (b - lo) / it.speed);
      if (to - from >= MIN_DURATION) out.push({ id: it.id, from: round3(from), to: round3(to) });
    }
  }
  return out.sort((x, y) => x.from - y.from);
}

// ── Beats ───────────────────────────────────────────────────────────────

export interface BeatOptions {
  /** Écart minimal entre deux beats (s). 0,2 s = 300 BPM. */
  minInterval?: number;
  /** Sensibilité : nombre d'écarts-types au-dessus de la moyenne locale. */
  k?: number;
}

/** Repères de beat (s, relatifs au début du PCM). */
export function detectBeats(pcm: Float32Array, rate: number, opts: BeatOptions = {}): number[] {
  const minInterval = opts.minInterval ?? 0.2;
  const k = opts.k ?? 1.4;
  // Fenêtres de ~23 ms, pas de ~11,6 ms (1024/512 échantillons à 44,1 kHz).
  const env = rmsEnvelope(pcm, rate, 0.023, 0.0116);
  const n = env.db.length;
  if (n < 3) return [];
  // Force d'attaque : hausse du niveau (dB) d'une fenêtre à la suivante.
  const flux = new Float32Array(n);
  for (let i = 1; i < n; i++) flux[i] = Math.max(0, env.db[i] - env.db[i - 1]);
  const half = Math.max(2, Math.round(0.25 / env.hop));
  const loudFloor = percentile(env.db, 0.9) - 30;
  const beats: number[] = [];
  let last = -Infinity;
  for (let i = 1; i < n - 1; i++) {
    const f = flux[i];
    if (f <= 0 || f < flux[i - 1] || f < flux[i + 1]) continue;
    // Une attaque dans le bruit de fond (sous le niveau utile) ne compte pas.
    if (env.db[i + 1] < loudFloor && env.db[i] < loudFloor) continue;
    const a = Math.max(0, i - half), b = Math.min(n, i + half + 1);
    let sum = 0, sq = 0;
    for (let j = a; j < b; j++) { sum += flux[j]; sq += flux[j] * flux[j]; }
    const cnt = b - a;
    const mean = sum / cnt;
    const sd = Math.sqrt(Math.max(0, sq / cnt - mean * mean));
    if (f < mean + k * sd || f < 3) continue;
    // Première fenêtre qui contient l'attaque : le son est arrivé dans sa
    // dernière partie, celle que la fenêtre précédente ne couvrait pas.
    const t = round3(i * env.hop + env.win - env.hop / 2);
    if (t - last < minInterval) continue;
    beats.push(t);
    last = t;
  }
  return beats;
}
