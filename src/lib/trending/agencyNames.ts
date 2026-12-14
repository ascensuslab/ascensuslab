// The agency's model names (docs/TRENDING.md "Agency names"). A character carries the names the agency knows it by
// (characters.agency_names); the picker and the MCP's list_agency_names need the agency's own spellings. One read is
// shared for 10 minutes per source; a failed read is never cached. SERVER ONLY.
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
*  The agency's /meta `models` lags behind the names its PROFILES carry, so the list is the UNION of /meta's models and
*  every name on a followed profile's `models`; a failed profiles read keeps the meta names alone (not cached). */
export async function agencyNames(source: Pick<TrendingSource, "kind" | "meta"> & Partial<Pick<TrendingSource, "profiles">>, now = Date.now()): Promise<AgencyNames & { cached: boolean }> {
  const key = source.kind;
  const h = held.get(key);
  if (h && now - h.at < AGENCY_NAMES_TTL_MS) return { ...h.value, cached: true };
  // MH1: the agency's /meta through the same 10-min hold as GET /api/trending/meta (agency.ts → metaHold.ts); this names
  // hold and the profiles union below are unchanged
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
