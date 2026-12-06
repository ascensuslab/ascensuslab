// RD1d (2026-12-06, Adam: "in Raw › Done, I want to see the outfit that was extracted from each raw photo"): a raw photo's
// extracted outfits, found at READ time — no new column or table (the "made from" link would need one: RD1's note). SERVER
// logic, free of next/* and of the database client (the route hands its reads in as `OutfitIndexDeps` / `IndexLookupDeps`), so the golden
// drives it offline. The chain is the one Save to Library (wardrobeFromOutputs.ts) walks forward, walked back:
//   the raw (the account's Library picture, its url)
//   → the runs that sent it: the account's `wardrobe_uses` rows of the picture (recordRunUses) ∪ the account's runs whose
//     Studio stamp lists its url — RD1l: now read through the account's outfit index (below), every copy and every
//     generation, no bound
//   → only the OUTFIT EXTRACTION tries that sent it (extractionRefsOf — the run's stamp, else its parent's)
//   → those runs and their children (a batch's tries) → their generations' pictures (params.workflow.runId)
//   → each output's Library copy (outfitCopyKey: wardrobe/{account}/outfit/studio-<sha1 of the output's key>.<ext> — the url
//     Save to Library gives the copy, so the same output always meets it) → the account's Library pictures at those urls
//   → only the ones linked to a character whose Raw (or Raw › Done) holds the raw, at her Clean (or a folder under it).
// Newest first. A picture that is not the account's → null (the route's 404).

import { storageBase } from "@/lib/brand";
import { linkRootOf, type ExtractedOutfit } from "@/lib/wardrobe";
import { extractionRefsOf, outfitCopyKey, ownPictureOf } from "@/lib/wardrobeFromOutputs";

type LinkRef = { character: string; path: string };
/** a run as the core needs it: its id, its batch parent, its Studio stamp (params.studio as stored) */
export type ExtractedRunRow = { id: string; parent_run_id: string | null; stamp: unknown };
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** the stamp is an outfit extraction's (extractionRefsOf's rules) that sent this picture. Pure. */
export const stampExtractsFrom = (stamp: unknown, url: string): boolean => extractionRefsOf([stamp]).includes(url);

/** Of these runs, the ones that extracted an outfit from `url`: the run's own stamp, else (none) its parent's — the parent
 *  read among `runs`. Deduped, in the order given. Pure. */
export function extractionRunIdsOf(runs: readonly ExtractedRunRow[], url: string): string[] {
  const byId = new Map(runs.map((r) => [r.id.toLowerCase(), r]));
  const out: string[] = [];
  for (const r of runs) {
    const id = r.id.toLowerCase();
    if (out.includes(id)) continue;
    const stamp = isObj(r.stamp) ? r.stamp : r.parent_run_id ? byId.get(r.parent_run_id.toLowerCase())?.stamp : undefined;
    if (stampExtractsFrom(stamp, url)) out.push(id);
  }
  return out;
}

/** The outputs' Library copies' urls (copy url → output url): only a picture file of the account's (ownPictureOf — another
 *  account's file, a video, a foreign url → none), named as Save to Library names it (outfitCopyKey). Pure. */
export function outfitCopyUrlsOf(outputs: readonly string[], accountId: string, ownerIds: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const url of outputs) {
    const p = ownPictureOf(url, ownerIds);
    if ("error" in p) continue;
    const copy = `${storageBase()}/${outfitCopyKey(accountId, p.key, p.ext)}`;
    if (!out.has(copy)) out.set(copy, url);
  }
  return out;
}

/** The extracted outfits to show: each copy linked to a character whose Raw (any folder under it, Done included) holds the
 *  raw (`rawLinks`), at her Clean or a folder under it — one entry per copy (the first such link), newest first (created_at;
 *  a tie or none keeps the order given). Pure. */
