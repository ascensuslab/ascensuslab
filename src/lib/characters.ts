// Characters (docs/CHARACTERS_BULK_WAN.md §3 + "Wardrobe (2026-09-25b)") — CLIENT-SAFE: the
// types, the /api/characters fetchers, characterToWan(), which turns a saved character into the
// plain WanCharacter a Wan 3.0 job takes (nothing about the prompt changes: the character is just
// pictures + a name and a gender), and resolveOutfit(). No Node built-ins, no server Supabase
// here — the service-role reads live in src/lib/charactersServer.ts.
//
// A character's own pictures are its three references, by role: face / body / expressions (the
// "refs"). One asset per role is the default (the partial unique index in
// supabase/phase-ab-characters.sql) and a job uses the defaults. Outfits and backgrounds live in
// the account-wide wardrobe library (src/lib/wardrobe.ts): a character points at one outfit as its
// default (default_outfit_id — the server embeds that item as default_outfit); a job wears it
// unless it picks another outfit or none, and uses a background only when one is picked
// (backgrounds are opt-in per job).
//
// References per use (E2, 2026-10-12 — docs/HAIRLINE_PLAN.md E2; Elena needs one expression sheet for pictures and
// another for videos): every picture carries `for_use` ('any' · 'video' · 'image' · a model id, a family prefix on "/"
// boundaries — supabase/phase-ar-asset-for-use.sql) and an optional `label`. pickAsset() is THE rule, shared by the
// workflow character node and the MCP's Wan job (wanJobBuild.ts): for a role and the consuming model — the picture
// tagged with that model (exact, else the longest family prefix), else the one tagged with the model's kind, else the
// ★ default when it is untagged, else the first untagged picture, else the ★ / first whatever its tag (a tag never
// takes a picture out of a job). With every picture 'any' — or no consumer — it is today's defaultAsset.
//
// Instant (2026-10-06, docs/INSTANT.md §1 rule 5): fetchCharacters() reads through the client cache
// (src/lib/clientCache.ts — one GET for every caller at once, the last list answered at once and read
// again behind); every writer below drops it before it resolves, so the read after a write is fresh.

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
import { wardrobePic, type WardrobeItem } from "@/lib/wardrobe";
import type { BodyLook } from "@/lib/bodyLook";

/** A character picture's KIND (character_assets.role). EX1 (2026-10-25 — opus5-changes/2026-10-25-extras/BRIEFS.md;
 *  Daniel: "in the character, there should be face, body, expressions, and like extra … that's where everything else will
 *  go"): four kinds, no other ever again — a new kind of picture is an `extra` with a label (1–80, the E2 `label`
 *  column; never the ★). AR1's two sheet roles (solo / full) folded into extras: supabase/phase-bp-extras.sql converts
 *  them ("Solo sheet" / "Full sheet"); until it runs, the reader shows them as extras (readAssetRow). */
export type CharacterRole = "face" | "body" | "expressions" | "extra";
/** every kind a character picture can have (the routes, the MCP's character_* tools, the character page) */
export const CHARACTER_ROLES: readonly CharacterRole[] = ["face", "body", "expressions", "extra"];
/** the three kinds with a ★ default — and the three SLOTS a job has (Wan / Seedance — compose's uploads — and the
 *  Image mode's positions): Face · Body · Expressions. EX1: a slot is a position, not a kind — any picture of hers may
 *  sit in any slot; the kind only sets the default. */
export type JobRole = "face" | "body" | "expressions";
export const JOB_ROLES: readonly JobRole[] = ["face", "body", "expressions"];
/** EX1: the kind every other picture of hers is */
export const EXTRA_ROLE = "extra" as const;
/** EX1: what an upload to Extras answers until Fable applies supabase/phase-bp-extras.sql */
export const EXTRAS_MIGRATION = "the extras migration is not applied yet";
/** EX1: an extra without a label (the add / update writers refuse it) */
export const EXTRA_NEEDS_LABEL = "An extra needs a label.";
/** EX1: an extra never holds a ★ (the writers refuse it) */
export const EXTRA_NO_DEFAULT = "An extra is never the main picture: only a face, a body and an expression sheet have one.";
/** EX1: the AR1 sheet roles a row may still carry before phase-bp runs → the label it reads as (an extra) */
export const LEGACY_EXTRA_LABELS: Readonly<Record<string, string>> = { solo: "Solo sheet", full: "Full sheet" };
/** A character's defaults for her videos. `body` (V1, 2026-10-14): her saved look — the one-call Video's body inputs
 *  (src/lib/bodyLook.ts), prefilled wherever a run starts with her; absent / null = picture only (a writer's null clears it). */
