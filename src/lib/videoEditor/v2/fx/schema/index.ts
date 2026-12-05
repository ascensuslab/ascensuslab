// Éditeur vidéo v2 — Retouch (fx) : schéma des réglages (module pur, sûr côté serveur).
// Plages (ranges), forme canonique / validation / fusion (normalize), activité et
// besoins (needs), cartes et puces (presets), résumé pour Claude (summary).
export * from "./ranges";
export * from "./normalize";
export * from "./needs";
export * from "./presets";
export * from "./summary";
// Constantes du contrat souvent utilisées avec le schéma (même liaison que ../types).
export { FX_PARTS, FX_BODY_KEYS, FX_FACE_KEYS, HUE_BANDS } from "../types";
