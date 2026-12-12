// GS1 (2026-12-04 — the owner: "the grid that gets split into four, the four cutout images don't get displayed in all
// generations, so they should also get displayed"): the media node's `split` op writes a `generations` row for each
// panel it cut, so a carousel's grid slides are generations like its single slides — All generations (the Feed reads
// the table), History and a run's page see them, grouped with their run by the workflow stamp.
//
// Each panel's row takes after the grid row it was cut from: its model, its run details (Info's Model + settings), its
// character, its prompt, and its stamp's `final` (a final grid → final slides; a tool's grid → none shown). It costs
// nothing: no atlasUsd / analysisUsd / gpuSeconds, the run details' estimate at 0 — the grid's row carries the money
// once (lib/mcp/guard.ts rowSpendUsd). Ids are the step's deterministic ones (ctx.generationId(k), k = the panel's place
// in the step's list), written with ignoreDuplicates: a start sent again writes nothing twice.

import type { NodeCtx } from "@/lib/workflows/types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** the panels of one grid */
export const PANELS_PER_GRID = 4;

type GridRow = {
  id: string;
  model: string | null;
  mode: string | null;
  endpoint: string | null;
  prompt: string | null;
  params: Obj | null;
  image_urls: string[] | null;
  character_id: string | null;
};

/** a row's pictures: image_urls and its run's mirrored outputs (the model node's step output reads either). Pure. */
export function urlsOfRow(r: Pick<GridRow, "image_urls" | "params">): string[] {
  const run = isObj(r.params) && isObj(r.params.run) ? r.params.run : null;
  const mirrored = run && Array.isArray(run.outputs) ? run.outputs.flatMap((o) => (isObj(o) && typeof o.url === "string" ? [o.url] : [])) : [];
  return [...(r.image_urls ?? []), ...mirrored];
}

/** The grid row's run details for a panel: the same model and settings, no outputs, priced at 0. Pure. */
export function panelRunOf(run: unknown): Obj | null {
  if (!isObj(run)) return null;
  const { outputs: _outputs, ...rest } = run;
  void _outputs;
  const est = isObj(rest.estimate) ? rest.estimate : {};
  return { ...rest, estimate: { ...est, usd: 0, estimated: false, text: "free" } };
}

/** One panel's row (pure): `src` = the grid row it was cut from (null = not found — the step's own stamp then). */
export function panelRowOf(
  ctx: Pick<NodeCtx, "userId" | "extraParams" | "characterId">,
  a: { id: string; url: string; grid: number; panel: number; width: number; height: number; src: GridRow | null; at: string },
): Obj {
  const p = a.src?.params ?? {};
  const run = panelRunOf(p.run);
  const srcFinal = isObj(p.workflow) && typeof p.workflow.final === "boolean" ? p.workflow.final : undefined;
  const workflow = { ...ctx.extraParams.workflow, ...(srcFinal !== undefined ? { final: srcFinal } : {}) };
  const params: Obj = {
    ...ctx.extraParams,
    workflow,
    ...(run ? { run } : {}),
    ...(Array.isArray(p.characterIds) ? { characterIds: p.characterIds } : {}),
    ...(isObj(p.references) ? { references: p.references } : {}),
    split: { from: a.src?.id ?? null, grid: a.grid, panel: a.panel },
    width: a.width,
    height: a.height,
    atlasUsd: 0,
    creditCost: 0,
  };
  const characterId = a.src?.character_id ?? ctx.characterId ?? null;
  return {
    id: a.id,
    user_id: ctx.userId,
    status: "completed",
    endpoint: a.src?.endpoint ?? "media",
    model: a.src?.model ?? null,
    mode: a.src?.mode ?? "split",
    prompt: a.src?.prompt ?? `Grid ${a.grid} · ${a.panel}/${PANELS_PER_GRID}`,
    params,
    image_urls: [a.url],
    completed_at: a.at,
    ...(characterId ? { character_id: characterId } : {}),
  };
}

/** Write a row for every panel cut (`urls`: four per grid in order, null = a grid not made), each after its grid's row. */
export async function writePanelRows(
  ctx: NodeCtx,
  grids: readonly unknown[],
  urls: readonly (string | null)[],
  size: { width: number; height: number },
): Promise<void> {
  const gridUrls = grids.filter((g): g is string => typeof g === "string" && !!g);
  if (!gridUrls.length) return;
  const { data, error } = await ctx.admin
    .from("generations")
    .select("id, model, mode, endpoint, prompt, params, image_urls, character_id")
    .eq("user_id", ctx.userId)
    .eq("params->workflow->>runId", ctx.runId)
    .eq("status", "completed")
    .limit(200);
  if (error) throw new Error(`grid rows read: ${error.message}`);
  const rows = (data ?? []) as GridRow[];
  const at = new Date(ctx.now()).toISOString();
  const out: Obj[] = [];
  for (const [k, url] of urls.entries()) {
    if (!url) continue;
    const g = Math.floor(k / PANELS_PER_GRID);
    const gridUrl = grids[g];
    const src = typeof gridUrl === "string" ? (rows.find((r) => urlsOfRow(r).includes(gridUrl)) ?? null) : null;
    out.push(panelRowOf(ctx, { id: ctx.generationId(k), url, grid: g + 1, panel: (k % PANELS_PER_GRID) + 1, ...size, src, at }));
  }
  if (!out.length) return;
  const { error: insertErr } = await ctx.admin.from("generations").upsert(out, { onConflict: "id", ignoreDuplicates: true });
  if (insertErr) throw new Error(`grid slides insert: ${insertErr.message}`);
}
