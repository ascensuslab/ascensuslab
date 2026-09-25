import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { CHARACTER_ROLES, type CharacterAsset, type CharacterRole } from "@/lib/characters";
import { ASSET_COLS, characterPrefix, charactersDbError, ownsCharacter, readUuid } from "@/lib/charactersServer";
import { isOwnStorageUrl } from "@/lib/media";
import { R2_PUBLIC } from "@/lib/r2";

// A character's pictures (docs/CHARACTERS_BULK_WAN.md §4 + "Wardrobe (2026-09-25b)"): its three
// references — role face / body / expressions (CHARACTER_ROLES; outfits and backgrounds live in
// the wardrobe library, /api/wardrobe). The file itself is already on R2: the browser uploads it
// with uploadFile(file, { scope: { kind: "refs", characterId } }), which files it under
// characters/{user}/{character}/refs/; this route records it.
//   POST   { characterId, role, url, name?, width?, height?, makeDefault? } → { asset }
//          url must be ours (isOwnStorageUrl) AND under ${R2_PUBLIC}/characters/{user}/{character}/;
//          the first asset of a role, or makeDefault, becomes the role's default
//   PATCH  { id, isDefault?: true, sort? } → { asset }   (true moves the role's default here)
//   DELETE { id } → { ok: true }   (a removed default passes to the next by sort; the R2 file stays)
// One default per (character, role): the others are unset FIRST — the partial unique index
// character_assets_one_default refuses a second one (23505), which is also how two uploads
// racing for an empty role are settled (the loser is stored as a plain asset).
// 401 · 404 {error:"character not found"} / {error:"asset not found"} · 400 plain message ·
// 500 {error:"run supabase/phase-ab-characters.sql"} while the tables are missing.

const NO_CHARACTER = { error: "character not found" };
const NO_ASSET = { error: "asset not found" };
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

/** A pixel size: absent / null → null, else a whole number 1…100 000. */
function readPx(v: unknown): number | null | undefined {
  if (v === undefined || v === null) return null;
  return typeof v === "number" && Number.isInteger(v) && v > 0 && v <= MAX_PX ? v : undefined;
}

/** Unset the role's current default (every one, to be safe) so another can take its place. */
async function unsetDefault(admin: SupabaseClient, characterId: string, role: CharacterRole, userId: string) {
  const { error } = await admin
    .from("character_assets")
    .update({ is_default: false })
    .eq("character_id", characterId)
    .eq("role", role)
    .eq("user_id", userId)
    .eq("is_default", true);
  if (error) throw charactersDbError(error);
}

export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!isObj(body)) return bad("The request has no picture.");
  const characterId = readUuid(body.characterId);
  if (!characterId) return NextResponse.json(NO_CHARACTER, { status: 404 });
  const role = body.role as CharacterRole;
  if (!CHARACTER_ROLES.includes(role)) return bad(`The role must be one of ${CHARACTER_ROLES.join(", ")}.`);
  if (body.name !== undefined && body.name !== null && typeof body.name !== "string") return bad("The name must be text.");
  const name = typeof body.name === "string" ? body.name.trim().slice(0, MAX_NAME) || null : null;
  const width = readPx(body.width);
  const height = readPx(body.height);
  if (width === undefined || height === undefined) return bad("The width and height must be whole pixels.");
  if (body.makeDefault !== undefined && typeof body.makeDefault !== "boolean") return bad("makeDefault must be true or false.");
  const makeDefault = body.makeDefault === true;

  try {
    const admin = createAdminClient();
    // not the user's character → 404 whatever the url says; then the file must be in its folder
    if (!(await ownsCharacter(admin, user.id, characterId))) return NextResponse.json(NO_CHARACTER, { status: 404 });
    const url = body.url;
    const folder = `${R2_PUBLIC()}/${characterPrefix(user.id, characterId)}/`;
    if (!isOwnStorageUrl(url) || !url.startsWith(folder)) {
      return bad("The picture must be uploaded for this character first (its file belongs under the character's folder).");
    }
    const { data: others, error: othersErr } = await admin
      .from("character_assets")
      .select("id, is_default, sort")
      .eq("character_id", characterId)
      .eq("role", role)
      .eq("user_id", user.id);
    if (othersErr) throw charactersDbError(othersErr);
    const list = (others ?? []) as { id: string; is_default: boolean; sort: number }[];
    const hasDefault = list.some((a) => a.is_default);
    const sort = list.length ? Math.max(...list.map((a) => Number(a.sort) || 0)) + 1 : 0;
    const insert = (isDefault: boolean) =>
      admin
        .from("character_assets")
        .insert({ character_id: characterId, user_id: user.id, role, url, name, width, height, is_default: isDefault, sort })
        .select(ASSET_COLS)
        .single();

    // the first asset of a role, or makeDefault, becomes the default — the old one unset first
    let isDefault = makeDefault || !hasDefault;
    if (isDefault && hasDefault) await unsetDefault(admin, characterId, role, user.id);
    let { data, error } = await insert(isDefault);
    if (error?.code === "23505" && isDefault) {
      // another default landed in between (two uploads into an empty role): makeDefault takes
      // its place; otherwise this one is stored as a plain asset
      if (makeDefault) await unsetDefault(admin, characterId, role, user.id);
      else isDefault = false;
      ({ data, error } = await insert(isDefault));
    }
    if (error) throw charactersDbError(error);
    return NextResponse.json({ asset: data as unknown as CharacterAsset });
  } catch (e) {
    return failed(e);
  }
}

