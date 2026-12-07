"use client";

// OP3 (2026-12-07): two small helpers for memoized children — the React Compiler is NOT installed in this app, so a
// child wrapped in `memo` only skips a render when every prop keeps its identity.
//   · useStableCallback(fn): one function for the component's whole life that always runs the latest `fn` (a handler a
//     memoized child gets; never call it during render — it sees the last committed `fn`).
//   · useStableRows(rows, idOf, sigOf): structural sharing for a list rebuilt each render — a row whose signature did not
//     change comes back as the SAME object it was last time, so `memo(Row)` skips it.

import { useCallback, useInsertionEffect, useMemo, useRef, useState } from "react";

export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  useInsertionEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: A) => ref.current(...args), []);
}

/** `rows` with every row whose `sigOf` is unchanged since the last list replaced by that list's object (by `idOf`). The
 *  signature must cover everything the row's view draws from it. The cache is a derived one (the same rows always give
 *  the same output), kept in a Map that lives as long as the component. */
export function useStableRows<T>(rows: readonly T[], idOf: (r: T) => string, sigOf: (r: T) => string): readonly T[] {
  const [cache] = useState(() => new Map<string, { sig: string; row: T }>());
  // (idOf / sigOf are read when `rows` changes — pass module-level functions)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => shareRows(rows, cache, idOf, sigOf), [rows, cache]);
}

function shareRows<T>(rows: readonly T[], cache: Map<string, { sig: string; row: T }>, idOf: (r: T) => string, sigOf: (r: T) => string): readonly T[] {
  // rows a filter hides stay cached (a chip toggled back reuses them); a bound so it never grows without end
  if (cache.size > 5000) cache.clear();
  const out = rows.map((r) => {
    const id = idOf(r);
    const sig = sigOf(r);
    const was = cache.get(id);
    if (was && was.sig === sig) return was.row;
    cache.set(id, { sig, row: r });
    return r;
  });
  return out;
}
