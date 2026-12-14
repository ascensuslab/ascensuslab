// F2 (2026-12-13, the audit's GO after F1's split, b-results/feed-first-split-after.md): on a document load of /feed
// (All generations) with an EMPTY query, the page's first screen — GET /api/feed/first (lib/feedFirst.ts: the newest 100
// rows, the runs they name, their Saved marks; one same-origin request, ~181 ms on the server) — starts with the document
// instead of after the page's code. Walk 7 (cold, 1440): the list left 50 ms after the last JS file, the tile came at
// 1.75-2.30 s and its names and Kept tags 280-480 ms after it (a second round in the browser). The other boots
// (savedEarly.ts, profilesEarly.ts) are the shape copied here:
//   - FEED_EARLY_BOOT, an async inline MODULE in the root layout beside the others (a plain inline script waits for every
//     stylesheet ahead of it and holds the parser): on /feed with no query at all (`?character=…` and every other query
//     read as today) it writes the start time and the key, then starts the ONE GET (FEED_FIRST_URL, the route's one
//     builder) and keeps the promise on window, unless its taken mark is set. It never throws and never rejects: a
//     non-2xx answer, bad JSON or any failure → null.
//   - F2b (2026-12-13, the audit's GO after F2's A/B, b-results/feed-boot-after.md): the same boot also starts the
//     Saved folder tree (savedEarly.ts SAVED_TREE_EARLY_START — the Saved boot's own statement, its slot, its mark, its
//     rules), behind the same path check: a Saved tag is its folder's path, and the tree started only after the page's
//     code (1.2-1.6 s on www, 420-620 ms long), so the tags came last. The Feed's first tree read (useSavedTree →
//     refreshSavedTree / freshSavedTree → readTree → takeSavedTreeEarly) takes it once, under 10 s, a clean answer only;
//     every write through the Saved routes and sign-out drop it (dropSavedEarly). Each read starts unless ITS mark is set.
//   - Not the character list (the audit, 13:24Z): the Feed's tiles draw no character name (FeedGrid: the picture, who
//     made it, the Kept and Saved tags; the section heads are the runs'), the list serves the Filter, the quick Save's
//     start folder, the Lightbox and a queued card's face — it stays the page's own read, after its code. Nor the open
//     runs (they must stay after the workflow_runs channel's join) nor the folder tree.
//   - takeFeedFirst(trashReady): useJobsFeed's FIRST mount pass takes it ONCE (the taken mark first, every key cleared,
//     whatever was there); it is used only when its key is the route's URL, it started under 10 s ago, its answer has
//     the route's shape (isFeedFirstAnswer), it was read with the page's own Trash rule (answer.trash === trashReady)
//     and no Feed write came between the take and its answer (the drops count) — anything else → the page's own reads,
//     which say their errors as before.
//   - Every Feed write — through the Saved routes (useSaved `call`: Move to Trash, Save, Restore…), Clear failed
//     (lib/clearFailed.ts), the shell's Undo (components/trash/UndoHost) — drops it at its start AND its answer, and so
//     does sign-out (AccountMenu): nothing read before a write is shown after it, nothing read for one session in another.
//     A drop also counts (FEED_EARLY_KEYS.drops), so an answer taken before the write and landing after it is not used.
// No dependencies but savedEarly.ts (none either) and a type: the root layout (a server component) imports this file.

import { SAVED_EARLY_GET, SAVED_TREE_EARLY_START } from "@/lib/early/savedEarly";
import type { FeedFirstAnswer } from "@/lib/feedFirst";

/** the route (lib/feedFirst.ts re-exports it): the boot and the take ask exactly this */
export const FEED_FIRST_URL = "/api/feed/first";
/** the page whose document load starts it (an empty query only) */
export const FEED_EARLY_PATH = "/feed";
/** where the boot keeps the promise, the time it started (Date.now()), the key it read, the take's mark, and how many
 *  drops happened on this document (a write or sign-out) */
export const FEED_EARLY_KEYS = { answer: "__rsFeedEarly", at: "__rsFeedEarlyAt", key: "__rsFeedEarlyKey", taken: "__rsFeedEarlyTaken", drops: "__rsFeedEarlyDrops" } as const;
/** an early read older than this is dropped (the other boots' 10 s) */
export const FEED_EARLY_MAX_MS = 10_000;

