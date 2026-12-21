// Characters — CLIENT-SAFE: the types, the /api/characters fetchers, characterToWan() (a saved character → the plain
// WanCharacter a Wan 3.0 job takes: pictures + a name and a gender) and resolveOutfit(). No Node built-ins, no server
// Supabase here — the service-role reads live in src/lib/charactersServer.ts.
//
// A character's pictures have four kinds: face / body / expressions / extra. One per role is the ★ default (a partial
// unique index) and a job uses the defaults. Outfits and backgrounds live in the account-wide wardrobe (wardrobe.ts): a
// character points at one outfit as its default; a job wears it unless it picks another or none, and uses a background
// only when one is picked.
//
// pickAsset() is THE rule for which picture a consumer gets (shared by the workflow character node and the MCP's Wan
// job): the picture tagged with that model (exact, else the longest family prefix), else the one tagged with the
// model's kind, else the ★ default when untagged, else the first untagged, else the ★ / first whatever its tag (a tag
// never takes a picture out of a job).
//
// Slots (characterSlots.ts): 18 numbered reference pictures; 01 is the face ★, 08 the body ★, every other slot an extra
// labelled with the slot's name — so pickAsset / defaultAsset / characterToWan take 01 / 08 unchanged. Optional fields
// are absent when not read (the column missing). fetchCharacters() reads through the client cache; every writer drops
// it before it resolves.

import { FACE_SLOT, isSlot } from "@/lib/characterSlots";
import {
  WanJobError,
  type WanCharacter,
  type WanGender,
  type WanPic,
  type WanRatio,
  type WanResolution,
} from "@/lib/wan/types";
import { apiCall, type ApiMethod } from "@/lib/apiCall";
import { cachedFetch, invalidate } from "@/lib/clientCache";
import { CHARACTERS_READ_PATH, isCharactersAnswer, takeCharactersEarly } from "@/lib/early/charactersEarly";
import { dropCharacterEarly } from "@/lib/early/characterEarly";
import { wardrobePic, type WardrobeItem } from "@/lib/wardrobe";
import type { BodyLook } from "@/lib/bodyLook";
import type { StoredLook } from "@/lib/characterSwap/look";
import type { Krea2CharacterConfig } from "@/lib/krea2/loras";
import type { MarketKey } from "@/lib/markets";
import { offerUndo } from "@/lib/trash/undo";

/** A character picture's KIND (character_assets.role). Four kinds only — a new kind of picture is an `extra` with a
 *  label (1–80; never the ★). Old sheet roles (solo / full) read as extras (readAssetRow). */
export type CharacterRole = "face" | "body" | "expressions" | "extra";
/** every kind a character picture can have (the routes, the MCP's character_* tools, the character page) */
export const CHARACTER_ROLES: readonly CharacterRole[] = ["face", "body", "expressions", "extra"];
/** the three kinds with a ★ default — and the three positions a job has (Wan / Seedance uploads, the Image mode):
 *  Face · Body · Expressions. A position, not a kind — any picture of hers may sit in any; the kind only sets the default. */
export type JobRole = "face" | "body" | "expressions";
export const JOB_ROLES: readonly JobRole[] = ["face", "body", "expressions"];
/** the kind every other picture of hers is */
export const EXTRA_ROLE = "extra" as const;
/** CA1 (2026-12-13): the stored kind of her CANDID PHOTOS — very good real-looking photos of her (our generations, or
 *  imported pictures) kept as examples of her. Not a reference kind: a candid photo is never the ★, sits in no slot,
 *  needs no label and is never a job's default; the readers keep them apart (`candids`, never in `assets`). */
