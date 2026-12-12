import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { isOwnStorageUrl } from "@/lib/media";
import { isUnderStoragePrefix } from "@/lib/storagePath";
import { WARDROBE_FOLDER_ERROR, isCharacterPath, isWardrobeKind, normalizeFolder, normalizeLinkPath } from "@/lib/wardrobe";
import { actorOf } from "@/lib/team";
import {
  WARDROBE_BAD_KIND,
  WARDROBE_BAD_NAME,
  WARDROBE_BAD_SORT,
  WARDROBE_COLS,
  deleteWardrobeItem,
  listWardrobeForUser,
  nextWardrobeSort,
  readRenameFolder,
  readWardrobeFolder,
  readWardrobeId,
  readWardrobeName,
  readWardrobeSort,
  renameWardrobeFolder,
  createWardrobeFolder,
  deleteWardrobeFolder,
  listWardrobeFolders,
  updateWardrobeItem,
  wardrobeDbError,
  wardrobePrefix, checkLibraryPicture, findWardrobeItemByUrl, readUploaders, referencePictureSize, toWardrobeItem, LIBRARY_TIMING_PARTS } from "@/lib/wardrobeServer";
import { mediaFamilyOf, typeOfExt } from "@/lib/mediaTypes";
import { CHARACTER_NOT_FOUND, LINK_BAD_PATH, createCharacterFolder, deleteCharacterFolder, linkedList, linkedOf, readListLinks } from "@/lib/wardrobeLinks";
import { withTrashReceipt } from "@/lib/trash/receipt";
import { timedPart, timingOf, type Timings } from "@/lib/serverTiming";
import { settled, valueOf } from "@/lib/settled";

// The wardrobe library: the account-wide outfits, backgrounds and misc references, in folders. The file itself is
// already on R2 — the browser uploads it with uploadFile(file, { scope: wardrobeScope(kind) }), which files it under
// wardrobe/{user}/{outfit|background|misc}/ — and this route records it. Folders exist only here (the folder column:
// "" = the top, else a path like "anna/dresses"); moving a picture is a row update, R2 files never move.
//   GET    ?kind=outfit|background|misc (absent = all)    → { items: WardrobeItem[] }
//   GET    ?library=1                                     → { items, folders } (every picture + the folders that
//                                                                       exist without pictures)
//          every GET's items carry `characters` — the ids of the account's characters each picture is
//          linked to (one read of wardrobe_character_items, src/lib/wardrobeLinks.ts; [] for all while the table is
//          missing). `&character=<id>` (either form) → that character's folder only: her linked pictures + her ★ default
//          outfit; a character that is not the account's → 404 {error:"character not found"}. Links are written by
//          POST /api/wardrobe/links.
//          The items carry `paths` too (character id → the folder of hers the link sits in: "raw", "clean",
//          "clean/gym girl"); `&character=<id>&path=<p>` → her folder at that path and under it ("clean" = Clean and
//          every folder under it; her ★ default without a link counts at "clean"); a path that is not one → 400.
//          ?library=1: the items carry `uploaded_by` (the person — "Added by"; null = not known) and the folders include
//          her folders' rows ("character:<id>/raw|clean/<name>"). See docs/LIBRARY.md.
//   POST   { createFolder: { path } }                     → { folder }  a folder that holds nothing yet
//                                                                       (wardrobe_folders; kept when it exists)
//          a character's folder "character:<id>/raw|clean/<name>" (her Raw / Clean and one or more names) — the character
//          must be the account's (404 "character not found"); Raw / Clean themselves, or another "character:" path → 400
//   POST   { kind, folder?, url, name?, width?, height? } → { item }   last in its folder (sort = max + 1);
//          url must be ours (isOwnStorageUrl) AND under ${R2_PUBLIC}/wardrobe/{user}/ — or under
//          ${R2_PUBLIC}/uploads/{user}/: a picture added as an input anywhere (uploadClient files it into
//          props/references; the row keeps the uploads/ URL — the file never moves or is copied). A url the
//          account already has a row for → THAT row (200, { item }; nothing written, the file not read again).
//          A reference (uploads/) skips the pre-flight's size / format refusals: only a picture by its key's extension
//          (the presign names the key after the type); its size is read from the file when it gives one, else the
//          body's width / height. wardrobe/ keeps the pre-flight.
//   PATCH  { id, folder?, sort?, name? }                  → { item }   a new folder without a sort puts it
//                                                                       last there; name null clears it
//   PATCH  { renameFolder: { kind, from, to } }           → { moved }  the pictures in `from` and under it
//                                                                       move to `to` (subfolders follow);
//                                                                       `to` may not be inside `from`
//   DELETE { id }                                         → { ok: true } the row only — the R2 file stays
//          (old batches and videos point at it); a character whose default outfit it was has none
//          afterwards (characters.default_outfit_id … on delete set null)
//   DELETE { folder }                                     → { ok: true, removed } an EMPTY folder — the
//          wardrobe_folders rows for the path and every path under it (rows only; 0 = a folder that only existed as its
//          pictures' paths). 400 {error:"That folder cannot be deleted."} for the top, a kind's top word (outfits ·
//          backgrounds · props) or a character's folder ("character:<id>"); 409 {error:"The folder is not empty — move or
//          remove its pictures first."} while a picture sits in it or under it — nothing changes (deleteWardrobeFolder)
//          a character's folder ("character:<id>/clean/<name>") → deleteCharacterFolder: 409 while a LINK of hers sits at
//          that path or under it; her row, Raw and Clean → 400 "That folder cannot be deleted."; another account's → 404
// Service role, always scoped by user_id (wardrobe_items has only a select-own RLS policy). The PATCH / DELETE cores and
// the body readers live in src/lib/wardrobeServer.ts (the MCP manage tools run the same code); this route keeps the
// HTTP answers.
// 401 not signed in · 404 {error:"wardrobe item not found"} for any id that is not one of the
// user's items · 400 with a plain message · 500 {error:"run supabase/phase-ad-wardrobe.sql"} while
// the table is missing · 500 {error:"run supabase/phase-aj-wardrobe-misc.sql"} for a 'misc' row
// while the kind check still takes only outfit / background.
// Server-Timing on ?library=1 (SP-W5 9, 2026-12-12, measure only): gate, items, folders, uploaders, reads, links, json
// (ms) + bytes and n (the body's size and its items, in the dur field) — LIBRARY_TIMING_PARTS (lib/wardrobeServer.ts).