export type CharacterSettings = { resolution?: WanResolution; ratio?: WanRatio; describe?: boolean; body?: BodyLook | null };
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
  /** the thumbnail (phase-af, "Character thumbnail (2026-09-26)"): a picture for DISPLAY only —
   *  cards, chips, the bar — never a reference, never sent to Wan. Our R2 URL under
   *  characters/{user}/{character}/. null = the default face picture is shown (characterAvatar). */
  avatar_url: string | null;
  /** phase-aq (Hairline U5, D14): the agency's model names for this character, as the agency spells them, in the
   *  order added; one name belongs to at most one of the user's characters (case-insensitive — the trigger refuses a
   *  second). Absent = not read (the column is missing). */
  agency_names?: string[];
  /** K2 (2026-11-06, phase-cf — src/lib/krea2Loras.ts): her identity LoRA for the Krea 2 worker, BY NAME — one of the image's
   *  baked set (KREA2_LORA_IDS); null = none (Krea 2 is not available for her), also when the columns are not read (before
   *  supabase/phase-cf-character-lora.sql — the reads go again without them). Set by an owner only (TEAM_COPY.loraOwnerOnly). */
  lora_name: string | null;
  /** her LoRA's strength_model, 0–2; null = 1 */
  lora_strength: number | null;
  /** the trigger word her Krea 2 prompts start with; null = the LoRA's own (krea2LoraOf(lora_name).trigger) */
  lora_trigger: string | null;
  created_at: string;
  updated_at: string;
};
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
  /** E2 (phase-ar): what the picture is for — 'any' (default) · 'video' · 'image' · a model id (a family prefix on "/"
   *  boundaries, e.g. 'alibaba/wan-3.0-prime'); absent on a row read before phase-ar = 'any' */
  for_use?: string;
  /** E2 (phase-ar): a short name the user or the agent gives the picture (≤ 80), e.g. "28 Sep sheet"; null = none */
  label?: string | null;
  /** WD1 (2026-11-06, phase-cd): the PERSON who added it (the signed-in person / the MCP token's — team.ts actorOf); null = not
   *  recorded (added before WD1); absent = not read (the column missing, or a read that does not carry it). Shown only in her
   *  reference's lightbox, in team mode ("Added by | daniel · 5 Nov"). */
  added_by?: string | null;
};
/** every role key present, each list sorted by sort (then created_at); `default_outfit` = the
 *  wardrobe item default_outfit_id names (the server embeds it; null = none) */
export type CharacterWithAssets = Character & {
  assets: Record<CharacterRole, CharacterAsset[]>;
  default_outfit: WardrobeItem | null;
};
/** What a job wears, as wardrobe items the CALLER resolved (resolveOutfit, the batch route):
 *  outfit absent = the character's default outfit, null = none (the clip's clothes stay);
 *  background absent / null = none (the clip's background stays). */
export type CharacterPick = {
  outfit?: WardrobeItem | null;
  background?: WardrobeItem | null;
  /** E2: what consumes the pictures — each role's picture is pickAsset's for it (absent = the ★ defaults) */
  use?: AssetConsumer;
};

/** A name is 1–80 characters (trimmed). */
export const CHARACTER_NAME_MAX = 80;

/** Asset order everywhere: sort, then the older first. */
const byAssetSort = (a: CharacterAsset, b: CharacterAsset): number =>
  a.sort - b.sort || (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0);

