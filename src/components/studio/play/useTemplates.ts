"use client";

// The account's prompt templates (ST2; /api/studio/templates): read once per visit, then kept here as they are
// added, changed and deleted. A write that fails throws its words (the caller toasts them).
// TPR1 (2026-12-06, Adam): `save` with `rewrite: true` changes a template's text (Edit prompt); `removeTries` takes picked
// tries out of a template (values.out) at once, saved behind, put back if the save fails (useSessions' SR2 way).
// TN1 (2026-12-17): `save` with `note` sets the template's note ("" removes it; left out = kept). TM2: `model` the same way.

import { useCallback, useEffect, useState } from "react";
import type { StudioTemplate, TemplateKind } from "@/lib/studio/play";
import { readPastPrompts, TEMPLATE_WORDS } from "@/lib/studio/templatePrompts";
import { readOut, withOut } from "@/lib/studio/session";
import { toast } from "@/components/ui/feedback";
import { offerUndo } from "@/lib/trash/undo";

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? `The templates did not answer (${res.status}).`);
  return body;
}

// a template from before ST2c / TE1 / TE2 (or a server mid-deploy) has no tags: none, no kind
// (TPR1: and no earlier texts, nothing removed by hand)
const tidy = (t: StudioTemplate): StudioTemplate => {
  const { prompts: p, out: o, note: n, model: m, ...rest } = t;
  const prompts = readPastPrompts(p);
  const out = readOut(o);
  return { ...rest, characters: Array.isArray(t.characters) ? t.characters : [], engines: Array.isArray(t.engines) ? t.engines : [], kind: t.kind === "image" || t.kind === "video" ? t.kind : null, ...(prompts.length ? { prompts } : {}), ...(out ? { out } : {}), ...(typeof n === "string" && n.trim() ? { note: n } : {}), ...(typeof m === "string" && m.trim() ? { model: m } : {}) };
};
type SaveInput = { id?: string; name: string; prompt: string; characters?: string[]; engines?: string[]; kind?: TemplateKind | null; rewrite?: boolean; note?: string; model?: string | null };

export function useTemplates(): {
  list: StudioTemplate[] | null;
  save: (t: SaveInput) => Promise<StudioTemplate>;
  remove: (id: string) => Promise<void>;
  /** TPR1: the picked tries (tile keys) no longer count for the template; History keeps them */
  removeTries: (id: string, keys: readonly string[]) => void;
} {
  const [list, setList] = useState<StudioTemplate[] | null>(null);
  useEffect(() => {
    let live = true;
    call<{ templates: StudioTemplate[] }>("/api/studio/templates")
      .then((b) => live && setList(b.templates.map(tidy)))
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, []);
  const save = useCallback(async (t: SaveInput) => {
    const template = tidy((await call<{ template: StudioTemplate }>("/api/studio/templates", { method: "POST", body: JSON.stringify(t) })).template);
    setList((l) => [template, ...(l ?? []).filter((x) => x.id !== template.id)]);
    return template;
  }, []);
  const remove = useCallback(async (id: string) => {
    offerUndo(await call<{ deleted: boolean; trash?: string[] }>(`/api/studio/templates?id=${encodeURIComponent(id)}`, { method: "DELETE" }));
    setList((l) => (l ?? []).filter((x) => x.id !== id));
  }, []);
  const removeTries = useCallback((id: string, keys: readonly string[]) => {
    const before = list?.find((t) => t.id === id);
    if (!before || !keys.length) return;
    const ks = [...new Set(keys)];
    setList((l) => (l ?? []).map((t) => (t.id === id ? { ...t, out: withOut(t.out, ks) } : t)));
    toast({ kind: "ok", title: TEMPLATE_WORDS.removed, detail: TEMPLATE_WORDS.removedLine });
    call<{ template: StudioTemplate }>("/api/studio/templates", { method: "PATCH", body: JSON.stringify({ id, out: ks }) }).catch((e: unknown) => {
      // put back only these keys (another Remove made since keeps its own)
      setList((l) =>
        (l ?? []).map((t) => {
          if (t.id !== id) return t;
          const back = (t.out ?? []).filter((k) => !ks.includes(k) || before.out?.includes(k));
          return { ...t, out: back.length ? back : undefined };
        }),
      );
      toast({ kind: "err", title: "Not removed", detail: e instanceof Error ? e.message : String(e) });
    });
  }, [list]);
  return { list, save, remove, removeTries };
}
