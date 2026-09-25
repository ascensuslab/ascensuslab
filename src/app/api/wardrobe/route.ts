import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { isOwnStorageUrl } from "@/lib/media";
import { R2_PUBLIC } from "@/lib/r2";
import {
  WARDROBE_FOLDER_ERROR,
  WARDROBE_FOLDER_MAX,
  isWardrobeKind,
  normalizeFolder,
  type WardrobeKind,
} from "@/lib/wardrobe";
import {
  WARDROBE_COLS,
  getWardrobeItemForUser,
  listWardrobeForUser,
  readWardrobeId,
  wardrobeDbError,
  wardrobePrefix,
} from "@/lib/wardrobeServer";

// The wardrobe library (2026-09-25b; docs/CHARACTERS_BULK_WAN.md "Wardrobe (2026-09-25b)"): the
// account-wide outfits and backgrounds, in folders. The file itself is already on R2 — the browser
// uploads it with uploadFile(file, { scope: wardrobeScope(kind) }), which files it under
// wardrobe/{user}/{outfit|background}/ — and this route records it. Folders exist only here (the
// folder column: "" = the top, else a path like "anna/dresses"); moving a picture is a row
// update, R2 files never move.
//   GET    ?kind=outfit|background (absent = both)        → { items: WardrobeItem[] }
//   POST   { kind, folder?, url, name?, width?, height? } → { item }   last in its folder (sort = max + 1);
//          url must be ours (isOwnStorageUrl) AND under ${R2_PUBLIC}/wardrobe/{user}/
//   PATCH  { id, folder?, sort?, name? }                  → { item }   a new folder without a sort puts it
//                                                                       last there; name null clears it
//   PATCH  { renameFolder: { kind, from, to } }           → { moved }  the pictures in `from` and under it
//                                                                       move to `to` (subfolders follow);
//                                                                       `to` may not be inside `from`
//   DELETE { id }                                         → { ok: true } the row only — the R2 file stays
//          (old batches and videos point at it); a character whose default outfit it was has none
//          afterwards (characters.default_outfit_id … on delete set null)
// Service role, always scoped by user_id (wardrobe_items has only a select-own RLS policy).
// 401 not signed in · 404 {error:"wardrobe item not found"} for any id that is not one of the
// user's items · 400 with a plain message · 500 {error:"run supabase/phase-ad-wardrobe.sql"} while
// the table is missing.

const NOT_FOUND = { error: "wardrobe item not found" };
const NO_BODY = "The request has no picture.";
const BAD_KIND = "The kind must be outfit or background.";
const BAD_URL = "The picture must be uploaded to your wardrobe first (its file belongs under your wardrobe folder).";
const BAD_NAME = "The name must be text.";
const BAD_SIZE = "The width and height must be whole pixels.";
const BAD_SORT = "The sort must be a whole number.";
const BAD_RENAME = "renameFolder needs { kind, from, to }.";
const NO_FROM = "Pick a folder to rename (the top of the library has no name).";
const NO_TO = "The folder needs a new name.";
const INSIDE = "A folder can't move inside itself.";
const TOO_LONG = `That would make a folder path longer than ${WARDROBE_FOLDER_MAX} characters.`;
const MAX_NAME = 200;
const MAX_PX = 100_000;
const MAX_SORT = 2_147_483_647; // int

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });
const failed = (e: unknown) =>
  NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

/** A folder field: absent → undefined; null / "" → the top; else the stored form — or invalid. */
function readFolder(v: unknown): { ok: true; folder?: string } | { ok: false } {
  if (v === undefined) return { ok: true };
  if (v === null) return { ok: true, folder: "" };
  const f = normalizeFolder(v);
  return f === null ? { ok: false } : { ok: true, folder: f };
}

/** A name field: absent → undefined; null → cleared; text → trimmed, ≤ 200 ("" clears). */
function readName(v: unknown): { ok: true; name?: string | null } | { ok: false } {
  if (v === undefined) return { ok: true };
  if (v === null) return { ok: true, name: null };
  if (typeof v !== "string") return { ok: false };
  return { ok: true, name: v.trim().slice(0, MAX_NAME) || null };
}

/** A pixel size: absent / null → null, else a whole number 1…100 000 (undefined = invalid). */
function readPx(v: unknown): number | null | undefined {
  if (v === undefined || v === null) return null;
  return typeof v === "number" && Number.isInteger(v) && v > 0 && v <= MAX_PX ? v : undefined;
}

