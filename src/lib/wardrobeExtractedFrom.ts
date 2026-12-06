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