/** An empty list for every kind. */
export function emptyAssets(): Record<CharacterRole, CharacterAsset[]> {
  return { face: [], body: [], expressions: [], extra: [] };
}

/** EX1: a stored row as the app reads it — a row still carrying an AR1 sheet role (solo / full, before
 *  supabase/phase-bp-extras.sql runs) reads as an EXTRA: role "extra", its label or "Solo sheet" / "Full sheet", no ★ (an
 *  extra never holds one). Every other row as it is. */
export function readAssetRow<T extends Pick<CharacterAsset, "role" | "label" | "is_default">>(row: T): T {
  const legacy = LEGACY_EXTRA_LABELS[row.role as string];
  if (legacy) return { ...row, role: EXTRA_ROLE, label: row.label?.trim() ? row.label : legacy, is_default: false };
  if (row.role === EXTRA_ROLE && row.is_default) return { ...row, is_default: false };
  return row;
}

/** Asset rows (any order, any character) → per kind, sorted; a legacy sheet row reads as an extra (readAssetRow); rows
 *  with an unknown role are dropped. */
export function groupAssets(rows: readonly CharacterAsset[]): Record<CharacterRole, CharacterAsset[]> {
  const out = emptyAssets();
  for (const raw of rows) {
    const a = readAssetRow(raw);
    if (CHARACTER_ROLES.includes(a.role)) out[a.role].push(a);
  }
  for (const role of CHARACTER_ROLES) out[role].sort(byAssetSort);
  return out;
}

/** EX1: every picture of hers, each kind in its order (sort, then the older) — face, body, expressions, extras */
export function allAssetsOf(c: Pick<CharacterWithAssets, "assets">): CharacterAsset[] {
  return CHARACTER_ROLES.flatMap((r) => [...(c.assets?.[r] ?? [])].sort(byAssetSort));
}
/** EX1: one of her pictures by its id (any kind; case aside), else null */
export function assetById(c: Pick<CharacterWithAssets, "assets"> | null | undefined, id: string | null | undefined): CharacterAsset | null {
  if (!c || !id) return null;
  const low = id.toLowerCase();
  return allAssetsOf(c).find((a) => a.id.toLowerCase() === low) ?? null;
}
/** EX1: one of her pictures by its URL (any kind), else null */
export function assetByUrl(c: Pick<CharacterWithAssets, "assets"> | null | undefined, url: string | null | undefined): CharacterAsset | null {
  if (!c || !url) return null;
  return allAssetsOf(c).find((a) => a.url === url) ?? null;
}
/** EX1: an extra's label as it shows (the stored label; never empty for a stored extra — the writers refuse that) */
export const extraLabelOf = (a: Pick<CharacterAsset, "label" | "name">): string => a.label?.trim() || a.name?.trim() || "Extra";

/** The default asset of a role, else the first by sort, else null. */
export function defaultAsset(c: CharacterWithAssets, role: CharacterRole): CharacterAsset | null {
  const list = [...(c.assets?.[role] ?? [])].sort(byAssetSort);
  return list.find((a) => a.is_default) ?? list[0] ?? null;
}

// ── the picker (E2) ──────────────────────────────────────────────────────────

/** `for_use` of a picture no one tagged */
export const FOR_USE_ANY = "any";
/** the kinds a picture can be tagged for (besides a model id) */
export const FOR_USE_KINDS = ["video", "image"] as const;
/** the shape a stored for_use takes (the phase-ar check): letters, digits, . _ / - (1–200) */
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

/** The picture that SHOWS a character (cards, chips, the bar): its thumbnail when one is set,
 *  else its default face picture, else null. Display only — a job's face is always
 *  defaultAsset(c, "face") (characterToWan). */
