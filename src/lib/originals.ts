// Originals (OG1, 2026-12-03 — the owner: "original content is everything that comes from trending originally … we need
// to know … if it's been used as a reference … an indicator showing how many times … click on that spot, it should show
// this specific original content and everything that has been generated"). An ORIGINAL is a Trending item's file: a reel
// (n = 0) or one picture of a post (n = its 0-based index). Saved holds pointers to the same items (saved_items.item_id),
// so a save from Trending is the same original.
//
// A run records the originals it was given as `params.originals` (["<item id>#<n>", …], at most MAX_ORIGINALS), stamped
// once by the run route (api/workflows/_lib/handlers.ts) from the run's inputs and its Studio page:
//   - any file on our storage under a Trending copy's key (lib/trending/copy.ts: `trending/<network>/<id>/<n>.<ext>`, the
//     shared store, or `uploads/<user>/trending/<id>/<n>.<ext>`, a per-user copy) — what the Studio's bring-over lands;
//   - any picture carrying `origin: { id, n }` (StudioPic.origin) — a file made from one on the way (a reel's frame, a
//     reel cut to its first seconds), whose own key says nothing.
// Pure (the server's stamp, the browser's uses, the goldens: scripts/originals-golden.mts). This file says which runs used an
// original; how many outputs they made: lib/madeOutputs.ts (AM2).
// UB1 (2026-12-18 — the owner: the badge showed on the Trending tab only, "it should show if the video has been
// generated … anywhere else in trending"): the same reel reaches us under two ids — a Telegram push in the Trending tab
// and the creator's library item (lib/trending/postKey.ts). The uses are also counted by the POST (its key and n), so a
// tile shows the runs made from it under either id.

import { postKeyOfId } from "@/lib/trending/postKey";

export type Origin = { id: string; n: number };

/** a run names at most this many originals (a bulk swap takes 20 reels) */
export const MAX_ORIGINALS = 40;
/** the account's uses are read newest first, this many at most, a page at a time (the browser's store,
 *  components/originals/useOriginalUses.ts, and the Status' made read, lib/trending/madeServer.ts — the same rows) */
export const USES_MAX_ROWS = 3_000;
export const USES_PAGE = 1000;
const ID_RE = /^(?=.*[A-Za-z0-9])[A-Za-z0-9._:-]{1,200}$/;
/** a Trending copy's key on our storage — the store's or a user's (lib/trending/copy.ts sharedItemKey / userKey) */
const COPY_KEY_RE = /^https:\/\/storage\.[a-z0-9.-]+\/(?:trending\/[A-Za-z0-9_-]{1,80}|uploads\/[A-Za-z0-9_-]{1,80}\/trending)\/([A-Za-z0-9_-]{1,80})\/(\d{1,3})\.[A-Za-z0-9]{2,5}(?:[?#].*)?$/;

/** an item id as our storage keys write it (lib/trending/copy.ts storageSegment: any character but A–Z a–z 0–9 _ - → "_",
 *  80 at most) — a copy's key gives only this ("-100428:77" → "-100428_77"), so the counts match on it */
export const segId = (id: string): string => id.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80) || "x";
/** a key in the counts: the id as storage writes it */
const countKey = (o: Origin): string => `${segId(o.id)}#${o.n}`;

/** an original's key: "<item id>#<n>", n 0-based (a reel: 0) */
export const originKey = (o: Origin): string => `${o.id}#${o.n}`;
/** a key read back; anything else → null */
export function readOriginKey(k: unknown): Origin | null {
  if (typeof k !== "string") return null;
  const at = k.lastIndexOf("#");
  if (at <= 0) return null;
  const id = k.slice(0, at);
  const n = Number(k.slice(at + 1));
  return ID_RE.test(id) && Number.isInteger(n) && n >= 0 && n < 1000 ? { id, n } : null;
}
/** a picture's `origin` read back; anything else → undefined */
export function readOrigin(v: unknown): Origin | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const o = v as { id?: unknown; n?: unknown };
  return typeof o.id === "string" && ID_RE.test(o.id) && Number.isInteger(o.n) && (o.n as number) >= 0 && (o.n as number) < 1000 ? { id: o.id, n: o.n as number } : undefined;
}
/** the original a file on our storage is a copy of (by its key); anything else → null */
export function originOfUrl(url: string): Origin | null {
  const m = COPY_KEY_RE.exec(url);
  return m ? { id: m[1], n: Number(m[2]) } : null;
}

