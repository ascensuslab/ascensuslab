// OP8 (2026-12-07, D2): Trending's making parts, handed to the Lightbox instead of imported by it. The Copy sheet, the
// reel's context, the For row and Do manually (components/trending/copy/**: TrendingMaking, CopySheet, useCopyData,
// DoManually) were static imports of Lightbox and PhoneLightbox, so every media page (All generations, Saved, History,
// the character pages) shipped them for a Lightbox that never shows them. Now only the Trending variant loads them:
// Lightbox.tsx renders LightboxTrending (next/dynamic, loaded when a Trending Lightbox mounts — the page's mount, long
// before a click), which calls useMaking and passes this kit down. Type-only imports here: nothing is loaded by this file.
import type { CopyButton, MakingCaption, MakingFor, MakingSheet, Making } from "@/components/trending/copy/TrendingMaking";
import type { DoManuallyPhone, DoManuallyRow, manualTargetOf } from "@/components/trending/copy/DoManually";
import type { clearInputs } from "@/components/trending/copy/useCopyData";

export type TrendKit = {
  making: Making;
  Caption: typeof MakingCaption;
  For: typeof MakingFor;
  Copy: typeof CopyButton;
  Sheet: typeof MakingSheet;
  ManualRow: typeof DoManuallyRow;
  ManualPhone: typeof DoManuallyPhone;
  manualTargetOf: typeof manualTargetOf;
  clearInputs: typeof clearInputs;
};

/** no making part (every Lightbox but Trending's, and Trending's for the moment its parts load) */
export const NO_MAKING: Making = {
  ready: false,
  reel: null,
  caption: null,
  rows: [],
  forChar: null,
  forMapped: false,
  forChoices: [],
  onFor: () => {},
  doneOn: false,
  retired: false,
  price: null,
  onDone: () => {},
  onRetire: () => {},
};
