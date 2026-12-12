// SV5 (2026-12-06, Adam): the Studio's "Save to Library" — an extracted outfit (src/lib/studio/outfitExtraction.ts) is
// filed into the Library, in one of the character's Clean folders. SERVER logic, kept free of next/* and of the storage /
// database clients (the route hands them in as `FromOutputsDeps`), so the golden drives it offline.
//
// A Studio output is NOT under the Library's prefix (wardrobe/{account}/…): it sits under generations/{account}/… or
// characters/{account}/{her}/…. So each picture is COPIED (a server-side copy inside the bucket, r2.ts copyInR2 pinned to the
// source's ETag) to wardrobe/{account}/outfit/studio-<sha1 of the source key, 16 hex>.<ext> — the original is never moved,
// changed or deleted (originals are sacred). The key is named by the source, so the same output filed again meets its own
// copy (HEAD-and-reuse) and its own row (findWardrobeItemByUrl): nothing is copied or recorded twice.
// The row: kind "outfit", folder "outfits" (where the Library's own uploads into her folder land — libraryModel
// uploadTargetOf), last there, uploaded_by = the person. Then ONE link write puts every picture at her chosen path
// ("clean" or "clean/<folder>…") — wardrobeLinks.writeCharacterLinks, as POST /api/wardrobe/links { path } does (a link
// already there moves).
// Ownership: every url must be a file of the ACCOUNT's on our storage (storagePath: generations/ · characters/ · uploads/ ·
// wardrobe/ under one of its owner ids — never the shared trending/ · trends/) AND one of the account's generations' files
// (generations.image_urls, saved/store rowIdsOfUrls — History's / Saved's read). Anything else → 404, nothing written.
// RD1 (2026-12-06, Adam: "I cannot tell which raws are already done"): once filed, the RAW photos the extraction was made
// from move to her Raw's Done folder (wardrobe.ts RAW_DONE_PATH) — the server finds them itself: each output's run (its
// generations row's params.workflow.runId, else its parent run) → the run's Studio stamp (params.studio) → only when that
// try is an outfit extraction (isOutfitExtraction: its prompt, its template's name) → the pictures it sent → the account's
// Library pictures with those urls → the ones linked to THIS character at Raw or a folder under it (not Done already) →
// one link write at "raw/done". Each move keeps the path it came from (`rawDone.moved[].from`): the toast's Undo puts it
// back there. Anything failing in this step never fails the save (nothing moved, a warning).

import { createHash } from "node:crypto";
import { storageBase } from "@/lib/brand";
import { mediaFamilyOf, typeOfExt } from "@/lib/mediaTypes";
import { OWN_STORAGE_ROOTS, storageKeySegments } from "@/lib/storagePath";
import { LIBRARY_TOP, RAW_DONE_PATH, isRawTodoPath, linkRootOf, normalizeLinkPath, type WardrobeItem, type WardrobeItemLinks } from "@/lib/wardrobe";
import { readStudioStamp } from "@/lib/studio/play";
import { isOutfitExtraction } from "@/lib/studio/outfitExtraction";

/** at most this many outputs in one call */
export const FROM_OUTPUTS_MAX = 50;
/** the folder the copies are recorded in (the Library's uploads into a character's folder: kind outfit, "outfits") */
export const FROM_OUTPUTS_FOLDER = LIBRARY_TOP.outfit;
/** HEAD pairs / copies at once (RD1c: 4 → 8 — a save is 1–5 pictures, all at once) */
const PARALLEL = 8;

export const FROM_OUTPUTS_ERR = {
  badBody: `The request needs { urls: [1–${FROM_OUTPUTS_MAX} file URLs], character_id (a model's id, or null for no model), path? }.`,
  badPath: "path must be clean, or a folder under it (\"clean/gym girl\"); with no model (character_id null), clean itself.",
  character: "character not found",
  notYours: "That picture is not one of your generations.",
  notPicture: "Only pictures go to the Library.",
  gone: "Its file is no longer on our storage.",
} as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** RD2a: `characterId` null = filed with NO link (the Library's Clean outfits of a raw no model holds — the copy then shows in
 *  All outfits as Unassigned, wardrobeAllOutfits.ts isOutfitItem). SV-U (2026-12-12): POST /api/wardrobe/from-outputs
 *  may ask for it too — `character_id: null` (explicit null only), path "clean" itself */