export function extractedOutfitsOf(
  rawLinks: readonly LinkRef[],
  copies: readonly { id: string; url: string; created_at?: string | null }[],
  links: ReadonlyMap<string, readonly LinkRef[]>,
): ExtractedOutfit[] {
  const hers = new Set(rawLinks.filter((l) => linkRootOf(l.path) === "raw").map((l) => l.character.toLowerCase()));
  if (!hers.size) return [];
  const seen = new Set<string>();
  const found: { o: ExtractedOutfit; at: string; i: number }[] = [];
  copies.forEach((c, i) => {
    const id = c.id.toLowerCase();
    if (seen.has(id)) return;
    const l = (links.get(id) ?? links.get(c.id) ?? []).find((x) => hers.has(x.character.toLowerCase()) && linkRootOf(x.path) === "clean");
    if (!l) return;
    seen.add(id);
    found.push({ o: { id, url: c.url, character: l.character.toLowerCase(), path: l.path }, at: c.created_at ?? "", i });
  });
  found.sort((a, b) => (a.at === b.at ? a.i - b.i : a.at < b.at ? 1 : -1));
  return found.map((f) => f.o);
}

// ── RD1j (2026-12-06, Adam): the same chain walked FORWARD from the outfit — a Clean picture → the raw it was extracted from.
// The Clean picture is Save to Library's copy (wardrobe/{account}/outfit/studio-<sha1 of the output's key, 16 hex>.<ext>);
// the sha1 does not reverse, so every generation of the account made by a run (RD1l: no bound — the outfit index below) is
// hashed as Save to Library hashes it until one names this very copy → its run → the run's
// stamp (else its batch parent's) → the extraction's reference pictures (extractionRefsOf) → the account's Library
// pictures at those urls → only the ones in the Raw (Done included) of a character whose Clean holds the outfit.

const COPY_NAME_RE = /^studio-[0-9a-f]{16}\.[a-z0-9]{2,5}$/;

/** the url is one of the account's Save to Library copies (wardrobe/{account}/outfit/studio-<16 hex>.<ext>). Pure. */
export function isOutfitCopyUrl(url: string, accountId: string): boolean {
  const pre = `${storageBase()}/wardrobe/${accountId}/outfit/`;
  return url.startsWith(pre) && COPY_NAME_RE.test(url.slice(pre.length));
}

/** Of these outputs (a generation's picture and the run that made it), the runs whose output's Library copy is
 *  `copyUrl` (outfitCopyUrlsOf's name) — lowercased, deduped, in the order given. Pure. */
export function runsOfCopy(copyUrl: string, outputs: readonly { url: string; runId: string | null }[], accountId: string, ownerIds: readonly string[]): string[] {
  const out: string[] = [];
  for (const o of outputs) {
    if (!o.runId) continue;
    const copy = [...outfitCopyUrlsOf([o.url], accountId, ownerIds).keys()][0];
    const id = o.runId.toLowerCase();
    if (copy === copyUrl && !out.includes(id)) out.push(id);
  }
  return out;
}

/** The raw pictures (urls) those runs extracted from: each run's own stamp, else its parent's (read among `runs`) —
 *  only an outfit extraction's (extractionRefsOf). Deduped, in the order given. Pure. */
export function rawUrlsOfRuns(runs: readonly ExtractedRunRow[], runIds: readonly string[]): string[] {
  const byId = new Map(runs.map((r) => [r.id.toLowerCase(), r]));
  const out: string[] = [];
  for (const id of runIds) {
    const r = byId.get(id.toLowerCase());
    if (!r) continue;
    const stamp = isObj(r.stamp) ? r.stamp : r.parent_run_id ? byId.get(r.parent_run_id.toLowerCase())?.stamp : undefined;
    for (const u of extractionRefsOf([stamp])) if (!out.includes(u)) out.push(u);
  }
  return out;
}

/** The raws to show: each Library picture linked in the Raw (any folder under it, Done included) of a character whose
 *  Clean (or a folder under it) holds the outfit (`cleanLinks`) — one entry per picture (its first such link), in the
 *  order of `rawUrls` (the stamp's). Pure. */
