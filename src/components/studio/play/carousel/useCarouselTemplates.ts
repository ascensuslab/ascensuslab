"use client";

// The Carousel templates in the page (CB5b, 2026-12-02; the rules: src/lib/studio/carouselTemplates.ts): the account's
// rows read once a visit (GET /api/studio/carousel-templates) into ONE store the Carousel bar and the Templates dialog
// share, so an edit in the dialog shows in the bar at once; save / delete / hide / bring back through the route.

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { toast } from "@/components/ui/feedback";
import { hiddenCarouselBuiltins, managedCarouselTemplates, mergeCarouselTemplates, positionDefsOf, type CarouselTemplate, type ManagedTemplate } from "@/lib/studio/carouselTemplates";

const URL_ = "/api/studio/carousel-templates";
let saved: CarouselTemplate[] | null = null;
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();
const set = (next: CarouselTemplate[]) => {
  saved = next;
  for (const f of subs) f();
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
function load(): void {
  loading ??= fetch(URL_, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`carousel templates: ${r.status}`))))
    .then((a: { templates?: CarouselTemplate[] }) => set(a.templates ?? []))
    .catch(() => {
      loading = null;
      set(saved ?? []);
    });
}
const said = async (r: Response, title: string): Promise<boolean> => {
  if (r.ok) return true;
  const a = (await r.json().catch(() => ({}))) as { error?: string };
  toast({ kind: "err", title, detail: a.error ?? `The server answered ${r.status}.` });
  return false;
};

/** CT1: `model` = the template's model (absent = the one it had) */
export type CarouselTemplateSave = Pick<CarouselTemplate, "name" | "line" | "ask" | "prompt" | "promptNoFace"> & { id?: string | null; builtin?: string | null; model?: CarouselTemplate["model"] };

export function useCarouselTemplates() {
  const rows = useSyncExternalStore(subscribe, () => saved, () => null);
  useEffect(() => load(), []);
  const list = useMemo(() => mergeCarouselTemplates(rows ?? []), [rows]);
  const hidden = useMemo(() => hiddenCarouselBuiltins(rows ?? []), [rows]);
  const defs = useMemo(() => positionDefsOf(list), [list]);
  /** CM1: every template for the bar's manager, each with its Shown tick */
  const all = useMemo(() => managedCarouselTemplates(rows ?? []), [rows]);

  /** a built-in's edit makes (or updates) the account's copy; no id and no builtin = a new position of its own */
  const save = useCallback(async (t: CarouselTemplateSave): Promise<CarouselTemplate | null> => {
    const id = t.id && !t.id.startsWith("builtin:") ? t.id : undefined;
    const r = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...t, id }) });
    const a = (await r.clone().json().catch(() => ({}))) as { template?: CarouselTemplate };
    if (!(await said(r, "Not saved")) || !a.template) return null;
    const got = a.template;
    set([got, ...(saved ?? []).filter((x) => x.id !== got.id)]);
    return got;
  }, []);
  /** one of the account's own to the Trash; a built-in's copy going = back to the original */
  const remove = useCallback(async (t: CarouselTemplate): Promise<boolean> => {
    if (t.id.startsWith("builtin:")) return false;
    if (!(await said(await fetch(`${URL_}?id=${encodeURIComponent(t.id)}`, { method: "DELETE" }), "Not deleted"))) return false;
    set((saved ?? []).filter((x) => x.id !== t.id));
    return true;
  }, []);
  /** a built-in (or its copy) deleted for the account: out of the list and the bar; Bring back undoes it */
  const hide = useCallback(async (t: CarouselTemplate): Promise<boolean> => {
    if (!t.builtin) return false;
    if (!(await said(await fetch(`${URL_}?builtin=${encodeURIComponent(t.builtin)}`, { method: "DELETE" }), "Not deleted"))) return false;
    const list0 = saved ?? [];
    const copy = list0.find((x) => x.builtin === t.builtin);
    set(copy ? list0.map((x) => (x === copy ? { ...x, hidden: true as const } : x)) : [{ ...t, id: `hidden:${t.builtin}`, ask: "", hidden: true as const }, ...list0]);
    return true;
  }, []);
  const bringBack = useCallback(async (key: string): Promise<boolean> => {
    const r = await fetch(URL_, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ builtin: key, hidden: false }) });
    if (!(await said(r, "Not brought back"))) return false;
    set((saved ?? []).flatMap((x) => (x.builtin !== key || !x.hidden ? [x] : x.ask.trim() ? [{ ...x, hidden: undefined }] : [])));
    return true;
  }, []);

  /** CM1: the manager's Shown tick — a built-in deleted for the account / back (hide · bringBack), one of its own kept
   *  out of the bar / back (PATCH { id, hidden }) */
  const setShown = useCallback(async (t: ManagedTemplate, shown: boolean): Promise<boolean> => {
    if (t.builtin) return shown ? bringBack(t.builtin) : hide(t);
    const r = await fetch(URL_, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: t.id, hidden: !shown }) });
    if (!(await said(r, shown ? "Not shown" : "Not hidden"))) return false;
    set((saved ?? []).map((x) => (x.id !== t.id ? x : shown ? { ...x, hidden: undefined } : { ...x, hidden: true as const })));
    return true;
  }, [bringBack, hide]);

  return { loaded: rows !== null, list, hidden, defs, all, save, remove, hide, bringBack, setShown };
}
export type CarouselTemplatesApi = ReturnType<typeof useCarouselTemplates>;