export const CANDID_ROLE = "candid" as const;
/** what character_assets.role holds: her reference kinds, or a candid photo */
export type AssetRole = CharacterRole | typeof CANDID_ROLE;
/** every stored kind (the add route's check) */
export const ASSET_ROLES: readonly AssetRole[] = [...CHARACTER_ROLES, CANDID_ROLE];
export const isCandidRole = (role: unknown): boolean => role === CANDID_ROLE;
/** one candid photo's name in the Studio (its tile, the bar) */
export const CANDID_LABEL = "Candid photo";
/** what an add to Candid photos answers until supabase/2026-12-13-candid-photos.sql is applied (GET
 *  /api/characters/roles says it before anything is uploaded) */
export const CANDIDS_MIGRATION = "the candid photos migration is not applied yet (supabase/2026-12-13-candid-photos.sql)";
/** a candid photo never holds a ★ nor a slot (the writers refuse it) */
export const CANDID_NO_DEFAULT = "A candid photo is never her main picture.";
export const CANDID_NO_SLOT = "A candid photo stays among her candid photos.";
/** what an upload to Extras answers until supabase/phase-bp-extras.sql is applied */
export const EXTRAS_MIGRATION = "the extras migration is not applied yet";
/** an extra without a label (the add / update writers refuse it) */
export const EXTRA_NEEDS_LABEL = "An extra needs a label.";
/** an extra never holds a ★ (the writers refuse it) */
export const EXTRA_NO_DEFAULT = "An extra is never the main picture: only a face, a body and an expression sheet have one.";
/** the old sheet roles a row may still carry → the label it reads as (an extra) */
export const LEGACY_EXTRA_LABELS: Readonly<Record<string, string>> = { solo: "Solo sheet", full: "Full sheet" };
/** what a slot (or a no-background copy) answers until supabase/phase-cf-character-asset-slots.sql is applied — a 409,
 *  nothing written (GET /api/characters/roles says it before anything is uploaded) */
export const SLOTS_MIGRATION = "the slots migration is not applied yet (supabase/phase-cf-character-asset-slots.sql)";
/** the writers' words for a slot's fixed fields (the route answers 400, the MCP a refusal) */
export const SLOT_NO_DEFAULT = "A slot's ★ is fixed: 01 is her main face and 08 her main body — put the picture in 01 or 08 instead.";
export const SLOT_NO_USE = "A slot serves every model: its use stays any (move it to Extras to tag it for one).";
export const SLOT_NO_LABEL = "A slot's name is fixed: move it to Extras to name it.";
/** a picture of no slot asked for the ★ 01 / 08 hold */
export const SLOT_HOLDS_STAR: Readonly<Record<"face" | "body", string>> = {
  face: "Slot 01 holds her main face: put the picture in 01 instead (the ★ follows the slot).",
  body: "Slot 08 holds her main body: put the picture in 08 instead (the ★ follows the slot).",
};
/** A character's defaults for her videos. `body`: her saved look (bodyLook.ts), prefilled wherever a run starts with
 *  her; absent / null = picture only (a writer's null clears it). `look` (CSW6): her words in the Character swap prompt
 *  (characterSwap/look.ts — hair, figure, …); absent = Aria's; a writer's null clears it. */
/** `ct_model` (CT1, 2026-12-05): her exact Content Tracker model name, picked once when her agency names match none
 *  (POST /api/ct-export/model is its only writer; every other writer keeps it).
 *  `krea2` (K2, 2026-12-06): her Krea 2 trigger word and ordered Hugging Face LoRA chain (editable on the character page).
 *  `card_cover` (2026-12-13): her card's picture on the /characters grid — display only, on our storage, written only by
 *  scripts/character-covers.mts (characterCover.ts); every other settings writer keeps it.
 *  `market` (MK1, 2026-12-21): the country her content is made for (markets.ts) — her flag; written by her page's Market
 *  row (given = checked, null = cleared, absent = kept). */
