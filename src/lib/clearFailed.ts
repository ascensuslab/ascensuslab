// Client side of POST /api/video/clear-failed: the Studio header clears every failed row, a character page only its own
// (characterId). Throws with the route's error. F2: it drops All generations' early first screen at its start and its
// answer (lib/early/feedEarly.ts) — the rows it clears must not come back from a read made before it.

import { dropFeedEarly } from "@/lib/early/feedEarly";

export type ClearFailedResult = { cleared: number; ids: string[] };

export async function postClearFailed(characterId?: string): Promise<ClearFailedResult> {
  dropFeedEarly();
  const res = await fetch("/api/video/clear-failed", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(characterId ? { characterId } : {}),
  }).finally(() => dropFeedEarly());
  const data = (await res.json().catch(() => ({}))) as Partial<ClearFailedResult> & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return { cleared: data.cleared ?? 0, ids: Array.isArray(data.ids) ? data.ids : [] };
}

/** The toast line: "3 failed videos cleared". */
export const clearedTitle = (n: number) => `${n} failed ${n === 1 ? "video" : "videos"} cleared`;
