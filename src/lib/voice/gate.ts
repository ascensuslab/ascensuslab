// RV1a (2026-12-05, docs/VOICE.md): the RV gate — PURE (scripts/voice-golden.mts). RealVoice is a preview: only the
// accounts named in the server env RV_PREVIEW_EMAILS (comma list, case-insensitive) reach it; everyone else gets the
// same 404 as a route that does not exist. Client accounts (`@clients.ascensuslab.com`, HUB_CLIENT_EMAIL_DOMAIN, and the
// brand's client domain) never see agency voices, listed or not. Removed at the release.
import { HUB_CLIENT_EMAIL_DOMAIN, isClientEmail } from "@/lib/trending/hubAuto";

/** The emails of RV_PREVIEW_EMAILS, trimmed and lowercased (blanks dropped). */
export function previewEmails(raw: string | null | undefined): Set<string> {
  return new Set(
    String(raw ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

/** The client sign-in domains: the Hub's and the brand's (NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN, when set). */
export function clientDomains(brandClientDomain?: string | null): string[] {
  return [HUB_CLIENT_EMAIL_DOMAIN, ...(brandClientDomain ? [brandClientDomain] : [])];
}

/** True when this email may use RealVoice: listed in RV_PREVIEW_EMAILS and not a client account. */
export function rvAllowed(email: string | null | undefined, rawList: string | null | undefined, domains: readonly string[] = [HUB_CLIENT_EMAIL_DOMAIN]): boolean {
  const e = (email ?? "").trim().toLowerCase();
  if (!e || isClientEmail(e, domains)) return false;
  return previewEmails(rawList).has(e);
}

/** The agency's team account (team@ascensuslab.com, production): its OWNER seats pass the RV gate (ownerGate.ts). */
export const AGENCY_TEAM_ACCOUNT_ID = "561c2781-1ac1-4914-8501-82ccb4669f37";

/** a members row that is a live owner seat */
export function isOwnerSeat(row: { role?: unknown; removed_at?: unknown } | null | undefined): boolean {
  return !!row && row.role === "owner" && !row.removed_at;
}

/** GET /api/trending/voices' answer to an account off the agency voices (a client account — OP5a A4): 200, no listing
 *  read, never cached (no-store). */
export const VOICES_OFF = { off: true, voices: [], as_of: null, cached: false, source: "off" } as const;
/** the answer says this account is off the agency voices */
export const voicesOff = (r: unknown): boolean => !!r && typeof r === "object" && (r as { off?: unknown }).off === true;