export type CharacterSettings = { resolution?: WanResolution; ratio?: WanRatio; describe?: boolean; body?: BodyLook | null; look?: StoredLook | null; ct_model?: string | null; krea2?: Krea2CharacterConfig | null; card_cover?: string | null; market?: MarketKey | null };
export type Character = {
  id: string;
  user_id: string;
  name: string;
  gender: WanGender;
  template_id: string | null;
  notes: string;
  extra: string;
  settings: CharacterSettings;
  /** the wardrobe outfit (wardrobe_items.id) a job wears unless it picks another; null = none */
  default_outfit_id: string | null;
  /** the thumbnail: a picture for DISPLAY only — never a reference, never sent to Wan. Our R2 URL under
   *  characters/{user}/{character}/. Shown only while slot 01 is empty (characterAvatar). */
  avatar_url: string | null;
  /** the agency's model names for this character, as the agency spells them, in the order added; one name belongs to at
   *  most one of the user's characters (case-insensitive — the trigger refuses a second). Absent = not read. */
  agency_names?: string[];
  /** her height in cm (100–220); null = not given; absent = not read */
  height_cm?: number | null;
  /** her turn — null = none; absent = not read */
  turn?: CharacterTurn | null;
  /** her templates — a template's key (characterSlots SLOT_TEMPLATES) → its picture's URL on our storage; null = none;
   *  absent = not read */
  templates?: Record<string, string> | null;
  created_at: string;
  updated_at: string;
};
/** her turn — `frames` pictures `${base}/00.webp` … , each `width` × `height` (60 frames, 6° apart); `videos` = her 360°
 *  turnaround videos on our storage (VID1, 2026-12-12: optional, a jsonb key — absent = none) */
export type CharacterTurn = { base: string; frames: number; width: number; height: number; videos?: CharacterTurnVideo[] };
/** one 360° video of her: the stored original (never re-encoded), an optional first-frame poster, its label; `h264` (VID2)
 *  = an optional derived H.264 copy beside it (8-bit 4:2:0, faststart) that every browser decodes — the original stays */
export type CharacterTurnVideo = { url: string; poster?: string; label: string; h264?: string };
export type CharacterAsset = {
  id: string;
  character_id: string;
  role: CharacterRole;
  url: string;
  name: string | null;
  width: number | null;
  height: number | null;
  is_default: boolean;
  sort: number;
  created_at: string;
  /** what the picture is for — 'any' (default) · 'video' · 'image' · a model id (a family prefix on "/" boundaries, e.g.
   *  'alibaba/wan-3.0-prime'); absent = 'any' */
  for_use?: string;
  /** a short name the user or the agent gives the picture (≤ 80), e.g. "28 Sep sheet"; null = none */
  label?: string | null;
  /** the PERSON who added it (team.ts actorOf); null = not recorded; absent = not read. Shown only in her reference's
   *  lightbox, in team mode. */
  added_by?: string | null;
  /** the reference slot it sits in, 1–18 — 01 = the face ★, 08 = the body ★, every other an extra labelled with the
   *  slot's name; null = not in a slot; absent = not read. Read it with slotOfAsset(). */
  slot?: number | null;
  /** its no-background copy (our storage, under her folder); null = none yet (a tile shows the original); absent = not
   *  read. Jobs send `url`, the original. */
  nobg_url?: string | null;
};
/** the slot a picture of hers sits in (1–18), else null */
export const slotOfAsset = (a: Pick<CharacterAsset, "slot">): number | null => (isSlot(a.slot) ? a.slot : null);

/** A template is a composed sheet (several views of her in one picture), not a single reference picture. Her made
 *  templates live in `characters.templates`; an extra counts as one when its label (else its file name) says "sheet" or
 *  "template" — "Solo sheet", "Faces sheet", "28 Sep sheet", "Bust-up template". A picture in a slot never is. */
const TEMPLATE_WORD_RE = /\b(sheet|template)s?\b/i;
export const isTemplateLabel = (label: string | null | undefined): boolean => TEMPLATE_WORD_RE.test(label ?? "");
export const isTemplateAsset = (a: Pick<CharacterAsset, "slot" | "label" | "name">): boolean =>
  slotOfAsset(a) === null && isTemplateLabel(a.label?.trim() || a.name);
