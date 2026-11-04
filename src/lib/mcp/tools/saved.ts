// MCP tools · saved (slice SV1, 2026-10-19 — opus5-changes/2026-10-19-saved/BRIEF.md §5; docs/SAVED.md). Daniel: "the
// MCP agent can do anything with that … so I don't have to download anything locally anymore". The owner's Saved
// folders — pointers to the trending store's reels (no file is ever copied twice) — through the same store as the tab
// (src/lib/saved/store.ts): list_saved_folders · list_saved · save_items · unsave_items · move_saved ·
// create_saved_folder · rename_saved_folder · delete_saved_folder. Facts-only descriptions (R1's rule). The ids are the
// trending ids as get_trending_item takes them; a folder is its id or its path ("Anna/walking reels", case aside).
// AR5 (2026-10-24 — the Feed's Trash, docs/SAVED.md "Trash (AR5)"): list_feed (the Feed as the owner sees it: no failed /
// error / cancelled job, nothing in Trash; include: "trash" adds the Trash, each with trashed_at) · feed_trash (out of
// the Feed into Saved › Trash — nothing deleted) · feed_restore (back into the Feed). Free primitives, through the same
// store as the Feed's Select mode (src/lib/saved/trash.ts). Job ids as get_job takes them (uuid, 4+ hex, an output id).
// SO1 (2026-10-28 — opus5-changes/2026-10-28-save-outputs/BRIEF.md §E): save_items / unsave_items / move_saved take
// `job_ids` beside `ids` (the owner's own jobs, as get_job takes them — resolved like feed_trash; at least one of the
// two); list_saved answers `outputs` (jobCompact + the saves) beside the reels' `items`, + output_count; type "output";
// list_saved_folders counts both (reels / outputs per folder). A job in Trash is left out of every folder.
// PI1 (2026-10-28 — opus5-changes/2026-10-28-saved-pictures/BRIEF.md §B4): save_items / unsave_items / move_saved `ids`
// take `<id>#<n>` — picture n of a post, 1-based as the lightbox shows it (its own pointer; the whole post's untouched);
// list_saved's items carry `picture` (n, 1-based; null = the whole post / a reel) and `pictures` (the post's count);
// list_saved_folders counts as the tree does (a picture saved alone is one). No new tool.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";
import { answer, jobCompact, jobSummary } from "@/lib/mcp/tools/read";
import { IdError, resolveJobRef } from "@/lib/mcp/ids";
import { TRASH_MAX_IDS } from "@/lib/saved/trashModel";
import { TrashMissingError, dbTrash, feedRows, restoreRows, trashRows, type TrashDb, type TrashRow } from "@/lib/saved/trash";
import { dbMarks, doneForItems, type MarksStore } from "@/lib/trending/marks";
import { actorOf } from "@/lib/team";
import { MAX_DEPTH, MAX_IDS, NOTE_MAX, TARGET_ID_RE, flatTree, isUuid, type SavedEntry, type SavedOutput } from "@/lib/saved/model";
import {
  SavedMissingError,
  SavedRefusal,
  dbSaved,
  deleteFolder,
  listSaved,
  mergeSaves,
  moveItems,
  renameFolder,
  resolveFolderRef,
  saveItems,
  saveOutputs,
  tree,
  unsave,
  type SavedDb,
} from "@/lib/saved/store";

type Obj = Record<string, unknown>;

/** what the tools reach the store and the marks through (the golden passes memory ones). TM1 (2026-11-04): `team.by` = the
 *  token's person (team.ts actorOf(ctx) — null before phase-by): a new save / folder carries saved_by / created_by, a mark
 *  marked_by, exactly as the routes write them */
export type SavedToolDeps = {
  saved: (admin: SupabaseClient, team?: { by?: string | null; columns?: boolean }) => SavedDb;
  marks: (admin: SupabaseClient, team?: { by?: string | null }) => MarksStore;
  /** AR5: the Trash's store */
  trash: (admin: SupabaseClient) => TrashDb;
  /** AR5: a job id as given (uuid, 4+ hex, an output id) → its uuid (src/lib/mcp/ids.ts) */
  resolveJob: (admin: SupabaseClient, userId: string, raw: string) => Promise<string>;
};
const DEPS: SavedToolDeps = { saved: dbSaved, marks: dbMarks, trash: dbTrash, resolveJob: resolveJobRef };

