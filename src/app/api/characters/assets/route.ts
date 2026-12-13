import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { ASSET_ROLES, CANDIDS_MIGRATION, SLOTS_MIGRATION, type AssetRole } from "@/lib/characters";
import { SLOT_COUNT, isSlot, slotRole } from "@/lib/characterSlots";
import { isOwnStorageUrl } from "@/lib/media";
import { checkLibraryPicture } from "@/lib/wardrobeServer";
import { AssetRefusal, SLOT_NUMBER, addCharacterAsset, characterFolderUrlError, copyIntoHerFolder, deleteCharacterAsset, ownsCharacter, readAssetUse, readUuid, updateCharacterAsset } from "@/lib/charactersServer";
import { knownForUse } from "@/lib/workflows/nodes/character";
import { actorOf } from "@/lib/team";
import { withTrashReceipt } from "@/lib/trash/receipt";

// A character's pictures (docs/CHARACTERS_BULK_WAN.md): its references — kind face / body / expressions / extra
// (CHARACTER_ROLES: an extra = any other picture of hers, with a label, never the ★; outfits and backgrounds live in the
// wardrobe library, /api/wardrobe). The file itself is already on R2: the browser uploads it with uploadFile(file,
// { scope: { kind: "refs", characterId } }), which files it under characters/{user}/{character}/refs/; this route
// records it.
//   POST   { characterId, role, url, name?, width?, height?, makeDefault?, label? } → { asset }
//          url must be ours (isOwnStorageUrl) AND under ${R2_PUBLIC}/characters/{user}/{character}/;
//          the first asset of a role, or makeDefault, becomes the role's default (never an extra); an extra needs its
//          label (1–80, one line — "An extra needs a label."); 400 "the extras migration is not applied yet" for an
//          extra without supabase/phase-bp-extras.sql
//   PATCH  { id, isDefault?: true, sort?, for_use?, label? } → { asset }   (true moves the role's default here — never
//          onto an extra; an extra's label cannot be cleared;
//          for_use / label — set from the character page's reference tiles: 'any' · 'video' · 'image' · a model id the
//          catalog or a GPU worker knows (a family prefix is fine); label ≤ 80, null clears)
//   DELETE { id } → { ok: true }   (a removed default passes to the next by sort; the R2 file stays)
// One default per (character, role): the others are unset FIRST — the partial unique index
// character_assets_one_default refuses a second one (23505), which is also how two uploads
// racing for an empty role are settled (the loser is stored as a plain asset).
// 401 · 404 {error:"character not found"} / {error:"asset not found"} · 400 plain message ·
// 500 {error:"run supabase/phase-ab-characters.sql"} while the tables are missing.
// The cores (addCharacterAsset, updateCharacterAsset, deleteCharacterAsset) live in src/lib/charactersServer.ts (the MCP
// manage tools run the same code); this route keeps the body checks and the HTTP answers.
// POST stamps character_assets.added_by = the signed-in person (team.ts actorOf — the account stays user.id); the
// answer's asset carries `added_by` when the column exists. PATCH / DELETE write no actor (a make-main, a use, a remove
// are not adds). See docs/TEAM.md "Who did it".
// Her 18 reference slots (src/lib/characterSlots.ts; the cores' rules in charactersServer.ts):
//   POST   + { slot?: 1–18, replace?: boolean | asset id, nobgUrl? } → { asset, placed: "slot" | "extras", replaced? }
//          (with a slot, `role` may be left out — it follows the slot; the slot gives the ★ (01 / 08), the label (its
//          name) and the use; a filled slot → Extras as "{name} 2" unless replace — replace = the id of the picture the
//          page showed there replaces only it: another in the slot by then stays, the new one goes to Extras); nobgUrl =
//          its no-background copy, the url's folder rule, then read from the file by the core — a PNG — on POST and
//          PATCH alike: charactersServer.copyPictureError)
//   PATCH  + { slot?: 1–18 | null, nobgUrl?: string | null } → { asset }   (slot: Put in a slot — a filled one swaps — or
//          null = Move to Extras; it goes alone. A slotted picture's isDefault / for_use / label changes are refused in
//          words)
//   409 { error: "the slots migration is not applied yet (supabase/phase-cf-character-asset-slots.sql)" } for a slot or a
//   copy without that migration — nothing written.
// CA1 (2026-12-13) her candid photos: POST { characterId, role: "candid", url | copyFrom, name? } → { asset } — no label
//   needed, never a slot or the ★; `copyFrom` = one of the account's own pictures on our storage (a generation): checked
//   as a picture first, then copied byte for byte into her folder (characters/{account}/{character}/candids/…, the
//   source untouched) and the copy recorded; the same picture again → the candid photo she has. 409
//   "the candid photos migration is not applied yet (…)" until supabase/2026-12-13-candid-photos.sql runs.

