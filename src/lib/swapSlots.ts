// Swap slots (docs/SWAP_QWEN21.md, docs/SWAP_PROMPT.md §1) — SERVER ONLY. The pictures of ONE swap
// in <imageN> order, resolved by one function for every caller that must agree on them: the prompt
// route (POST /api/swap/prompt — what Gemini sees) and startSwapJob (what the graph wires, on both
// the prompt path and the one-click task path, where it also feeds Gemini). Gemini and Qwen must
// see the same pictures in the same order, so that <image3> means the same picture to both.
//   1 canvas · 2 head (the character's DEFAULT face) · 3 body · 4 expressions ·
//     — or, per role, the version the caller picked (`refAssets`, 2026-09-29: the Image tab's own
//     pick, remembered per character in the browser; the character's ★ defaults — Wan's — stay) ·
//   5 clothing (a wardrobe OUTFIT of the user, when one is named; absent / null / "" = none — the
//     canvas clothes stay) · then the extras (≤ 5).
//   Bulk › Photos (docs/BULK_SWAP.md, 2026-09-29) runs a batch's SNAPSHOT instead (`refsOverride`):
//     the three character pictures by the snapshot's ids — a picture removed since runs the
//     snapshot's URL instead of being refused (R2 files stay) — and the snapshot's clothing and
//     extras by URL, as they are (no wardrobe read; `outfitId` / `extraUrls` are ignored).
// AR1 (2026-10-24): the references are a CHOICE — face (required: Qwen 2.1's head swap is built on it), body,
//   expressions, solo, full (the two sheet roles), each picked by id, a role given as null sent as nothing; a face /
//   body / expressions left out is her ★ default when she has one (else not sent — only the face is refused); a solo /
//   full left out is not sent (they go only when picked). The order stays fixed for what goes: canvas, head, body,
//   expressions, solo, full, clothing, extras, numbered 1..N with no gaps (swapGraph.swapRefsOf), ≤ 10 in all.
// Checks, in this order, each a refusal in the words the user reads (the routes answer 400):
//   the character is one of the user's ("character not found"); a picked asset is one of THIS
//   character's with THAT role ("That body picture isn't Aria's"); its three pictures (picked or
//   default) exist (the missing one is named) and are on our storage; the outfit is a wardrobe outfit of the user
//   ("outfit not found") on our storage; the extras are a list of ≤ 5 URLs on our storage; the
//   canvas is on our storage. Nothing is fetched here — isOwnStorageUrl is the SSRF guard, and
//   writeSwapPrompt re-checks every URL in front of its fetches.

import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultAsset, type CharacterAsset, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { getCharacterForUser } from "@/lib/charactersServer";
import { isOwnStorageUrl } from "@/lib/media";
import { SWAP_LIMITS, SWAP_NO_FACE } from "@/lib/swapGraph";
import { getWardrobeItemForUser } from "@/lib/wardrobeServer";

/** extras after the clothing (the clothing + these fill SWAP_LIMITS.extraRefs = slots 5–10) */
export const MAX_SWAP_EXTRAS = SWAP_LIMITS.extraRefs - 1;

export type SwapSlotRole = "canvas" | "head" | "body" | "expressions" | "solo" | "full" | "clothing" | "extra";
/** One picture: its <imageN> number, what it is, our R2 URL. */
export type SwapSlot = { n: number; role: SwapSlotRole; url: string };
/** The references as the row keeps them (params.swap.refs) — AR1: only what went (body / expressions optional, the
 *  sheets when picked). */
export type SwapRefs = { head: string; body?: string; expressions?: string; solo?: string; full?: string; clothing?: string; extras?: string[] };
/** The character pictures' roles a caller may pick a version for (AR1: + the two sheet roles). */
export type SwapRefRole = "face" | "body" | "expressions" | "solo" | "full";
/** A picked version per role (character_assets ids). Left out: face / body / expressions = the ★ default, solo / full
 *  = not sent; null = not sent (AR1 — body / expressions / solo / full; a null face is ignored: it is required). */
export type SwapRefAssets = Partial<Record<SwapRefRole, string | null>>;
/** Which asset each picture that went used (params.swap.refAssets) — AR1: only the roles that went. */
export type SwapRefAssetIds = Partial<Record<SwapRefRole, string>>;
/** A Bulk › Photos batch's SNAPSHOT of the pictures (docs/BULK_SWAP.md): the URLs every photo runs,
 *  taken as they are — each one on our storage (checked here). Given with `refAssets` naming all
 *  three roles (the ids the snapshot came from): per role, an id still THIS character's asset of
 *  that role runs that asset; an id no longer found runs the snapshot's URL (the id is kept). The
 *  clothing (`clothing` + the `outfitId` it came from; null / absent = none) and the `extras` are
 *  the snapshot's — the wardrobe is not read, so an outfit removed since still runs its picture. */