export type FromOutputsBody = { urls: string[]; characterId: string | null; path: string };
export type Refusal = { error: string; status: 400 | 404 };

/** POST /api/wardrobe/from-outputs' body → the request (urls deduped in order; the character id lowercased; the path in
 *  its stored form, "clean" when absent), or the refusal: 400 a body that is not one / a path outside her Clean; 404 a
 *  character id that is not a UUID (a missing one included). SV-U (2026-12-12): `character_id: null` (explicit null) =
 *  no model → characterId null, and the path only "clean" itself (no model's folder; 400 otherwise). Pure. */
export function readFromOutputsBody(raw: unknown): { ok: FromOutputsBody } | Refusal {
  if (!isObj(raw)) return { error: FROM_OUTPUTS_ERR.badBody, status: 400 };
  const urls = raw.urls;
  if (!Array.isArray(urls) || !urls.length || urls.length > FROM_OUTPUTS_MAX || !urls.every((u) => typeof u === "string" && u.length <= 2048 && /^https:\/\/\S+$/.test(u)))
    return { error: FROM_OUTPUTS_ERR.badBody, status: 400 };
  const path = raw.path === undefined || raw.path === null ? "clean" : normalizeLinkPath(raw.path);
  if (!path || linkRootOf(path) !== "clean") return { error: FROM_OUTPUTS_ERR.badPath, status: 400 };
  const c = raw.character_id;
  if (c === null) return path === "clean" ? { ok: { urls: [...new Set(urls as string[])], characterId: null, path } } : { error: FROM_OUTPUTS_ERR.badPath, status: 400 };
  if (typeof c !== "string" || !UUID_RE.test(c)) return { error: FROM_OUTPUTS_ERR.character, status: 404 };
  return { ok: { urls: [...new Set(urls as string[])], characterId: c.toLowerCase(), path } };
}

/** The copy's key: wardrobe/{account}/outfit/studio-<sha1(source key), 16 hex>.<ext> — named by the source, so the same
 *  output always meets the same copy. Pure. */
export const outfitCopyKey = (accountId: string, srcKey: string, ext: string): string =>
  `wardrobe/${accountId}/outfit/studio-${createHash("sha1").update(srcKey).digest("hex").slice(0, 16)}.${ext.toLowerCase() === "jpeg" ? "jpg" : ext.toLowerCase()}`;

/** A file of the account's own on our storage, a picture: its key, extension and type; else the refusal (404 not the
 *  account's file — the shared trending copies included —, 400 not a picture). Pure. */
export function ownPictureOf(url: string, ownerIds: readonly string[]): { key: string; ext: string; type: string } | Refusal {
  const segs = storageKeySegments(url);
  const ids = ownerIds.map((o) => o.toLowerCase());
  if (!segs || segs.length < 3 || !OWN_STORAGE_ROOTS.has(segs[0]) || !ids.includes(segs[1].toLowerCase())) return { error: FROM_OUTPUTS_ERR.notYours, status: 404 };
  const ext = /\.([a-z0-9]{1,5})$/i.exec(segs[segs.length - 1])?.[1]?.toLowerCase() ?? "";
  const type = typeOfExt(ext);
  if (!type || mediaFamilyOf(type) !== "image") return { error: FROM_OUTPUTS_ERR.notPicture, status: 400 };
  return { key: segs.join("/"), ext, type };
}