export const SAVED_TOOL_NAMES = [
  "list_saved_folders",
  "list_saved",
  "save_items",
  "unsave_items",
  "move_saved",
  "create_saved_folder",
  "rename_saved_folder",
  "delete_saved_folder",
  "list_feed",
  "feed_trash",
  "feed_restore",
] as const;

/** a store refusal / a missing table (phase-bg, phase-bk) → the agent's words */
async function run(work: () => Promise<Obj>): Promise<Obj> {
  try {
    return await work();
  } catch (e) {
    if (e instanceof SavedRefusal || e instanceof SavedMissingError || e instanceof TrashMissingError) throw new McpRefusal(e.message);
    throw e;
  }
}

// ── AR5: the Feed and its Trash ──────────────────────────────────────────────────────────────────────────────────────
export type ListFeedArgs = { include?: "trash"; mode?: "video" | "swap" | "upscale" | "carousel" | "model"; character_id?: string; limit?: number; cursor?: string; full?: boolean };
/** list_feed: the Feed's jobs, compact (get_job's view), + trashed_at for a job in Trash (include: "trash") */
export async function listFeedTool(db: TrashDb, userId: string, a: ListFeedArgs): Promise<Obj> {
  if (a.character_id && !isUuid(a.character_id)) throw new McpRefusal("character_id is a character's id (list_characters).");
  const limit = a.limit ?? 20;
  const got = await feedRows(db, userId, { trash: a.include === "trash", mode: a.mode ?? null, characterId: a.character_id?.toLowerCase() ?? null, limit, cursor: a.cursor ?? null });
  const view = (r: TrashRow): Obj => ({ ...(a.full ? jobSummary(r) : jobCompact(r)), ...(r.trashed_at ? { trashed_at: r.trashed_at } : {}) });
  const next = got.rows.length === limit && got.rows.length ? got.rows[got.rows.length - 1].created_at : null;
  return { jobs: got.rows.map(view), count: got.rows.length, ...(next ? { next_cursor: next } : {}) };
}
/** the ids as given → the uuids (an id that names nothing of the owner's → `unknown`, with its words) */
async function resolveAll(d: SavedToolDeps, admin: SupabaseClient, userId: string, ids: readonly string[]): Promise<{ uuids: string[]; unknown: string[] }> {
  const uuids: string[] = [];
  const unknown: string[] = [];
  for (const raw of ids) {
    try {
      const id = (await d.resolveJob(admin, userId, raw)).toLowerCase();
      if (!uuids.includes(id)) uuids.push(id);
    } catch (e) {
      if (e instanceof IdError) unknown.push(raw);
      else throw e;
    }
  }
  return { uuids, unknown };
}
export async function feedTrashTool(d: SavedToolDeps, admin: SupabaseClient, userId: string, ids: readonly string[]): Promise<Obj> {
  const { uuids, unknown } = await resolveAll(d, admin, userId, ids);
  const r = uuids.length ? await trashRows(d.trash(admin), userId, uuids) : { trashed: 0, already: 0, missing: [] };
  return { trashed: r.trashed, already: r.already, missing: [...unknown, ...r.missing] };
}
export async function feedRestoreTool(d: SavedToolDeps, admin: SupabaseClient, userId: string, ids: readonly string[]): Promise<Obj> {
  const { uuids, unknown } = await resolveAll(d, admin, userId, ids);
  const r = uuids.length ? await restoreRows(d.trash(admin), userId, uuids) : { restored: 0, already: 0, missing: [] };
  return { restored: r.restored, already: r.already, missing: [...unknown, ...r.missing] };
}

// ── the answers (exported: the golden pins their shapes) ────────────────────────────────────────────────────────────
export async function listSavedFolders(db: SavedDb, userId: string): Promise<Obj> {
  const t = await tree(db, userId);
  return {
    folders: flatTree(t.folders).map((f) => ({ id: f.id, path: f.path.replace(/ \/ /g, "/"), level: f.level, reels: f.total - f.outputs, outputs: f.outputs, own: f.own })),
    reels: t.reels,
    outputs: t.outputs,
    folder_count: t.folder_count,
  };
}

/** SO1: job ids as given → the owner's uuids; one that names none of the owner's jobs → `unknown` (as given) */
async function jobUuids(d: SavedToolDeps, admin: SupabaseClient, userId: string, jobIds: readonly string[] | undefined): Promise<{ uuids: string[]; unknown: string[] }> {
  return jobIds?.length ? resolveAll(d, admin, userId, jobIds) : { uuids: [], unknown: [] };
}
const NO_TARGETS = "Give ids (trending reels), job_ids (your jobs), or both.";

