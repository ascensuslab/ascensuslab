// MCP (opus5-changes/2026-10-02-mcp/PLAN.md, slice act OWNS this file; slice read's write_video_prompt imports
// it) — the Wan job ONE tool call makes, server-side: what the browser's applyCharacter (useWanVideo.ts) does
// in the Studio, on the batch-wan snapshot path (src/app/api/bulk/batch-wan/route.ts: characterToWan + the
// wardrobe reads + readWanProps + checkJob). SERVER ONLY; reads only — nothing is written, nothing is spent.
//
// buildWanJob(admin, userId, input, ownerIds?) → { job, characterId, blockers }:
//   • the clip: one of the user's OWN files on our storage (ownStoragePathError — <root>/<user id>/…, root ∈
//     uploads | generations | characters | wardrobe; no query, no "..") — never a foreign URL in the job;
//     OF1 (2026-11-05): "own" = under the account's id or one of its OWNER-ID SET (`ownerIds`, a 4th parameter from the
//     caller's ctx — never part of WanJobInput, the MCP's args shape: storageOwners.ts); every DB read stays `userId`'s;
//   • the character: one of the user's (getCharacterForUser) → characterToWan: its ★ default face / body /
//     expression sheet, the outfit (`outfit_id` absent = the character's default outfit, null = none, an id =
//     a wardrobe outfit of the user's), the background (`background_id` absent / null = none, an id = a
//     wardrobe background of the user's) — batch-wan's rules and words;
//   • `ref_assets` {face?, body?, expressions?} (Daniel, 2026-10-02: "pick references per role"): per role an
//     id of ANY of the user's character pictures (this character's first, then one read of character_assets),
//     or a URL of one of the user's own files (e.g. a finished generate_image output) — instead of the ★
//     default; a face picked for a character without one stands in for the missing default;
//   • `misc` [{url, label}] = the labelled references (props): readWanProps' rules (≤ 6, a label of 1–120
//     characters on one line, no @) + each url one of the user's own files;
//   • the texts as applyCharacter fills them: `notes` (for Gemini) / `extra` (appended to the prompt) blank or
//     absent = the character's saved ones; describe = the character's saved setting;
//   • then readWanJob (the routes' reader: own-storage URLs, lengths) and checkJob (≤ 10 pictures, …).
// `references` (E1, 2026-10-12): the pictures the job carries, as the row records them (params.references — get_job):
// Subject 1's face / body / expression sheet { assetId (the picked id, the ★ default's, null for a picture given by
// URL), url }, the outfit { id, name, url }, the labelled props { url, label }.
// E2 (2026-10-12, references per use): a role nobody picked gets pickAsset's picture for the consumer (`use`: the
// workflow character node passes the paid step it feeds; absent = the Wan model this builder makes jobs for — the MCP's
// generate_video / write_video_prompt) — the picture tagged with the model, else with "video", else the ★ default.
// Each reference says which picture won and why: { assetId, url, for_use, rule } (rule picked · model · kind · default).
// Every problem the caller can fix is a BLOCKER (all of them, in words — the job is not sent while there is
// one); a database failure throws (CharactersDbError / WardrobeDbError: "run supabase/…sql").
// The job's clip is the URL as given (trimming is the caller's: generate_video's `trim`).

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { BRAND } from "@/lib/brand";
import {
  CHARACTER_ROLES, FOR_USE_ANY, JOB_ROLES, characterToWan, defaultAsset, forUseOf, pickAsset,
  type AssetConsumer, type CharacterAsset, type CharacterWithAssets, type JobRole, type PickRule,
} from "@/lib/characters";
import { ASSET_COLS, charactersDbError, getCharacterForUser, readUuid } from "@/lib/charactersServer";
import { ownStoragePathError } from "@/lib/upscaleStart";
import { checkJob, CLIP_MAX_SECONDS, MAX_IMAGES, MAX_PROPS, MAX_PROP_LABEL } from "@/lib/wan/compose";
import { CLIP_MISSING, readWanJob, readWanProps } from "@/lib/wan/request";
import { WanJobError, hasPic, picUrl, type WanCharacter, type WanJob, type WanPic } from "@/lib/wan/types";
import type { JobReferencePicture, JobReferences } from "@/lib/workflows/types";
import { wardrobePic, type WardrobeItem } from "@/lib/wardrobe";
import { getWardrobeItemForUser } from "@/lib/wardrobeServer";

