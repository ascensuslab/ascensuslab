"use client";

// SG1 (2026-12-13) — what the save guard needs from the database, read in the browser (RLS: the acting account's own rows):
// each output row's character (Subject 1, params.characterIds, params.run.characterId — lib/saved/saveGuard.ts
// originOfGuardRow) and the account's characters' names (a character not there is gone: her outputs never warn). Read as
// soon as the picker knows its rows, so Save asks at once; a failed read = no question (the save goes through as before
// SG1). No route, no write.

import { useCallback, useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { originOfGuardRow, type GuardItem } from "@/lib/saved/saveGuard";

export type GuardFacts = { items: GuardItem[]; names: Map<string, string> };

const CHUNK = 100;

/** the rows' origins and the live characters' names; throws on a read error */
export async function readGuardFacts(rowIds: readonly string[]): Promise<GuardFacts> {
  const ids = [...new Set(rowIds.filter(Boolean))];
  const db = createClient();
  const parts: string[][] = [];
  for (let i = 0; i < ids.length; i += CHUNK) parts.push(ids.slice(i, i + CHUNK));
  const [rows, chars] = await Promise.all([
    Promise.all(
      parts.map(async (part) => {
        const { data, error } = await db.from("generations").select("id, character_id, cids:params->characterIds, rc:params->run->characterId").in("id", part);
        if (error) throw new Error(error.message);
        return (data ?? []) as { id: string; character_id?: unknown; cids?: unknown; rc?: unknown }[];
      }),
    ),
    ids.length
      ? db
          .from("characters")
          .select("id, name")
          .limit(1000)
          .then(({ data, error }) => {
            if (error) throw new Error(error.message);
            return (data ?? []) as { id: string; name: string | null }[];
          })
      : Promise.resolve([] as { id: string; name: string | null }[]),
  ]);
  const origin = new Map(rows.flat().map((r) => [r.id, originOfGuardRow(r)]));
  return {
    items: ids.map((id) => ({ id, origin: origin.get(id) ?? null })),
    names: new Map(chars.map((c) => [c.id, (c.name ?? "").trim() || "her"])),
  };
}

/** the facts of these rows, read as soon as they are known; `facts()` awaits that read — null when it failed */
export function useGuardFacts(rowIds: readonly string[]): () => Promise<GuardFacts | null> {
  const key = rowIds.join(",");
  const at = useRef<{ key: string; p: Promise<GuardFacts | null> } | null>(null);
  const start = useCallback((k: string) => {
    if (at.current?.key === k) return at.current.p;
    const p = k ? readGuardFacts(k.split(",")).catch(() => null) : Promise.resolve(null);
    at.current = { key: k, p };
    return p;
  }, []);
  useEffect(() => {
    if (key) void start(key);
  }, [key, start]);
  return useCallback(() => start(key), [key, start]);
}
