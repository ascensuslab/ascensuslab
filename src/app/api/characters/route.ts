import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import {
  CHARACTERS_TIMING_PARTS,
  characterPrefix,
  createCharacter,
  deleteCharacter,
  listCharactersForUser,
  readAgencyNames,
  readCharacterFields,
  readUuid,
  updateCharacter,
  type CharactersTimingPart,
} from "@/lib/charactersServer";
import { timedPart, timingOf, type Timings } from "@/lib/serverTiming";
import { isOwnStorageUrl } from "@/lib/media";
import { isUnderStoragePrefix } from "@/lib/storagePath";
import { actorOf } from "@/lib/team";
import { withTrashReceipt } from "@/lib/trash/receipt";

// Characters (docs/CHARACTERS_BULK_WAN.md) — a name, a gender, default notes / extra / video settings, a default outfit
// and pictures (their own route: /api/characters/assets).
//   GET                                               → { characters } (own, newest first, default_outfit embedded) ·
//                                                        Server-Timing (CH4): auth, rows, assets, outfits, list, json, bytes
//   POST   { name, gender, notes?, extra?, settings? } → { character }
//   PATCH  { id, name?, gender?, notes?, extra?, settings?, default_outfit_id?, avatar_url?, agency_names? } → { character }
//          agency_names = the whole list; a name another character carries → 400 "<name> is on <character>: …".
//          default_outfit_id: one of the user's wardrobe OUTFITS (null clears); avatar_url: the display thumbnail
//          (never a reference), our R2 URL under characters/{user}/{character}/ (null clears).
//   DELETE { id }                                     → { ok: true } (assets cascade; videos keep their row with
//                                                        character_id null; R2 files stay)
// Service role, always scoped by user_id (the table has only a select-own RLS policy). 404 for any id that is not one of
// the user's characters; 500 "run supabase/<file>.sql" while a table/column is missing. The cores live in
// src/lib/charactersServer.ts (shared with the MCP manage tools); this route keeps the HTTP answers and the thumbnail's
// character-folder rule.

const NOT_FOUND = { error: "character not found" };
const NOT_HERS = "The thumbnail must be uploaded for this character first (its file belongs under the character's folder).";
const MAX_URL = 2_000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

export async function GET() {
  const t: Timings<CharactersTimingPart> = {};
  const { user, refusal } = await timedPart(t, "auth", () => requireActiveUser());
  if (!user) return refusal;
  try {
    const characters = await timedPart(t, "list", () => listCharactersForUser(createAdminClient(), user.id, t));
    // the body NextResponse.json wrote, and its time (CH4: measure only)
    const j0 = performance.now();
    const body = JSON.stringify({ characters });
    t.json = performance.now() - j0;
    t.bytes = Buffer.byteLength(body);
    return new NextResponse(body, { headers: { "Content-Type": "application/json", "Server-Timing": timingOf(CHARACTERS_TIMING_PARTS, t) } });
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
    // the account's character (user.id), created_by = the person (team.ts actorOf)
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
  const id = readUuid(body.id);
  if (!id) return NextResponse.json(NOT_FOUND, { status: 404 });
  const fields = readCharacterFields(body, false);
  if ("error" in fields) return bad(fields.error);
  const agency = readAgencyNames(body.agency_names);
  if ("error" in agency) return bad(agency.error);
  try {
    const admin = createAdminClient();
    // the thumbnail: absent = unchanged, null = none (the face is shown), else a picture on our R2 under THIS character's
    // folder. The default outfit: absent = unchanged, null = none, else one of the user's wardrobe outfits (anything else → 400)
    let avatarUrl: string | null | undefined;
    if (body.avatar_url === null) avatarUrl = null;
    else if (body.avatar_url !== undefined) {
      const url = body.avatar_url;
      // parsed (lib/storagePath) so "…/<me>/<character>/%2e%2e/…" cannot pass a raw prefix compare; her folder under ANY id of
      // the account's owner-id set (a moved character's pictures keep their former account's id)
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
    const { value: gone, trash } = await withTrashReceipt(() => deleteCharacter(createAdminClient(), user.id, id));
    if (!gone) return NextResponse.json(NOT_FOUND, { status: 404 });
    return NextResponse.json({ ok: true, trash });
  } catch (e) {
    return failed(e);
  }
}