export type SwapRefsOverride = {
  head: string;
  body: string;
  expressions: string;
  clothing?: string | null;
  outfitId?: string | null;
  extras?: string[];
};

const PICK_ROLES: readonly SwapRefRole[] = ["face", "body", "expressions", "solo", "full"];
/** The body's `refAssets` (both routes): absent / null → undefined; an object whose keys are among face / body /
 *  expressions / solo / full and whose values are ids (non-empty text, ≤ 64) or null (not sent — a null face is
 *  dropped: the face is required) → it; anything else → false (the route answers 400). */
export function parseRefAssets(v: unknown): SwapRefAssets | undefined | false {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "object" || Array.isArray(v)) return false;
  const out: SwapRefAssets = {};
  const entries = Object.entries(v as Record<string, unknown>);
  if (entries.length > PICK_ROLES.length) return false;
  for (const [k, id] of entries) {
    if (!(PICK_ROLES as readonly string[]).includes(k)) return false;
    if (id === null) {
      if (k !== "face") out[k as SwapRefRole] = null;
      continue;
    }
    if (typeof id !== "string" || !id || id.length > 64) return false;
    out[k as SwapRefRole] = id;
  }
  return out;
}

export type SwapSlotsInput = {
  characterId: unknown;
  canvasUrl: unknown;
  /** a wardrobe outfit of the user → <image5>; absent / null / "" = none */
  outfitId?: unknown;
  /** ≤ 5 URLs on our storage, after the clothing */
  extraUrls?: unknown;
  /** a picked version per role (character_assets ids of THIS character with THAT role); face / body /
   *  expressions left out = the ★ default, solo / full left out = not sent, null = not sent (AR1; parseRefAssets
   *  checks the shape) */
  refAssets?: SwapRefAssets;
  /** Bulk › Photos: the batch's snapshot (see SwapRefsOverride) — `refAssets` must then name all
   *  three roles; `outfitId` / `extraUrls` are ignored */
  refsOverride?: SwapRefsOverride;
};

export type SwapSlots = {
  character: CharacterWithAssets;
  canvasUrl: string;
  refs: SwapRefs;
  /** the asset each character picture that went used, picked or default (params.swap.refAssets) */
  refAssetIds: SwapRefAssetIds;
  /** the outfit's picture and id (null = none) */
  clothing: string | null;
  outfitId: string | null;
  extras: string[];
  /** every picture in <imageN> order — what writeSwapPrompt takes, and the prompt route answers */
  slots: SwapSlot[];
  /** the graph's refs after the character's pictures (buildSwapGraph extraUrls / extraLabels): clothing first */
  graphExtras: { urls: string[]; labels: string[] };
};

/** the refs, in <image2>… order, and how a missing one is named (AR1: + the two sheets, which go only when picked) */
const REF_ROLES: { role: CharacterRole; slot: "head" | "body" | "expressions" | "solo" | "full"; word: string; byDefault: boolean }[] = [
  { role: "face", slot: "head", word: "face", byDefault: true },
  { role: "body", slot: "body", word: "body", byDefault: true },
  { role: "expressions", slot: "expressions", word: "expressions", byDefault: true },
  { role: "solo", slot: "solo", word: "solo sheet", byDefault: false },
  { role: "full", slot: "full", word: "full sheet", byDefault: false },
];

/** The pictures of one swap for this user (see the header). A refusal is { ok: false, error };
 *  a database read that fails throws (the callers answer 500). */
