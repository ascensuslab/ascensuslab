// AM1 (2026-12-14): the runs already made of a photo for a character — the reads behind POST /api/studio/already-made.
// SERVER ONLY (the service-role client, every read scoped by the account). Three rounds at most, few columns, no new index:
//   runs    the runs named (by id) and, when asked, the files' runs: the account's Studio runs of the last FIND_DAYS days
//           whose stamp names one of the files (workflow_runs_studio_top_idx walks them newest first; only the matches
//           come back, ≤ FIND_MAX a read)
//   outputs their finished final rows (generations_user_run_id_idx) beside the batches' children and the folders
//   saved   which of those rows sit in a folder of HER tree (saved_items_generation_idx): a save in a free folder, or in
//           another character's, does not count
// What counts as an output is what the originals' view shows (OriginalBox outputsOfRuns): finished, not a step on the way,
// not in Trash, archived or cleared.

import type { SupabaseClient } from "@supabase/supabase-js";
import { feedFilter } from "@/components/feed/feedList";
import { isStepRow } from "@/components/feed/jobsView";
import { workflowRunName } from "@/lib/imageEdit/models";
import { gradedSwapImages } from "@/lib/jobs";
import { subtreeIds, type SavedFolderRow } from "@/lib/saved/model";
import { timedPart, type Timings } from "@/lib/serverTiming";
import { fileKeyOf, needleOf, type MadeAsk, type MadeRun } from "./alreadyMade";
import { isOutfitExtraction } from "./outfitExtraction";
import { readStudioStamp } from "./play";
import { tryOfRun } from "./stripRead";

export const MADE_TIMING_PARTS = ["gate", "runs", "outputs", "saved", "n"] as const;
export type MadePart = (typeof MADE_TIMING_PARTS)[number];

/** how far back an uploaded or candid photo's runs are looked for */
export const FIND_DAYS = 60;
const FIND_MAX = 60;
/** files a read (their paths go in the query string) */
const FILES_PER_READ = 20;
const IDS_PER_READ = 100;
const MAX_CHILDREN = 300;
const MAX_OUTPUTS = 600;

const RUN_COLS = "id, created_at, status, started_by, workflow_slug, name:definition->>name, input_model:inputs->>model, model:params->>model, studio:params->studio";
type RunRow = { id: string; created_at: string; status: string; started_by: string | null; workflow_slug: string | null; name: string | null; input_model: string | null; model: string | null; studio: unknown };
type OutRow = { id: string; run_id: string; mode: string | null; image_urls: string[] | null; workflow: unknown; kind: string | null; swap: unknown; swapOutputs: unknown };