const NOT_FOUND = { error: "wardrobe item not found" };
const NO_BODY = "The request has no picture.";
const BAD_URL = "The picture must be uploaded first (its file belongs under your wardrobe or your uploads).";
const BAD_SIZE = "The width and height must be whole pixels.";
const NOT_A_PICTURE = "The file is not a picture.";
/** a storage URL's extension ("…/1730-ab12.jpg" → "jpg"), else "" */
const extOf = (url: string): string => /\.([a-z0-9]+)$/i.exec(new URL(url).pathname)?.[1] ?? "";
const MAX_PX = 100_000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

/** A pixel size: absent / null → null, else a whole number 1…100 000 (undefined = invalid). */
function readPx(v: unknown): number | null | undefined {
  if (v === undefined || v === null) return null;
  return typeof v === "number" && Number.isInteger(v) && v > 0 && v <= MAX_PX ? v : undefined;
}

export async function GET(req: NextRequest) {
  const t0 = performance.now();
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  // ?character=<id> → that character's folder (absent = every picture); &path=<p> → her folder at that path
  const character = req.nextUrl.searchParams.get("character");
  const rawPath = req.nextUrl.searchParams.get("path");
  const path = rawPath === null ? undefined : normalizeLinkPath(rawPath);
  if (path === null) return bad(LINK_BAD_PATH);
  const noCharacter = () => NextResponse.json({ error: CHARACTER_NOT_FOUND }, { status: 404 });
  if (req.nextUrl.searchParams.get("library") === "1") {
    const t: Timings<(typeof LIBRARY_TIMING_PARTS)[number]> = { gate: performance.now() - t0 };
    try {
      const admin = createAdminClient();
      // SP-W5 10: the links' reads go out with the other three (they need none of them); their answer is read after
      // the three, as before, so an items failure still answers first
      const r0 = performance.now();
      const linkReads = settled(timedPart(t, "links", () => readListLinks(admin, user.id, character)));
      const [all, folders, uploaders] = await Promise.all([
        timedPart(t, "items", () => listWardrobeForUser(admin, user.id)),
        timedPart(t, "folders", () => listWardrobeFolders(admin, user.id, { characters: true })),
        timedPart(t, "uploaders", () => readUploaders(admin, user.id)),
      ]);
      const items = linkedOf(all, valueOf(await linkReads), character, path);
      t.reads = performance.now() - r0;
      if (!items) return noCharacter();
      // the same body NextResponse.json sent, its shaping + JSON timed and sized
      const j0 = performance.now();
      const body = JSON.stringify({ items: items.map((it) => ({ ...it, uploaded_by: uploaders.get(it.id) ?? null })), folders });
      t.json = performance.now() - j0;
      t.bytes = Buffer.byteLength(body);
      t.n = items.length;
      return new NextResponse(body, { headers: { "Content-Type": "application/json", "Server-Timing": timingOf(LIBRARY_TIMING_PARTS, t) } });
    } catch (e) {
      return failed(e);
    }
  }
  const kind = req.nextUrl.searchParams.get("kind") || undefined;
  if (kind !== undefined && !isWardrobeKind(kind)) return bad(WARDROBE_BAD_KIND);
  try {
    const admin = createAdminClient();
    const items = await linkedList(admin, user.id, await listWardrobeForUser(admin, user.id, kind), character, path);
    if (!items) return noCharacter();
    return NextResponse.json({ items });
  } catch (e) {
    return failed(e);
  }
}

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = await req.json().catch(() => null);
  if (!isObj(body)) return bad(NO_BODY);
  if (body.createFolder !== undefined) {
    const path = normalizeFolder(isObj(body.createFolder) ? body.createFolder.path : undefined);
    if (path === null) return bad(WARDROBE_FOLDER_ERROR);
    if (!path) return bad("The folder needs a name.");
    // a character's folder (under her Raw / Clean) — her character must be the account's
    if (isCharacterPath(path)) {
      try {
        const out = await createCharacterFolder(createAdminClient(), user.id, path);
        if ("notFound" in out) return NextResponse.json({ error: out.notFound }, { status: 404 });
        if ("error" in out) return bad(out.error);
        return NextResponse.json({ folder: out.folder });
      } catch (e) {
        return failed(e);
      }
    }
    try {
      return NextResponse.json({ folder: await createWardrobeFolder(createAdminClient(), user.id, path) });
    } catch (e) {
      return failed(e);
    }
  }
  const kind = body.kind;
  if (!isWardrobeKind(kind)) return bad(WARDROBE_BAD_KIND);
  const folder = readWardrobeFolder(body.folder);
  if (!folder.ok) return bad(WARDROBE_FOLDER_ERROR);
  const name = readWardrobeName(body.name);
  if (!name.ok) return bad(WARDROBE_BAD_NAME);
  const width = readPx(body.width);
  const height = readPx(body.height);
  if (width === undefined || height === undefined) return bad(BAD_SIZE);
  const url = body.url;
  // parsed (lib/storagePath), not a raw prefix compare — "…/wardrobe/<me>/%2e%2e/<victim>/…" must not pass.
  // the account's uploads/ too (a reference picture added as an input — uploadClient files it)
  // under ANY id of the account's owner-id set (a picture moved into the team keeps its former account's
  // id in its key) — checks only: the row's user_id and every new key stay user.id
  const reference = user.ownerIds.some((o) => isUnderStoragePrefix(url, ["uploads", o]));
  const under = user.ownerIds.some((o) => isUnderStoragePrefix(url, wardrobePrefix(o).split("/"))) || reference;
  if (!isOwnStorageUrl(url) || !under) return bad(BAD_URL);
  if (reference && mediaFamilyOf(typeOfExt(extOf(url))) !== "image") return bad(NOT_A_PICTURE);
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
    // a url already filed for the account → that row (the same picture used again files nothing twice)
    const had = await findWardrobeItemByUrl(admin, user.id, url);
    if (had) return NextResponse.json({ item: had });
  } catch (e) {
    return failed(e);
  }
  // the Library's pre-flight: JPEG / PNG / WebP, ≥ 240 × 240, read from the file — a bad picture is refused in words and
  // nothing is written; the size stored is the file's own. A reference (uploads/) is filed whatever its size or format —
  // its size read from the file when it gives one, never refused
  let pic: { width: number | null; height: number | null };
  if (reference) pic = await referencePictureSize(url, { width, height });
  else {
    const checked = await checkLibraryPicture(url);
    if (!checked.ok) return bad(checked.error);
    pic = checked;
  }
  try {
    const where = folder.folder ?? "";
    const sort = await nextWardrobeSort(admin, user.id, kind, where);
    const { data, error } = await admin
      .from("wardrobe_items")
      // the account's (user.id), uploaded_by = the person (team.ts actorOf)
      .insert({ user_id: user.id, kind, folder: where, url, name: name.name ?? null, width: pic.width, height: pic.height, sort, ...(actorOf(user) ? { uploaded_by: actorOf(user) } : {}) })
      .select(WARDROBE_COLS)
      .single();
    if (error) throw wardrobeDbError(error);
    // no describe — an upload has no labels, so no line (wardrobeDescribe.ts: the line is only ever
    // derived from labels); nothing runs after the answer
    return NextResponse.json({ item: toWardrobeItem(data) });
  } catch (e) {
    return failed(e);
  }
}

