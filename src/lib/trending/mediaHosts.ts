// The agency's media hosts: a Sources review is presented straight from the feed's own URLs (public files, no signature)
// and only the PICKS are copied afterwards. CLIENT-SAFE.
// DISPLAY ONLY: an <img> / a muted <video> in the browser. Nothing on the server ever fetches, probes, runs ffmpeg on or
// hands a provider one of these URLs — every run takes our own copy, and the server-side guards (isOwnStorageUrl) refuse
// anything else. The agency's files under trends/ in our bucket are OWN storage (media.ts's host rule), never an entry
// here; the Worker host stays for items not moved yet.
import { isOwnStorageUrl } from "@/lib/media";

/** the hosts of the agency feed's media (add one here when the feed moves its files) */
export const AGENCY_MEDIA_HOSTS: readonly string[] = ["ascensus-storage.adam-mgmt-pro.workers.dev"];

/** an https file on one of the agency's media hosts (no credentials in the URL) */
export function isAgencyMediaUrl(url: unknown): url is string {
  if (typeof url !== "string" || url.length > 2048) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password && AGENCY_MEDIA_HOSTS.includes(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** what a Sources review may show: our own storage (a copy) or the agency's media host (the feed, display only) */
export const isDisplayableSourceUrl = (url: unknown): url is string => isOwnStorageUrl(url) || isAgencyMediaUrl(url);