/** the label an extra added among her templates gets: as typed when it already says sheet / template, else "… sheet" */
export const templateLabel = (label: string): string => {
  const l = label.trim();
  return isTemplateLabel(l) ? l : `${l || "Her"} sheet`;
};
/** every role key present, each list sorted by sort (then created_at); `default_outfit` = the
 *  wardrobe item default_outfit_id names (the server embeds it; null = none) */
export type CharacterWithAssets = Character & {
  assets: Record<CharacterRole, CharacterAsset[]>;
  /** CA1: her candid photos in their order (sort, then the older) — kept apart from `assets`, so no reference reader
   *  (a job's pictures, her slots, Her photos' References) ever takes one; absent = not read */
  candids?: CandidPhoto[];
  default_outfit: WardrobeItem | null;
};
/** CA1: one of her candid photos — a character_assets row of the kind `candid` (never the ★, in no slot) */
export type CandidPhoto = Omit<CharacterAsset, "role"> & { role: typeof CANDID_ROLE };
/** What a job wears, as wardrobe items the CALLER resolved (resolveOutfit, the batch route):
 *  outfit absent = the character's default outfit, null = none (the clip's clothes stay);
 *  background absent / null = none (the clip's background stays). */
export type CharacterPick = {
  outfit?: WardrobeItem | null;
  background?: WardrobeItem | null;
  /** what consumes the pictures — each role's picture is pickAsset's for it (absent = the ★ defaults) */
  use?: AssetConsumer;
};

/** A name is 1–80 characters (trimmed). */
export const CHARACTER_NAME_MAX = 80;

/** Asset order everywhere: sort, then the older first. */
const byAssetSort = (a: Pick<CharacterAsset, "sort" | "created_at">, b: Pick<CharacterAsset, "sort" | "created_at">): number =>
  a.sort - b.sort || (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0);

/** An empty list for every kind. */
export function emptyAssets(): Record<CharacterRole, CharacterAsset[]> {
  return { face: [], body: [], expressions: [], extra: [] };
}

/** A stored row as the app reads it — a row still carrying an old sheet role (solo / full) reads as an EXTRA: role
 *  "extra", its label or "Solo sheet" / "Full sheet", no ★. Every other row as it is. */
export function readAssetRow<T extends Pick<CharacterAsset, "role" | "label" | "is_default">>(row: T): T {
  const legacy = LEGACY_EXTRA_LABELS[row.role as string];
  if (legacy) return { ...row, role: EXTRA_ROLE, label: row.label?.trim() ? row.label : legacy, is_default: false };
  if (row.role === EXTRA_ROLE && row.is_default) return { ...row, is_default: false };
  return row;
}

/** Asset rows (any order, any character) → per kind, sorted; a legacy sheet row reads as an extra (readAssetRow); rows
 *  with an unknown role are dropped — a candid photo too (candidRowsOf takes those). */
export function groupAssets(rows: readonly CharacterAsset[]): Record<CharacterRole, CharacterAsset[]> {
  const out = emptyAssets();
  for (const raw of rows) {
    const a = readAssetRow(raw);
    if (CHARACTER_ROLES.includes(a.role)) out[a.role].push(a);
  }
  for (const role of CHARACTER_ROLES) out[role].sort(byAssetSort);
  return out;
}

/** CA1: the candid photos among asset rows (any order), sorted (sort, then the older) */
export function candidRowsOf(rows: readonly { role: string }[]): CandidPhoto[] {
  return (rows.filter((r) => isCandidRole(r.role)) as unknown as CandidPhoto[]).sort(byAssetSort);
}
/** CA1: her candid photos (none read → []) */
export const candidsOf = (c: Pick<CharacterWithAssets, "candids"> | null | undefined): CandidPhoto[] => c?.candids ?? [];

