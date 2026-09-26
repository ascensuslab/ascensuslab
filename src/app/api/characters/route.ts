import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { CHARACTER_NAME_MAX, emptyAssets, type CharacterSettings } from "@/lib/characters";
import {
  CHARACTER_COLS,
  characterPrefix,
  charactersDbError,
  getCharacterForUser,
  listCharactersForUser,
  readUuid,
  toCharacter,
} from "@/lib/charactersServer";
import { isOwnStorageUrl } from "@/lib/media";
import { R2_PUBLIC } from "@/lib/r2";
import { WAN_RATIOS, WAN_RESOLUTIONS } from "@/lib/wan/settings";
import type { WanGender } from "@/lib/wan/types";
import { getWardrobeItemForUser } from "@/lib/wardrobeServer";

// Characters (docs/CHARACTERS_BULK_WAN.md §4 + "Wardrobe (2026-09-25b)") — a name, a gender,
// default notes / extra instruction / video settings, a default outfit (a wardrobe item) and
// pictures (their own route: /api/characters/assets — face, body, expression sheet).
//   GET                                               → { characters: CharacterWithAssets[] } (own, newest
//                                                        first; each with its default_outfit embedded)
//   POST   { name, gender, notes?, extra?, settings? } → { character }
//   PATCH  { id, name?, gender?, notes?, extra?, settings?, default_outfit_id?, avatar_url? } → { character }
//          (updated_at = now(); default_outfit_id: one of the user's wardrobe OUTFITS, null clears it;
//          avatar_url — the display thumbnail, never a reference — our R2 URL under
//          characters/{user}/{character}/ (uploaded with the refs scope), null clears it; 500
//          {error:"run supabase/phase-af-character-avatar.sql"} while that column is missing — the
//          reads work without it)
//   DELETE { id }                                     → { ok: true } (assets cascade; videos keep their
//                                                        row with character_id null; R2 files stay)
// Reads and writes run on the service role, always scoped by user_id (the table has only a
// select-own RLS policy). 401 not signed in · 404 {error:"character not found"} for any id that
// is not one of the user's characters · 400 with a plain message · 500
// {error:"run supabase/phase-ab-characters.sql"} while the tables are missing, 500
// {error:"run supabase/phase-ad-wardrobe.sql"} while the wardrobe is (GET, POST and PATCH read
// characters.default_outfit_id).

const NOT_FOUND = { error: "character not found" };
const NOT_AN_OUTFIT = "That outfit is not in your wardrobe.";
const NOT_HERS = "The thumbnail must be uploaded for this character first (its file belongs under the character's folder).";
const MAX_URL = 2_000;
const MAX_TEXT = 10_000; // the notes for Gemini, the extra instruction (= /api/video's limit)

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

type Fields = { name?: string; gender?: WanGender; notes?: string; extra?: string; settings?: CharacterSettings };

/** The body's character fields, checked; creating requires a name. Absent = unchanged (PATCH) or
 *  the column default (POST); a null notes / extra clears it; settings replaces the whole object. */
function readFields(body: Obj, creating: boolean): Fields | { error: string } {
  const out: Fields = {};
  if (body.name !== undefined || creating) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > CHARACTER_NAME_MAX) return { error: `The name must be 1 to ${CHARACTER_NAME_MAX} characters.` };
    out.name = name;
  }
  if (body.gender !== undefined) {
    if (body.gender !== "woman" && body.gender !== "man") return { error: "The gender must be woman or man." };
    out.gender = body.gender;
  }
  for (const [key, what] of [
    ["notes", "The notes"],
    ["extra", "The extra instruction"],
  ] as const) {
    const v = body[key];
    if (v === undefined) continue;
    if (v !== null && typeof v !== "string") return { error: `${what} must be text.` };
    if (typeof v === "string" && v.length > MAX_TEXT) return { error: `${what} is too long (at most ${MAX_TEXT} characters).` };
    out[key] = v ?? "";
  }
  if (body.settings !== undefined) {
    const s = body.settings ?? {};
    if (!isObj(s)) return { error: "The settings must be an object." };
    const settings: CharacterSettings = {};
    if (s.resolution !== undefined && s.resolution !== null) {
      if (!(WAN_RESOLUTIONS as readonly unknown[]).includes(s.resolution)) {
        return { error: `The resolution must be one of ${WAN_RESOLUTIONS.join(", ")}.` };
      }
      settings.resolution = s.resolution as CharacterSettings["resolution"];
    }
    if (s.ratio !== undefined && s.ratio !== null) {
      if (!(WAN_RATIOS as readonly unknown[]).includes(s.ratio)) return { error: `The ratio must be one of ${WAN_RATIOS.join(", ")}.` };
      settings.ratio = s.ratio as CharacterSettings["ratio"];
    }
    if (s.describe !== undefined && s.describe !== null) {
      if (typeof s.describe !== "boolean") return { error: "describe must be true or false." };
      settings.describe = s.describe;
    }
    out.settings = settings;
  }
  return out;
}

