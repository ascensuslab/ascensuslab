// Retouch (fx) — point d'entrée CŒUR du module (spec §2, §16).
//
// Contrat (types, constantes), schéma des réglages, moteur de rendu (createFxEngine : rendu,
// plans, LUT ; sans analyse), formats LUT (.cube → FXL1, id sha256) et lecture d'une analyse
// FXA1 (loadAnalysis). N'importe JAMAIS fx/full.ts, ml/, analysis/, analyze.ts, worker/ ni
// masks/live.ts : l'aperçu Claude (IIFE esbuild, sans import.meta) le regroupe, et il doit
// rester sans MediaPipe, sans Worker et sans mediabunny (contrôlé par __tests__/boundary.test.ts).
// Le moteur complet (analyse, masques vivants, Worker) : fx/full.ts.

export * from "./types";
export * from "./schema";
export { createFxEngine } from "./engine";
export { parseCube, encodeFxl, decodeFxl, lutId, LUT_UNREADABLE, LUT_TOO_LARGE } from "./gpu/lut";
export { loadAnalysis } from "./sidecar/track";
export { fxTraceEnable, fxTraceEnabled, fxTraceEntries, fxTraceClear } from "./debug/trace";
export type { FxTraceEntry } from "./debug/trace";
