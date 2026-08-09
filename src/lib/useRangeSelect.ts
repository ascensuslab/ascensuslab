"use client";

// THE shift-range selection hook (ADDENDUM-12 §6) — the logic that was
// copy-pasted three times (GenerationsScope, ImportsNext, ModelsNext), once.
// Semantics preserved from the History original: plain pick toggles and moves
// the anchor; shift-pick ADDS the anchor→target range; ⌘A picks everything.

import { useCallback, useRef, useState } from "react";

export function useRangeSelect(orderedIds: readonly string[]) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const anchorRef = useRef<string | null>(null);

  const pick = useCallback((id: string, shift: boolean) => {
    const anchor = anchorRef.current;
    anchorRef.current = id;
    if (shift && anchor) {
      const a = orderedIds.indexOf(anchor);
      const b = orderedIds.indexOf(id);
      if (a !== -1 && b !== -1) {
        const range = orderedIds.slice(Math.min(a, b), Math.max(a, b) + 1);
        setPicked((prev) => {
          const next = new Set(prev);
          for (const x of range) next.add(x);
          return next;
        });
        return;
      }
    }
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, [orderedIds]);

  const all = useCallback(() => setPicked(new Set(orderedIds)), [orderedIds]);
  const none = useCallback(() => {
    setPicked(new Set());
    anchorRef.current = null;
  }, []);

  return { picked, pick, all, none, setPicked };
}
