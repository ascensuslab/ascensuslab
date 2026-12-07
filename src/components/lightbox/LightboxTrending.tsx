"use client";

// OP8 (2026-12-07, D2): the Trending Lightbox — the plain Lightbox with Trending's making parts (trendKit.ts). Loaded on
// demand by Lightbox.tsx (next/dynamic) only where variant = "trending".
import { useMemo } from "react";
import { CopyButton, MakingCaption, MakingFor, MakingSheet, useMaking } from "@/components/trending/copy/TrendingMaking";
import { DoManuallyPhone, DoManuallyRow, manualTargetOf } from "@/components/trending/copy/DoManually";
import { clearInputs } from "@/components/trending/copy/useCopyData";
import { LightboxView, type LightboxProps } from "./Lightbox";
import type { TrendKit } from "./trendKit";

export default function LightboxTrending(p: LightboxProps) {
  const index = p.openKey ? p.items.findIndex((x) => x.key === p.openKey) : -1;
  const item = index >= 0 ? p.items[index] : undefined;
  const making = useMaking(item, true, p.characterHint ?? null);
  const kit = useMemo<TrendKit>(
    () => ({ making, Caption: MakingCaption, For: MakingFor, Copy: CopyButton, Sheet: MakingSheet, ManualRow: DoManuallyRow, ManualPhone: DoManuallyPhone, manualTargetOf, clearInputs }),
    [making],
  );
  return <LightboxView {...p} kit={kit} />;
}
