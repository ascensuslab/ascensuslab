// "Is this one of the caller's files on our storage?" — ONE parser for every own-file check (H1 lockdown, 2026-10-24 —
// security audit S7). PURE.
//
// The old checks compared the raw URL string with a prefix: "…/wardrobe/<me>/%2e%2e/<victim>/outfit/x.png" starts with
// "…/wardrobe/<me>/", but every URL parser (fetch, browsers, ffmpeg's https reader) folds "%2e%2e" into ".." — the file
// read is the victim's. Here the URL is parsed, and every RAW segment is checked BEFORE a parser could fold it away:
//   - our origin (CLOUDFLARE_R2_PUBLIC_URL, default https://storage.realstagram.ai), no credentials, no query or fragment
//   - no backslash, no whitespace or control character anywhere
//   - every segment non-empty and, percent-decoded, not "." / ".." and holding no "/", "\" or "%" (an encoded slash or
//     backslash, or a double encoding like %252e)
//   - the parsed pathname equals the raw one (nothing normalised away)
// Then the DECODED segments are compared with the caller's own prefix (case-insensitively: the ids are lower-case UUIDs).
// OF1 (2026-11-05): the owner may be a SET — the account + the former owners whose content was moved into it
// (storageOwners.ts, public.account_file_owners): a moved file keeps its former account's id in its key (files never move).

import { storageBase } from "@/lib/brand";

/** the public storage base, no trailing slash (the env's, else BRAND.storageUrl — media.ts's rule, brand.ts storageBase) */
const base = storageBase;

/** the decoded key segments of a file URL on our storage, or null when it is not one we can trust (see the header) */
export function storageKeySegments(url: unknown): string[] | null {
  if (typeof url !== "string" || !url || url.length > 2048) return null;
  const b = base();
  if (!url.startsWith(b + "/")) return null;
  for (let i = 0; i < url.length; i++) {
    const c = url.charCodeAt(i);
    if (c <= 0x20 || c === 0x7f || c === 0x5c) return null; // whitespace / control / backslash (a parser drops or folds them)
  }
  const rawKey = url.slice(b.length + 1);
  if (!rawKey || rawKey.includes("?") || rawKey.includes("#")) return null;
  const raw = rawKey.split("/");
  const out: string[] = [];
  for (const seg of raw) {
    if (!seg || seg === "." || seg === "..") return null;
    let d: string;
    try {
      d = decodeURIComponent(seg);
    } catch {
      return null;
    }
    if (!d || d === "." || d === ".." || /[/\\%]/.test(d)) return null;
    out.push(d);
  }
  let u: URL;
  let bu: URL;
  try {
    u = new URL(url);
    bu = new URL(b);
  } catch {
    return null;
  }
  if (u.origin !== bu.origin || u.username || u.password || u.search || u.hash) return null;
  if (u.pathname !== `${bu.pathname.replace(/\/+$/, "")}/${rawKey}`) return null;
  return out;
}

/** true when `url` is a file on our storage under the key prefix `prefix` (its segments, e.g. ["wardrobe", userId]) —
 *  at least one segment below it */
export function isUnderStoragePrefix(url: unknown, prefix: readonly string[]): boolean {
  const segs = storageKeySegments(url);
  if (!segs || !prefix.length || segs.length <= prefix.length) return false;
  return prefix.every((p, i) => segs[i].toLowerCase() === p.toLowerCase());
}

/** the user-owned roots: <root>/<user id>/… */
export const OWN_STORAGE_ROOTS: ReadonlySet<string> = new Set(["uploads", "generations", "characters", "wardrobe"]);
/** the agency feed's stored copies (trending/<network>/<item>/<n>.<ext>, trending/highlights/<handle>/<id>/<n>.<ext>):
 *  shared, read-only inputs every signed-in user may run on */
export const SHARED_STORAGE_ROOT = "trending";
/** One storage (OS1, 2026-11-01 — docs/TRENDING.md): the agency feed's media as the ascensuslab bucket holds it since the flip —
 *  trends/media/<id>.<ext>, trends/profiles/<handle>/posts/<id>.<ext> … (≥ 3 segments). Found 2026-11-05 by the features session:
 *  the rule below knew only `trending/…`, so every Trending reel's clip was refused as "not one of your files" by Prepare, the
 *  measure node, trimServer and the llm node. Everyone's input, like `trending/…`. */
export const SHARED_STORAGE_ROOT_2 = "trends";

/** true when `url` is one of THIS account's files on our storage (<root>/<owner id>/<…>, root ∈ OWN_STORAGE_ROOTS, the
 *  owner id = the account's or one in its owner-id set — OF1, storageOwners.ts) or a shared trending copy
 *  (trending/<a>/<b>/<file>, trends/<a>/<file>) — upscaleStart.ownStoragePathError's rule, parsed as above. `owner`: one id
 *  (a string), or the set (an empty set → false, as an empty id) */
export function isOwnStorageFile(url: unknown, owner: string | readonly string[]): boolean {
  const ids = (typeof owner === "string" ? [owner] : Array.isArray(owner) ? owner : [])
    .filter((s): s is string => typeof s === "string" && !!s)
    .map((s) => s.toLowerCase());
  const segs = storageKeySegments(url);
  if (!segs || segs.length < 3 || !ids.length) return false;
  if (segs[0] === SHARED_STORAGE_ROOT) return segs.length >= 4;
  if (segs[0] === SHARED_STORAGE_ROOT_2) return segs.length >= 3; // trends/media/<id>.mp4 · trends/profiles/<handle>/posts/<id>.mp4
  return OWN_STORAGE_ROOTS.has(segs[0]) && ids.includes(segs[1].toLowerCase());
}
