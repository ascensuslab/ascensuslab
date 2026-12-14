// NT1: the running-jobs tray's read (GET /api/run-tray). SERVER ONLY (the service-role client: the route has checked the
// session; every read is scoped to the account, and to the person who started the run — a team shares its runs, not
// its tray: Adam's twenty runs are not Bartolic's news). Three narrow reads, no write, no tick (the worker moves the
// runs; this only looks):
//   1. the person's top-level runs started in the last TRAY_WINDOW_MS (workflow_runs_user_top_idx), the newest
//      TRAY_MAX — a few JSON paths of params, never the definition, the inputs or the outputs;
//   2. the finished ones' newest output (generations by run_id, generations_user_run_id_idx) — the row's picture;
//   3. their characters' names and faces.
//   4. TT1: the takes' own steps of the runs that make several (workflow_steps "swaps" children, workflow_steps_run_key_idx)
//      — one row per take, its own state and picture.
// The words and the address of each run are the pure model's (./model.ts).
import type { SupabaseClient } from "@supabase/supabase-js";
import { getCatalogEntry } from "@/lib/models/catalog";
import { catalogModelId } from "@/lib/noProvider";
import { isOwnStorageUrl } from "@/lib/media";
import {
  TRAY_MAX, TRAY_WINDOW_MS, isTrayStatus, makesOf, takeKeyOf, takeStateOf, takesOfRun, trayHrefOf, trayTitleOf,
  type TakeStep, type TrayAnswer, type TrayRun, type TrayRunFacts, type TrayStatus,
} from "./model";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

const RUN_COLUMNS = [
  "id",
  "status",
  "workflow_slug",
  "error",
  "created_at",
  "started_at",
  "finished_at",
  "source:params->>source",
  "note:params->>note",
  "character:params->>characterId",
  "model:params->studio->>model",
  "page:params->studio->>page",
  "tool:params->studio->>tool",
  "carousel_of:params->studio->carousel->>of",
  "voice_of:params->studio->>voiceOf",
  "pic:params->studio->pictures->0->>url",
  "barpic:params->studio->bar->pictures->0->>url",
  "takes:params->studio->swap->>tries",
].join(", ");

type RunRow = {
  id: string;
  status: string;
  workflow_slug: string | null;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  source: string | null;
  note: string | null;
  character: string | null;
  model: string | null;
  page: string | null;
  tool: string | null;
  carousel_of: string | null;
  voice_of: string | null;
  pic: string | null;
  /** TB1: an Enhance's first picture of the bar it was pressed from */
  barpic: string | null;
  takes: string | null;
};

/** a run's facts (pure) */
export function factsOf(r: RunRow): TrayRunFacts {
  return {
    id: r.id.toLowerCase(),
    status: r.status,
    slug: r.workflow_slug,
    source: r.source,
    note: r.note,
    model: r.model,
    page: r.page,
    tool: r.tool,
    of: r.page === "voice" ? r.voice_of : r.carousel_of,
    characterId: r.character,
  };
}

const catalogKindOf = (model: string | null): string | null => (model && !model.includes(":") ? (getCatalogEntry(catalogModelId(model))?.kind ?? null) : null);

