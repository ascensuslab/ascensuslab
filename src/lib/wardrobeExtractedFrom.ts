// RD1d (2026-12-06, Adam: "in Raw › Done, I want to see the outfit that was extracted from each raw photo"): a raw photo's
// extracted outfits, found at READ time — no new column or table (the "made from" link would need one: RD1's note). SERVER
// logic, free of next/* and of the database client (the route hands its reads in as `ExtractedFromDeps`), so the golden
// drives it offline. The chain is the one Save to Library (wardrobeFromOutputs.ts) walks forward, walked back:
//   the raw (the account's Library picture, its url)
//   → the runs that sent it: the account's `wardrobe_uses` rows of the picture (recordRunUses) ∪ the account's runs whose
//     Studio stamp lists its url (params->studio->pictures @> [{ url }]) — each read bounded (EXTRACTED_RUNS_MAX, newest)
//   → only the OUTFIT EXTRACTION tries that sent it (extractionRefsOf — the run's stamp, else its parent's)
//   → those runs and their children (a batch's tries) → their generations' pictures (params.workflow.runId)
//   → each output's Library copy (outfitCopyKey: wardrobe/{account}/outfit/studio-<sha1 of the output's key>.<ext> — the url
//     Save to Library gives the copy, so the same output always meets it) → the account's Library pictures at those urls
//   → only the ones linked to a character whose Raw (or Raw › Done) holds the raw, at her Clean (or a folder under it).
// Newest first. A picture that is not the account's → null (the route's 404).

import { storageBase } from "@/lib/brand";
import { linkRootOf, type ExtractedOutfit } from "@/lib/wardrobe";
import { extractionRefsOf, outfitCopyKey, ownPictureOf } from "@/lib/wardrobeFromOutputs";

/** each run read (the uses, the stamps) is bounded to this many, newest first */
export const EXTRACTED_RUNS_MAX = 200;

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

/** What the core needs — the route builds them on the service-role client, each scoped to the account. */
export type ExtractedFromDeps = {
  /** the account's Library picture, or null */
  item(id: string): Promise<{ id: string; url: string } | null>;
  /** these pictures' links as they stand (item id → { character, path }[]) */
  linksOf(itemIds: readonly string[]): Promise<ReadonlyMap<string, readonly LinkRef[]>>;
  /** the ids of the account's runs that may have sent this picture (its uses ∪ the stamps listing its url; bounded) */
  runsUsing(itemId: string, url: string): Promise<string[]>;
  /** the account's runs with these ids (id, parent, stamp) */
  runs(ids: readonly string[]): Promise<ExtractedRunRow[]>;
  /** the ids of the account's runs whose parent is one of these (a batch's tries) */
  childRuns(parentIds: readonly string[]): Promise<string[]>;
  /** the account's generations' pictures made by these runs */
  outputsOf(runIds: readonly string[]): Promise<string[]>;
  /** the account's Library pictures at these urls */
  itemsOfUrls(urls: readonly string[]): Promise<{ id: string; url: string; created_at?: string | null }[]>;
};

/** The outfits extracted from the account's raw picture `rawId` (see the header), or null when it is not the account's. */
export async function findExtractedOutfits(deps: ExtractedFromDeps, accountId: string, ownerIds: readonly string[], rawId: string): Promise<ExtractedOutfit[] | null> {
  // RD1g: the picture and its links read at once (the links read is the account's own — a picture not the account's has none,
  // and the answer is null before anything else is read); the runs that sent it need its url, so they follow
  const [raw, rawLinksMap] = await Promise.all([deps.item(rawId), deps.linksOf([rawId])]);
  if (!raw) return null;
  const candidates = await deps.runsUsing(raw.id, raw.url);
  const rawLinks = rawLinksMap.get(raw.id) ?? rawLinksMap.get(rawId) ?? rawLinksMap.get(raw.id.toLowerCase()) ?? [];
  if (!rawLinks.some((l) => linkRootOf(l.path) === "raw") || !candidates.length) return [];
  const runs = await deps.runs([...new Set(candidates.map((x) => x.toLowerCase()))]);
  const have = new Set(runs.map((r) => r.id.toLowerCase()));
  const parents = [...new Set(runs.filter((r) => !isObj(r.stamp) && r.parent_run_id && !have.has(r.parent_run_id.toLowerCase())).map((r) => (r.parent_run_id as string).toLowerCase()))];
  const all = parents.length ? [...runs, ...(await deps.runs(parents))] : runs;
  const made = extractionRunIdsOf(all, raw.url);
  if (!made.length) return [];
  const children = await deps.childRuns(made);
  const runIds = [...new Set([...made, ...children.map((x) => x.toLowerCase())])];
  const copies = outfitCopyUrlsOf(await deps.outputsOf(runIds), accountId, ownerIds);
  if (!copies.size) return [];
  const items = await deps.itemsOfUrls([...copies.keys()]);
  if (!items.length) return [];
  return extractedOutfitsOf(rawLinks, items, await deps.linksOf(items.map((it) => it.id)));
}