export async function resolveSwapSlots(
  admin: SupabaseClient,
  userId: string,
  input: SwapSlotsInput,
): Promise<{ ok: true; value: SwapSlots } | { ok: false; error: string }> {
  const refuse = (error: string) => ({ ok: false as const, error });

  // the character and its pictures: the picked version of a role, else its ★ default (face / body / expressions)
  const character = typeof input.characterId === "string" && input.characterId
    ? await getCharacterForUser(admin, userId, input.characterId)
    : null;
  if (!character) return refuse("character not found");
  const ov = input.refsOverride;
  const own: Partial<Record<"head" | "body" | "expressions" | "solo" | "full", string>> = {};
  const used: SwapRefAssetIds = {};
  for (const { role, slot, word, byDefault } of REF_ROLES) {
    const want = input.refAssets?.[role as SwapRefRole];
    // a Bulk › Photos snapshot names the three pictures by id (the sheets never ride in one)
    if (ov && !want && byDefault) return refuse("A snapshot of the pictures needs the id of every picture.");
    if (ov && !byDefault) continue;
    // AR1: null = not sent (the face cannot be left out — parseRefAssets drops a null face)
    if (want === null && role !== "face") continue;
    let a: Pick<CharacterAsset, "id" | "url"> | null;
    if (want) {
      // a picked version: one of THIS character's assets of THAT role (the assets came with the
      // user-scoped character read, so another user's id is never found either)
      a = (character.assets?.[role] ?? []).find((x) => x.id.toLowerCase() === want.toLowerCase()) ?? null;
      // a batch snapshot whose picture was removed since: the snapshot's URL, under its old id
      if (!a && ov && (slot === "head" || slot === "body" || slot === "expressions")) a = { id: want, url: ov[slot] };
      if (!a) return refuse(`That ${word} picture isn't ${character.name}'s`);
    } else {
      if (!byDefault) continue; // a sheet goes only when picked
      a = defaultAsset(character, role);
      if (!a) {
        if (role === "face") return refuse(`${character.name} has no face picture yet — ${SWAP_NO_FACE}`);
        continue; // AR1: no body / expressions picture = none sent
      }
    }
    if (!isOwnStorageUrl(a.url)) return refuse(`${character.name}'s ${word} picture is not in our storage.`);
    own[slot] = a.url;
    used[role as SwapRefRole] = a.id;
  }
  const refAssetIds = used;

  // the outfit (the clothing ref) and the extras
  let clothing: string | null = null;
  let outfitId: string | null = null;
  const oid = ov ? undefined : input.outfitId;
  if (ov?.clothing) {
    // the snapshot's clothing, as it is: the wardrobe is not read again
    if (!isOwnStorageUrl(ov.clothing)) return refuse("The outfit picture is not in our storage.");
    clothing = ov.clothing;
    outfitId = ov.outfitId ?? null;
  } else if (oid !== undefined && oid !== null && oid !== "") {
    if (typeof oid !== "string") return refuse("outfitId must be text.");
    const item = await getWardrobeItemForUser(admin, userId, oid, "outfit");
    if (!item) return refuse("outfit not found");
    if (!isOwnStorageUrl(item.url)) return refuse("The outfit picture is not in our storage.");
    clothing = item.url;
    outfitId = item.id;
  }
  const rawExtras = (ov ? ov.extras : input.extraUrls) ?? [];
  if (!Array.isArray(rawExtras) || !rawExtras.every((u) => typeof u === "string")) {
    return refuse("The extra pictures must be a list of URLs.");
  }
  const extras = rawExtras as string[];
  if (extras.length > MAX_SWAP_EXTRAS) return refuse(`At most ${MAX_SWAP_EXTRAS} extra pictures.`);
  if (!extras.every((u) => isOwnStorageUrl(u))) return refuse("An extra picture is not in our storage.");

  // the canvas
  if (!isOwnStorageUrl(input.canvasUrl)) return refuse("The canvas picture is not in our storage.");
  const canvasUrl = input.canvasUrl;

  const head = own.head as string;
  const slots: SwapSlot[] = [];
  const add = (role: SwapSlotRole, url: string) => slots.push({ n: slots.length + 1, role, url });
  add("canvas", canvasUrl);
  add("head", head);
  for (const role of ["body", "expressions", "solo", "full"] as const) if (own[role]) add(role, own[role] as string);
  if (clothing) add("clothing", clothing);
  for (const u of extras) add("extra", u);
  if (slots.length > SWAP_LIMITS.pictures) return refuse(`At most ${SWAP_LIMITS.pictures} pictures in all, the photo included — ${slots.length} were picked.`);

  return {
    ok: true,
    value: {
      character,
      canvasUrl,
      refAssetIds,
      refs: {
        head,
        ...(own.body ? { body: own.body } : {}),
        ...(own.expressions ? { expressions: own.expressions } : {}),
        ...(own.solo ? { solo: own.solo } : {}),
        ...(own.full ? { full: own.full } : {}),
        ...(clothing ? { clothing } : {}),
        ...(extras.length ? { extras: [...extras] } : {}),
      },
      clothing,
      outfitId,
      extras: [...extras],
      slots,
      graphExtras: {
        urls: [...(clothing ? [clothing] : []), ...extras],
        labels: [...(clothing ? ["clothing"] : []), ...extras.map(() => "")],
      },
    },
  };
}