export async function GET() {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  try {
    return NextResponse.json({ characters: await listCharactersForUser(createAdminClient(), user.id) });
  } catch (e) {
    return failed(e);
  }
}

export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!isObj(body)) return bad("The request has no character.");
  const fields = readFields(body, true);
  if ("error" in fields) return bad(fields.error);
  try {
    const { data, error } = await createAdminClient()
      .from("characters")
      .insert({ user_id: user.id, ...fields })
      .select(CHARACTER_COLS)
      .single();
    if (error) throw charactersDbError(error);
    return NextResponse.json({ character: { ...toCharacter(data as Obj), assets: emptyAssets(), default_outfit: null } });
  } catch (e) {
    return failed(e);
  }
}

export async function PATCH(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!isObj(body)) return bad("The request has no character.");
  const id = readUuid(body.id);
  if (!id) return NextResponse.json(NOT_FOUND, { status: 404 });
  const fields = readFields(body, false);
  if ("error" in fields) return bad(fields.error);
  try {
    const admin = createAdminClient();
    // the default outfit: absent = unchanged, null = none, else one of the user's wardrobe
    // outfits (a background, a stranger's item, a removed one or a malformed id → 400)
    // the thumbnail: absent = unchanged, null = none (the face is shown), else a picture already
    // on our R2 under THIS character's folder (the refs presign scope puts it there)
    const avatar: { avatar_url?: string | null } = {};
    if (body.avatar_url === null) avatar.avatar_url = null;
    else if (body.avatar_url !== undefined) {
      const url = body.avatar_url;
      const folder = `${R2_PUBLIC()}/${characterPrefix(user.id, id)}/`;
      if (typeof url !== "string" || url.length > MAX_URL || !isOwnStorageUrl(url) || !url.startsWith(folder) || url.includes("..")) {
        return bad(NOT_HERS);
      }
      avatar.avatar_url = url;
    }
    const outfit: { default_outfit_id?: string | null } = {};
    if (body.default_outfit_id === null) outfit.default_outfit_id = null;
    else if (body.default_outfit_id !== undefined) {
      const item = await getWardrobeItemForUser(admin, user.id, body.default_outfit_id, "outfit");
      if (!item) return bad(NOT_AN_OUTFIT);
      outfit.default_outfit_id = item.id;
    }
    const { data, error } = await admin
      .from("characters")
      .update({ ...fields, ...outfit, ...avatar, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id")
      .maybeSingle();
    // 23503: the outfit was removed between the check and the write
    if (error?.code === "23503" && outfit.default_outfit_id) return bad(NOT_AN_OUTFIT);
    if (error) throw charactersDbError(error);
    if (!data) return NextResponse.json(NOT_FOUND, { status: 404 });
    const character = await getCharacterForUser(admin, user.id, id);
    if (!character) return NextResponse.json(NOT_FOUND, { status: 404 }); // deleted in between
    return NextResponse.json({ character });
  } catch (e) {
    return failed(e);
  }
}

export async function DELETE(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const id = readUuid(isObj(body) ? body.id : undefined);
  if (!id) return NextResponse.json(NOT_FOUND, { status: 404 });
  try {
    const { data, error } = await createAdminClient()
      .from("characters")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id");
    if (error) throw charactersDbError(error);
    if (!data?.length) return NextResponse.json(NOT_FOUND, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return failed(e);
  }
}