/** What the core needs — the route builds them on the service-role client and R2 (each scoped to the account). */
export type FromOutputsDeps = {
  /** the account's character, or null */
  character(id: string): Promise<{ id: string; name: string } | null>;
  /** of these urls, the ones that are files of the account's generations */
  ownOutputs(urls: readonly string[]): Promise<ReadonlySet<string>>;
  head(key: string): Promise<{ etag: string | null; contentType: string | null } | null>;
  /** a server-side copy inside the bucket (never a move) → the copy's url */
  copy(srcKey: string, dstKey: string, opts: { contentType: string; ifMatch?: string | null }): Promise<{ url: string }>;
  /** the account's Library row for this url, or null (one read per url — findByUrls, when given, is used instead) */
  findByUrl?(url: string): Promise<WardrobeItem | null>;
  /** RD1c: the account's Library rows for these urls in ONE read (url → its oldest row) */
  findByUrls?(urls: readonly string[]): Promise<ReadonlyMap<string, WardrobeItem>>;
  /** the picture's size read from the file (null when it gives none) — RD1c: the SOURCE's url (the copy is its bytes) */
  size(url: string): Promise<{ width: number | null; height: number | null }>;
  /** a new row: kind outfit, folder FROM_OUTPUTS_FOLDER, last there (insertMany, when given, is used instead) */
  insert?(row: { url: string; width: number | null; height: number | null }): Promise<WardrobeItem>;
  /** RD1c: the new rows in ONE insert, last there in their order → the rows in that order. RD1p: conflict-safe — a row
   *  another save made meanwhile (the unique (user_id, url) index) is answered from the database with `already: true` */
  insertMany?(rows: readonly { url: string; width: number | null; height: number | null }[]): Promise<(WardrobeItem & { already?: boolean })[]>;
  /** link the pictures to her at `path` (a link already there moves) → their links, or notFound */
  link(itemIds: readonly string[], characterId: string, path: string): Promise<{ items: WardrobeItemLinks[] } | { notFound: string }>;
  /** RD1: the Studio stamps (params.studio, as stored) of the runs these outputs were made by — one per run found */
  stampsOf?(urls: readonly string[]): Promise<unknown[]>;
  /** RD1: the account's Library pictures with these urls (id and url) */
  itemsOfUrls?(urls: readonly string[]): Promise<{ id: string; url: string }[]>;
  /** RD1: these pictures' links as they stand (item id → { character, path }[]) */
  linksOf?(itemIds: readonly string[]): Promise<ReadonlyMap<string, readonly { character: string; path: string }[]>>;
  /** RD1l: each output's run stamp (params.studio as stored — its own, else its batch parent's), output url → stamp; when
   *  given it is read INSTEAD of stampsOf (the same reads, kept per output) */
  stampsByOutput?(urls: readonly string[]): Promise<ReadonlyMap<string, unknown>>;
  /** RD1l / RD1p: made_from written on the filed copies — every raw of each, '{}' = none (only where not checked yet;
   *  nothing while the columns are missing). `ctx` = the filed copies and the raws (their urls) — the route adds the new
   *  pairs to its cached index with them */
  madeFrom?(rows: readonly { id: string; madeFrom: readonly string[] }[], ctx: { copies: readonly WardrobeItem[]; raws: readonly { id: string; url: string }[] }): Promise<void>;
};

/** the engines whose tries never offer Save to Library (StudioPlay isOutfitTry) — studio/characterSwap.ts CAROUSEL_ENGINE,
 *  characterSwap/video.ts CHARACTER_SWAP_VIDEO (their ids here: those files pull the whole engine in) */
const NOT_EXTRACTION_ENGINES: ReadonlySet<string> = new Set(["custom:carousel", "custom:character-swap-video"]);

/** RD1: one raw photo moved to her Raw's Done folder — the picture and the path it had (Undo puts it back there).
 *  RD1k: `character` = whose Done it moved to (the global rule moves it for every model holding it in Raw). */
export type RawDoneMove = { id: string; from: string; character?: string };

