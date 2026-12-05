// Sélecteur de sons « comme Instagram » (Adam, 2026-10-10) — fonctions PURES
// partagées par le serveur (lib/editor-sound-picker.ts),
// le navigateur (sound-sheet, part-picker) et les tests.
//
// - Browse : NOS catégories, proches de celles d'Instagram (genres, ambiances,
//   époques, langues, viral), remplies à l'avance par des recherches HikerAPI.
// - For you : classement de l'AGENCE (sons les plus utilisés par l'équipe, nos
//   trends, les derniers sons de la personne, ses favoris) — pas un
//   classement personnalisé par Instagram.
// - Favoris et usages récents d'une personne.
// - API officielle de Meta (ig_audio) : lecture des réponses.
// - Choix du passage : fenêtre FIXE au centre, forme d'onde qui défile dessous.
import type { SoundData, SoundSource } from "./sounds";

// ── Browse : nos catégories ─────────────────────────────────────────────

export type BrowseGroup = "genre" | "mood" | "era" | "language" | "viral";

export interface BrowseCategory {
  id: string;
  /** Nom anglais (traduit à l'affichage). */
  label: string;
  group: BrowseGroup;
  /** Recherches HikerAPI qui remplissent la catégorie (2 pages chacune). */
  queries: string[];
}

const c = (id: string, label: string, group: BrowseGroup, queries: string[]): BrowseCategory => ({ id, label, group, queries });

/** Catégories du Browse : choisies pour coller à la bibliothèque d'Instagram
 *  et aux contenus de l'agence (lifestyle, mode, ambiance sensuelle). */
export const BROWSE_CATEGORIES: readonly BrowseCategory[] = [
  c("viral", "Viral", "viral", ["viral", "trending reels"]),
  c("tiktok-hits", "TikTok hits", "viral", ["tiktok viral song", "sped up"]),
  c("pop", "Pop", "genre", ["pop hits", "pop"]),
  c("hip-hop", "Hip-hop / Rap", "genre", ["rap", "hip hop"]),
  c("rnb", "R&B", "genre", ["r&b", "rnb slow"]),
  c("latin", "Latin", "genre", ["latin pop", "latino"]),
  c("reggaeton", "Reggaeton", "genre", ["reggaeton", "perreo"]),
  c("afrobeats", "Afrobeats", "genre", ["afrobeats", "amapiano"]),
  c("electronic", "Electronic", "genre", ["electronic", "edm"]),
  c("house", "House", "genre", ["house music", "deep house"]),
  c("techno", "Techno", "genre", ["techno"]),
  c("k-pop", "K-pop", "genre", ["kpop", "k-pop"]),
  c("rock", "Rock", "genre", ["rock", "indie rock"]),
  c("country", "Country", "genre", ["country"]),
  c("jazz", "Jazz", "genre", ["jazz"]),
  c("classical", "Classical", "genre", ["classical piano", "orchestra"]),
  c("lofi", "Lo-fi", "genre", ["lofi", "lo-fi chill"]),
  c("drill", "Drill", "genre", ["drill"]),
  c("phonk", "Phonk", "genre", ["phonk"]),
  c("funk", "Funk / Disco", "genre", ["funk", "disco"]),
  c("soul", "Soul", "genre", ["soul"]),
  c("indie", "Indie", "genre", ["indie"]),
  c("acoustic", "Acoustic", "genre", ["acoustic", "acoustic cover"]),
  c("remix", "Remixes", "genre", ["remix", "slowed reverb"]),
  c("chill", "Chill", "mood", ["chill vibes", "chill"]),
  c("happy", "Happy", "mood", ["happy", "feel good"]),
  c("romantic", "Romantic", "mood", ["love song", "romantic"]),
  c("sensual", "Sexy / Sensual", "mood", ["sensual", "sexy"]),
  c("motivational", "Motivational", "mood", ["motivation", "workout"]),
  c("dramatic", "Dramatic", "mood", ["dramatic", "epic"]),
  c("funny", "Funny", "mood", ["funny", "comedy sound"]),
  c("sad", "Sad", "mood", ["sad", "heartbreak"]),
  c("party", "Party", "mood", ["party", "club"]),
  c("dreamy", "Dreamy", "mood", ["dreamy", "ethereal"]),
  c("confident", "Confident", "mood", ["confident", "boss"]),
  c("summer", "Summer", "mood", ["summer", "beach"]),
  c("night", "Night drive", "mood", ["night drive", "late night"]),
  c("aesthetic", "Aesthetic", "mood", ["aesthetic", "vibe"]),
  c("cinematic", "Cinematic", "mood", ["cinematic", "soundtrack"]),
  c("2020s", "2020s", "era", ["2024 hits", "2025 hits"]),
  c("2010s", "2010s", "era", ["2010s hits", "2015 hits"]),
  c("2000s", "2000s", "era", ["2000s hits", "y2k"]),
  c("90s", "90s", "era", ["90s hits", "90s"]),
  c("80s", "80s", "era", ["80s hits", "80s"]),
  c("70s", "70s", "era", ["70s", "disco 70s"]),
  c("english", "English", "language", ["english songs", "uk hits"]),
  c("french", "French", "language", ["chanson française", "rap français"]),
  c("spanish", "Spanish", "language", ["canciones en español", "musica latina"]),
  c("portuguese", "Portuguese", "language", ["musica brasileira", "funk brasil"]),
  c("arabic", "Arabic", "language", ["arabic music", "اغاني"]),
  c("italian", "Italian", "language", ["canzoni italiane", "italian"]),
  c("german", "German", "language", ["deutsche musik", "deutschrap"]),
  c("turkish", "Turkish", "language", ["türkçe şarkılar", "turkish"]),
  c("hindi", "Hindi", "language", ["bollywood", "hindi songs"]),
];

