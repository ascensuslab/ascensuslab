// MCP tools · manage (2026-10-03, opus5-changes/2026-10-03-mcp-manage) — the agent EDITS the owner's library:
// the wardrobe (wardrobe_update, wardrobe_rename_folder, wardrobe_move, wardrobe_delete) and the characters
// (character_create, character_update, character_delete, character_asset_add, character_asset_update,
// character_asset_delete). Daniel: "we need to be able to edit all of these, and in characters make sure we can
// edit everything."
//
// Every tool runs the SAME cores as the session routes (never our own HTTP), on the service-role client scoped to
// ctx.userId: wardrobeServer.ts (updateWardrobeItem / renameWardrobeFolder / deleteWardrobeItem — /api/wardrobe's
// PATCH and DELETE) and charactersServer.ts (readCharacterFields / createCharacter / updateCharacter /
// deleteCharacter — /api/characters; addCharacterAsset / updateCharacterAsset / deleteCharacterAsset —
// /api/characters/assets). Two rules differ from the routes, on purpose:
//   • URLs: the routes take a picture only from the character's own folder (the browser uploads it there first);
//     here any of the user's OWN pictures on our storage is taken (isUserFile — the server's own-file rule, as
//     save_to_wardrobe since 2026-10-02): a generated image, a wardrobe picture, a presign_upload into refs.
//   • Deletes: `confirm: true` is required (only after the owner asked in the chat), and a paused token refuses
//     them (the guard's budget().paused; nothing is spent, so no cap applies). Like the routes, a delete removes
//     the ROW only: every R2 file stays.
// Answers = the resulting rows in the shapes list_characters / list_wardrobe use (characterView; the wardrobe view
// below mirrors read.ts's), so the agent can confirm what changed.
//
// LABELS (2026-10-03, docs/MCP.md "Wardrobe labels"): wardrobe_label / wardrobe_label_many write an item's
// `labels` (the agent's structured description) and `tags` (flat, lowercase) through wardrobeServer's
// readWardrobeLabels (pure check + merge) and writeWardrobeLabels. Daniel: tags live in ONE place in the app — the
// finder's search box matches them; nothing else in the UI shows them. LABEL_SHAPE_WORDS / LABELS_INPUT /
// TAGS_INPUT are shared with save_to_wardrobe (act.ts).
//
// REFERENCES PER USE (E2, 2026-10-12, phase-ar): character_asset_add / character_asset_update take `for_use` (any ·
// video · image · a model id — checked against the catalog with knownForUse: an id or a family such as
// alibaba/wan-3.0-prime, or a GPU worker id) and `label` (a short name, ≤ 80); assetView shows both. The rule a job
// follows (pickAsset, src/lib/characters.ts) is stated in FOR_USE_RULE, the one sentence every tool that mentions it uses.
//
// WHO DID IT (WD1, 2026-11-06 — docs/TEAM.md "Who did it"): character_asset_add stamps character_assets.added_by and
// character_create characters.created_by with the token's person (team.ts actorOf(ctx) — null before phase-by: nothing
// written), as the session routes do. The edits (wardrobe_update / _move / _rename_folder, character_update, character_asset_
// update) write no actor: a change is not an add. (save_to_wardrobe — the wardrobe's add — lives in act.ts.)
//
// SLOTS (SL1, 2026-11-11, phase-cf — src/lib/characterSlots.ts; docs/CHARACTERS_BULK_WAN.md "Slots (SL1)"): character_asset_add
// takes `slot` (1–18; role then follows the slot and may be left out), `replace` and `nobg_url`; character_asset_update takes
// `slot` (Put in a slot — a filled one swaps — or null = Move to Extras) and `nobg_url`; assetView shows `slot` + `nobg_url`. The
// same cores as the route (charactersServer addCharacterAsset / updateCharacterAsset); a copy must sit in HER folder (the
// route's rule — characterFolderUrlError over the owner-id set), unlike `url`, and the core reads its file: a PNG
// (copyPictureError — as the url's pre-flight reads the picture).

import { LABEL_SHAPE_WORDS } from "@/lib/wardrobeDescribe";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { BRAND } from "@/lib/brand";
import { ASSET_LABEL_MAX, CHARACTER_ROLES, forUseOf, slotOfAsset, type CharacterAsset, type CharacterRole } from "@/lib/characters";
import { SLOT_COUNT, slotRole, slotTitle } from "@/lib/characterSlots";
import {
  AssetRefusal,
  addCharacterAsset,
  characterFolderUrlError,
  readAssetUse,
  createCharacter,
  deleteCharacter,
  deleteCharacterAsset,
  getCharacterForUser,
  readCharacterFields,
  readUuid,
  updateCharacter,
  updateCharacterAsset,
} from "@/lib/charactersServer";
import { SLOT_RULE, SLOT_WORDS, answer, characterView } from "@/lib/mcp/tools/read";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";
import { isUserFile } from "@/lib/mcp/wanJobBuild";
import { ownerSetOf } from "@/lib/storageOwners";
import { actorOf } from "@/lib/team";
import { knownForUse } from "@/lib/workflows/nodes/character";
import { WAN_RATIOS, WAN_RESOLUTIONS } from "@/lib/wan/settings";
import type { WanRatio, WanResolution } from "@/lib/wan/types";
import { LIBRARY_TOP, WARDROBE_FOLDER_ERROR, folderTree, itemsIn, libraryPath, type WardrobeItem } from "@/lib/wardrobe";
import {
  WARDROBE_MAX_LABELS_BYTES,
  WARDROBE_MAX_TAG,
  WARDROBE_MAX_TAGS,
  readWardrobeLabels,
  writeWardrobeLabels,
  checkLibraryPicture,
  deleteWardrobeItem,
  ensureAgentFolder,
  getWardrobeItemForUser,
  listWardrobeForUser,
  listWardrobeItemsByIds,
  readRenameFolder,
  readWardrobeFolder,
  readWardrobeName,
  renameWardrobeFolder,
  updateWardrobeItem,
} from "@/lib/wardrobeServer";

