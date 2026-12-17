"use client";

// HC1 (2026-12-16) — which character each file of the bar was made for, read in the browser (RLS: the acting account's
// own rows; no route, no write), for the character check before a Generate (lib/studio/herCheck.ts): the reference row
// that stores the file (character_assets url / nobg_url), else the generation that made it (its row's character —
// lib/saved/saveGuard.ts originOfGuardRow, SG1's rule). Read as soon as the bar shows the files, so Generate asks at once;
// kept for the page's life (a file's character does not change). A failed or slow read = no question (the press goes as
// before HC1).

import { useCallback, useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { originOfGuardRow } from "@/lib/saved/saveGuard";
import type { HerFacts } from "@/lib/studio/herCheck";

/** files per list filter: the URLs ride in the request's query string (MI1's limit) */
const CHUNK = 20;
/** how long a press waits for a read still on its way before it goes without the check */
const WAIT_MS = 2500;

type Gen = { image_urls: string[] | null; character_id?: unknown; cids?: unknown; rc?: unknown };
type Asset = { url: string | null; nobg_url?: string | null; character_id: string | null };

/** the files' characters (empty = no row says); throws on a read error. CX1: the content menu's candid photos ask it too */
export async function readHerFacts(urls: readonly string[]): Promise<Map<string, string[]>> {
  const db = createClient();
  const parts: string[][] = [];
  for (let i = 0; i < urls.length; i += CHUNK) parts.push(urls.slice(i, i + CHUNK));
  const rows = <T,>(r: { data: unknown; error: { message: string } | null }): T[] => {
    if (r.error) throw new Error(r.error.message);
    return (r.data ?? []) as T[];
  };
  const read = await Promise.all(
    parts.map(async (part) => {
      const [gens, byUrl, byCut] = await Promise.all([
        db.from("generations").select("image_urls, character_id, cids:params->characterIds, rc:params->run->characterId").overlaps("image_urls", part).limit(200).then((r) => rows<Gen>(r)),
        db.from("character_assets").select("url, character_id").in("url", part).then((r) => rows<Asset>(r)),
        db.from("character_assets").select("nobg_url, character_id").in("nobg_url", part).then((r) => rows<Asset>(r)),
      ]);
      return { part, gens, assets: [...byUrl.map((a) => ({ url: a.url, id: a.character_id })), ...byCut.map((a) => ({ url: a.nobg_url ?? null, id: a.character_id }))] };
    }),
  );
  const out = new Map<string, string[]>(urls.map((u) => [u, []]));
  const tie = (url: string, who: string) => {
    const list = out.get(url);
    if (list && !list.includes(who)) list.push(who);
  };
  for (const { part, gens, assets } of read) {
    const asked = new Set(part);
    // her reference rows first, then the generation (a file is stored by one row only — MI1, 2026-12-14 — this only orders)
    for (const a of assets) if (a.url && a.id && asked.has(a.url)) tie(a.url, a.id);
    for (const g of gens) {
      const who = originOfGuardRow(g);
      if (who) for (const f of g.image_urls ?? []) if (asked.has(f)) tie(f, who);
    }
  }
  return out;
}

/** the facts of these files, read as soon as they are known; `facts(urls)` awaits what is still on its way (at most
 *  WAIT_MS) — null when a read failed or did not come back in time */
export function useHerFacts(urls: readonly string[]): (urls: readonly string[]) => Promise<HerFacts | null> {
  const known = useRef(new Map<string, readonly string[]>());
  const pending = useRef(new Map<string, Promise<boolean>>());
  const start = useCallback((list: readonly string[]) => {
    const ask = [...new Set(list)].filter((u) => !known.current.has(u) && !pending.current.has(u));
    if (ask.length) {
      const p = readHerFacts(ask)
        .then((m) => {
          for (const [u, who] of m) known.current.set(u, who);
          return true;
        })
        .catch(() => false)
        .finally(() => {
          for (const u of ask) pending.current.delete(u);
        });
      for (const u of ask) pending.current.set(u, p);
    }
    return Promise.all([...new Set(list)].map((u) => pending.current.get(u) ?? Promise.resolve(known.current.has(u))));
  }, []);
  const key = [...new Set(urls)].sort().join(" ");
  useEffect(() => {
    if (key) void start(key.split(" "));
  }, [key, start]);
  return useCallback(
    async (list: readonly string[]) => {
      if (!list.length) return new Map();
      const done = await Promise.race([start(list).then((oks) => oks.every(Boolean)), new Promise<false>((r) => setTimeout(() => r(false), WAIT_MS))]);
      return done ? new Map(list.map((u) => [u, known.current.get(u) ?? []])) : null;
    },
    [start],
  );
}
