"use client";

// The Atlas keys' balances, shared (2026-09-26 — Costs › Keys shows each key's balance, the Account popover the active
// key's; docs/ATLAS_KEYS.md). PK1 (2026-10-30): the store is src/lib/useKeyBalances.ts, one snapshot per provider; this
// file is its Atlas face under the old names, so its readers (the popover, the Studio, the editor, the Playground, the
// Copy sheet, Costs) do not change.

import { loadKeyBalances, loadKeyBalancesIfStale, useKeyBalances, type BalancesSnap as Snap } from "@/lib/useKeyBalances";

export { balanceText, balanceTitle, fmtBalanceMoney } from "@/lib/useKeyBalances";

/** The Atlas balances snapshot. */
export type BalancesSnap = Snap;

/** Read every Atlas key's balance again (free). */
export function loadAtlasBalances(): Promise<void> {
  return loadKeyBalances("atlas");
}

/** Load unless an answer younger than `maxAgeMs` is there (the popover's "if stale" read). */
export function loadAtlasBalancesIfStale(maxAgeMs = 60_000): void {
  loadKeyBalancesIfStale("atlas", maxAgeMs);
}

/** The shared Atlas balances snapshot (re-renders when a load starts or lands). */
export function useAtlasBalances(): BalancesSnap {
  return useKeyBalances("atlas");
}