/** every picture of hers, each kind in its order (sort, then the older) — face, body, expressions, extras */
export function allAssetsOf(c: Pick<CharacterWithAssets, "assets">): CharacterAsset[] {
  return CHARACTER_ROLES.flatMap((r) => [...(c.assets?.[r] ?? [])].sort(byAssetSort));
}
/** one of her pictures by its id (any kind; case aside), else null */
export function assetById(c: Pick<CharacterWithAssets, "assets"> | null | undefined, id: string | null | undefined): CharacterAsset | null {
  if (!c || !id) return null;
  const low = id.toLowerCase();
  return allAssetsOf(c).find((a) => a.id.toLowerCase() === low) ?? null;
}
/** one of her pictures by its URL (any kind), else null */
export function assetByUrl(c: Pick<CharacterWithAssets, "assets"> | null | undefined, url: string | null | undefined): CharacterAsset | null {
  if (!c || !url) return null;
  return allAssetsOf(c).find((a) => a.url === url) ?? null;
}
/** an extra's label as it shows (never empty for a stored extra — the writers refuse that) */
export const extraLabelOf = (a: Pick<CharacterAsset, "label" | "name">): string => a.label?.trim() || a.name?.trim() || "Extra";

/** The default asset of a role, else the first by sort, else null. */
export function defaultAsset(c: CharacterWithAssets, role: CharacterRole): CharacterAsset | null {
  const list = [...(c.assets?.[role] ?? [])].sort(byAssetSort);
  return list.find((a) => a.is_default) ?? list[0] ?? null;
}

// ── the picker ──

/** `for_use` of a picture no one tagged */
export const FOR_USE_ANY = "any";
/** the kinds a picture can be tagged for (besides a model id) */
export const FOR_USE_KINDS = ["video", "image"] as const;
/** the shape a stored for_use takes (the DB check): letters, digits, . _ / - (1–200) */
export const FOR_USE_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/;
export const ASSET_LABEL_MAX = 80;
/** What consumes the pictures: the model id (a catalog id or a GPU worker id) and its kind (the catalog's output
 *  type). Both absent = nobody in particular → the ★ default. */
export type AssetConsumer = { model?: string | null; kind?: "video" | "image" | "audio" | null };
/** Why a picture won: picked by id / URL · tagged with the model · tagged with the kind · the default (★, or the
 *  first by sort) */
export type PickRule = "picked" | "model" | "kind" | "default";
export type AssetPick = { asset: CharacterAsset; rule: PickRule };

export const forUseOf = (a: Pick<CharacterAsset, "for_use">): string =>
  typeof a.for_use === "string" && a.for_use.trim() ? a.for_use.trim() : FOR_USE_ANY;

/** How well a tag names a model: the tag's length when it is the id or a family prefix of it on a "/" boundary
 *  ("alibaba/wan-3.0-prime" serves "alibaba/wan-3.0-prime/reference-to-video"; "alibaba/wan-3.0" does not serve
 *  "alibaba/wan-3.0-prime/…"), else 0. Case-insensitive (catalog ids carry capitals). */
export function modelMatch(tag: string, model: string): number {
  const t = tag.toLowerCase();
  const m = model.toLowerCase();
  if (t === FOR_USE_ANY || (FOR_USE_KINDS as readonly string[]).includes(t)) return 0;
  return t === m || m.startsWith(`${t}/`) ? t.length : 0;
}

/** THE picker rule (see the header): a role's picture for a consumer, and why. Deterministic: ties go to the ★
 *  default, then sort, then the older. null = the role has no picture. */
