// CA2 (2026-12-14) — "From Content Tracker", the server side. SERVER-ONLY. The CRM is called AS THE PERSON (their own
// Trend Hub connection — withHubToken; their Content Tracker rights decide which photos they may download):
//   addCtPhotos(deps, who, b)   ids → the originals' links → each file read HERE, checked and stored byte for byte in her
//                                folder, then recorded as a candid photo. One photo's failure is its own.
// A link is a signed address of the original (15 minutes): opened at once, only on CT_FILES_HOST, never stored, logged or
// sent to the browser. The doors are an interface (CtPhotosDeps) so scripts/candid-ct-golden.mts runs every rule on fakes.

import type { SupabaseClient } from "@supabase/supabase-js";
import { CANDID_ROLE } from "@/lib/characters";
import { addCharacterAsset, characterFolderUrlError, putIntoHerFolder } from "@/lib/charactersServer";
import { parallel } from "@/lib/parallel";
import { sniffPicture } from "@/lib/picturePreflight";
import { checkLibraryPicture } from "@/lib/wardrobeServer";
import { HubNotConnected, withHubToken, type HubAnswer } from "@/lib/trending/hubConnections";
import { HubUnavailable, hubOrigin } from "@/lib/trending/hubOauth";
import { noConnection } from "@/lib/trending/hub";
import {
  CT_PHOTO_BAD_LINK,
  CT_PHOTO_GONE,
  CT_PHOTO_UNREAD,
  ctPhotoFilesOf,
  ctPhotoTooBig,
  ctPhotosCodeOf,
  type CtPhotoAdded,
  type CtPhotoFile,
  type CtPhotosCode,
} from "@/lib/ctExport/photos";
import { dbCt, type CtCharacter } from "@/lib/ctExport/server";

export const CT_PHOTOS_PATH = "/api/trends/ct-photos";
/** the one host an original's link may name (the agency's storage) */
export const CT_FILES_HOST = "ascensus-storage.adam-mgmt-pro.workers.dev";
export const CT_PHOTO_MAX_BYTES = 25 * 1024 * 1024;
const CRM_TIMEOUT_MS = 60_000;
const FILE_TIMEOUT_MS = 20_000;
/** files read and stored at the same moment */
const LANES = 4;

/** whose call it is: the account (the data), its owner ids (the folder rule), the person (the connection), who adds */
export type CtPhotosWho = { accountId: string; ownerIds: readonly string[]; personId: string; addedBy: string | null };
export type CtPhotosDeps = {
  /** one call to the CRM as the person */
  crm: (personId: string, body: Record<string, unknown>) => Promise<HubAnswer>;
  /** the account's character, or null */
  character: (accountId: string, id: string) => Promise<CtCharacter | null>;
  /** the original's bytes from its link */
  file: (url: string) => Promise<{ bytes: Buffer } | { error: string }>;
  /** the bytes into her folder → their address */
  store: (accountId: string, characterId: string, ctId: string, bytes: Buffer) => Promise<{ url: string } | { error: string }>;
  /** the candid photo recorded → null, or why not */
  record: (who: CtPhotosWho, a: { characterId: string; url: string; name: string; width: number; height: number }) => Promise<string | null>;
};
export type CtPhotosRefusal = { ok: false; status: number; code: CtPhotosCode } | { ok: false; status: 404; code: "no_character" };
const refused = (a: HubAnswer): CtPhotosRefusal => {
  const code = ctPhotosCodeOf(a.status, a.data);
  return { ok: false, status: a.status === 428 || a.status === 403 ? a.status : 502, code };
};
const ok2xx = (a: HubAnswer): boolean => a.status >= 200 && a.status < 300;

export async function addCtPhotos(d: CtPhotosDeps, who: CtPhotosWho, b: { characterId: string; ids: string[] }): Promise<{ ok: true; results: CtPhotoAdded[] } | CtPhotosRefusal> {
  if (!(await d.character(who.accountId, b.characterId))) return { ok: false, status: 404, code: "no_character" };
  const a = await d.crm(who.personId, { action: "files", ids: b.ids });
  const files = ok2xx(a) ? ctPhotoFilesOf(a.data) : null;
  if (!files) return refused(ok2xx(a) ? { status: 502, data: null } : a);
  type Stored = { url: string; name: string; width: number; height: number };
  const got: (Stored | { error: string })[] = b.ids.map(() => ({ error: CT_PHOTO_GONE }));
  await parallel(b.ids, LANES, async (id, i) => {
    const f = files.get(id);
    if (f) got[i] = await bringIn(d, who.accountId, b.characterId, f).catch((e) => ({ error: wordsOf(e, f.url) }));
  });
  // recorded one after the other: her list keeps the order they were picked in
  const results: CtPhotoAdded[] = [];
  for (const [i, id] of b.ids.entries()) {
    const g = got[i];
    const error = "error" in g ? g.error : await d.record(who, { characterId: b.characterId, ...g }).catch((e) => wordsOf(e));
    results.push(error === null ? { id, ok: true } : { id, ok: false, error });
  }
  return { ok: true, results };
}

