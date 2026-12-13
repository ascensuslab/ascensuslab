// OP9 (vi) (2026-12-13; his yes 03:48Z on "Show the Studio's recent tries at once when you open it again?"): the
// Studio's last open answer, kept in this tab so that opening the Studio again paints the sessions and the strip at once
// while the fresh open read (always made, always the one that counts) is on its way. docs/changes/2026-12-13-op9-kept-open.md.
//   - What is kept: the server's open answer (/api/studio/open, the same GET the page makes), read when the Studio is
//     LEFT (useSessions' leave read), so it holds what this person made in that visit; never the answer read when the
//     visit began. One answer, for one keeper (the account and the person, keep.ts keeperOf) and one kept session.
//   - Where: in memory and in sessionStorage (this tab only; a document load of the Studio finds it too).
//   - Taken ONCE: a visit's first read takes it and clears it (memory and storage) whatever it holds; only the same keeper
//     and the same kept session (null matches only null), under OPEN_KEPT_MAX_MS, and an answer of the right shape.
//   - Sign-out clears it (AccountMenu, beside the hint), and a leave read started before the sign-out keeps nothing.
//   - It only paints: useSessions shows it, then the fresh answer replaces it (openPrimed.refreshOpen) — never a merge.

import type { StudioOpen } from "@/lib/studio/openRead";
import { isSessionId } from "@/lib/studio/session";

/** the sessionStorage key: { who, kept, at, answer } */
export const OPEN_KEPT_KEY = "studio-open-kept:v1";
/** a kept answer older than this is never painted (the audit's ~10 minutes) */
export const OPEN_KEPT_MAX_MS = 10 * 60_000;

type Kept = { who: string; kept: string | null; at: number; answer: StudioOpen };
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

let mem: Kept | null = null;
/** bumped by every clear (sign-out): a leave read started before it never keeps its answer */
let cleared = 0;
/** the Studio visits on screen now (useSessions): a leave read that lands during a visit keeps nothing */
let visits = 0;

const session = (): Store | null => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
};

/** a keeper this can be kept for: a real account id (never the "me" of outside the app's shell, never empty) */
const keeperOk = (who: unknown): who is string => typeof who === "string" && who.trim() !== "" && who !== "me";
const keptOk = (k: unknown): k is string | null => k === null || isSessionId(k);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** the open answer's shape, enough for the page to paint it: the sessions (each with an id and a name); when a strip is
 *  there, its key, its tries (each with an id) and, when given, the ids read and their states by id. Pure. */
export function isKeptShape(b: unknown): b is StudioOpen {
  if (!isObj(b) || !Array.isArray(b.sessions)) return false;
  if (!b.sessions.every((s) => isObj(s) && typeof s.id === "string" && typeof s.name === "string")) return false;
  if (b.strip !== undefined) {
    if (typeof b.stripKey !== "string" || !isObj(b.strip) || !Array.isArray(b.strip.tries)) return false;
    if (!b.strip.tries.every((t) => isObj(t) && typeof t.id === "string")) return false;
  }
  if (b.viewIds !== undefined && !(Array.isArray(b.viewIds) && b.viewIds.every((x) => typeof x === "string"))) return false;
  if (b.views !== undefined && !isObj(b.views)) return false;
  return true;
}

/** keep this answer for the next visit of this keeper and kept session (replaces what was kept) */
export function keepOpen(who: string, kept: string | null, answer: unknown, at = Date.now(), s: Store | null = session()): boolean {
  if (!keeperOk(who) || !keptOk(kept) || !isKeptShape(answer)) return false;
  mem = { who, kept, at, answer };
  try {
    s?.setItem(OPEN_KEPT_KEY, JSON.stringify(mem));
  } catch {
    // full storage or a private window: this document only
  }
  return true;
}

/** forget it: memory and storage (sign-out; and every take) */
function drop(s: Store | null): void {
  mem = null;
  try {
    s?.removeItem(OPEN_KEPT_KEY);
  } catch {
    // nothing kept
  }
}
/** sign-out: nothing left behind, and no leave read on its way keeps its answer */
export function clearOpenKept(s: Store | null = session()): void {
  cleared++;
  drop(s);
}

/** the kept answer for this keeper and kept session, ONCE: it is cleared whatever it holds. null = none, another keeper or
 *  session, older than the cap (or from the future), or not an open answer. */
export function takeOpenKept(who: string, kept: string | null, now = Date.now(), s: Store | null = session()): StudioOpen | null {
  // no keeper yet (outside the app's shell): nothing taken, nothing dropped — the real keeper's visit takes it
  if (!keeperOk(who)) return null;
  let k: unknown = mem;
  if (!k) {
    try {
      const raw = s?.getItem(OPEN_KEPT_KEY);
      k = raw ? JSON.parse(raw) : null;
    } catch {
      k = null;
    }
  }
  drop(s);
  if (!isObj(k) || !keptOk(kept)) return null;
  if (k.who !== who || k.kept !== kept) return null;
  if (typeof k.at !== "number" || !(now - k.at >= 0 && now - k.at <= OPEN_KEPT_MAX_MS)) return null;
  return isKeptShape(k.answer) ? k.answer : null;
}

/** a Studio visit began (useSessions); the returned function is its end */
export function visitBegan(): () => void {
  visits++;
  let over = false;
  return () => {
    if (over) return;
    over = true;
    visits = Math.max(0, visits - 1);
  };
}

/** the leave read: the open answer as the Studio is left, kept for the next visit — only when it answers cleanly, no
 *  sign-out came in between, and no Studio visit has begun meanwhile (that one reads its own). Resolves whether it kept. */
export async function leaveRead(who: string, kept: string | null, read: () => Promise<unknown>, s: Store | null = session(), now: () => number = Date.now): Promise<boolean> {
  if (!keeperOk(who) || !keptOk(kept)) return false;
  const from = cleared;
  const at = now();
  let answer: unknown;
  try {
    answer = await read();
  } catch {
    return false;
  }
  if (cleared !== from || visits > 0) return false;
  return keepOpen(who, kept, answer, at, s);
}

/** for the golden: forget everything */
export function resetOpenKept(): void {
  mem = null;
  cleared = 0;
  visits = 0;
}
