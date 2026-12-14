"use client";

// MI1 · the Lightbox's ids (the rule: lib/mediaIds.ts). One store per page load: the Lightbox WANTS the files around the
// item on show (wantMediaIds — the open one and its neighbours), every want of a moment goes out together after WAIT_MS
// in ONE request (POST /api/media/ids, ≤ MEDIA_IDS_MAX files), and an answer is kept for the page's life (a file's row
// never changes). An item the page already knows the row of (LbItem.dbId, a reference's asset id) is never asked.
// A failed ask is asked again at the next want; Copy id meanwhile waits for it (mediaIdFor).

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { MEDIA_IDS_MAX, fileUrlOf } from "@/lib/mediaIds";
import { writeClipboard } from "@/lib/clipboard";
import { COPIED_MS, LB_COPY, pageIdOf, type LbItem } from "@/components/lightbox/lightboxModel";

const WAIT_MS = 40;
/** the Lightbox asks for the one on show and this many on each side (← → land on a known id) */
export const ID_AHEAD = 12;
const known = new Map<string, string>();
const toAsk = new Set<string>();
const inFlight = new Map<string, Promise<void>>();
let timer: ReturnType<typeof setTimeout> | null = null;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version++;
  for (const l of listeners) l();
};

/** a file the store can ask about: an https URL (a blob: or data: picture made in the browser has no row) */
const askable = (url: string): boolean => /^https:\/\//.test(url);

/** an item's id as far as it is known: the row the page gave (dbId), a reference's asset, else the answer for its file;
 *  null = not known yet. A file the store cannot ask about (made in the browser) → the page's own words for it. */
export function knownIdOf(item: Pick<LbItem, "url" | "id" | "dbId" | "reference">): string | null {
  const page = pageIdOf(item);
  if (page) return page;
  if (!item.url || !askable(item.url)) return item.id || null;
  return known.get(fileUrlOf(item.url)) ?? null;
}

async function flush(): Promise<void> {
  timer = null;
  const urls = [...toAsk].slice(0, MEDIA_IDS_MAX);
  if (!urls.length) return;
  for (const u of urls) toAsk.delete(u);
  const ask = (async () => {
    try {
      const res = await fetch("/api/media/ids", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ urls }) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const b = (await res.json()) as { ids?: Record<string, string> };
      for (const [u, id] of Object.entries(b.ids ?? {})) if (typeof id === "string" && id) known.set(u, id);
    } catch (e) {
      console.warn("lightbox: the ids could not be read", e instanceof Error ? e.message : e);
    } finally {
      for (const u of urls) inFlight.delete(u);
      emit();
    }
  })();
  for (const u of urls) inFlight.set(u, ask);
  if (toAsk.size) schedule();
  await ask;
}
function schedule(): void {
  if (!timer) timer = setTimeout(() => void flush(), WAIT_MS);
}

/** the Lightbox wants these items' ids (the one on show first): the unknown ones are asked together */
export function wantMediaIds(items: readonly Pick<LbItem, "url" | "id" | "dbId" | "reference">[]): void {
  for (const it of items) {
    if (pageIdOf(it) || !it.url || !askable(it.url)) continue;
    const f = fileUrlOf(it.url);
    if (!known.has(f) && !inFlight.has(f)) toAsk.add(f);
  }
  if (toAsk.size) schedule();
}

/** the item's id, asked now if it is not known (Copy id pressed before the answer came); null = it could not be read */
export async function mediaIdFor(item: Pick<LbItem, "url" | "id" | "dbId" | "reference">): Promise<string | null> {
  const now = knownIdOf(item);
  if (now) return now;
  const f = fileUrlOf(item.url);
  if (!inFlight.has(f)) {
    wantMediaIds([item]);
    if (timer) clearTimeout(timer);
    void flush();
  }
  await inFlight.get(f);
  return knownIdOf(item);
}

/** re-renders the caller when an answer lands (the ids are read with knownIdOf) */
export function useMediaIdsVersion(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
    () => 0,
  );
}

/** the Lightbox's id for the item on show (desktop and phone): `shown` = the id (the reading mark while it is read),
 *  `word` = the Copy id button's ("Copy id" · "Copied" · "Not copied" for COPIED_MS), `copy` = the press — the id (waited
 *  for when it is still being read) on the clipboard; "Copied" only when it got there. Wants the neighbours' ids too. */
export function useLightboxId(items: readonly LbItem[], index: number): { id: string | null; shown: string; word: string; copy: (near?: Element | null) => void } {
  useMediaIdsVersion();
  const item = index >= 0 ? items[index] : undefined;
  useEffect(() => {
    if (index >= 0) wantMediaIds([items[index], ...items.slice(Math.max(0, index - ID_AHEAD), index + ID_AHEAD + 1)].filter(Boolean));
  }, [items, index]);
  const [said, setSaid] = useState<{ key: string; ok: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const id = item ? knownIdOf(item) : null;
  const copy = (near?: Element | null) => {
    if (!item) return;
    const key = item.key;
    void writeClipboard(id ?? mediaIdFor(item), near).then((ok) => {
      setSaid({ key, ok });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaid(null), COPIED_MS);
    });
  };
  const word = said && item && said.key === item.key ? (said.ok ? LB_COPY.copied : LB_COPY.copyFailed) : LB_COPY.copy;
  return { id, shown: id ?? LB_COPY.idReading, word, copy };
}