/** RD1l / RD1p: Save to Library's made_from for each filed copy — EVERY extraction picture of its output's run stamp
 *  (extractionRefsOf) that is one of the account's Library pictures (`items`, by url — every row at that url), never the
 *  copy itself; '{}' when the stamp is no extraction or none is a Library picture. SP-W5 1c (2026-12-12): '{}' too for a
 *  copy whose output the stamp read answered WITHOUT a stamp (no generation, run or stamp found — `stampOfOutput` lacks
 *  it): the derived chain reads the same way (output → its generation's run → its stamp, else its parent's) and finds none
 *  for it either, while an unchecked copy makes every outfit index build scan all the account's generations (All outfits
 *  0.74 → 1.4 s in walk 5). A read that FAILED writes nothing (the caller passes no map), so that copy stays unchecked
 *  for the derived chain. The same rule as the derived chain (wardrobeExtractedFrom.ts buildOutfitIndex), so stored and
 *  derived give the same answer. Each copy once. Pure. */
export function madeFromOf(
  filed: readonly { copyId: string; output: string }[],
  stampOfOutput: ReadonlyMap<string, unknown>,
  items: readonly { id: string; url: string }[],
): { id: string; madeFrom: string[] }[] {
  const byUrl = new Map<string, string[]>();
  for (const it of items) {
    const xs = byUrl.get(it.url) ?? [];
    if (!xs.includes(it.id.toLowerCase())) xs.push(it.id.toLowerCase());
    byUrl.set(it.url, xs);
  }
  const out: { id: string; madeFrom: string[] }[] = [];
  const done = new Set<string>();
  for (const f of filed) {
    const id = f.copyId.toLowerCase();
    if (done.has(id)) continue;
    done.add(id);
    const raws: string[] = [];
    if (stampOfOutput.has(f.output)) for (const u of extractionRefsOf([stampOfOutput.get(f.output)])) for (const r of byUrl.get(u) ?? []) if (r !== id && !raws.includes(r)) raws.push(r);
    out.push({ id, madeFrom: raws });
  }
  return out;
}

/** RD1: the reference pictures of the OUTFIT EXTRACTION tries among these run stamps (params.studio as stored): a plain
 *  picture try, as the Studio offers Save to Library on (no tool / step page, no Carousel, no Character swap video), that
 *  reads back (readStudioStamp) and whose prompt or template's name extracts an outfit (isOutfitExtraction — the name
 *  stamped with the try: its template, else the one it was based on); its pictures that are pictures (no video).
 *  Deduped in order. Any other try gives nothing. Pure. */
export function extractionRefsOf(stamps: readonly unknown[]): string[] {
  const out: string[] = [];
  for (const raw of stamps) {
    if (isObj(raw) && typeof raw.page === "string" && raw.page) continue;
    const st = readStudioStamp(raw);
    if (!st || NOT_EXTRACTION_ENGINES.has(st.model) || !isOutfitExtraction(st.prompt, st.template?.name ?? st.basedOn?.name ?? null)) continue;
    for (const p of st.pictures) if (p.kind === "image" && !out.includes(p.url)) out.push(p.url);
  }
  return out;
}

/** RD1: which pictures move to Done — each of `items` (the account's, found by the refs' urls) linked to `characterId`
 *  at Raw or a folder under it, not Done already (isRawTodoPath); `skip` = the pictures just filed (never moved). One
 *  move per picture, in the items' order. Pure. */
export function rawDoneMovesOf(
  items: readonly { id: string }[],
  links: ReadonlyMap<string, readonly { character: string; path: string }[]>,
  characterId: string,
  skip: ReadonlySet<string> = new Set(),
): RawDoneMove[] {
  const her = characterId.toLowerCase();
  const out: RawDoneMove[] = [];
  for (const it of items) {
    const id = it.id.toLowerCase();
    if (skip.has(id) || out.some((m) => m.id === id)) continue;
    const at = (links.get(id) ?? links.get(it.id) ?? []).find((l) => l.character.toLowerCase() === her)?.path;
    if (at && isRawTodoPath(at)) out.push({ id, from: at });
  }
  return out;
}