export async function PATCH(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = await req.json().catch(() => null);
  if (!isObj(body)) return bad(NO_BODY);
  if (body.renameFolder !== undefined) return renameFolder(user.id, body.renameFolder);

  const id = readWardrobeId(body.id);
  if (!id) return NextResponse.json(NOT_FOUND, { status: 404 });
  const folder = readWardrobeFolder(body.folder);
  if (!folder.ok) return bad(WARDROBE_FOLDER_ERROR);
  const sort = body.sort;
  if (!readWardrobeSort(sort)) return bad(WARDROBE_BAD_SORT);
  const name = readWardrobeName(body.name);
  if (!name.ok) return bad(WARDROBE_BAD_NAME);
  try {
    const item = await updateWardrobeItem(createAdminClient(), user.id, id, {
      folder: folder.folder,
      sort: typeof sort === "number" ? sort : undefined,
      name: name.name,
    });
    if (!item) return NextResponse.json(NOT_FOUND, { status: 404 }); // not the user's, or removed in between
    return NextResponse.json({ item });
  } catch (e) {
    return failed(e);
  }
}

/** delete an EMPTY folder (deleteWardrobeFolder): its refusals in words — 400 not a folder / a fixed one, 409 not empty
 *  (nothing changes) — else the rows that went. */