type Obj = Record<string, unknown>;

// ── views (the read tools' shapes) ───────────────────────────────────────────────────────────────────
/** list_wardrobe's item shape (read.ts keeps its own copy unexported). */
export const wardrobeView = (i: WardrobeItem): Obj => ({
  id: i.id,
  kind: i.kind,
  folder: i.folder,
  ...(i.made_by ? { made_by: i.made_by } : {}),
  name: i.name,
  url: i.url,
  width: i.width,
  height: i.height,
  labels: i.labels ?? {},
  tags: i.tags ?? [],
  ...(Object.keys(i.labels ?? {}).length ? {} : { unlabelled: true }),
});

/** One picture as list_characters lists it, plus its role and character. */
export const assetView = (a: CharacterAsset): Obj => ({
  id: a.id,
  character_id: a.character_id,
  role: a.role,
  url: a.url,
  name: a.name,
  is_default: a.is_default,
  sort: a.sort,
  for_use: forUseOf(a),
  label: a.label ?? null,
  slot: slotOfAsset(a), // SL1: 1–18, null = in no slot
  nobg_url: a.nobg_url ?? null, // SL1: its no-background copy, null = none yet
  width: a.width,
  height: a.height,
});

// ── words ────────────────────────────────────────────────────────────────────────────────────────────
export const PAUSED_DELETE =
  "The agent is switched off (Settings › Claude connector › Safety) — nothing was deleted. The owner switches it on again there.";
export const CONFIRM_WORDS =
  "confirm must be true — set it only after the owner asked for this deletion in the chat. Nothing was deleted.";
const NO_CHARACTER = "No character with that id in your account (list_characters has the ids).";
const NO_ASSET = "No character picture with that id in your account (list_characters → assets has the ids).";
const PICTURE_RE = /\.(jpe?g|png|webp|avif|gif|heic)$/i;
const FILES_STAY = "The file stays on storage (old jobs may point at it); only the library entry is gone.";

/** One of the user's own PICTURES on our storage (the server's own-file rule + a picture extension), else words. `owner`
 *  = the account's id or its owner-id set (OF1 — storageOwners.ownerSetOf(ctx)). */
function ownPictureError(url: unknown, owner: string | readonly string[], what: string): string | null {
  if (typeof url !== "string" || url.length > 2000 || !isUserFile(url.trim(), owner)) {
    return `${what} must be one of your own pictures on our storage (${BRAND.storageUrl}/…: a url from list_wardrobe, list_characters, a generate_image output, or presign_upload's public_url).`;
  }
  if (!PICTURE_RE.test(new URL(url.trim()).pathname)) return `${what} must be a picture (jpg, png, webp, avif, gif, heic).`;
  return null;
}

/** Deletes stop while the token is paused (nothing is spent, so the cap does not apply). */
async function assertNotPaused(ctx: McpCtx): Promise<void> {
  if ((await ctx.guard.budget()).paused) throw new McpRefusal(PAUSED_DELETE);
}

/** The ids, deduplicated, all the user's wardrobe items — else a refusal naming the missing ones (nothing done). */
async function ownWardrobeItems(ctx: McpCtx, ids: readonly string[], verb: string): Promise<WardrobeItem[]> {
  const wanted = [...new Set(ids.map((i) => i.toLowerCase()))];
  const found = await listWardrobeItemsByIds(ctx.admin, ctx.userId, wanted);
  const byId = new Map(found.map((i) => [i.id, i]));
  const missing = wanted.filter((i) => !byId.has(i));
  if (missing.length) {
    throw new McpRefusal(`Nothing ${verb}: ${missing.length === 1 ? "this id is" : "these ids are"} not in your wardrobe: ${missing.join(", ")} (list_wardrobe has the ids).`);
  }
  return wanted.map((i) => byId.get(i)!);
}

async function characterOrRefuse(ctx: McpCtx, id: string): Promise<Obj> {
  const c = await getCharacterForUser(ctx.admin, ctx.userId, id);
  if (!c) throw new McpRefusal(NO_CHARACTER);
  return characterView(c);
}

// ── inputs ───────────────────────────────────────────────────────────────────────────────────────────
const uuid = (what: string) =>
  z.string().regex(/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/, `${what} must be a UUID`);
const confirm = z
  .literal(true, { errorMap: () => ({ message: CONFIRM_WORDS }) })
  .describe("Must be true: set it only after the owner asked for this deletion in the chat.");
