// The agency's media hosts (U10, 2026-10-14 — Daniel: "copying 30 reels before I see anything is far too slow; I pick 3").
// A Sources review is presented straight from the feed's own URLs and only the PICKS are copied afterwards. These are the
// hosts the live feed serves its files from (read from the feed's items on 2026-10-14: every video, poster and picture of
// /trending and /profiles/{h}/reels — public files, no signature in the URL). CLIENT-SAFE.
// DISPLAY ONLY: an <img> / a muted <video> in the browser. Nothing on the server ever fetches, probes, runs ffmpeg or hands
// a provider one of these URLs — every run takes our own copy (copy_trending_media), and the server-side guards
// (isOwnStorageUrl) refuse anything else, unchanged.
// One storage (OS1, 2026-11-01): the agency's keys sit 1:1 under trends/ in our bucket — storage.ascensuslab.com/trends/… is OWN storage
// by media.ts's host rule, never an entry here. The Worker host stays through the transition: an item not flipped yet displays from it.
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