export function pickAsset(c: CharacterWithAssets, role: CharacterRole, use: AssetConsumer = {}): AssetPick | null {
  const list = [...(c.assets?.[role] ?? [])].sort(byAssetSort);
  if (!list.length) return null;
  const star = list.find((a) => a.is_default) ?? null;
  // ★ first among equals, the rest in sort order
  const ordered = star ? [star, ...list.filter((a) => a !== star)] : list;
  const model = typeof use.model === "string" ? use.model.trim() : "";
  if (model) {
    let best: CharacterAsset | null = null;
    let score = 0;
    for (const a of ordered) {
      const s = modelMatch(forUseOf(a), model);
      if (s > score) [best, score] = [a, s];
    }
    if (best) return { asset: best, rule: "model" };
  }
  const kind = use.kind ?? null;
  if (kind) {
    const k = ordered.find((a) => forUseOf(a).toLowerCase() === kind);
    if (k) return { asset: k, rule: "kind" };
  }
  if (star && forUseOf(star) === FOR_USE_ANY) return { asset: star, rule: "default" };
  const untagged = list.find((a) => forUseOf(a) === FOR_USE_ANY);
  if (untagged) return { asset: untagged, rule: "default" };
  return { asset: star ?? list[0], rule: "default" };
}

/** The picture that SHOWS a character (cards, headers, the switcher, ⌘K, the Studio, the Feed, History…): slot 01's
 *  ORIGINAL (`url`, never the no-background copy), else her thumbnail (`avatar_url`), else null (her pages then draw
 *  the 01 figure). Display only — a job's face is always defaultAsset(c, "face"). */
export function characterAvatar(c: Pick<CharacterWithAssets, "assets" | "avatar_url">): string | null {
  return allAssetsOf(c).find((a) => slotOfAsset(a) === FACE_SLOT)?.url ?? c.avatar_url ?? null;
}

/** An asset as a job's picture slot: {url, name}. */
const toPic = (a: CharacterAsset): { url: string; name?: string } => (a.name ? { url: a.url, name: a.name } : { url: a.url });

/** The v1 WanCharacter for a job. face = defaultAsset("face") — throws
 *  WanJobError(`${name} needs a face picture first.`) when there is none; body / expressions =
 *  their defaults or absent; outfit = pick.outfit === null ? none : (pick.outfit ?? the
 *  character's default_outfit), absent when there is none; background = pick.background's picture,
 *  else absent — never a default: backgrounds are opt-in per job. It only consumes the items it
 *  is given: resolving an id to an item (and checking it is the user's) is the caller's job. */
export function characterToWan(
  c: CharacterWithAssets,
  pick: CharacterPick = {},
): { character: WanCharacter; background?: WanPic } {
  // with a consumer, each role's picture is the picker's (no consumer = the ★ defaults)
  const role = (r: JobRole) => (pick.use ? (pickAsset(c, r, pick.use)?.asset ?? null) : defaultAsset(c, r));
  const face = role("face");
  if (!face) throw new WanJobError(`${c.name} needs a face picture first.`);
  const character: WanCharacter = { name: c.name, gender: c.gender, face: toPic(face) };
  const body = role("body");
  if (body) character.body = toPic(body);
  const expressions = role("expressions");
  if (expressions) character.expressions = toPic(expressions);
  const outfit = pick.outfit === null ? null : (pick.outfit ?? c.default_outfit ?? null);
  if (outfit) character.outfit = wardrobePic(outfit);
  return pick.background ? { character, background: wardrobePic(pick.background) } : { character };
}

/** The outfit a job wears, as an item: pickId null = none; an id = that outfit when it is in
 *  `wardrobe` (kind outfit); absent — or an id that is no longer there — = the character's default
 *  outfit (null when it has none, or when there is no character). */
export function resolveOutfit(
  c: CharacterWithAssets | null,
  wardrobe: readonly WardrobeItem[],
  pickId?: string | null,
): WardrobeItem | null {
  if (pickId === null) return null;
  const picked = pickId ? wardrobe.find((i) => i.id === pickId && i.kind === "outfit") : undefined;
  return picked ?? c?.default_outfit ?? null;
}

// ── fetchers (client) ──

