"use client";

// BK1 (2026-12-31, Adam: "I filtered by model, clicked a content, Open Playground, went back: it sends me to All
// generations without the filters"): a list's filters live in the page's address, so Back, a reload and a copied link
// find them. Trending, Saved and the Library had their own; this is the one hook for the other lists.
//   const [query, edit] = useUrlQuery();
//   edit((p) => p.set("type", "video"));          // in place: a filter (Back leaves the page)
//   edit((p) => p.set("original", key), "push");  // a view of its own: Back returns to the list
// - The change is made on the address as it is NOW (window.location), never on the query of the last render: Next hands a
//   new query over a moment later (a transition), and a second click made meanwhile must not undo the first.
// - The rest of the query stays as it was. Nothing changed → nothing written.

import { useCallback, useMemo } from "react";
import { useSearchParams } from "next/navigation";

export type EditQuery = (change: (p: URLSearchParams) => void, how?: "replace" | "push") => void;

/** the address after `change` ("/feed?type=video"), or null: nothing changed. Pure. */
export function editedHref(loc: Pick<Location, "pathname" | "search" | "hash">, change: (p: URLSearchParams) => void): string | null {
  const p = new URLSearchParams(loc.search);
  const was = p.toString();
  change(p);
  const next = p.toString();
  return next === was ? null : `${loc.pathname}${next ? `?${next}` : ""}${loc.hash}`;
}

/** → the page's query as last handed over (the same object while it says the same), and the way to change it */
export function useUrlQuery(): [URLSearchParams, EditQuery] {
  // null outside a router (the goldens render pages bare): an empty query
  const params = useSearchParams() as { toString(): string } | null;
  const qs = params?.toString() ?? "";
  const query = useMemo(() => new URLSearchParams(qs), [qs]);
  const edit = useCallback<EditQuery>((change, how = "replace") => {
    const href = editedHref(window.location, change);
    if (href === null) return;
    // a null state, as Next's docs say: useSearchParams then follows (a state carrying Next's own marker does not)
    if (how === "push") window.history.pushState(null, "", href);
    else window.history.replaceState(null, "", href);
  }, []);
  return [query, edit];
}