// ── RD1j (2026-12-06, Adam): the same chain walked FORWARD from the outfit — a Clean picture → the raw it was extracted from.
// The Clean picture is Save to Library's copy (wardrobe/{account}/outfit/studio-<sha1 of the output's key, 16 hex>.<ext>);
// the sha1 does not reverse, so the account's newest generations made by a run (made before the copy, bounded
// RAW_OF_OUTPUTS_MAX) are hashed as Save to Library hashes them until one names this very copy → its run → the run's
// stamp (else its batch parent's) → the extraction's reference pictures (extractionRefsOf) → the account's Library
// pictures at those urls → only the ones in the Raw (Done included) of a character whose Clean holds the outfit.

/** the generations read (newest first, made before the copy) to find the output a copy was made from */
export const RAW_OF_OUTPUTS_MAX = 1000;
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

/** What the reverse core needs on top of ExtractedFromDeps' reads (the route builds it, scoped to the account). */
export type RawOfDeps = Pick<ExtractedFromDeps, "linksOf" | "runs" | "itemsOfUrls"> & {
  /** the account's Library picture with the time it was added, or null */
  item(id: string): Promise<{ id: string; url: string; created_at?: string | null } | null>;
  /** the account's newest generations made by a run, made before `before` (ISO; null = no bound), at most
   *  RAW_OF_OUTPUTS_MAX rows: each picture with its run */
  outputsBefore(before: string | null): Promise<{ url: string; runId: string | null }[]>;
};

/** The raw photos the account's Clean picture `cleanId` was extracted from (see RD1j above), or null when it is not the
 *  account's. A picture that is no Save to Library copy, or in nobody's Clean → []. */
export async function findRawOfOutfit(deps: RawOfDeps, accountId: string, ownerIds: readonly string[], cleanId: string): Promise<ExtractedOutfit[] | null> {
  const [clean, cleanLinksMap] = await Promise.all([deps.item(cleanId), deps.linksOf([cleanId])]);
  if (!clean) return null;
  const cleanLinks = cleanLinksMap.get(clean.id) ?? cleanLinksMap.get(cleanId) ?? cleanLinksMap.get(clean.id.toLowerCase()) ?? [];
  if (!isOutfitCopyUrl(clean.url, accountId) || !cleanLinks.some((l) => linkRootOf(l.path) === "clean")) return [];
  // the copy is made after its output: a minute of slack for the clocks
  const t = clean.created_at ? Date.parse(clean.created_at) : NaN;
  const before = Number.isFinite(t) ? new Date(t + 60_000).toISOString() : null;
  const made = runsOfCopy(clean.url, await deps.outputsBefore(before), accountId, ownerIds);
  if (!made.length) return [];
  const runs = await deps.runs(made);
  const have = new Set(runs.map((r) => r.id.toLowerCase()));
  const parents = [...new Set(runs.filter((r) => !isObj(r.stamp) && r.parent_run_id && !have.has(r.parent_run_id.toLowerCase())).map((r) => (r.parent_run_id as string).toLowerCase()))];
  const all = parents.length ? [...runs, ...(await deps.runs(parents))] : runs;
  const rawUrls = rawUrlsOfRuns(all, made);
  if (!rawUrls.length) return [];
  const items = await deps.itemsOfUrls(rawUrls);
  if (!items.length) return [];
  return rawsOfOutfit(cleanLinks, rawUrls, items, await deps.linksOf(items.map((it) => it.id)));
}

// ── RD1k (2026-12-06, Adam: Library › All outfits): EVERY outfit ↔ raw pair of the account in ONE batch pass — the RD1j chain
// for all the copies at once, never the per-item lookup N times. LIMITS (stated in docs/LIBRARY.md too):
//   · the copies: the account's Save to Library copies (…/outfit/studio-<16 hex>.<ext>), the newest PAIRS_COPIES_MAX;
//   · the outputs: the account's newest RAW_OF_OUTPUTS_MAX generations made by a run, each picture hashed ONCE as Save to
//     Library names its copy — a copy whose output is older than those has no pair (it shows as Clean, its raw is not
//     found to follow it);
//   · the runs and the raws: read in parts of 100 ids / 50 urls (one round trip for all the parts).
// No link filter here: the page decides with the links it already holds (a pair is the files' relation, whoever has them).