const KIND = z.enum(["outfit", "background", "misc"]);
const RES = WAN_RESOLUTIONS as unknown as [WanResolution, ...WanResolution[]];
const RAT = WAN_RATIOS as unknown as [WanRatio, ...WanRatio[]];
const settings = z
  .object({
    resolution: z.enum(RES).nullable().optional().describe("The character's default video resolution: 480p, 720p or 1080p."),
    ratio: z.enum(RAT).nullable().optional().describe("The default frame: adaptive, 9:16, 16:9, 1:1, 4:3 or 3:4."),
    describe: z.boolean().nullable().optional().describe("Describe the clip on by default for this character (the Gemini analysis adds what happens in the clip to the prompt)."),
  })
  .strict();
const NAME = z.string().max(80);

// ── labels (shared with act.ts's save_to_wardrobe) ──
/** The label shape, verbatim from Daniel's labelling run — the agent reads it in every labels description. */
// (moved to src/lib/wardrobeDescribe.ts 2026-10-14, beside the line derived from the labels; re-exported here)
export { LABEL_SHAPE_WORDS };
export const LABELS_INPUT = z
  .record(z.string(), z.unknown())
  .describe(
    `The item's structured description, a JSON object in this shape: ${LABEL_SHAPE_WORDS}. The folder values are a suggested vocabulary, not ` +
      `enforced (the label's folder is a word, NOT the library folder — move items with wardrobe_move). Keep every value lowercase. A tags list ` +
      `inside labels is moved to the item's tags (one place). At most ${WARDROBE_MAX_LABELS_BYTES / 1024} KB as JSON.`,
  );
export const TAGS_INPUT = z
  .array(z.string().max(200))
  .max(200)
  .describe(
    `Flat search tags, lowercase (e.g. "ribbed", "sandals", "parachute pants"), ≈8 per item. Stored trimmed, lowercased, deduplicated; at most ` +
      `${WARDROBE_MAX_TAGS} tags of ${WARDROBE_MAX_TAG} characters. The owner's finder search box matches them (and nothing else in the app shows them).`,
  );
const LABEL_MODE = z
  .enum(["set", "merge"])
  .default("merge")
  .describe(
    'merge (default): labels shallow-merged over what is stored (a key set to null removes it), tags added to the stored ones. ' +
      'set: each of labels / tags you give REPLACES the stored one (the other is kept; {} / [] clear).',
  );
const TEXT = z.string().max(10_000);

// E2 (phase-ar): what a picture is for, and its short name
const FOR_USE_INPUT = z
  .string()
  .max(200)
  .nullable()
  .optional()
  .describe(
    'What this picture is for: "any" (default), "video", "image", or a model id — a list_models id or its family, e.g. "alibaba/wan-3.0-prime" ' +
      '(also serves its reference-to-video), or "qwen21-bfs" (the Image swap). null or "" = "any".',
  );
const LABEL_INPUT = z
  .string()
  .max(ASSET_LABEL_MAX)
  .nullable()
  .optional()
  .describe(`A short name you or the owner give it, e.g. "28 Sep sheet" (one line, ≤ ${ASSET_LABEL_MAX}); null or "" clears it.`);
// SL1 (phase-cf): her reference slots and a picture's no-background copy
const SLOT_INPUT = z.number().int().min(1).max(SLOT_COUNT);
const NOBG_INPUT = z
  .string()
  .max(2000)
  .nullable()
  .optional()
  .describe(
    `Its no-background copy (a PNG with transparency): a file ALREADY in this character's folder on your storage (${BRAND.storageUrl}/characters/…/refs/… — ` +
      'presign_upload with scope {kind: "refs", character_id}); null = none. Jobs still send the original.',
  );