/** The tray's answer for the person (see the header). */
export async function readRunTray(admin: SupabaseClient, accountId: string, actorId: string, nowMs = Date.now()): Promise<TrayAnswer> {
  const { data, error } = await admin
    .from("workflow_runs")
    .select(RUN_COLUMNS)
    .eq("user_id", accountId)
    .eq("started_by", actorId)
    .is("parent_run_id", null)
    .gte("created_at", new Date(nowMs - TRAY_WINDOW_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(TRAY_MAX);
  if (error) throw new Error(`workflow_runs read: ${error.message}`);
  const rows = ((data ?? []) as unknown as RunRow[]).filter((r) => isTrayStatus(r.status) && r.status !== "cancelled");
  if (!rows.length) return { runs: [] };

  // the finished runs' newest output (a picture or a video of ours)
  const doneIds = rows.filter((r) => r.status === "done").map((r) => r.id.toLowerCase());
  const outOf = new Map<string, string>();
  if (doneIds.length) {
    const { data: gens, error: gErr } = await admin
      .from("generations")
      .select("run_id, image_urls")
      .eq("user_id", accountId)
      .in("run_id", doneIds)
      .eq("status", "completed")
      .order("created_at", { ascending: false })
      .limit(doneIds.length * 4);
    if (gErr) throw new Error(`generations read: ${gErr.message}`);
    for (const g of (gens ?? []) as { run_id: string | null; image_urls: string[] | null }[]) {
      const run = (g.run_id ?? "").toLowerCase();
      const url = (g.image_urls ?? []).find((u) => isOwnStorageUrl(u));
      if (run && url && !outOf.has(run)) outOf.set(run, url);
    }
  }

  // their characters (her name on the row, her face when there is no other picture)
  const cids = [...new Set(rows.map((r) => r.character).filter((c): c is string => !!c && UUID_RE.test(c)).map((c) => c.toLowerCase()))];
  const her = new Map<string, { name: string; face: string | null }>();
  if (cids.length) {
    const { data: cs, error: cErr } = await admin.from("characters").select("id, name, avatar_url").eq("user_id", accountId).in("id", cids);
    if (cErr) throw new Error(`characters read: ${cErr.message}`);
    for (const c of (cs ?? []) as { id: string; name: string | null; avatar_url: string | null }[]) {
      her.set(c.id.toLowerCase(), { name: c.name ?? "", face: isOwnStorageUrl(c.avatar_url) ? c.avatar_url : null });
    }
  }

  // TT1: the takes' own steps, for the runs that make several
  const takesOf = new Map(rows.map((r) => [r.id.toLowerCase(), takesOfRun(factsOf(r), r.takes)]));
  const multi = [...takesOf].filter(([, n]) => n > 1).map(([id]) => id);
  const stepOf = new Map<string, TakeStep>();
  if (multi.length) {
    const { data: st, error: sErr } = await admin
      .from("workflow_steps")
      .select("run_id, map_index, status, error, finished_at, url:outputs->>url, image:outputs->>image")
      .eq("user_id", accountId)
      .in("run_id", multi)
      .eq("key", "swaps")
      .not("map_index", "is", null);
    if (sErr) throw new Error(`workflow_steps read: ${sErr.message}`);
    for (const s of (st ?? []) as { run_id: string; map_index: number | null; status: string; error: string | null; finished_at: string | null; url: string | null; image: string | null }[]) {
      if (typeof s.map_index !== "number") continue;
      stepOf.set(takeKeyOf(s.run_id.toLowerCase(), s.map_index + 1), { status: s.status, error: s.error, url: str(s.url) ?? str(s.image), finishedAt: str(s.finished_at) });
    }
  }

  const runs: TrayRun[] = rows.flatMap((r): TrayRun[] => {
    const f = factsOf(r);
    const makes = makesOf(f, catalogKindOf(r.model));
    const h = r.character ? her.get(r.character.toLowerCase()) : undefined;
    const pic = isOwnStorageUrl(r.pic) ? r.pic : isOwnStorageUrl(r.barpic) ? r.barpic : null;
    const status = r.status as TrayStatus;
    const row: TrayRun = {
      key: f.id,
      id: f.id,
      take: null,
      status,
      title: trayTitleOf(f),
      makes,
      characterName: h?.name || null,
      still: outOf.get(f.id) ?? pic ?? h?.face ?? null,
      href: trayHrefOf(f, makes),
      createdAt: r.created_at,
      startedAt: str(r.started_at),
      finishedAt: str(r.finished_at),
      error: r.status === "failed" && r.error ? r.error.replace(/\s+/g, " ").slice(0, 160) : null,
    };
    const n = takesOf.get(f.id) ?? 1;
    if (n < 2) return [row];
    // newest first, as the strip: the last take on top
    return Array.from({ length: n }, (_, i) => n - i).map((take) => {
      const key = takeKeyOf(f.id, take);
      const t = takeStateOf({ status, error: r.error, finishedAt: row.finishedAt }, stepOf.get(key));
      return { ...row, key, take, status: t.status, error: t.error, finishedAt: t.finishedAt, still: (isOwnStorageUrl(t.url) ? t.url : null) ?? pic ?? h?.face ?? null, href: trayHrefOf(f, makes, take) };
    });
  });
  return { runs };
}