export function rawsOfOutfit(
  cleanLinks: readonly LinkRef[],
  rawUrls: readonly string[],
  items: readonly { id: string; url: string }[],
  links: ReadonlyMap<string, readonly LinkRef[]>,
): ExtractedOutfit[] {
  const hers = new Set(cleanLinks.filter((l) => linkRootOf(l.path) === "clean").map((l) => l.character.toLowerCase()));
  if (!hers.size) return [];
  const out: ExtractedOutfit[] = [];
  for (const url of rawUrls) {
    for (const it of items) {
      if (it.url !== url) continue;
      const id = it.id.toLowerCase();
      if (out.some((o) => o.id === id)) continue;
      const l = (links.get(id) ?? links.get(it.id) ?? []).find((x) => hers.has(x.character.toLowerCase()) && linkRootOf(x.path) === "raw");
      if (l) out.push({ id, url: it.url, character: l.character.toLowerCase(), path: l.path });
    }
  }
  return out;
}

// ── RD1l (2026-12-06, Adam: "a raw and its extracted outfit are LINKED and can be found at ANY time; neither can come
// unlinked after some time"): ONE index of every outfit ↔ raw pair of the account — NO bound — that the batch (Library ›
// All outfits) and both single-picture lookups (a raw's outfits, an outfit's raw) read: one code path.
//   · the copies: EVERY Save to Library copy of the account (…/outfit/studio-<16 hex>.<ext>), paged by the route;
//   · STORED first: a copy whose `made_from` is set (wardrobe_items.made_from, supabase/phase-rd1l-wardrobe-made-from.sql,
//     written by Save to Library) → that raw, nothing derived for it;
//   · DERIVED for the others (the column missing, or not filled yet): EVERY generation of the account made by a run, paged,
//     each output hashed ONCE as Save to Library names its copy (copyRunsOf's rule) and kept only when it names one of
//     those copies → the runs (+ their batch parents) → their stamps' extraction pictures → the account's Library pictures
//     at those urls (read in parts by the route);
//   · `unlinked`: the account's pictures an unlink ever took a link from (the Trash's link rows — the route's read; the page
//     keeps the ones with no link left).
// The route keeps it per account a short while (wardrobePairsCache.ts), dropped on every link write and on Save to Library.

/** one pair as the index holds it: the outfit (a Save to Library copy) and a raw photo it was extracted from — Library
 *  item ids (lowercased) and urls; `cleanAt` = when the copy was added; `by` = where it comes from */
export type IndexedPair = { clean: string; cleanUrl: string; cleanAt: string | null; raw: string; rawUrl: string; by: "made_from" | "derived" };
export type OutfitIndex = { pairs: IndexedPair[]; unlinked: string[] };
/** a copy as the index reads it: `made_from` undefined = the column is not there */
export type IndexCopyRow = { id: string; url: string; created_at?: string | null; made_from?: string | null };
export type IndexOutput = { url: string; runId: string | null };

