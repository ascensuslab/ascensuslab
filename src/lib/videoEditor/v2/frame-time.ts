// Éditeur vidéo v2 — quelle image d'une vidéo est affichée, et sous quel horodatage la nommer.
//
// L'export (export.ts, ForwardReader / ReverseReader) montre à l'instant média t la DERNIÈRE
// image dont l'horodatage est ≤ t + FRAME_EPS. La Retouch (fx-bridge.ts → moteur fx) recale
// le frameTime qu'on lui donne avec la même règle (FxAnalysis.snapFrame). Ce module dit au
// lecteur (player.ts) :
//   - où chercher une vidéo à l'arrêt pour qu'elle AFFICHE l'image de l'export (PAUSED_SEEK_LEAD) ;
//   - quel frameTime donner pour l'image qu'elle affiche vraiment (displayedFrameTime).
//
// Ce qu'a mesuré le banc (scripts/fx-bench, test « timestamps », Chrome, 61 images × 2 seeks) :
// Chrome compte le temps média en MICROSECONDES entières : currentTime est TRONQUÉ à la µs,
// l'horodatage d'une image est ARRONDI à la µs, et l'élément montre la dernière image dont
// l'horodatage arrondi est ≤ currentTime. Un seek pile au début d'une image dont l'horodatage
// tombe au-dessus de la demi-µs (2/30 s = 0.0666667 → 66667 µs, currentTime 0.066666) montre
// donc l'image PRÉCÉDENTE (19 seeks sur 122), alors que currentTime + 1 ms nommait la
// suivante : la géométrie de la Retouch ne collait plus aux pixels.
// Le mediaTime de requestVideoFrameCallback, lui, est l'horodatage (à la µs) de l'image
// présentée : il nomme toujours la bonne (122/122). La règle de la demi-µs sur currentTime seul
// nomme l'image affichée dans 121 cas sur 122 : pile sur un début d'image (à la µs près), le
// choix de Chrome n'est pas une fonction de currentTime seul (29/30 s a montré l'image 29). D'où
// l'ordre : rVFC d'abord, et un lecteur à l'arrêt ne cherche jamais pile un début d'image
// (PAUSED_SEEK_LEAD le place 1 ms dedans : 122/122 depuis currentTime seul).
// Module pur (aucun accès au DOM), testé en Node (__tests__/frame-time.test.ts).

/** Tolérance de l'export : image affichée à t = dernière image d'horodatage ≤ t + FRAME_EPS (s). */
export const FRAME_EPS = 1e-3;

/** Un lecteur à l'arrêt cherche t + PAUSED_SEEK_LEAD : la vidéo affiche alors l'image que l'export
 *  rend à t, y compris pile au début d'une image (le seek tronqué ne retombe plus avant). */
export const PAUSED_SEEK_LEAD = FRAME_EPS;

/** Demi-microseconde : un horodatage arrondi à la µs est ≤ un temps tronqué à la µs tant qu'il
 *  ne le dépasse pas de plus d'une demi-µs. */
const HALF_US = 0.5e-6;

/** frameTime (règle de l'export : dernière image ≤ frameTime + FRAME_EPS) de l'image qu'un
 *  <video> affiche à `currentTime` (dernière image d'horodatage ≤ currentTime + ½ µs). */
export function frameTimeFromCurrentTime(currentTime: number): number {
  return currentTime + HALF_US - FRAME_EPS;
}

/** frameTime de l'image AFFICHÉE par une vidéo :
 *   - `presented` = mediaTime de requestVideoFrameCallback pour la dernière image présentée
 *     depuis le dernier seek (null : inconnu, seek en cours, ou rVFC absent) ; c'est
 *     l'horodatage de l'image elle-même, le chemin principal, à l'arrêt comme en lecture ;
 *   - en lecture, s'il s'écarte de currentTime de plus de 0.25 s (une boucle, un saut), il n'est
 *     plus celui de cette position : currentTime prend le relais ;
 *   - sinon currentTime, ramené à la règle de l'export (frameTimeFromCurrentTime). */
export function displayedFrameTime(currentTime: number, presented: number | null, playing: boolean): number {
  if (presented === null || !Number.isFinite(presented)) return frameTimeFromCurrentTime(currentTime);
  if (playing && !(Math.abs(presented - currentTime) < 0.25)) return frameTimeFromCurrentTime(currentTime);
  return presented;
}

/** Image retenue par la règle de l'export parmi des horodatages croissants (−1 : avant la première). */
export function frameIndexAt(frameTs: ArrayLike<number>, t: number): number {
  let lo = 0, hi = frameTs.length - 1, best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (frameTs[mid] <= t + FRAME_EPS) { best = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return best;
}