const chunks = <T,>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, (i + 1) * n));
/** a read's rows; an error throws (the route answers 500, the bar then shows nothing) */
async function rowsOf<T>(read: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await read;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

/** a run as the line reads it: its engine as the Studio's strip names it; null = it made nothing of her (a tool's run, an
 *  outfit taken out of the photo). Pure. */
export function engineOfRun(r: Pick<RunRow, "id" | "created_at" | "model" | "studio">): { engine: string | null } | null {
  if (!r.studio || typeof r.studio !== "object") return { engine: null };
  const t = tryOfRun(r.id, r.created_at, { model: r.model, studio: r.studio } as Parameters<typeof tryOfRun>[2]);
  const stamp = readStudioStamp(r.studio);
  if (t.tool || isOutfitExtraction(stamp?.prompt, (stamp?.template ?? stamp?.basedOn)?.name)) return null;
  return { engine: t.model || null };
}
/** how many finished pictures or videos a generations row stands for (a sound, a 3D file, a step on the way: none). Pure. */
export function outputsOfRow(r: Omit<OutRow, "id" | "run_id">): number {
  if (isStepRow({ params: { workflow: r.workflow } }) || (r.kind && r.kind !== "image" && r.kind !== "video")) return 0;
  const urls = r.mode === "swap" || r.mode === "krea2" ? gradedSwapImages(r.image_urls, { swap: r.swap, swapOutputs: r.swapOutputs }) : (r.image_urls ?? []);
  return urls.filter((u) => typeof u === "string" && !!u).length;
}
/** her folders: the trees whose top folder is hers. Pure. */
export function herFolders(rows: readonly SavedFolderRow[], characterId: string): Set<string> {
  return new Set(rows.filter((f) => !f.parent_id && f.character_id?.toLowerCase() === characterId).flatMap((f) => subtreeIds(rows, f.id)));
}

export async function readAlreadyMade(admin: SupabaseClient, accountId: string, ask: MadeAsk, t: Timings<MadePart> = {}, now = Date.now()): Promise<MadeRun[]> {
  const runsRead = () => admin.from("workflow_runs").select(RUN_COLS).eq("user_id", accountId).is("parent_run_id", null).eq("params->>characterId", ask.characterId);
  const since = new Date(now - FIND_DAYS * 86_400_000).toISOString();
  const rows = await timedPart(t, "runs", async () =>
    (
      await Promise.all([
        ...(ask.runs.length ? [rowsOf<RunRow>(runsRead().in("id", ask.runs))] : []),
        ...(ask.find ? chunks(ask.files, FILES_PER_READ) : []).map((part) =>
          rowsOf<RunRow>(
            runsRead()
              // the index's own words (workflow_runs_studio_top_idx)
              .eq("params->>source", "studio")
              .not("params->studio", "is", null)
              .gte("created_at", since)
              .or(part.map((k) => `params->studio->>pictures.like.*${needleOf(k)}*`).join(","))
              .order("created_at", { ascending: false })
              .limit(FIND_MAX),
          ),
        ),
      ])
    ).flat(),
  );
  const runs = new Map<string, MadeRun>();
  const asked = new Set(ask.files);
  const named = new Set(ask.runs);
  for (const r of rows) {
    const e = engineOfRun(r);
    if (!e || runs.has(r.id)) continue;
    // the pictures the try sent, as their keys: the LIKE only finds candidates
    const keys = new Set((readStudioStamp(r.studio)?.pictures ?? []).flatMap((p) => (p.off ? [] : (fileKeyOf(p.url) ?? []))));
    const files = [...keys].filter((k) => asked.has(k));
    if (!files.length && !named.has(r.id)) continue; // e.g. the photo was switched off in that try
    runs.set(r.id, {
      id: r.id, at: r.created_at, by: r.started_by, engine: e.engine,
      name: workflowRunName({ workflow_slug: r.workflow_slug, model: r.input_model, name: r.name }),
      live: r.status === "queued" || r.status === "running",
      outputs: 0, saved: 0, files,
    });
  }
  t.n = runs.size;
  if (!runs.size) return [];

  const ids = [...runs.keys()];
  const outputsRead = async (of: readonly string[]): Promise<OutRow[]> =>
    (
      await Promise.all(
        chunks(of, IDS_PER_READ).map((part) =>
          rowsOf<OutRow>(
            feedFilter(admin.from("generations").select("id, run_id, mode, image_urls, workflow:params->workflow, kind:params->run->>kind, swap:params->swap, swapOutputs:params->swapOutputs"), true)
              .eq("user_id", accountId)
              .in("run_id", part)
              .eq("status", "completed")
              .is("archived_at", null)
              .is("dismissed_at", null)
              .order("created_at", { ascending: false })
              .limit(MAX_OUTPUTS),
          ),
        ),
      )
    ).flat();
  const { outs, parentOf, folders } = await timedPart(t, "outputs", async () => {
    const [own, kids, folders] = await Promise.all([
      outputsRead(ids),
      Promise.all(chunks(ids, IDS_PER_READ).map((part) => rowsOf<{ id: string; parent_run_id: string }>(admin.from("workflow_runs").select("id, parent_run_id").eq("user_id", accountId).in("parent_run_id", part).limit(MAX_CHILDREN)))).then((x) => x.flat()),
      rowsOf<SavedFolderRow>(admin.from("saved_folders").select("id, parent_id, character_id").eq("user_id", accountId)),
    ]);
    // a batch's outputs are its children's
    return { outs: kids.length ? [...own, ...(await outputsRead(kids.map((k) => k.id)))] : own, parentOf: new Map(kids.map((k) => [k.id, k.parent_run_id])), folders };
  });
  const finals = new Map<string, MadeRun>();
  for (const o of outs) {
    const run = runs.get(parentOf.get(o.run_id) ?? o.run_id);
    const n = outputsOfRow(o);
    if (!run || !n || finals.has(o.id)) continue;
    run.outputs += n;
    finals.set(o.id, run);
  }
  const hers = herFolders(folders, ask.characterId);
  if (finals.size && hers.size) {
    const saves = await timedPart(t, "saved", async () =>
      (await Promise.all(chunks([...finals.keys()], IDS_PER_READ).map((part) => rowsOf<{ generation_id: string; folder_id: string }>(admin.from("saved_items").select("generation_id, folder_id").eq("user_id", accountId).in("generation_id", part))))).flat(),
    );
    for (const id of new Set(saves.filter((s) => hers.has(s.folder_id)).map((s) => s.generation_id))) {
      const run = finals.get(id);
      if (run) run.saved += 1;
    }
  }
  // a run that made nothing and is over does not count
  return [...runs.values()].filter((r) => r.outputs > 0 || r.live);
}
