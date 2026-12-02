# Workflows — everything is a workflow (contract, 2026-10-07)

> **2026-11-19 (recipes, stage 4a):** the visual editor and workflow authoring are gone — no `/workflows` page (it
> redirects to /studio), no save / validate / edit / delete / restore / export / import routes, and the MCP tools
> `validate_workflow`, `save_workflow`, `delete_workflow`, `restore_workflow`, `export_workflow` and `import_workflow`
> are removed. Saved workflows no longer run (the run route, `run_workflow` and `run_preset` take a `builtin:<slug>`
> only); an unsaved definition still runs through `POST /api/workflows/run-definition`. The Studio modes run as recipes:
> read `docs/RECIPES.md` first.
>
> **2026-11-19 (recipes, stage 4b):** the graph runner is gone too: no `runner.ts` (its row helpers are
> `src/lib/workflows/rows.ts`), no `advanceRun` / `advanceDueRuns`, no script sandbox, no tick mode (`WORKFLOWS_WORKER`)
> and no `POST /api/workflows/advance`. Every run is a recipe's run in its Trigger.dev task (`docs/WORKER.md`); a run
> with no recipe is refused at create ("This workflow has no recipe.") and a live one is ended ("This run used the old
> engine, which is gone."). The definitions, the node adapters, the outline History shows and the tables stay. What
> follows is the original contract: its runner, advance, tick-mode and sandbox sections describe code that is gone.

Daniel, 2026-10-07: "generalize the workflows … a workflow tab which is like board but you combine these workflows
with LLMs for prompting … agents through the MCP can access them and build them … our current setups can just be
turned into workflows … save them and reuse them"; "if we can reproduce the current setups with workflows in a nice
manner we can just remove the bar completely and shift into this workflow agentic era"; "nodes must be very
adaptable … every single model … also OpenRouter, at least the LLMs"; "Qwen is special, it has to be on RunPod … any
future model that gets put into RunPod needs to work like that"; "**Bulk just becomes running that specific workflow
multiple times with different inputs — we don't need a specific Bulk section**". Decisions (2026-10-07): a workflow
is a graph written as a list of steps; v1 is agent-first (data + MCP + a server-side settle-driven runner + the four
Studio flows as built-ins that wrap today's cores); presets = a workflow + saved values; a workflow exports without
values; the bars (and Bulk) go only after parity, one at a time. The plan: `~/.claude/plans/ok-good-very-good-quiet-journal.md`
(Fable's); the slices and zones: `opus5-changes/2026-10-07-workflows/PLAN.md`. The provider and the LLM provider are
never named in the product (unchanged).

## 0. Daniel's rule (2026-10-07 night): the workflows are RAW
"In the end I want the workflows to be raw, and we should be able to design our current setups for Wan and Qwen and the
carousel from raw building blocks." Three layers, nothing else: **nodes = raw calls** (`model` any of the 413 provider
models with the schema's own fields · `llm` any of the 385 chat models · `gpu` any self-hosted worker) plus three pure
helpers (`measure` ffmpeg · `template` text assembly · `character` a read of saved assets); **templates = saved workflows**
(the four modes of today are four templates assembled from those nodes — slice RB2 rebuilt them that way and deleted the
`core.*` wrapper nodes the first build used for byte-identical rows); **layouts = generated from a template** (the Run
sheet = its inputs by type, the Feed card = its first output, the run view = one cell per step). Parity is proven on the
WIRE (today's request bytes, uploads, LLM requests, stamps), and a raw run's ROW carries what the product reads (slice RB1:
the character, the prompt, the costs, the workflow stamp) — the bespoke `params.wan / swap / upscale / carousel` shapes stay
only on rows the old bars make until the bars are retired.

**RAW — one call, one node (2026-10-07 morning, after the first build; the plan, the contract and the slices S1 / S2 / S3 /
SL / S4 / S5: `docs/WORKFLOWS_RAW.md`).** Daniel: "the point of this is to be able to see the exact prompt that goes into
every LLM, so the prompt engineering can be changed from what it currently is"; "one call is one node. It is two calls, so
two nodes"; "there's a script that is also working with the Gemini prompt, so a node would also need to accept some sort of
script"; "the point of the workflow is to see exactly what's happening, and that also gives the agent agency on what it
does"; "the agent can also change the script — we can build workflows from scratch"; "built-ins are templates: workflows I
found working; a system library of workflows; a user can delete them; you can save your own"; "remove Prompt enhance". So:
every call to a model is ONE `llm` node whose fields ARE the request (system · user or parts · files · model · temperature ·
response format …) and whose literal `request` / `response` are stored on the step; every piece of logic around a call is a
`script` node — JavaScript in the open, run in a sandbox; the node's recipes are gone (the recipe functions stay in code for
the old bars until Daniel retires them); the four built-ins are a SYSTEM library (hide / restore; the first edit saves a
copy of the user's); the switch's old name is gone everywhere — a step carries its own title and its model ("Who is who ·
Gemini 3.8 Flash"). The agent reads, edits and runs exactly what a person sees (§4 ED, `docs/MCP.md` "Workflows").

## 1. The idea
A **definition** is JSON: declared `inputs`, `steps` in a list (each step = a node `kind` + its fields in `with`,
where a value is a literal or a **reference** — `$inputs.clip`, `$steps.read.outputs.plan`, `$steps.gen.outputs.urls[0]`,
`$item` inside a `map`, `$run.id`), declared `outputs`. A step may fan out (`map` over a list → one child per item) and
any reference to a step waits for the whole step (the join). A **run** snapshots its definition, materialises one
`workflow_steps` row per step with a **deterministic id**, and is advanced by `advanceRun` — called from inside the
two settle functions (a row settled → its step → the next steps), by a **pg_cron minute tick** through `pg_net`, by
the MCP tools and the UI's nudges. No browser has to stay open. A **batch** = a parent run with `items[]` + one child
run per item (`concurrency` children at once). The four Studio flows ship as read-only **built-ins** assembled from the raw nodes
(Daniel's rule, §0): the first build's wrappers around today's cores are gone; parity is proven on the wire, and a raw run's
row carries what the product reads (RB1). **Presets** =
values keyed by the definition's input keys; **export** = the definition only.

## 2. The contract — `src/lib/workflows/types.ts` (read it; this is the summary)
`WORKFLOW_LIMITS` · `KEY_RE` / `SLUG_RE` / `REF_RE` · `parseRef` / `isRef` / `refStepKey` / `literal` ·
`InputSpecSchema` (key, type ∈ INPUT_TYPES, widget ∈ WIDGETS, required, default, options, item, min/max/step,
maxLength, maxSeconds, min/maxItems, roles, advanced, placeholder, note) · `StepSpecSchema` (key, kind, title, `with`,
map, when, retry { on, times ≤ 3 }, timeoutS, onError fail|skip, concurrency) · `OutputSpecSchema` (key, from, type) ·
`WorkflowDefinitionSchema` (name, slug, version, description, inputs, steps, outputs; strict) · `WorkflowExport` ·
`ValidationResult` · the rows (`WorkflowRow`, `WorkflowPresetRow`, `WorkflowRunRow`, `WorkflowStepRow`; `RunStatus`
queued|running|paused|done|failed|cancelled; `StepStatus` pending|ready|running|done|failed|skipped|cancelled; `RunCost`,
`RunCounts`, `RunParamsMeta`) · `WorkflowStamp` = `params.workflow` on a generations row + `readWorkflowParams` ·
the node interface (`NodeDef`, `NodeCtx`, `NodeInput` = FieldSpec + widget (an input named "*" opens the node), `NodeOutput`, `NodeEstimate`,
`NodeStartResult`, `NodeSettleResult`, `SettledRow`, `NodeRegistry`) · **`NodeShape`** (slice AD, 2026-10-08) = `{ inputs,
outputs, model? {id, name, vendor?} | null, problems?, problemAt?, refused? {key → words}, note? }` — a node's EXACT ports
given its own selector fields; `NodeDef.shape?(with) → NodeShape | Promise` + `NodeDef.shapeBy?` (the selector fields:
llm `model`, model `model`, gpu `worker`, script `ports` — RAW); the static `inputs` / `outputs` stay the kind's BASE ·
`NodeDef.fieldProblems?(with)` (RAW: what a step's LITERAL fields already get wrong — validate.ts reports each at
`steps[i].with.<field>`; the llm's user-or-parts rule, its response format, its numbers) · the widget `code` (a script's
code field) ·
`ValidationResult.notes?` (what a check could not judge exactly) · the views (`StepView`, `RunView`,
`ChildRunView`, `RunEstimate`) · `WORKFLOW_WORDS`.

## 3. The data — `supabase/phase-ao-workflows.sql` (Daniel applies it)
`workflows` · `workflow_presets` · `workflow_runs` · `workflow_steps` (the columns = the row types above, one to
one) · `generations` indexes on `provider_job_id` and `(params->'workflow'->>'runId')` · RLS select-own (a built-in
row readable by all), service-role writes, explicit grants · runs + steps in the Realtime publication · `pg_cron` +
`pg_net` and the job `workflows-tick` (every minute, `POST /api/workflows/tick`, bearer from the Vault secret
`workflows_tick_secret` that Daniel creates once; the same value is `WORKFLOWS_TICK_SECRET` on Vercel). `updated_at`
is written by the service (no trigger). The runner NEVER updates a generations row's `params` (the settle rewrites
them from its own copy — an edit on an in-flight row is lost): the step tags ride in at the insert through the cores'
`extraParams` (`{ via?, workflow }`), and every bit of run state lives on `workflow_runs` / `workflow_steps`.

## 4. The pieces (one slice each; "As built" below says what landed)

### EB — data + pure core (`src/lib/workflows/{validate,expand,resolve,graph,ids,estimate,store}.ts`, `workflows:golden` §A–C)
- `ids.ts`: `uuidFrom(...parts: (string | number)[]): string` — sha256 over `"wf"` + the parts joined by `\u0000`,
  the first 16 bytes shaped as a UUID with version nibble 8 and variant 10 (an RFC 4122 "v8"); `stepId(runId, key,
  mapIndex?)` = `uuidFrom("wf-step", runId, key, mapIndex ?? "")`; `generationIdFor(stepId, attempt, i = 0)` =
  `uuidFrom("wf-gen", stepId, attempt, i)`; `childRunId(parentRunId, itemIndex)` = `uuidFrom("wf-child", parentRunId,
  itemIndex)`. Deterministic ids make every double-start lose at a primary key (`generations` 23505 → the cores' 409;
  `workflow_steps` `on conflict do nothing`).
- `validate.ts`: `validateDefinition(def: unknown, registry: NodeRegistry, opts?: { sampleInputs?, userId?, resolveWorkflow?:
  (ref: string) => WorkflowDefinition | null, resolveShapes? }): ValidationResult` (a `Promise` of it when `resolveShapes:
  true` — slice AD, see "Adaptive shape" in NN) (`userId` = whose storage counts as own for file checks;
  a node input named `"*"` (`ANY_FIELD`) opens the node to undeclared `with` keys — the llm's template values, a model's fields) — in order: the zod shape → unique keys across
  inputs / steps / outputs → every `kind` in the registry (or `workflow`, expanded first — `expand.ts`) → `with` keys
  ⊆ the node's inputs and every required one present (a reference counts as present) → every value starting with `$`
  is a valid reference whose target exists (`$inputs.x` an input; `$steps.k.outputs.y` a step `k` ≠ this step with an
  output `y` (or `any`); `$item` only under a `map`; `$run.id`) → a `map` points at a list input or a list-typed output
  → `when` a boolean or a reference → Kahn's order (a cycle names its keys) → declared input types vs the node's
  field (video → upload accept video; image → image; character → the character node's; list → uploads; a mismatch
  is an error, `any` accepts all) → retry / timeout bounds (≤ the node's maxTimeoutS) → outputs' `from` valid →
  `sampleInputs` (when given) through the models layer's `validateInputs` per node field. Errors carry paths
  (`steps[2].with.clip`). The result's `definition` is the EXPANDED one (what a run snapshots).
- `expand.ts`: `expandWorkflows(def, resolveWorkflow, depth = 0)` — a step of kind `workflow` with `with.workflow`
  (`builtin:<slug>` or a saved workflow's id/slug) is INLINED: the sub-workflow's steps get keys `<step>__<subKey>` (a dot
  is not a key character and would read as a reference path),
  its `$inputs.x` references become the parent step's `with.x` values (a literal or the parent's reference), its
  outputs become the parent's `$steps.<step>.outputs.<key>` (rewritten to the inner step's reference); depth ≤
  `maxWorkflowDepth`; its inputs' `required` + defaults apply. Pure.
- `resolve.ts`: `resolveValue(v, scope)` / `resolveWith(withObj, scope, fields?) → { values, missing }` with `scope =
  { inputs, steps: Record<key, { outputs }>, item?, run: { id } }` — references replaced by their values (a path through
  objects / arrays; a missing path = null; a required field that came out empty is listed in `missing`), `{ $literal }`
  unwrapped, nested objects / arrays walked. `whenValue(step.when, scope)`. A skipped step counts as done (null outputs)
  for the steps that read it.
- `graph.ts`: `stepDeps(def): Map<key, Set<key>>` (every `$steps.k…` in `with` / `map` / `when`) · `topoOrder` ·
  `readySteps(def, rows: WorkflowStepRow[]): string[]` — a pending step whose deps are all done (a `skipped` dep
  with `onError: skip` counts as done with null outputs; a failed dep → the step is `cancelled` by the runner).
- `estimate.ts`: `estimateRun(def, inputs, items, registry): RunEstimate` — Σ `node.estimate(withResolvedLiterals)`
  per step (a `map` over a literal list × its length, over a reference × 1 marked estimated; `when: false` literal →
  0), `llmUsd` = the app-paid part, `paidUsd` = the key-paid part, × `max(1, items.length)`.
- `store.ts` (service-role data access every other slice calls as a black box): `createRun(admin, { id?, userId,
  workflow: { id: string | null, slug: string | null, name, version, definition (validated/expanded) }, inputs, items?,
  concurrency?, presetId?, characterId?, params: RunParamsMeta, stopAfter?, estimate: RunEstimate }): Promise<WorkflowRunRow>`
  (the parent row + the child rows with `childRunId`, `inputs = { ...inputs, ...items[i] }`, status queued,
  `next_wake_at = now()`, `cost.estimatedUsd` from the estimate; steps are NOT materialised — the first advance
  does) · `getRun(admin, userId, id)` · `listRuns(admin, userId, { limit?, status?, parentsOnly? })` · `getSteps(admin,
  runId)` · `listChildren(admin, parentId)` · `runView(run, steps, children?): RunView` (pure) · `saveWorkflow(admin,
  { userId, id?, definition, createdBy })` (insert, or update with version + 1; the slug from the definition or the
  name) · `getWorkflow(admin, userId, idOrSlug)` · `listWorkflows(admin, userId)` · `archiveWorkflow` ·
  `resolveWorkflowRef(admin, userId, ref, builtins: Record<string, WorkflowDefinition>)` → `{ id, slug, name, version,
  definition } | null` (`builtin:<slug>` → the built-in with `id: null`) · `savePreset` / `getPreset` / `listPresets` /
  `deletePreset`. Every write sets `updated_at`.
- Golden §A validation (every rule above, one case each, the error paths), §B references + resolve + expand (the
  custom Trending workflow of the brief expands to the Video built-in's steps), §C ids (fixed vectors), estimate.

### EC — the runner, the hooks, the tick (`src/lib/workflows/{runner,settleHook,tick,cancel}.ts`, two routes, `workflows:golden` §D–G)
- `advanceRun(admin, runId, { budgetMs, source: "mcp" | "settle" | "tick" | "ui" | "cron", registry?, now? }):
  Promise<{ leased: boolean; status: RunStatus; started: number; settled: number }>` — idempotent, re-entrant:
  1. LEASE: `update workflow_runs set lease_until = now()+leaseMs, lease_token = <random>, lease_by = source where id
     = … and (lease_until is null or lease_until < now()) and status in ('queued','running')` → 0 rows = `{ leased:
     false }` (another caller has it; nothing else happens).
  2. A batch PARENT (`items` not null): start `concurrency − running` queued children (each child: `advanceRun`
     with an even share of the budget), derive the parent's status (all children terminal → done, or failed if any
     failed and none running, cancelled if cancelled), `counts.items*`, `cost` = Σ children; release; return.
  3. First advance (no step rows yet): materialise every step row (`stepId`, status pending, `on conflict do
     nothing`), `queued → running`, `started_at`.
  4. Loop while budget − 2 s left: `readySteps` → for each (≤ `maxStartsPerAdvance` starts per call): `when` false →
     skipped; a `map` parent → resolve its list, insert its children (`map_index`), the parent waits for them; a paid
     node with < `paidStartMinLeftMs` left, an `llm` step with < `instantStartMinLeftMs`, any node with less than its own
     `minStartLeftMs(inputs)` → stop + `next_wake_at = now()` (the tick takes it); else CLAIM (`update …
     set status='running', attempt = attempt+1, inputs = <resolved>, claimed_until = now()+timeoutS, claimed_by =
     source where id = … and status in ('pending','ready')` → 0 rows = someone else has it) and `node.start(ctx,
     inputs)`: `{ outputs }` → done (+ `usd`, `via_token` from `params.via`); `{ generationId(s) }` → linked, stays
     running; a 409 from a core on the deterministic id → read the row, link it (re-entry); a throw / `{ ok: false }`
     → `transient` and `retry` allows → pending with `next_wake_at = now() + retryBackoffMs × attempt`, else failed
     (the step's `onError: skip` → skipped with null outputs; otherwise the run fails: pending / ready steps are cancelled,
     paid steps already in flight are left to settle — their rows are billed and their output still lands on the run;
     `refused` is never retried). A `stop_after` step done → the run `paused`, stop.
  5. Derive the run: all steps terminal → done (outputs from the declared `outputs`) or failed; `counts`; `cost`
     (`llmUsd` = Σ step usd, `paidUsd` = Σ `rowSpendUsd` of the linked rows (guard.ts's rule) — a read of the rows'
     spend columns); `next_wake_at` = the earliest `claimed_until` of a running step (so the tick checks it).
  6. Release the lease (`lease_until = null where lease_token = mine`).
  7. A child → `advanceRun(parent)` with the remaining budget (the parent derives).
- `settleHook.ts`: `onGenerationSettled(admin, row: SettledRow & { user_id: string }, opts: { budgetMs: number; source:
  string }): Promise<void>` — never throws; finds the step by `generation_id = row.id` or `generation_ids @> {id}`;
  other linked ids still in flight → return (a carousel's slides); `node.onSettle(rows, ctx)` → the step done /
  failed (conditional on `running`), `retry` → pending; then `advanceRun(run)` with the remaining budget. Called by
  `settleWanGeneration` and `settleSwapGeneration` (exported wrappers around the original functions: the hook fires only
  when a stamped row actually moved to completed / failed in that call) when `readWorkflowParams(params)`
  is set — a **dynamic import** (`await import("@/lib/workflows/settleHook")`, like the carousel retry), the hook's
  budget = the caller's remaining time (the provider webhook ≈ 110 s of 120; the RunPod webhook gets `maxDuration
  60` → 45 s; reconcile, the swap status poll and the tick's own settles 0 = the step is settled and the run's totals
  updated, the next step starts from the routes' own `advanceDueRuns` or the tick). The lease lasts max(90 s, budget + 10 s);
  after releasing it an advance re-reads the steps and goes again if anything changed meanwhile.
- `tick.ts`: `advanceDueRuns(admin, { userId?, budgetMs, limit = 10, source }): Promise<{ runs: number; settled:
  number; started: number }>` — due runs (`next_wake_at <= now()`, no live lease, `status in (queued, running)`,
  OLDEST-due first — newest-first would let a run sent back by the 45 s rule jump the queue every minute; the head of the
  queue gets 50 s so it can start a paid step); per run, an even share: (a) settle the run's own in-flight generations rows (`isWanRow` →
  `settleWanGeneration`, `isSwapRow` → `settleSwapGeneration`; the hook then advances), (b) expired claims (an instant
  step → retry or failed with `WORKFLOW_WORDS.serverStopped`; a paid step past its timeout → failed with
  `WORKFLOW_WORDS.timedOut`, its row keeps settling into History), (c) `advanceRun`. `POST /api/workflows/tick`
  (bearer `WORKFLOWS_TICK_SECRET`, timing-safe like `/api/cron/reconcile`; `maxDuration 300` — the head run gets
  `tickHeadShareMs` 120 s so a Wan analysis (≤ 60 s) or a paid start fits, the rest share what is left; pg_net waits 150 s; allow-listed in
  `src/middleware.ts` like `/api/cron`) calls it; `/api/cron/reconcile` calls it after its sweep (the 04:00 net);
  `/api/reconcile` (the browser on mount) calls it for the caller (`userId`); the MCP's `reconcile` / `get_run` /
  `wait_for_run` call it for the user. Without pg_cron a headless run advances on the next of those — up to a day;
  named here.
- `cancel.ts`: `cancelRun(admin, userId, runId): Promise<{ ok: true; sent: number } | { ok: false; status; error }>`
  — the run + its pending / ready steps → cancelled; running paid steps are left to settle (`sent` = how many);
  a parent cancels every non-terminal child. `continueRun(admin, userId, runId)` — paused → running, `stop_after`
  cleared, then `advanceRun`.
- `POST /api/workflows/advance { id }` (the UI's nudge, logged in: `advanceRun` 20 s) · `next.config.ts`: ffmpeg +
  sharp traced for `/api/workflows/**` and the RunPod webhook.
- Golden §D the runner on a fake DB (upscale-golden's FakeDb pattern) with fake nodes: a 3-step chain, a map fan-out
  + join, `when`, `onError: skip`, a retry, the 45 s rule, ≤ 8 starts; §E double calls (two advances at once → one
  lease; a double start → one row), lease expiry, a claim lost; §F a batch of 5 with concurrency 2, cancel (the
  words), `stop_after` + continue; §G the settle hook (a row completes → the step's onSettle → the next step starts;
  a carousel's 3 slides → onSettle only after the third), the tick (due runs, expired claims, the budget share).

### ED — the MCP + the guard (`src/lib/mcp/tools/workflows.ts`, `server.ts`, `guard.ts`, `mcp:workflows-golden`, `docs/MCP.md` "Workflows")
Tools (54 + 15 = 69; every answer through `noProvider`; built-ins listed as `builtin:<slug>`): `list_workflows` ·
`get_workflow { id | slug }` (the definition + its inputs as a form description) · `validate_workflow { definition,
sample_inputs? }` (free; the errors with paths) · `save_workflow { definition, id? }` (validate → `saveWorkflow`) ·
`export_workflow { id | slug }` (`WorkflowExport`, no values, no ids) · `import_workflow { file }` (validate →
save) · `run_workflow { id | slug | definition, inputs?, items?, concurrency?, preset_id?, character_id?, note?,
stop_after?, dry_run?, allow_repeat? }` — THE ORDER (act.ts's rule): resolve the workflow (a definition given →
validate it) → `presetValuesFor` when a preset → `estimateRun` → `dry_run` answers here (the resolved inputs, the
steps with their estimates, the total; nothing written) → the claim `claimIds(["workflow", userId, slug, sha256(inputs
+ items)])` (`allow_repeat` skips it) → `ctx.guard.assertSlot()` + `assertCanSpend(estimate.usd, "workflow run")` →
`createRun` (params `{ via: stamp().via, note, source: "mcp" }`) → `advanceRun` bounded to 40 s → `{ id, status,
steps, estimate, next: "wait_for_run" }` · `get_run { id }` (`advanceDueRuns` for this run 10 s, then the `RunView`)
· `wait_for_run { id, timeout_seconds ≤ 50 }` · `list_runs { status?, limit? }` · `cancel_run { id, confirm }` ·
`continue_run { id }` · `save_preset { workflow, name, values, character_id? }` · `list_presets` · `run_preset { id,
overrides?, items?, note?, dry_run? }`. The guard: `readSpendRows` gains a second sum — `workflow_steps.usd` where
`via_token = the token`, created today (UTC), `generation_id is null` — added to `sumSpend`'s total (an LLM-only
workflow step now counts against the daily cap); `countInFlight` unchanged (a batch parent is not a job; its
children's rows are). `docs/MCP.md` gets the "Workflows" section in the shape of "Models".
**RAW (S5, 2026-10-07): + 2 tools → 71.** `get_workflow` answers the definition WHOLE (every system / user text and every
script in full — nothing cut or scrubbed: a model's name is not a provider's) + `calls` (every llm step: `model`,
`model_name`, `system`, `user` or `parts`, `files`, `response_format` `{ name }`, `temperature`, `reasoning`, `max_tokens` /
`seed`, `when` — a wired field reads "<from step x>") + `scripts` (every script step: its input / output keys, its line
count) + `line` ("Gemini 3.8 Flash × 2 → Wan 3.0 + 8 free steps"); `list_workflows` names an llm step "<title> · <model>",
gives each workflow its `line`, takes `include_hidden` and counts the hidden system workflows; `{ nodes: true }` shows the
`script` kind with its rules in one sentence and the `llm` kind with `request` / `response`; `get_run` / `wait_for_run` lift
an llm step's `request` / `response` out of its outputs and give a script step its `inputs` (the step row's, less `code` /
`ports`), cutting a string over 20 000 characters ("… (+N chars)", said on the step); `save_workflow` with a system id saves
a COPY (`copiedFrom`); `delete_workflow { id, confirm }` hides a system workflow / archives one of the owner's (without
`confirm` it says what would happen); `restore_workflow { ref }` shows a hidden one again.

### NN — the nodes (`src/lib/workflows/nodes/**`, `runpodStart.ts`, `runpod.json`, `runpodWorkers.ts`, `workflows:nodes-golden`)
One `NodeDef` per kind, `nodes/index.ts` exports `registry: NodeRegistry` and `getNode(kind)`:
- `llm` — RAW (S2, 2026-10-07 — Daniel: "everything needs to be raw … exactly which text gets into Gemini. JSON or not is
  just a matter of the prompt"): ONE chat call on the app's LLM key whose `with` IS the request. `model` (an id of the LLM
  catalog; default `DEFAULT_LLM` = `google/gemini-3.8-flash`), `system` (text with `{{key}}` blanks — template.ts's renderer,
  from the step's own fields or `vars`), `user` (text with blanks) and its files after it in this order — `images` ≤ 10
  own-storage pictures (`prepImageForLlm`, ≤ 1024 px), `video` one clip ≤ 14 s (`prepClipFileForLlm`), `audio` one sound
  ≤ 10 min (`prepAudioForLlm`) — **OR** `parts`: the user message as an ORDERED list of `{ "text" }` / `{ "file", "kind"?:
  image | video | audio, "image"?: { "edge": n } | { "megapixels": x, "format": "png" } }` (a script builds it; its texts
  are sent as written; a file is prepared by today's transport for its kind — `edge` = the carousel reader's 1536, PNG +
  megapixels = the swap writer's `preparePicture`), exclusive with user / images / video / audio, ≤ 64 parts; `temperature`
  (0–2; absent = 0.7, the transport's), `max_tokens`, `seed`, `reasoning` (`true` → `{ "enabled": true }`),
  `response_format` (EXACTLY the request field: `{ "type": "json_schema", "json_schema": { "name", "strict": true, "schema"
  } }`; a model without structured outputs refuses it), `usdOnRow`, `vars`. Every file is the user's own (checked before
  any fetch); the model must take each kind. Outputs: `text` (the answer as it came), `json` (always with response_format;
  without it, the answer when it parses), `usd`, `model`, `tokens`, and the literal call — **`request`** = the body as sent
  (`chatBody`, the transport's own builder) with each media data URL replaced by `{ type, file, bytes, mime, width?,
  height?, seconds? }`, **`response`** = `{ content, finish_reason, model, usage: { prompt_tokens, completion_tokens, cost }
  }` — "what went in / what came out" on the board, in the run view and in the MCP's `get_run`. GONE: `recipe` (and
  `job` / `notes` / `task` / `override` / `photo` / `plan`), `output`, `schema` (→ `response_format`), `prompt` (→ `user`)
  — a step that still writes `prompt` / `schema` / `output` is told what replaced it. One transient retry (a 429 / 5xx /
  an empty or non-JSON answer when JSON was asked), never on a refusal; `minStartLeftMs` 45 s with a clip, 15 s otherwise;
  `fieldProblems` = the user-or-parts rule, the response format's shape, the numbers. `usdOnRow` (unchanged): the cost
  rides only in `outputs.usd` for the paid row that reads it as `analysisUsd` — wire `usd`, never `response.usage.cost`
  (the answer's own figure, there whatever `usdOnRow` says). The recipe functions (`analyzeOwnClip`, `writeSwapPrompt`,
  `readPhoto`) are no longer called from the node; they stay in code for the old bars.
- `script` — NEW (S1, 2026-10-07 — Daniel: "a node would also need to accept some sort of script"; "the agent can also
  change the script"). `with`: `code` — the source of ONE synchronous JavaScript function expression, `(inputs) => { …
  return { … } }` or `function (inputs) { … }`; `ports` — `{ "inputs": [{ key, type, label?, optional? }], "outputs": [{
  key, type, label? }] }` (type ∈ OUTPUT_TYPES, ≤ 20 each, no input named `code` / `ports`); one value per declared input
  (a reference or a literal; required unless `optional`). Its exact ports are the declared ones (`shape`, `shapeBy:
  ["ports"]`): the validator checks the wired keys, the required ones, the types and `$steps.<k>.outputs.<o>` against the
  declaration, and compiles a literal `code` (a syntax error at `code` with its line). The run (`sandbox.ts`): a fresh
  `node:vm` context per run whose ONLY globals are `JSON Math String Number Boolean Array Object RegExp Map Set Symbol
  parseInt parseFloat isNaN isFinite encodeURIComponent decodeURIComponent Error TypeError RangeError` — no `Date`, no
  timers, no `Promise` / async, no `fetch`, no `require`, no `process`, no code generation; the inputs enter as JSON, the
  result leaves as JSON (≤ 16 MiB); 5 s; a throw, a promise, a non-object, a syntax error fail the step as `Script:
  <message> (line N)` — never retried (a script is deterministic). Free, instant, `timeoutS` 30 (≤ 120), 5 s to start.
  The only way to the outside world is an `llm`, a `model` or a `gpu` node.
- `template` — pure, TEXT ONLY now (S2): `text` with `{{key}}` blanks (the renderer the llm node uses; a blank without a
  value is an error), `renderer` optional ("text", the only one — the eight named renderers are gone: anything with
  repetition or rules is a script whose code is in the open).
- `measure` — `with.video` (own storage) → `probeClip`: `seconds`, `width`, `height`, `fps`; `with.maxSeconds` refuses
  with today's words (`clipTooLong`).
- `character` — `with.characters[]` (characterId, outfitId?, refAssets?), `backgroundId?` → the DB reads →
  `job: WanJob` (through the same builders the MCP uses: `src/lib/mcp/wanJobBuild.ts`), `refs`, `settings` (the
  character's saved ones); its own pictures as image ports (slice AD, Daniel 2026-10-08): `image1` face · `image2` body ·
  `image3` expressions (+ the aliases `face` / `body` / `expressions`; null when missing) — the outfit and the background
  are NOT character outputs (wardrobe pictures are image inputs of their own); a `voice` / `audio1` port later.
  EX1 / EX2 (2026-10-25): a person's `refAssets` = the picture per SLOT (any of hers), `extras` = her extras' ids → the
  `extras` output [{url, label, assetId}] (+ `references.extras`); **`extrasAsProps: true`** (the Wan built-in's who step)
  puts Subject 1's extras into the JOB as its first labelled references — before the step's `props`, ≤ 6 together (an
  extra whose label Wan cannot read is refused in words naming it) — so to Wan an extra IS a prop; off (Image, Seedance)
  the job is as before.
- `model` — `with.model` + the model's own fields (`SchemaForm`'s shape; validated by `validateInputs`) →
  `startModelRun` (`id: ctx.generationId()`, `extraParams: ctx.extraParams`, `note`, `characterId`); onSettle →
  `urls` (from `readRunParams(params).outputs` / `image_urls`), `usd`.
- `gpu` (the kind never names a host; the files are `runpod*.ts` — code may) — `with.worker` (a key of `src/lib/workflows/runpod.json`: `{ id, endpointEnv, title, inputs: NodeInput[],
  outputs, limits, builder }`; `qwen21-bfs` first: canvas · head · body · expressions · clothing? · extras ≤ 5 · prompt ·
  seed · batch 1–3 · steps 4–200 · lutStrength · megapixels, the ranges = `SWAP_LIMITS`), the worker's inputs →
  `runpodWorkers.ts` maps `builder` → a graph builder (`buildSwapGraph` for Qwen) → `src/lib/workflows/runpodStart.ts`
  = `startSwapJob`'s steps on the PROMPT path without the character read (the row first with the SAME `params.swap`
  shape so `settleSwapGeneration`, History and Costs keep working; `swapProgress`; the submit with the webhook;
  the stamp). A future worker = a JSON entry + a builder; onSettle → `graded`, `raw`, `seed`.
- `core.wan` / `core.swap` / `core.upscale` / `core.carousel` — the first build's WRAPPERS around today's cores: **DELETED
  2026-10-07 night** (Daniel: "the workflows are raw"); the four built-ins are assembled from the six raw nodes (RB2 below).

**Adaptive shape (slice AD, 2026-10-08 — Daniel: "the node should be adaptable, so it can't even accept images if the model
can't take images — it doesn't have an image input in the node").** Like ComfyUI, a node's ports are a function of the model
it holds: `llm`, `model` and `gpu` declare `shape(with)` (types.ts `NodeShape`) — and `script` (RAW): its declared ports.
`llm` (RAW) — `model` (the curated list as options), system, user (required unless `parts`), parts, temperature,
max_tokens, seed, reasoning, `response_format` only when the model answers to a JSON schema, usdOnRow, vars, PLUS `images`
only when it reads pictures, `video` only when it watches video, `audio` only when it hears audio (the catalog's live input
modalities), and one value port per `{{key}}` of a literal system / user text (any other key when they are references); the
gone fields refused in words. `model` — `model` + the chosen
model's own schema fields (`getModel`, the hidden ones left out) + the step's note / characterId / characterIds /
analysisUsd / budget (+ `inputs`, hidden); outputs by the model's kind (video → `video`, `videos`, `poster`, …; image →
`image`, `images`; audio → `audio`, `audios`; + `urls`, `url`, `usd`, `generationId`). `gpu` — `worker` + the qwen21-bfs
worker's inputs from `runpod.json` (Daniel: "the GPU node stays Qwen … we will add more capabilities later"). An unknown /
missing selector → the selector only + `problems`. The static `inputs` / `outputs` stay the kind's base (open with "*"
for llm / model). `validateDefinition(…, { resolveShapes: true })` (the MCP and the routes pass it) checks such a step
against its exact ports — unknown keys in the shape's own words, its required fields, outputs and types; a selector
written as a reference → the base + a `note`. `list_workflows { nodes: true, model? | worker? }` and `GET
/api/workflows?nodes=1&model=…&worker=…` answer the exact ports for a pick (the canvas redraws a node from them); without a
selector the base, flagged `adaptive: true`.
- Golden: every node's contract (inputs ⊆ FieldSpec kinds, outputs declared, estimate pure), `llm` on a chat stub
  (text, json + schema, the recipe dispatch, the Wan rule, a refusal never retried), `template` wire-identical to
  the cores' functions on `wan-golden`'s cases, `measure` on real ffmpeg, `runpodStart` → the SAME graph bytes as
  `swap-golden` a/b and the same `params.swap`, every `runpod.json` entry has a builder and its ranges match
  `SWAP_LIMITS`, the four `core.*` nodes on the run-golden harness (FakeDb + fetch stub): the row's insert carries
  `params.workflow` + `via`, the core's own keys win.

### NB — the four SYSTEM workflows, raw (version 3) (`src/lib/workflows/builtins/{video,image,upscale,carousel}.ts` + `builtins/scripts/<slug>/*.js` → `scripts.generated.ts`, `builtins.ts`, `workflows:builtins-golden`, `workflows:parity-golden`)
Every model call of a system workflow is ONE `llm` step whose fields are the request; every piece of logic around a call is a
`script` step whose code is in the open (S3, 2026-10-07). The chains (key · kind · title · gating):
- **Video · Wan 3.0** (`builtin:video`): `measure` · measure · "Measure the clip" (≤ 14 s) → `who` · character ·
  "Characters" → `whoMessage` · script · "Build the who-message" (when `$inputs.analyze`) → `analysis` · llm · **"Who is
  who"** (Gemini 3.8 Flash · system ANALYZE_PROMPT · parts ← whoMessage: the text lines, the clip, the pictures in order ·
  0.2 · reasoning · response format `wan_replace_analysis` · usdOnRow; when analyze) → `checkWho` · script · "Check the
  answer" (6 notes, known tokens, whole sentences; when analyze) → `bodyMessage` · script · "Build the body message" (when
  analyze) → `bodies` · llm · **"Body sizes"** (Gemini 3.8 Flash · the body system text with the scales · parts ←
  bodyMessage · 0.1 · reasoning · `wan_body_sizes` · usdOnRow; when `$steps.bodyMessage.outputs.any` — a woman's body
  picture; onError skip: a failure only drops the size words) → `merge` · script · "Merge the analysis" → `prompt` ·
  script · "Assemble the Wan prompt" (JOB / CHARACTER / PROP verbatim inside, the loops per character / picture, the caps;
  a hand-edited prompt honoured) → `settings` · script · "Video settings" → `video` · model · "Wan 3.0"
  (`alibaba/wan-3.0-prime/reference-to-video`, `analysisUsd` ← merge, 5400 s). Outputs `video` · `prompt` · `analysis`.
  The analysis switch (`analyze`, "Analyze the clip with Gemini") off = the no-analysis prompt, as the bar does.
  Version 5 (EX2, 2026-10-25): the character entry's `refAssets` = the picture per slot (any of hers — her full-sheet extra
  as the face) and `extras` (her extras' ids); the who step's `extrasAsProps` makes them the job's first props (before
  `props`, ≤ 6 together): the who-message, the PROP lines and the uploads are compose's as for any prop — `wan:golden` 7/7,
  `src/lib/wan/**` untouched (`workflows:parity-golden` V: 07-props with her extra as the first reference = the MCP's misc,
  byte for byte, the golden prompt included).
  The words (WL1, 2026-11-04 — `docs/changes/2026-11-04-wan-prime-label-wl1.md`): the name says **"Video · Wan 3.0 Prime"** and the `video` step's title "Wan 3.0 Prime" — the model the step has run since 2026-10-07 (`alibaba/wan-3.0-prime/reference-to-video`, unchanged); the slug, the ref `builtin:video` and the version (5) unchanged.
- **Image · Qwen 2.1** (`builtin:image`): `who` · character · "Character" (face / body / expressions needed) → `message` ·
  script · "Build the writer message" (the `<imageN>` order, the prefix; `needWriter` false with a hand-written prompt) →
  `write` · llm · **"Write the prompt"** (Gemini 3.8 Flash · the bfs_fullbody system text · parts ← message · 0.4 · 8192
  tokens · seed 0 · usdOnRow; when `$steps.message.outputs.needWriter`) → `final` · script · "Final prompt" (the trigger +
  the appends + the answer; `promptMeta`) → `swap` · gpu · "Qwen 2.1" (5400 s). Outputs `graded` · `raw` · `prompt`.
  Version 5 (EX1, 2026-10-25): the face only is needed (AR1); `refAssets` = the picture per SLOT — any of hers, an id or a URL
  (her full-sheet extra as the face); `extraAssets` = her extras by id → the character step's `extras` [{url, label,
  assetId}] and `kinds` (what each slot's picture is) → the message script (her extras after the clothing, before the run's
  `extras`, ≤ 5 together; the sheet's "kind ≠ slot" and labelled-extra lines) → its `extras` out = the gpu step's extras.
- **Upscale · BytePlus** (`builtin:upscale`): `measure` · measure · "Measure the clip" (≤ 60 s) → `upscale` · model ·
  "BytePlus Video Upscaler" (`byteplus/video/upscaler`; when measured; 5400 s). No call to read, no logic around one.
- **Carousel · Nano Banana** (`builtin:carousel`): `who` · character · "Character" → `reading` · script · "Build the
  reading" (ANALYSE + the styles' words, the reading schema, the slides; the photo at 1536 px) → `read` · llm · **"Read the
  photo"** (Gemini 3.8 Flash · no system · parts and response format ← reading · 0.4 · usdOnRow) → `plan` · script · "Plan
  the slides" (one prompt per slide: the fixed bases + the photo's facts + the slide's pose; which pictures each edit takes)
  → `edit` · model · "Nano Banana 2" (`google/nano-banana-2/edit-developer`, map over the slides, 4 at a time, a declined
  slide sent again once, onError skip). Outputs `slides` · `original`.
  **CB4 (2026-12-02, version 4 — the owner's 2×2 grid, `docs/carousel/C-grid-2x2.md` = `src/lib/carousel/grid.ts`):**
  inputs + `grid` (number 0–3, default 0) and `bust` (her "Bust, clothes grey" extra's id); the four steps above run
  `when: $inputs.plan.styles` (a plan with no style = the Grid alone); then the grid's branch — `gridRefs` · character ·
  "Her bust picture" (her face + `extras: [$inputs.bust]`; `when: $inputs.grid`) → `gridReading` · script · "The grid's
  pictures and reading" (the reader prompt + the photo at 1536, strict `grid_reading`, the pictures [photo, face, bust];
  no bust → refused with words; `when: $inputs.grid`) → `gridRead` · llm · "Grid meta prompt" (Gemini 3.8 Flash, 0.4,
  usdOnRow; `when: $steps.gridReading.outputs.parts`) → `gridPlan` · script · "Write the grid's prompt" (the grid prompt
  filled in, one item per grid; outputs `grids` · `prompt` · `reading` — the run view's; `when: $steps.gridRead.outputs.json`)
  → `grid` · model · "Grid" (map over the grids, `expect: $inputs.grid`, 4k, 3:4, seed −1, ≤ 3 at once,
  declined / transient once more; `when: $steps.gridPlan.outputs.grids`) → `split` · media · "Cut into 4"
  (`op: "split"`; `when: $steps.grid.outputs.image`). Every grid step `onError: skip` (the slides made stay); a step after
  one skipped is skipped by its `when`, so nothing paid follows a refusal. Outputs + `grids` · `gridSlides`.
  **CB5b (2026-12-02, version 4 kept — the account's Carousel templates, `src/lib/carousel/templates.ts`):** input +
  `templates` (json, optional, ≤ 120 000 characters — the door refuses a json input over its `maxLength`):
  `{ v: 1, reading?, poses?: { <key>: { name?, ask?, prompt?, promptNoFace? } }, grid?: { ask?, prompt? } }` — only what
  differs from the code; absent = the run exactly as before (the Studio sends none when nothing is edited; the MCP never
  does). `reading` checks it (worded refusals, before anything paid) and builds the one reading with it (`reading` = Now's
  ask, the reading's start; each style's `ask`; an own key — a plain lower-case word, not a style, not "grid", ≤ 12 —
  is a style of `plan.styles`, read like a pose style), its new output `templates` → `plan` (a slide whose position has a
  `prompt` / `promptNoFace` is filled from it: slots `{shot} {framing} {holding} {keep} {face} {pose}`, a `[ … ]` part
  left out when a slot in it is empty; else `buildSlidePrompt`); `gridReading` reads with `grid.ask` and outputs
  `template` (`grid.prompt` or null) → `gridPlan` (slots `{shot} {place} {framing} {keep} {shot 1}`…`{shot 4}`; else
  `gridPrompt`). `carousel:templates-golden` holds the default texts = the code's, byte for byte.
- **The media node** (`nodes/media.ts`, on the worker; free, no provider call; ops trim · frame · export · room · clean ·
  split). **`split`** (CB4): `grids` = a list of pictures on our storage (null = a grid not made → four nulls); each is cut
  by `lib/carousel/grid.ts gridCrops` into its four panels in slide order TL · TR · BL · BR — width floor(W/2), height
  floor(H/2), the right / bottom panels flush with the far edge (an odd middle column / row left out; 3584×4800 → 4 ×
  1792×2400) — with sharp `extract`, each saved as a **lossless PNG** (ICC profile kept, no colour conversion, no resize),
  uploaded to `uploads/<user>/grid-<run>-<step>-<attempt>-<g>-<k>.png`. Outputs `urls` (four per grid, in order), `url`
  (the first made), `width` / `height`. No grid made, or a picture under 16 px → fails with words.
- **Image · Edit** (`builtin:image-edit`, version 2 since EX1 — AR2, 2026-10-24; `builtins/imageEdit.ts`): the Studio's Image mode on an
  edit model (Nano Banana 2 · Grok Imagine Image 2.0 · GPT Image 2 — `src/lib/imageEdit/models.ts`, on the user's key). Inputs
  photo · characterId · refAssets (the picture per slot — any of hers; every slot a choice, the face too: null = not sent) ·
  extraAssets (EX1: her extras by id, labelled) · outfitId · extras ≤ 5 · task · prompt ·
  **model** (a select of the three ids, Nano Banana 2 the default) · **settings** (json: the model's own fields by name).
  `who` · character · "Character" (no `need`) → `message` · script · "Build the writer message" (the pictures that go in the
  fixed order — photo, the Face / Body / Expressions slots, clothing, her extras, the extras (EX1: a slot holding another kind
  of hers gets " — here her "Full sheet"; use the face on it." on its line; her extras their labelled line) —, the model's picture-list field (`images`, or
  `image_urls` for Grok; the other null), `roles`, the writer's parts and system: the sheet of `src/lib/imageEdit/sheet.ts`
  (`sheet` · `first` · `lines` · `naming` and the models' facts `models` ride as LITERAL fields, pinned by builtins.ts) filled
  for these pictures — "the first picture" … for a plain list, `<IMAGE_0>` … for Grok; refused over the model's cap) → `write`
  · llm · **"Write the prompt"** (Gemini 3.8 Flash · system ← message · parts ← message · 0.4 · 2048 tokens · seed 0 · usdOnRow;
  when `$steps.message.outputs.needWriter` — a typed prompt skips it) → `final` · script · "Final prompt" (the typed prompt as
  it is, else the answer trimmed; Grok's 8000 characters checked) → `edit` · model · "Image edit" (`model` ← `$inputs.model`,
  `inputs` ← `$inputs.settings`, prompt ← final, `images` / `image_urls` ← message, analysisUsd ← the writer's usd; 5400 s;
  once more on transient). Outputs `image` · `images` · `prompt`. The model step's model is an input, so `resolveShapes`
  checks it against the node's base with ONE note (its exact ports are known when the run reaches it); the estimate and the QP1
  quote resolve the model and its settings from the inputs. Prepare stops after `final` (prepareView.prepareStopOf).
- **Video · Seedance 2.5** (`builtin:seedance`, version 2 since EX2 — 2026-10-25; `builtins/seedance.ts`): the character
  entry's `refAssets` = the picture per slot (any of hers), `extras` = her extras' ids → the who step's `extras` → the
  `plan` step (a port of its own): appended to the references AFTER the outfit (`@Image 5…`, fewer before them = fewer
  numbers), each named by its label (`full-sheet.png` — the writer reads what a picture is for from its name, a second of
  the same name `-2`), refused past the model's own 30 pictures (`SEEDANCE_MAX_IMAGES` = the catalog schema's
  `reference_images` maxItems; the plan's `MAX_IMAGES` pinned to it). `seedance:golden` E.
**Where the words come from**: IMPORTED from Daniel's files, never retyped — `src/lib/wan/templates.ts` (ANALYZE_PROMPT;
JOB / CHARACTER / PROP), `src/lib/wan/analyze.ts` (`bodySystem()`, `SCHEMA`, `bodySchema()`), `src/lib/wan/bodyWords.ts`,
`src/lib/swapPrompt.ts` (`composeSystem(BFS_FULLBODY_TEMPLATE)`: the writer's system text and prefix), `src/lib/swap/
swapAppends.ts`, `src/lib/carousel/prompts.ts` (ANALYSE, GEMINI_STYLES, BASE_FACE / BASE_HIDDEN, `analysisJsonSchema`),
`src/lib/llm-models.ts` (`MODELS.*`). The logic is PORTED into `builtins/scripts/<slug>/<step>.js` (10 scripts, each
`export default (inputs) => { … }` under a header, tested against the function it replaces), bundled by `npm run
workflows:scripts` into `builtins/scripts.generated.ts` (`-- --check` = the drift check). `builtins.ts` validates the four
against the real registry at load; `builtinLimitProblems()` pins every number, each llm step's model and sampling, the
response formats and every text constant a script carries to the import (a wording change in Daniel's files fails until
the scripts carry it); `workflows:builtins-golden` pins each definition's sha256 (243 checks); `workflows:parity-golden`
(379) proves the raw runs send today's LLM requests byte for byte and the model / GPU requests as RB2 pinned them. Pinned
differences: a script's refusal reads `Script: <today's words> (line N)`; a failed body-size call's sentence carries no
reason; a slide without its pose is refused by the run core's words before any row. The inputs are version 2's, key for key.
**The system library (SL, 2026-10-07 — Daniel: "a system library of workflows; a user can delete them; you can save your
own")**: the four ship as SYSTEM workflows (`builtin:<slug>`, the library's group "System", read-only originals). Hide =
a MARKER ROW in `workflows` (the user's id, the system slug, the definition at hide time, `created_by: "system"`,
`archived_at` set — never live: the slug index is partial) — no migration; restore = the marker deleted; a hidden one still
runs by its ref and keeps its presets. Copy-on-edit: `saveWorkflow({ …, copyOf: "builtin:<slug>" })` → a NEW workflow of
the user's (the system slug when free, else `<slug>-2` …; version 1; `created_by` user | agent) answered with `copiedFrom`.
Words: `WORKFLOW_WORDS.builtinReadOnly` "A system workflow — your first edit saves a copy of your own." · `SYSTEM_WORDS.hidden
(name)` "… is hidden — Show system workflows brings it back." · `SYSTEM_WORDS.copied(name)` "Saved as a copy — Video · Wan 3.0
(yours)." Routes: `GET /api/workflows` (`builtins[].hidden`, `?hidden=1`, `count.hiddenBuiltins`) · `DELETE
/api/workflows/builtin:<slug>` = hide (200 `{ ref, hidden: true, name, note }`) · `POST /api/workflows/builtin:<slug>/restore`
(`{ ref, restored, name }`) · `PATCH /api/workflows/builtin:<slug>` = the copy (201 `{ …, saved: "copy", copiedFrom, note }`) ·
`GET /api/workflows/builtin:<slug>` + `hidden`. MCP: `list_workflows { include_hidden }`, `delete_workflow { id, confirm }`
(system → hide, own → archive), `restore_workflow { ref }`, `save_workflow { id: "builtin:<slug>" }` = the copy.
**The words (every surface)**: "Prompt enhance" exists nowhere in `src/` (the grep gate, after S4); a step carries its OWN
title and its model ("Who is who · Gemini 3.8 Flash"; consecutive calls on one model fold to "Gemini 3.8 Flash × 2"); the
Video's `analyze` input reads "Analyze the clip with Gemini" (note "two Gemini calls · ≈ $0.01 · app"); the old bars'
switch "Gemini analysis"; Costs' line "Gemini · app". The models are named; the router and the hosts never.

### CL — the LLM catalog (`scripts/llm-catalog-sync.mts`, `src/lib/workflows/llm.snapshot.json`, `llm-curated.json`, `llmCatalog.ts`, `workflows:catalog-golden`)
`npm run llm:sync`: `GET https://openrouter.ai/api/v1/models` (public) → keep id, name, context, modalities, pricing per
M tokens (+ per image / audio), structured outputs, supported params, moderated, free; DROP `:batch` variants and
negative-priced routers; flag free tiers (never curated); hide image-output models from the `llm` node; the drift
report like the model sync. `llm-curated.json` (Daniel adjusts): `google/gemini-3.8-flash` (`DEFAULT_LLM`, the
built-ins' pin), `google/gemini-3.5-flash-lite`, `anthropic/claude-sonnet-5.5`, `anthropic/claude-opus-5.5`,
`openai/gpt-6.1-sol`, `deepseek/deepseek-v4.1-flash`, `qwen/qwen3-vl-235b-a22b-instruct` with vision / video flags
(every id verified live by the sync; a missing one is reported, not invented). `llmCatalog.ts`: `listLlmModels({ all?,
vision?, video? })`, `getLlmModel(id)`, `DEFAULT_LLM`, `estimateLlmUsd(model, { promptChars, images, videoSeconds,
maxTokens }) → { usd, estimated: true }` — `⌈chars/4⌉ + images × 1000 + videoSeconds × 300` prompt tokens, `maxTokens
?? 1024` completion, × the per-M prices. Names shown are the models' own — **disclosed everywhere a step is shown** (Daniel,
2026-10-07: "we must disclose which agent is being used for generating prompts, just like video and images"): the
step reads "<its title> · Gemini 3.8 Flash" ("Who is who · Gemini 3.8 Flash" — RAW: the old switch's name is gone), the run
view / History / the MCP answers carry the model's name; only
the LLM ROUTING PROVIDER's name never appears (not in copy, not in the catalog's text fields — strip it in the sync).

### PP — presets + export (`src/lib/workflows/{presets,exportImport}.ts`, `workflows:presets-golden`)
`presetValuesFor(def, values): { ok: true; values } | { ok: false; errors }` (unknown keys rejected, missing = the
defaults; pictures BY ASSET ID where the widget is asset-backed — character, outfit, background, face, refs — and BY URL
where the picture is a loose file — clip, photo, misc, extras, source; resolved at run time, so a deleted picture
refuses in today's words) · `presetFromRow(row: GenRow): { workflow: "builtin:<slug>", values } | null` (the inverse of
the bars' `applyReuse`: a Wan row → the Video preset's values from `params.job` + `params.settings`; a swap row → Image;
an upscale row → Upscale; a slide → Carousel) · `barSnapshotToValues(mode, snapshot)` (the bars' `snapshot()` → the
built-in's input keys, one mapping per bar — named in the golden) · `exportWorkflow(def): WorkflowExport` (values
stripped; `slug` kept; built-ins included) · `importWorkflow(json: unknown, registry): ValidationResult` (shape →
`validateDefinition`).

### EF — the UI routes (after EC; `src/app/api/workflows/**`)
`GET/POST /api/workflows` · `GET/PATCH/DELETE /api/workflows/[id]` · `POST /api/workflows/[id]/run` (`maxDuration
300`; the same order as `run_workflow` without the guard, `params.source: "studio"`) · `GET /api/workflows/runs` ·
`GET/DELETE /api/workflows/runs/[id]` (DELETE = cancel) · `POST /api/workflows/runs/[id]/continue` ·
`GET/POST/DELETE /api/workflows/presets[/[id]]` · `POST /api/workflows/tick` (EC) · `POST /api/workflows/advance` (EC).
All logged in (`requireUser`), JSON, the words from `WORKFLOW_WORDS`.

## 5. The UI (after the designer's handoff — `design/designer-2026-10-07-workflows/`, the brief in `workflows/WORKFLOWS_BRIEF.md`)
**Daniel, 2026-10-07 evening: the bar AND the Studio go** ("you don't really do much in the Studio; in the end you're
just chatting with the agent; we remove the current implementation after confirming the new one works"). The end
state: the agent runs workflows from the chat; the app is for watching, judging, reusing and the occasional manual
run. Surfaces: the **Feed** `/` (today's gallery without the bar; the lightbox's Reuse → "Run again" opens the Run
sheet), the **Run sheet** (the one manual runner: the inputs as the Models page's form generated from the
definition, a list input = the staging grid in the sheet, the estimate, Run, Save as preset — no bar geometry, no
`placement.ts`), the Workflows library `/workflows`, the editor `/workflows/<id>` (the direction Daniel picks), the run
view `/runs/<id>`, the dock Feed · Characters · Workflows · Runs · Models · Trending · Agent · History, History › Runs.
**Retirement, only after the parity gate** (`workflows:parity-golden` + Daniel's own runs through the built-ins +
his word): the four bars, the Studio hooks (`useStudioState` / `useWanVideo` / `useSwapImage` / `useUpscale` /
`useCarousel`, `BarTabs`, the bar kit's Studio-only parts), Bulk and the batch monitors — the gallery, the lightbox,
History, Costs, Characters and the Models page stay (the Models page may fold into the library later: open question).

### The UI slices (2026-10-08 night, from `design/handoff-workflows-2026-10-07/`)
Decisions by Fable while Daniel slept: the new surfaces live at NEW routes — the Feed at **`/feed`**, the library at
`/workflows`, the editor at `/workflows/<id>`, the runs at `/runs` and `/runs/<id>` — and the old ones (the Studio at `/`,
Bulk, the batch monitor, the Models page) STAY until Daniel confirms the new ones; the dock gains Feed · Workflows · Runs
and keeps the old items (the final seven-item dock and the `/` → Feed flip are one edit each, done at the retirement). The
Run sheet is the one manual runner (`src/components/run/RunSheet.tsx`; every surface opens it through
`useRunSheet().open({ workflow, presetId?, values?, items?, source })`); the browser client of the routes is
`src/lib/workflows/client.ts` (the client cache's rules); the editor's board positions live in `definition.board`.
Slices: U1 the library (`src/components/workflows/**`), U2 the Run sheet (`src/components/run/**`), U3 the run view + Runs +
the dock + History › Runs (`src/components/runs/**`, `rail/Dock.tsx`), U4 the editor canvas (`src/components/workflows/editor/**`),
U5 the Feed + the lightbox (`src/components/feed/**`, additive changes in `studio/`). Each with a UI golden
(`run-sheet:ui-golden`, `workflows:library-ui-golden`, `runs:ui-golden`, `editor:ui-golden`, `feed:ui-golden`) and shots under
`opus5-changes/2026-10-07-workflows/u*/shots/`; Fable's walk `design/showcase/workflows-ui-walk.mjs` + the morning page
`design/showcase/workflows-ui/index.html`.

## 6. Gates
`npx tsc --noEmit` 0 · `npm run lint` 0 · `wan:golden` 7/7 byte for byte · the 25 existing goldens green · the new
ones green (`workflows:golden`, `workflows:builtins-golden`, `workflows:parity-golden`, `workflows:nodes-golden`,
`workflows:catalog-golden`, `workflows:presets-golden`, `workflows:runner-golden`, `mcp:workflows-golden`; RAW:
`workflows:script-golden`, `workflows:routes-golden`, `npm run workflows:scripts -- --check` in sync, the UI goldens) · the
RAW grep gates: `grep -rn "Prompt enhance" src` = 0 (after S4) and `grep -rn "Prompt enhance\|prompt enhance\|built-in"
src/lib/mcp` = 0 · `npm run build` clean with
`/api/workflows/*` traced · the engine walk (`design/showcase/workflows-walk.mjs`: the four built-ins validated
through the MCP, a dry run each, ONE LLM-only workflow run end to end (≈ $0.01, allowed), the tick with the secret,
`get_run` done) · Daniel's paid gate (one Video built-in run through `run_workflow` → the same row the bar makes) ·
after phase-ao: the four tables, the two indexes, `cron.job` has `workflows-tick`, a `succeeded` row in
`cron.job_run_details`, a Vercel log line for the tick.

## As built (2026-10-07 evening; logs under `opus5-changes/2026-10-07-workflows/<slice>/`)
### CL — the LLM catalog (`npm run llm:sync`, `llm.snapshot.json` 385 models, `llm-curated.json` 7, `llmCatalog.ts`; `workflows:catalog-golden` 46/46)
The sync keeps 385 of the router's 466 records (73 `:batch` ids and 7 negative-priced routers dropped, plus the router's
own `<slug>/…` ids); every name is split into `vendor` + `name` ("Google" + "Gemini 3.8 Flash" — the product shows the
name; 12 vendors come from the id prefix); 10 image-output models stay flagged `imageOutput` and are never listed; 19
free models are listed under `all`, flagged. The curated seven verified live (per M tokens in / out): Gemini 3.8 Flash
$0.75 / $3.75 (the default = `MODELS.wanAnalyze`; reads pictures + video), Gemini 3.5 Flash Lite $0.30 / $2.50, Claude
Sonnet 5.5 $2 / $10, Claude Opus 5.5 $4 / $20, GPT-6.1 Sol $2 / $10, DeepSeek V4.1 Flash ≈ $0.03 / $1.20 (its input
price moves between hosts), Qwen3 VL 235B $0.21 / $1.90. A curated vision / video flag can only narrow the live one;
`getLlmModel` answers null for image-output models; `estimateLlmUsd` follows the token rule and returns the counts.
**PV1 (2026-10-30 — docs/MODELS.md "Providers (PV1)"):** the token rule's math moved to `src/lib/workflows/llmEstimate.ts`
(`estimateLlmCall` — pure, no JSON: the Playground's LLM page prices a call with it; `estimateLlmUsd` resolves the model and calls
it, its words unchanged; `llmCatalog.ts` imports it — `workflows:catalog-golden` E). The catalog's models are rows of the ONE
catalog (`src/lib/models/unified.ts llmEntryOf` → `LlmEntry`, key `llm:<id>`, provider openrouter — catalog G); the llm node's
inputs are exported (`nodes/llm.ts LLM_INPUTS`, for the goldens).

### PP — presets + export / import (`presets.ts`, `exportImport.ts`; `workflows:presets-golden` 139/139)
`presetValuesFor(def, values, { mode })`: preset mode (partial values allowed, `missing` listed) and RUN mode (asset-backed
inputs take an id or an own-storage URL at any depth; a required input without a value is an error with a path); unknown
keys refused with paths; every value type-checked; pictures by asset id where the widget is asset-backed, by own-storage
URL where loose (a foreign / blob / data: URL refused). `presetFromRow(row, lookups?)` → `{ workflow: "builtin:<slug>",
values, dropped }` for Wan / swap / upscale / slide rows; `barSnapshotToValues(mode, snapshot, lookups?)` with one mapping
per bar (the NOTES carry the tables; `SNAPSHOT_FIELDS_WITHOUT_INPUT` pins what cannot be carried — a Video person
without a saved character, an uploaded outfit). `exportWorkflow` keeps only the schema's keys; `importWorkflow` checks
app / schema / definition then validates (error paths prefixed `definition.`). Pure, client-safe.

### EB — data + pure core (`ids / validate / expand / resolve / graph / estimate / store.ts`; `workflows:golden` 250/250)
`uuidFrom` (sha256, a v8-shaped UUID; fixed vectors pinned) → `stepId` / `generationIdFor` / `childRunId`.
`validateDefinition(def, registry, { sampleInputs?, userId?, resolveWorkflow? })`: every rule of §4 with paths; a step of
kind `workflow` is INLINED first (`expand.ts`: keys `<step>__<subKey>`, references rewritten, depth ≤ 2); an input named
`"*"` (`ANY_FIELD`) opens a node to undeclared `with` keys. `resolveWith(with, scope, fields)` → `{ values, missing }` (a
missing path = null; a skipped step counts as done with null outputs). `estimateRun` sums each batch item on its own.
`store.ts`: `createRun` writes the parent + children in one insert (children `next_wake_at` null — only the parent starts
them; the character in `params.characterId`); `listRuns` / `listChildren` answer narrow rows (no definition);
`saveWorkflow` is version-checked (a racing save → 409); errors are `WorkflowStoreError` with a status (a missing table
says "run supabase/phase-ao-workflows.sql"); `resolveWorkflowRef("builtin:video")` answers `slug: "builtin:video"`, id null.

### ED — the MCP + the guard (`mcp/tools/workflows.ts`, `server.ts`, `guard.ts`, `docs/MCP.md` "Workflows"; `mcp:workflows-golden` 116/116; 69 tools)
The 15 tools with injectable deps (type-only imports of the real modules, loaded on first use); `run_workflow` in act.ts's
order (resolve → preset values in run mode → estimate → dry_run → the claim keyed on the workflow + sha256(inputs + items),
read back by run id; a failed / cancelled run may run again → `assertSlot` + `assertCanSpend` → `createRun` with the via
stamp → `advanceRun` 40 s); `wait_for_run` gives its FIRST advance the whole timeout (default 50 s → 48 s ≥ the 45 s
paid rule, so the paid step starts in that call), then 10 s advances; `get_run` 10 s; `cancel_run` asks for `confirm`;
`continue_run` re-asks the guard for what is left; `list_workflows { nodes: true }` lists every node kind with its
fields; `list_presets { workflow? }`, `run_preset { allow_repeat? }`. The guard's `readSpendRows` adds the second sum
(`workflow_steps.usd` of the token's steps today, `generation_id` null; a head count first; never refuses). Engine texts
pass a local `clean` (`noProvider` + the router's and the GPU host's names). The MCP's `reconcile` also advances the
user's due runs (Fable's glue in read.ts).

### EC — the runner, the settle hook, the tick (`runner / settleHook / tick / cancel.ts`, two routes; `workflows:runner-golden` 129/129)
`advanceRun`: the lease (max(90 s, budget + 10 s)) → a batch parent starts `concurrency − running` children (a child is
only ever started by its parent; a nudge on a child advances the parent) → the steps materialised on the first advance →
the loop with claims, `when`, `map` children (the list kept on the parent's `inputs.items`), the start floors
(`paidStartMinLeftMs` 45 s · `instantStartMinLeftMs` 15 s for `llm` · a node's own `minStartLeftMs(inputs)` wins), ≤ 8
starts, retries (the wait stored in the pending step's `claimed_until`), `refused` never retried, `onError: skip`,
`stop_after` → paused (the run's `error` carries the words) → the derive (`paidUsd` = Σ `rowSpendUsd` of the linked rows,
`next_wake_at` = the earliest claim — capped at now + 60 s when a running step follows a row it did not stamp, e.g. the
bar's identical upscale) → release → a re-read after the release and another pass if anything moved → a child advances
its parent (a parent's outputs `{ items }`, a 10-min heartbeat while items live). A failed run cancels pending / ready
steps and leaves in-flight paid steps to settle. A 409 on a deterministic id re-links EVERY row of that attempt by its
stamp (`rowsOfAttempt`: a carousel's slides in order). `settleHook`: the exported settle functions are wrappers around
the originals — the hook fires only when a stamped row actually moved to completed / failed in that call (the Atlas
webhook ≈ 110 s of budget, the RunPod webhook 45 s (`maxDuration 60`), reconcile / poll / the tick's own settles 0 =
bookkeeping). `advanceDueRuns`: oldest-due first; the head run gets `tickHeadShareMs` 120 s, the rest an even share;
per run: settle its stamped in-flight rows AND the in-flight rows its running paid steps follow, expired claims (the
words), `onSettle` for running steps whose rows all finished, then `advanceRun`; an empty tick answers in a second.
`POST /api/workflows/tick` (bearer, timing-safe, `maxDuration 300`; overlapping ticks are safe: the lease, conditional
writes, idempotent settles) · `POST /api/workflows/advance` (logged in, 20 s) · `/api/reconcile` + `/api/cron/reconcile`
advance due runs after their sweep · the middleware allow-lists the tick · ffmpeg + sharp traced for `/api/workflows`,
the RunPod webhook and the swap status poll.

### EF — the UI routes (`src/app/api/workflows/**`, the handlers in `_lib/handlers.ts` with injectable deps; `workflows:routes-golden` 152/152)
`GET /api/workflows` (`{ builtins, workflows, presets, count, nodes? }`) · `POST` save · `GET / PATCH / DELETE
/api/workflows/[id]` (`builtin:<slug>`, an id or a slug; a built-in answers 405 `builtinReadOnly`) · `POST
/api/workflows/[id]/run` (`maxDuration 300`; `run_workflow`'s order without the claim and the guard — shape → preset →
the workflow validated + expanded → the character → `presetValuesFor(…, { mode: "run" })` per item → `estimateRun` →
`dryRun` answers → `createRun` with `params { source: "studio", note, characterId }` → `advanceRun` ≤ 120 s; an optional
`id` for a double click → 409) · `GET /api/workflows/runs` · `GET /api/workflows/runs/[id]` (a 10 s nudge first) ·
`DELETE` = cancel with the words · `POST …/continue` (20 s) · presets GET / POST / DELETE · `GET
/api/workflows/export/[id]` (a download `<slug>.workflow.json`) · `POST /api/workflows/import` (JSON or a multipart
`file`, ≤ 400 KB; a taken slug gets a free one from the name). Every answer `no-store`; engine words through the MCP's
`clean`; user data never rewritten. Saved slugs may not be a route segment (`RESERVED_SLUGS`, validate.ts — Fable's glue).
**PV1 (2026-10-30 — docs/MODELS.md "Providers (PV1)"):** `POST /api/workflows/run-definition` (`maxDuration 300`;
`runDefinitionRoute`) runs an UNSAVED definition — the Playground's Run, a one-step workflow (`src/lib/workflows/oneStep.ts`) —
through the run route's own order, now one function (`startRun(d, user, admin, { started, body, ref, find, meta })`; the run route
calls it with `meta { source: "studio" }`, its answers byte for byte as before): body `{ definition, inputs?, id?, note?,
characterId?, dryRun?, stamp?: { model, provider } }`, `found = { ref: "", id: null, slug: null, name, version, definition, row:
null }` (the MCP's `run_workflow { definition }` recipe), params `{ source: "playground", note, characterId, model, provider }` (a
provider not given = the one the steps bill), a preset refused, a bad stamp 400, PK1's 428 before `createRun`.
`RESERVED_SLUGS += "run-definition"`. `client.ts runDefinition(body)`. `workflows:routes-golden` F′ (+ A, B).

### NB — the four built-ins + parity, FIRST BUILD (wrappers; superseded the same night by RB2 — kept for the record)
**Video** `measure → who: character → analysis: llm{recipe wan.analysis, usdOnRow} (when $inputs.analyze) → merge: template
{wan.merge_analysis} → compose: template{wan.compose} → video: core.wan`; **Image** one `core.swap`; **Upscale** one
`core.upscale{source | sourceId, resolution}` (the bar sends the row id of a finished video — it carries the character and
the folder — so `sourceId` is an input and `source` optional); **Carousel** one `core.carousel`. `BUILTINS` is validated
against the real registry at module load and deep-frozen; sha256-pinned by the golden; `assertBuiltinLimits()` ties every
number to the code's constants (14 s, 60 s, 1–3 people, ≤ 6 props, the swap ranges — `megapixels` has NO default so the
row equals the bar's, ≤ 5 extras, the plan's ranges, the timeouts ≥ each core's give-up time). Defaults = today's bars
(480p, describe off, 720p, `DEFAULT_PLAN`). **Parity** (a fresh FakeDb per case; today's path = the core as the bar's route
calls it + the via stamp; the built-in = `presetValuesFor(run)` → `estimateRun` → `createRun` → `advanceRun` → the REAL
settle whose hook finishes the run; compared after normalising ids / timestamps / `params.workflow`: the insert, every
`generations` write in order, every upload (order, name, type, sha256), the submit body bytes, `provider_job_id`, the LLM
requests, the settle's terminal write): Video on wan-golden's 7 cases with the analysis on (all 7 prompts byte for byte) and
off (01 and 03 = their golden files; 04 / 05 refused by both paths with compose's words, nothing written; a hand-edited
prompt with two people ships on both), the decomposed Video (`model{alibaba/wan-3.0-prime/reference-to-video}`) =
`submitWan`'s bytes and today's uploads in order; Image a / b / one-click (the graph = swap-golden's fixtures, the writer's
request identical, the prompt = `final_prompt_to_qwen.txt`); Upscale F by url (720p) and by sourceId (1080p, the character
carried); Carousel 026-1 (8 slide prompts = `buildSlidePrompt`, ≤ 4 in flight, the step running through 7 settles, onSettle
once after the 8th); `paidUsd` = the rows' spend, the analysis counted exactly once (`usdOnRow` on the row for the built-in,
`llmUsd` for the decomposed variant). Known: the MCP's `generate_video` writes no `params.characterIds` while the built-in
and the bar always do (harmless; a later alignment).

### RB1 — one row shape for raw runs (`models/run.ts`, `jobs.ts`, the feed / History / Costs / character page readers, `presets.ts`; models:run 130 · models:ui 102 · cache 73 · history:ui 39 · media:ui 50 · presets 162)
A row the raw `model` node writes reads like a bar row everywhere: `startModelRun` takes `characterId` / `characterIds` /
`analysisUsd` / `note`, sets the **`character_id` column**, keeps a name snapshot (`params.run.characterName`), stores the run
under the character's folder (`characters/{u}/{c}/videos|images|audio/{id}`), labels the `prompt` column with the character;
`mode` stays `"model"` (readers decide by `params.run.kind` + the column). The feed shows a run about a character (`isFeedRun`),
History titles it "<character> · <model> · <kind>" with the shipped prompt and a "workflow run <id>" line, Costs names the
key and the run, the week chip / the daily cap count it like a Wan row (`atlasUsd` + `analysisUsd` once), "Videos with X"
lists it, the lightbox's `RunRail` shows who / files as tokens / model / length / cost / prompt / note, Reuse → the Models
page; the feed backfills runs; the character page opens a run's lightbox; clear-failed clears failed runs; `presetFromRow`
maps a raw run back to its built-in's values (the run's inputs when the run is given, else from the model id).

### RB2 — the four built-ins RAW, the wrappers deleted (builtins 117 · parity 314 · nodes 188 · runner 142)
The step lists (version 2 — superseded the next morning by RAW version 3, §4 NB): **Video** `measure → character →
llm{wan.analysis, usdOnRow, when $inputs.analyze} → template{wan.merge_analysis} → template{wan.compose} →
template{wan.settings} → model{Wan 3.0}`; **Image** `character → llm{swap.prompt} → gpu{qwen21-bfs}`; **Upscale** `measure →
model{byteplus/video/upscaler}`; **Carousel** `character → llm{carousel.read} → template{carousel.slide_prompt, map} →
model{nano-banana-2 edit, map, 4 at a time, a declined slide resent once}`. Engine additions: `declined` (a content-filter block at the submit or the settle, by
`isDeclinedReason`) as a retry category — `retry { on: "declined" }` resends ONCE with a fresh row (the only waiver of "a paid
node that made a row is never retried"); `next_wake_at` capped at 60 s while any paid step runs (the lost-webhook net);
`paidUsd` counts every row the run stamped; the `llm` node hands on `outputs.usd` only with `usdOnRow` (never counted twice);
the `character` node outputs `refAssets` and refuses a missing picture (`need`) before a writer is paid; the `model` node
passes `characterIds` / `analysisUsd` (the first row of a map step only) and an estimate-only `budget`. The reading's cost
lands on slide 1's row. Open after RB2 (follow-ups in flight): the map estimate over a step output (`expect`), the start cap
counting paid starts only, the run's note on every row, the Upscale preset mapping (`source` + `characterId`).

### Fable — integration, the migration, the walk (2026-10-07 night)
Glue applied across zones (listed per slice above). **phase-ao APPLIED** through the Management API on Daniel's word: the four
tables, the two `generations` indexes, `pg_cron` 1.6.4 + `pg_net` 0.20.3, the job `workflows-tick` (jobid 1, `* * * * *`,
active), runs + steps in the Realtime publication; the Vault secret `workflows_tick_secret` created, the same value on Vercel
as `WORKFLOWS_TICK_SECRET` (production + preview + development) and in `.env.local`. **The cron chain works end to end before
the deploy:** every minute `cron.job_run_details` says `succeeded` and `net._http_response` records the POST to
`https://www.realstagram.ai/api/workflows/tick` — 401 until the route is deployed (prod's middleware does not know it yet); it
turns 200 with the push. **The engine walk** `design/showcase/workflows-walk.mjs` **29/29** on the dev server (69 tools; the
four built-ins listed; validation errors with paths; the Video built-in dry-run estimate and its refusal by a $0.05 cap with
nothing written; save → export (no values, no ids) → import round trip; ONE real LLM-only run end to end — $0.000229 app money,
queued → done, the caption in `outputs`, `workflow_steps.usd` > 0 with the token, `get_budget` counts it; no generations row;
presets saved / listed / dry-run; the tick route 401 without the secret, 200 with it; no answer names a host). The walk found
three PRE-EXISTING agent-facing strings naming the GPU host (`get_job`'s cost legend, `generate_image`'s description and its
`next` line) — all now say "the app's own GPU" (`mcp:act-golden` 90, `mcp:read-golden` 213 green);
`design/showcase/mcp-tools-scan.mjs` lists any tool text that names a host (0 now). **The paid gate PASSED** (Daniel's word "run the paid gate", manual
mode; `design/showcase/workflows-paid-gate.mjs` + `-finish.mjs` + `-nudge.mjs`): ONE Video built-in through `run_workflow` on
Daniel's own key (the admin account's elena/valentine, the 12.9 s clip of the 2026-09-26 batch, 480p, no sound, the Gemini
analysis on): run `ac66e5ae…`, six steps done, the row `325c21bf…` — mode video, completed, `params.wan` + the workflow stamp + `via`,
the shipped prompt 4,878 chars, `atlasUsd` $0.7956 (the estimate said $0.8668) + `analysisUsd` $0.00964, `settledBy reconcile`,
the mp4 + its poster in R2 under the character's folder; `cost.paidUsd` $0.80524 = the two, `llmUsd` 0 (the analysis counted
once); the row's params keys = a Studio-bar row's + `workflow` / `via` (a Bulk row lacks `characterIds`). Two lessons, fixed:
the Wan analysis start floor was 60 s (tick-only from the MCP) → 45 s so `wait_for_run` starts it; and a run with a running
paid step had `next_wake_at` = the step's own deadline (45 min), so when the provider's webhook does not reach the settling
server (dev; a lost webhook on prod) nothing polls it — `next_wake_at` is now capped at 60 s while a paid step runs (slice
RB2's runner change), so the tick polls the provider once a minute.

### NN — the nodes (`nodes/*.ts`, `runpod.json`, `runpodWorkers.ts`, `runpodStart.ts`; `workflows:nodes-golden` 222/222)
Six nodes in a frozen `registry` (the four `core.*` wrappers of the first build were deleted the same night — RB2): `llm` (recipes `wan.analysis` / `swap.prompt` / `carousel.read` dispatch to the existing
functions — the Wan recipe refuses any other model; a generic prompt with `vars` for `{{key}}`, images ≤ 10, a video ≤ 14 s,
text or JSON + schema; `usdOnRow` moves the cost to `outputs.usd` only; `"*"` open), `template` (eight renderers naming
the existing functions; `text` = the tiny `{{key}}` renderer), `measure` (ffmpeg: seconds / width / height / fps),
`character` (ids or own-storage URLs for versions, outfit, background → a `WanJob` through the MCP's builders), `model`
(`startModelRun`; nulls dropped; `"*"` open in and out), `gpu` (the self-hosted worker catalog, `qwen21-bfs` first:
`runpodStart.ts` = `startSwapJob`'s prompt path minus the character read, the SAME row and graph bytes — proven on
swap-golden's a/b); the paid nodes use deterministic ids, `params.workflow` + `via` under the core's keys, a double start → 409. Glue applied by Fable: `fps` on `probeClip`, `model?` on
`writeSwapPrompt` / `readPhoto`, `SettledRow.prompt?`. A second GPU worker needs `submitJob` to take an endpoint (later).

### AD — the node's shape adapts to its model (2026-10-08; `opus5-changes/2026-10-07-workflows/ad/`; nodes 242 · workflows 298 · mcp:workflows 125 · routes 159)
`NodeShape` + `NodeDef.shape` / `shapeBy` (types.ts, additive); `llmShapeFor` / `modelShapeFor` (getModel injectable) /
`gpuShapeFor` (nodes/index.ts exports them); `validateDefinition(…, { resolveShapes: true })` → a Promise, every rule on the
step's exact ports, `notes` for a referenced selector / an unreadable schema; rule 9 checks a reference LIST in a file-list
field entry by entry. The llm node takes `audio` (≤ 10 min, `input_audio`; openrouter.ts `ContentPart` additive); the model
node's settle adds `poster` for a video; the character node outputs `image1`–`image3` (+ `face` / `body` / `expressions`).
The MCP's validations and the routes' all resolve shapes; `list_workflows` takes `model` / `worker`, the routes `&model=` /
`&worker=`. The four built-ins validate on their exact ports with no change.
**PV1 (2026-10-30):** `NodeShape.model.provider` — llm → openrouter, model → the entry's (atlas), gpu → runpod — passed RAW by the
routes' `shapedNode` (`client.ts NodeCard.model.provider`); the run view names it in a step's details, the node headers do not. The
model node's estimate words say "· your Atlas Cloud key" (the routes' `clean` answers "· your key"); the llm node's description
"One chat call on your key".

## As built — RAW (2026-10-07; `docs/WORKFLOWS_RAW.md`; logs under `opus5-changes/2026-10-07-workflows/{s1,s2,s3,sl,s5}/`)
### S1 — the script node + the sandbox (`sandbox.ts`, `nodes/script.ts`; `workflows:script-golden` 115)
`checkScript(code)` (compiles `(<code>)`, evaluates it without calling it: a syntax error with its line; not a function /
async / a generator refused in words) and `runScript({ code, inputs, timeoutMs ≤ 5 s, maxResultBytes ≤ 16 MiB })` →
`{ ok, outputs, ms }` | `{ ok: false, error: "Script: …", kind: syntax | shape | runtime | timeout | size }`, never throws.
The containment, per run: a FRESH context whose sandbox object has a NULL prototype (a plain `{}` hands the code the
host's `Function` → `process` — probed); the visible globals are EXACTLY `SCRIPT_GLOBALS` (+ undefined / NaN / Infinity) —
every other name of the context (Date, Promise, Intl, Reflect, Proxy, WebAssembly, eval, Function, globalThis, console, the
typed arrays …) and of the host (require, process, fetch, Buffer, the timers …) is shadowed by a non-writable,
non-configurable `undefined` (a whitelist: the contract's "ONLY"); `codeGeneration: { strings: false, wasm: false }`;
strict mode everywhere; the inputs enter as a JSON string parsed inside, the result leaves as a JSON string made inside,
tagged with a per-run nonce (a forged early return fails), length-capped; a throw is described INSIDE (no host read of a
script-made value; `Error.prepareStackTrace` and `Error` locked); `timeout` on `runInContext` + `microtaskMode:
"afterEvaluate"`; promises: the context's %Promise% unreachable, a promise hook gives every promise the run makes a no-op
rejection handler, and a run that made ANY promise fails as `shape` ("must be synchronous"). Not a defence (v1, named in
the header): CPU inside 5 s, memory inside the process. The node: open `"*"` in and out, `shape` = the declared ports,
free, 30 s / 120 s, not retryable, 5 s to start; start 400 / 422 / 500 by cause. Glue applied by Fable: the `code` widget
(types.ts `WIDGETS`), the listings' sentence for a node whose ports are its own declaration (handlers.ts and the MCP).

### S2 — the llm node RAW (`nodes/llm.ts`, `nodes/template.ts`, `openrouter.ts` `chatBody`; `workflows:nodes-golden` 255)
The fields and outputs in §4 NN. `chatBody(args)` = the exact body `chat()` builds (one additive export; `chat()` uses it),
so `request` is the transport's own body with each media data URL swapped for `{ type, file, bytes, mime, width?, height?,
seconds? }`. The golden proves the `parts` path reproduces today's four calls BYTE FOR BYTE (the swap writer, the carousel
reader, the Wan who's-who and body-size calls) and refuses 29 bad requests before any call. The template node keeps only
`text`. `fieldProblems` (user-or-parts, response_format, the numbers) — reported by validate.ts rule 4b (Fable's glue). A
sound alone now needs 15 s to start (the contract's "45 s with a clip, 15 s otherwise").

### S3 — the four system workflows RAW (`builtins/*.ts` v3 + `builtins/scripts/**/*.js` → `scripts.generated.ts`, `builtins.ts`; builtins 243 · parity 379)
Every LLM call of a system workflow is one `llm` step whose fields are the request (Video: "Who is who" — ANALYZE_PROMPT,
the who-message's parts, 0.2, reasoning, the analysis schema — and "Body sizes" — the body prompt with the scales, 0.1,
reasoning, the size schema; Image: "Write the prompt" — the bfs_fullbody system text, the pictures after their `<imageN>`
tags, 0.4 / 8192 / seed 0; Carousel: "Read the photo" — the reading text + the photo at 1536, 0.4, the reading schema), and
every piece of logic around a call is a `script` step (10: the who-message, the check, the body message, the merge, the Wan
prompt with JOB / CHARACTER / PROP verbatim, the settings; the writer message, the final prompt; the reading, the slide
plan). The texts are imported from the old bars' code, the logic ported (each script tested against its original on real
data: the prompt = `compose()` on the 7 wan-golden cases, the settings on a 432-point grid, …); `builtinLimitProblems` pins
every text a script carries to the import. The parity golden proves the raw runs send today's LLM requests byte for byte
and today's model / GPU requests as RB2 pinned them; the pinned differences are in §4 NB. The input keys and defaults are
version 2's; only the old switch's words changed. `scripts/builtins-scripts-bundle.mts` (`npm run workflows:scripts`)
writes `scripts.generated.ts` and checks each script compiles to one function.

### SL — the system library (`store.ts`, `_lib/handlers.ts`, `[id]/route.ts`, `[id]/restore/route.ts`; workflows 330 · routes 197)
`hiddenSystemSlugs` / `hideSystemWorkflow(admin, userId, slug, definition, now?)` / `restoreSystemWorkflow`, `saveWorkflow`'s
`copyOf`, `SYSTEM_WORDS` (§4 NB). The marker design holds because the slug index is partial (`where archived_at is null`,
phase-ao line 47): a marker never collides with a live copy of the same slug. `getWorkflow` / `listWorkflows` /
`archiveWorkflow` / the update path never reach a marker; `saveWorkflow` refuses `created_by: "system"` (the marker's word).
The routes as in §4 NB; `PATCH builtin:<slug>` checks the definition like any save before the copy (the old 405 is gone).

### S4a — the editor + the run view RAW (`src/components/workflows/editor/**`, `src/components/runs/**`; `editor:ui-golden` 737 · `runs:ui-golden` 85)
The **Script node** on the board: its ports are read CLIENT-side from `with.ports` (`graph.ts readScriptPorts / scriptShape`,
held equal to the node's own `scriptShapeFor` on every port type and on all ten system scripts), so the canvas redraws the
moment the declaration changes; the inspector's card = a mono **Code** box (`.we-code`, Tab inserts two spaces, the
validator's syntax words under it) + **Inputs / Outputs** tables (a removed input drops its wire, a renamed output
re-points every reader); a script made by dragging a wire into empty space declares the matching port. The **LLM node**:
the model is the only selector; the card shows System · User (or "from step n · parts") · Response format (the whole
object) · Temperature (0.7 when unset) · Reasoning · Max tokens · Seed · the cost-on-the-row switch under Advanced; no
recipe, no renderer, no lock. Every LLM / script / template node leads with its own TITLE ("Who is who · Gemini 3.8
Flash", "Build the who-message"). **What went in / what came out**: one pure `runs/callView.ts` + `CallBlocks.tsx`
(request: model · temperature · format name, the system text, the user parts in order with file chips "image · name ·
KB"; response: the raw content, "finish · tokens · $"; a script: inputs → outputs as folded JSON) used by the editor's
inspector while a run is on the board and by the run view's item detail (a click on a step cell opens that step's folds).
System workflows are EDITABLE (no lock; the header "system · your first edit saves a copy of your own"); Run / Save as
preset on `builtin:<slug>` → the 201 copy → the route's note as a toast and `router.replace` to the copy. The run view's
cells read "<title> · <model>", the chip line folds consecutive LLM steps on one model ("Gemini 3.8 Flash × 2 → Wan 3.0 +
8 free"), the app cost line names the model, the settings line uses the switch's own label; old snapshots titled "LLM ·
<model>" still label. Board keys: a step whose key equals an input's (the Carousel's `plan`) is boarded as `$step:plan`
(`boardKeyOf`) — the validator could refuse such a key later (follow-up). The item detail reads a script's `inputs` from
the run view (`StepView.inputs`, Fable's glue) and only reaches the step rows for an older view.

### S4b — the library's System group, the Run sheet's switch, the words sweep (`client.ts`, `WorkflowsLibrary` / `libraryView` / `StepChips` / `WorkflowRow`, `src/components/run/**`, the old bars' WORDS; library-ui 179 · run-sheet 94 · feed 50 · history 39 · models:ui 102 · models:page 184 · media 50 · swap:ui 169 · carousel:ui 40 · cache 73)
`client.ts`: `LibraryCard.hidden`, `count.hiddenBuiltins`, `getLibrary({ hidden })`, `hideSystem(ref)`, `restoreSystem(ref)`,
`SaveAnswer` (`saved: "copy"`, `copiedFrom`, `note`). The library's group is **System**: "…" on a system row = Open · Export ·
**Hide** (a confirm "Hide Video · Wan 3.0? It leaves your library. Show system workflows brings it back — nothing is
deleted."; the toast is the route's note); the group's foot "Show system workflows · n hidden" lists the hidden ones
dimmed with **Restore** ("Video · Wan 3.0 is back"); chips = the model chips with consecutive LLM calls on one model folded
and one dimmed "+ 8 free" tail; a model step's own title wins when it agrees with the model. The Feed's "Run…" menu says
System and leaves hidden ones out. The **Run sheet**: the switch card (`LlmSwitchCard`) is titled by the gating input's
LABEL + the model ("Analyze the clip with Gemini · Gemini 3.8 Flash", "≈ $0.01 · app", "Two Gemini calls"); `isGatedLlmStep`
(an llm step whose `when` reads a boolean input drawn as a switch) replaced the recipe check; the header "Gemini 3.8 Flash
× 2 → Wan 3.0 + 8 free steps"; the cost line "+ Gemini 3.8 Flash ≈ $0.01 · app"; the notes' corner "read by Gemini"; the
LLM catalog loads on demand. **The sweep** (≈ 30 files, words only — the old bars behave exactly as before): the bars'
switch "Gemini analysis" (`GeminiToggle`, VideoBar's cost line, the blocker "Turn Gemini analysis on" and its check),
toasts ("Gemini analysis failed", "Gemini refused to write this prompt"), the Bulk monitors ("Gemini · n clips (app)"),
Costs ("Gemini this week", the rates row "Gemini"), `studioJobs` (`BUILTIN_LLM_WORD` gone: an LLM step = "<title> · <model>",
an old "LLM · …" title the model alone; old runs whose step still carries the removed name show the model alone through
one compatibility regex), the Lightbox's helpers row folds scripts ("Measure · Character · 6 scripts"). The grep gate:
`grep -rn "Prompt enhance" src/` = 0. The walk script gained the hide / restore shots and the raw editor locators.

### MF — the model node's start floor follows its files (2026-10-07, after Daniel's agent: "Ran out of time sending the files")
`src/lib/models/run.ts` wants 40 s of budget before EACH file it sends to the provider (+ a 30 s margin on the last), so
the engine's 45 s floor for a paid node fits a step with no file, not a Wan step with the clip and its pictures: started
inside `wait_for_run`'s 48 s it failed mid-upload (two runs of the agent's `wan-one-call`, 10:21 and 10:22; the first,
started by the tick, passed). `nodes/model.ts` now declares `minStartLeftMs = min(110 s, 45 s + 10 s × files)`
(`modelStartMinLeftMs` / `modelFileCount`: the own-storage URLs among the resolved fields, a list spread) — the tick's
120 s head share and the run route start such a step, the MCP's wait and the webhooks' remainders leave it for the tick
(≤ 1 min). `wait_for_run`'s answer already says so ("a step that is still running is picked up by the server every minute").

### FR — free steps are never displayed (2026-10-07, Daniel on the dev site; `opus5-changes/2026-10-07-workflows/fr/`)
"If it's free just don't display, if it costs display." The lightbox rail's run block (`railRunOf`) lists only steps that
cost (a failed free step keeps a row; a $0 app step prints "—"; tiny costs through `fmtUsdTiny`); the run view has no
"+8 ✓" cell and no free cards (a failed script keeps both, with its error), the rail line no "+ N free"; the Run sheet's
`freeLine` is gone end to end; the library's chips have no tail and a free-only workflow shows no chips and no price; the
board and the inspector print no "free" rate. The Feed tile's run badge is the plug glyph alone (`RunBadgeLink`; the
words in the tooltip). Goldens: feed 53 · runs:ui 94 · run-sheet 97 · library-ui 182 · editor:ui 742 · history 39 ·
models:ui 103 · media 50.

### S5 — the MCP + the docs (`src/lib/mcp/tools/workflows.ts`, the words in `act.ts` / `prompt.ts` / `manage.ts` / `wanJobBuild.ts`; `mcp:workflows-golden` 155; 71 tools)
The tools as in §4 ED "RAW". `get_workflow` on `builtin:video` answers the 63 KB definition whole (the prompt script's
28 KB included) + `calls` (2) + `scripts` (6) + `line` "Gemini 3.8 Flash × 2 → Wan 3.0 + 8 free steps" (Image "Write the
prompt · Gemini 3.8 Flash → Qwen 2.1 + 3 free steps", Carousel "Read the photo · Gemini 3.8 Flash → Nano Banana 2 × n + 3
free steps", Upscale "BytePlus Video Upscaler + 1 free step"). The model names come from the LLM catalog (`getLlmModel`).
The script kind's rules for the agent (`SCRIPT_RULES`) name exactly the sandbox's `SCRIPT_GLOBALS` (the golden compares
them). A script step's `inputs` come from the run view (`StepView.inputs`, Fable's glue after S5's §Glue; the MCP read the rows itself until then). The words
sweep: no "Prompt enhance" and no "built-in" left in `src/lib/mcp` ("the Gemini analysis", "system workflow"); the ref
prefix `builtin:` stays (an address, not a word). The golden runs the REAL system workflows and the real registry for the
RAW section (R, 26 checks; + 4 in B and C) and fakes for everything else; `mcp:notes-golden` pins 71 tools, `mcp:act-golden` the notes'
new sentence.

## As built — E1, engine reliability (2026-10-12, Hairline; `opus5-changes/2026-10-12-hairline/e1/`; `workflows:retry:golden` 43)
The automation agent's failures (docs/HAIRLINE_2026-10.md §5.5): half of a 54-item Image batch died in the prompt writer
with "Only 9 s were left for the model … the step starts again shortly" — and it never started again; ~1 in 7 Wan runs
died with "Ran out of time sending the files"; batches ran 2 at a time.
- **Why the deferred step never restarted** (the root cause): the llm node's too-little-time answer was a *transient
  failure*, and the runner retries a transient failure only when the step declares `retry` — no step of the four system
  workflows did, so `failRunningStep` wrote it **failed** and the item's run failed; nothing ever re-armed it (the
  lease, `claimed_until`, `next_wake_at` and the tick were fine — the step was simply terminal). Why it ran short at all:
  the runner admits an llm step at 15 s left (`instantStartMinLeftMs`) but the node needs 1.5 s (the runner's margin)
  + 5 s (its own) + 10 s (the shortest call) = 16.5 s, plus the time to prepare its pictures (the swap writer's PNGs);
  a batch parent hands each admitted item an even share of what the webhook / nudge had left, so items often got
  15–25 s. **Fix**: `NodeStartResult.deferred` — the llm node's "Only N s" answers it (nothing fetched or sent); the
  runner puts the step back to **pending at the attempt it had** (no claim, no backoff, no retry spent, never failed),
  stops the loop as for its own start floor, and the run stays due (its earlier due time kept — the tick serves oldest
  first, so it becomes the head with 120 s). A paid node that says `deferred` after making a row is not deferred (the
  made-row rule decides). The floors are unchanged (pinned; the worker, E5, relaxes them).
- **The Wan floor never counted the Wan step's files** (the "Ran out of time" ~1 in 7): `modelFileCount` (MF) read
  strings in a list, not the URLs inside `refers: [{ url, type }]` — the system Video's own shape — so its step kept the
  bare 45 s floor whatever it sent. It now counts a string at any depth ≤ 3 (a field, a list's entry, an entry's field).
- **One transient retry on the four system workflows' llm and paid steps**: `retry: { on: "transient", times: 1 }`
  (the Carousel's edits `on: ["declined", "transient"]` — `RetrySpecSchema.on` takes a list of the two; `times` counts
  every retry). The model node answers the run core's `RUN_WORDS.late` / `lateSubmit` ("Ran out of time …" — the row
  failed before the provider got anything) as **transient**; the runner retries a paid step under a transient retry only
  when every row of the attempt failed with **no `provider_job_id`** (`attemptUnsent`) — nothing billed; the next
  attempt makes its own row (`generationIdFor(step, attempt + 1)`, so no 409), the unsent row stays failed in History
  ($0: `rowSpendUsd` counts a failed row's `atlasUsd` as 0) and keeps the LLM's `analysisUsd` (the model node puts it on
  the first row only). A row the provider took, or one still pending, is never sent twice. A refusal / a decline under
  `on: "transient"` is not retried (unchanged). The definitions change by `retry` alone: with those fields taken out
  each hashes to its RAW pin again; `workflows:parity-golden` stays 379 (no request changed; its row compare sets
  `params.references` aside like `params.workflow`).
- **Concurrency default 8** (`WORKFLOW_LIMITS.defaultConcurrency`; max 8).
- **References on the row**: the `character` node's new `references` output (Subject 1's face / body / expressions
  `{assetId, url}`, the outfit `{id, name, url}`, the props `{url, label}`); the runner hands a PAID step's start
  `ctx.extraParams.references` = the ones whose URL is among the step's resolved fields (`referencesFor`) → the cores
  spread it into `params.references`. `buildWanJob` (MCP `generate_video`) builds the same. Multi-person jobs record
  Subject 1 only (the shape as briefed).
- **Batch items**: `createRun` `itemMeta` → the child's `params.label` / `params.itemKeys`; `runView`'s children carry
  `label` + `inputs` (the item's own values); `readChildLinks` / `readJobBriefs` feed the MCP's children map
  (docs/MCP.md "E1").

## As built — E5, the worker (2026-10-12, Hairline; `opus5-changes/2026-10-12-hairline/e5/`; `docs/WORKER.md`; `workflows:worker:golden` 69)
A run advances on **Trigger.dev** with no clock: the task `workflow-run` (`src/trigger/workflowRun.ts`), one per run row,
loops `tick.serviceRun` (the tick's per-run work — rows polled, missed settles, expired claims, `advanceRun`) with
`NO_CLOCK_MS` (15 min, so every floor passes and a multi-file send never runs out of time) and sleeps with `wait.until`
until `next_wake_at`. `src/lib/workflows/worker.ts` holds the switch, the wake and the loop; `stuck.ts` the net's query.
- **The switch** `WORKFLOWS_WORKER` = `tick` (default) | `trigger`; trigger mode needs `TRIGGER_SECRET_KEY` too (else tick).
  Inside the task the engine is always in trigger mode. In tick mode the engine is exactly as before (every golden's
  count unchanged; the walk runs on the tick).
- **The wake** `wakeRun(runId, userId, at?)` → `tasks.trigger` with `idempotencyKey` `<runId>:<minute>` (TTL 1 h),
  `concurrencyKey` userId, `delay` for a later time; never throws; "self" inside the run's own task. Called by the run
  route on create (which then answers without its inline advance), the settle hook (instead of its inline advance),
  `advanceRun` at its release (a live run with a `next_wake_at`), `pokeRun`, a batch parent's admission (each child
  flipped queued → running and woken: every item in its own task; a failed wake → that child inline), and the tick's net.
  A failed wake always falls back to today's inline path.
- **Ownership**: the task writes `params.worker = "trigger"` + `params.workerTask` (its id); the newest task owns the
  run and an older one exits on its next pass — one loop per run however many wakes. `createRun` stamps
  `params.worker = "trigger"` in trigger mode; `RunView.worker` / `get_run`'s `worker` say `trigger` | `tick`.
- **Stuck runs**: a live run (queued / running) past its `next_wake_at` by more than **10 min** with no live lease has
  no live task (a live task either holds the lease or sleeps until a wake still ahead) — its trigger failed, the queue
  held it, it died past its retries, hit its 6 h cap, or slept past a wake an outside write moved earlier.
  `stuckRuns(admin, { now, userId?, runId? })` lists them oldest-due first; in trigger mode the minute tick
  (`advanceDueRuns`) wakes exactly these again and advances nothing itself — a run whose wake fails is served inline as
  in tick mode (the tick stays the net). In tick mode the tick serves the due runs as before.
- **The floors** stay as they are (they compare against the budget given; no floor assumes a wall clock — the run cores
  take the node's `ctx.deadlineMs`, `now + 280 s` only when called with none).
- **Observability**: one log line per advance on Trigger.dev (`runId`, started / settled, status, the running steps,
  the budget used, the next wake), tagged `run_<id>`; `lease_by` / `claimed_by` = `worker`.
- **The sweep's other net** (both modes): `advanceDueRuns` with no `userId` / `runId` (the minute tick, the 04:00 cron)
  first gives E2's trending copy jobs (`src/lib/trending/copyJobs.ts advanceDueCopyJobs`) up to 60 s (a quarter of the
  budget at most).
- **Deploy** (Fable): the engine reaches ffmpeg (the llm node's frames, measure, the settle's poster) and sharp —
  `trigger.config.ts` needs `external: ["sharp"]` + the `ffmpeg()` extension and `FFMPEG_BIN` on Trigger.dev; the env
  list is in `docs/WORKER.md`.
- **References** (for E2, the picker rule per use): `referencesFor` carries a picture's `for_use` / `rule` (`model` |
  `kind` | `default` | `picked`) from the character node's `references` output when the node gives them
  (`JobReferencePicture`); absent ones are left out.

## Spend caps (H2, 2026-10-24) → RETIRED 2026-10-30 (PK1 — `docs/PROVIDER_KEYS.md`)
**Retired with the app's keys.** Since PK1 every paid step runs on the user's own key (the model node on Atlas Cloud, the
llm node on OpenRouter, the gpu node on RunPod — each 428 without it; the run route and `run_workflow` / `run_preset`
answer 428 / `no_*_key` before any row when a provider the run bills has no key), so the app spends nothing and has no
cap left to keep. Gone: `src/lib/appSpend.ts` and its hooks (the runner's claim, the run route's 402, the MCP's app-budget
refusal, `write_video_prompt`'s app claim), `estimateAppWorstUsd`, `NodeEstimate.worstUsd`, `worstLlmUsd` /
`LLM_ASSUMED_MAX_TOKENS`, `npm run spendcap:golden` (its "every model runs" and `max_tokens` checks moved to
`workflows:catalog-golden` F). Kept, unused: `profiles.app_daily_cap_usd` and every phase-aw / phase-bo SQL object (no
migration; nothing dropped). The token's own caps (`daily_usd_cap`, `max_in_flight` — `src/lib/mcp/guard.ts`) stay.
What H2 was, for the record:

Security audit S1, scaling P8: **one per-user daily cap on what the APP's keys spend** (the LLM calls, the GPU worker, the prompt writer) — session runs and MCP runs alike. The user's
own key (Atlas: Wan, models, upscales) is not capped here. Migration `supabase/phase-bo-app-spend-cap.sql`.
- **Every model of the catalog runs.** H2 first allowed only `llm-curated.json` (+ Seedance's four Gemini pins) in runs
  and lowered `max_tokens` to 32,000; Daniel removed both on 2026-10-25 ("any model can be run") before they shipped.
  `max_tokens` is 1–200,000 as before; absent, the request still sends none (the parity bytes).
- **The worst case** — `NodeEstimate.worstUsd`: the llm node prices the completion at `max_tokens`, else at 32,000
  (`LLM_ASSUMED_MAX_TOKENS`; the shown estimate keeps its 1,024); a model given as a reference → the priciest curated
  model at the run's creation (the step's own claim at its start prices the model it resolved to). The GPU node: its
  estimate. `estimate.ts estimateAppWorstUsd` = a run's app-paid steps at their worst case (an unknown map count ×
  50); `estimateRun`'s answer is unchanged.
- **The cap** — `profiles.app_daily_cap_usd`, default **$25** per UTC day (raised by hand; before the migration the
  default applies). Spent today = the user's generations rows created today, app part only (`appRowUsd`: a swap's GPU +
  its writer's `promptMeta.usd`; any other row's `analysisUsd` + GPU seconds; a workflow-made row's writer / analysis
  money left out — its llm step counts it) + the workflow steps finished today without a row (`usd` + an llm step's
  `outputs.usd`: **usdOnRow only moves where the cost is shown, the cap counts it either way**) + the claims settled
  today. Open = the claims of starts in progress (10 min TTL).
- **Enforced** (`src/lib/appSpend.ts`): (1) a run is made (the run route after the dry run, `run_workflow` / `run_preset`
  before the token's guard): its worst case must fit in what is left → else 402 / a refusal, nothing run; fails open
  when the budget is unreadable. (2) Every app-paid step START (runner.ts — llm, gpu) claims its worst case on its
  resolved inputs: refused → the step fails with the words (never retried; `onError: skip` skips it); refused only
  because other starts' claims are open, or the budget unreadable → deferred (back to pending, as E1's "too little
  time"); after the start's writes the claim is released (the row carries the real cost). (3) `write_video_prompt`
  claims $0.01 and settles it at the call's real cost.
- **The words**: what was asked, what is left today, the cap, and the reset — "This LLM step needs up to $0.12 of the
  app's LLM and GPU budget, and $0.05 is left today: the budget is $25.00 a day and $24.95 is spent or committed since
  00:00 UTC. It resets at 00:00 UTC (in 3 h 12 min). Nothing was sent." (a run: "Nothing was run — run fewer items, or
  after the reset.").
- **Atomic** once `phase-bo` is applied (`claim_app_spend`: a per-user lock, the same sums in SQL — `app_row_usd`
  mirrors `appRowUsd`); before it, a best-effort read and no claims. The token caps (`daily_usd_cap`, `max_in_flight`)
  are unchanged, above this one.

## In the Feed — a run from the moment it is queued (FQ1, 2026-10-25; `opus5-changes/2026-10-25-feed-queued/`)
A run's `generations` row appears only when its model (or gpu) step starts, so the Feed draws a **queued card** for every
open run (queued · running · paused) about a character that has no row in the Feed yet — a batch: one per child item, in
its batch's group. `GET /api/workflows/runs?open=1[&ids=…]` (`src/lib/workflows/openRuns.ts`, through `listRunsRoute`)
answers those runs in words: each definition compacted once per root run into its steps' labels (`runs/runModel.ts`
stepLabel — "Who is who · Gemini 3.8 Flash"; a generic model title gets its model's short name), the paid / failed steps'
states, the run's own input picture on our storage, `prepare` (the Studio's Prepare note). The card's line is `Queued`,
then the paid step that runs (a free step is never named), `Waiting for your review` when paused; no price. The row lands
→ the real card takes the card's React key (`run:{runId}[:{itemIndex}]`). Failed → the card leaves + one toast `Run
failed · {step}` · Open (→ `/history/<run>`; one per batch); cancelled → it leaves silently; a paused Studio Prepare leaves.
Realtime on `workflow_runs` + `workflow_steps` + a 12 s poll while one is open (`feed/useQueuedRuns.ts`). `list_feed`
is unchanged (a queued run is not an output). Details: docs/HAIRLINE_2026-10.md §9.