const NO_CHARACTER = { error: "character not found" };
const NO_ASSET = { error: "asset not found" };
const MAX_NAME = 200;
const MAX_PX = 100_000;
const MAX_SORT = 2_147_483_647; // int

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });
/** a slot or a copy without the slots migration (nothing written) */
const notYet = (error: string) => NextResponse.json({ error }, { status: 409 });
const SLOT_OR_NULL = `The slot must be a whole number from 1 to ${SLOT_COUNT}, or null (Move to Extras).`;

/** the no-background copy's URL as a body gives it: absent → undefined; null → null (none); a string; else an error */
function readCopyUrl(v: unknown): { url?: string | null } | { error: string } {
  if (v === undefined) return {};
  if (v === null || typeof v === "string") return { url: v };
  return { error: "nobgUrl must be the copy's URL (or null)." };
}

/** A pixel size: absent / null → null, else a whole number 1…100 000. */
function readPx(v: unknown): number | null | undefined {
  if (v === undefined || v === null) return null;
  return typeof v === "number" && Number.isInteger(v) && v > 0 && v <= MAX_PX ? v : undefined;
}

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = await req.json().catch(() => null);
  if (!isObj(body)) return bad("The request has no picture.");
  const characterId = readUuid(body.characterId);
  if (!characterId) return NextResponse.json(NO_CHARACTER, { status: 404 });
  // a slot (1–18; null = none) — the role follows it when left out (the core refuses another)
  if (body.slot !== undefined && body.slot !== null && !isSlot(body.slot)) return bad(SLOT_NUMBER);
  const slot = isSlot(body.slot) ? body.slot : null;
  // replace: true, or the id of the picture the person saw in the slot (only it is replaced: another there by then is
  // never deleted, the new picture stays in Extras)
  const replace = body.replace === true ? true : readUuid(body.replace);
  if (body.replace !== undefined && body.replace !== false && !replace) return bad("replace must be true, false or the id of the picture in that slot.");
  const copy = readCopyUrl(body.nobgUrl);
  if ("error" in copy) return bad(copy.error);
  const role = (slot !== null && body.role === undefined ? slotRole(slot) : body.role) as AssetRole;
  if (!ASSET_ROLES.includes(role)) return bad(`The role must be one of ${ASSET_ROLES.join(", ")}.`);
  // CA1: one of our pictures copied into her folder (instead of an uploaded url)
  const copyFrom = body.copyFrom;
  if (copyFrom !== undefined && (typeof copyFrom !== "string" || body.url !== undefined || slot !== null)) return bad("copyFrom is the address of one of your pictures, given instead of url, with no slot.");
  if (body.name !== undefined && body.name !== null && typeof body.name !== "string") return bad("The name must be text.");
  const name = typeof body.name === "string" ? body.name.trim().slice(0, MAX_NAME) || null : null;
  const width = readPx(body.width);
  const height = readPx(body.height);
  if (width === undefined || height === undefined) return bad("The width and height must be whole pixels.");
  if (body.makeDefault !== undefined && typeof body.makeDefault !== "boolean") return bad("makeDefault must be true or false.");
  const makeDefault = body.makeDefault === true;
  // a label (an extra's is required — the core refuses a missing one in words)
  const use = readAssetUse({ label: body.label });
  if ("error" in use) return bad(use.error);

  // the reference's pre-flight: our storage only, then JPEG / PNG / WebP ≥ 240 × 240 read from the file itself — refused
  // in words, nothing written; the size stored is the file's own (a copy: the source's, before anything is copied)
  const from = typeof copyFrom === "string" ? copyFrom : body.url;
  if (!isOwnStorageUrl(from)) return bad("The picture must be a file in your storage.");
  const pic = await checkLibraryPicture(from);
  if (!pic.ok) return bad(pic.error);
  try {
    // CA1: her own character first (nothing copied for another's), then the copy into her folder
    let url: unknown = body.url;
    if (typeof copyFrom === "string") {
      const admin = createAdminClient();
      if (!(await ownsCharacter(admin, user.id, characterId))) return NextResponse.json(NO_CHARACTER, { status: 404 });
      const copy = await copyIntoHerFolder(user.id, user.ownerIds, characterId, copyFrom);
      if ("error" in copy) return bad(copy.error);
      url = copy.url;
    }
    // not the user's character → 404 whatever the url says; then the file must be in its folder
    // the folder rule over the account's owner-id set (a moved character's existing pictures keep their former id)
    // who adds it — the signed-in person (team.ts actorOf)
    // the slot, replace and the copy (the copy under the same folder rule — the core's default)
    const out = await addCharacterAsset(createAdminClient(), user.id, {
      characterId, role, url, name, width: pic.width, height: pic.height, makeDefault,
      ...(use.label !== undefined ? { label: use.label } : {}),
      addedBy: actorOf(user),
      ...(slot !== null ? { slot } : {}),
      ...(replace ? { replace } : {}),
      ...(copy.url !== undefined ? { nobgUrl: copy.url } : {}),
    }, characterFolderUrlError(user.ownerIds, characterId));
    if (!out.ok) {
      if (out.status === 404) return NextResponse.json(NO_CHARACTER, { status: 404 });
      return out.error === SLOTS_MIGRATION || out.error === CANDIDS_MIGRATION ? notYet(out.error) : bad(out.error); // the extras' words stay a 400
    }
    return NextResponse.json({
      asset: out.asset,
      ...(out.placed ? { placed: out.placed } : {}),
      ...(out.replaced ? { replaced: out.replaced } : {}),
    });
  } catch (e) {
    return failed(e);
  }
}

