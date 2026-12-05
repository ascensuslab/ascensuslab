// Éditeur vidéo v2 — Retouch (fx) : identités des médias et clés R2 des analyses et
// des LUT (spec docs/video-fx §8.1, §8.4). Pur : sert au navigateur (fx-bridge, fx-host)
// et au serveur (lib/editor-fx.ts, routes /api/editor/fx/*, purge de editor-projects).
//
//   - analyse d'un média déposé (r2) : À CÔTÉ du média, `<clé du média>.fx/v<N>/…`, donc
//     sous le dossier privé du projet (crm/editor/media/<projectId>/), lu seulement par
//     liens signés /r/ après contrôle d'accès ; un projet dupliqué référence la même clé
//     de média, donc la même analyse ; la purge d'un projet l'efface avec son média ;
//   - média du Content Tracker : `crm/editor/fx/ct/<contentId>/v<N>/…` (partagé par tous
//     les projets qui l'utilisent ; jamais purgé en v1) ;
//   - fichier local (pas encore envoyé) : aucune clé, IndexedDB seulement ;
//   - à côté de chaque analyse déposée, sa fiche d'auteur `….fxa.by.json` (traçabilité) ;
//   - LUT : `crm/editor/luts/<sha256>.fxl`, globales et adressées par leur contenu.
// N = ANALYSIS_VERSION : changer l'algorithme d'analyse change toutes les clés (nouvelle
// analyse partout, les anciennes ne sont plus lues).

import { ANALYSIS_VERSION, type FxAnalysisLevel, type FxaHeader, type MediaIdentity } from "./v2/fx/types";
import { sha256HexSync } from "./v2/fx/gpu/lut";
import { chooseSidecar } from "./v2/fx/cache/store";
import type { MediaRef } from "./v2/model";

/** Identité stable d'un média pour ses analyses (null : emplacement de modèle vide). */
export function fxIdentity(m: Pick<MediaRef, "source">): MediaIdentity | null {
  const s = m.source;
  if (s.type === "r2") return { kind: "r2", key: s.key };
  // Même quand une copie existe dans le stockage de l'éditeur (cacheKey) : l'id du CT ne
  // change pas pendant la vie du MediaRef, la copie si.
  if (s.type === "ct") return { kind: "ct", contentId: s.contentId };
  if (s.type === "local") return { kind: "local", fileKey: s.fileKey };
  return null;
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,120}$/;
/** Au-delà, l'hexadécimal ferait dépasser la limite d'une clé R2 (1024 octets). */
const HEX_MAX = 480;

/** Id du CT utilisable tel quel dans une clé ; sinon « ~ » + l'hexadécimal de ses octets
 *  UTF-8 (« ~ » n'est jamais dans un id gardé tel quel : pas de collision possible), ou,
 *  pour un id démesuré, « ~h » + son sha256. */
export function safeContentId(id: string): string {
  if (SAFE_ID.test(id)) return id;
  const bytes = new TextEncoder().encode(id);
  let hex = "";
  for (const b of bytes) hex += b.toString(16).padStart(2, "0");
  return hex.length <= HEX_MAX ? `~${hex}` : `~h${sha256HexSync(bytes)}`;
}

/** Dossier R2 des analyses d'un média (null : média local, rien sur le serveur). */
export function fxAnalysisPrefix(id: MediaIdentity): string | null {
  if (id.kind === "r2") return `${id.key}.fx/v${ANALYSIS_VERSION}/`;
  if (id.kind === "ct") return `crm/editor/fx/ct/${safeContentId(id.contentId)}/v${ANALYSIS_VERSION}/`;
  return null;
}

const ms = (t: number): number => Math.max(0, Math.round(t * 1000));

/** Clé d'une analyse : `<dossier><niveau>-<t0 ms>-<t1 ms>.fxa`. */
export function fxSidecarKey(prefix: string, level: FxAnalysisLevel, t0: number, t1: number): string {
  return `${prefix}${level}-${ms(t0)}-${ms(t1)}.fxa`;
}

const SIDECAR_NAME = /(?:^|\/)(face|body)-(\d{1,9})-(\d{1,9})\.fxa$/;