/** What the index needs (the route builds them on the service-role client, every read scoped to the account). */
export type OutfitIndexDeps = {
  /** the account's Library pictures at these urls */
  itemsOfUrls(urls: readonly string[]): Promise<{ id: string; url: string }[]>;
  /** EVERY Save to Library copy of the account (paged), with made_from when the column is there */
  copies(): Promise<IndexCopyRow[]>;
  /** EVERY generation of the account made by a run (paged): `visit` each picture with its run */
  eachOutput(visit: (o: IndexOutput) => void): Promise<void>;
  /** the account's runs with these ids (id, parent, stamp) */
  runs(ids: readonly string[]): Promise<ExtractedRunRow[]>;
  /** the account's Library pictures with these ids (made_from's raws) */
  itemsOfIds(ids: readonly string[]): Promise<{ id: string; url: string }[]>;
  /** the account's pictures an unlink took a link from (none when not given) */
  unlinked?(): Promise<string[]>;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Each copy url → the runs whose output it is a copy of, every output hashed once (outfitCopyUrlsOf's name); `want` keeps
 *  only those copies (none = every one). Pure. */
export function copyRunsOf(outputs: Iterable<IndexOutput>, accountId: string, ownerIds: readonly string[], want?: ReadonlySet<string>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const named = new Map<string, string | null>();
  for (const o of outputs) {
    if (!o.runId) continue;
    let copy = named.get(o.url);
    if (copy === undefined) {
      copy = [...outfitCopyUrlsOf([o.url], accountId, ownerIds).keys()][0] ?? null;
      named.set(o.url, copy);
    }
    if (!copy || (want && !want.has(copy))) continue;
    const id = o.runId.toLowerCase();
    const xs = out.get(copy) ?? [];
    if (!xs.includes(id)) xs.push(id);
    out.set(copy, xs);
  }
  return out;
}

/** The account's outfit index (see the block's header). No bound: every copy, every generation made by a run. */
export async function buildOutfitIndex(deps: OutfitIndexDeps, accountId: string, ownerIds: readonly string[]): Promise<OutfitIndex> {
  // the three page-through reads start at once (speed: the outputs never wait for the copies); every output hashed ONCE
  const kept: IndexOutput[] = [];
  const named = new Map<string, boolean>();
  const scan = deps
    .eachOutput((o) => {
      if (!o.runId) return;
      let hit = named.get(o.url);
      if (hit === undefined) {
        hit = outfitCopyUrlsOf([o.url], accountId, ownerIds).size > 0;
        named.set(o.url, hit);
      }
      if (hit) kept.push(o);
    })
    .then(
      () => null,
      (e: unknown) => ({ e }),
    );
  const [copiesAll, unlinkedAll] = await Promise.all([deps.copies(), deps.unlinked ? deps.unlinked() : Promise.resolve([] as string[])]);
  const unlinked = [...new Set(unlinkedAll.map((x) => x.toLowerCase()))];
  const seenCopy = new Set<string>();
  const copies = copiesAll.filter((c) => {
    const k = c.id.toLowerCase();
    if (seenCopy.has(k) || !isOutfitCopyUrl(c.url, accountId)) return false;
    seenCopy.add(k);
    return true;
  });
  const pairs: IndexedPair[] = [];
  const seen = new Set<string>();
  const add = (c: IndexCopyRow, raw: { id: string; url: string }, by: IndexedPair["by"]) => {
    const clean = c.id.toLowerCase();
    const r = raw.id.toLowerCase();
    if (r === clean || seen.has(`${clean}|${r}`)) return;
    seen.add(`${clean}|${r}`);
    pairs.push({ clean, cleanUrl: c.url, cleanAt: c.created_at ?? null, raw: r, rawUrl: raw.url, by });
  };
  // stored first: made_from names the raw
  const stored = copies.filter((c) => typeof c.made_from === "string" && UUID_RE.test(c.made_from));
  const rawById = new Map<string, { id: string; url: string }>();
  if (stored.length) for (const it of await deps.itemsOfIds([...new Set(stored.map((c) => (c.made_from as string).toLowerCase()))])) rawById.set(it.id.toLowerCase(), it);
  const rest: IndexCopyRow[] = [];
  for (const c of copies) {
    const raw = typeof c.made_from === "string" ? rawById.get(c.made_from.toLowerCase()) : undefined;
    if (raw) add(c, raw, "made_from");
    else rest.push(c);
  }
  // derived for the rest (every copy stored → the outputs' scan is not waited for)
  if (!rest.length) return { pairs, unlinked };
  const failed = await scan;
  if (failed) throw failed.e;
  const want = new Set(rest.map((c) => c.url));
  const copyRuns = copyRunsOf(kept, accountId, ownerIds, want);
  const made = [...new Set(rest.flatMap((c) => copyRuns.get(c.url) ?? []))];
  if (!made.length) return { pairs, unlinked };
  const runs = await deps.runs(made);
  const have = new Set(runs.map((r) => r.id.toLowerCase()));
  const parents = [...new Set(runs.filter((r) => !isObj(r.stamp) && r.parent_run_id && !have.has(r.parent_run_id.toLowerCase())).map((r) => (r.parent_run_id as string).toLowerCase()))];
  const all = parents.length ? [...runs, ...(await deps.runs(parents))] : runs;
  const rawUrls = [...new Set(rest.flatMap((c) => rawUrlsOfRuns(all, copyRuns.get(c.url) ?? [])))];
  if (!rawUrls.length) return { pairs, unlinked };
  const idsAt = new Map<string, { id: string; url: string }[]>();
  for (const it of await deps.itemsOfUrls(rawUrls)) idsAt.set(it.url, [...(idsAt.get(it.url) ?? []), it]);
  for (const c of rest) for (const url of rawUrlsOfRuns(all, copyRuns.get(c.url) ?? [])) for (const it of idsAt.get(url) ?? []) add(c, it, "derived");
  return { pairs, unlinked };
}

/** the batch's answer: every pair as { clean, raw } (ids). Pure. */
export const pairsOfIndex = (idx: OutfitIndex): { clean: string; raw: string }[] => idx.pairs.map((p) => ({ clean: p.clean, raw: p.raw }));

/** What a single-picture lookup needs: the picture, links, and the account's index (the route's cached one). */
export type IndexLookupDeps = {
  /** the account's Library picture (with the time it was added), or null */
  item(id: string): Promise<{ id: string; url: string; created_at?: string | null } | null>;
  /** these pictures' links as they stand (item id → { character, path }[]) */
  linksOf(itemIds: readonly string[]): Promise<ReadonlyMap<string, readonly LinkRef[]>>;
  /** the account's outfit index (buildOutfitIndex, cached by the route) */
  index(): Promise<OutfitIndex>;
};

const linksIn = (m: ReadonlyMap<string, readonly LinkRef[]>, id: string, asked: string) => m.get(id) ?? m.get(asked) ?? m.get(id.toLowerCase()) ?? [];

/** RD1d: the outfits extracted from the account's raw picture `rawId` — from the index (any age), each in the Clean of a
 *  character whose Raw (Done included) holds the raw, newest first; null when it is not the account's. */
export async function findExtractedOutfits(deps: IndexLookupDeps, rawId: string): Promise<ExtractedOutfit[] | null> {
  const [raw, rawLinksMap] = await Promise.all([deps.item(rawId), deps.linksOf([rawId])]);
  if (!raw) return null;
  const rawLinks = linksIn(rawLinksMap, raw.id, rawId);
  if (!rawLinks.some((l) => linkRootOf(l.path) === "raw")) return [];
  const me = raw.id.toLowerCase();
  const rows = (await deps.index()).pairs.filter((p) => p.raw === me);
  if (!rows.length) return [];
  const copies = rows.map((p) => ({ id: p.clean, url: p.cleanUrl, created_at: p.cleanAt }));
  return extractedOutfitsOf(rawLinks, copies, await deps.linksOf([...new Set(copies.map((c) => c.id))]));
}

/** RD1j: the raw photos the account's Clean picture `cleanId` was extracted from — from the index (any age), each in the Raw
 *  (Done included) of a character whose Clean holds it; null when it is not the account's, [] for a picture that is no
 *  Save to Library copy or in nobody's Clean (the index is not read then). */
export async function findRawOfOutfit(deps: IndexLookupDeps, accountId: string, cleanId: string): Promise<ExtractedOutfit[] | null> {
  const [clean, cleanLinksMap] = await Promise.all([deps.item(cleanId), deps.linksOf([cleanId])]);
  if (!clean) return null;
  const cleanLinks = linksIn(cleanLinksMap, clean.id, cleanId);
  if (!isOutfitCopyUrl(clean.url, accountId) || !cleanLinks.some((l) => linkRootOf(l.path) === "clean")) return [];
  const me = clean.id.toLowerCase();
  const rows = (await deps.index()).pairs.filter((p) => p.clean === me);
  if (!rows.length) return [];
  const rawUrls = [...new Set(rows.map((p) => p.rawUrl))];
  const items = rows.map((p) => ({ id: p.raw, url: p.rawUrl }));
  return rawsOfOutfit(cleanLinks, rawUrls, items, await deps.linksOf([...new Set(items.map((it) => it.id))]));
}
