// Éditeur vidéo v2 — « couper sur le beat » (connecteur Claude, étape 3,
// Adam 2026-10-08) : les coupes de la piste principale tombent sur les beats
// d'une musique, comme le gabarit « beat sync » d'Edits.
//
// Fonction PURE (testée) sur un projet : elle rogne la FIN de chaque clip de
// la piste principale, dans l'ordre, pour que chaque coupe tombe sur un beat
// de la grille (un beat sur `beatsPerCut`). Les points de la grille se
// partagent entre les clips (chacun en prend sa part, arrondie au-dessus). Un
// clip trop court pour atteindre sa coupe s'arrête au dernier beat qu'il peut
// atteindre (sinon à sa fin), et la grille repart de là. Avec `totalDuration`, le montage s'arrête
// sur le beat le plus proche de cette durée ; les clips en trop sont retirés,
// et la musique est raccourcie à la même longueur (fondu de sortie).
import { type AudioItem, type Project, itemEnd } from "./model";
import { MIN_DURATION, remove, setVolume, trimEnd } from "./ops";

export interface BeatCutArgs {
  /** Élément audio qui porte les beats (défaut : la première musique avec des beats). */
  audioId?: string;
  /** Une coupe tous les N beats (défaut 2). */
  beatsPerCut?: number;
  /** Durée visée du montage (s) : arrêt sur le beat le plus proche. */
  totalDuration?: number;
  /** Raccourcir la musique à la longueur du montage (défaut : oui). */
  trimMusic?: boolean;
  /** Fondu de sortie de la musique (s, défaut 0,5). */
  fadeOut?: number;
}

export interface BeatCutResult {
  project: Project;
  /** Temps des coupes (s, timeline). */
  cuts: number[];
  /** Clips gardés sur la piste principale. */
  clips: number;
  /** Clips retirés (au-delà de la durée visée). */
  removed: string[];
  /** Clips qui n'ont pas pu atteindre leur beat (trop courts). */
  offBeat: string[];
  /** Durée finale de la piste principale. */
  duration: number;
}

const EPS = 1e-6;
const round3 = (x: number) => Math.round(x * 1000) / 1000;

function fail(msg: string): never {
  throw new Error(msg);
}

/** Élément audio choisi pour les beats. */
export function beatSource(p: Project, audioId?: string): AudioItem {
  for (const tr of p.tracks) {
    for (const it of tr.items) {
      if (it.type !== "audio") continue;
      if (audioId ? it.id === audioId : (it.beats?.length ?? 0) > 0 && it.role === "music") return it;
    }
  }
  if (!audioId) {
    for (const tr of p.tracks) for (const it of tr.items) if (it.type === "audio" && (it.beats?.length ?? 0) > 0) return it;
    fail("No music with beats in this project. Detect the beats first.");
  }
  return fail(`Audio item not found: ${audioId}`);
}