const j = JSON.stringify;
const K = FEED_EARLY_KEYS;
// the first screen (unless taken), then F2b's folder tree (savedEarly's statement and helper; unless ITS mark is set)
export const FEED_EARLY_BOOT = `(function(){try{var w=window;if(location.pathname!==${j(FEED_EARLY_PATH)}||location.search!==""||typeof fetch!=="function")return;if(!w[${j(K.taken)}]){w[${j(K.at)}]=Date.now();w[${j(K.key)}]=${j(FEED_FIRST_URL)};w[${j(K.answer)}]=fetch(${j(FEED_FIRST_URL)},{cache:"no-store",credentials:"same-origin"}).then(function(r){return r.ok?r.json():null}).catch(function(){return null})}${SAVED_EARLY_GET}${SAVED_TREE_EARLY_START}}catch(e){}})()`;

type Host = Record<string, unknown>;
const windowHost = (): Host | undefined => (typeof window === "undefined" ? undefined : (window as unknown as Host));
const isPromise = (p: unknown): p is Promise<unknown> => !!p && typeof (p as Promise<unknown>).then === "function";
const dropsOf = (host: Host): number => (typeof host[K.drops] === "number" ? (host[K.drops] as number) : 0);

/** the early read for `key`, once: its promise (the answer or null) and the drops count at the take, when it was read for
 *  that key and started under FEED_EARLY_MAX_MS ago; else null. The taken mark is set first and every key is cleared,
 *  whatever was there, so a boot that runs later starts nothing. */
export function takeFeedEarly(key: string, host: Host | undefined = windowHost(), now = Date.now()): { answer: Promise<unknown>; drops: number } | null {
  if (!host) return null;
  host[K.taken] = true;
  const p = host[K.answer];
  const at = host[K.at];
  const k = host[K.key];
  host[K.answer] = undefined;
  host[K.at] = undefined;
  host[K.key] = undefined;
  if (!isPromise(p) || k !== key || typeof at !== "number" || now - at < 0 || now - at > FEED_EARLY_MAX_MS) return null;
  return { answer: p, drops: dropsOf(host) };
}

/** a Feed write (at its start and its answer) or sign-out: whatever the boot read is dropped, no later boot of this
 *  document reads, and an answer already taken is not used (the count moves) */
export function dropFeedEarly(host: Host | undefined = windowHost()): void {
  if (!host) return;
  host[K.taken] = true;
  host[K.answer] = undefined;
  host[K.at] = undefined;
  host[K.key] = undefined;
  host[K.drops] = dropsOf(host) + 1;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
/** a row the Feed can merge (jobs.ts mergeRows reads these as strings) */
const isRowLike = (r: unknown): boolean => isObj(r) && isStr(r.id) && !!r.id && isStr(r.status) && isStr(r.created_at);
/** a clean answer of GET /api/feed/first (lib/feedFirst.ts FeedFirstAnswer): rows, trash, lite; runs and marks null or
 *  their shape */
export function isFeedFirstAnswer(v: unknown): v is FeedFirstAnswer {
  if (!isObj(v) || !Array.isArray(v.rows) || !v.rows.every(isRowLike) || typeof v.trash !== "boolean" || typeof v.lite !== "boolean") return false;
  const runs = v.runs;
  if (runs !== null && !(isObj(runs) && Array.isArray(runs.rows) && runs.rows.every((r) => isObj(r) && isStr(r.id)) && Array.isArray(runs.asked) && runs.asked.every(isStr))) return false;
  const marks = v.marks;
  if (marks !== null && !(Array.isArray(marks) && marks.every((m) => Array.isArray(m) && m.length === 2 && isStr(m[0]) && Array.isArray(m[1]) && (m[1] as unknown[]).every(isStr)))) return false;
  return true;
}

/** the document's early first screen for the Feed's first mount pass (see the header): null when there is nothing to
 *  take (the pass reads itself now); else a promise of the answer when it is a clean one, read with `trashReady`'s rule,
 *  and no drop came after the take — else of null (the pass reads itself then). Never rejects. */
export function takeFeedFirst(trashReady: boolean, host: Host | undefined = windowHost(), now = Date.now()): Promise<FeedFirstAnswer | null> | null {
  const t = takeFeedEarly(FEED_FIRST_URL, host, now);
  if (!t || !host) return null;
  return t.answer.then(
    (v) => (isFeedFirstAnswer(v) && v.trash === trashReady && dropsOf(host) === t.drops ? v : null),
    () => null,
  );
}
