// History's full read as one same-origin request (OP11, 2026-12-08): GET /api/history/read?k=&trash=1 — the server makes
// the reads next to the database (lib/history/read.ts, the same readers the browser uses) and streams the answer.
// `readHistoryRoute` tells the hook which of three things happened:
//   ok       a 200 whose body has the right shape (isHistoryAnswer)
//   aborted  the hook's signal fired (a newer load or the page left): nothing to use and NOTHING to fall back to
//   failed   anything else — another status, a body that is not JSON or not the shape, the network: the hook reads
//            itself, once (no retry loop)

import { isHistoryAnswer, readK, type HistoryRead } from "@/lib/history/read";
import { historyReadUrl, takeHistoryEarly } from "@/lib/early/historyEarly";

export type RouteRead = { ok: HistoryRead & { trashed?: string[] } } | { aborted: true } | { failed: string };

export { historyReadUrl };

export async function readHistoryRoute(k: number, trash: boolean, signal: AbortSignal, fetchFn: typeof fetch = fetch): Promise<RouteRead> {
  if (readK(String(k)) === null) return { failed: "k out of range" };
  let out: RouteRead;
  try {
    const res = await fetchFn(historyReadUrl(k, trash), { signal, cache: "no-store", credentials: "same-origin" });
    if (res.status !== 200) out = { failed: `status ${res.status}` };
    else {
      const body: unknown = await res.json();
      out = isHistoryAnswer(body, trash) ? { ok: body } : { failed: "shape" };
    }
  } catch (e) {
    out = { failed: e instanceof Error ? e.message : String(e) };
  }
  // an abort wins over whatever came back with it: the answer is not wanted any more
  return signal.aborted ? { aborted: true } : out;
}

/** The page's first read (nothing held yet, page scale 1, the Trash ids): the document's early read when the boot script
 *  started one (lib/early/historyEarly.ts) and it answered cleanly with the right shape; else the route read above. */
export async function readHistoryFirst(signal: AbortSignal, fetchFn: typeof fetch = fetch, early: Promise<unknown> | null = takeHistoryEarly()): Promise<RouteRead> {
  if (early) {
    const v = await early.catch(() => null);
    if (signal.aborted) return { aborted: true };
    if (isHistoryAnswer(v, true)) return { ok: v };
  }
  return readHistoryRoute(1, true, signal, fetchFn);
}
