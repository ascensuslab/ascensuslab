// Éditeur vidéo v2 — sous-titres automatiques : de la transcription d'un média
// (mots horodatés en temps SOURCE, route /api/editor/transcribe) aux mots posés
// sur la timeline.
//
// Module PUR (partagé navigateur / serveur / tests). Le découpage en phrases
// est celui de ops.addCaptions (chunkWords : 4 mots / 24 caractères au plus,
// comme le zcap du Content Tracker).
//
// On transcrit par MÉDIA, pas par élément : un clip coupé en cinq morceaux
// (ou passé à la coupe des silences) n'est envoyé qu'une fois, et seulement la
// plage qui sert vraiment (speechRanges) — c'est elle qu'on paie à la minute.
import type { AudioItem, CaptionWord, MediaItem, Project } from "./model";

/** Durée maximale transcrite par média (s) — même borne côté serveur. */
export const CAPTION_MAX_SECONDS = 600;
/** Phrase affichée : 4 mots et 24 caractères au plus (zcapSegments du CT). */
export const CAPTION_MAX_WORDS = 4;
export const CAPTION_MAX_CHARS = 24;

/** Mot d'une transcription, en temps SOURCE du média (s). */
export interface SourceWord {
  w: string;
  s: number;
  e: number;
}

/** Éléments qui portent de la parole : vidéos de la piste principale (son non
 *  coupé, lecture normale) et éléments audio « voix off » ou « son extrait ».
 *  La musique et les superpositions sont laissées de côté. */
export function speechItems(p: Project): (MediaItem | AudioItem)[] {
  const out: (MediaItem | AudioItem)[] = [];
  p.tracks.forEach((tr, i) => {
    if (tr.muted) return;
    for (const it of tr.items) {
      if (it.type === "media" && i === 0) {
        const m = p.media[it.mediaId];
        if (!m || m.kind !== "video" || m.hasAudio === false || it.muted || it.freeze || it.reverse) continue;
        out.push(it);
      } else if (it.type === "audio" && (it.role === "voiceover" || it.role === "extracted") && !it.muted) {
        if (p.media[it.mediaId]) out.push(it);
      }
    }
  });
  return out;
}

/** Plage source utile par média : [plus petit point d'entrée, plus grande sortie]
 *  des éléments qui parlent. Une seule transcription couvre tous ses morceaux. */
export function speechRanges(p: Project): Map<string, { lo: number; hi: number }> {
  const out = new Map<string, { lo: number; hi: number }>();
  for (const it of speechItems(p)) {
    const lo = it.inPoint, hi = it.inPoint + it.duration * it.speed;
    const r = out.get(it.mediaId);
    out.set(it.mediaId, r ? { lo: Math.min(r.lo, lo), hi: Math.max(r.hi, hi) } : { lo, hi });
  }
  return out;
}

/** Mots de chaque média posés sur la timeline, pour chaque élément qui les
 *  joue (point d'entrée, vitesse et début de l'élément pris en compte). Un mot
 *  compte s'il COMMENCE dans la plage de l'élément ; sa fin est rabotée au bord. */
export function wordsOnTimeline(p: Project, byMedia: Record<string, readonly SourceWord[]>): CaptionWord[] {
  const out: CaptionWord[] = [];
  for (const it of speechItems(p)) {
    const words = byMedia[it.mediaId];
    if (!words?.length) continue;
    const lo = it.inPoint, hi = it.inPoint + it.duration * it.speed;
    for (const w of words) {
      if (!(w.s >= lo - 1e-6 && w.s < hi - 1e-6) || !w.w.trim()) continue;
      const s = it.start + (w.s - lo) / it.speed;
      const e = it.start + (Math.min(Math.max(w.e, w.s), hi) - lo) / it.speed;
      out.push({ w: w.w.trim(), s: round3(s), e: round3(Math.max(e, s + 0.01)) });
    }
  }
  return out.sort((a, b) => a.s - b.s);
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

/** Préréglages des sous-titres auto — les mêmes valeurs que le panneau
 *  Captions de l'éditeur (components/dashboard/editor-v2/panels.tsx), ici
 *  pour le connecteur Claude (lib/mcp). Le mot en cours : pastille de couleur
 *  (« pill ») ou mot écrit en couleur (« text »). */
export const CAPTION_PRESETS = {
  karaoke: { style: { bg: "none", color: "#FFFFFF", outline: false, shadow: true, snap: false, bold: true }, highlightStyle: "pill" },
  box: { style: { bg: "solid", bgColor: "#000000", color: "#FFFFFF", outline: false, shadow: false, snap: false, bold: true }, highlightStyle: "text" },
  outline: { style: { bg: "none", color: "#FFFFFF", outline: true, outlineColor: "#000000", shadow: false, snap: false, bold: true }, highlightStyle: "text" },
} as const satisfies Record<string, { style: Partial<import("./model").TextStyle>; highlightStyle: "pill" | "text" }>;
export type CaptionPreset = keyof typeof CAPTION_PRESETS;
