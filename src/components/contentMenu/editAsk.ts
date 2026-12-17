"use client";

// CX1 · the content menu's Edit: the editor lives in the Lightbox (LE2's retouch mode), so Edit asks for it by the file and
// opens the Lightbox on it (or finds it open); the Lightbox that draws that file starts its editor once (Lightbox.tsx
// `useEditAsk`). An ask no Lightbox takes within ASK_MS is dropped with a word — never left to start an editor later.

import { useSyncExternalStore } from "react";
import { toast } from "@/components/ui/feedback";
import { CM_WORDS } from "./contentModel";

const ASK_MS = 2500;
let ask: { key: string; at: number } | null = null;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version++;
  listeners.forEach((l) => l());
};

/** Edit pressed on this file (its key — contentModel fileKeyOf) */
export function askEdit(key: string): void {
  const mine = { key, at: Date.now() };
  ask = mine;
  emit();
  setTimeout(() => {
    if (ask !== mine) return;
    ask = null;
    toast({ kind: "err", title: CM_WORDS.editNotHere });
  }, ASK_MS);
}

/** the Lightbox on show: is there a fresh ask for one of its item's keys? Taking it clears it (true = start the editor;
 *  `can` false = the item has no editor — the ask is dropped with the word) */
export function takeEditAsk(keys: readonly string[], can: boolean): boolean {
  if (!ask || Date.now() - ask.at > ASK_MS || !keys.includes(ask.key)) return false;
  ask = null;
  if (!can) toast({ kind: "err", title: CM_WORDS.editNotHere });
  return can;
}

/** re-renders a Lightbox when an ask comes (its effect then looks) */
export function useEditAsk(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
    () => 0,
  );
}
