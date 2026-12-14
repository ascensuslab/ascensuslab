// MI1 (2026-12-14, Bartolic: "everytime theres a thing in lightbox it must have a unique id" — "this all goes back to where
// its stored in database right so theres no duplicated and same img must not have multiple ids"). Every picture or video
// the Lightbox shows has ONE id: the id of the database row that stores its file, whichever page opened it (the Studio's
// output or one of its steps, All generations, History, Saved, the Library, her references, a try's input). The rule, by
// where the file is stored (checked 2026-12-14: no file is stored by two rows):
//   a generation's file    generations.id — "<id>#<n>" when the row holds several files (n = its 1-based place in
//                          image_urls: a Qwen swap's four takes, Krea 2's raw + final)
//   a Trending post        trending_items.id — "<id>#<n>" for a picture of a carousel (Saved's pictureRef, n 1-based):
//                          the Hub's tile, a Saved picture and the copy the Studio was given agree
//   a Trending highlight   trending_highlights.id, the same way
//   her reference          character_assets.id (its no-background copy is the same asset: the Lightbox's switch)
//   a Library picture      wardrobe_items.id
//   a step's own file      workflow_steps.id (a frame, a clip cut, a depth video, a grid's cut…) — "#<n>" among its urls
//   no row stores it       its key on our storage without the root and the account (an upload dropped from disk:
//                          "1790457200795-e3b258df.png")
// The Lightbox asks POST /api/media/ids for its items' files (lib/mediaIdsServer.ts) unless the page already knows the
// row (LbItem.dbId: Trending, Saved's Trending entries, highlights). PURE and client-safe (npm run media-ids:golden).

import { pictureRef } from "@/lib/saved/model";

/** files one ask resolves */
export const MEDIA_IDS_MAX = 100;
const URL_MAX = 2048;