export async function PATCH(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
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
  const use = readAssetUse({ for_use: body.for_use, label: body.label }, knownForUse);
  if ("error" in use) return bad(use.error);
  // a slot (1–18) or null = Move to Extras; the copy's URL (null clears it)
  if (body.slot !== undefined && body.slot !== null && !isSlot(body.slot)) return bad(SLOT_OR_NULL);
  const copy = readCopyUrl(body.nobgUrl);
  if ("error" in copy) return bad(copy.error);
  try {
    const asset = await updateCharacterAsset(createAdminClient(), user.id, id, {
      ...(body.isDefault === true ? { isDefault: true as const } : {}),
      ...(typeof sort === "number" ? { sort } : {}),
      ...(use.forUse !== undefined ? { forUse: use.forUse } : {}),
      ...(use.label !== undefined ? { label: use.label } : {}),
      ...(body.slot !== undefined ? { slot: body.slot as number | null } : {}),
      ...(copy.url !== undefined ? { nobgUrl: copy.url } : {}),
    }, (cid) => characterFolderUrlError(user.ownerIds, cid));
    if (!asset) return NextResponse.json(NO_ASSET, { status: 404 }); // not the user's, or removed in between
    return NextResponse.json({ asset });
  } catch (e) {
    // an extra's ★ / its label cleared, a slot's ★ / use / name, a move with more (400); the slots migration missing (409)
    if (e instanceof AssetRefusal) return e.status === 409 ? notYet(e.message) : bad(e.message);
    return failed(e);
  }
}

export async function DELETE(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = await req.json().catch(() => null);
  const id = readUuid(isObj(body) ? body.id : undefined);
  if (!id) return NextResponse.json(NO_ASSET, { status: 404 });
  try {
    // a removed default passes to the next by sort (a slot's passes nothing on); the R2 file stays
    const { value: gone, trash } = await withTrashReceipt(() => deleteCharacterAsset(createAdminClient(), user.id, id));
    if (!gone) return NextResponse.json(NO_ASSET, { status: 404 });
    return NextResponse.json({ ok: true, trash });
  } catch (e) {
    return failed(e);
  }
}