/** Beats d'un élément audio en temps de TIMELINE, triés, dans l'élément. */
export function beatTimes(it: AudioItem): number[] {
  const out: number[] = [];
  for (const b of it.beats ?? []) {
    const t = it.start + (b - it.inPoint) / it.speed;
    if (t >= it.start - EPS && t <= itemEnd(it) + EPS) out.push(round3(t));
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

/** Durée source encore disponible pour un clip, convertie en temps de timeline. */
function reach(p: Project, id: string): number {
  const ref = p.tracks[0].items.find((x) => x.id === id);
  if (!ref || ref.type !== "media") return 0;
  const m = p.media[ref.mediaId];
  if (ref.freeze || m?.kind === "image" || !(m?.duration && m.duration > 0)) return Infinity;
  if (ref.reverse) return ref.duration + ref.inPoint / ref.speed;
  return (m.duration - ref.inPoint) / ref.speed;
}

export function cutOnBeat(p: Project, a: BeatCutArgs = {}): BeatCutResult {
  const main = p.tracks[0];
  if (!main || main.kind !== "main" || !main.items.length) fail("Add clips to the main track first.");
  if (main.locked) fail("This track is locked.");
  const n = a.beatsPerCut === undefined ? 2 : Math.round(a.beatsPerCut);
  if (!(n >= 1 && n <= 32)) fail("beatsPerCut must be between 1 and 32.");
  if (a.totalDuration !== undefined && !(Number.isFinite(a.totalDuration) && a.totalDuration >= MIN_DURATION && a.totalDuration <= 600)) {
    fail("totalDuration must be between 0.1 and 600 seconds.");
  }
  const audio = beatSource(p, a.audioId);
  const beats = beatTimes(audio).filter((t) => t >= MIN_DURATION - EPS);
  if (beats.length < 2) fail("Not enough beats on this music. Detect the beats first.");

  // Fin visée : le beat le plus proche de la durée demandée, sinon le dernier beat.
  let end = beats[beats.length - 1];
  if (a.totalDuration !== undefined) {
    end = beats.reduce((best, t) => (Math.abs(t - a.totalDuration!) < Math.abs(best - a.totalDuration!) ? t : best), beats[0]);
  }
  // Grille : un beat sur N, à partir du N-ième (le premier clip couvre l'intro).
  const grid = beats.filter((_, i) => (i + 1) % n === 0 && beats[i] <= end + EPS);
  if (!grid.length || grid[grid.length - 1] < end - EPS) grid.push(end);

  let q = p;
  const cuts: number[] = [];
  const offBeat: string[] = [];
  const removed: string[] = [];
  let cursor = 0;
  const ids = main.items.map((x) => x.id);
  let i = 0;
  for (; i < ids.length; i++) {
    if (cursor >= end - EPS) break;
    const id = ids[i];
    const it = q.tracks[0].items.find((x) => x.id === id)!;
    const start = it.start;
    const maxEnd = start + reach(q, id);
    // Les coupes restantes de la grille se partagent entre les clips restants :
    // un reel de 12 s fait avec 5 clips donne 5 plans de ~2,4 s, pas 5 plans
    // d'un intervalle chacun.
    const ahead = grid.filter((t) => t >= start + MIN_DURATION - EPS);
    const share = Math.max(1, Math.ceil(ahead.length / (ids.length - i)));
    let target = ahead[Math.min(ahead.length, share) - 1] ?? end;
    if (target > maxEnd + EPS) {
      // Trop court : le dernier beat (de la liste complète) qu'il peut atteindre.
      const fallback = [...beats].reverse().find((t) => t <= maxEnd + EPS && t >= start + MIN_DURATION - EPS);
      target = fallback ?? maxEnd;
      offBeat.push(id);
    }
    q = trimEnd(q, { id, delta: target - itemEnd(it) });
    const after = q.tracks[0].items.find((x) => x.id === id)!;
    cursor = itemEnd(after);
    cuts.push(round3(cursor));
  }
  // Clips au-delà de la fin visée : retirés.
  for (; i < ids.length; i++) {
    q = remove(q, { id: ids[i] });
    removed.push(ids[i]);
  }
  const duration = round3(q.tracks[0].items.reduce((s, x) => s + x.duration, 0));

  // Musique à la longueur du montage, avec un fondu de sortie.
  if (a.trimMusic !== false) {
    const m = q.tracks.flatMap((t) => t.items).find((x) => x.id === audio.id);
    if (m && itemEnd(m) > duration + EPS && duration - m.start >= MIN_DURATION) {
      q = trimEnd(q, { id: m.id, delta: duration - itemEnd(m) });
      const fade = a.fadeOut === undefined ? 0.5 : Math.max(0, Math.min(5, a.fadeOut));
      if (fade > 0) q = setVolume(q, { id: m.id, fadeOut: fade });
    }
  }
  return { project: q, cuts: cuts.slice(0, -1), clips: ids.length - removed.length, removed, offBeat, duration };
}