/** The sort a picture gets as the last one in a folder: max + 1 (0 in an empty folder). */
async function nextSort(admin: SupabaseClient, userId: string, kind: WardrobeKind, folder: string): Promise<number> {
  const { data, error } = await admin
    .from("wardrobe_items")
    .select("sort")
    .eq("user_id", userId)
    .eq("kind", kind)
    .eq("folder", folder)
    .order("sort", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw wardrobeDbError(error);
  return data ? (Number((data as { sort: unknown }).sort) || 0) + 1 : 0;
}

export async function GET(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const kind = req.nextUrl.searchParams.get("kind") || undefined;
  if (kind !== undefined && !isWardrobeKind(kind)) return bad(BAD_KIND);
  try {
    return NextResponse.json({ items: await listWardrobeForUser(createAdminClient(), user.id, kind) });
  } catch (e) {
    return failed(e);
  }
}

export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!isObj(body)) return bad(NO_BODY);
  const kind = body.kind;
  if (!isWardrobeKind(kind)) return bad(BAD_KIND);
  const folder = readFolder(body.folder);
  if (!folder.ok) return bad(WARDROBE_FOLDER_ERROR);
  const name = readName(body.name);
  if (!name.ok) return bad(BAD_NAME);
  const width = readPx(body.width);
  const height = readPx(body.height);
  if (width === undefined || height === undefined) return bad(BAD_SIZE);
  const url = body.url;
  if (!isOwnStorageUrl(url) || !url.startsWith(`${R2_PUBLIC()}/${wardrobePrefix(user.id)}/`)) return bad(BAD_URL);
  try {
    const admin = createAdminClient();
    const where = folder.folder ?? "";
    const sort = await nextSort(admin, user.id, kind, where);
    const { data, error } = await admin
      .from("wardrobe_items")
      .insert({ user_id: user.id, kind, folder: where, url, name: name.name ?? null, width, height, sort })
      .select(WARDROBE_COLS)
      .single();
    if (error) throw wardrobeDbError(error);
    return NextResponse.json({ item: data });
  } catch (e) {
    return failed(e);
  }
}

export async function PATCH(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!isObj(body)) return bad(NO_BODY);
  if (body.renameFolder !== undefined) return renameFolder(user.id, body.renameFolder);

  const id = readWardrobeId(body.id);
  if (!id) return NextResponse.json(NOT_FOUND, { status: 404 });
  const folder = readFolder(body.folder);
  if (!folder.ok) return bad(WARDROBE_FOLDER_ERROR);
  const sort = body.sort;
  if (sort !== undefined && !(typeof sort === "number" && Number.isInteger(sort) && Math.abs(sort) <= MAX_SORT)) {
    return bad(BAD_SORT);
  }
  const name = readName(body.name);
  if (!name.ok) return bad(BAD_NAME);
  try {
    const admin = createAdminClient();
    const item = await getWardrobeItemForUser(admin, user.id, id);
    if (!item) return NextResponse.json(NOT_FOUND, { status: 404 });
    const patch: { folder?: string; sort?: number; name?: string | null } = {};
    if (folder.folder !== undefined && folder.folder !== item.folder) {
      patch.folder = folder.folder;
      // moved without a sort: last in its new folder
      if (sort === undefined) patch.sort = await nextSort(admin, user.id, item.kind, folder.folder);
    }
    if (typeof sort === "number") patch.sort = sort;
    if (name.name !== undefined) patch.name = name.name;
    if (!Object.keys(patch).length) return NextResponse.json({ item });
    const { data, error } = await admin
      .from("wardrobe_items")
      .update(patch)
      .eq("id", id)
      .eq("user_id", user.id)
      .select(WARDROBE_COLS)
      .maybeSingle();
    if (error) throw wardrobeDbError(error);
    if (!data) return NextResponse.json(NOT_FOUND, { status: 404 }); // removed in between
    return NextResponse.json({ item: data });
  } catch (e) {
    return failed(e);
  }
}

/** Rename (or move) a folder of one kind: every picture in `from` or under it gets `to` in place
 *  of `from` at the start of its path. Checked first, then one update per folder touched. */
async function renameFolder(userId: string, raw: unknown) {
  if (!isObj(raw)) return bad(BAD_RENAME);
  const kind = raw.kind;
  if (!isWardrobeKind(kind)) return bad(BAD_KIND);
  const from = normalizeFolder(raw.from);
  if (!from) return bad(NO_FROM); // invalid, or the top
  const to = normalizeFolder(raw.to);
  if (to === null) return bad(WARDROBE_FOLDER_ERROR);
  if (!to) return bad(NO_TO);
  if (to === from) return NextResponse.json({ moved: 0 });
  if (to.startsWith(`${from}/`)) return bad(INSIDE);
  try {
    const admin = createAdminClient();
    const items = await listWardrobeForUser(admin, userId, kind);
    const touched = [...new Set(items.map((i) => i.folder).filter((f) => f === from || f.startsWith(`${from}/`)))];
    const moves = touched.map((f) => ({ from: f, to: to + f.slice(from.length) }));
    if (moves.some((m) => m.to.length > WARDROBE_FOLDER_MAX)) return bad(TOO_LONG);
    let moved = 0;
    for (const m of moves) {
      const { data, error } = await admin
        .from("wardrobe_items")
        .update({ folder: m.to })
        .eq("user_id", userId)
        .eq("kind", kind)
        .eq("folder", m.from)
        .select("id");
      if (error) throw wardrobeDbError(error);
      moved += data?.length ?? 0;
    }
    return NextResponse.json({ moved });
  } catch (e) {
    return failed(e);
  }
}

export async function DELETE(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const id = readWardrobeId(isObj(body) ? body.id : undefined);
  if (!id) return NextResponse.json(NOT_FOUND, { status: 404 });
  try {
    const { data, error } = await createAdminClient()
      .from("wardrobe_items")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id");
    if (error) throw wardrobeDbError(error);
    if (!data?.length) return NextResponse.json(NOT_FOUND, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return failed(e);
  }
}