/** one photo: its original read, the candid photos' own check on its bytes (JPEG / PNG / WebP ≥ 240 × 240), then stored */
async function bringIn(d: CtPhotosDeps, accountId: string, characterId: string, f: CtPhotoFile) {
  const file = await d.file(f.url);
  if ("error" in file) return file;
  const pic = await checkLibraryPicture(f.name, async () => sniffPicture(file.bytes));
  if (!pic.ok) return { error: pic.error };
  const stored = await d.store(accountId, characterId, f.id, file.bytes);
  return "error" in stored ? stored : { url: stored.url, name: f.name.slice(0, 200), width: pic.width, height: pic.height };
}

/** a thrown failure in words, the signed link never in them */
const wordsOf = (e: unknown, link?: string): string => {
  const m = e instanceof Error ? e.message : "";
  return m && !(link && m.includes(link)) ? m.slice(0, 300) : CT_PHOTO_UNREAD;
};

/** an original's link is ours to open: https, exactly the agency's storage host, no port, no credentials. Pure. */
export function isCtFileUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && u.host === CT_FILES_HOST && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** the link's bytes, whole (≤ `max`; never a redirect followed) — or why not in words */
export async function readCtFile(url: string, doFetch: typeof fetch = fetch, max: number = CT_PHOTO_MAX_BYTES): Promise<{ bytes: Buffer } | { error: string }> {
  if (!isCtFileUrl(url)) return { error: CT_PHOTO_BAD_LINK };
  try {
    const res = await doFetch(url, { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(FILE_TIMEOUT_MS) });
    const reader = res.status === 200 ? res.body?.getReader() : undefined;
    if (!reader) {
      await res.body?.cancel().catch(() => {});
      return { error: CT_PHOTO_UNREAD };
    }
    const said = res.headers.get("content-length");
    const chunks: Uint8Array[] = [];
    let size = 0;
    let tooBig = Number(said ?? 0) > max;
    while (!tooBig) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.byteLength;
      tooBig = size > max;
    }
    if (tooBig) {
      await reader.cancel().catch(() => {});
      return { error: ctPhotoTooBig(max) };
    }
    return size ? { bytes: Buffer.concat(chunks, size) } : { error: CT_PHOTO_UNREAD };
  } catch {
    return { error: CT_PHOTO_UNREAD }; // a timeout or a cut connection: nothing of a half file is kept
  }
}

// ── the real doors ──
/** one HTTP call to the CRM with the person's bearer (redirects are not followed: a bearer never travels to another host) */
export async function ctPhotosCall(origin: string, access: string, body: Record<string, unknown>, doFetch: typeof fetch = fetch): Promise<HubAnswer> {
  try {
    const res = await doFetch(`${origin}${CT_PHOTOS_PATH}`, {
      method: "POST",
      cache: "no-store",
      redirect: "manual",
      headers: { Authorization: `Bearer ${access}`, Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(CRM_TIMEOUT_MS),
    });
    return { status: res.status, data: await res.json().catch(() => null) };
  } catch {
    return { status: 0, data: null };
  }
}

export function ctPhotosDeps(admin: SupabaseClient): CtPhotosDeps {
  return {
    async crm(personId, body) {
      const origin = hubOrigin();
      try {
        const a = await withHubToken(admin, personId, (access) => ctPhotosCall(origin ?? "", access, body));
        if (!ok2xx(a)) console.warn(`ct-photos: the CRM answered HTTP ${a.status}`);
        return a;
      } catch (e) {
        if (e instanceof HubNotConnected) return noConnection();
        if (e instanceof HubUnavailable) return { status: e.status, data: null };
        throw e;
      }
    },
    character: async (accountId, id) => (await dbCt(admin).characters(accountId)).find((c) => c.id === id) ?? null,
    file: (url) => readCtFile(url),
    store: putIntoHerFolder,
    async record(who, a) {
      const out = await addCharacterAsset(
        admin,
        who.accountId,
        { characterId: a.characterId, role: CANDID_ROLE, url: a.url, name: a.name, width: a.width, height: a.height, makeDefault: false, addedBy: who.addedBy },
        characterFolderUrlError(who.ownerIds, a.characterId),
      );
      return out.ok ? null : out.error;
    },
  };
}
