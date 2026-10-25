// The agency's model names (Hairline E4, 2026-10-12 — docs/HAIRLINE_PLAN.md E4 / D14; docs/TRENDING.md "Agency names").
// A character carries the names the agency knows it by (characters.agency_names, phase-aq); the picker that fills that
// list (U5) and the agent (MCP list_agency_names) need the agency's own spellings — its /trending/meta `models`. One
// read is shared for 10 minutes per source (the list changes when Adam adds a model, a few times a month); a failed read
// is never cached (the next caller asks again). SERVER ONLY.
import type { TrendingSource } from "@/lib/trending/source";
import type { TrendingSourceKind } from "@/lib/trending/types";

/** how long one read of the names is reused */
export const AGENCY_NAMES_TTL_MS = 10 * 60 * 1000;

export type AgencyNames = { names: string[]; source: TrendingSourceKind; as_of: string };

type Held = { at: number; value: AgencyNames };
const G = globalThis as typeof globalThis & { __rsAgencyNames?: Map<string, Held> };
const held = (G.__rsAgencyNames ??= new Map<string, Held>());

/** The names in the agency's spelling, de-duplicated (case aside, the first spelling kept), sorted. Pure. */
export function namesOfMeta(models: readonly { id: string; name: string }[]): string[] {
  const seen = new Map<string, string>();
  for (const m of models) {
    const n = (m.name || m.id || "").trim();
    if (n && !seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
}

/** The agency's model names (cached AGENCY_NAMES_TTL_MS per source kind). The source's own error is thrown as is.
 *  2026-10-25 (Daniel: "i think im missing ember and isa"): the agency's /meta `models` lags behind the names its PROFILES
 *  carry (meta said Anna · Aria · Elena · Katzu while 71 profiles were assigned to "Isa" and 62 to "Ember (no face)"), so
 *  the list is the UNION of /meta's models and every name on a followed profile's `models`; a failed profiles read keeps
 *  the meta names alone (never cached as a failure — the next caller asks again). */
export async function agencyNames(source: Pick<TrendingSource, "kind" | "meta"> & Partial<Pick<TrendingSource, "profiles">>, now = Date.now()): Promise<AgencyNames & { cached: boolean }> {
  const key = source.kind;
  const h = held.get(key);
  if (h && now - h.at < AGENCY_NAMES_TTL_MS) return { ...h.value, cached: true };
  const meta = await source.meta();
  let onProfiles: { id: string; name: string }[] = [];
  if (source.profiles) {
    try {
      onProfiles = (await source.profiles()).flatMap((p) => (Array.isArray(p.models) ? p.models : []).map((n) => ({ id: n, name: n })));
    } catch {
      onProfiles = [];
    }
  }
  const value: AgencyNames = { names: namesOfMeta([...meta.models, ...onProfiles]), source: source.kind, as_of: new Date(now).toISOString() };
  held.set(key, { at: now, value });
  return { ...value, cached: false };
}

/** Forget the held lists (the golden; a profile.updated webhook does not need it — names come from /meta). */
export function forgetAgencyNames(): void {
  held.clear();
}
