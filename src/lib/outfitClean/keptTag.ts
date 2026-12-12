// OC3 (2026-12-08, Adam) · the « Kept » / « Not kept » tag on a Clean outfit's tries. Each try of a « Clean outfit » run
// (recipes/outfitClean.ts: the steps `first` and `retry`) writes its own generations row, so All generations shows both
// tries and nothing said which one the system saved to the Library. Once the run is done, its outputs say which try was
// kept (`outputs.clean.kept`: 1 = first, 2 = retry — decide.ts verdictOf, OC2): that try's row is « Kept », the other
// finished try « Not kept ». A run still going, failed or cancelled (no kept picture) → no tag.
// The row's step comes from its own stamp (params.workflow.key — rows.ts ctxFor), so no workflow_steps read is needed;
// the run's three facts (status, outputs->clean->kept, outputs->>image) are one batched workflow_runs read for the runs
// on the page (components/feed/useCleanKept.ts). A run done before OC2 (no `kept`): the row holding the run's
// `outputs.image` is the kept one.
// Pure and client-safe (no imports: definition.ts pulls the makers).

/** the tag: the try the verdict kept, or the other one */
export type KeptTag = "kept" | "not_kept";

/** the words: the tag and its hover text */
export const KEPT_TAG_COPY: Record<KeptTag, { label: string; tip: string }> = {
  kept: { label: "Kept", tip: "Kept: the system saved this try to the Library" },
  not_kept: { label: "Not kept", tip: "Not kept: the system's check refused this try; the other one was saved" },
};

/** the system workflow's slug (definition.ts OUTFIT_CLEAN_SLUG — the golden checks they are the same) */
export const CLEAN_RUN_SLUG = "outfit-clean";
/** the steps that make a try (recipes/outfitClean.ts `finals`) */
export const CLEAN_TRY_STEPS = ["first", "retry"] as const;
export type CleanTryStep = (typeof CLEAN_TRY_STEPS)[number];

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** a run of « Clean outfit » by its workflow_slug ("outfit-clean", or "builtin:outfit-clean"). Pure. */
export const isCleanRunSlug = (slug: unknown): boolean =>
  typeof slug === "string" && (slug === CLEAN_RUN_SLUG || slug === `builtin:${CLEAN_RUN_SLUG}`);

/** a generations row's try step from its stamp (params.workflow.key): "first" | "retry", else null. Pure. */
export function cleanTryStepOf(params: unknown): CleanTryStep | null {
  const w = isObj(params) ? params.workflow : null;
  const key = isObj(w) ? w.key : null;
  return key === "first" || key === "retry" ? key : null;
}

/** what the tag reads of a run: its status, its outputs' clean.kept and image (the workflow_runs read's projection) */
export type CleanRunFacts = { status: string; kept?: unknown; image?: unknown };
/** one try's row: its generations id, its run, its step, its status ("done" / "completed" = finished) and its files */
export type CleanTryRow = { id: string; runId: string; step: CleanTryStep; status: string; urls?: readonly string[] | null };

/** the step a FINISHED run kept: "first" | "retry"; null = not done, or done without `kept` (a pre-OC2 run). Pure. */
export function keptStepOf(run: CleanRunFacts | null | undefined): CleanTryStep | null {
  if (!run || run.status !== "done") return null;
  const k = typeof run.kept === "string" ? Number(run.kept) : run.kept;
  return k === 1 ? "first" : k === 2 ? "retry" : null;
}

const FINISHED = new Set(["done", "completed"]);

/** Every try row's tag: { row id → "kept" | "not_kept" } (see the header). A row whose run is not known, not done, or
 *  done without a kept picture gets none; a try that made no picture gets none. Pure. */
export function keptTagsOf(rows: readonly CleanTryRow[], runs: ReadonlyMap<string, CleanRunFacts>): Map<string, KeptTag> {
  const out = new Map<string, KeptTag>();
  for (const r of rows) {
    if (!FINISHED.has(r.status) || !r.urls?.length) continue;
    const run = runs.get(r.runId.toLowerCase());
    if (!run || run.status !== "done") continue;
    const step = keptStepOf(run);
    if (step) {
      out.set(r.id, r.step === step ? "kept" : "not_kept");
      continue;
    }
    // a run done before OC2: the row holding its one output picture
    const image = typeof run.image === "string" && run.image ? run.image : null;
    if (image) out.set(r.id, r.urls.includes(image) ? "kept" : "not_kept");
  }
  return out;
}
