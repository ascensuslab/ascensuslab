// HK1b (2026-12-13; the audit's GO on HK1's gap: his yes 05:56Z asked for the list as he last saw it, names included):
// the followed profiles' last answer (GET /api/trending/profiles), kept in this tab's MEMORY for one keeper, so a view
// that mounts again within PROFILES_COPY_MAX_MS starts from it — Trending's kept paint (trendingKept.ts) then carries
// the tiles' character names at once, and Saved's Trending reels theirs. useProfiles' own rule says the views that use
// the profiles for names and characters are served by a minute-old copy; this is that copy, and no more:
//   - memory only (a document load starts with none), one keeper (lib/studio/keep.ts keeperOf; never "me" or ""),
//     PROFILES_COPY_MAX_MS from the answer's arrival;
//   - a take for another keeper gets nothing and drops it (a keeper change clears it); past the age, nothing, dropped;
//   - not taken once: every view within the minute starts from it; each still makes its fresh read, which replaces the
//     view's list whole (never a merge) and becomes the copy; a failed fresh read leaves the copy until it ages out;
//   - sign-out clears it (AccountMenu) and moves the epoch, so a read in flight at sign-out keeps nothing.
// Browser only in practice: useProfiles keeps from its read's answer, inside an effect (never on the server).
// Pure but for the module memory; the golden (scripts/kept-lists-golden.mts (f)) drives it with its own clock.

import { keeperOk } from "@/lib/keptList";
import type { TrendingProfile, TrendingSourceKind } from "@/lib/trending/types";

/** a copy older than this is never used (useProfiles' "a minute-old copy serves" rule) */
export const PROFILES_COPY_MAX_MS = 60_000;

export type ProfilesCopy = { profiles: TrendingProfile[]; source: TrendingSourceKind; at: number };

let copy: (ProfilesCopy & { who: string }) | null = null;
let cleared = 0;

/** moves at every clear (sign-out); a read passes the value it saw when it started to `keepProfilesCopy` */
export const profilesCopyEpoch = (): number => cleared;

/** keep a fresh answer for `who` — refused (false) for a keeper that is not a real one, an answer that is not a list, or
 *  a read that started before the last clear */
export function keepProfilesCopy(
  who: string,
  answer: { profiles: unknown; source: unknown },
  opts: { since: number; at?: number },
): boolean {
  if (!keeperOk(who) || opts.since !== cleared || !Array.isArray(answer.profiles)) return false;
  copy = { who, profiles: answer.profiles as TrendingProfile[], source: answer.source as TrendingSourceKind, at: opts.at ?? Date.now() };
  return true;
}

/** the copy for `who`, or null: none, another keeper's (dropped), or older than PROFILES_COPY_MAX_MS (dropped). A keeper
 *  that is not a real one gets nothing and drops nothing. */
export function profilesCopyOf(who: string, now = Date.now()): ProfilesCopy | null {
  if (!keeperOk(who) || !copy) return null;
  const age = now - copy.at;
  if (copy.who !== who || age < 0 || age > PROFILES_COPY_MAX_MS) {
    copy = null;
    return null;
  }
  return { profiles: copy.profiles, source: copy.source, at: copy.at };
}

/** sign-out: the copy goes, and a read that started before keeps nothing */
export function clearProfilesCopy(): void {
  cleared++;
  copy = null;
}