/** TB1: the part of a run's Studio page that counts for the originals — all of it but an Enhance's `bar` (the bar it was
 *  pressed from, kept to go back to: a prompt written is no use of the pictures in it; its Generate counts them) */
export function studioOfUse(studio: unknown): unknown {
  if (!studio || typeof studio !== "object" || Array.isArray(studio) || !("bar" in studio)) return studio;
  const { bar: _bar, ...rest } = studio as Record<string, unknown>;
  void _bar;
  return rest;
}

/** every original a run's values name (its inputs, its Studio page — any depth): copies by their key, pictures by their
 *  `origin`; each once, in the order met, at most MAX_ORIGINALS */
export function originalsOf(...values: unknown[]): string[] {
  const out = new Set<string>();
  const seen = new Set<object>();
  const walk = (v: unknown, depth: number): void => {
    if (out.size >= MAX_ORIGINALS || depth > 12) return;
    if (typeof v === "string") {
      const o = v.length <= 2048 ? originOfUrl(v) : null;
      if (o) out.add(originKey(o));
      return;
    }
    if (!v || typeof v !== "object" || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1);
      return;
    }
    const rec = v as Record<string, unknown>;
    const o = readOrigin(rec.origin);
    if (o) out.add(originKey(o));
    for (const [k, x] of Object.entries(rec)) if (k !== "origin") walk(x, depth + 1);
  };
  for (const v of values) walk(v, 0);
  return [...out].slice(0, MAX_ORIGINALS);
}

/** a file of the agency's own on our storage (`trends/media/<file>`, `trends/profiles/<slug>/…` — docs/TRENDING.md "The
 *  key rule"): a Trending item's media itself, whose name is the agency's (no item id to read) — the run route looks
 *  these up by URL in the items' media (OG1c) */
