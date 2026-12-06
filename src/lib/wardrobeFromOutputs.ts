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

import { createHash } from "node:crypto";
import { storageBase } from "@/lib/brand";
import { mediaFamilyOf, typeOfExt } from "@/lib/mediaTypes";
import { OWN_STORAGE_ROOTS, storageKeySegments } from "@/lib/storagePath";
import { LIBRARY_TOP, linkRootOf, normalizeLinkPath, type WardrobeItem, type WardrobeItemLinks } from "@/lib/wardrobe";

/** at most this many outputs in one call */
export const FROM_OUTPUTS_MAX = 50;
/** the folder the copies are recorded in (the Library's uploads into a character's folder: kind outfit, "outfits") */
export const FROM_OUTPUTS_FOLDER = LIBRARY_TOP.outfit;
/** copies at once */
const PARALLEL = 4;

export const FROM_OUTPUTS_ERR = {
  badBody: `The request needs { urls: [1–${FROM_OUTPUTS_MAX} file URLs], character_id, path? }.`,
  badPath: "path must be clean, or a folder under it (\"clean/gym girl\").",
  character: "character not found",
  notYours: "That picture is not one of your generations.",
  notPicture: "Only pictures go to the Library.",
  gone: "Its file is no longer on our storage.",
} as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export type FromOutputsBody = { urls: string[]; characterId: string; path: string };
export type Refusal = { error: string; status: 400 | 404 };

/** POST /api/wardrobe/from-outputs' body → the request (urls deduped in order; the character id lowercased; the path in
 *  its stored form, "clean" when absent), or the refusal: 400 a body that is not one / a path outside her Clean; 404 a
 *  character id that is not a UUID. Pure. */
export function readFromOutputsBody(raw: unknown): { ok: FromOutputsBody } | Refusal {
  if (!isObj(raw)) return { error: FROM_OUTPUTS_ERR.badBody, status: 400 };
  const urls = raw.urls;
  if (!Array.isArray(urls) || !urls.length || urls.length > FROM_OUTPUTS_MAX || !urls.every((u) => typeof u === "string" && u.length <= 2048 && /^https:\/\/\S+$/.test(u)))
    return { error: FROM_OUTPUTS_ERR.badBody, status: 400 };
  const path = raw.path === undefined || raw.path === null ? "clean" : normalizeLinkPath(raw.path);
  if (!path || linkRootOf(path) !== "clean") return { error: FROM_OUTPUTS_ERR.badPath, status: 400 };
  const c = raw.character_id;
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
  /** the account's Library row for this url, or null */
  findByUrl(url: string): Promise<WardrobeItem | null>;
  /** the picture's size read from the file (null when it gives none) */
  size(url: string): Promise<{ width: number | null; height: number | null }>;
  /** a new row: kind outfit, folder FROM_OUTPUTS_FOLDER, last there */
  insert(row: { url: string; width: number | null; height: number | null }): Promise<WardrobeItem>;
  /** link the pictures to her at `path` (a link already there moves) → their links, or notFound */
  link(itemIds: readonly string[], characterId: string, path: string): Promise<{ items: WardrobeItemLinks[] } | { notFound: string }>;
};

export type FromOutputsDone = {
  /** one per url asked, in its order, with its links */
  items: (WardrobeItem & { characters: string[]; paths: Record<string, string> })[];
  /** pictures copied now / already in the Library (their row answered again) */
  copied: number;
  already: number;
  character: { id: string; name: string };
  path: string;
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

class Refused extends Error {
  constructor(readonly refusal: Refusal) {
    super(refusal.error);
  }
}

/** File these outputs into the Library at her `path` (see the header). Every check runs BEFORE anything is written: the
 *  character the account's, every url one of its own generation pictures. → the items, or the refusal. A storage or
 *  database failure throws (the route's 500 / 503). */
export async function fileOutputsToLibrary(deps: FromOutputsDeps, accountId: string, ownerIds: readonly string[], body: FromOutputsBody): Promise<FromOutputsDone | Refusal> {
  const character = await deps.character(body.characterId);
  if (!character) return { error: FROM_OUTPUTS_ERR.character, status: 404 };
  const pics: { url: string; key: string; ext: string; type: string }[] = [];
  for (const url of body.urls) {
    const p = ownPictureOf(url, ownerIds);
    if ("error" in p) return p;
    pics.push({ url, ...p });
  }
  const own = await deps.ownOutputs(body.urls);
  if (body.urls.some((u) => !own.has(u))) return { error: FROM_OUTPUTS_ERR.notYours, status: 404 };

  let copied = 0;
  let already = 0;
  let filed: WardrobeItem[];
  try {
    filed = await pool(pics, PARALLEL, async (p) => {
      const dstKey = outfitCopyKey(accountId, p.key, p.ext);
      const dstUrl = `${storageBase()}/${dstKey}`;
      const had = await deps.findByUrl(dstUrl);
      if (had) {
        already++;
        return had;
      }
      if (!(await deps.head(dstKey))) {
        const src = await deps.head(p.key);
        if (!src) throw new Refused({ error: FROM_OUTPUTS_ERR.gone, status: 404 });
        await deps.copy(p.key, dstKey, { contentType: p.type, ifMatch: src.etag });
      }
      const px = await deps.size(dstUrl);
      const item = await deps.insert({ url: dstUrl, width: px.width, height: px.height });
      copied++;
      return item;
    });
  } catch (e) {
    if (e instanceof Refused) return e.refusal;
    throw e;
  }
  const ids = [...new Set(filed.map((it) => it.id))];
  const linked = await deps.link(ids, character.id, body.path);
  if ("notFound" in linked) return { error: linked.notFound, status: 404 };
  const links = new Map(linked.items.map((l) => [l.id.toLowerCase(), l]));
  return {
    items: filed.map((it) => {
      const l = links.get(it.id.toLowerCase());
      return { ...it, characters: l?.characters ?? [character.id], paths: l?.paths ?? { [character.id]: body.path } };
    }),
    copied,
    already,
    character,
    path: body.path,
  };
}