export const MANAGE_SHAPES = {
  wardrobe_update: {
    id: uuid("id").describe("The wardrobe item (an `id` from list_wardrobe)."),
    name: z.string().max(200).nullable().optional().describe("Its new name; null or \"\" clears it."),
    folder: z
      .string()
      .max(200)
      .nullable()
      .optional()
      .describe(
        'Move it to this Library folder, e.g. "gym" or "anna/dresses" — under its kind\'s top folder ("gym" for an outfit = "outfits/gym"; a path ' +
          'starting with outfits / backgrounds / props is used as given); "" or null = the kind\'s top folder. Moved without a sort, it goes last there.',
      ),
    sort: z.number().int().min(-2_147_483_647).max(2_147_483_647).optional().describe("Its place in its folder (lower first)."),
  },
  wardrobe_rename_folder: {
    kind: KIND.describe("The tab the folder is in: outfit, background or misc (folders are per tab)."),
    from: z.string().min(1).max(200).describe('The folder to rename, e.g. "gym" = "outfits/gym" for kind outfit (its subfolders follow).'),
    to: z.string().min(1).max(200).describe('Its new path under the same top folder, e.g. "fitness" or "2026/gym" (not inside itself).'),
  },
  wardrobe_move: {
    ids: z.array(uuid("ids[]")).min(1).max(100).describe("The wardrobe items to move (ids from list_wardrobe), 1–100."),
    folder: z
      .string()
      .max(200)
      .describe(
        'The folder they go to, under each item\'s own top folder ("gym" → "outfits/gym" for an outfit, "props/gym" for a misc item; a path ' +
          'starting with outfits / backgrounds / props is used as given); "" = the top folder. A new folder is marked as the agent\'s. They go last there, in this order.',
      ),
  },
  wardrobe_delete: {
    ids: z.array(uuid("ids[]")).min(1).max(100).describe("The wardrobe items to remove (ids from list_wardrobe), 1–100."),
    confirm,
  },
  character_create: {
    name: NAME.min(1).describe("The character's name (1–80 characters)."),
    gender: z.enum(["woman", "man"]).describe("woman or man (the prompt's words for her / him)."),
    notes: TEXT.optional().describe("Default notes for the Gemini analysis (a job's blank notes take these)."),
    extra: TEXT.optional().describe("Default extra instruction (a job's blank extra takes this)."),
    settings: settings.optional().describe("Default video settings {resolution?, ratio?, describe?}."),
  },
  character_update: {
    id: uuid("id").describe("The character (an `id` from list_characters)."),
    name: NAME.min(1).optional().describe("A new name (1–80 characters)."),
    gender: z.enum(["woman", "man"]).optional().describe("woman or man."),
    notes: TEXT.nullable().optional().describe("New default notes; null or \"\" clears them."),
    extra: TEXT.nullable().optional().describe("New default extra instruction; null or \"\" clears it."),
    settings: settings
      .nullable()
      .optional()
      .describe("REPLACES the whole settings object {resolution?, ratio?, describe?}: send every key to keep; null or {} clears them."),
    default_outfit_id: uuid("default_outfit_id")
      .nullable()
      .optional()
      .describe("The outfit worn by default (a list_wardrobe item of kind outfit); null = none."),
    avatar_url: z
      .string()
      .max(2000)
      .nullable()
      .optional()
      .describe("The display thumbnail only (never a reference): one of your own pictures on our storage; null = show the face."),
  },
  character_delete: {
    id: uuid("id").describe("The character to delete (an `id` from list_characters)."),
    confirm,
  },
  character_asset_add: {
    character_id: uuid("character_id").describe("The character (an `id` from list_characters)."),
    role: z
      .enum(CHARACTER_ROLES as unknown as [CharacterRole, ...CharacterRole[]])
      .optional()
      .describe("face, body, expressions (the expression sheet) or extra — any other picture of hers (a full sheet, an angle, a tattoo, a prop she carries): an extra NEEDS a label and is never the ★ default. Required unless slot is given (a slot sets it)."),
    slot: SLOT_INPUT.optional().describe(
      `A reference slot, 1–${SLOT_COUNT} (${SLOT_WORDS}) — ${SLOT_RULE}. With a slot, role / make_default / for_use / label follow the slot ` +
        '(leave them out). A filled slot: the picture goes to her extras as "{name} 2" (the answer\'s `placed` says so) — unless replace is true.',
    ),
    replace: z
      .boolean()
      .optional()
      .describe("With slot: true = the picture takes the slot and the picture there leaves (its entry is removed; its FILE stays on storage)."),
    nobg_url: NOBG_INPUT,
    url: z
      .string()
      .min(1)
      .max(2000)
      .describe(
        `A picture ALREADY on your storage (${BRAND.storageUrl}/…): a list_wardrobe / list_characters url, a generate_image output, ` +
          "or a local file put there first with presign_upload (scope {kind: \"refs\", character_id}). This tool records it; it uploads nothing.",
      ),
    name: z.string().max(200).optional().describe('A name for this version, e.g. "v2 short hair".'),
    make_default: z.boolean().optional().describe("Make it the role's ★ default (the first picture of a role always is)."),
    for_use: FOR_USE_INPUT,
    label: LABEL_INPUT,
  },
  character_asset_update: {
    id: uuid("id").describe("The picture (an asset `id` from list_characters → assets)."),
    is_default: z.literal(true).optional().describe("true = make it its role's ★ default (to change the default, set it on another picture)."),
    sort: z.number().int().min(-2_147_483_647).max(2_147_483_647).optional().describe("Its place among the role's versions (lower first)."),
    for_use: FOR_USE_INPUT,
    label: LABEL_INPUT,
    slot: SLOT_INPUT.nullable()
      .optional()
      .describe(
        `Put it in a reference slot, 1–${SLOT_COUNT} (${SLOT_WORDS}): an empty slot, it moves in; a filled one, the two swap — the picture there ` +
          'becomes an extra labelled with the slot\'s name (or "{name} 2"). null = move it out of its slot to her extras. Send it alone.',
      ),
    nobg_url: NOBG_INPUT,
  },
  character_asset_delete: {
    id: uuid("id").describe("The picture to remove (an asset `id` from list_characters → assets)."),
    confirm,
  },
  wardrobe_label: {
    id: uuid("id").describe("The wardrobe item (an `id` from list_wardrobe)."),
    labels: LABELS_INPUT.optional(),
    tags: TAGS_INPUT.optional(),
    mode: LABEL_MODE,
  },
  wardrobe_label_many: {
    items: z
      .array(
        z
          .object({
            id: uuid("items[].id").describe("The wardrobe item (an `id` from list_wardrobe)."),
            labels: LABELS_INPUT.optional(),
            tags: TAGS_INPUT.optional(),
          })
          .describe("One item: its id + labels and/or tags."),
      )
      .min(1)
      .max(50)
      .describe("1–50 items, each {id, labels?, tags?}. Every id must be yours and every entry valid, else nothing is written."),
    mode: LABEL_MODE,
  },
} as const;

