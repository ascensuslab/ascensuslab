// BK1 (2026-12-31): All generations' filters in its address (/feed?show=run&type=video&status=done&character=anna&by=<id>
// &original=<id>#<n>), so Back lands on the list as it was left. Pure (scripts/back-place-golden.mts).
//   show       By run · By day · By original (absent = Everything)
//   type       image, video — one each (none = both)
//   status     done, running — one each (none = both)
//   character  a character's name in lower case, or her id ("Open in the Feed" from her page) — one each (none = all)
//   by         who made it: their id (absent = everyone)
//   original   By original: the one opened (absent = the list of originals)
// What an address says that the page does not know is left out; it never breaks the page.

import type { FeedKind, FeedOrder, FeedStatus } from "@/components/feed/feedItems";

export type FeedUrl = {
  order: FeedOrder;
  kinds: ReadonlySet<FeedKind>;
  statuses: ReadonlySet<FeedStatus>;
  picked: ReadonlySet<string>;
  maker: string | null;
  original: string | null;
};

const ORDERS: readonly FeedOrder[] = ["run", "day", "original"];
const KINDS: readonly FeedKind[] = ["image", "video"];
const STATUSES: readonly FeedStatus[] = ["done", "running"];
/** a name or an id, no longer than this; so many characters at most */
const WORD_MAX = 80;
const PICKED_MAX = 60;

const word = (v: string | null): string | null => (v ?? "").trim().slice(0, WORD_MAX) || null;
const among = <T extends string>(all: readonly T[], vs: readonly string[]): Set<T> => new Set(all.filter((x) => vs.includes(x)));

export function readFeedUrl(p: URLSearchParams): FeedUrl {
  const show = p.get("show");
  const order = ORDERS.find((o) => o === show) ?? "all";
  return {
    order,
    kinds: among(KINDS, p.getAll("type")),
    statuses: among(STATUSES, p.getAll("status")),
    picked: new Set(p.getAll("character").flatMap((v) => word(v)?.toLowerCase() ?? []).slice(0, PICKED_MAX)),
    maker: word(p.get("by")),
    original: order === "original" ? word(p.get("original")) : null,
  };
}

/** write what `change` names into the query, the rest left as it is */
export function writeFeedUrl(p: URLSearchParams, change: Partial<FeedUrl>): void {
  const one = (k: string, v: string | null) => (v ? p.set(k, v) : p.delete(k));
  const many = (k: string, vs: ReadonlySet<string>) => {
    p.delete(k);
    for (const v of vs) p.append(k, v);
  };
  if (change.order !== undefined) {
    one("show", change.order === "all" ? null : change.order);
    // another order has no original open
    if (change.order !== "original") p.delete("original");
  }
  if (change.kinds) many("type", change.kinds);
  if (change.statuses) many("status", change.statuses);
  if (change.picked) many("character", change.picked);
  if (change.maker !== undefined) one("by", change.maker);
  if (change.original !== undefined) one("original", change.original);
}