/** RD1k (2026-12-06, Adam — the global rule): a raw whose outfit is extracted moves to Done for EVERY model that holds it
 *  in Raw (or a folder under it, not Done), not only the one saved to. One move per (picture, model), in the items' order,
 *  each with the model. `skip` = the pictures just filed. Pure. */
export function rawDoneMovesEveryOf(
  items: readonly { id: string }[],
  links: ReadonlyMap<string, readonly { character: string; path: string }[]>,
  skip: ReadonlySet<string> = new Set(),
): Required<RawDoneMove>[] {
  const out: Required<RawDoneMove>[] = [];
  for (const it of items) {
    const id = it.id.toLowerCase();
    if (skip.has(id)) continue;
    for (const l of links.get(id) ?? links.get(it.id) ?? []) {
      const c = l.character.toLowerCase();
      if (isRawTodoPath(l.path) && !out.some((m) => m.id === id && m.character === c)) out.push({ id, from: l.path, character: c });
    }
  }
  return out;
}

export type FromOutputsDone = {
  /** one per url asked, in its order, with its links */
  items: (WardrobeItem & { characters: string[]; paths: Record<string, string> })[];
  /** pictures copied now / already in the Library (their row answered again) */
  copied: number;
  already: number;
  /** RD2a: null = filed with no link (FromOutputsBody.characterId null) */
  character: { id: string; name: string } | null;
  path: string;
  /** RD1: the raw photos the extraction was made from, moved to her Raw's Done folder (none → []) */
  rawDone: { moved: RawDoneMove[] };
};

/** a pool: `fn` on each, ≤ n at once, the answers in order */
async function pool<T, R>(xs: readonly T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(xs.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, xs.length) }, async () => {
      for (;;) {
        const i = next++;
        if (i >= xs.length) return;
        out[i] = await fn(xs[i]);
      }
    }),
  );
  return out;
}

/** RD1c: a read started early, its failure kept for later (no unhandled rejection while an earlier check refuses) */
type Settled<T> = Promise<{ v: T } | { e: unknown }>;
const settle = <T,>(p: Promise<T>): Settled<T> => p.then((v) => ({ v }), (e: unknown) => ({ e }));
async function take<T>(s: Settled<T>): Promise<T> {
  const r = await s;
  if ("e" in r) throw r.e;
  return r.v;
}

/** File these outputs into the Library at her `path` (see the header). Every check runs BEFORE anything is written: the
 *  character the account's, every url one of its own generation pictures, every source still on storage. → the items, or
 *  the refusal. A storage or database failure throws (the route's 500 / 503).
 *  RD1c (2026-12-06, Adam: the save was ≈ 10 s): the READS run at once — the character, the ownership read, the rows
 *  already filed, both HEADs of each picture and RD1's raw → Done reads — and only then, the checks passed, the writes:
 *  the copies with the size reads, ONE insert (insertMany), the link, the Done link. */