/** one entry, compact: id · type · picture · pictures · handle · length · folder · for · note · done_for (PI1: a picture
 *  saved alone — `picture` n, 1-based; its own file's length) */
export function savedEntryView(e: SavedEntry, chars: ReadonlyMap<string, string>, doneFor: readonly string[]): Obj {
  const s = e.saves[0];
  const m = e.slide !== null ? e.item.media[e.slide] : (e.item.media.find((x) => x.kind === "video") ?? e.item.media[0]);
  return {
    id: e.item.id,
    type: e.item.type,
    picture: e.slide !== null ? e.slide + 1 : null,
    pictures: e.item.media.length,
    handle: e.item.author_handle,
    seconds: m?.duration_seconds ?? null,
    folder: s.folder.replace(/ \/ /g, "/"),
    ...(e.saves.length > 1 ? { also_in: e.saves.slice(1).map((x) => x.folder.replace(/ \/ /g, "/")) } : {}),
    for: s.character_id ? { id: s.character_id, name: chars.get(s.character_id) ?? null } : null,
    note: s.note,
    done_for: doneFor,
    saved_at: s.saved_at,
  };
}

/** SO1: one saved output, compact: get_job's compact view + `saves` (the folders holding it in scope, newest first) */
export function savedOutputView(o: SavedOutput): Obj {
  return { ...jobCompact(o.row), saves: o.saves.map((s) => ({ folder: s.folder.replace(/ \/ /g, "/"), note: s.note, saved_at: s.saved_at })) };
}

export type ListSavedArgs = { folder?: string; recursive?: boolean; type?: "reel" | "carousel" | "output"; character?: string; limit?: number };
export async function listSavedTool(db: SavedDb, marks: MarksStore, userId: string, a: ListSavedArgs): Promise<Obj> {
  const folder = a.folder?.trim() ? await resolveFolderRef(db, userId, a.folder) : null;
  if (a.character && !isUuid(a.character)) throw new McpRefusal("character is a character's id (list_characters).");
  const got = await listSaved(db, userId, folder?.id ?? null, {
    recursive: !!a.recursive,
    filters: { type: a.type ?? null, character: a.character?.toLowerCase() ?? null },
    limit: a.limit ?? 100,
  });
  const items = got.entries.map((e) => e.item);
  const [done, chars] = await Promise.all([doneForItems(marks, userId, items), marks.characters(userId)]);
  const names = new Map(chars.map((c) => [c.id, c.name]));
  return {
    folder: folder ? folder.path.replace(/ \/ /g, "/") : null,
    recursive: got.recursive,
    items: got.entries.map((e) => savedEntryView(e, names, done.get(e.item.id) ?? [])),
    outputs: got.outputs.map(savedOutputView),
    count: got.entries.length,
    output_count: got.outputs.length,
    total: got.total,
  };
}

const slashes = (p: string) => p.replace(/ \/ /g, "/");

