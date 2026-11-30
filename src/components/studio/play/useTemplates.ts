"use client";

// The account's prompt templates (ST2; /api/studio/templates): read once per visit, then kept here as they are
// added, changed and deleted. A write that fails throws its words (the caller toasts them).
// CS1 (2026-11-30): a template's kind is read as the server keeps it — image, video or meta (a meta prompt), else none.

import { useCallback, useEffect, useState } from "react";
import { readTemplateKind, type StudioTemplate, type TemplateKind } from "@/lib/studio/play";
import { offerUndo } from "@/lib/trash/undo";

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? `The templates did not answer (${res.status}).`);
  return body;
}

// a template from before ST2c / TE1 / TE2 (or a server mid-deploy) has no tags: none, no kind
const tidy = (t: StudioTemplate): StudioTemplate => ({ ...t, characters: Array.isArray(t.characters) ? t.characters : [], engines: Array.isArray(t.engines) ? t.engines : [], kind: readTemplateKind(t.kind) });

export function useTemplates(): {
  list: StudioTemplate[] | null;
  save: (t: { id?: string; name: string; prompt: string; characters?: string[]; engines?: string[]; kind?: TemplateKind | null }) => Promise<StudioTemplate>;
  remove: (id: string) => Promise<void>;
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
  const save = useCallback(async (t: { id?: string; name: string; prompt: string; characters?: string[]; engines?: string[]; kind?: TemplateKind | null }) => {
    const template = tidy((await call<{ template: StudioTemplate }>("/api/studio/templates", { method: "POST", body: JSON.stringify(t) })).template);
    setList((l) => [template, ...(l ?? []).filter((x) => x.id !== template.id)]);
    return template;
  }, []);
  const remove = useCallback(async (id: string) => {
    offerUndo(await call<{ deleted: boolean; trash?: string[] }>(`/api/studio/templates?id=${encodeURIComponent(id)}`, { method: "DELETE" }));
    setList((l) => (l ?? []).filter((x) => x.id !== id));
  }, []);
  return { list, save, remove };
}