export type WanJobInput = {
  clip_url: string;
  character_id: string;
  /** absent = the character's default outfit; null = none; an id = a wardrobe outfit of the user's */
  outfit_id?: string | null;
  /** absent / null = none; an id = a wardrobe background of the user's */
  background_id?: string | null;
  misc?: { url: string; label: string }[];
  /** for Gemini; blank / absent = the character's saved notes */
  notes?: string;
  /** appended to the prompt; blank / absent = the character's saved extra instruction */
  extra?: string;
  /** per role: a character picture id of the user's, or a URL of one of the user's own files; null = NO picture of that
   *  role (body / expressions — the Studio's "No picture", ST4 2026-10-17; the face is required, a null face is ignored) */
  ref_assets?: { face?: string | null; body?: string | null; expressions?: string | null };
  /** E2: what consumes the pictures (pickAsset); absent = the Wan model (WAN_CONSUMER) */
  use?: AssetConsumer;
};
/** E2: the model a job this builder makes is sent to (src/lib/atlas.ts WAN_MODEL) — the consumer when none is given */
export const WAN_CONSUMER: AssetConsumer = { model: "alibaba/wan-3.0-prime/reference-to-video", kind: "video" };
/** E2: a reference picture with the picker's answer — which picture won (for_use: its tag; absent for a picture
 *  given by URL) and why (rule) */
export type PickedReference = JobReferencePicture & { for_use?: string; rule?: PickRule };
export type WanJobBuild = {
  /** readWanJob's clean job (only the user's own files in it); with blockers, the job as far as it got */
  job: WanJob;
  /** the character's id ("" when it is not one of the user's) */
  characterId: string;
  /** what to fix before this job can be sent — empty = it can go */
  blockers: string[];
  /** E1: the pictures the job carries (→ params.references on the row it makes) */
  references: JobReferences;
};

const ROLE_WORD: Record<JobRole, string> = { face: "face picture", body: "body picture", expressions: "expression sheet" };
const NOT_OWN = "must be one of your own files on our storage (an upload, a copied trending file, a finished generation, a wardrobe or character picture)";

/** `url` is one of THIS account's files on our storage (the server's rule — upscaleStart's ownStoragePathError). `owner`:
 *  one id, or the account's owner-id set (OF1 — storageOwners.ts). */
export const isUserFile = (url: unknown, owner: string | readonly string[]): url is string =>
  typeof url === "string" && ownStoragePathError(url, owner) === null;

const blank = (s: unknown): boolean => typeof s !== "string" || !s.trim();
const toPic = (a: Pick<CharacterAsset, "url" | "name">): { url: string; name?: string } =>
  a.name ? { url: a.url, name: a.name } : { url: a.url };

/** One `ref_assets` value → the picture, or the blocker. An id: this character's picture (any role), else any
 *  of the user's character pictures (one read); a URL: one of the user's own files. */
async function readRef(
  admin: SupabaseClient,
  userId: string,
  character: CharacterWithAssets | null,
  role: JobRole,
  value: string,
  owners: readonly string[],
): Promise<{ url: string; name?: string; assetId?: string; forUse?: string } | string> {
  const id = readUuid(value.trim());
  if (id) {
    const mine = CHARACTER_ROLES.flatMap((r) => character?.assets?.[r] ?? []).find((a) => a.id === id);
    if (mine) return { ...toPic(mine), assetId: mine.id, forUse: forUseOf(mine) };
    const { data, error } = await admin.from("character_assets").select(ASSET_COLS).eq("id", id).eq("user_id", userId).maybeSingle();
    if (error) throw charactersDbError(error);
    if (data) return { ...toPic(data as CharacterAsset), assetId: (data as CharacterAsset).id, forUse: forUseOf(data as CharacterAsset) };
    return `ref_assets.${role}: ${value} is not one of your character pictures (list_characters gives the ids).`;
  }
  const url = value.trim();
  if (isUserFile(url, owners)) return { url };
  return `ref_assets.${role}: the ${ROLE_WORD[role]} ${NOT_OWN} — or a picture id from list_characters.`;
}

/** A character without a default face, given one by `ref_assets.face`: the pick stands in as its default
 *  (so characterToWan builds the rest exactly as for any character). */
function withFace(c: CharacterWithAssets, face: { url: string; name?: string }): CharacterWithAssets {
  const stand: CharacterAsset = {
    id: "ref-assets-face", character_id: c.id, role: "face", url: face.url, name: face.name ?? null,
    width: null, height: null, is_default: true, sort: 0, created_at: "", for_use: FOR_USE_ANY, label: null,
  };
  return { ...c, assets: { ...c.assets, face: [stand] } };
}

/** The Wan job one tool call makes (see the header). Reads only. `ownerIds` = the account's owner-id set the files are
 *  checked against (OF1 — from the caller's ctx: storageOwners.ownerSetOf); absent = [userId]. */