// ── the shapes ───────────────────────────────────────────────────────────────────────────────────────────────────────
const folderRef = z.string().min(1).max(400);
const jobRef = z.string().trim().min(4).max(64);
/** a trending id — PI1: or `<id>#<n>` (picture n of a post, 1-based) */
const itemId = z.string().regex(TARGET_ID_RE, 'a trending item id, or "<id>#<n>"');
const IDS_WORDS = 'a trending id as get_trending_item takes it, or "<id>#<n>" for picture n of a post (1-based, as the lightbox shows it)';
const ids = z.array(itemId).min(1).max(MAX_IDS);
/** SO1: the owner's jobs, as get_job takes them */
const jobIds = z.array(jobRef).min(1).max(MAX_IDS);
export const SAVED_SHAPES = {
  list_saved_folders: {},
  list_saved: {
    folder: folderRef.optional().describe('A folder id or path, e.g. "Anna/walking reels". Absent = every saved reel and job.'),
    recursive: z.boolean().optional().describe("true = the folder's subfolders too. Default false."),
    type: z.enum(["reel", "carousel", "output"]).optional().describe('"reel" or "carousel" (the reels of that kind, no jobs) or "output" (the saved jobs only). Absent = all.'),
    character: z.string().max(64).optional().describe("Only the saves for this character (an id from list_characters): a reel saved for her, a job made with her."),
    limit: z.number().int().min(1).max(500).optional().describe("Reels and jobs, 1–500 of each (default 100), saved newest first."),
  },
  save_items: {
    folder: folderRef.describe(`A folder id or path, e.g. "Anna/walking reels" — the folders of a path that are missing are created (≤ ${MAX_DEPTH} levels).`),
    ids: ids.optional().describe(`1–${MAX_IDS} ids, each ${IDS_WORDS}. A picture is saved by itself (its own save, beside or without the whole post's).`),
    job_ids: jobIds.optional().describe(`1–${MAX_IDS} of the owner's job ids, as get_job takes them (a uuid, 4+ hex of it, an output id). At least one of ids / job_ids.`),
    character: z.string().max(64).optional().describe("The character the reels are saved for (an id from list_characters). A job keeps its own character."),
    note: z.string().max(NOTE_MAX).optional().describe("Words kept with each save."),
  },
  unsave_items: {
    folder: folderRef.describe("A folder id or path."),
    ids: ids.optional().describe(`The ids to take out of that folder, each ${IDS_WORDS} — that exact save (a whole post's id never takes its pictures' saves, nor the reverse).`),
    job_ids: jobIds.optional().describe("The job ids to take out of that folder (as get_job takes them). At least one of ids / job_ids."),
  },
  move_saved: {
    from: folderRef.describe("The folder they are in (id or path)."),
    to: folderRef.describe("The folder they go to (id or path; created when missing)."),
    ids: ids.optional().describe(`The ids to move, each ${IDS_WORDS} — that exact save.`),
    job_ids: jobIds.optional().describe("The job ids to move (as get_job takes them). At least one of ids / job_ids."),
  },
  create_saved_folder: {
    path: z.string().min(1).max(400).describe(`The folder's path, e.g. "Anna/walking reels" — every missing level is created (≤ ${MAX_DEPTH} levels).`),
  },
  rename_saved_folder: {
    folder: folderRef.describe("A folder id or path."),
    name: z.string().min(1).max(80).describe('The new name (no "/").'),
  },
  delete_saved_folder: {
    id: folderRef.describe("A folder id or path."),
    force: z.boolean().optional().describe("true = delete it even when it holds saves (only the saves go; the reels stay in Trending, the jobs in the Feed)."),
  },
  list_feed: {
    include: z.enum(["trash"]).optional().describe('"trash" = the jobs in Trash too, each with trashed_at. Absent = the Feed as the owner sees it.'),
    mode: z
      .enum(["video", "swap", "upscale", "carousel", "model"])
      .optional()
      .describe('"video" (Wan 3.0 Prime), "swap" (Qwen images), "upscale", "carousel" (slides), "model" (run_model runs). Absent = all.'),
    character_id: z.string().max(64).optional().describe("Only jobs made with this character (an id from list_characters)."),
    limit: z.number().int().min(1).max(100).optional().describe("How many, newest first: 1–100 (default 20)."),
    cursor: z.string().datetime({ offset: true }).optional().describe("The next page: the previous answer's next_cursor."),
    full: z.boolean().optional().describe("true = each job's full row (settings, via, references). Default: the compact row."),
  },
  feed_trash: {
    ids: z.array(jobRef).min(1).max(TRASH_MAX_IDS).describe(`1–${TRASH_MAX_IDS} job ids: a uuid, 4+ hex of it, or an output id ("5e35/c-005").`),
  },
  feed_restore: {
    ids: z.array(jobRef).min(1).max(TRASH_MAX_IDS).describe(`1–${TRASH_MAX_IDS} job ids in Trash (list_feed with include: "trash" shows them).`),
  },
} as const;