const AGENCY_FILE_RE = /^https:\/\/storage\.[a-z0-9.-]+\/trends\/[^\s?#"]{3,400}$/;
/** the agency files a run's values name (any depth), each once, at most MAX_ORIGINALS */
export function agencyFilesOf(...values: unknown[]): string[] {
  const out = new Set<string>();
  const seen = new Set<object>();
  const walk = (v: unknown, depth: number): void => {
    if (out.size >= MAX_ORIGINALS || depth > 12) return;
    if (typeof v === "string") {
      if (AGENCY_FILE_RE.test(v)) out.add(v);
      return;
    }
    if (!v || typeof v !== "object" || seen.has(v)) return;
    seen.add(v);
    for (const x of Array.isArray(v) ? v : Object.values(v)) walk(x, depth + 1);
  };
  for (const v of values) walk(v, 0);
  return [...out];
}
/** a file's path on our storage (the host left out — the bucket is served on two hosts) */
export const storagePathOf = (url: string): string => url.replace(/^https?:\/\/[^/]+\//, "");

// ── OL1 (2026-12-14): the item ids behind an agency file or a stored id, read by the primary key ──
// The run route's look-up (lib/originalsServer.ts originalsOfFiles) used to scan every item's media for the file's URL
// (`media @>`: a full scan, ~5.5 s a file on 218,760 items, files in parallel), and GET /api/originals matched a stored id
// with LIKE (~32 s an id). Both now derive the few ids a file or a stored id can be and read those rows by id; the checks
// that decide (the file's path in the item's media; segId) are unchanged. Every item id is `profile:<network>:<post>` or a
// Telegram `<chat>:<message>`, of A–Z a–z 0–9 _ : - only (the live table, 2026-12-14): a storage key cannot hold the
// colon, so it writes "_".

const AGENCY_MEDIA_RE = /^trends\/media\/([^/]+?)(?:_s\d+)?\.[A-Za-z0-9]+$/;
const AGENCY_PROFILE_RE = /^trends\/profiles\/([a-z0-9]+)_[^/]+\/(?:posts\/)?([^/]+?)\.[A-Za-z0-9]+$/;
const uniqueIds = (ids: string[]): string[] => [...new Set(ids)].filter((id) => ID_RE.test(id));

/** the item ids an agency file can belong to, from its path (storagePathOf), in the agency's two layouts
 *  (docs/TRENDING.md "The key rule"):
 *   - `trends/media/<base>[_s<k>].<ext>`: a Telegram post's file → `<base>` with every "_" a ":", and with the last one;
 *   - `trends/profiles/<network>_<handle>/[posts/]<name>.<ext>`: a profile's reel, or a post's picture (`<post>_<k>`) →
 *     `profile:<network>:<name>`, and the name without a trailing `_<digits>` (a post id may itself end in one, so both).
 *  null = a path of neither layout (the caller looks it up by its URL, as before OL1). Pure. */
export function candidateIdsOfPath(path: string): string[] | null {
  const media = AGENCY_MEDIA_RE.exec(path);
  if (media) return uniqueIds([media[1].replace(/_/g, ":"), media[1].replace(/_([^_]*)$/, ":$1")]);
  const profile = AGENCY_PROFILE_RE.exec(path);
  if (profile) return uniqueIds([`profile:${profile[1]}:${profile[2]}`, `profile:${profile[1]}:${profile[2].replace(/_\d+$/, "")}`]);
  return null;
}
/** the layout of a path neither rule knows, for a log line: the folders kept, every name a "*" (no account, no id) */
export const pathShapeOf = (path: string): string =>
  path.split("/").map((seg, i, all) => (i < 2 && i < all.length - 1 ? seg : i === all.length - 1 ? `*${/\.[A-Za-z0-9]{1,6}$/.exec(seg)?.[0] ?? ""}` : "*")).join("/");

/** the real item ids a stored id (segId: every ":" written "_") can be: every "_" a ":"; `profile_<network>_<post>` →
 *  `profile:<network>:<post>` (the post's own underscores kept); the last "_" a ":". On 2026-12-14 one of the three is the
 *  id for every one of the 218,760 items, and no two items share a stored id. The stored id itself is not among them
 *  (the caller read it as it is first). Pure. */
export function idCandidatesOfStored(stored: string): string[] {
  const profile = /^profile_([a-z0-9]+)_(.+)$/.exec(stored);
  return uniqueIds([stored.replace(/_/g, ":"), ...(profile ? [`profile:${profile[1]}:${profile[2]}`] : []), stored.replace(/_([^_]*)$/, ":$1")]).filter((id) => id !== stored);
}
/** a list cut in parts of `size` (the by-id reads: ID_CHUNK ids a request) */
export function chunksOf<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

// ── the counts (the browser: every run of the account that names an original) ──

/** `character` = the run's character (params.characterId), null = none */
export type UseRow = { id: string; at: string; originals: unknown; character?: string | null };
/** every key and id in the counts is the stored form (segId) — look them up through runsOf */
export type OriginalUses = {
  /** "<segId>#<n>" → its runs, newest first */
  byKey: ReadonlyMap<string, readonly string[]>;
  /** an item id → the runs that used any of its files, newest first */
  byItem: ReadonlyMap<string, readonly string[]>;
  /** OG2: a run → its character id (runs with one only) */
  charOf: ReadonlyMap<string, string>;
  /** "<segId>#<n>" → its newest use (ISO) */
  last: ReadonlyMap<string, string>;
  /** UB1: "<post key>#<n>" → its runs, newest first, under whichever id the post was used */
  byPostKey: ReadonlyMap<string, readonly string[]>;
  /** UB1: a post key → the runs that used any of its files, newest first */
  byPost: ReadonlyMap<string, readonly string[]>;
  /** a run → when it was made (ISO): two lists merged newest first */
  atOf: ReadonlyMap<string, string>;
};
export const NO_USES: OriginalUses = { byKey: new Map(), byItem: new Map(), charOf: new Map(), last: new Map(), byPostKey: new Map(), byPost: new Map(), atOf: new Map() };

/** UB1: the post keys of used ids that do not carry theirs (a Telegram push: its item's original_url says it), by stored id
 *  (segId); null = looked up, none known (gone, or a link that names no post) */
export type PostsOfIds = ReadonlyMap<string, string | null>;
const NO_POSTS: PostsOfIds = new Map();
/** an original's post: its id's own (a library item), else the one looked up; null = none known */
const postOfOrigin = (id: string, posts: PostsOfIds): string | null => postKeyOfId(id) ?? posts.get(segId(id)) ?? null;

const pushOnce = (m: Map<string, string[]>, key: string, run: string) => {
  const list = m.get(key) ?? [];
  if (!list.includes(run)) list.push(run);
  m.set(key, list);
};

/** the rows (any order) → the uses; `posts` = the post keys looked up for ids that do not carry one (UB1). Pure. */
export function usesOf(rows: readonly UseRow[], posts: PostsOfIds = NO_POSTS): OriginalUses {
  const sorted = [...rows].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const byKey = new Map<string, string[]>();
  const byItem = new Map<string, string[]>();
  const byPostKey = new Map<string, string[]>();
  const byPost = new Map<string, string[]>();
  const last = new Map<string, string>();
  const charOf = new Map<string, string>();
  const atOf = new Map<string, string>();
  for (const r of sorted) {
    if (typeof r.character === "string" && r.character) charOf.set(r.id, r.character);
    if (!Array.isArray(r.originals)) continue;
    atOf.set(r.id, r.at);
    for (const k of r.originals) {
      const o = readOriginKey(k);
      if (!o) continue;
      const key = countKey(o);
      pushOnce(byKey, key, r.id);
      if (!last.has(key)) last.set(key, r.at);
      pushOnce(byItem, segId(o.id), r.id);
      const post = postOfOrigin(o.id, posts);
      if (!post) continue;
      pushOnce(byPostKey, `${post}#${o.n}`, r.id);
      pushOnce(byPost, post, r.id);
    }
  }
  return { byKey, byItem, charOf, last, byPostKey, byPost, atOf };
}

const NONE: readonly string[] = [];
/** two lists of runs (each newest first) as one, each run once, newest first; a list that holds the other is kept as it is */
function mergeRuns(atOf: ReadonlyMap<string, string>, a: readonly string[], b: readonly string[]): readonly string[] {
  if (!b.length) return a;
  if (!a.length) return b;
  const seen = new Set(a);
  const extra = b.filter((r) => !seen.has(r));
  if (!extra.length) return a;
  const at = (r: string) => atOf.get(r) ?? "";
  return [...a, ...extra].sort((x, y) => (at(x) < at(y) ? 1 : at(x) > at(y) ? -1 : 0));
}

/** the runs that used a tile's original: a picture or a reel (n), or a whole post (n null — any of its pictures). UB1:
 *  `post` = the tile's post key (lib/trending/postKey.ts postKeyOfItem; by default what its id carries) — the runs made
 *  from the same post under its other id count too. */
export function runsOf(u: OriginalUses, id: string, n: number | null, post: string | null = postKeyOfId(id)): readonly string[] {
  const own = (n === null ? u.byItem.get(segId(id)) : u.byKey.get(countKey({ id, n }))) ?? NONE;
  if (!post) return own;
  return mergeRuns(u.atOf, own, (n === null ? u.byPost.get(post) : u.byPostKey.get(`${post}#${n}`)) ?? NONE);
}

/** UB1: the ids the runs name whose post is not known yet (they carry none and were not looked up), as stamped, each
 *  once — what the browser asks the items of (GET /api/originals) */
export function idsWithoutPost(rows: Iterable<UseRow>, posts: PostsOfIds): string[] {
  const out = new Map<string, string>();
  for (const r of rows) {
    if (!Array.isArray(r.originals)) continue;
    for (const k of r.originals) {
      const o = readOriginKey(k);
      if (!o || postKeyOfId(o.id)) continue;
      const s = segId(o.id);
      if (!posts.has(s) && !out.has(s)) out.set(s, o.id);
    }
  }
  return [...out.values()];
}

/** OG2: of those runs, the ones made for this character (the Studio's "Done by <her>") */
export const runsFor = (u: OriginalUses, runs: readonly string[], characterId: string | null | undefined): readonly string[] =>
  characterId ? runs.filter((r) => u.charOf.get(r) === characterId) : [];

/** the originals used, newest use first (the All generations "By original" view); `origin.id` is the stored form */
export const usedOriginals = (u: OriginalUses): { key: string; origin: Origin; runs: number; last: string }[] =>
  [...u.byKey.entries()]
    .map(([key, runs]) => ({ key, origin: readOriginKey(key) as Origin, runs: runs.length, last: u.last.get(key) ?? "" }))
    .filter((x) => x.origin)
    .sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : 0));

/** the badge's words: "3 generations made from it · show them" (AM2: the outputs the click shows, not the runs); n null =
 *  they could not be counted */
export const madeCount = (n: number): string => `${n.toLocaleString("en-US")} ${n === 1 ? "generation" : "generations"}`;
export const usedTip = (n: number | null): string => (n === null ? "Show what was made from it" : `${madeCount(n)} made from it · show ${n === 1 ? "it" : "them"}`);
/** "Done by <her>"'s words: "Done by Aria · 2 generations · show them" */
export const doneTip = (name: string, n: number): string => `Done by ${name} · ${madeCount(n)} · show ${n === 1 ? "it" : "them"}`;
