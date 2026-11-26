"use client";

// The account's prompt templates (ST2; /api/studio/templates): read once per visit, then kept here as they are
// added, changed and deleted. A write that fails throws its words (the caller toasts them).

import { useCallback, useEffect, useState } from "react";
import type { StudioTemplate } from "@/lib/studio/play";

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? `The templates did not answer (${res.status}).`);
  return body;
}

export function useTemplates(): {
  list: StudioTemplate[] | null;
  save: (t: { id?: string; name: string; prompt: string }) => Promise<StudioTemplate>;
  remove: (id: string) => Promise<void>;
} {
  const [list, setList] = useState<StudioTemplate[] | null>(null);
  useEffect(() => {
    let live = true;
    call<{ templates: StudioTemplate[] }>("/api/studio/templates")
      .then((b) => live && setList(b.templates))
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, []);
  const save = useCallback(async (t: { id?: string; name: string; prompt: string }) => {
    const { template } = await call<{ template: StudioTemplate }>("/api/studio/templates", { method: "POST", body: JSON.stringify(t) });
    setList((l) => [template, ...(l ?? []).filter((x) => x.id !== template.id)]);
    return template;
  }, []);
  const remove = useCallback(async (id: string) => {
    await call<{ deleted: boolean }>(`/api/studio/templates?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    setList((l) => (l ?? []).filter((x) => x.id !== id));
  }, []);
  return { list, save, remove };
}
