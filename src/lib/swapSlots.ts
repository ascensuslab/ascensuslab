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
//   expressions, each picked by id, a role given as null sent as nothing; a face / body / expressions left out is her ★
//   default when she has one (else not sent — only the face is refused). The order stays fixed for what goes: canvas,
//   head, body, expressions, clothing, extras, numbered 1..N with no gaps (swapGraph.swapRefsOf), ≤ 10 in all.
// EX1 (2026-10-25 — opus5-changes/2026-10-25-extras/BRIEFS.md): the three slots are POSITIONS — a picked id may be ANY
//   picture of hers (her full sheet in the Face slot), its kind and label ride on the slot (the writer's sheet says it:
//   "kind ≠ slot"); her extras (`extraAssets`: ids of her extra pictures, with their labels) go after the clothing,
//   before the extras by URL, ≤ 5 together. AR1's solo / full keys are gone (a refAssets naming them is read without
//   them — the sheets are extras now).
// Checks, in this order, each a refusal in the words the user reads (the routes answer 400):
//   the character is one of the user's ("character not found"); a picked asset is one of THIS
//   character's ("That body picture isn't Aria's"); her extras are hers and extras; its three pictures (picked or
//   default) exist (the missing one is named) and are on our storage; the outfit is a wardrobe outfit of the user
//   ("outfit not found") on our storage; the extras are a list of ≤ 5 URLs on our storage; the
//   canvas is on our storage. Nothing is fetched here — isOwnStorageUrl is the SSRF guard, and
//   writeSwapPrompt re-checks every URL in front of its fetches.