// ── registration ─────────────────────────────────────────────────────────────────────────────────────────────────────
export function registerSaved(server: McpServer, ctx: McpCtx, deps: Partial<SavedToolDeps> = {}): void {
  const d: SavedToolDeps = { ...DEPS, ...deps };
  // TM1: the token's person stamps what it writes (saved_by / created_by; nothing before phase-by)
  const by = actorOf(ctx);
  const db = () => d.saved(ctx.admin, { by });
  const u = ctx.userId;

  server.registerTool(
    "list_saved_folders",
    {
      title: "List saved folders",
      description:
        "The owner's Saved folders, in tree order: {id, path (\"Anna/walking reels\"), level (1 = top), reels / outputs (distinct " +
        `trending reels — a post's picture saved by itself counts as one — / own jobs in it and its subfolders), own (saves directly in it)}, + reels / outputs / folder_count overall. Up to ${MAX_DEPTH} ` +
        "levels. A save is a pointer to a trending reel or to one of the owner's jobs — nothing is copied; a job in Trash is not counted. Free, reads only.",
      inputSchema: SAVED_SHAPES.list_saved_folders,
      annotations: { readOnlyHint: true },
    },
    async () => answer("list_saved_folders", () => run(() => listSavedFolders(db(), u))),
  );

  server.registerTool(
    "list_saved",
    {
      title: "List saved",
      description:
        "The reels in a Saved folder (or every saved reel), saved newest first. Each, compact: {id (the trending id — " +
        "get_trending_item takes it), type, picture (n, 1-based: that picture of the post saved by itself — \"<id>#<n>\" names it; " +
        "null = the whole post / a reel), pictures (the post's count), handle, seconds, folder (path), also_in? (other folders " +
        "holding it), for {id, name} (the character it was saved for), note, done_for [character ids], saved_at}. A post and one " +
        "of its pictures saved apart are two items. outputs = the owner's own jobs saved there " +
        "(get_job's compact view + saves [{folder, note, saved_at}]; a job in Trash is left out). count / output_count = each list's " +
        "length; total = both before limit. Free, reads only.",
      inputSchema: SAVED_SHAPES.list_saved,
      annotations: { readOnlyHint: true },
    },
    async (args) => answer("list_saved", () => run(() => listSavedTool(db(), d.marks(ctx.admin, { by }), u, args))),
  );

  server.registerTool(
    "save_items",
    {
      title: "Save items",
      description:
        "Save trending reels / posts — or one picture of a post, \"<id>#<n>\" (1-based) — and / or the owner's own jobs into a Saved " +
        "folder — a pointer each, nothing copied; one already in that " +
        "folder stays as it is (counted in `already`). The folder path's missing levels are created. Answers {folder {id, path}, " +
        "saved, already, missing (ids the trending store does not hold — or a picture the post does not have —, job ids that name " +
        "none of the owner's jobs), created " +
        "(folders made)} — the counts over both kinds. A job's save carries the job's own character. A library reel's copy onto " +
        "our storage is asked for. Free.",
      inputSchema: SAVED_SHAPES.save_items,
    },
    async (args) =>
      answer("save_items", () =>
        run(async () => {
          if (!args.ids?.length && !args.job_ids?.length) throw new McpRefusal(NO_TARGETS);
          if (args.character && !isUuid(args.character)) throw new McpRefusal("character is a character's id (list_characters).");
          const jobs = await jobUuids(d, ctx.admin, u, args.job_ids);
          const f = await resolveFolderRef(db(), u, args.folder, true);
          const note = args.note?.trim() || null;
          const reels = args.ids?.length ? await saveItems(db(), u, f.id, args.ids, args.character?.toLowerCase() ?? null, note) : null;
          const outs = jobs.uuids.length ? await saveOutputs(db(), u, f.id, jobs.uuids, note) : null;
          const r = mergeSaves(reels, outs ?? (reels ? null : { folder: { id: f.id, path: f.path }, saved: 0, already: 0, missing: [] }));
          return { folder: { id: r.folder.id, path: slashes(r.folder.path) }, saved: r.saved, already: r.already, missing: [...r.missing, ...jobs.unknown], created: f.created };
        }),
      ),
  );

  server.registerTool(
    "unsave_items",
    {
      title: "Unsave items",
      description:
        "Take reels (or a post's picture, \"<id>#<n>\" — that save alone) and / or the owner's jobs out of one Saved folder — the " +
        "pointers only; the reels stay in Trending, the jobs in the Feed, both in any other folder. Answers {folder, removed}. Free.",
      inputSchema: SAVED_SHAPES.unsave_items,
    },
    async (args) =>
      answer("unsave_items", () =>
        run(async () => {
          if (!args.ids?.length && !args.job_ids?.length) throw new McpRefusal(NO_TARGETS);
          const f = await resolveFolderRef(db(), u, args.folder);
          const jobs = await jobUuids(d, ctx.admin, u, args.job_ids);
          const r = await unsave(db(), u, f.id, args.ids ?? [], jobs.uuids);
          return { folder: slashes(f.path), removed: r.removed };
        }),
      ),
  );

  server.registerTool(
    "move_saved",
    {
      title: "Move saved",
      description:
        "Move saved reels (or a post's picture, \"<id>#<n>\" — that save alone) and / or saved jobs from one folder to another (`to` " +
        "is created when missing). One already in `to` keeps " +
        "that save and leaves `from` (counted in `already`). Answers {moved, already, to {id, path}}. Free.",
      inputSchema: SAVED_SHAPES.move_saved,
    },
    async (args) =>
      answer("move_saved", () =>
        run(async () => {
          if (!args.ids?.length && !args.job_ids?.length) throw new McpRefusal(NO_TARGETS);
          const from = await resolveFolderRef(db(), u, args.from);
          const jobs = await jobUuids(d, ctx.admin, u, args.job_ids);
          const to = await resolveFolderRef(db(), u, args.to, true);
          const r = await moveItems(db(), u, from.id, to.id, args.ids ?? [], jobs.uuids);
          return { moved: r.moved, already: r.already, to: { id: r.folder.id, path: slashes(r.folder.path) } };
        }),
      ),
  );

  server.registerTool(
    "create_saved_folder",
    {
      title: "Create saved folder",
      description: `Create a Saved folder by its path ("Anna/walking reels"); the missing levels are made, an existing one is reused. ≤ ${MAX_DEPTH} levels, names unique among siblings (case aside). Answers {id, path, created}. Free.`,
      inputSchema: SAVED_SHAPES.create_saved_folder,
    },
    async (args) =>
      answer("create_saved_folder", () =>
        run(async () => {
          const f = await resolveFolderRef(db(), u, args.path, true);
          return { id: f.id, path: slashes(f.path), created: f.created };
        }),
      ),
  );

  server.registerTool(
    "rename_saved_folder",
    {
      title: "Rename saved folder",
      description: "Rename a Saved folder (its saves and subfolders stay). Answers {id, path}. Free.",
      inputSchema: SAVED_SHAPES.rename_saved_folder,
    },
    async (args) =>
      answer("rename_saved_folder", () =>
        run(async () => {
          const f = await resolveFolderRef(db(), u, args.folder);
          const r = await renameFolder(db(), u, f.id, args.name.replace(/\s+/g, " ").trim());
          return { id: r.id, path: slashes(r.path) };
        }),
      ),
  );

  server.registerTool(
    "delete_saved_folder",
    {
      title: "Delete saved folder",
      description:
        "Delete a Saved folder and its subfolders. One that holds saves is refused unless force: true — then only the saves go " +
        "(the reels stay in Trending, the jobs in the Feed; no file is touched). Answers {folders, unsaved}. Free.",
      inputSchema: SAVED_SHAPES.delete_saved_folder,
    },
    async (args) =>
      answer("delete_saved_folder", () =>
        run(async () => {
          const f = await resolveFolderRef(db(), u, args.id);
          return { path: slashes(f.path), ...(await deleteFolder(db(), u, f.id, !!args.force)) };
        }),
      ),
  );

  server.registerTool(
    "list_feed",
    {
      title: "List feed",
      description:
        "The Feed as the owner sees it, newest first: every job except failed / cancelled ones (list_jobs has those) and the ones " +
        'in Trash. include: "trash" adds the Trash, each such job with trashed_at. Compact like get_job (full: true = the full ' +
        "row); filters mode, character_id; a full page answers next_cursor (pass it as cursor). Free, reads only.",
      inputSchema: SAVED_SHAPES.list_feed,
      annotations: { readOnlyHint: true },
    },
    async (args) => answer("list_feed", () => run(() => listFeedTool(d.trash(ctx.admin), u, args))),
  );

  server.registerTool(
    "feed_trash",
    {
      title: "Move to Trash",
      description:
        "Move jobs out of the Feed into Saved › Trash — nothing is deleted, no file is touched; History and Costs keep them; " +
        "feed_restore brings them back. A job already in Trash is counted in `already`; an id that names none of the owner's " +
        "jobs is listed in `missing`. Answers {trashed, already, missing}. Free.",
      inputSchema: SAVED_SHAPES.feed_trash,
    },
    async (args) => answer("feed_trash", () => run(() => feedTrashTool(d, ctx.admin, u, args.ids))),
  );

  server.registerTool(
    "feed_restore",
    {
      title: "Restore from Trash",
      description:
        "Bring jobs back from Saved › Trash into the Feed (the Trash's one action — it is never emptied). A job not in Trash is " +
        "counted in `already`; an id that names none of the owner's jobs is listed in `missing`. Answers {restored, already, missing}. Free.",
      inputSchema: SAVED_SHAPES.feed_restore,
    },
    async (args) => answer("feed_restore", () => run(() => feedRestoreTool(d, ctx.admin, u, args.ids))),
  );
}
