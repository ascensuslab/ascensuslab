"use client";

// The Atlas keys' balances, shared (Settings › Keys shows each key's balance, the Account popover the active key's). The
// store is src/lib/useKeyBalances.ts, one snapshot per provider; this file is its Atlas face under Atlas names for the
// popover, the Studio, the editor, the Playground, the Copy sheet and Costs.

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