export async function PATCH(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!isObj(body)) return bad("The request has no picture.");
  const id = readUuid(body.id);
  if (!id) return NextResponse.json(NO_ASSET, { status: 404 });
  if (body.isDefault !== undefined && body.isDefault !== true) {
    return bad("isDefault can only be true: make another picture the default instead.");
  }
  const sort = body.sort;
  if (sort !== undefined && !(typeof sort === "number" && Number.isInteger(sort) && Math.abs(sort) <= MAX_SORT)) {
    return bad("The sort must be a whole number.");
  }
  try {
    const admin = createAdminClient();
    const { data: asset, error } = await admin
      .from("character_assets")
      .select(ASSET_COLS)
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw charactersDbError(error);
    if (!asset) return NextResponse.json(NO_ASSET, { status: 404 });
    const a = asset as unknown as CharacterAsset;
    const patch: { is_default?: true; sort?: number } = {};
    if (body.isDefault === true && !a.is_default) patch.is_default = true;
    if (typeof sort === "number") patch.sort = sort;
    if (!Object.keys(patch).length) return NextResponse.json({ asset: a });

    const update = () =>
      admin.from("character_assets").update(patch).eq("id", id).eq("user_id", user.id).select(ASSET_COLS).maybeSingle();
    if (patch.is_default) await unsetDefault(admin, a.character_id, a.role, user.id);
    let res = await update();
    if (res.error?.code === "23505" && patch.is_default) {
      // a default was set in between: unset it again, once
      await unsetDefault(admin, a.character_id, a.role, user.id);
      res = await update();
    }
    if (res.error) throw charactersDbError(res.error);
    if (!res.data) return NextResponse.json(NO_ASSET, { status: 404 }); // removed in between
    return NextResponse.json({ asset: res.data as unknown as CharacterAsset });
  } catch (e) {
    return failed(e);
  }
}

export async function DELETE(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const id = readUuid(isObj(body) ? body.id : undefined);
  if (!id) return NextResponse.json(NO_ASSET, { status: 404 });
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("character_assets")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .select(ASSET_COLS);
    if (error) throw charactersDbError(error);
    const gone = (data?.[0] ?? null) as unknown as CharacterAsset | null;
    if (!gone) return NextResponse.json(NO_ASSET, { status: 404 });
    if (gone.is_default) {
      // the next by sort becomes the role's default
      const { data: next, error: nextErr } = await admin
        .from("character_assets")
        .select("id")
        .eq("character_id", gone.character_id)
        .eq("role", gone.role)
        .eq("user_id", user.id)
        .order("sort", { ascending: true })
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (nextErr) throw charactersDbError(nextErr);
      if (next) {
        const { error: promoteErr } = await admin
          .from("character_assets")
          .update({ is_default: true })
          .eq("id", (next as { id: string }).id)
          .eq("user_id", user.id);
        // 23505: another default was set meanwhile — that one stands
        if (promoteErr && promoteErr.code !== "23505") throw charactersDbError(promoteErr);
      }
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return failed(e);
  }
}
