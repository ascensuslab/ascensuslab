// The Carousel's cut slides as outputs (CM1, 2026-12-12 — the owner: "after the grid is done, it gets automatically
// split into four, and I don't know how that is then added to the outputs"). Until CM1 the four panels of a 2×2 grid
// were bare files (uploads/<user>/grid-<run>-split-…png) — in the try and the zip only. Now the split step
// (nodes/media.ts op "split") writes one completed `generations` row per panel, the character's, stamped with the run
// and the step like any step's row (params.workflow — its `final` from the recipe's finals: the cut slides are final,
// the 4K grid is a step on the way), so All generations, the Library and Saved show each one as a normal picture.
// The row is a crop, not a call: it takes the lightbox edit's shape (editedMediaModel: endpoint / mode "edit",
// params.edit { kind: "image" }) — every money reader prices it $0 (useSpend rowUsd / summarizeSpend, search barMoney,
// mcp guard rowSpendUsd: no atlasUsd, no analysisUsd, no GPU seconds), the Feed's image queries already take it — and
// its own model "grid-cut" (never Nano Banana's) with params.gridCut { grid, panel, of } for its label "Grid 1 · 2/4".
// Pure: the ids come in (deterministic, from the step: a retried or re-entered split writes the same rows again).

import { EDIT_ENDPOINT, EDIT_MODE } from "@/lib/editedMediaModel";

/** the row's model: what made it (the Feed's model line reads "Grid cut") */
export const CUT_MODEL = "grid-cut";
/** the panels a grid is cut into */
export const CUT_PANELS = 4;

/** "Grid 1 · 2/4" — the grid (1-based, in the run's order) and the panel (1-based: TL, TR, BL, BR). Pure. */
export const cutLabel = (grid: number, panel: number): string => `Grid ${grid} · ${panel}/${CUT_PANELS}`;

/** params.gridCut: which grid of the run, which panel, cut from which file */
export type GridCut = { grid: number; panel: number; of: string };
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** a cut slide's row's params.gridCut, or null (any other row). Pure. */
export function gridCutOf(params: unknown): GridCut | null {
  const c = isObj(params) ? params.gridCut : null;
  if (!isObj(c) || typeof c.grid !== "number" || typeof c.panel !== "number" || typeof c.of !== "string") return null;
  return { grid: c.grid, panel: c.panel, of: c.of };
}

/** one cut slide's generations row: completed at once, image_urls = the panel's PNG, the step's stamp (`extraParams`:
 *  params.workflow — whence run_id —, the run's note, the MCP's via) merged first, the row's own keys after. Pure. */
export function gridCutRow(o: {
  id: string;
  userId: string;
  characterId: string | null | undefined;
  url: string;
  /** 1-based */
  grid: number;
  /** 1-based */
  panel: number;
  /** the grid's file */
  of: string;
  width: number;
  height: number;
  now: string;
  extraParams: Record<string, unknown>;
}): Record<string, unknown> {
  const label = cutLabel(o.grid, o.panel);
  return {
    id: o.id,
    user_id: o.userId,
    status: "completed",
    endpoint: EDIT_ENDPOINT,
    model: CUT_MODEL,
    mode: EDIT_MODE,
    prompt: label,
    params: {
      ...o.extraParams,
      edit: { kind: "image", name: label, from: { url: o.of } },
      gridCut: { grid: o.grid, panel: o.panel, of: o.of } satisfies GridCut,
      width: o.width,
      height: o.height,
    },
    image_urls: [o.url],
    completed_at: o.now,
    ...(o.characterId ? { character_id: o.characterId } : {}),
  };
}