async function deleteFolder(userId: string, raw: unknown) {
  try {
    // a character's folder → its own rule (no LINK of hers in it or under it)
    const out = typeof raw === "string" && isCharacterPath(raw) ? await deleteCharacterFolder(createAdminClient(), userId, raw) : await deleteWardrobeFolder(createAdminClient(), userId, raw);
    if ("error" in out) return NextResponse.json({ error: out.error }, { status: out.status });
    return NextResponse.json({ ok: true, removed: out.removed });
  } catch (e) {
    return failed(e);
  }
}

/** Rename (or move) a folder of one kind (renameWardrobeFolder): every picture in `from` or under it gets
 *  `to` in place of `from` at the start of its path. */
async function renameFolder(userId: string, raw: unknown) {
  const read = readRenameFolder(raw);
  if ("error" in read) return bad(read.error);
  if (read.to === read.from) return NextResponse.json({ moved: 0 });
  try {
    const out = await renameWardrobeFolder(createAdminClient(), userId, read);
    if ("error" in out) return bad(out.error);
    return NextResponse.json({ moved: out.moved });
  } catch (e) {
    return failed(e);
  }
}

export async function DELETE(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = await req.json().catch(() => null);
  // { folder } — an EMPTY folder (the rows only); { id } — a picture
  if (isObj(body) && body.folder !== undefined) return deleteFolder(user.id, body.folder);
  const id = readWardrobeId(isObj(body) ? body.id : undefined);
  if (!id) return NextResponse.json(NOT_FOUND, { status: 404 });
  try {
    const { value: gone, trash } = await withTrashReceipt(() => deleteWardrobeItem(createAdminClient(), user.id, id));
    if (!gone) return NextResponse.json(NOT_FOUND, { status: 404 });
    return NextResponse.json({ ok: true, trash });
  } catch (e) {
    return failed(e);
  }
}