import type { SupabaseClient } from "@supabase/supabase-js";
import { EXTRA_ROLE, assetById, defaultAsset, extraLabelOf, type CharacterAsset, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { getCharacterForUser } from "@/lib/charactersServer";
import { isOwnStorageUrl } from "@/lib/media";
import { SWAP_LIMITS, SWAP_NO_FACE } from "@/lib/swapGraph";
import type { SheetPicture } from "@/lib/swap/sheet";
import { getWardrobeItemForUser } from "@/lib/wardrobeServer";

/** extras after the clothing (the clothing + these fill SWAP_LIMITS.extraRefs = slots 5–10) */
export const MAX_SWAP_EXTRAS = SWAP_LIMITS.extraRefs - 1;

export type SwapSlotRole = "canvas" | "head" | "body" | "expressions" | "clothing" | "extra";
/** One picture: its <imageN> number, what it is (its slot), our R2 URL; EX1: the kind of the picture when it is one of
 *  hers (face / body / expressions / extra) and an extra's label — the writer's sheet reads them (kind ≠ slot). */
export type SwapSlot = { n: number; role: SwapSlotRole; url: string; kind?: CharacterRole; label?: string };
/** The references as the row keeps them (params.swap.refs) — AR1: only what went (body / expressions optional); EX1:
 *  `extras` = every extra that went, hers first. */
export type SwapRefs = { head: string; body?: string; expressions?: string; clothing?: string; extras?: string[] };
/** The slots a caller may pick a picture for (EX1: any picture of hers in any of them). */
export type SwapRefRole = "face" | "body" | "expressions";
/** A picked picture per slot (character_assets ids of hers, any kind). Left out = the slot kind's ★ default; null = not
 *  sent (AR1 — body / expressions; a null face is ignored: it is required). */
export type SwapRefAssets = Partial<Record<SwapRefRole, string | null>>;
/** Which asset each picture that went used (params.swap.refAssets) — AR1: only the slots that went; EX1: + `extras`,
 *  her extras' ids in the order they went. */
export type SwapRefAssetIds = Partial<Record<SwapRefRole, string>> & { extras?: string[] };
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

const PICK_ROLES: readonly SwapRefRole[] = ["face", "body", "expressions"];
/** EX1: AR1's sheet keys — read as absent (the sheets are her extras now) */
const GONE_KEYS: readonly string[] = ["solo", "full"];
/** The body's `refAssets` (both routes): absent / null → undefined; an object whose keys are among face / body /
 *  expressions and whose values are ids (non-empty text, ≤ 64) or null (not sent — a null face is dropped: the face is
 *  required) → it (EX1: an old `solo` / `full` key is dropped); anything else → false (the route answers 400). */
export function parseRefAssets(v: unknown): SwapRefAssets | undefined | false {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "object" || Array.isArray(v)) return false;
  const out: SwapRefAssets = {};
  const entries = Object.entries(v as Record<string, unknown>).filter(([k]) => !GONE_KEYS.includes(k));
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

/** EX1: a slot as the writer's sheet reads it (src/lib/swap/sheet.ts: its slot, the kind of her picture in it, an extra's
 *  label) */
export function sheetPictureOf(x: Pick<SwapSlot, "role" | "kind" | "label">): SheetPicture {
  return { role: x.role, ...(x.kind ? { kind: x.kind } : {}), ...(x.label ? { label: x.label } : {}) };
}

export type SwapSlotsInput = {
  characterId: unknown;
  canvasUrl: unknown;
  /** a wardrobe outfit of the user → <image5>; absent / null / "" = none */
  outfitId?: unknown;
  /** ≤ 5 URLs on our storage, after the clothing */
  extraUrls?: unknown;
  /** a picked picture per slot (character_assets ids of THIS character — EX1: any kind); left out = the slot kind's ★
   *  default, null = not sent (AR1; parseRefAssets checks the shape) */
  refAssets?: SwapRefAssets;
  /** EX1: her extras (ids of THIS character's extra pictures), after the clothing, before `extraUrls`; ≤ 5 together */
  extraAssets?: unknown;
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

/** the slots, in <image2>… order, and how a missing one is named */
const REF_ROLES: { role: SwapRefRole; slot: "head" | "body" | "expressions"; word: string }[] = [
  { role: "face", slot: "head", word: "face" },
  { role: "body", slot: "body", word: "body" },
  { role: "expressions", slot: "expressions", word: "expressions" },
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
  const own: Partial<Record<"head" | "body" | "expressions", string>> = {};
  /** EX1: what each slot's picture IS (its kind, an extra's label) — a picture by URL (a snapshot's) has none */
  const what: Partial<Record<"head" | "body" | "expressions", { kind: CharacterRole; label?: string }>> = {};
  const used: SwapRefAssetIds = {};
  for (const { role, slot, word } of REF_ROLES) {
    const want = input.refAssets?.[role];
    // a Bulk › Photos snapshot names the three pictures by id
    if (ov && !want) return refuse("A snapshot of the pictures needs the id of every picture.");
    // AR1: null = not sent (the face cannot be left out — parseRefAssets drops a null face)
    if (want === null && role !== "face") continue;
    let a: Pick<CharacterAsset, "id" | "url" | "role" | "label"> | null;
    if (want) {
      // a picked picture: one of THIS character's (EX1: any kind — the slot is a position; the assets came with the
      // user-scoped character read, so another user's id is never found either)
      a = assetById(character, want);
      // a batch snapshot whose picture was removed since: the snapshot's URL, under its old id
      if (!a && ov) a = { id: want, url: ov[slot], role, label: null };
      if (!a) return refuse(`That ${word} picture isn't ${character.name}'s`);
    } else {
      a = defaultAsset(character, role);
      if (!a) {
        if (role === "face") return refuse(`${character.name} has no face picture yet — ${SWAP_NO_FACE}`);
        continue; // AR1: no body / expressions picture = none sent
      }
    }
    if (!isOwnStorageUrl(a.url)) return refuse(`${character.name}'s ${word} picture is not in our storage.`);
    own[slot] = a.url;
    what[slot] = { kind: a.role, ...(a.role === EXTRA_ROLE ? { label: extraLabelOf(a as CharacterAsset) } : {}) };
    used[role] = a.id;
  }
  const refAssetIds = used;

  // EX1: her extras — by id, each one of HER extra pictures (with its label), in the order given
  const herExtras: { id: string; url: string; label: string }[] = [];
  const rawHer = ov ? [] : (input.extraAssets ?? []);
  if (!Array.isArray(rawHer) || !rawHer.every((x) => typeof x === "string" && x.trim())) return refuse("Her extras must be a list of picture ids.");
  for (const id of rawHer as string[]) {
    const a = assetById(character, id.trim());
    if (!a || a.role !== EXTRA_ROLE) return refuse(`That extra isn't ${character.name}'s (an id from her Extras pictures).`);
    if (!isOwnStorageUrl(a.url)) return refuse(`${character.name}'s extra "${extraLabelOf(a)}" is not in our storage.`);
    if (!herExtras.some((x) => x.id === a.id)) herExtras.push({ id: a.id, url: a.url, label: extraLabelOf(a) });
  }
  if (herExtras.length) refAssetIds.extras = herExtras.map((x) => x.id);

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
  if (herExtras.length + extras.length > MAX_SWAP_EXTRAS) return refuse(`At most ${MAX_SWAP_EXTRAS} extra pictures.`);
  if (!extras.every((u) => isOwnStorageUrl(u))) return refuse("An extra picture is not in our storage.");

  // the canvas
  if (!isOwnStorageUrl(input.canvasUrl)) return refuse("The canvas picture is not in our storage.");
  const canvasUrl = input.canvasUrl;

  const head = own.head as string;
  const slots: SwapSlot[] = [];
  const add = (role: SwapSlotRole, url: string, more: { kind?: CharacterRole; label?: string } = {}) => slots.push({ n: slots.length + 1, role, url, ...more });
  add("canvas", canvasUrl);
  add("head", head, what.head);
  for (const role of ["body", "expressions"] as const) if (own[role]) add(role, own[role] as string, what[role]);
  if (clothing) add("clothing", clothing);
  for (const x of herExtras) add("extra", x.url, { kind: EXTRA_ROLE, label: x.label });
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
        ...(clothing ? { clothing } : {}),
        ...(herExtras.length || extras.length ? { extras: [...herExtras.map((x) => x.url), ...extras] } : {}),
      },
      clothing,
      outfitId,
      extras: [...herExtras.map((x) => x.url), ...extras],
      slots,
      graphExtras: {
        urls: [...(clothing ? [clothing] : []), ...herExtras.map((x) => x.url), ...extras],
        labels: [...(clothing ? ["clothing"] : []), ...herExtras.map(() => ""), ...extras.map(() => "")],
      },
    },
  };
}