/** the Save to Library copies read for the pairs (newest first) */
export const PAIRS_COPIES_MAX = 2000;

/** Each copy url → the runs whose output it is a copy of, every output hashed once (outfitCopyUrlsOf's name). Pure. */
export function copyRunsOf(outputs: readonly { url: string; runId: string | null }[], accountId: string, ownerIds: readonly string[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const named = new Map<string, string | null>();
  for (const o of outputs) {
    if (!o.runId) continue;
    let copy = named.get(o.url);
    if (copy === undefined) {
      copy = [...outfitCopyUrlsOf([o.url], accountId, ownerIds).keys()][0] ?? null;
      named.set(o.url, copy);
    }
    if (!copy) continue;
    const id = o.runId.toLowerCase();
    const xs = out.get(copy) ?? [];
    if (!xs.includes(id)) xs.push(id);
    out.set(copy, xs);
  }
  return out;
}

/** The pairs from what was read: each copy → its runs → their stamps' extraction pictures → the account's Library pictures
 *  at those urls. Deduped, in the copies' order. Pure. */
export function outfitPairsOf(
  copies: readonly { id: string; url: string }[],
  copyRuns: ReadonlyMap<string, readonly string[]>,
  runs: readonly ExtractedRunRow[],
  rawItems: readonly { id: string; url: string }[],
): { clean: string; raw: string }[] {
  const idsAt = new Map<string, string[]>();
  for (const it of rawItems) idsAt.set(it.url, [...(idsAt.get(it.url) ?? []), it.id.toLowerCase()]);
  const out: { clean: string; raw: string }[] = [];
  const seen = new Set<string>();
  for (const c of copies) {
    const made = copyRuns.get(c.url);
    if (!made?.length) continue;
    const clean = c.id.toLowerCase();
    for (const url of rawUrlsOfRuns(runs, made))
      for (const raw of idsAt.get(url) ?? []) {
        if (raw === clean || seen.has(`${clean}|${raw}`)) continue;
        seen.add(`${clean}|${raw}`);
        out.push({ clean, raw });
      }
  }
  return out;
}

/** What the batch needs (the route builds it, every read scoped to the account). */
export type OutfitPairsDeps = Pick<ExtractedFromDeps, "runs" | "itemsOfUrls"> & {
  /** the account's Save to Library copies (id, url), newest first, at most PAIRS_COPIES_MAX */
  copies(): Promise<{ id: string; url: string }[]>;
  /** the account's newest generations made by a run (RawOfDeps.outputsBefore with no bound) */
  outputsBefore(before: string | null): Promise<{ url: string; runId: string | null }[]>;
};

/** Every outfit ↔ raw pair of the account (see the block's header): 4 reads at most, whatever the number of pictures. */
export async function findOutfitPairs(deps: OutfitPairsDeps, accountId: string, ownerIds: readonly string[]): Promise<{ clean: string; raw: string }[]> {
  const [copiesAll, outputs] = await Promise.all([deps.copies(), deps.outputsBefore(null)]);
  const copies = copiesAll.filter((c) => isOutfitCopyUrl(c.url, accountId));
  if (!copies.length) return [];
  const copyRuns = copyRunsOf(outputs, accountId, ownerIds);
  const made = [...new Set(copies.flatMap((c) => copyRuns.get(c.url) ?? []))];
  if (!made.length) return [];
  const runs = await deps.runs(made);
  const have = new Set(runs.map((r) => r.id.toLowerCase()));
  const parents = [...new Set(runs.filter((r) => !isObj(r.stamp) && r.parent_run_id && !have.has(r.parent_run_id.toLowerCase())).map((r) => (r.parent_run_id as string).toLowerCase()))];
  const all = parents.length ? [...runs, ...(await deps.runs(parents))] : runs;
  const rawUrls = [...new Set(copies.flatMap((c) => rawUrlsOfRuns(all, copyRuns.get(c.url) ?? [])))];
  if (!rawUrls.length) return [];
  return outfitPairsOf(copies, copyRuns, all, await deps.itemsOfUrls(rawUrls));
}