export async function fileOutputsToLibrary(deps: FromOutputsDeps, accountId: string, ownerIds: readonly string[], body: FromOutputsBody): Promise<FromOutputsDone | Refusal> {
  // RD2a: no character asked → nothing to read, no link written
  const unlinked = body.characterId === null;
  const charRead = settle(body.characterId === null ? Promise.resolve(null) : deps.character(body.characterId));
  const pics: { url: string; key: string; ext: string; type: string; dstKey: string; dstUrl: string }[] = [];
  for (const url of body.urls) {
    const p = ownPictureOf(url, ownerIds);
    if ("error" in p) return unlinked || (await take(charRead)) ? p : { error: FROM_OUTPUTS_ERR.character, status: 404 };
    const dstKey = outfitCopyKey(accountId, p.key, p.ext);
    pics.push({ url, ...p, dstKey, dstUrl: `${storageBase()}/${dstKey}` });
  }
  // the reads, all at once (nothing is written before the checks below)
  const ownRead = settle(deps.ownOutputs(body.urls));
  const dstUrls = [...new Set(pics.map((p) => p.dstUrl))];
  const hadRead = settle(findAll(deps, dstUrls));
  const headsRead = settle(pool(pics, PARALLEL, (p) => Promise.all([deps.head(p.dstKey), deps.head(p.key)])));
  const rawRead = rawDoneCandidates(deps, body.urls);

  const character = await take(charRead);
  if (!character && !unlinked) return { error: FROM_OUTPUTS_ERR.character, status: 404 };
  const own = await take(ownRead);
  if (body.urls.some((u) => !own.has(u))) return { error: FROM_OUTPUTS_ERR.notYours, status: 404 };
  const had = await take(hadRead);
  const heads = await take(headsRead);

  // what each picture needs: its row already (answered again), else a row — after a copy unless the copy is there
  const firstOf = new Map<string, number>();
  const plan = pics.map((p, i) => {
    const first = firstOf.get(p.dstKey);
    if (first !== undefined) return { p, row: null, dup: first, copy: false, ifMatch: null as string | null };
    firstOf.set(p.dstKey, i);
    const row = had.get(p.dstUrl) ?? null;
    const [dst, src] = heads[i];
    return { p, row, dup: -1, copy: !row && !dst, ifMatch: src?.etag ?? null, gone: !row && !dst && !src };
  });
  if (plan.some((x) => "gone" in x && x.gone)) return { error: FROM_OUTPUTS_ERR.gone, status: 404 };

  // the writes: the copies (the size read from the source beside each — the copy is the same bytes), then ONE insert
  const fresh = plan.filter((x) => x.dup < 0 && !x.row);
  const sizes = await pool(fresh, PARALLEL, async (x) => {
    const [px] = await Promise.all([deps.size(x.p.url), x.copy ? deps.copy(x.p.key, x.p.dstKey, { contentType: x.p.type, ifMatch: x.ifMatch }) : null]);
    return px;
  });
  const inserted = await insertAll(deps, fresh.map((x, i) => ({ url: x.p.dstUrl, width: sizes[i].width, height: sizes[i].height })));
  const byKey = new Map<string, WardrobeItem>();
  fresh.forEach((x, i) => {
    // RD1p: a row another save made meanwhile comes back as it is in the database (never its `already` flag)
    const { already: _late, ...row } = inserted[i];
    void _late;
    byKey.set(x.p.dstKey, row);
  });
  for (const x of plan) if (x.row) byKey.set(x.p.dstKey, x.row);
  const filed = pics.map((p) => byKey.get(p.dstKey) as WardrobeItem);
  // RD1p: a concurrent save of the same output filed it first → counted "already" here
  const copied = inserted.filter((r) => !r.already).length;
  const already = pics.length - copied;

  const ids = [...new Set(filed.map((it) => it.id))];
  const linked = character ? await deps.link(ids, character.id, body.path) : { items: [] as WardrobeItemLinks[] };
  if ("notFound" in linked) return { error: linked.notFound, status: 404 };
  const links = new Map(linked.items.map((l) => [l.id.toLowerCase(), l]));
  const found = await rawRead;
  const moved = await moveRawsToDone(deps, found, new Set(ids.map((x) => x.toLowerCase())));
  // RD1l / RD1p: the stored link — each copy's made_from = EVERY raw its output was extracted from (never throws: a warning)
  if (deps.madeFrom && found?.byOutput) {
    const rows = madeFromOf(pics.map((p, i) => ({ copyId: filed[i].id, output: p.url })), found.byOutput, found.items);
    if (rows.length) await deps.madeFrom(rows, { copies: filed, raws: found.items }).catch((e: unknown) => console.warn("[from-outputs] made_from skipped:", e instanceof Error ? e.message : String(e)));
  }
  return {
    items: filed.map((it) => {
      const l = links.get(it.id.toLowerCase());
      return { ...it, characters: l?.characters ?? (character ? [character.id] : []), paths: l?.paths ?? (character ? { [character.id]: body.path } : {}) };
    }),
    copied,
    already,
    character,
    path: body.path,
    rawDone: { moved },
  };
}

