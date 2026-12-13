// Server-Timing for GET /api/trending/profiles (W7 P1a, 2026-12-13): where the profiles read spends its time, seen from
// a walk. Measure only: the answer is the same with or without a timings object (npm run trending:profiles-golden).
//   gate   sign-in + account (requireActiveUser)
//   read   the source's whole profiles() (the stored source: rows ∥ types, then the join)
//   rows   the stored source's trending_profiles read
//   types  the account-types read (storedAccountTypes), started beside the rows read
//   json   JSON.stringify of the answer
//   bytes  the body's size (in the dur field)
// No dependencies but lib/serverTiming: the route and the stored source both import it.

import { timingOf, type Timings } from "@/lib/serverTiming";

export const PROFILES_TIMING_PARTS = ["gate", "read", "rows", "types", "json", "bytes"] as const;
export type ProfilesTimingPart = (typeof PROFILES_TIMING_PARTS)[number];
export type ProfilesTimings = Timings<ProfilesTimingPart>;

/** the Server-Timing header's value, in PROFILES_TIMING_PARTS' order (a part not measured is left out). Pure. */
export const profilesTimingOf = (t: ProfilesTimings): string => timingOf(PROFILES_TIMING_PARTS, t);
