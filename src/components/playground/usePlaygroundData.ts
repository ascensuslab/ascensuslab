"use client";

// The Playground's reads (slice U4, 2026-10-12 — Hairline README §4 / §5; State "Data the screens need: Models: id,
// provider, capability, price unit, plus whether it's used in your workflows"). All through the client cache (a revisit
// paints the last answer at once and reads behind it — docs/INSTANT.md):
//   useCatalogLists — PV1 (2026-10-30): the ONE catalog over every provider (GET /api/models?providers=all&all=1 — the 413
//     media models, every chat model, the GPU worker: AnyEntry rows, each with its `provider`) and the curated set of each
//     (GET /api/models?providers=all — its order leads the grid); their own cache keys (the Workflows picker keeps reading
//     the media lists — /api/models, ?all=1);
//   useUsedCounts — the library (GET /api/workflows: the system workflows it lists + the account's own) → how many call
//     each model (catalogView.usedCountsOf);
//   useAccountOutputs — the account's newest finished outputs (one select under RLS: the row's mode, model, first file and
//     params.run.model) → per catalog model: its newest still (the tile's picture) and its finished outputs (the Runs strip
//     shows a Wan bar clip as a try of Wan 3.0 Prime's reference-to-video — it was one; AR4: a Qwen 2.1 swap row is the app's
//     own "worker:qwen21-bfs" — its tile's still);
//   useKeyBalance — the active key's balance (the account menu's read, GET /api/account/key-balances?provider=atlas —
//     free), for the cost note's "$16.34 left on your Atlas key".
// No paid call here: reads only.

import { useEffect, useMemo, useState, useSyncExternalStore, useCallback } from "react";
import { cachedFetch, peek, subscribe } from "@/lib/clientCache";
import { createClient } from "@/lib/supabase/client";
import { WF_KEYS, getLibrary, type LibraryAnswer } from "@/lib/workflows/client";
import { useKeyMeta } from "@/components/shell/KeyMeta";
import { loadAtlasBalancesIfStale, useAtlasBalances } from "@/lib/useAtlasBalances";
import { balanceText } from "@/lib/useAtlasBalances";
import { mediaKindOf } from "@/components/models/modelsView";
import { catalogIdOfRow, usedCountsOf } from "@/components/playground/catalogView";
import type { AnyEntry, UnifiedListAnswer } from "@/lib/models/types";

const LIST_TTL = 10 * 60_000;
async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body;
}
/** PV1: the one catalog's keys (the media lists' "models:list" / "models:list:all" stay the Workflows picker's) */
export const listKey = (all: boolean) => (all ? "models:unified:all" : "models:unified");
export const readList = (all: boolean) =>
  cachedFetch(listKey(all), () => getJson<UnifiedListAnswer>(`/api/models?providers=all${all ? "&all=1" : ""}`), { ttlMs: LIST_TTL });

function useCached<T>(key: string, load: () => Promise<T>): { value: T | null; error: string | null } {
  const listen = useCallback((cb: () => void) => subscribe(key, cb), [key]);
  const read = useCallback(() => peek<T>(key) ?? null, [key]);
  const value = useSyncExternalStore(listen, read, () => null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    load().catch((e: unknown) => on && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      on = false;
    };
    // the loader is keyed by `key`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { value, error };
}

export function useCatalogLists(): { all: AnyEntry[] | null; curated: AnyEntry[] | null; error: string | null } {
  const a = useCached(listKey(true), () => readList(true));
  const c = useCached(listKey(false), () => readList(false));
  return { all: a.value?.models ?? null, curated: c.value?.models ?? null, error: a.error };
}

/** catalog id → how many of the account's workflows call it (null until the library is read) */
export function useUsedCounts(): Map<string, number> | null {
  const lib = useCached<LibraryAnswer>(WF_KEYS.library, () => getLibrary());
  return useMemo(() => (lib.value ? usedCountsOf([...lib.value.builtins, ...lib.value.workflows]) : null), [lib.value]);
}

export type AccountOutput = { id: string; catalogId: string; url: string; video: boolean; createdAt: number };
type OutRow = { id: string; mode: string | null; model: string | null; image_urls: string[] | null; created_at: string; run_model: string | null };
const OUTPUTS_KEY = "pg:outputs";
const OUTPUTS_LIMIT = 400;
async function selectOutputs(): Promise<OutRow[]> {
  const { data, error } = await createClient()
    .from("generations")
    .select("id, mode, model, image_urls, created_at, run_model:params->run->>model")
    .eq("status", "completed")
    .is("archived_at", null)
    .not("image_urls", "is", null)
    .order("created_at", { ascending: false })
    .limit(OUTPUTS_LIMIT);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as OutRow[];
}

/** the account's finished outputs per catalog model (newest first), from the rows the app's own pipelines and the model
 *  runs wrote; `known` = the ids the catalog holds */
export function useAccountOutputs(known: ((id: string) => boolean) | null): Map<string, AccountOutput[]> {
  const rows = useCached<OutRow[]>(OUTPUTS_KEY, () => cachedFetch(OUTPUTS_KEY, selectOutputs, { ttlMs: 30_000 })).value;
  return useMemo(() => {
    const out = new Map<string, AccountOutput[]>();
    if (!rows || !known) return out;
    for (const r of rows) {
      const id = catalogIdOfRow({ mode: r.mode, model: r.model, runModel: r.run_model }, known);
      const url = r.image_urls?.find((u) => typeof u === "string" && /^https?:/.test(u));
      if (!id || !url) continue;
      const kind = mediaKindOf(url);
      if (kind === "audio" || kind === null) continue;
      const list = out.get(id) ?? [];
      list.push({ id: r.id, catalogId: id, url, video: kind === "video", createdAt: Date.parse(r.created_at) || 0 });
      out.set(id, list);
    }
    return out;
  }, [rows, known]);
}

/** the active key's balance for the cost note (read when stale, as the account menu does); null = not read / no key */
export function useKeyBalance(): { usd: number; text: string } | null {
  const { meta } = useKeyMeta();
  const bal = useAtlasBalances();
  const activeId = meta?.active?.id ?? null;
  const hasKeys = (meta?.keys.length ?? 0) > 0;
  useEffect(() => {
    if (hasKeys) loadAtlasBalancesIfStale();
  }, [hasKeys]);
  const b = activeId ? bal.byId[activeId] : undefined;
  if (!b || !b.ok) return null;
  return { usd: b.balance, text: balanceText(b) };
}