export function characterAvatar(c: CharacterWithAssets): string | null {
  return c.avatar_url ?? defaultAsset(c, "face")?.url ?? null;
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
  // E2: with a consumer, each role's picture is the picker's (no consumer = the ★ defaults, as before)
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

// ── fetchers (client) ────────────────────────────────────────────────────────

export type NewCharacter = {
  name: string;
  gender: WanGender;
  notes?: string;
  extra?: string;
  settings?: CharacterSettings;
};
/** Only the fields given change; `settings` replaces the stored settings object as a whole;
 *  `default_outfit_id` must be one of the user's wardrobe OUTFITS (null clears it);
 *  `avatar_url` must be our R2 URL under the character's folder — upload it with the refs scope —
 *  (null clears it; needs supabase/phase-af-character-avatar.sql). K2: `lora` — her Krea 2 LoRA by name (one of KREA2_LORA_IDS;
 *  strength 0–2, absent = 1; trigger 1–200, absent = the LoRA's own), null clears all three; an OWNER only (a member → 403). */
export type CharacterPatch = Partial<
  Pick<Character, "name" | "gender" | "notes" | "extra" | "settings" | "default_outfit_id" | "avatar_url" | "agency_names">
> & { lora?: CharacterLoraPatch | null };
/** K2: what a write sends for her LoRA (krea2Loras.readLora checks it) */
export type CharacterLoraPatch = { name: string; strength?: number | null; trigger?: string | null };
export type NewCharacterAsset = {
  characterId: string;
  role: CharacterRole;
  /** the R2 URL uploadFile(file, { scope: { kind: "refs", characterId } }) returned */
  url: string;
  name?: string | null;
  width?: number | null;
  height?: number | null;
  /** make it the role's default (the first asset of a role always becomes the default; never an extra) */
  makeDefault?: boolean;
  /** EX1: the picture's label — REQUIRED for an extra (1–80, one line) */
  label?: string | null;
};

/** One call to the characters API → its JSON; a failure throws the route's `error` text. */
const call = <T>(method: ApiMethod, url: string, body?: unknown) => apiCall<T>(method, url, body, "characters");

/** The list's key in the client cache. The wardrobe writers drop it too (src/lib/wardrobe.ts): the list
 *  embeds each character's default outfit. */
export const CHARACTERS_KEY = "characters";

/** A write: the cached list is dropped whatever the answer (a write may have landed although its answer
 *  was lost), before the caller hears back — the read it does next is fresh. */
const write = <T>(method: ApiMethod, url: string, body: unknown) =>
  call<T>(method, url, body).finally(() => invalidate(CHARACTERS_KEY));

/** The user's characters, newest first, assets grouped by role, default outfit embedded. Through the
 *  client cache: callers at the same moment share one GET; a list read in the last 15 s answers at once,
 *  an older one answers at once and is read again behind; once the window lost focus the next call waits
 *  for a fresh read (the focus re-reads see a character made in another tab, as before). A copy of the
 *  list — a caller may reorder it. */
export async function fetchCharacters(): Promise<CharacterWithAssets[]> {
  const list = await cachedFetch(
    CHARACTERS_KEY,
    async () => (await call<{ characters?: CharacterWithAssets[] }>("GET", "/api/characters")).characters ?? [],
    { focusFresh: true },
  );
  return list.slice();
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
  await write<{ ok: true }>("DELETE", "/api/characters", { id });
}

export async function addCharacterAsset(input: NewCharacterAsset): Promise<CharacterAsset> {
  return (await write<{ asset: CharacterAsset }>("POST", "/api/characters/assets", input)).asset;
}

/** Make an asset its role's default (the previous default is unset). */
export async function setDefaultAsset(id: string): Promise<CharacterAsset> {
  return (await write<{ asset: CharacterAsset }>("PATCH", "/api/characters/assets", { id, isDefault: true })).asset;
}

/** E2 / U5: what a picture is for (`for_use`: 'any' · 'video' · 'image' · a model id) and its label (null = none). */
export async function setAssetUse(id: string, change: { for_use?: string; label?: string | null }): Promise<CharacterAsset> {
  return (await write<{ asset: CharacterAsset }>("PATCH", "/api/characters/assets", { id, ...change })).asset;
}

/** Remove an asset (the R2 file stays); a removed default passes to the next by sort. */
export async function removeAsset(id: string): Promise<void> {
  await write<{ ok: true }>("DELETE", "/api/characters/assets", { id });
}