/** the account's rows for these urls (url → row): one read (findByUrls), else one read per url (findByUrl) */
async function findAll(deps: FromOutputsDeps, urls: readonly string[]): Promise<ReadonlyMap<string, WardrobeItem>> {
  if (deps.findByUrls) return deps.findByUrls(urls);
  const out = new Map<string, WardrobeItem>();
  const found = await pool(urls, PARALLEL, (u) => (deps.findByUrl ? deps.findByUrl(u) : Promise.resolve(null)));
  urls.forEach((u, i) => found[i] && out.set(u, found[i]));
  return out;
}

/** the new rows, in order: one insert (insertMany, from the next sort), else one insert each (insert) */
async function insertAll(deps: FromOutputsDeps, rows: { url: string; width: number | null; height: number | null }[]): Promise<(WardrobeItem & { already?: boolean })[]> {
  if (!rows.length) return [];
  if (deps.insertMany) return deps.insertMany(rows);
  if (!deps.insert) throw new Error("from-outputs: no insert");
  const out: WardrobeItem[] = [];
  for (const r of rows) out.push(await deps.insert(r));
  return out;
}

/** RD1: the raw photos the outputs' extraction tries were made from, with their links as they stand — READ ONLY, started
 *  with the save's own reads (RD1c). Never throws: a failure → null (one warning, nothing moved). */
async function rawDoneCandidates(
  deps: FromOutputsDeps,
  urls: readonly string[],
): Promise<{ items: { id: string; url: string }[]; links: ReadonlyMap<string, readonly { character: string; path: string }[]>; byOutput?: ReadonlyMap<string, unknown> } | null> {
  if (!(deps.stampsOf || deps.stampsByOutput) || !deps.itemsOfUrls || !deps.linksOf) return null;
  try {
    const byOutput = deps.stampsByOutput ? await deps.stampsByOutput(urls) : undefined;
    const refs = extractionRefsOf(byOutput ? [...byOutput.values()] : await deps.stampsOf!(urls));
    // RD1p: no extraction / no raw in the Library → still answered (made_from '{}' for the copies whose stamp was read)
    const items = refs.length ? await deps.itemsOfUrls(refs) : [];
    return { items, links: items.length ? await deps.linksOf(items.map((it) => it.id)) : new Map(), byOutput };
  } catch (e) {
    console.warn("[from-outputs] raw → done skipped:", e instanceof Error ? e.message : String(e));
    return null;
  }
}

/** RD1: after the save — the extraction's raw photos → Done. RD1k: for EVERY model that holds one in Raw (rawDoneMovesEveryOf;
 *  one link write per model). Never throws: a failure moves nothing for that model (one warning). */
async function moveRawsToDone(
  deps: FromOutputsDeps,
  found: Awaited<ReturnType<typeof rawDoneCandidates>>,
  filed: ReadonlySet<string>,
): Promise<RawDoneMove[]> {
  if (!found) return [];
  const moves = rawDoneMovesEveryOf(found.items, found.links, filed);
  const out: RawDoneMove[] = [];
  for (const c of [...new Set(moves.map((m) => m.character))]) {
    const hers = moves.filter((m) => m.character === c);
    try {
      const done = await deps.link(hers.map((m) => m.id), c, RAW_DONE_PATH);
      if ("notFound" in done) continue;
      // only the ones that now sit in Done
      const now = new Map(done.items.map((l) => [l.id.toLowerCase(), Object.entries(l.paths ?? {}).find(([k]) => k.toLowerCase() === c)?.[1]]));
      out.push(...hers.filter((m) => now.get(m.id) === RAW_DONE_PATH));
    } catch (e) {
      console.warn("[from-outputs] raw → done skipped:", e instanceof Error ? e.message : String(e));
    }
  }
  return out;
}
