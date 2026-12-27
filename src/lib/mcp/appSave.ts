// AO6 (2026-12-27 — Bartolic: "yes make sure the connector has that ability please"): the connector's SAVE tool — the
// app's Save (the Saved picker → POST /api/saved/items), from Claude. Before it a Claude that made or upscaled something
// had to go through the browser to put it in a Saved folder, and the Content Tracker only takes files saved in one.
//   save_to_folder   the account's own generations, by file URL or id → a Saved folder that is already there (its id, or
//                    its name / path as find_media takes it). lib/saved/store.ts saveOutputs: one pointer per (folder,
//                    generation), the generation's own character on it, a repeat = already; nothing is copied or moved.
// A save holds the WHOLE generation (as in the app), so "<id>#2" saves the generation file 2 belongs to.
// The app's save guard (SG1, lib/saved/saveGuard.ts) asks before one character's work goes into another's folder: here the
// question is the refusal's words, and `anyway: true` the person's yes. No confirm code: a save is free, stays inside the
// app and is undone there with Unsave.
// SERVER ONLY.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { MAX_IDS, NOTE_MAX, rowCharacterOf } from "@/lib/saved/model";
import { SAVE_GUARD_COPY, folderCharacterOf, saveGuardOf, saveGuardText } from "@/lib/saved/saveGuard";
import type { SavedDb } from "@/lib/saved/store";
import { actorOf } from "@/lib/team";
import { jsonText } from "@/lib/mcp/appMedia";
import { flatFolders } from "@/lib/mcp/appRead";
import { filesPicked, savedFolderOf, type CtMissing } from "@/lib/mcp/appTracker";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOTHING = "Nothing was saved.";

export const SAVE_TOOL_WORDS = {
  oneFolder: `Name the Saved folder one way: folder (its id) or folder_name (its name or path). ${NOTHING}`,
  noFiles: "that generation has no finished file yet.",
  notDone: "not finished (still running, failed or cancelled): only a finished generation is saved.",
  trashed: "in the Trash: restore it first.",
  nothing: `None of these files can be saved.`,
} as const;

type SaveArgs = { folder?: string; folder_name?: string; files: string[]; note?: string; anyway?: boolean };

/** the save itself, over the files found (`ids` = their generations; `missing` = the ones that were not) */
export async function saveFound(db: SavedDb, userId: string, found: { ids: readonly string[]; missing: readonly CtMissing[] }, a: Omit<SaveArgs, "files">) {
  const { saveOutputs, tree } = await import("@/lib/saved/store");
  if (!a.folder === !a.folder_name) throw new McpRefusal(SAVE_TOOL_WORDS.oneFolder);
  const folders = (await tree(db, userId)).folders;
  const here = savedFolderOf(flatFolders(folders), a.folder, a.folder_name, NOTHING);

  const ids = [...new Set(found.ids)];
  const rows = new Map((ids.length ? await db.ownRows(userId, ids) : []).map((r) => [r.id, r]));
  const missing = [...found.missing];
  const ready = ids.filter((id) => {
    const r = rows.get(id);
    const why = !r || r.status !== "completed" ? SAVE_TOOL_WORDS.notDone : r.trashed_at ? SAVE_TOOL_WORDS.trashed : null;
    if (why) missing.push({ file: id, why });
    return !why;
  });
  if (!ready.length) throw new McpRefusal(`${SAVE_TOOL_WORDS.nothing} ${missing.slice(0, 10).map((m) => `${m.file}: ${m.why}`).join(" ")} ${NOTHING}`);

  const names = new Map([...(await db.characterNames(userId))].map(([id, n]) => [id, n.trim() || "her"]));
  const guard = a.anyway
    ? null
    : saveGuardOf({ op: "save", folderId: here.id, tree: folders, items: ready.map((id) => ({ id, origin: rowCharacterOf(rows.get(id)!) })), names });
  if (guard) {
    const instead = guard.instead ? `, or with folder: "${guard.instead.folderId}" (${SAVE_GUARD_COPY.instead(guard)})` : "";
    throw new McpRefusal(`${saveGuardText(guard)} Ask the person. On their yes call again with anyway: true${instead}. ${NOTHING}`);
  }

  const done = await saveOutputs(db, userId, here.id, ready, a.note?.trim() || null);
  // gone between the two reads
  for (const id of done.missing) missing.push({ file: id, why: SAVE_TOOL_WORDS.notDone });
  return {
    folder: done.folder,
    saved: done.saved,
    already_there: done.already,
    generations: ready.filter((id) => !done.missing.includes(id)),
    ...(missing.length ? { not_saved: missing } : {}),
    ...(folderCharacterOf(folders, here.id) ? {} : { note: "This folder is not in a character's folder: the Content Tracker only takes files saved in one." }),
  };
}

export function registerAppSave(server: McpServer, ctx: McpCtx): void {
  server.registerTool(
    "save_to_folder",
    {
      title: "Save to a Saved folder",
      description:
        "Saves the account's own generations (pictures and videos: a run's results, an upscale, something added with add_generation) into one " +
        "of its Saved folders, as the app's Save does. Free: nothing is copied, moved or generated, and what is already in that folder is left " +
        "as it is. A save holds the whole generation, every file of it. Use it when the person asks for something to be saved, or before " +
        "send_to_content_tracker, which only takes files saved in a character's folder. The folder must be there already (find_media source " +
        "saved lists them). When something was made for another character than the folder's, it is refused with the question to ask the person.",
      inputSchema: {
        folder: z.string().regex(UUID_RE).optional().describe("the Saved folder's id (find_media source saved lists them)"),
        folder_name: z.string().min(1).max(200).optional().describe('or its name or path, e.g. "Isa / real uni girl" (any case)'),
        files: z
          .array(z.string().min(8).max(2000))
          .min(1)
          .max(MAX_IDS)
          .describe(`what to save, at most ${MAX_IDS}: our storage URLs (find_media, get_run), generation ids or <generation id>#<n> (the app's Copy ID)`),
        note: z.string().max(NOTE_MAX).optional().describe("a note kept on the saves"),
        anyway: z.boolean().optional().describe("true = save into another character's folder than the one it was made for, after the person said yes to that"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (a) => {
      const { SavedMissingError, SavedRefusal, dbSaved } = await import("@/lib/saved/store");
      const { items, missing } = await filesPicked(ctx, a.files, SAVE_TOOL_WORDS.noFiles);
      try {
        const db = dbSaved(ctx.admin, { by: actorOf(ctx), columns: !!ctx.actorColumns });
        return { content: [jsonText(await saveFound(db, ctx.userId, { ids: items.map((i) => i.target.generation_id), missing }, a))] };
      } catch (e) {
        if (e instanceof SavedRefusal || e instanceof SavedMissingError) throw new McpRefusal(e.message);
        throw e;
      }
    },
  );
}