/** E2: the picker rule in one sentence (the tools' descriptions; docs/MCP.md) */
export const FOR_USE_RULE =
  "For each role a job uses the picture whose for_use is the consuming model (an id or its family, e.g. alibaba/wan-3.0-prime), " +
  "else the one tagged with the model's kind (video / image), else the ★ default — a ref_assets pick always wins.";
/** E2: read for_use / label (a model tag must be a catalog id or family, or a GPU worker) → the core's fields, or a refusal */
function assetUse(args: { for_use?: string | null; label?: string | null }): { forUse?: string; label?: string | null } {
  const got = readAssetUse(args, knownForUse);
  if ("error" in got) throw new McpRefusal(got.error);
  return got;
}

const DELETE_WORDS = "Only after the owner asked for this deletion in the chat (confirm: true). Free; refused while the agent is switched off.";

// ── registration ─────────────────────────────────────────────────────────────────────────────────────
export function registerManage(server: McpServer, ctx: McpCtx): void {
  // ── wardrobe ──
  server.registerTool(
    "wardrobe_update",
    {
      title: "Edit a wardrobe item",
      description:
        "Rename one wardrobe item, move it to another folder of its tab, and/or reorder it. Free. Answers the item as list_wardrobe shows it.",
      inputSchema: MANAGE_SHAPES.wardrobe_update,
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) =>
      answer("wardrobe_update", async () => {
        const folder = readWardrobeFolder(args.folder);
        if (!folder.ok) throw new McpRefusal(`Not changed: ${WARDROBE_FOLDER_ERROR}`);
        const name = readWardrobeName(args.name);
        if (!name.ok) throw new McpRefusal("Not changed: the name must be text.");
        if (folder.folder === undefined && name.name === undefined && args.sort === undefined) {
          throw new McpRefusal("Nothing to change: give name, folder or sort.");
        }
        // E3 (phase-ap): the folder under the item's kind's top folder ("gym" → "outfits/gym"); a new one is the agent's
        let path = folder.folder;
        if (path !== undefined) {
          const had = await getWardrobeItemForUser(ctx.admin, ctx.userId, args.id.toLowerCase());
          if (!had) throw new McpRefusal("No wardrobe item with that id in your account (list_wardrobe has the ids).");
          path = libraryPath(had.kind, path);
          await ensureAgentFolder(ctx.admin, ctx.userId, path);
        }
        const item = await updateWardrobeItem(ctx.admin, ctx.userId, args.id.toLowerCase(), {
          folder: path,
          sort: args.sort,
          name: name.name,
        });
        if (!item) throw new McpRefusal("No wardrobe item with that id in your account (list_wardrobe has the ids).");
        return { item: wardrobeView(item) };
      }),
  );

  server.registerTool(
    "wardrobe_rename_folder",
    {
      title: "Rename a wardrobe folder",
      description:
        "Rename or move a folder within one wardrobe tab: every item in it and in its subfolders moves along (subfolders keep their names). " +
        "Free. Answers how many items moved, the tab's folders now, and the items in the renamed folder.",
      inputSchema: MANAGE_SHAPES.wardrobe_rename_folder,
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) =>
      answer("wardrobe_rename_folder", async () => {
        const raw = readRenameFolder({ kind: args.kind, from: args.from, to: args.to });
        if ("error" in raw) throw new McpRefusal(`Not renamed: ${raw.error}`);
        // E3 (phase-ap): both under the kind's top folder; the three top folders keep their names
        const tops = Object.values(LIBRARY_TOP) as string[];
        const [from, to] = [libraryPath(raw.kind, raw.from), libraryPath(raw.kind, raw.to)];
        if (tops.includes(from) || tops.includes(to)) {
          throw new McpRefusal("Not renamed: the three top folders (outfits, backgrounds, props) keep their names — rename a folder inside one.");
        }
        const read = readRenameFolder({ kind: raw.kind, from, to });
        if ("error" in read) throw new McpRefusal(`Not renamed: ${read.error}`);
        const out = await renameWardrobeFolder(ctx.admin, ctx.userId, read);
        if ("error" in out) throw new McpRefusal(`Not renamed: ${out.error}`);
        if (out.moved === 0 && read.to !== read.from) {
          throw new McpRefusal(`Nothing moved: there is no ${read.kind} folder "${read.from}" (list_wardrobe → paths).`);
        }
        const all = await listWardrobeForUser(ctx.admin, ctx.userId, read.kind);
        return {
          moved: out.moved,
          kind: read.kind,
          from: read.from,
          to: read.to,
          folders: folderTree(all),
          items: itemsIn(all, read.to, true).map(wardrobeView),
        };
      }),
  );

  server.registerTool(
    "wardrobe_move",
    {
      title: "Move wardrobe items",
      description:
        "Move several wardrobe items into one folder (each stays in its own tab: outfit / background / misc); they go last there, in the " +
        "order given. Every id must be yours, else nothing moves. Free. Answers the items as list_wardrobe shows them.",
      inputSchema: MANAGE_SHAPES.wardrobe_move,
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) =>
      answer("wardrobe_move", async () => {
        const folder = readWardrobeFolder(args.folder);
        if (!folder.ok) throw new McpRefusal(`Nothing moved: ${WARDROBE_FOLDER_ERROR}`);
        const items = await ownWardrobeItems(ctx, args.ids, "moved");
        // E3 (phase-ap): each item into the folder under ITS kind's top folder ("gym" → "outfits/gym" / "props/gym");
        // a folder that did not exist is made first, marked as the agent's
        const pathOf = (it: WardrobeItem) => libraryPath(it.kind, folder.folder ?? "");
        const made: string[] = [];
        for (const p of [...new Set(items.map(pathOf))]) if (await ensureAgentFolder(ctx.admin, ctx.userId, p)) made.push(p);
        const out: Obj[] = [];
        let moved = 0;
        for (const it of items) {
          const now = await updateWardrobeItem(ctx.admin, ctx.userId, it.id, { folder: pathOf(it) });
          if (!now) continue; // removed in between
          if (now.folder !== it.folder) moved++;
          out.push(wardrobeView(now));
        }
        return { moved, folders: [...new Set(items.map(pathOf))], ...(made.length ? { new_folders: made } : {}), items: out };
      }),
  );

  server.registerTool(
    "wardrobe_delete",
    {
      title: "Delete wardrobe items",
      description:
        `Remove wardrobe items from the library. ${DELETE_WORDS} Deleting is permanent for the row; the picture FILE stays on storage ` +
        "(old jobs point at it). A character whose default outfit it was has none afterwards. Every id must be yours, else nothing is deleted. " +
        "Answers the removed items and the characters that lost their default outfit.",
      inputSchema: MANAGE_SHAPES.wardrobe_delete,
      annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    async (args) =>
      answer("wardrobe_delete", async () => {
        await assertNotPaused(ctx);
        const items = await ownWardrobeItems(ctx, args.ids, "deleted");
        const outfitIds = items.filter((i) => i.kind === "outfit").map((i) => i.id);
        let lost: { id: string; name: string }[] = [];
        if (outfitIds.length) {
          const { data, error } = await ctx.admin
            .from("characters")
            .select("id, name")
            .eq("user_id", ctx.userId)
            .in("default_outfit_id", outfitIds);
          if (error) throw new Error(`characters read: ${error.message}`);
          lost = (data ?? []) as { id: string; name: string }[];
        }
        const deleted: Obj[] = [];
        for (const it of items) if (await deleteWardrobeItem(ctx.admin, ctx.userId, it.id)) deleted.push(wardrobeView(it));
        return { deleted, count: deleted.length, characters_lost_default_outfit: lost, files: FILES_STAY };
      }),
  );

  // ── characters ──
  server.registerTool(
    "character_create",
    {
      title: "Create a character",
      description:
        "A new character with a name, a gender and optional default notes / extra / video settings. It has no pictures yet (has_face false): " +
        "add a face with character_asset_add before using it. Free. Answers the character as list_characters shows it.",
      inputSchema: MANAGE_SHAPES.character_create,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) =>
      answer("character_create", async () => {
        const fields = readCharacterFields({ ...args }, true);
        if ("error" in fields) throw new McpRefusal(`Not created: ${fields.error}`);
        // WD1: created_by = the token's person (team.ts actorOf — null before phase-by: not written), as the route's
        return { character: characterView(await createCharacter(ctx.admin, ctx.userId, fields, actorOf(ctx))) };
      }),
  );

  server.registerTool(
    "character_update",
    {
      title: "Edit a character",
      description:
        "Change a character's name, gender, default notes, extra instruction, video settings (replaced as a whole), default outfit or display " +
        "thumbnail. Only the fields you give change. Its pictures have their own tools (character_asset_*). Free. Answers the character as " +
        "list_characters shows it.",
      inputSchema: MANAGE_SHAPES.character_update,
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) =>
      answer("character_update", async () => {
        const { id, default_outfit_id, avatar_url, ...rest } = args;
        const body: Obj = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
        if (!Object.keys(body).length && default_outfit_id === undefined && avatar_url === undefined) {
          throw new McpRefusal("Nothing to change: give at least one field.");
        }
        const fields = readCharacterFields(body, false);
        if ("error" in fields) throw new McpRefusal(`Not changed: ${fields.error}`);
        let avatarUrl: string | null | undefined;
        if (avatar_url === null) avatarUrl = null;
        else if (avatar_url !== undefined) {
          const bad = ownPictureError(avatar_url, ownerSetOf(ctx), "avatar_url");
          if (bad) throw new McpRefusal(`Not changed: ${bad}`);
          avatarUrl = avatar_url.trim();
        }
        const out = await updateCharacter(ctx.admin, ctx.userId, id.toLowerCase(), fields, {
          avatarUrl,
          defaultOutfitId: default_outfit_id,
        });
        if (!out.ok) {
          throw new McpRefusal(
            out.status === 404 ? NO_CHARACTER : `Not changed: ${out.error} (default_outfit_id takes a list_wardrobe item of kind outfit).`,
          );
        }
        return { character: characterView(out.character) };
      }),
  );

  server.registerTool(
    "character_delete",
    {
      title: "Delete a character",
      description:
        `Delete a character and all its picture entries. ${DELETE_WORDS} Deleting is permanent for the rows; every FILE stays on storage, ` +
        "and its videos stay in the Studio (no longer linked to it). Answers what was deleted.",
      inputSchema: MANAGE_SHAPES.character_delete,
      annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    async (args) =>
      answer("character_delete", async () => {
        await assertNotPaused(ctx);
        const id = args.id.toLowerCase();
        const before = await getCharacterForUser(ctx.admin, ctx.userId, id);
        if (!before) throw new McpRefusal(NO_CHARACTER);
        if (!(await deleteCharacter(ctx.admin, ctx.userId, id))) throw new McpRefusal(NO_CHARACTER); // gone in between
        const pictures = CHARACTER_ROLES.reduce((n, r) => n + (before.assets?.[r]?.length ?? 0), 0);
        return {
          deleted: characterView(before),
          pictures_removed: pictures,
          files: "Every file stays on storage; the character's videos stay in the Studio (no longer linked to it).",
        };
      }),
  );

  server.registerTool(
    "character_asset_add",
    {
      title: "Add a character picture",
      description:
        "Record a picture as a new version of a character's face, body or expressions sheet, or as one of her extras (role extra: any other picture of hers, with a label — required). The picture must ALREADY be on your storage — " +
        "this tool uploads nothing: use a url you have (list_wardrobe, list_characters, a generate_image output, copy_trending_media), or put a " +
        "local file there first with presign_upload (scope {kind: \"refs\", character_id}). The first picture of a role, or make_default, becomes " +
        "the ★ default (never an extra). for_use tags what it is for (e.g. a second expression sheet for videos only); label names it. " + FOR_USE_RULE + " " +
        `SLOTS: give slot (1–${SLOT_COUNT}) to put it in one of her 18 reference slots — ${SLOT_RULE}; a filled slot sends it to her extras as "{name} 2" ` +
        "unless replace: true; nobg_url records its no-background copy. " +
        "Free. Answers the picture and the character as list_characters shows it (with a slot: `placed` slot | extras, `replaced` = the picture that left).",
      inputSchema: MANAGE_SHAPES.character_asset_add,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) =>
      answer("character_asset_add", async () => {
        const characterId = args.character_id.toLowerCase();
        // SL1: a slot sets the kind (role may be left out)
        const slot = args.slot ?? null;
        const role = args.role ?? (slot !== null ? slotRole(slot) : undefined);
        if (!role) throw new McpRefusal(`Not added: give role (face, body, expressions or extra) or slot (1–${SLOT_COUNT}).`);
        const use = assetUse(args);
        const url = args.url.trim();
        const own = ownPictureError(url, ownerSetOf(ctx), "url");
        if (own) throw new McpRefusal(`Not added: ${own}`);
        // E3 pre-flight: JPEG / PNG / WebP, ≥ 240 × 240 px, read from the file (never converted or upscaled)
        const pic = await checkLibraryPicture(url);
        if (!pic.ok) throw new McpRefusal(`Not added: ${pic.error}`);
        const out = await addCharacterAsset(
          ctx.admin,
          ctx.userId,
          {
            characterId,
            role,
            url,
            name: (args.name ?? "").trim().slice(0, 200) || null,
            width: pic.width,
            height: pic.height,
            makeDefault: args.make_default === true,
            ...use,
            addedBy: actorOf(ctx), // WD1 (phase-cd): who added it = the token's person (null before phase-by: not written)
            ...(slot !== null ? { slot } : {}),
            ...(args.replace === true ? { replace: true } : {}),
            ...(typeof args.nobg_url === "string" ? { nobgUrl: args.nobg_url.trim() } : {}),
          },
          (url) => ownPictureError(url, ownerSetOf(ctx), "url"),
          characterFolderUrlError(ownerSetOf(ctx), characterId), // SL1: the copy sits in HER folder (the route's rule)
        );
        if (!out.ok) throw new McpRefusal(out.status === 404 ? NO_CHARACTER : `Not added: ${out.error}`);
        // SL1: where a slot add landed, in words
        const note = slot !== null && out.placed === "extras"
          ? `${slotTitle(slot)} was filled, so the picture went to her extras as "${out.asset.label ?? ""}"${args.replace ? "" : " (replace: true takes the slot)"}.`
          : null;
        return {
          asset: assetView(out.asset),
          ...(out.placed ? { placed: out.placed } : {}),
          ...(out.replaced ? { replaced: out.replaced } : {}),
          ...(note ? { note } : {}),
          character: await characterOrRefuse(ctx, characterId),
        };
      }),
  );

  server.registerTool(
    "character_asset_update",
    {
      title: "Edit a character picture",
      description:
        "Make a picture its role's ★ default (is_default: true — the previous default stops being one; never an extra), reorder it among the role's " +
        "versions (sort), tag what it is for (for_use: any · video · image · a model id) and/or name it (label — an extra's cannot be cleared). " + FOR_USE_RULE + " " +
        `SLOTS: slot (1–${SLOT_COUNT}) puts it in one of her 18 reference slots (a filled one swaps), slot: null moves it out to her extras — ` +
        "send slot alone; a slotted picture's ★, for_use and label are its slot's (a change is refused); nobg_url records its no-background copy. " +
        "Free. Answers the picture and the character as list_characters shows it.",
      inputSchema: MANAGE_SHAPES.character_asset_update,
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) =>
      answer("character_asset_update", async () => {
        if (args.is_default === undefined && args.sort === undefined && args.for_use === undefined && args.label === undefined &&
          args.slot === undefined && args.nobg_url === undefined) {
          throw new McpRefusal("Nothing to change: give is_default: true, sort, for_use, label, slot or nobg_url.");
        }
        const use = assetUse(args);
        const id = readUuid(args.id);
        const asset = id
          ? await updateCharacterAsset(ctx.admin, ctx.userId, id, {
              ...(args.is_default === true ? { isDefault: true as const } : {}),
              ...(args.sort !== undefined ? { sort: args.sort } : {}),
              ...use,
              ...(args.slot !== undefined ? { slot: args.slot } : {}), // SL1: Put in a slot / Move to Extras (null)
              ...(args.nobg_url !== undefined ? { nobgUrl: args.nobg_url === null ? null : args.nobg_url.trim() } : {}),
            }, (cid) => characterFolderUrlError(ownerSetOf(ctx), cid)).catch((e: unknown) => {
              // EX1: an extra's ★ / its label cleared · SL1: a slot's ★ / use / name, a move with more, before phase-cf —
              // refused in the core's words
              if (e instanceof AssetRefusal) throw new McpRefusal(`Not changed: ${e.message}`);
              throw e;
            })
          : null;
        if (!asset) throw new McpRefusal(NO_ASSET);
        return { asset: assetView(asset), character: await characterOrRefuse(ctx, asset.character_id) };
      }),
  );

  server.registerTool(
    "character_asset_delete",
    {
      title: "Delete a character picture",
      description:
        `Remove one picture version from a character. ${DELETE_WORDS} Deleting is permanent for the row; the FILE stays on storage. ` +
        "A removed ★ default passes to the next version of that role (promoted) — a picture in a reference slot passes nothing on: its " +
        "slot is simply empty (01 / 08 included). Removing the last face leaves the character unusable " +
        "(has_face false) until a face is added. Answers the removed picture and the character as list_characters shows it.",
      inputSchema: MANAGE_SHAPES.character_asset_delete,
      annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    async (args) =>
      answer("character_asset_delete", async () => {
        await assertNotPaused(ctx);
        const id = readUuid(args.id);
        const out = id ? await deleteCharacterAsset(ctx.admin, ctx.userId, id) : null;
        if (!out) throw new McpRefusal(NO_ASSET);
        const character = await getCharacterForUser(ctx.admin, ctx.userId, out.gone.character_id);
        const view = character ? characterView(character) : null;
        return {
          deleted: assetView(out.gone),
          was_default: out.gone.is_default,
          promoted: out.promoted,
          character: view,
          files: "The file stays on storage.",
          ...(view && view.has_face === false && out.gone.role === "face"
            ? { warning: "This character has no face picture left: it cannot be used for videos or images until one is added (character_asset_add role face)." }
            : {}),
        };
      }),
  );

  // ── labels ──
  server.registerTool(
    "wardrobe_label",
    {
      title: "Label a wardrobe item",
      description:
        `Write one wardrobe item's labels (its structured description: ${LABEL_SHAPE_WORDS}) and/or its tags (lowercase). ` +
        "The tags are what the owner's finder search matches; list_wardrobe filters on both. Free. Answers the item as list_wardrobe shows it.",
      inputSchema: MANAGE_SHAPES.wardrobe_label,
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) =>
      answer("wardrobe_label", async () => {
        const [item] = await ownWardrobeItems(ctx, [args.id], "labelled");
        const next = readWardrobeLabels(item, { labels: args.labels, tags: args.tags, mode: args.mode });
        if ("error" in next) throw new McpRefusal(`Not labelled: ${next.error}`);
        const now = await writeWardrobeLabels(ctx.admin, ctx.userId, item.id, next);
        if (!now) throw new McpRefusal("No wardrobe item with that id in your account (list_wardrobe has the ids).");
        return { item: wardrobeView(now), mode: args.mode };
      }),
  );

  server.registerTool(
    "wardrobe_label_many",
    {
      title: "Label wardrobe items",
      description:
        `Write labels and/or tags for up to 50 wardrobe items in one call (each {id, labels?, tags?}; labels shape: ${LABEL_SHAPE_WORDS}; tags lowercase). ` +
        "Every id must be yours and every entry valid — else nothing is written and the answer names what is wrong. Free. Answers the items as list_wardrobe shows them.",
      inputSchema: MANAGE_SHAPES.wardrobe_label_many,
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) =>
      answer("wardrobe_label_many", async () => {
        const ids = args.items.map((e) => e.id.toLowerCase());
        const dupes = ids.filter((x, i) => ids.indexOf(x) !== i);
        if (dupes.length) throw new McpRefusal(`Nothing labelled: an id appears twice: ${[...new Set(dupes)].join(", ")} (one entry per item).`);
        const items = await ownWardrobeItems(ctx, ids, "labelled");
        const plan = items.map((item, n) => {
          const e = args.items[n];
          const next = readWardrobeLabels(item, { labels: e.labels, tags: e.tags, mode: args.mode });
          if ("error" in next) throw new McpRefusal(`Nothing labelled: item ${n + 1} (${item.id}): ${next.error}`);
          return { item, next };
        });
        const out: Obj[] = [];
        for (const { item, next } of plan) {
          const now = await writeWardrobeLabels(ctx.admin, ctx.userId, item.id, next);
          if (now) out.push(wardrobeView(now)); // null: removed in between
        }
        return { labelled: out.length, mode: args.mode, items: out };
      }),
  );
}