export const browseCategory = (id: unknown): BrowseCategory | null =>
  typeof id === "string" ? BROWSE_CATEGORIES.find((x) => x.id === id) ?? null : null;

/** Pages HikerAPI par recherche de catégorie. */
export const BROWSE_PAGES_PER_QUERY = 2;
/** Une catégorie est rafraîchie au bout de 7 jours. */
export const BROWSE_REFRESH_MS = 7 * 24 * 3600 * 1000;

/** Sons de plusieurs pages réunis, sans doublon, dans l'ordre d'arrivée. */
export function dedupeSounds(lists: readonly (readonly SoundData[])[], max = 120): SoundData[] {
  const out: SoundData[] = [];
  const seen = new Set<string>();
  for (const l of lists) {
    for (const s of l) {
      const k = `${s.network}:${s.audioId}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(s);
      if (out.length >= max) return out;
    }
  }
  return out;
}

/** Catégories à rafraîchir, les plus anciennes d'abord (jamais remplie = tout de suite). */
export function browseDue(state: Record<string, { at: number } | undefined>, now: number): BrowseCategory[] {
  return BROWSE_CATEGORIES.filter((cat) => {
    const s = state[cat.id];
    return !s || now - s.at > BROWSE_REFRESH_MS;
  }).sort((a, b) => (state[a.id]?.at ?? 0) - (state[b.id]?.at ?? 0));
}

// ── Favoris et usages récents d'une personne ────────────────────────────

export interface MemberSounds {
  v: 1;
  /** id de « Our sounds » (`réseau:audioId`) → date du favori. */
  favorites: Record<string, string>;
  /** Derniers sons utilisés (plus récent d'abord). */
  recent: { id: string; at: string }[];
}

export const emptyMemberSounds = (): MemberSounds => ({ v: 1, favorites: {}, recent: [] });

/** Favoris (communs à l'équipe depuis le 26/10) : 500 au plus. */
export const FAVORITES_MAX = 500;

/** ★ ou retrait. Au-delà de `max` favoris, un NOUVEAU favori n'entre pas
 *  (document rendu tel quel : l'appelant le signale). */
export function setFavorite(doc: MemberSounds | null, id: string, on: boolean, at: string, max = FAVORITES_MAX): MemberSounds {
  const d = doc ?? emptyMemberSounds();
  const favorites = { ...d.favorites };
  if (on) {
    if (!Object.hasOwn(favorites, id) && Object.keys(favorites).length >= max) return d;
    favorites[id] = favorites[id] ?? at;
  } else delete favorites[id];
  return { ...d, favorites };
}

/** Garde les 40 derniers sons utilisés (un son revenu remonte en tête). */
export function pushRecent(doc: MemberSounds | null, id: string, at: string, keep = 40): MemberSounds {
  const d = doc ?? emptyMemberSounds();
  return { ...d, recent: [{ id, at }, ...d.recent.filter((r) => r.id !== id)].slice(0, keep) };
}

// ── For you : le classement de l'agence ─────────────────────────────────

export interface ForYouInput {
  /** « Our sounds » : utilisations par toute l'équipe. */
  library: { id: string; uses: number; lastUsedAt: string }[];
  /** Nos trends (déjà classées) : id du son → nombre de reels. */
  trends: { id: string; uses: number }[];
  /** La personne : favoris et derniers sons utilisés. */
  favorites: string[];
  recent: { id: string; at: string }[];
}

export interface ForYouPick {
  id: string;
  score: number;
  reason: "team" | "trend" | "recent" | "saved";
  /** Valeur montrée avec la raison (utilisations, reels). */
  count?: number;
}

/**
 * Score de chaque son : utilisations de l'équipe (racine, pour qu'un tube
 * interne ne cache pas tout), présence dans nos trends, usage récent de la
 * personne (décroît en 30 jours), favori. La raison montrée est la plus forte.
 */
export function rankForYou(input: ForYouInput, now: number, max = 60): ForYouPick[] {
  const acc = new Map<string, { score: number; parts: { reason: ForYouPick["reason"]; v: number; count?: number }[] }>();
  const add = (id: string, reason: ForYouPick["reason"], v: number, count?: number) => {
    if (!(v > 0)) return;
    const cur = acc.get(id) ?? { score: 0, parts: [] };
    cur.score += v;
    cur.parts.push({ reason, v, ...(count !== undefined ? { count } : {}) });
    acc.set(id, cur);
  };
  for (const l of input.library) {
    const age = (now - Date.parse(l.lastUsedAt)) / 86_400_000;
    add(l.id, "team", Math.sqrt(Math.max(0, l.uses)) * (Number.isFinite(age) ? Math.pow(0.5, Math.max(0, age) / 30) : 0.5), l.uses);
  }
  input.trends.forEach((t, i) => add(t.id, "trend", (1.5 + Math.sqrt(t.uses)) * Math.pow(0.97, i), t.uses));
  input.recent.forEach((r) => {
    const age = (now - Date.parse(r.at)) / 86_400_000;
    add(r.id, "recent", Number.isFinite(age) ? 2 * Math.pow(0.5, Math.max(0, age) / 10) : 0);
  });
  for (const f of input.favorites) add(f, "saved", 1);
  return [...acc.entries()]
    .map(([id, v]) => {
      const top = [...v.parts].sort((a, b) => b.v - a.v)[0];
      return { id, score: v.score, reason: top.reason, ...(top.count !== undefined ? { count: top.count } : {}) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, max);
}

// ── TikTok : curseur de la recherche par mots ───────────────────────────

/** Curseur de la page suivante d'une recherche ScrapeCreators (null = fin). */
export function tiktokNextCursor(raw: unknown): string | null {
  const r = raw as { has_more?: unknown; cursor?: unknown } | null;
  if (!r || !(r.has_more === true || r.has_more === 1)) return null;
  const cur = typeof r.cursor === "number" ? String(r.cursor) : typeof r.cursor === "string" ? r.cursor : "";
  return /^\d{1,12}$/.test(cur) ? cur : null;
}

// ── Choix du passage (fenêtre fixe, forme d'onde qui défile) ────────────

/** Durées proposées, en secondes ; « vidéo » = la longueur du montage. */
export const PART_DURATIONS = [5, 10, 15, 30, 60] as const;

/** Durée réellement prise : bornée par le fichier (un extrait ne s'étire pas). */
export const clampSpan = (want: number, total: number): number => Math.max(0.5, Math.min(want, total > 0 ? total : want));

/** Début du passage d'après le défilement : `scrollPx` depuis le début de la
 *  forme d'onde, `pxPerSec` d'échelle ; borné pour que la fenêtre reste dans le son. */
export function startFromScroll(scrollPx: number, pxPerSec: number, total: number, span: number): number {
  const t = pxPerSec > 0 ? scrollPx / pxPerSec : 0;
  return Math.min(Math.max(0, total - span), Math.max(0, t));
}

/** Arrondi au dixième (les arrêts de défilement « clic » à chaque 0,1 s). */
export const tick = (t: number): number => Math.round(t * 10) / 10;

/** Échelle : la fenêtre occupe ~60 % de la largeur (60 px par seconde au plus,
 *  pour un passage très court ; 1 px au moins). */
export function pxPerSecond(viewportPx: number, span: number): number {
  return Math.max(1, Math.min(60, (viewportPx * 0.6) / Math.max(0.5, span)));
}

/** Durée par défaut du passage : la vidéo (« match video ») s'il y en a une,
 *  sinon 15 s — bornée par le son. */
export function defaultSpan(videoSeconds: number, total: number): number {
  return clampSpan(videoSeconds > 0.5 ? videoSeconds : 15, total);
}

/** Début de départ : le passage mis en avant (Instagram, la trend), borné. */
export function initialStart(suggestedSec: number, total: number, span: number): number {
  return Math.min(Math.max(0, total - span), Math.max(0, suggestedSec || 0));
}

export const isUploadSource = (s: SoundSource): boolean => s === "upload";