/** (niveau, t0, t1) d'une clé d'analyse, ou null. */
export function parseSidecarKey(key: string): { level: FxAnalysisLevel; t0: number; t1: number } | null {
  const m = SIDECAR_NAME.exec(key);
  if (!m) return null;
  const t0 = Number(m[2]) / 1000, t1 = Number(m[3]) / 1000;
  if (!(t1 >= t0)) return null;
  return { level: m[1] as FxAnalysisLevel, t0, t1 };
}

/** Fiche d'auteur d'une analyse (`<clé de l'analyse>.by.json` : qui l'a déposée, quand, depuis
 *  quel projet). À côté de l'analyse, jamais listée comme analyse, purgée avec son média. */
export function fxWriterKey(sidecarKey: string): string {
  return `${sidecarKey}.by.json`;
}

/**
 * Dépôt d'une analyse : entrée DÉJÀ publiée qui couvre déjà sa plage, à son niveau ou au-dessus
 * (règle de choix §8.3 appliquée à l'en-tête reçu), ou null. Le serveur renvoie alors cette
 * entrée (« exists ») au lieu d'écrire : sans cela, une plage à peine plus étroite glissée sous
 * une analyse existante (`body-1-14749` sous `body-0-14750`) serait choisie partout (plus
 * petite étendue) et remplacerait la géométrie de tout le monde. Un vrai client ne calcule que
 * si rien de distant ne couvre son besoin : il n'est jamais gêné.
 */
export function fxCoveringSidecar<T extends { level: FxAnalysisLevel; t0: number; t1: number }>(
  existing: readonly T[],
  h: Pick<FxaHeader, "level" | "t0" | "t1">,
): T | null {
  return chooseSidecar(existing, { level: h.level, t0: h.t0, t1: h.t1 });
}

const PARENT = /^(.*)\.fx\/v\d+\/[^/]+\.fxa(?:\.by\.json)?$/;

/** Clé du média dont `key` est une analyse (`…/<média>.fx/v1/body-0-7000.fxa`) ou sa fiche
 *  d'auteur (`….fxa.by.json`), sinon null. */
export function fxParentKey(key: string): string | null {
  const m = PARENT.exec(key);
  return m && m[1] ? m[1] : null;
}

/** Id d'une LUT : sha256 hexadécimal (minuscules) des octets FXL1. */
export const LUT_ID_RE = /^[0-9a-f]{64}$/;

/** Clé R2 d'une LUT. */
export function fxLutKey(id: string): string {
  if (!LUT_ID_RE.test(id)) throw new Error("Invalid LUT id.");
  return `crm/editor/luts/${id}.fxl`;
}

/**
 * Une analyse reçue correspond-elle à CE média (contrôle serveur avant l'écriture, spec
 * §8.5) ? Version d'analyse courante ; fin ≤ durée + 1 s ; proportions à ± 2 % de celles
 * du média ; pour une vidéo, nombre d'échantillons cohérent avec la cadence (|n − durée ×
 * cadence| ≤ 2 + 5 % de n) ; une photo n'a qu'un échantillon à t = 0.
 */
export function fxSidecarFits(
  h: Pick<FxaHeader, "v" | "t0" | "t1" | "n" | "rate" | "media">,
  m: Pick<MediaRef, "kind" | "duration" | "width" | "height">,
): boolean {
  if (h.v !== ANALYSIS_VERSION) return false;
  if (!Number.isFinite(h.t0) || !Number.isFinite(h.t1) || h.t0 < 0 || h.t1 < h.t0) return false;
  if (!(h.n >= 1) || !Number.isFinite(h.rate) || h.rate < 0) return false;
  if (typeof m.duration === "number" && m.duration > 0 && h.t1 > m.duration + 1) return false;
  const mw = m.width ?? 0, mh = m.height ?? 0, hw = h.media?.w ?? 0, hh = h.media?.h ?? 0;
  if (mw > 0 && mh > 0 && hw > 0 && hh > 0 && Math.abs((hw / hh) / (mw / mh) - 1) > 0.02) return false;
  if (m.kind === "image") return h.rate === 0 && h.n === 1;
  if (m.kind !== "video" || !(h.rate > 0)) return false;
  return Math.abs(h.n - (h.t1 - h.t0) * h.rate) <= 2 + 0.05 * h.n;
}