/** the file a URL names: no query, no fragment (a `?v=` cache buster, a `#t=` time) */
export const fileUrlOf = (url: string): string => url.split("#")[0].split("?")[0];
/** a URL's path on its host, no leading slash ("characters/<account>/…/output_0.png") */
export const pathOf = (url: string): string => fileUrlOf(url).replace(/^[a-z]+:\/\/[^/]+\//i, "");

/** a generation's file → its id: the row's id; "<id>#<n>" when the row holds several files (n = 1-based place). The file
 *  is matched by its path (the bucket is served on two hosts). Not among the row's files → the row's id. */
export function generationMediaId(rowId: string, files: readonly unknown[] | null | undefined, url: string): string {
  const list = (files ?? []).filter((f): f is string => typeof f === "string" && !!f);
  if (list.length <= 1) return rowId;
  const at = list.findIndex((f) => pathOf(f) === pathOf(url));
  return at >= 0 ? `${rowId}#${at + 1}` : rowId;
}

/** a Trending post's (or highlight's) file → its id: the post's id, or "<id>#<n>" (1-based) for one picture of a post
 *  with several — the Hub's own rule (slideRowsOf) */
export const trendingMediaId = (id: string, index: number, count: number): string => (count > 1 && index >= 0 ? pictureRef(id, index) : id);

/** a step's file → its id: the step's id, "#<n>" among its urls when it holds several */
export function stepMediaId(stepId: string, outputs: unknown, url: string): string {
  const urls = isObj(outputs) && Array.isArray(outputs.urls) ? outputs.urls.filter((u): u is string => typeof u === "string") : [];
  if (urls.length <= 1) return stepId;
  const at = urls.findIndex((u) => pathOf(u) === pathOf(url));
  return at >= 0 ? `${stepId}#${at + 1}` : stepId;
}
/** the files a step's outputs name (url, video, image, urls[]) */
export function stepFilesOf(outputs: unknown): string[] {
  if (!isObj(outputs)) return [];
  const one = [outputs.url, outputs.video, outputs.image].filter((u): u is string => typeof u === "string");
  const many = Array.isArray(outputs.urls) ? outputs.urls.filter((u): u is string => typeof u === "string") : [];
  return [...one, ...many];
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const UUID_G = new RegExp(UUID, "gi");
const ROOTS = new Set(["uploads", "characters", "generations"]);
/** the UUIDs a file's path holds, lower case, each once (a generation's folder; a run's or a step's id in a worker file's
 *  name — "grid-<step>-1-3.png") */
export const uuidsIn = (url: string): string[] => [...new Set((pathOf(url).match(UUID_G) ?? []).map((u) => u.toLowerCase()))];
/** the 8-hex run tokens a step's own file name holds ("reel-aa2a7fe7-frame-1.png" → aa2a7fe7) */
export function runTokensIn(url: string): string[] {
  const name = pathOf(url).split("/").pop() ?? "";
  return [...new Set((name.replace(UUID_G, "").match(/(?:^|[-_])([0-9a-f]{8})(?=[-_.])/gi) ?? []).map((t) => t.replace(/^[-_]/, "").toLowerCase()))];
}
/** a run token → the run ids it can start (a btree range on the uuid) */
export const tokenRange = (t: string): [string, string] => [`${t}-0000-0000-0000-000000000000`, `${t}-ffff-ffff-ffff-ffffffffffff`];

/** a file no row stores → its key on our storage without the root and the account ("uploads/<account>/1790….png" →
 *  "1790….png"); any other path as it is */
export function keyIdOf(url: string): string {
  const parts = pathOf(url).split("/").filter(Boolean);
  const rest = parts.length > 2 && ROOTS.has(parts[0]) && new RegExp(`^${UUID}$`, "i").test(parts[1]) ? parts.slice(2) : parts;
  const key = rest.join("/");
  try {
    return decodeURIComponent(key);
  } catch {
    return key;
  }
}

// ── Trending's files: the item id read back from a key ──
/** the ids a stored segment can stand for (lib/trending/copy.ts storageSegment wrote ":" as "_"; no Trending id holds
 *  any other character it changes): every "_" either way, at most 2^MAX_UNDERSCORES */
const MAX_UNDERSCORES = 6;
export function segCandidates(seg: string): string[] {
  const parts = seg.split("_");
  if (parts.length - 1 > MAX_UNDERSCORES) return [seg];
  let out = [parts[0]];
  for (const p of parts.slice(1)) out = out.flatMap((s) => [`${s}:${p}`, `${s}_${p}`]);
  return out;
}
/** a Trending file's place: the ids it may belong to, the table, and the 0-based picture when the key says it (a copy's
 *  "<n>.<ext>"); `n` null = find it among the row's media by path (the agency's own file names) */
export type TrendingPlace = { table: "trending_items" | "trending_highlights"; ids: string[]; n: number | null };
/** where a Trending file belongs — our copy (`trending/<network>/<id>/<n>.<ext>`, `uploads/<account>/trending/<id>/<n>.<ext>`)
 *  or the agency's own file (`trends/media/<id>[_s<k>].<ext>`, `trends/profiles/<network>_<handle>/[posts/]<post>[_<k>].<ext>`,
 *  `…/highlights/<highlight>/<file>`, on our storage or the agency's `/o/trends/…`); anything else → null */
export function trendingPlaceOf(url: string): TrendingPlace | null {
  const path = pathOf(url).replace(/^o\//, "");
  let m = /^(?:trending\/(?!highlights\/)[A-Za-z0-9_-]{1,80}|uploads\/[A-Za-z0-9_-]{1,80}\/trending)\/([A-Za-z0-9_-]{1,80})\/(\d{1,3})\.[A-Za-z0-9]{2,5}$/.exec(path);
  if (m) return { table: "trending_items", ids: segCandidates(m[1]), n: Number(m[2]) };
  m = /^trends\/profiles\/([a-z0-9]+)_[^/]+\/(?:posts\/)?([^/]+)\.[A-Za-z0-9]{2,5}$/i.exec(path);
  if (m) {
    // "<post>_<k>" is a post's k-th file — or a post id that itself ends in "_<digits>" ("DYXXQJKsE_5.mp4"): both asked
    const [net, name] = [m[1].toLowerCase(), m[2]];
    return { table: "trending_items", ids: [...new Set([name.replace(/_\d{1,3}$/, ""), name])].map((x) => `profile:${net}:${x}`), n: null };
  }
  m = /^trends\/profiles\/([a-z0-9]+)_[^/]+\/highlights\/([^/]+)\/[^/]+$/i.exec(path);
  if (m) return { table: "trending_highlights", ids: [`highlight:${m[1].toLowerCase()}:${m[2]}`], n: null };
  m = /^trends\/media\/([A-Za-z0-9_-]+?)(?:_s\d{1,3})?\.[A-Za-z0-9]{2,5}$/.exec(path);
  if (m) return { table: "trending_items", ids: segCandidates(m[1]), n: null };
  return null;
}
/** the 0-based place of a file among a Trending row's media (by path, our host or the agency's `/o/`); -1 = not there */
export function mediaIndexOf(media: unknown, url: string): number {
  if (!Array.isArray(media)) return -1;
  const want = pathOf(url).replace(/^o\//, "");
  return media.findIndex((m) => isObj(m) && typeof m.url === "string" && pathOf(m.url).replace(/^o\//, "") === want);
}

/** POST /api/media/ids's body read back: { urls: [https URL, ≤ MEDIA_IDS_MAX] } → the files, each once; else null */
export function readMediaIdsBody(v: unknown): string[] | null {
  const urls = isObj(v) ? v.urls : null;
  if (!Array.isArray(urls) || !urls.length || urls.length > MEDIA_IDS_MAX) return null;
  if (!urls.every((u): u is string => typeof u === "string" && u.length <= URL_MAX && /^https:\/\/[^/\s]+\/\S+$/.test(u))) return null;
  return [...new Set(urls.map(fileUrlOf))];
}

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