export async function buildWanJob(admin: SupabaseClient, userId: string, input: WanJobInput, ownerIds?: readonly string[]): Promise<WanJobBuild> {
  const blockers: string[] = [];
  const use = input.use ?? WAN_CONSUMER;
  const owners: readonly string[] = ownerIds ?? [userId];

  // ── the clip: the user's own file, else nothing goes into the job ─────────
  const clipUrl = typeof input.clip_url === "string" ? input.clip_url.trim() : "";
  let clip: { url: string } | undefined;
  if (!clipUrl) blockers.push(CLIP_MISSING);
  else if (!isUserFile(clipUrl, owners)) {
    blockers.push(`The clip ${NOT_OWN} — copy a trending reel with copy_trending_media first.`);
  } else clip = { url: clipUrl };

  // ── the character ─────────────────────────────────────────────────────────
  const rawId = typeof input.character_id === "string" ? input.character_id.trim() : "";
  const character = rawId ? await getCharacterForUser(admin, userId, rawId) : null;
  if (!character) blockers.push(`character_id ${rawId ? `"${rawId}" ` : ""}is not one of your characters (list_characters gives the ids).`);

  // ── the outfit and the background: the user's wardrobe items (batch-wan's rules and words) ──
  let outfit: WardrobeItem | null = null;
  if (input.outfit_id === undefined) outfit = character?.default_outfit ?? null;
  else if (input.outfit_id !== null) {
    outfit = await getWardrobeItemForUser(admin, userId, input.outfit_id, "outfit");
    if (!outfit) blockers.push("That outfit is not in your wardrobe (list_wardrobe kind \"outfit\" gives the ids).");
  }
  let background: WardrobeItem | null = null;
  if (input.background_id !== undefined && input.background_id !== null) {
    background = await getWardrobeItemForUser(admin, userId, input.background_id, "background");
    if (!background) blockers.push("That background is not in your wardrobe (list_wardrobe kind \"background\" gives the ids).");
  }

  // ── the picks per role (ref_assets) ────────────────────────────────────────
  const picks: Partial<Record<JobRole, { url: string; name?: string }>> = {};
  /** E1: the picked picture's id per role (null = a picture given by URL); E2: its tag */
  const pickIds: Partial<Record<JobRole, string | null>> = {};
  const pickUses: Partial<Record<JobRole, string>> = {};
  /** ST4 (2026-10-17): the roles given as null — no picture of that role goes (never the face: it is required) */
  const none = new Set<JobRole>();
  // a video job takes the three job roles (AR1: the sheet roles never ride in one)
  for (const role of JOB_ROLES) {
    const v = input.ref_assets?.[role];
    if (v === null && role !== "face") none.add(role);
    if (v === undefined || v === null || (typeof v === "string" && !v.trim())) continue;
    const got = typeof v === "string" ? await readRef(admin, userId, character, role, v, owners) : `ref_assets.${role} must be a picture id or a URL.`;
    if (typeof got === "string") blockers.push(got);
    else {
      const { assetId, forUse, ...pic } = got;
      picks[role] = pic;
      pickIds[role] = assetId ?? null;
      if (forUse) pickUses[role] = forUse;
    }
  }

  // ── the person: characterToWan on the snapshot, then the picks ─────────────
  let person: WanCharacter | null = null;
  if (character) {
    const base = picks.face && !defaultAsset(character, "face") ? withFace(character, picks.face) : character;
    try {
      person = characterToWan(base, { outfit, use }).character; // outfit null = none (resolved above); E2: the picker per role
    } catch (e) {
      if (!(e instanceof WanJobError)) throw e;
      blockers.push(`${e.message} Add one on its Characters page, or pick one with ref_assets.face.`);
    }
    if (person) for (const role of JOB_ROLES) if (picks[role]) person[role] = { ...picks[role] } as WanPic;
    if (person) for (const role of none) if (role === "body" || role === "expressions") delete person[role];
  }

  // ── the labelled references (Misc) ─────────────────────────────────────────
  let props: WanJob["props"] = [];
  const read = readWanProps(input.misc ?? []);
  if (!read.ok) blockers.push(`misc: ${read.error}`);
  else {
    const foreign = read.props.flatMap((p, i) => (isUserFile(p.url, owners) ? [] : [i + 1]));
    if (foreign.length) blockers.push(`misc: reference${foreign.length > 1 ? "s" : ""} ${foreign.join(", ")} ${NOT_OWN}.`);
    else props = read.props;
  }

  // ── the job, in wanItemJob's shape; the texts as applyCharacter fills them ──
  const job: WanJob = {
    ...(clip ? { clip } : {}),
    characters: person ? [person] : [],
    goal: !blank(input.notes) ? (input.notes as string) : (character?.notes ?? ""),
    user: !blank(input.extra) ? (input.extra as string) : (character?.extra ?? ""),
    describe: character?.settings?.describe === true,
    ...(background ? { background: wardrobePic(background) } : {}),
    ...(props.length ? { props } : {}),
  };

  // ── the routes' reader, then what Wan can take ─────────────────────────────
  const clean = readWanJob(job);
  if (!clean.ok) blockers.push(clean.error);
  else if (person) {
    try {
      checkJob(clean.job);
    } catch (e) {
      if (!(e instanceof WanJobError)) throw e;
      blockers.push(e.message);
    }
  }
  // E1: what the job carries, as the row records it (Subject 1's pictures: the picks', else the picker's); E2: which
  // picture won and why
  const references: JobReferences = {};
  if (person) {
    for (const role of JOB_ROLES) {
      const pic = person[role];
      if (!hasPic(pic) || !picUrl(pic)) continue;
      let ref: PickedReference;
      if (role in pickIds) {
        ref = { assetId: pickIds[role] ?? null, url: picUrl(pic), ...(pickUses[role] ? { for_use: pickUses[role] } : {}), rule: "picked" };
      } else {
        const won = character ? pickAsset(character, role, use) : null;
        ref = won
          ? { assetId: won.asset.id, url: picUrl(pic), for_use: forUseOf(won.asset), rule: won.rule }
          : { assetId: character ? (defaultAsset(character, role)?.id ?? null) : null, url: picUrl(pic) };
      }
      references[role] = ref;
    }
    if (hasPic(person.outfit) && picUrl(person.outfit)) references.outfit = { id: outfit?.id ?? null, name: outfit?.name ?? null, url: picUrl(person.outfit) };
  }
  if (props?.length) references.props = props.map((p) => ({ url: p.url, label: p.label }));
  return { job: clean.ok ? clean.job : job, characterId: character?.id ?? "", blockers: [...new Set(blockers)], references };
}

