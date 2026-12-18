// A post's key (pure — the server's Done marks, the browser's use badges). The same reel or post reaches us under more
// than one item id: a Telegram push in the Trending tab (`<chat>:<message>`, its original_url the post's) and the
// creator's library (`profile:<network>:<post id>`). Its key — `post:<network>:<post id>` — is the post itself, whichever
// way it came: what Done (lib/trending/marks.ts) and the ✦ use badge (lib/originals.ts) count by.

import type { TrendingItem } from "@/lib/trending/types";

export const postKey = (network: string, postId: string): string => `post:${network.toLowerCase()}:${postId}`;

const PROFILE_ID = /^profile:([a-z][a-z0-9_-]{0,23}):([A-Za-z0-9._-]{1,200})$/;
/** a profile id as our storage keys write it (lib/originals.ts segId: the colons "_"); a network holds no "_" */
const PROFILE_STORED = /^profile_([a-z][a-z0-9]{0,23})_([A-Za-z0-9_-]{1,200})$/;

/** an Instagram / TikTok post URL → its post key (null = not one) */
export function postKeyOfUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\.|^m\./, "");
  if (host === "instagram.com") {
    const m = u.pathname.match(/^\/(?:[A-Za-z0-9._-]+\/)?(?:reel|reels|p|tv)\/([A-Za-z0-9_-]{5,64})/);
    return m ? postKey("instagram", m[1]) : null;
  }
  if (host === "tiktok.com") {
    const m = u.pathname.match(/\/(?:video|photo)\/(\d{5,30})/);
    return m ? postKey("tiktok", m[1]) : null;
  }
  return null;
}

/** the post key an item id carries itself: a library item's `profile:<network>:<post id>`, as it is or as storage writes
 *  it (`profile_<network>_<post id>`); any other id (a Telegram push) → null — its original_url says the post */
export function postKeyOfId(id: string): string | null {
  const m = PROFILE_ID.exec(id) ?? PROFILE_STORED.exec(id);
  return m ? postKey(m[1], m[2]) : null;
}

/** the post key of a feed / library item: its `profile:<network>:<post id>` id, else its original_url; null = none */
export function postKeyOfItem(item: Pick<TrendingItem, "id" | "original_url">): string | null {
  const m = PROFILE_ID.exec(item.id);
  if (m) return postKey(m[1], m[2]);
  return postKeyOfUrl(item.original_url);
}