export type NewCharacter = {
  name: string;
  gender: WanGender;
  notes?: string;
  extra?: string;
  settings?: CharacterSettings;
};
/** Only the fields given change; `settings` replaces the stored settings object as a whole; `default_outfit_id` must be
 *  one of the user's wardrobe OUTFITS (null clears it); `avatar_url` must be our R2 URL under the character's folder —
 *  upload it with the refs scope (null clears it). */
export type CharacterPatch = Partial<
  Pick<Character, "name" | "gender" | "notes" | "extra" | "settings" | "default_outfit_id" | "avatar_url" | "agency_names">
>;
export type NewCharacterAsset = {
  characterId: string;
  /** required unless `slot` is given (a slot sets it) */
  role?: CharacterRole;
  /** the R2 URL uploadFile(file, { scope: { kind: "refs", characterId } }) returned */
  url: string;
  name?: string | null;
  width?: number | null;
  height?: number | null;
  /** make it the role's default (the first asset of a role always becomes the default; never an extra) */
  makeDefault?: boolean;
  /** the picture's label — REQUIRED for an extra (1–80, one line) */
  label?: string | null;
  /** the slot it goes into (1–18) — its kind, ★, label and use follow the slot; a filled slot → it goes to Extras as
   *  "{name} 2" (the answer's `placed`), unless `replace` */
  slot?: number;
  /** with `slot` — it takes the slot and the picture there leaves (its row is removed; the file stays). An asset id
   *  replaces only that picture (another in the slot by then stays, and the new one goes to Extras); `true` = whoever is
   *  there */
  replace?: boolean | string;
  /** its no-background copy, uploaded to her folder first (the same scope) */
  nobgUrl?: string | null;
};
/** where an add landed — its slot, or Extras; `replaced` = the asset id that left the slot (a replace) */
export type AddedCharacterAsset = { asset: CharacterAsset; placed?: "slot" | "extras"; replaced?: string };

/** One call to the characters API → its JSON; a failure throws the route's `error` text. */
const call = <T>(method: ApiMethod, url: string, body?: unknown) => apiCall<T>(method, url, body, "characters");

/** The list's key in the client cache. The wardrobe writers drop it too (src/lib/wardrobe.ts): the list
 *  embeds each character's default outfit. */
export const CHARACTERS_KEY = "characters";

/** A write: the cached list is dropped whatever the answer (a write may have landed although its answer
 *  was lost), before the caller hears back — the read it does next is fresh. C1 / C2: the early reads (the list, her
 *  Made with page — lib/early/characterEarly.ts) are dropped at its start and again when it answers (a press while it
 *  was in flight read too early), the marks left. */
const write = <T>(method: ApiMethod, url: string, body: unknown) => {
  dropCharacterEarly();
  return call<T>(method, url, body).finally(() => {
    dropCharacterEarly();
    invalidate(CHARACTERS_KEY);
  });
};
/** the same for a character write whose words live elsewhere (CA2: lib/ctExport/photosClient.ts) */
export { write as characterWrite };

/** The user's characters, newest first, assets grouped by role, default outfit embedded. Through the client cache:
 *  callers at the same moment share one GET; a list read in the last 15 s answers at once, an older one answers at once
 *  and is read again behind; once the window lost focus the next call waits for a fresh read. A copy of the list — a
 *  caller may reorder it. */
export async function fetchCharacters(): Promise<CharacterWithAssets[]> {
  const list = await cachedFetch(CHARACTERS_KEY, () => readCharacterList(), { focusFresh: true });
  return list.slice();
}

/** fetchCharacters' read: the document's early list when a document load of /history or of one character's page
 *  (C1, lib/early/characterEarly.ts) started one (taken once, under 10 s, a clean answer only — lib/early/
 *  charactersEarly.ts), else the GET (CHARACTERS_READ_PATH, the boot's URL). With nothing early (every other page) it is
 *  the GET alone, as before. `host` is for the golden. */