// ── the shared input schema (generate_video here; write_video_prompt may import it) ──────────────────
const ID = "an id (UUID)";
export const wanJobFields = {
  clip_url: z
    .string()
    .describe(
      `The source clip whose person is replaced: an mp4 / mov / webm that is one of YOUR files on our storage `
        + `(${BRAND.storageUrl}/uploads/<you>/…, …/generations/<you>/…, …/characters/<you>/…). A trending reel must be `
        + `copied first: copy_trending_media returns its URL. Wan reads at most ${CLIP_MAX_SECONDS} s of clip.`,
    ),
  character_id: z
    .string()
    .describe(`The character who replaces the person in the clip: ${ID} from list_characters. Per role its picture tagged for_use with the Wan model, else "video", else its ★ default is used — unless ref_assets picks others.`),
  outfit_id: z
    .string()
    .nullable()
    .optional()
    .describe(`Omit = the character's default outfit; null = no outfit (the clip's clothes stay); ${ID} = a wardrobe outfit (list_wardrobe kind "outfit", or one kept with save_to_wardrobe).`),
  background_id: z
    .string()
    .nullable()
    .optional()
    .describe(`Omit or null = the clip's background stays; ${ID} = a wardrobe background (list_wardrobe kind "background").`),
  misc: z
    .array(
      z.object({
        url: z.string().describe("The picture: one of your own files — a wardrobe Misc item's url (list_wardrobe kind \"misc\"), a finished generate_image output (get_job → images), an upload."),
        label: z.string().describe(`What it is, as the prompt names it: 1–${MAX_PROP_LABEL} characters, one line, no "@". Example: "the red Porsche".`),
      }),
    )
    .optional()
    .describe(
      `Extra labelled reference pictures Wan keeps exactly as pictured (a car, a handbag, a product, a pose made with generate_image). `
        + `The character's own extras (list_characters → assets.extra: a sheet, an angle, a tattoo) go here too, by their url with their label — to Wan an extra IS a labelled reference. `
        + `At most ${MAX_PROPS}; the whole job takes at most ${MAX_IMAGES} pictures (face, body, expression sheet, outfit and background count too).`,
    ),
  notes: z
    .string()
    .optional()
    .describe(
      "What the Gemini analysis should make happen or keep (it writes the prompt from the owner's templates), "
        + "e.g. \"she lifts the coffee cup with her left hand; keep the neon sign\". "
        + "Omit or blank = the character's saved notes. At most 10,000 characters.",
    ),
  extra: z
    .string()
    .optional()
    .describe("A short extra instruction added to the prompt as written, e.g. \"soft natural daylight\". Omit or blank = the character's saved one. At most 10,000 characters."),
  ref_assets: z
    .object({
      face: z.string().optional(),
      body: z.string().optional(),
      expressions: z.string().optional(),
    })
    .optional()
    .describe(
      "The picture per slot (any of hers) instead of the ★ defaults: a slot is a position, not a kind — any picture of the character's (list_characters → assets: "
        + "a face, a body, an expression sheet or one of her extras, e.g. her full sheet as the face) by its id, or the URL of one of your own files (e.g. a finished generate_image output). "
        + "The face is required. Omit a slot = the picture tagged for_use with the Wan model, else \"video\", else its ★ default.",
    ),
};
