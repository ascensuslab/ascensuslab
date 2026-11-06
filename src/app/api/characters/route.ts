import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import {
  characterPrefix,
  createCharacter,
  deleteCharacter,
  listCharactersForUser,
  readAgencyNames,
  readCharacterFields,
  readUuid,
  updateCharacter,
} from "@/lib/charactersServer";
import { isOwnStorageUrl } from "@/lib/media";
import { isUnderStoragePrefix } from "@/lib/storagePath";
import { TEAM_COPY, actorOf, isMemberActor } from "@/lib/team";

// Characters (docs/CHARACTERS_BULK_WAN.md §4 + "Wardrobe (2026-09-25b)") — a name, a gender,
// default notes / extra instruction / video settings, a default outfit (a wardrobe item) and
// pictures (their own route: /api/characters/assets — face, body, expression sheet).
//   GET                                               → { characters: CharacterWithAssets[] } (own, newest
//                                                        first; each with its default_outfit embedded)
//   POST   { name, gender, notes?, extra?, settings? } → { character }
//   PATCH  { id, name?, gender?, notes?, extra?, settings?, default_outfit_id?, avatar_url?, agency_names?, lora? } → { character }
//          (agency_names, U5 / phase-aq: the whole list; a name another of the user's characters carries → 400
//          "<name> is on <character>: remove it there first.")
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
// characters.default_outfit_id). The cores (readCharacterFields, createCharacter, updateCharacter,
// deleteCharacter) live in src/lib/charactersServer.ts (2026-10-03 — the MCP manage tools run the same
// code); this route keeps the HTTP answers and the thumbnail's character-folder rule.
// K2 (2026-11-06, phase-cf — src/lib/krea2Loras.ts): PATCH { lora: { name, strength?, trigger? } | null } — her Krea 2 LoRA by
// name (one of the image's baked set; "That LoRA is not in the image." → 400), null clears it; OWNERS ONLY (the keys' rule): a
// MEMBER sending `lora` → 403 { error: "Only an owner sets a character's LoRA." } before anything is read or written. 500
// {error:"run supabase/phase-cf-character-lora.sql"} for a `lora` write while the columns are missing (the reads work without).

const NOT_FOUND = { error: "character not found" };
const NOT_HERS = "The thumbnail must be uploaded for this character first (its file belongs under the character's folder).";
const MAX_URL = 2_000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    return NextResponse.json({ characters: await listCharactersForUser(createAdminClient(), user.id) });
  } catch (e) {
    return failed(e);
  }
}

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = await req.json().catch(() => null);
  if (!isObj(body)) return bad("The request has no character.");
  const fields = readCharacterFields(body, true);
  if ("error" in fields) return bad(fields.error);
  try {
    // TM1: the account's character (user.id), created_by = the person (team.ts actorOf)
    return NextResponse.json({ character: await createCharacter(createAdminClient(), user.id, fields, actorOf(user)) });
  } catch (e) {
    return failed(e);
  }
}

export async function PATCH(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = await req.json().catch(() => null);
  if (!isObj(body)) return bad("The request has no character.");
  // K2: her LoRA is an owner's to set (the keys' rule — team.ts isMemberActor); nothing else in the body is read for a member's `lora`
  if (body.lora !== undefined && isMemberActor(user)) return NextResponse.json({ error: TEAM_COPY.loraOwnerOnly }, { status: 403 });
  const id = readUuid(body.id);
  if (!id) return NextResponse.json(NOT_FOUND, { status: 404 });
  const fields = readCharacterFields(body, false);
  if ("error" in fields) return bad(fields.error);
  const agency = readAgencyNames(body.agency_names);
  if ("error" in agency) return bad(agency.error);
  try {
    const admin = createAdminClient();
    // the thumbnail: absent = unchanged, null = none (the face is shown), else a picture already
    // on our R2 under THIS character's folder (the refs presign scope puts it there); the default
    // outfit (updateCharacter): absent = unchanged, null = none, else one of the user's wardrobe
    // outfits (a background, a stranger's item, a removed one or a malformed id → 400)
    let avatarUrl: string | null | undefined;
    if (body.avatar_url === null) avatarUrl = null;
    else if (body.avatar_url !== undefined) {
      const url = body.avatar_url;
      // H1 (S7): parsed (lib/storagePath) — "…/<me>/<character>/%2e%2e/…" no longer passes a raw prefix compare. OF1: her
      // folder under ANY id of the account's owner-id set (a moved character's pictures keep their former account's id)
      if (typeof url !== "string" || url.length > MAX_URL || !isOwnStorageUrl(url) || !user.ownerIds.some((o) => isUnderStoragePrefix(url, characterPrefix(o, id).split("/")))) {
        return bad(NOT_HERS);
      }
      avatarUrl = url;
    }
    const out = await updateCharacter(admin, user.id, id, fields, { avatarUrl, defaultOutfitId: body.default_outfit_id, agencyNames: agency.names });
    if (!out.ok) return out.status === 404 ? NextResponse.json(NOT_FOUND, { status: 404 }) : bad(out.error);
    return NextResponse.json({ character: out.character });
  } catch (e) {
    return failed(e);
  }
}

export async function DELETE(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = await req.json().catch(() => null);
  const id = readUuid(isObj(body) ? body.id : undefined);
  if (!id) return NextResponse.json(NOT_FOUND, { status: 404 });
  try {
    if (!(await deleteCharacter(createAdminClient(), user.id, id))) return NextResponse.json(NOT_FOUND, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return failed(e);
  }
}