export async function readCharacterList(host?: Record<string, unknown>): Promise<CharacterWithAssets[]> {
  const early = host ? takeCharactersEarly(host) : takeCharactersEarly();
  const got = early ? await early.catch(() => null) : null;
  if (isCharactersAnswer(got)) return got.characters as CharacterWithAssets[];
  return (await call<{ characters?: CharacterWithAssets[] }>("GET", CHARACTERS_READ_PATH)).characters ?? [];
}

export async function createCharacter(input: NewCharacter): Promise<CharacterWithAssets> {
  return (await write<{ character: CharacterWithAssets }>("POST", "/api/characters", input)).character;
}

export async function updateCharacter(id: string, patch: CharacterPatch): Promise<CharacterWithAssets> {
  return (await write<{ character: CharacterWithAssets }>("PATCH", "/api/characters", { ...patch, id })).character;
}

/** Its assets go with it; the videos stay (their character_id becomes null); R2 files stay;
 *  its default outfit stays in the wardrobe. */
export async function deleteCharacter(id: string): Promise<void> {
  offerUndo(await write<{ ok: true; trash?: string[] }>("DELETE", "/api/characters", { id }));
}

export async function addCharacterAsset(input: NewCharacterAsset): Promise<CharacterAsset> {
  return (await write<{ asset: CharacterAsset }>("POST", "/api/characters/assets", input)).asset;
}

/** CA1: one of her candid photos — a file uploaded to her folder (`url`, uploadFile's refs scope), or one of the account's
 *  own pictures on our storage (`copyFrom`: a generation — the server copies it into her folder byte for byte and records
 *  the copy; the same picture again answers the candid photo she has). */
export type NewCandidPhoto = { characterId: string; name?: string | null; width?: number | null; height?: number | null } & ({ url: string } | { copyFrom: string });
export async function addCandidPhoto(input: NewCandidPhoto): Promise<CandidPhoto> {
  return (await write<{ asset: CandidPhoto }>("POST", "/api/characters/assets", { ...input, role: CANDID_ROLE })).asset;
}

/** Make an asset its role's default (the previous default is unset). */
export async function setDefaultAsset(id: string): Promise<CharacterAsset> {
  return (await write<{ asset: CharacterAsset }>("PATCH", "/api/characters/assets", { id, isDefault: true })).asset;
}

/** what a picture is for (`for_use`: 'any' · 'video' · 'image' · a model id) and its label (null = none). */
export async function setAssetUse(id: string, change: { for_use?: string; label?: string | null }): Promise<CharacterAsset> {
  return (await write<{ asset: CharacterAsset }>("PATCH", "/api/characters/assets", { id, ...change })).asset;
}

/** a picture added to a slot (or with its copy) — and where it landed (addCharacterAsset answers the asset alone). */
export async function addSlotAsset(input: NewCharacterAsset & { slot: number }): Promise<AddedCharacterAsset> {
  return write<AddedCharacterAsset>("POST", "/api/characters/assets", input);
}

/** put a picture in a slot (1–18: an empty one, it moves in; a filled one, the two swap — the picture there becomes an
 *  extra under the slot's name), or null = Move to Extras. */
export async function setAssetSlot(id: string, slot: number | null): Promise<CharacterAsset> {
  return (await write<{ asset: CharacterAsset }>("PATCH", "/api/characters/assets", { id, slot })).asset;
}

/** a picture's no-background copy (uploaded to her folder first; null = none). */
export async function setAssetCopy(id: string, nobgUrl: string | null): Promise<CharacterAsset> {
  return (await write<{ asset: CharacterAsset }>("PATCH", "/api/characters/assets", { id, nobgUrl })).asset;
}

/** Remove an asset (the R2 file stays); a removed default passes to the next by sort. */
export async function removeAsset(id: string): Promise<void> {
  offerUndo(await write<{ ok: true; trash?: string[] }>("DELETE", "/api/characters/assets", { id }));
}
