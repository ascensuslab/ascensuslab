# Models — any model for the agent, zero code per model (contract, 2026-10-06)

Daniel, 2026-10-06: "I want my agent, through the MCP, to have full access to every tool that's available … just what
we're interested in — AI influencers and content like that, e-commerce later … not in Bulk … Studio and Bulk are
for manual use; anything else goes to the agent through the MCP … maybe a very simple playground … very agentic
friendly." And: **the provider is never named in the product** — we are Realstagram; it just enables us. No
provider name in page names, labels, prices ("on your key"), tool names, tool descriptions, or the rows' own data.
The internal transport keeps its names as code (`src/lib/atlas.ts`, `atlasKeyStore`, `params.atlasUsd`, `endpoint
"atlas"`). The plan this was built from: `~/.claude/plans/ok-good-very-good-quiet-journal.md` (Fable's).

## 1. The idea
A model = a catalog record + its input schema. The provider publishes both: a public catalog (531 models; 413
non-LLM) and a public pricing list (every model's exact **name**, its billing category and its **price tiers keyed
to the input values that select them**), and per model an OpenAPI schema (inputs with types, enums, defaults, UI
hints, required), an example and a readme. So the generic path is data: a committed **snapshot** (catalog + pricing
merged by id), a **curated list** (`src/lib/models/curated.json` — ≈ 69 ids for the influencer vertical (67 + the two Wan 2.7 editors, E3); `all` shows
the rest; developer variants are curated instead of their pricier siblings), one **run core** and one **settle
branch** for any model, three MCP tools, and one page whose form is generated from the schema.

## 2. The contract — `src/lib/models/types.ts` (read it; this section is the summary)
`RUN_MODE = "model"` (the row's `mode`) · `CatalogEntry` (id, **name** = the pricing page's name, kind video|image|
audio, task, family, vendor, tags, developer, `price { category, label, lowestText, discount, rows: PriceRow[] }`,
schema/example/readme/cover URLs, `curated?`) · `PriceRow { label, unit, usd, officialUsd, discountText, estimated,
quoteDefaults }` · `FieldSpec` (the normalised input: kind text|textarea|integer|number|boolean|select|slider|upload|
uploads|json, required, default, options, min/max/step, accept, min/maxItems, itemObject, hidden, forced) ·
`CatalogModel` (entry + endpoint, resultPath, fields, exampleInputs, unsupported?) · `ModelEstimate { usd, row, unit,
units, estimated, text }` · **`RunParams`** = `params.run` on the row (model, name, kind, task, endpoint, resultPath,
`inputs` = OUR storage URLs, `sent` = the body as the provider got it, estimate, note, characterId, vertical,
`outputs[{ url, contentType, bytes, nsfw }]`) · `readRunParams()` / `isModelRunRow()` · `EXT_BY_TYPE` · the API
answer types.

## 3. The pieces (one slice each; "As built" below says what landed)
### A — catalog · schema · validate · estimate (`src/lib/models/{catalog,schema,validate}.ts`, `catalog.snapshot.json`)
- `scripts/models-catalog-sync.mts` (`npm run models:sync`): `GET https://api.atlascloud.ai/api/v1/models` +
  `GET https://api.atlascloud.ai/api/v1/pricing/models` (both public; send `ATLAS_UA`), keep non-Text, merge by id
  (name/billing/tiers from pricing; schema/example/readme/categories from the catalog), write the snapshot
  `{ syncedAt, models[] }`, save the curated models' schemas under `scripts/fixtures/models/schemas/`, print the
  drift report (ids in one list only, renamed models, curated ids gone, price changes, new/removed inputs, unknown
  `x-ui-component`s).
  **Automatic since MS1 (2026-11-29, `.github/workflows/models-sync.yml`)**: the Action runs this sync daily at 05:23 UTC
  (and on `workflow_dispatch`). Only when a model's record changed (`syncedAt` alone does not count) or a curated schema /
  example fixture changed does it run the gates (tsc, models / models:page / models:run / mcp:models / quote / search /
  brand / blueprints / workflows:catalog / workflows:nodes goldens, wan:golden); green → a bot commit on `main`
  ("models · catalog sync <date>: +N new, −M removed[, K updated]") and it dispatches `deploy.yml` (a `GITHUB_TOKEN` push
  starts no workflow); red → nothing committed, the run fails (mail to the owners) with the drift report. The snapshot is
  bundled at build, so a new model is live once that deploy is green. `models:page-golden` pins its counts on a FROZEN copy
  (`scripts/fixtures/models/page-golden.snapshot.json`, the 2026-11-27 snapshot, 507 models), not the live one; the live
  one is `models:golden`'s (the drift gate, its shape, the counts read from it). `docs/changes/2026-11-29-models-auto-sync.md`.
- `listCatalog({ all?, vertical?, kind?, query? })` → curated by default, in curated order · `getCatalogEntry(id)` ·
  `getModel(id)` (entry + schema normalised + example inputs; schema/example/readme fetched lazily, 10 s timeout,
  24 h in-process cache) · `getModelReadme(id)` (≤ 2,000 chars).
- `normalizeSchema(entry, json)` → `{ endpoint, resultPath, fields }` — the rules: `model` hidden/forced; `disabled`
  dropped; `enable_base64_output` / `enable_sync_mode` hidden, forced false; `anyOf [T, null]` → T nullable; the
  schema's `x-ui-component` wins (switch → boolean · image|audio|video → upload with that accept · uploaders →
  uploads · uploader → upload · accept from `x-accept`); enum → select (labels `x-enum-labels` / `x-enum-options`);
  numbers with min+max → slider; arrays of strings → uploads when the name/description says image|video|audio|
  refer|url|file, else json; arrays of objects with a `url` property → uploads + `itemObject`; strings named
  `…image|video|audio|file|url(s)` / `…_url` or described with "URL" → upload (accept from the words video|clip /
  audio|voice, else image); prompt|text or a long description → textarea; order = `x-order-properties`, the rest
  alphabetical. A third result path or an unknown endpoint → `unsupported`, listed, never run.
- `validateInputs(model, inputs, { userId })` → `{ ok, body, uploads }` or `{ ok: false, errors[] }` — every error,
  nothing partial: unknown key (hidden ones too), missing required, type, enum, min/max, min/maxItems, nullable;
  **every upload must be a file on OUR storage in the caller's folder (`ownStoragePathError`) or a `data:` URI
  (≤ 3 MB each, ≤ 3 MB in all)** — the words: "must be one of your own files on our storage (presign_upload) or a
  data: URI". `body` = forced + given values in FieldSpec order, `model` first; the run core appends `webhook_url`.
- `estimateUsd(model, body)`: the tier whose `quoteDefaults` best match the body (every key in the row equal,
  strings case-insensitive — "1080P" = "1080p"; most matched keys wins; none → the lowest row); `usd × units` with
  units by category: output_duration / video_token_postpaid → the body's `duration` (else the row's, else the
  field's default, `-1` → the largest enum) · input_media_duration → the input clip's seconds (measured) ·
  image_count / composite per image → `num_images ?? n ?? 1` · fixed_request · /generation · /request · /task → 1 ·
  character → ⌈chars/1000⌉ · pixel → the output's megapixels · image_token / text_token / unknown → the lowest row,
  `estimated`. `text` = the page's phrasing ("1080P · Sound disabled · $0.0952 /s × 5 s ≈ $0.48").
- Routes `GET /api/models` (the list; query `all`, `vertical`, `kind`, `q`) · `GET /api/models/info?model=`.
- Golden `scripts/models-golden.mts` (`models:golden`): the normaliser on five fixtures (Wan 3.0 reference-to-video,
  Kling i2v with `/result`, Nano Banana 2 edit-developer, MiniMax speech, omni-human), every refusal, the body key
  order vs `scripts/fixtures/models/bodies/*.json`, the estimate on each billing category, the curation (every
  curated id is in the snapshot — the drift gate).

### B — run core + settle (`src/lib/models/run.ts`, `src/lib/atlas.ts`, `src/lib/wanSettle.ts`, `src/lib/r2.ts`, the webhook)
- `startModelRun(admin, userId, { model, inputs, note?, characterId?, characterIds?, analysisUsd?, id?, deadlineMs?,
  extraParams })`, the `upscaleStart` order, refusals before any write: `getModel` (404) → `validateInputs` (400 +
  errors) → the character (one of the user's, else 400) → `estimateUsd` → the active key (428 `no_atlas_key`) →
  `data:` inputs stored on our R2 as `<r2_prefix>/input_<i>.<ext>` → **the row** (`status pending`, `endpoint
  "atlas"`, `mode "model"`, `model` = the id, `prompt` = "[kind] name · <character> · the prompt's first 80 chars",
  `r2_prefix` = `characters/{user}/{character}/<videos|images|audio>/{id}` when a character is named, else
  `generations/{user}/{id}`, the **`character_id` column when a character is named**, `atlas_key_id`, `params = {
  ...extraParams, run (+ run.characterName), atlasUsd, atlasKey, creditCost: 0, analysisUsd?, characterIds? }`) →
  the inputs uploaded to the provider like Wan's (`uploadMedia`, ≤ 12 files; `RUN_INPUTS_DIRECT = false` flips to
  direct URLs) → `postGenerate(key, endpoint, body + webhook_url)` (`generateAudio` added) → the stamp
  `atlas:<id>` + processing + `params.run.sent` (one update; retry once; the "submitted but not recorded" rule) ·
  401/403 → "the key was refused" · a failure after the insert → the row failed + 502.
- **RB1 (2026-10-07 — Daniel: "in the end I want the workflows to be raw"; a workflow's raw `model` step writes this
  row, so it carries what a Wan row carries):** a named character (verified the user's own) sets the `character_id`
  column (until then only `params.run.characterId`) and `params.run.characterName` (a snapshot — History has no
  character list), and the row lives in the character's folder as the bar's rows do (`characterPrefix` +
  `videos/` · `images/` · `audio/`; the settle mirrors under `r2_prefix`); `characterIds` → `params.characterIds` (every
  person's, the user's own only, Subject 1 = the character — "Videos with X" as any subject); `analysisUsd` (else
  `extraParams.analysisUsd`) → `params.analysisUsd` when 0 < x < 5 — the app-paid LLM step that wrote the prompt (a
  `usdOnRow` llm step, so it is counted once: Costs' "Prompt enhance", the week chip, the daily cap). `mode` stays
  `"model"`; readers decide by `params.run.kind` (the feed shows a video / image run, a character's or not since 2026-11-29;
  a sound never). Log: `opus5-changes/2026-10-07-workflows/rb1/`.
- `getPrediction(key, id, resultPath)` → done carries every output (`urls[]`, `nsfwEach[]`); the three bespoke
  callers unchanged.
- The settle: `isWanRow` also true for `readRunParams`; polls on the row's `resultPath`; `done` mirrors **every**
  output to `<r2_prefix>/output_<i>.<ext>` (content type → `EXT_BY_TYPE`, octet-stream → the URL's extension →
  the kind's default), posters for mp4/webm, a failed mirror keeps the row in flight, the terminal write
  `{ completed, image_urls: [all], params + run.outputs }` through `ownWrite`; `MODEL_RUN_TIMEOUT_MS = 90 min`
  (the bespoke models keep 45). The webhook passes every output.
- Route `POST /api/models/run { model, inputs, note?, characterId?, id? }` (`maxDuration 300`).
- Golden `scripts/models-run-golden.mts` (`models:run-golden`).

### C — MCP (`src/lib/mcp/tools/models.ts`, +1 line in `server.ts`; docs/MCP.md "Models")
`list_models { vertical?, kind?, all?, query? }` (curated by default; `prices_as_of`) · `model_info { model }` (the
inputs, the example, the readme, the price tiers, the estimate rule, how to send files = `presign_upload`) ·
`run_model { model, inputs, note?, character_id?, dry_run?, allow_repeat? }` (validate → estimate → dry_run answers
the exact body and uploads, nothing sent → the active key → the duplicate claim → the same guard as every paid
tool → `startModelRun` with `params.via`). Results through `get_job` / `wait_for_job` / `list_jobs { mode: "model" }`
— `output_urls` holds every output. `jobView` gains `run { model, name, task, inputs, note, estimate, outputs }`.
Golden `scripts/mcp-models-golden.mts` (`mcp:models-golden`).

### D — data touches now (History · Costs · the feed), the page after the designer's handoff
`useSpend.isWanRow` / `isVideoRow` know model runs; `useHistoryData`'s video/images filters include
`params->run->>kind`; `GenerationsScope` titles a run "<name> · <kind>", lists its inputs, shows an audio output
with `<audio controls>`; `ContentCosts` kind cell "model · <kind>"; `jobs.ts` `rowToJob` sets `kind` from
`params.run.kind`; `studioJobs.ts` excludes model runs from the Studio gallery. The **Models page** (`/models`:
picker · schema-driven form · run column · results) is designed first by Daniel with the designer
(`design/loop/agentic/AGENTIC_BRIEF.md`) and built from the handoff.

### E — the provider's name leaves the product
Every user- and agent-facing string: "on your Atlas key" → "on your key"; Costs' section title and the Keys box
("API keys", "Get a key" — the link target is the one place the provider's URL remains); `AtlasKeyPanel` copy; the
428's words; the MCP key tools renamed `list_keys` / `key_balance` / `add_key` / `rename_key` / `activate_key` /
`remove_key` (docs/MCP.md updated), every tool description and refusal text, the Agent page's copy. Gate: a grep of
the components, the (app) pages and the MCP tool files for the provider's name finds only imports, internal
identifiers and the key link.
**PK1 (2026-10-30 — `docs/PROVIDER_KEYS.md`, Daniel's decision 1 "names quiet"):** with a key per provider the names come
back where the user needs them — Settings › Keys' sections (Atlas Cloud · OpenRouter · RunPod; Costs › Keys until ST1), the key dialog's title, the
no-key words ("No OpenRouter key on this account — add one in Settings › Keys.", the run route's 428 `missing`, the MCP's
`no_openrouter_key:` / `no_runpod_key:`) and Costs' per-provider split. The media key's MCP code stays `no_key`, the MCP key
tools' `provider` argument never names it (absent = the media key), and the engine's other words keep the scrub.
**PV1 (2026-10-30 — "Providers (PV1)" below; Daniel: "it needs to show if it's from OpenRouter or from Atlas … trackable and
visible if I want to, not necessarily always visible"):** the rule is now **named as data, the prose stays clean**. Every
catalog row carries `provider` (`src/lib/providers.ts` — `CatalogEntry.provider: "atlas"`, set at load), every adaptive node's
shape its `model.provider`, a Playground run its `params.provider`. The names appear in: the Playground's quiet badge
(`.pg-prov` beside the price, "Served by OpenRouter" on hover) and its Provider filter, a model page's crumb chip, a run's
details (History's step: "Gemini 3.8 Flash · OpenRouter", "Provider · Atlas Cloud"), the History lightbox's "Provider" row,
the key words ("on your Atlas Cloud key", "No Atlas Cloud key saved · add one in Settings › Keys", Costs' "Left on your Atlas
Cloud key"), and the MCP's `provider` field / `list_models` enum. They do NOT appear on Feed cards, editor node headers,
the step list's kinds, the catalog's own texts (names, descriptions, readmes — `scrubProvider` stays) nor the engine's and
the agent's words (`clean` / `noProvider` stay — a node's estimate says "· your Atlas Cloud key", the routes answer "· your
key"). `agentModelId` / `ownModelPrefix` stay: the brand's prefix is the agent-facing id of the provider's own models, not a
disguise (docs/BRAND.md).
**WL1 (2026-11-04 — `docs/changes/2026-11-04-wan-prime-label-wl1.md`):** the Video workflow's model is named **Wan 3.0 Prime** wherever the product or the agent names it (the Studio, the Feed, History, the Trending panel, the key words, the MCP tool texts) — the model it has run since 2026-10-07 (`alibaba/wan-3.0-prime/reference-to-video`, unchanged); the catalog's "Wan 3.0" is the Standard model (`alibaba/wan-3.0/…`).

## 4. Gates
tsc 0 · lint 0 · `wan:golden` 7/7 byte for byte · every existing golden green · `models:golden`, `models:run-golden`,
`mcp:models-golden` green · build clean with `/api/models/run` traced · the MCP walk on :3005 (`list_models`,
`model_info`, `run_model dry_run` writes nothing) · Daniel's paid gate: one ≈ $0.003 image run and one short video
run through the MCP — Fable checks the row, R2, the poster, History, Costs, the week spend.

## 5. As built
**Fable's summary (2026-10-07):** seven slices on disjoint files (`opus5-changes/2026-10-07-models/`: `a-catalog`, `b-run`,
`c-mcp`, `d-data`, `e-no-provider-name`, then — from the designer's handoff `design/handoff-agentic-2026-10-06/` (chosen 1a,
phone 1c) — `f-page` and `g-sent-notes`), every departure reviewed and recorded in the sections below. Fable's glue: the
contract (`types.ts` incl. `advanced` / `maxLength` / `curated.example`, `curated.json`, the scripts, the tracing, this doc),
the normaliser's two flags, the scrub's double article, the key-check words in `atlas.ts`, the manage golden's expectations,
the four docs that quoted the old row words, Costs' Reuse for a run → the Models page, and three walks:
`design/showcase/mcp-models-walk.mjs` (free: a $0-cap token; dry runs only), `design/showcase/models-walk.mjs` (the page,
read-only: Run never clicked, every write route 418), `instant-walk.mjs` (every page: no `<video>` at rest). **Gates
(2026-10-07):** tsc 0 · lint 0 · all 25 goldens green — wan 7/7 byte for byte · swap 2/2 · swap:prompt 5/5 · swap:ui 169 ·
swap:bulk 77 · upscale 108 · upscale:bulk 112 · carousel 185 · carousel:bulk 108 · carousel:ui 40 · mcp 127 · mcp:read 213 ·
mcp:act 90 · mcp:manage 204 · mcp:carousel 98 · **mcp:models 104 · mcp:notes 48 · models 149 · models:run 107 · models:ui 75 ·
models:page 184 · history:ui 32** · poster 98 · media:ui 46 · cache 71 · `npm run build` exit 0, no warnings block (`/models`,
`/api/models`, `/api/models/{info,estimate,run}`, `/api/history/{sent,note}` in the manifest) · **the MCP walk 23/23** (54 tools;
no title / description / answer names the provider; `list_models` default = the curated 67, `all` = 413; `model_info` Wan 3.0
reference-to-video 10 inputs in schema order + 9 tiers; `run_model` bad inputs → every error at once and nothing written; dry
run = the exact body + estimate; a real run on the $0 token refused with nothing written) · **the Models page walk 23/23, 0
console errors** (the dock item between Batch monitor and Trending; the picker 67 → 413 with Show all, search; the Wan form's
10 fields in order; "Fill in Prompt" → the estimate "1080P · $0.252 / s × 5 s · on your key" → the cost follows the duration;
Try the example / Reset; no page scroll; no `<video>` at rest; phone: the model button + Run pinned). **The paid gate — DONE 2026-10-07 (Daniel: "can you just do those runs through mcp here?"):** `c65e044` live; three runs on
Daniel's real account through the live MCP with a $1-cap token (minted, revoked): `openai/gpt-image-2-developer/text-to-image`
($0.029, 1122×1402 PNG), `bytedance/seedream-v4.7/text-to-image` ($0.03 — the schema sends it to `generateVideo` + `/result`, and
it works: a JPEG), `minimax/h3-developer/text-to-video` ($0.48 — the pricing page's $0.12/s × 4 s; LTX 2.5 pro would have been
$0.79 for 6 s so it was swapped). All three `completed` in 33–37 s, `settledBy reconcile` (the agent's `wait_for_job` reconciles
each call and won the race with the webhook), `params.run.{inputs, sent, outputs, estimate, note}` + `atlasUsd` = the estimate +
`via` the token's name, the outputs on R2 with the immutable header (`output_0.png` 1.8 MB · `output_0.jpg` 1.3 MB · `output_0.mp4`
839 KB + its `.poster.jpg` 50 KB), the dry runs' estimates equal to the stamped costs. Lesson: the catalog's `base_price` is NOT
the price (H3 developer says $0.015 there) — the pricing endpoint's tiers are, which is what the snapshot uses. Keys stored before 2026-10-06 keep
the name "Atlas key" until renamed (a one-line UPDATE on Daniel's word). Parked by Daniel: the Review pages and Lessons (reviews
happen per run; the agent builds each locally; a verdict changes nothing in the app) — the "sent" mark + job notes cover the
posting hand-off instead.

**Prices vs. the provider's ledger (checked 2026-10-07 with `GET /public/v1/model-costs?group_by[]=model` on the active key):** GPT
Image 2 developer $0.028840 charged vs. $0.02884 estimated — exact; Seedream 4.7 $0.030000 vs. $0.03 — exact; **MiniMax H3
developer $0.096000 charged for 4 s ($0.024/s) vs. $0.48 estimated** — our estimate is the pricing page's own tier ("Prompt
Expansion disabled · $0.12 /s", official $0.40 at −70 %); the provider billed five times less than its page says. So: the
estimates are the published prices, exact where the page is exact; the charge can be lower. **Follow-up (not built):** a true-up
from the ledger — `/public/v1/model-costs` + `/model-usage` per model per UTC day on each key (the endpoints the MCP walk now
knows), stamped as `params.chargedUsd` when a model ran once that day, else spread by units; Costs then shows "charged" beside
"estimated". The provider's ledger lags (`covered_until`, `partial: true` for the current day).


### As built — A (catalog), 2026-10-06
`npm run models:golden` (147 checks, offline: `fetch` blocked, everything read from the saved fixtures and the
snapshot) is the gate; `npm run models:sync` re-reads the provider (free, read-only) and prints the drift report.
- **Snapshot** (`src/lib/models/catalog.snapshot.json`, 0.6 MB, one model per line): 413 non-Text models merged by
  id — name / vendor / billing / tiers from the pricing list, the rest from the catalog; `task` = categories[0]
  lower-cased, "tools" for the TOOLS tag / IMAGE-TOOLS category, a task-like tag when a model has no category (29
  do: REFERENCE-TO-VIDEO, IMAGE_TO_VIDEO …); a row without a price ("Calculated from inputs", 16 rows) is
  `usd 0, estimated`. **The provider's name is kept out of the data** (Daniel: "never named in the product"):
  "AtlasCloud Image / Video Upscaler" → "Image / Video Upscaler", its own vendor slug → "" (30 models); field
  descriptions, string defaults (MiniMax Speech's "Welcome to Atlas Cloud …" is dropped), example strings and
  readmes say "the service" (`scrubProvider`, schema.ts:76-91 — URLs and grok's "Atlas —" voice label untouched).
  Ids keep it (`atlascloud/image-upscaler` — the body's `model`); so do the schema / example / readme / cover URLs
  the entries carry (see open items).
- **Sync** (`scripts/models-catalog-sync.mts`): both lists (20 s, ATLAS_UA; either missing → exit 1, nothing
  written), the merge, every non-Text schema read and normalised (8 at a time, ≈ 18 s), the 67 curated schemas +
  examples saved under `scripts/fixtures/models/{schemas,examples}/<slug>.json`, the report; `--dry` writes nothing;
  exit 1 when a curated id is gone.
- **Normaliser** (`src/lib/models/schema.ts:351` `normalizeSchema`, the rules in its header) — the contract's rules,
  plus: `model` is always added first (GPT Image 2 developer's schema has none); the sync / base64 switches are
  forced false even when `disabled` (the carousel body's precedent); `x-ui-component input` is never an upload
  (Wan's `link` says "URL"); `image-upload` / `video-upload` / `file-upload` are known aliases; a slider with an enum
  keeps it as `options` (Seedance's duration −1, 4…30); arrays of enum strings → json (grok's `voice_ids`); the
  accept reads the NAME before the description (Seedance's `image` is described "the video starts from this image")
  and several kinds in the words → `any` (Wan's `refers`); `x-hidden` is NOT hidden (Flux's `size` — the agent gets
  full access, nothing forces a value); `prediction{id}` (one schema's typo) reads as /prediction.
- **Validate** (`src/lib/models/validate.ts:85` `validateInputs`): as the contract, every error at once; a REQUIRED
  input left out that has a schema default is sent with it (H3 requires resolution + duration, both with defaults);
  a required text that is blank is refused; a file whose kind is plainly another (the data: URI's type, or the URL's
  extension) is refused; `uploads` lists every file value. It imports `ownStoragePathError` from upscaleStart.ts,
  so validate.ts is server-only (the estimate is pure).
- **Estimate** (`validate.ts:325` `estimateUsd`): **changed** — only the quote keys whose values DIFFER between a
  model's rows select a tier (the rest are the page's quoting placeholders: duration 5, prompt "", []); an array
  matches by emptiness (video_clips [] / ["item"]), "images.#" by count, a key with no value is neutral; a tie goes
  to the page's order, estimated when the tied rows price differently. **Changed** — the duration is the body's,
  else the FIELD's default, else the row's quote (the contract had the row's first: H3 runs 8 s by default while its
  rows quote 5). Units follow the row's unit within the category (/s, /pic, /1K chars, /MP, per item); the
  upscaler's "/minute" row whose label says per second counts seconds; image_token tiers are still matched (keyed by
  quality × size) but always estimated. Every billing category is in the golden.
- **Catalog** (`src/lib/models/catalog.ts`): `listCatalog` (:50), `getCatalogEntry`, `snapshotSyncedAt`,
  `getModel` (:110 — schema + example fetched in parallel, 10 s, cached 24 h; a fetch failure → the saved fixture,
  cached 5 min only; neither → null + one log line), `getModelReadme` (:141, ≤ 2,000 chars cut on a line end, null
  cached 5 min), `isCatalogKind`, `clearModelCache` (tests). curated.json is overlaid at load (a curation edit
  needs no sync). The example's inputs are kept to the visible fields (so an example validates but for its sample
  URLs).
- **Routes**: `GET /api/models` (`?all=1&vertical=&kind=video|image|audio|tools&q=` → ModelListAnswer; 400 an
  unknown kind) · `GET /api/models/info?model=` (→ ModelInfoAnswer; 404 not in the catalog, 502 its schema could not
  be read). Both `requireUser`, `Cache-Control: no-store`.
- **First drift report** (2026-10-06T14:20:45Z): catalog 531 (118 Text skipped) · pricing 485 · snapshot 413 (239
  video · 158 image · 16 audio · 26 developer · 7 tools) · in one list only 0 / 0 · names differing 0 · provider
  name scrubbed 2 names + 30 vendor slugs · curated missing 0 of 67 · price changes — (first sync; a dry re-run: 0)
  · curated input drift 0 · unknown x-ui-component 5 (keyframe-list, loras, `select width*height` ×3, select-filter,
  voice-select — all fall back to the type rules) · unsupported 5 (atlascloud/infinitetalk: no endpoint in its
  schema; relight, shot-reframe, video-analysis, video-extend: schema 404) · endpoint ≠ kind 20 (kept — the
  schema's word: Flux 3 / LTX 2.3 video models submit to generateImage; Seedream 4.5 / 4.7 / 5.0-lite image models
  to generateVideo + /result — **curated: Seedream 4.7 edit + text-to-image**) · schemas read 409 of 413.
- **Decided** (Fable's decision, 2026-10-06): (1) the entry keeps its four URLs (the page uses coverUrl); C's
  `model_info` / `list_models` answers leave out the three server-only ones (schemaUrl, exampleUrl, readmeUrl); the
  `atlascloud/…` ids stay (the provider's identifiers — the product shows `name`). (2) The 20 endpoint ≠ kind models
  keep the schema's endpoint; Seedream 4.7 text-to-image goes into Daniel's paid gate to prove the mismatch case.
  (3) Composite add-on rows (Gemini Omni's base request charge, Seedream 5's per extra input image, Vidu's
  per-second ladder) are not added — those estimates stay marked estimated.

### As built — D (data touches), 2026-10-06
No page; the existing surfaces read the new rows. `npm run models:ui-golden` (74 checks) is the gate.
- **Spend** (`src/lib/useSpend.ts`): `isWanRow` also takes `isModelRunRow` — a run's `params.atlasUsd` is the
  key's line (`wanVideoUsd`, the week chip's `combinedUsd`), never app spend (`rowUsd` 0); `isVideoRow` also takes
  `params.run.kind === "video"` (a pending / failed video run has no mp4 to tell it by).
- **Feed** (`src/lib/jobs.ts`): `Job.kind` is now `ModelKind` (`"video" | "image" | "audio"` — only `isVideoJob`
  read it, and only for "video"); `rowToJob` sets it from `params.run.kind` as a conditional key, so a Realtime
  update heard without params keeps the card's (mergeOnto). `isVideoJob` is true for a video run by its kind.
- **Studio** (`src/components/studio/studioJobs.ts`): `videosOf` / `imagesOf` / `galleryOf` leave model runs out
  (Daniel: "Studio and Bulk are for manual use"); the feed may still hold the rows.
- **History query** (`useHistoryData.ts`, `applyGenFilter` now exported, a `runKind` flag per try): on the two
  rich-column tries Videos is `or(mode.like.video%,mode.eq.upscale,params->run->>kind.eq.video)` and Images adds
  `or(params->run->>kind.is.null,params->run->>kind.neq.video)` (image AND audio runs under Images); the
  fallback try keeps the old shape (the client's `matchesGenFilter` still sorts what comes back).
- **History reading** (`GenerationsScope.tsx`): `rowFacts` gains `run`, `outputs` (every file of `image_urls`,
  else `params.run.outputs`) and `media` (output 0: video · image · audio · file — by extension, else content
  type, else the run's kind); a run's inputs = every own-storage URL among `params.run.inputs` (strings, string
  arrays, `{ url }` objects) under its field's name ("images 1", "images 2" when a field holds several);
  `promptText` = `inputs.prompt ?? inputs.text ?? ""`; length / resolution from `inputs` (else `sent`).
  `rowTitle` = "<name> · <kind>". The side panel's specs line (`specsOf`) = name · task · the estimate's text,
  then "Why: <note>" and the existing "Key: …" line. A sound or another file (glb …) has no picture: `FileGlyph`
  (an inline SVG in the Stone tokens, the extension under it) on the tile, in the panel's result box, on input
  chips and on the lightbox stage — never a broken `<img>`; the side panel and the stage play a sound with
  `<audio controls preload="none">` (the lightbox rail does not repeat the player). Several outputs: the tile and
  the lightbox show output 0 (**a lightbox over every output is a follow-up**), both rails list "n outputs" with a
  link to each; the selection's zip holds every output (and knows mp3 / wav / ogg / m4a / glb). `canReuse` is
  false for runs (title: "a model run — its Reuse comes with the Models page"). Never a `<video>` at rest.
- **Costs** (`ContentCosts.tsx`): the lightbox's kind cell is `kindCellOf`, which gives "model · <kind>" for a
  run. A run whose output 0 is a sound or another file gets History's `FileGlyph` on its tile, and History's
  `runLightboxItem` / `runStageOf` in the lightbox (the glyph and `<audio controls preload="none">`).

### As built — B (run + settle), 2026-10-06
`npm run models:run-golden` (107 checks, offline: the provider's API stubbed, a fake DB, a fake bucket, a local
server for "our storage" and the outputs, real ffmpeg; one section runs slice A's real catalog.ts / validate.ts on
their saved schemas) is the gate; `upscale:golden`, `carousel:golden`, the two bulk goldens, `mcp:golden`,
`poster:golden` and `wan:golden` stay green unchanged.
- **Transport** (`src/lib/atlas.ts`): `AtlasEndpoint = generateVideo | generateImage | generateAudio`;
  `postGenerate` exported (the same 429-only retry). `getPrediction(key, id, resultPath = "prediction")` reads
  `GET /model/<prediction|result>/{id}`, the task from the `{ data }` wrapper or a flat body (a top-level string
  `status`), and its transient words name the path ("atlas /result 404"). A done answer is built by
  `predictionDone(outputs, has_nsfw_contents)` — shared with the webhook: every item (a URL string or `{ url }`;
  junk skipped, each flag kept with ITS output's index). **`urls` / `nsfwEach` ride along only when there is more
  than one output**: one output is the old `{ state, url, nsfw }` byte for byte (upscale:golden deep-compares the
  poll's answer), so readers take `urls ?? [url]`. Wan / upscale / carousel callers unchanged.
- **Storage** (`src/lib/r2.ts`): `putBytesToR2(key, bytes, type)` (a PutObject, immutable) and
  `mirrorUrlToR2(url, keyBase, kind)` → `{ url, key, contentType, bytes }`: the extension from the content type
  (`EXT_BY_TYPE`), else — octet-stream / unknown — the URL path's extension when `EXT_BY_TYPE` knows it ("jpeg" =
  jpg), else `DEFAULT_EXT[kind]` (`mirrorFileType`, pure); the stored type is the declared one unless it says
  nothing (octet-stream → the extension's type, so a picture renders); streamed like `streamUrlToR2`, the bytes
  counted as they pass. An unknown but specific type keeps its type under the default extension (image/svg+xml →
  `.png` key) — the brief's rule; `EXT_BY_TYPE` gained avif / flac / aac / x-m4a on 2026-10-07; widen it again if
  another one shows up.
- **The core** (`src/lib/models/run.ts`, `startModelRun(admin, userId, { model, inputs, note?, characterId?, id?,
  deadlineMs?, extraParams? }, deps?)`) in the contract's order, every refusal before any write: getModel (404 "No
  model `x` — list_models …"; a model the catalog holds whose schema cannot be read → **502**, never "No model" —
  catalog.getModel answers null for both, run.ts tells them apart with getCatalogEntry; `unsupported` → 400) →
  validateInputs (400 "Not sent — fix these: …" + `errors`) → > 12 files → 400 → every file re-checked as an own
  file of the user's or a readable `data:` URI (the fetches only ever read our storage) → `characterId` must be one
  of the user's (`ownsCharacter`, 400 "character not found" — an addition: an agent's id is never stored unchecked)
  → an `input_media_duration` model's first clip (`isRunClip`) measured by `probeClip` (the temp copy is reused for
  the upload: fetched once) → estimateUsd(model, body, { inputSeconds }) → the active key (428 `no_atlas_key`) →
  `data:` inputs put at `generations/{user}/{id}/input_<i>.<ext>` (i = the file's index among the body's files;
  with the caller's id, a row already there → 409 BEFORE any put — a replay never overwrites the first one's
  inputs) → **the row** (as §3; `params.run` without `sent`; `run.inputs` = our URLs minus `model` and the hidden
  keys, so it can be sent back as inputs) → each file uploaded (`uploadMedia`, `input_<i>.<ext>`, the caps of
  `wan/media.ts`, inside the deadline; `RUN_INPUTS_DIRECT = false`) → `postGenerate(key, endpoint, body +
  webhook_url last when the deploy has one)` → **the stamp**: one update `{ provider_job_id "atlas:<id>",
  processing, params + run.sent }` conditional on `status = pending` with `.select("id")` (0 rows = a failure
  too), tried twice; still failing → 500 naming the prediction, the row left pending (the Wan rule). `run.sent` is
  the body the provider got **less `webhook_url`** (our callback, not the run's). After the row, a failure fails
  it + 502. The words never name the provider: `submitWords` (401/403 → `The key "<name>" was refused (HTTP 401) —
  check it on the Keys page. Nothing was generated.`; `atlas 400: …` → "The provider answered HTTP 400: …") and
  `runWords` (wanSettle) on every transport message. `deps` (`RunDeps`: getModel, validateInputs, estimateUsd,
  getActiveAtlasKey, uploadMedia, postGenerate, now, newId) are optional; the catalog's three are imported lazily
  when not given. Pure exports the MCP shares: `runUploads`, `withUploadUrls`, `parseDataUri`, `isRunClip`,
  `inputExt`, `runLabel`, `submitWords`, `RUN_WORDS`, `RUN_MAX_FILES`.
- **The settle** (`src/lib/wanSettle.ts`): `isWanRow` also takes `readRunParams`; a run row polls on
  `params.run.resultPath` and settles in `settleRun`: every output mirrored side by side to
  `<r2_prefix>/output_<i>.<ext>`, ONE that cannot be saved holds the whole row (past 2 h: failed, "The run
  finished but its output could not be saved (…); prediction <id>"), a still for each mp4 / webm (after the
  mirrors, before the flip), one terminal write `{ completed, image_urls: [all, in order], params + settledBy /
  settledAt + run.outputs [{ url, contentType, bytes, nsfw }] }` through `ownWrite`; `MODEL_RUN_TIMEOUT_MS` = 90
  min ("The model took more than 90 minutes; prediction <id>"); the orphan words "The server stopped before the run
  was sent. Run it again."; a provider failure's text through `runWords` ("canceled at Atlas" → "canceled at the
  provider"). Wan / upscale / carousel rows take none of it (a Wan row handed 2 outputs still mirrors output_0.mp4).
- **Webhook**: `predictionFrom` = `predictionDone` on a completed event's outputs (a `{ url }` item is read now too).
- **Route** `POST /api/models/run` (`maxDuration 300`): requireUser → startModelRun → 200 `RunAnswer`, else the
  core's status with `{ error, errors?, generationId? }`.

### As built — C (MCP), 2026-10-06
`npm run mcp:models-golden` (104 checks, offline) is the gate; docs/MCP.md "Models (2026-10-06)" is the tool contract
(the three tools, inputs, answers, refusals, the paste-ready example). Slice notes: `opus5-changes/2026-10-07-models/c-mcp/`.
- **`src/lib/mcp/tools/models.ts`** — `registerModels(server, ctx, deps)` (wired in `server.ts`: 49 → **52 tools**).
  `ModelsDeps` = A's `listCatalog` / `getModel` / `getModelReadme` / `snapshotSyncedAt` / `validateInputs` / `estimateUsd`
  (imported on first use, run.ts's way — the snapshot is ≈ 0.6 MB and every other tool runs without it), B's `startModelRun`
  (its own `StartModelRunInput/Result` types), `measureInputSeconds`, `activeKey` (decrypting, the real run's check),
  `keyOnFile` (`getAtlasKeyState` — the active key's name / last4, never the key: dry_run), `now`, `freshId`.
  `list_models` passes `kind` to `listCatalog` (one "tools" rule with the page: task = tools); `vertical` is not sent with
  `all` or `any`. `run_model`: getModel → unsupported → validateInputs → the character (`ownsCharacter`) → an
  `input_media_duration` model's first clip measured (run.ts's rule, so the guard is asked for what the row carries) →
  estimateUsd → **dry_run** → the active key → the claim (`act.ts claimIds(["model", user, model, sha256(body)])` +
  `claimDecision`) → `assertSlot()` + `assertCanSpend(usd, "model run")` → `startModelRun({ model, inputs (raw), note,
  characterId, id: the claim, deadlineMs, extraParams: ctx.guard.stamp() })`.
- **The provider's name, at the MCP boundary** (`read.ts`: `noProvider`, `agentModelId` / `catalogModelId`, `agentJobRef`,
  `isProviderUrl`): A's snapshot already scrubs names / profiles / descriptions; the MCP also (1) shows the 30 `atlascloud/…`
  ids (2 curated: image-upscaler, photo-cleanup) as **`realstagram/…`** — both spellings are accepted by `model_info` /
  `run_model`, the body's `model` echoed in the agent's form, the row keeps the catalog id; (2) removes the provider's URLs
  (readme links, example sample files → placeholders, a default that is a provider URL); (3) drops a phrase like "on Atlas Cloud"
  instead of A's "the service" where it meets one A left; (4) strips the readme's code blocks (API samples) and pictures;
  (5) a run's `job_ref` without `atlas:`. A voice option "Atlas — …" is kept (A's rule).
- **List size** (real catalog; Fable, 2026-10-07: the default list drops the tiers): `price {from_usd, unit, text, billed}`
  = the cheapest tier; `tiers: true` adds every tier; `model_info` always has them. Curated 67 ≈ 35 KB (≈ 69 KB with tiers);
  a list over 80 models (`all` unfiltered, 413) also leaves out profile / tags / family ≈ 105 KB (≈ 261 KB with tiers).
- **Audio uploads** (Fable, 2026-10-07): `src/lib/mcp/presign.ts` takes `audio/*` ≤ 50 MB (`PRESIGN_MAX_AUDIO_BYTES`) into
  `uploads/{user}/` only — a voice track for a lipsync / avatar model need not be a data: URI; `presign_upload`'s schema,
  description and `how_to_send_files` say so. The app's `/api/upload/presign` route is unchanged.
- **`read.ts`**: `list_jobs.mode` + `"model"`; `jobView` on a run row: `kind` = `params.run.kind`, `run {model, name, task,
  inputs, note, estimate, outputs}` (`runView`), `output_urls` = every output (`image_urls`, else `run.outputs`), `model` /
  `label` / `job_ref` in the agent's form, `prompt` = the `prompt` input, `character_id` from `params.run.characterId`, and
  the full `job.params.run` = `runView` (no `run.sent`); `wait_for_job`'s hint on a running run (`RUN_WAIT_HINT`); the
  get_job / list_jobs / wait_for_job descriptions say output_urls holds every output. Wan / swap / upscale / carousel rows
  read as before (E's `cost.key_usd` rename is E's).
- **`atlas.ts`**: `weekSpendByKey` selects `run:params->run->>model` and counts a run row (completed, unarchived) on its key.
  **`guard.ts`**: unchanged — `rowSpendUsd`'s fallback already sums `params.atlasUsd` for mode "model" (0 once failed).
- **Smoke on the real catalog** (read-only; fake key / guard, no run): list_models 67 · `all` 413 · `kind: tools` 3 ·
  model_info on Wan 3.0 i2v, `realstagram/image-upscaler`, Omni Human 1.5, ElevenLabs v3, Nano Banana 2 edit-developer ·
  dry_run Nano Banana 2 ($0.028) and Wan 3.0 i2v 720p 5 s ($0.40) · a bad Wan body → four errors at once — no answer named the
  provider.
- **Walks**: `design/showcase/mcp-carousel-walk.mjs`, `mcp-carousel-walk-prod.mjs`, `mcp-atlas-walk.mjs`, `mcp-manage-walk.mjs`
  expect 52 tools (were 49).
- **Open**: (1) ElevenLabs v3's example text "Welcome to the the service MaaS platform …" is A's scrub (Fable fixes it);
  (2) `get_job`'s `job.params` still carries the row's `atlasUsd` / `atlasKey` KEYS on every row (identifiers, E's call).

### As built — G ("sent" mark + job notes + MCP), 2026-10-06
Daniel: "we can have like a 'what got sent' tag so we can track good generations always" — the posting hand-off tracked
on the generation itself (Review stays parked); the designer's round 4 "History (small)" + "Job notes"
(`design/handoff-agentic-2026-10-06/CHANGES.md`). Slice log: `opus5-changes/2026-10-07-models/g-sent-notes/`. No
migration: both live in `generations.params`; the MCP contract is docs/MCP.md "Sent + notes (2026-10-06)".
- **The shapes** — `src/lib/jobNotes.ts` (pure, client-safe): `params.sent = {at, by: "agent" | "user", name}`
  (`readSent`, `sentTitle` "sent · agent · mac · 26 Sep 18:52" / "sent · you · …", `withSent`); `params.note` (≤ 2,000;
  `cleanNote`, `noteParams` for the creating tools) + `params.noteBy {by, name, at}` when written later (`withNote`, which
  keeps a run's `run.note` in step); `jobNotes(params, {pose?})` → `{note, by, name, author ("agent · mac" / "you"), pairs}`
  — the note (else a run's `run.note`), its author (`noteBy`, else `params.via` → the agent, else the user), then the Wan
  job's Notes (`job.goal`) · Extra instruction (`job.user`) · Outfit (`job.characters[0].outfit.name`) and a slide's Pose
  (`carousel.sentence`); a run's prompt is not repeated; null = nothing. `whyLine` = the fold's closed line.
- **The writes** — `src/lib/jobNotesServer.ts`: `markSent` (done rows only, the first mark stands, unmark = the key
  removed; `strict` = the MCP refuses a foreign id before any write) and `setJobNote` (done / failed rows; in flight → 409
  with the reason), both read-then-write of params with only their key changed, user-scoped, conditional on the status
  read; `userDisplayName` = `profiles.username`, else the email's local part. Routes: `POST /api/history/sent {ids 1–50,
  sent}` → `{updated, skipped, unchanged, sent}`; `POST /api/history/note {id, note}` → `{id, note, noteBy}`.
- **MCP** — `src/lib/mcp/tools/notes.ts`: `mark_sent`, `set_job_note` (54 tools); `note?` on `generate_video`,
  `upscale_video`, `generate_carousel` (`noteInput`) and `run_model` → `extraParams: {...stamp, ...noteParams(note)}`;
  `jobView` answers `sent` + `notes` (`notesView` — jobNotes less the UI's author line); `list_jobs {sent?}`.
- **History** — the seg All · Images · Video · **Sent** · Failed (`HistoryNext` `FILTERS`); `applyGenFilter` "sent" →
  `.not("params->sent->>at", "is", null)` on the rich tries (the fallback asks for every row; `matchesGenFilter` keeps the
  sent ones); the tile's **"↗ sent" chip** (`SentChip`: `.st-badge.sent` top-left, 10.5/600, under an upscale's badge;
  a carousel: on its first cell when any slide is sent); the side panel's sent line and **"↗ Mark sent" / "Unmark"** (done
  rows; a carousel: its done slides — `GenRail` `group`), optimistic through `useGenHistory.setSent`, put back when the
  route skips or fails; the **Why fold** (`RailBits.WhyFold`, `.st-lbwritten.st-why`) under the prompt in the side panel and
  at the foot of the lightbox rail (the swap and carousel rails too; a carousel's leaves the pose out — its rail shows
  each slide's) — it replaces D's "Why: …" facts line and the "why" meta row.
- **The provider's example** — `curated.json` entries may carry `"example": {…}`, which `getModel` prefers over the
  fetched one: ElevenLabs v3 now offers our own two sentences (open item (1) of C, closed).
- **Gates**: `mcp:notes-golden` 48 · `history:ui-golden` 32 (new); `models:golden` 149 (+2: the curated example wins, the
  rest keep theirs) · `models:ui-golden` 75 (two checks moved to the fold) · `mcp:models-golden` 104 (`extraParams` now
  carries the note) · `mcp:act-golden` 90 · `mcp:carousel-golden` 98 (+1 each: `note` beside the stamp); the walks expect 54.

### As built — F (the Models page), 2026-10-07
The designer's round 4 (`design/handoff-agentic-2026-10-06/` — `CHANGES.md` "Models", chosen **1a**, phone **1c**; the look
`Models.dc.html`). Slice log: `opus5-changes/2026-10-07-models/f-page/`. `npm run models:page-golden` (184 checks, offline,
react-dom/server on the saved schemas + the snapshot) is the gate. No change to stone.css, no new token; the page's own
`src/components/models/models.css` (`.md-*`) is imported by `src/app/(app)/layout.tsx` beside carousel.css.
- **Route + shell** — `src/app/(app)/models/page.tsx` → `ModelsNext.tsx:139`. The dock's **Models** item between Batch
  monitor and Trending (`Dock.tsx` `dockItems` — the list moved into an exported function; `RailDest "models"`, three
  stacked layers in the 24 grid, title "Models — the models the agent can run"); `AppShell.destOf` (exported) lights it
  on `/models`. Phone: the tab bar is unchanged; `AccountPopover` shows a **Models** row (phone only, `useIsPhone`).
- **Desktop 1a** — `.st-head` ("Models" · "the models the agent can run · priced on your key" · SpendChip) over three
  regions that scroll on their own (`.md-body`): the picker 300 · the form with the runs grid under it (`.md-main`) · the
  run column (`.st-run.md-run`, 196 + an 18 px gutter and a line). **Phone 1c** — one scrolling column (`.md-phone`): a
  model button (name · vendor · lowest price; a blank vendor reads "Realstagram", the prototype's) opens the picker in
  stone.css's one sheet treatment (`.st-sheet.md-psheet`, 78 % high, its list scrolling inside), the form, the runs, the
  cost + the first reason (else the note) + Run 132 × 48 pinned above the tab bar (`.md-pbar`).
- **Data** (`ModelsNext`) — the curated list (`GET /api/models`) then, behind it, the whole catalog (`?all=1`, for the
  search, "Show all" and the counts), the model's inputs (`GET /api/models/info`) — all through `cachedFetch` (10 min);
  the pick is remembered on the device (`localStorage "rs.models.pick"`, **not the URL**: 30 ids carry the provider's
  name); the form's values are kept per model for the page's life. Runs: `useModelRuns.ts:52` — `mode = "model"`,
  `archived_at` null, newest 60, `ROW_COLUMNS`, through the cache (ttl 0: a revisit paints at once and re-reads),
  `useUserRowsChannel("generations", "models-runs")` + `mergeRows`, the reconcile sweep after the first paint and the
  `FALLBACK_MS` sweep while a run works (the Studio feed's pattern); the page filters to the picked model.
- **The estimate route** — `src/app/api/models/estimate/route.ts` (new): `POST {model, inputs}` → `{ok: true, estimate,
  body}` | `{ok: false, errors, estimate?}` (`ModelEstimateAnswer`, modelsView.ts) — requireUser → getModel →
  validateInputs → estimateUsd; refused → priced on the inputs no error names (`estimableInputs`, modelsView.ts:460) so
  the column shows a price while the form fills; 400 / 404 / 502 like info. Nothing written, nothing sent. The page asks
  300 ms after the last change; `data:` URIs are left out of the ask (`estimateInputs`:438 — megabytes per keystroke; they
  never pick a tier). An input-duration model's clip is not measured here (the run core does it) → its quote, estimated.
- **Picker** (`ModelPicker.tsx`, `pickerGroups` modelsView.ts:188) — "Search 413 models" searches **every** model (name,
  vendor, task, family, tags, id; the curated ones first); the kinds seg All · Video · Image · Audio · Tools (Tools =
  task "tools", the list's own rule); rows grouped Video · Image · Audio · Tools with counts; name · "Vendor · task"
  (`vendorName`:89 — the prototype's VENDOR map widened to the snapshot's 33 slugs, else the slug's words; blank stays
  blank) · the lowest price (`lowestPrice`:146 — the cheapest priced tier, `fmtRate` "$0.0952 / s", "$0.028 / image",
  "$0.10 / 1K chars"; none → "priced per run") · a **HOT** tag only (Fable, 2026-10-07: NEW sits on 391 of 413 —
  noise); the curated set by default with "+ 346
  more · search to find them" (the kind's catalog less the kind's curated), "Show all 413" at the foot (a `.st-toggle`
  switch); "Nothing matches “q”"; the picked row scrolled into view once.
- **Form** (`SchemaForm.tsx`, `FieldRow.tsx:91`, `controlOf` modelsView.ts:223) — as CHANGES.md: the server's order,
  hidden never, `advanced` under "Advanced N" (closed; the fold sits where the first advanced field sits, the
  prototype's place); label · "required" · "412 / 2,500" (textarea / text with `maxLength`) · the description clamped to
  two lines (all of it in `title`); controls: textarea → `Textarea` · text → one line ("https://" for a link / url) ·
  select ≤ 5 → `.st-seg.md-seg` (the prototype's 28 px, numbers in mono) · more → a native dropdown with a token-drawn
  chevron (a numeric `duration` reads "5 s"; "Smart" kept) · a slider that keeps its enum → seg / dropdown · boolean →
  `.st-toggle` "on" / "off" · slider → range + mono box (the step's decimals) · integer / number → a mono field (a
  `seed`: "random each run") · upload → 104 × 140 `.st-dash` "Drop an image · or click" (video / sound / file words by
  `accept`; drop or click), filled: thumbUrl / VideoStill / FileGlyph + ✕ · uploads → 72 × 96 + the add slot + "1 / 14"
  · a json list (`min/maxItems`) → "+ Add an element · 0 / 6", each element a JSON text (**v1** — the schema's item shape
  is not normalised; an element that does not parse is left out with a local word) · other json → one JSON text. The
  defaults prefilled (`initialValues`:287); "Try the example" = the defaults + `exampleInputs` (`valuesFrom`:325; the
  provider's sample URLs are accepted by the form and refused by the run core with its own words); "Reset" = the
  defaults. Files: a picture / video → `uploadFile` (our storage; a video gets its poster); a sound or another file →
  a `data:` URI ≤ 3 MB (the app's presign takes pictures and videos only — see open items). `inputsOf`:353 builds the
  run's inputs: empties left out (the server applies its defaults / says "required"), selects typed from their options,
  Wan's `refers` → `[{url, type}]` by the file's kind.
- **Run column** (`ModelRun.tsx`) — "N price tiers" ("Price" for one), the tier the estimate's `row` names lit (hover:
  the tier + "· estimated"); the cost in 16 px mono (`costView`:507): **"≤ " when the length is smart** (duration −1 —
  the estimate is the longest it may run; never "≤ ≈ "), else "≈ " when the estimate is marked estimated; the note is
  composed on the page in the designer's form ("1080P · Sound enabled · $0.143 / s × 5 s"; "× smart length (up to 30
  s)"; "× 412 chars"; "× 1 image") — not the server's `text`, which ends in "≈ $0.71"; a tier without a price → "per run"
  · "<tier> · priced when it runs"; then "on your key". Blocked (`blockedReasons`:475), the reasons replace the note in
  the design's order — **Pick a model · Fill in <labels> · No key saved · add one in Settings › Keys** — plus two this build
  needs: "Listed only · it can’t run here" (an `unsupported` model, after Pick) and "Uploading · Run once it’s up" (an
  upload in flight, before the key). Each reason is a button: Pick → the search (the sheet on the phone), Fill in → the
  first missing field (scrolled to, focused; the fold opened when it is advanced), the key → the key dialog. Run at .45
  (`aria-disabled`) with "⌘⏎" always last; ⌘⏎ runs (not while the lightbox, the sheet or a dialog is up).
- **Run** — `POST /api/models/run {model, inputs, id: crypto.randomUUID()}`; the card goes in at the click ("sending",
  `params.run` as the row will carry it), the Realtime INSERT lands on it; 200 → "generating" (only while it is still
  sending); a refusal → the card goes + a toast "Not sent" with the server's words verbatim (a row that went in and
  failed keeps its card); 428 → the key state cleared, the key dialog, a toast "No key saved · add one in Settings › Keys".
- **Runs** (`ModelRuns.tsx`) — "Runs N · this model · newest first", 9:16 tiles (118 / 100 px min): sending / queued
  (a row without its job ref yet) / generating — the first input blurred (the prototype's blur) under the Studio's
  drifting tint (`GenTint`, its colours read off that input — a video's poster; the stone tones when unreadable), the
  stage's word top-left, no spinner; done — the output's still (VideoStill: the poster, hover plays muted; thumbUrl;
  FileGlyph for a sound), "▶ 0:05" / the aspect top-left, the cost bottom-left (`runCostText`:582 — `params.atlasUsd`,
  "≈ " / "≤ " as above); failed — "failed · nothing charged" + the reason verbatim over the `--bad` tint; the agent's plug
  + token name ("mac") top-right (kept above a failed run's tint — the prototype let the tint cover it); when under the
  tile (`runWhen`:567: "just now" · "4 min ago" · "18:41" · "yest. 21:03" · "26 Sep 18:52"). Empty: "No runs yet — the
  agent’s and yours will show here"; nothing picked: "Pick a model" + "The form is made from the model’s own inputs."
- **Run detail** (`ModelLightbox.tsx`) — MediaLightbox over this model's runs (the stage plays a video with sound — the
  only place; a sound's stage is History's `runStageOf`; a failed run's says "failed · nothing charged" + the reason); its
  rail: the run's name, "done · 18:41 · agent · mac" (+ the plug), **"↗ sent · agent · mac · 6 Oct 09:05"** when marked
  (G's `readSent` / `sentTitle`, History's dim line; no Mark button here — Fable, 2026-10-07), Cost "$0.48 · on your key"
  ("$0 · nothing charged"), Time, Length (a video), **G's `WhyFold` over `jobNotes`** (the note and its author), the
  **"Inputs sent N"** fold (`params.run.inputs`, the model's labels when it is loaded; a file as a 48 × 64 still, a
  prompt in the UI face, the rest mono); **Reuse** (R) closes, picks the run's model and fills the form from its inputs
  (once its inputs are read when it was not loaded) · **Download** every output (one after the other).
- **History's Reuse on a run** (2026-10-07, Fable) — `GenerationsScope.canReuse` is true for a run row and `reuseHref`
  sends it to **`/models?run=<generationId>`** (`runHref`, modelsView.ts) — the side panel's "Reuse exact inputs", the
  lightbox rail's Reuse and its R key; every other row still goes to the Studio (`/?reuse=`). The page reads the param
  once at mount (`readRunParam`, a uuid only), takes it out of the address (`withoutRunParam` + `replaceState`), finds
  the row among the runs held or reads it (`useModelRuns.fetchRun` — `mode = "model"`, the user's own by RLS) and does
  the lightbox's Reuse (its model picked, the form filled); not found → a toast. D's "its Reuse comes with the Models
  page" title is gone. Costs' lightbox still sends no run anywhere (`ContentCosts.reuseHrefOf` — slice D's, untouched).
- **What differs from the prototype, and why** — the tiers' and the note's words come from the real pricing rows (the
  prototype's were hand-written); a blank vendor stays blank in the rows (CHANGES.md: "Vendor `atlascloud` → blank");
  NEW is not shown (391 of 413 carry it), HOT only; the picker's "+ N
  more" counts the real catalog (the prototype's "386" was 413 less its 27-model sample); the form's file inputs upload
  for real (the prototype's slots took samples); the phone sheet has no "Show all" switch and no tags (the prototype's
  sheet); "Uploading" / "Listed only" reasons added; the run column's reasons are buttons.
- **Open** — (1) the app's `/api/upload/presign` takes `image/*` / `video/*` only: a sound (or a document) goes as a
  `data:` URI ≤ 3 MB; `audio/*` on that route comes later (Fable, 2026-10-07); (2) a json list's elements are raw JSON
  texts — per-item sub-forms are v2 (Fable, 2026-10-07; they need the item schema in FieldSpec, slice A); (3) a run with several outputs shows output 0 on its tile and stage (History's limit; the
  rail's Download takes them all); (4) the estimate does not measure an input clip (upscalers / lipsync price on the
  quoted length, marked "≈"); (5) Fable's walk on :3005 is the visual gate (this slice shot static renders only).

### As built — E3 (the image editors, what a refused edit costs), Hairline 2026-10-12
- **Curated +2 → 69**: `alibaba/wan-2.7/image-edit` (Wan 2.7 Image-to-image, $0.03 / picture) and
  `alibaba/wan-2.7-pro/image-edit` (the pro tier, $0.075) — the agent asked for them (docs/HAIRLINE_2026-10.md §5.5 (12)).
  Both were already in the snapshot; `curated.json` lists them and their schemas + examples are saved under
  `scripts/fixtures/models/` (getModel's offline fallback), both supported (no `unsupported`).
- **`npm run models:sync -- --only=<id>,<id>`** (new): refreshes ONLY those records (and their curated fixtures) in the
  committed snapshot — every other record and `syncedAt` stay as they were. Used here so adding two curated models did not
  take a whole catalog's drift along (a full dry run on 2026-10-12 showed 22 added · 18 removed · 35 price changes — e.g.
  Seedance 2.0 fast / mini ×2.7 — left for a deliberate full sync, Daniel's call).
- **`price.explanation`** (new, optional): the pricing page's `billing_explanation` lines, provider name scrubbed — kept by
  the sync (today on the two refreshed records; the rest get it on the next full sync). `model_info` answers it as
  `billing_note`.
- **Is a refused edit billed?** `model_info` answers **`refused_billed`**: curated.json's `refusedBilled` when it is KNOWN
  for that model (observed on the ledger or stated by the provider), else **"unknown — check the ledger"**. For the two
  editors it is unknown: the readmes say nothing and the pricing page says only "Total cost = price per image × output image
  count." (which suggests a refused edit, with no output, costs nothing — not stated, so not claimed).
- **Seedance 2.5 reference-to-video in a system workflow (SD1, 2026-10-15 — docs/SEEDANCE25_PORT.md):** nothing changed in
  the pricing — `video_token_postpaid`, priced by the resolution's row "without reference video" ($0.300456 /s at 720p;
  480p $0.1397, 1080p $0.5914) × the length; the built-in's estimate stands in 30 s (its longest) and the Copy sheet / Run
  popover re-price by the reel's seconds (`bySeconds`). The schema marks `omni_reference_task_type` `disabled` (dropped by
  schema.ts, refused by validate) — the built-in leaves it out: with reference pictures + audio and no reference video the
  model's `auto` is the reference task. `reference_images` / `reference_audios` are lists of our URLs, in citation order.

### Do manually (M1, 2026-10-16) → the Studio (ST1, 2026-10-17)
M1's layer (the hand-off, the slot pickers, Prepare) moved to the Studio (`/studio`, docs/STUDIO.md); the Playground is the
raw catalogue again and `/playground/<model>?clip=&character=` redirects to `/studio?mode=video&reel=&for=`.

## Quoted prices (QP1, 2026-10-21)
Daniel, 2026-10-21: "we need a way to update the prices regularly, because prices change … is there a way to get active
prices or do we have to calculate these things?" Two halves: **every estimate asks the provider on the user's own key**, and
**the public list is kept fresh in the database** (the committed snapshot stops being the only source).

**The endpoint.** `POST /api/v1/model/calculate` with `Authorization: Bearer <key>` and the SAME body as a submit (`model` + the
inputs — the priced fields are enough: `{ model, resolution, duration }` for Wan / Seedance). It creates no task and charges
nothing; it answers `{ code: 200, data: { price: "1.26", origin_price: "1.4", discount: "90", estimated?, estimate_partial?,
estimated_tokens? } }` — `price` is AFTER the account's own discount (`discount` = the % of the list price the account pays),
every number a string. `src/lib/atlas.ts` `quotePrice(key, body)` (8 s, ATLAS_UA, never throws: anything else → null + one
logged line) and `readQuote(json)` (pure, strict; `discount` "90" → 0.9). Measured 2026-10-21 on the app's key, saved under
`scripts/fixtures/models/quotes/`: Wan 3.0 Prime 720P 10 s $1.26 (= pricing.ts), 1080P 10 s $2.52; Nano Banana 2 edit 1K
$0.028 (= CAROUSEL_USD_PER_SLIDE); Seedance 2.5 720p 7 s $2.115711 (estimated, 152,100 tokens — the "without reference
video" tier); with a `reference_videos` entry $1.265472 (`estimate_partial`: the reference's own tokens not in it yet); 480p 7 s
with one $0.58844.

**Seedance and the reference video.** Our Seedance workflow NEVER sends the reel (the builtins golden pins "the clip is never
sent to Seedance"; Gemini watches it and writes the prompt — `PREPARE_NOTES.clipNotSent`), so its runs are billed on the
"without reference video" tier and the quote is asked exactly on what the run sends — no `reference_videos`. A workflow whose
model step does send a video (a user's own) has it in the quote when it resolves to a URL; when it comes from an earlier step
(not on our storage yet) the quote is asked without it and marked `partial` ("estimated from the clip").

**The words.** "quoted on your key" (a quote) · "estimated" (the price list's tier) · "estimated from the clip" (a partial
quote). The provider is never named; a quote is never "free" and never "$0" (a $0 answer is no quote). A quoted estimate's words
keep the rate (the quote over the units) so the readers that take a step's rate from its text still work:
`720P · $0.126 /s × 10 s · quoted on your key $1.26` · `720p · without reference video · $0.3022 /s (estimated) × 7 s · quoted on
your key ≈ $2.12`. `ModelEstimate` gains `quoted`, `partial`, `listUsd`, `discount`.

**Where the quote lands.** `src/lib/models/quote.ts` `quoteEstimate` (the quote, else the tier with `quoted: false`; a 60 s cache
per key · body, a miss 15 s) is the one join:
- the workflow dry run (`/api/workflows/[id]/run`, the MCP's `run_workflow` — its dry run, its cap check) and a real run's
  stamped `cost.estimatedUsd`: `src/lib/workflows/quote.ts` `quoteRunEstimate` after the pure `estimateRun` — each paid MODEL
  step (never an LLM step) quoted on the body the estimate priced (its literal fields + its `budget` stand-ins; at most 4, in
  parallel), its usd × the count the estimate had (a map's slides, a batch's runs), the sums re-made, `estimate.quoted` when
  every paid model step was; no key → the estimate as it was;
- the model run core (`run.ts`, every workflow model step and `run_model`): after the key, with time to spare — the row's
  `params.atlasUsd` / `params.run.estimate` and the claim; `wanStart.ts` and `carousel/start.ts`: the stamped `atlasUsd`;
- the Models page (`/api/models/estimate`) when the inputs validate; the MCP's `run_model` dry run, `wan_price`, `plan_carousel`
  (`quoted: true|false`, `discount` — facts only), `model_info.quote = { how: "run_model dry_run quotes on your key" }`;
- the Studio (Wan, Seedance, the Carousel's count line) and the Run popover read the dry run as before; a quoted step says so.
Not quoted (record): `generate_video`'s dry run and guard figure (act.ts — the table; Wan's table equals the quote today, the
row it starts stamps the quote), prompt.ts's `est_video`, Costs' rows written before QP1. The ledger true-up stays a follow-up.

**The list, kept fresh.** `supabase/phase-bh-model-prices.sql` → `model_prices (model_id pk, price jsonb, price_version,
synced_at)`, service role only. `src/trigger/modelPrices.ts` `model-prices-daily` (cron `0 4 * * *` UTC) reads the public list
(`src/lib/models/pricingList.ts` — `fetchPricingList`, `priceFromRecord`, the reader `scripts/models-catalog-sync.mts` now
shares; the list's new fields `pricingMode`, `requiresQuote`, `pricingParams`, `priceVersion` and a row's `requiresQuote` join
`ModelPrice` / `PriceRow`) and upserts every model; its output is the drift (`priceDrift`: a changed `price_version`, a tier's
price / unit, a tier new or gone). It never touches the snapshot file. `src/lib/models/catalog.ts`: an entry's price = its row
when NEWER than the snapshot's syncedAt (one select, 10 min in-process — `refreshPrices`, awaited by `getModel`, `/api/models`
and `list_models`); the table absent / empty / unreadable → the snapshot, one logged line; `snapshotSyncedAt()` ("prices as
of" — `/api/models` `pricesAsOf`, `list_models` `prices_as_of`; no Costs UI reads it) = the newest of the two. The curated set,
the schemas and the names stay the snapshot's (`npm run models:sync`). Gate: `npm run quote:golden`.

## Favourites + Others (AR4, 2026-10-24)
*(The catalogue's sections and grid below were replaced by "By family (PG1, 2026-11-29)" at the end of this file; the
favourites store, the important set and the pickers' lead are unchanged.)*
*(EV2, 2026-11-29: the favourites are the TEAM's — one list per account, which every seat reads — and only an owner
seat stars or unstars (PUT / DELETE answer 403 for the others). The Studio engine menu shows them first and stars them
too; `docs/changes/2026-11-29-ev2-team-favourites.md`.)*
Daniel, 2026-10-24 (Adam's review): "there's a lot of fucking models … display a couple that are important to us and then have
others listed as others … maybe add some to the favorites and they are displayed first." No designer round — Hairline's own
parts, both themes, 1440 + phone. Slice log: `opus5-changes/2026-10-24-adam-review/ar4/`.

**The Playground catalogue (`/playground`) is three sections** (`catalogView.catalogSections`): **Favourites** (the user's ★, in
the order starred; hidden when none) → **Important** (the important set, below) → **Others N** — one row, a button, collapsed by
default ("Show ›" / "Hide ⌄"; its state kept on the device with the view and the size, `rs.playground.catalog`), that opens every
other catalog model in the catalogue's old order (the used first, the curated, the rest). Nothing shows twice; the filters apply to
every section (an empty one hides; nothing anywhere → "No model matches these filters."); the meta counts what shows ("413 models ·
showing 10"); the filter counts stay the catalog's. The list view has the same sections. The phone: the same, two across.
**The view tools float (VT3, 2026-10-26 — Daniel: "in playground put the + − and view to the bottom right same way that it works in other tabs"):** the grid / list toggle and − / + are no longer in the catalogue's title row ("Models" + the meta only) — they sit in the shell's corner control bottom-right (`Catalog.tsx` `CatalogTools` through `useViewTools`, desktop only): the view glyph (the state) · | · − · + (the grid only; − at 9 across and + at 5 dim); the view and the size are kept in `rs.playground.catalog` as before; the main column keeps 68 px at its foot.

**PV1 (2026-10-30):** `appModels.ts` is gone — the GPU worker (`worker:qwen21-bfs`, "Face swap · Qwen 2.1") and every chat model
(`llm:<id>`) are rows of the one catalog (`src/lib/models/unified.ts`; "Providers (PV1)" below); the paragraph after this one is
AR4's record.
**The important set = DATA**, one file: `src/lib/models/important.json` (`ids`, in order — Daniel edits it). A catalog id, or the
app's own models: `worker:qwen21-bfs` (Qwen 2.1 BFS — the GPU worker) and `llm:google/gemini-3.8-flash` (the writer), described in
`src/lib/models/appModels.ts` (name, capability, "for" line, where a click goes, the unit). They are not catalog entries: their tiles
open where they run (Qwen → `/studio?mode=image`, Gemini → `/workflows/builtin:image`), price "≈ $0.064 / image · app" (`estSwapUsd`
at the worker's default steps) and "≈ $0.00384 / call · app" (`estimateLlmUsd` — the Workflows library's figure), read by the server
page; Qwen's tile shows the account's newest swap (a `qwen21-bfs` row → `worker:qwen21-bfs`), the writer's is its glyph. Today's ids:
Wan 3.0 Prime `alibaba/wan-3.0-prime/reference-to-video` · Seedance 2.5 `bytedance/seedance-2.5/reference-to-video` ·
`worker:qwen21-bfs` · Nano Banana 2.1 `google/nano-banana-2.1-developer/edit` + `…/reference-to-image` (**not in the committed
snapshot yet** — skipped until `npm run models:sync` brings them; the golden lists them) · Nano Banana 2 `google/nano-banana-2/edit-
developer` (what the carousel runs today) · GPT Image 2 `openai/gpt-image-2-developer/edit` · Grok Imagine Image 2.0
`xai/grok-imagine-image-2.0-developer/edit` · Seedream 4.7 `bytedance/seedream-v4.7/edit` · Flux 2 Pro
`black-forest-labs/flux-2-pro/edit` · the upscaler in use `byteplus/video/upscaler` (`UPSCALE_MODEL`) · `llm:google/gemini-3.8-flash`.

**The "for" line** (`forWordsOf` / `forLineOf`): one line under a twin's name saying what it is for, from the catalog's own version
words (the id's last part) and its `developer` flag — `edit` "change a picture with a prompt" · `reference-to-image` "make a new
picture from references" · `text-to-image` "a new picture from words" · `reference-to-video` "make a new video from references" ·
`image-to-video` "animate a picture" · `text-to-video` "a new video from words" · … · a developer tier adds "· the cheaper tier,
same model". Only for a model with a twin (`twinKeyOf`: the id's group with the developer tier folded in — "openai/gpt-image-2-
developer/edit" and "openai/gpt-image-2/text-to-image" are twins); a model alone keeps its capability only (323 of the 413 tiles
carry a line). Shown on the tile (≤ 2 lines, 3 on the phone), the list's What it does, the model page's breadcrumb after the name
(the phone: under the id row) and the Workflows model menu. The model is named; the hosts never (Model disclosure).

**Favourites** — `supabase/phase-bj-model-favourites.sql` (**FOR DANIEL — not applied yet**): `model_favourites (user_id, model_id,
created_at, pk (user_id, model_id))`, RLS select-own, service-role writes. A table rather than a jsonb on profiles: a ★ is one
insert / one delete (atomic, idempotent by the key — two quick toggles cannot lose each other), the order is `created_at`, nothing on
profiles changes. `src/lib/models/favourites.ts` (the store; ≤ 100 a user; the id must be a catalog id or an app model's) behind
`GET /api/models/favourites` → `{ available, ids }`, `PUT { model }`, `DELETE ?model=` → `{ ok, available, ids }`. **Until the
migration runs the route answers 200 `{ available: false, ids: [] }`** (no failed request in the console): the grid shows the
important set + Others, a ★ toasts "Favourites aren't available yet — they switch on once the database is updated; nothing was
changed" and sends nothing. Client: `src/components/playground/useFavourites.ts` (one store for the page's life; optimistic, put back
on a refusal) and `Star.tsx` — on every tile (a button beside the link, top-right over the picture; shown on hover and when on,
always on the phone), in the model page's breadcrumb, in the phone's pushed strip beside Reset.

**Favourites first everywhere a model is picked:** the Workflows model node's menu (`modelMenuOptions` — "Favourites" with a ★ ·
"Important" · "Others", the group words only when there is more than one; a twin's line under its name), the sidebar's "New from a
model" picker (`pickerLead` — favourites, the important set, the curated), the Studio's Video model switch (`favouritesFirst` — the
order only; Wan 3.0 stays the default pick). Not touched: the MCP's `list_models` (the agent asks by id), the ⌘K search's order.

**Gates:** `models:page-golden` 184 → **232** (section J: the file, the twins' line, the app rows, the sections, the pickers' order,
the store on a fake database incl. the table missing, the renders; three repins — a swap row → `worker:qwen21-bfs`, the first tile's
and the list row's text now carry the line) · the walk `design/showcase/ar4-walk.mjs` (1440 + 390, light + dark; the real server's
soft ★, then favourites mocked in the page — nothing written).

## The Image mode's edit models (AR2, 2026-10-24)
Daniel, 2026-10-24: "we should have Nano Banana, we should have Grok image, we should have ChatGPT image. All of them should
be available." Three catalog models run from the Studio's Image mode (docs/STUDIO.md "Models (AR2)") through ONE system
workflow, `builtin:image-edit` (docs/WORKFLOWS.md), on the user's own key; their facts are one file,
`src/lib/imageEdit/models.ts` (`EDIT_MODELS`), held to the catalog's schemas by `studio:ui-golden` AR2:
| Model | id | picture list | settings shown (default) | prompt cites the pictures | list price (default tier) |
|---|---|---|---|---|---|
| Nano Banana 2 | `google/nano-banana-2/edit-developer` (Daniel: "keep using nano 2 not 2.1" — the carousel's model) | `images` ≤ 14 | aspect_ratio (none → "Auto", not sent) · resolution 1k/2k/4k (1k) | in words ("the first picture") | $0.028 a picture |
| Grok Imagine Image 2.0 | `xai/grok-imagine-image-2.0/edit` | `image_urls` ≤ 5 | aspect_ratio (auto) · resolution 1k/2k (1k) · quality low/medium (medium) | `<IMAGE_0>`, `<IMAGE_1>` … (its schema's own, 0-based) | $0.07 a picture + $0.01 a picture sent (its schema) |
| GPT Image 2 | `openai/gpt-image-2-developer/edit` | `images` ≤ 10 | size (1024x1024 of 14) · quality low/medium/high (medium) | in words | ≈ $0.02884 (billed by image tokens: an estimate) |
- **Grok's variant (recorded):** the brief asked for the variant that takes the most pictures (≥ 5). The "-developer" twin
  (`xai/grok-imagine-image-2.0-developer/edit`, the cheaper tier — $0.0245 a medium 1K picture) takes **3**; the non-developer
  takes **5** (both schemas read 2026-10-24) — so the non-developer one runs. One id in `EDIT_MODELS` flips it (its `max` to 3).
  Its schema + example were saved as fixtures (`scripts/fixtures/models/{schemas,examples}/xai-grok-imagine-image-2.0-edit.json`
  — the live public files, byte for byte; the snapshot already held its record, unchanged). `important.json` (AR4) still lists
  the developer twin as the Grok tile — a ★ on it does not move Grok in the Image switch (which orders by the id it runs).
- **What is never sent**: every other schema field stays at its default (Grok's num_images 1, Nano's thinking level / web search
  / seed, GPT's output format / moderation).
- **The price** is the dry run's QP1 quote on the model + the chosen settings (`src/lib/workflows/quote.ts` resolves the step's
  `model` and `inputs` from the run's inputs). The pictures are not in the quote's body (they come from the character step), so
  Grok's per-picture charge is added by the Studio in words; the row the run makes records the real charge.

## Providers (PV1, 2026-10-30)
Daniel, 2026-10-30: "in the playground section there's a lot of models … do the same thing with OpenRouter … have multiple providers
in the playground … it needs to show if it's from OpenRouter or from Atlas … everything needs to be reproducible with workflows … we
input the images, we describe them with an OpenRouter LLM, and then we generate with Atlas." Decisions (final): the provider names
QUIET (a badge + a filter in the Playground; named in History and a run's details; Feed cards and editor node headers keep model
names only); a Playground Run IS a one-step workflow run; the LLM list = the curated seven as tiles + Others with search and filters
over all of them. Design: the plan's "Slice PV1"; log `docs/changes/2026-10-30-providers-catalog.md` (+ `opus5-changes/2026-10-30-
providers-catalog/`, untracked). Builds on PK1 (`docs/PROVIDER_KEYS.md` — the registry `src/lib/providers.ts`, every key per user).

**One catalog** — `src/lib/models/unified.ts` (server): `listUnified({ all?, vertical?, kind?, query?, providers? })` = the media
models (`listCatalog` — Atlas Cloud; the curated set, every one with `all`), then the chat models (`llmCatalog.listLlmModels` —
OpenRouter; the curated seven, every listable one with `all`: 375 — the snapshot's 385 less the 10 that make pictures), then the GPU
workers (`runpod.json` — RunPod), each an `AnyEntry` with its `provider` (`types.ts`: `CatalogEntry` · `LlmEntry` {`id` "llm:<model
id>", `modelId`, name, vendor, context, vision / video / audio, structuredOutputs, free, pricing per 1M, curated?, tags} ·
`GpuEntry` {`id` "worker:<id>", "Face swap · Qwen 2.1", out image, href the Studio's Image, usdPerImage}). `kind` llm / gpu / a
media kind narrows to that provider's rows; `vertical` is the media curation's. `getUnifiedEntry(key)` by the key's prefix
(`providers.ts providerOfKey`). **The row keys** keep the prefixes the favourites table, `important.json` and the "used" counts
already speak — a catalog id, `llm:<id>`, `worker:<id>` (no migration). `GET /api/models?providers=all|atlas,openrouter,runpod`
(+ `all`, `kind`, `vertical`, `q`) → `UnifiedListAnswer` (`pricesAsOf` the media list's, `llmPricesAsOf` the chat models'); without
`providers` the route's code is unchanged (`listCatalog`; its entries now carry `provider: "atlas"`). `listCatalog` and its readers
(the editor's picker, search, charactersUses, the builtins, openRuns) are untouched. The favourites route's `known` =
`getUnifiedEntry` (any chat model can be starred).

**PG-G1 (2026-12-14) the grid's read:** `GET /api/models?providers=…&all=1&view=grid` → `GridListAnswer` (`lib/models/gridShape.ts`):
the same list with only the fields the catalogue's rows read (one price tier: the cheapest priced) + `curatedIds` (the curated set's
order, the same filters) + `shape`. 305 kB raw, 28 kB br on the snapshot (the full list: 1,202 / 105); the rows are the same. The Playground reads it once
(`usePlaygroundData` `readCatalogGrid`; a `/playground` document starts it, the library and the favourites early —
`lib/early/playgroundEarly.ts`); an answer of another shape → the full list + the curated set, as before. Without `view` the
route's answers are byte for byte unchanged; Server-Timing auth, prices, list, json, bytes on every form.

**The Playground catalogue** (`catalogView.ts` → `Catalog.tsx`; reads `?providers=all&all=1&view=grid` — PG-G1): a row (`CatRow`) has
`provider`, `kind`, `developer`, `usedKey`, `external` (was AR4's `app` — the face swap's tile opens the Studio) and, for a chat
model, `llm` {context, json, free, inPerM, outPerM}; `rowOf` dispatches to the media mapper, `llmRowOf` ("$0.75 / 1M in · $3.75 / 1M
out · your key", a free one "free · your key", the text glyph, its curated note as the line under the name, its page
`/playground/llm/<id>`) or `gpuRowOf` ("≈ $0.064 / image · your key"). Every row is "· your key" (the app's "· app" and `Billed`
are gone). The curated order = the media curation, then the curated seven, then the worker. The filters add **Provider** (one row
per provider, its count; none on = every one), **Language models** (JSON answers · Free — shown while a chat model is in play) and a
**search box on the Others head** (desktop and phone; a word filters every section and opens Others); the counts add the providers,
Text out, JSON and Free; Output gains Text. A small badge (`.pg-prov`, `data-provider`, its title "Served by …") sits beside each
tile's and list row's price. A media model's page gets the crumb chip ("… · Atlas Cloud"; the phone's id row a small one). The
cost note names its key ("$16.34 left on your Atlas Cloud key").

**The LLM page** `/playground/llm/<model id>` (`[...id]/page.tsx` → `LlmModelPage.tsx`; the pure parts `llmPageView.ts`): the
model page's frame. The fields are the llm node's OWN ports for the model (`GET /api/workflows?nodes=1&model=<id>` →
`llmPageFields`: less `model` / `parts` / `vars` / `usdOnRow`, the clip cap only when it watches video) drawn by `InputsPanel`'s
`panelOf` (`user` the Prompt slot, `system` the first Settings row, pictures / clip / sound the media groups, the numbers, the Seed,
reasoning a seg, `response_format` a mono JSON box); the footer's estimate `llmEstimateLine` ("≈ $0.003 a call · on your OpenRouter
key" — `src/lib/workflows/llmEstimate.ts`, the node's own rule without the catalog's JSON); the answer on a `TextStage` (pre-wrap;
the parsed JSON in mono; Copy; callView's facts line "finish stop · 1210 → 14 tokens · $0.0042"; Open in History); the Runs strip
of text tiles (`usePlaygroundRuns.ts`: the user's `workflow_runs` with `params.source = "playground"` and `params.model = <id>`,
the newest 60, + their one `workflow_steps` row; Realtime on both tables, a step re-selected on its event); the crumb "Models ›
Google › Gemini 3.8 Flash ★ › google/gemini-3.8-flash · OpenRouter"; "Use in a workflow" → `/workflows/new?llm=<id>`. A sound
must already be on our storage (the app uploads pictures and clips; a clip's sound is taken) — said in words.

**Runs through the engine** — a Playground Run is a ONE-STEP WORKFLOW run: `src/lib/workflows/oneStep.ts` `modelDefinition(m,
{ advanced })` (the model's visible fields as inputs — the advanced ones with `advanced`, the Run's; `inputFromField` makes Wan's
`refers [{url, type}]` and a sound slot `json`, a file input taking own-storage URLs only) / `llmDefinition(m, fields)` (one `llm`
step, `text` + `json` out) → `client.runDefinition` → **`POST /api/workflows/run-definition`** (`handlers.ts runDefinitionRoute`:
`{ definition, inputs?, id?, note?, characterId?, dryRun?, stamp?: { model, provider } }` → the run route's own order, factored as
`startRun`; no workflow id or slug — the MCP's `run_workflow { definition }` recipe; params `{ source: "playground", model,
provider }`; a preset refused; PK1's 428 `{ error, code, missing }` before any row; the segment is a reserved slug). The media page's
card id IS the run id; the row the model step makes carries `params.workflow.runId` and takes the card's place (`jobs.ts
adoptRunRows`, either order); a run that fails before any row fails its card in the run's words (a `workflow_runs` channel); the
try's **Open in History** opens `/history/<run>` — ONE run named after the model, the clip folded under it. `/playground?run=<id>`:
a generation first (as before), else a `workflow_runs` row of the user's with `params.source = "playground"` →
`/playground/<model>?run=` or `/playground/llm/<model>?run=`; on the media page `?run=` of a run id fills the form from the run's
inputs. "Use in a workflow" opens the very definition the Run sends (`/workflows/new?model=<id>&advanced=1`; `?llm=<id>` the LLM
page's). `readRunStats` ignores runs without a ref (the library's counts untouched); a Playground row has no character; since 2026-11-29 the Feed shows
it all the same (`isFeedRun`: any image / video model run — `docs/changes/2026-11-29-playground-runs.md`).

**Quiet visibility** — a shaped node names its `model.provider` (`handlers.ts shapedNode`, raw — the scrub would empty "atlas");
`useRunData` keeps `providers[id]`; `callView.CallView.provider`; the run view's step details ("Gemini 3.8 Flash · OpenRouter",
"Provider · Atlas Cloud" / "RunPod"); History's tiles read `generations.endpoint` (`WF_GEN_COLS` / `BAR_COLS`) → the lightbox's
"Provider" row; Costs "Left on your Atlas Cloud key". Unchanged on purpose: `runModel.stepLabel`, `feed/jobsView.modelNameOf`,
the editor's node headers.

**The MCP** (`mcp/tools/models.ts`; still 92 tools) — `list_models.provider: atlas | openrouter | runpod | any` (default atlas: the
media list as before, each entry + `provider`); a chat model's entry {id "llm:<id>", provider, kind llm, name, vendor, context,
reads, json, price {in_per_m, out_per_m}, free}; `model_info` on a chat model (its `llm:` key, or a bare id no media model has) →
the entry + `inputs` (the page's fields) + `run_with: { tool: "run_workflow", definition: llmDefinition(…) }`; `model_info` on the
worker → its entry, "generate_image runs it"; `run_model` refuses a chat model (pointing at `run_with` / `run_workflow`) and the
worker (`generate_image`); a job's `run` view + `provider`. docs/MCP.md "Models".

**Follow-ups (named):** History's workflow filter lists the model names of Playground runs (group by `params.source`); a
`/playground/gpu/<worker>` page is the LLM page's recipe; search could read `listUnified` for LLM hits; an app-side sound upload
(the presign route takes pictures and clips only).

**Gates:** `models:golden` 149 → 164 (E — the one list) · `models:page-golden` 238 → 290 (K — the one-step definitions, the card ↔ the
row, the one catalogue's rows / filters / counts / render, the LLM page; G — a provider only inside the badge / the filter / the crumb
chip / the key words) · `workflows:routes-golden` 269 → 292 (F′ — run-definition) · `mcp:models-golden` 114 → 130 (P) ·
`workflows:catalog-golden` 50 → 55 (E — llmEstimate.ts; G — llmEntryOf) · `editor:ui-golden` 805 → 813 (N) · `runs:ui-golden`
116 → 117 · `history:ui-golden` 89 → 90 · `feed:ui-golden` 285 → 286 · repins in `workflows:nodes-golden` (282), `quote:golden`
(80), `mcp:notes-golden` (48 — 92 tools) · `wan:golden` 7/7.

## The cards' pictures (PC1, 2026-10-31)
Daniel, 2026-10-31: "in the playground, there's like weird images … we need to have a unified system to display the models …
some images are taken from Atlas and some are just placeholders … mostly what I'm looking for is to show the input and output
right in the cards already." He designs the final pictures himself (the Claude doc "Playground model cards — design brief",
2026-10-31); this slice makes the catalogue one system today with generated family pictures and takes his WebPs later with no
code round — his files replace ours under the same names. Log: `docs/changes/2026-10-31-playground-cards.md` (+
`opus5-changes/2026-10-31-playground-cards/`, untracked).

**The rule** (pure, `catalogView.ts`, golden-pinned): a row's `picture` = the model's own file `/models/<modelSlug>.webp` if one
exists → else (part 2, below) its developer × family file `/models/<developer>__<family>.webp` → else its family's
`/models/<familySlug>.webp` → else today's chain (the account's newest still made with the model → the model's cover → none: an
audio model's waveform, a chat model's / the worker's glyph). `pictureOf(row, has)` is the designed steps (`has` = which slugs
have a file; the golden passes any set); `mediaRowOf` / `llmRowOf` / `gpuRowOf` apply it first and
fall back to the chain (`catalogRows`' `stills` stays — the safety net for a family without a file). A designed or family picture
ALWAYS wins over the account's own still (the account's results live on the model page). `CatRow.designed` = the picture is a
local file under `public/models/`; `own` / `video` keep their meaning for the chain (the account's still; a clip's still through
VideoStill). Twins share their family's picture. Stills only (no animated pictures).

**The slugs** (`catalogView.ts`; the generator names its files the same way):
- `familySlugOf(row)`: a chat model → `chat`; the GPU worker → `face-swap`; else the capability's words lower-cased, spaces →
  `-` ("Text to image" → `text-to-image`, "Image to 3D" → `image-to-3d`, "Upscale video" → `upscale-video`).
- `modelSlugOf(rowId)`: the row key lower-cased, every character outside `[a-z0-9.]` → `-`, the runs collapsed, the ends
  trimmed — `alibaba/wan-3.0-prime/reference-to-video` → `alibaba-wan-3.0-prime-reference-to-video`, `llm:google/gemini-3.8-flash`
  → `llm-google-gemini-3.8-flash`, `worker:qwen21-bfs` → `worker-qwen21-bfs`. The 789 rows give 789 distinct slugs, none a
  family's. **The provider's own 30 models** (`atlascloud/…`) take no per-model file: one would carry the provider's name in its
  path (the product never names it — the golden's §G); their developer × family file (`ascensus-lab__…`, part 2; the Wan ones
  `wan__…`) serves them. Today no row has an own file: the per-model step is reserved for Daniel's bespoke files.
- **The 16 families** (the catalog's 14 media families + chat + face-swap): `audio-to-text` 2 · `audio-to-video` 7 · `chat` 375 ·
  `face-swap` 1 · `image-to-3d` 10 · `image-to-image` 76 · `image-to-video` 113 · `reference-to-video` 30 · `text-to-3d` 4 ·
  `text-to-audio` 14 · `text-to-image` 65 · `text-to-video` 65 · `upscale-image` 2 · `upscale-video` 3 · `video-to-text` 1 ·
  `video-to-video` 21. A catalog sync that brings a new capability fails the golden's family check → one new picture.

**The manifest** — no 404 probing: `src/components/playground/modelPictures.ts` (GENERATED — `MODEL_PICTURES`, the slugs of every
`public/models/*.webp`, sorted; `MODEL_PICTURE_SET`) is what the client reads (`hasModelPicture`, the default `has`); it never asks
the network whether a file exists. The middleware's matcher skips `.webp`, so the files are served untouched (no thumb transform,
no Referer rule — `Catalog.tsx` draws `<img class="pg-pic designed">` as is; `.pg-pic.designed` centres the square source, the
22 % crop stays for the account's portrait stills). The list view's 36 px thumb is the same file.

**The pictures' rules** (the designer brief's "File rules"): square 1024 × 1024 WebP, ≤ 80 KB, no transparency needed, the content
inside an 8 % safe margin (82 px), its own background that works on the light AND the dark tile (no pure white or pure black
fields), legible at 36 px. One recurring subject, one palette, one direction (input LEFT, output RIGHT as the hero, the same
arrow on every card). No vendor marketing art; no Atlas hotlink once a family file exists. (Part 2 puts two marks in the
picture — the developer's and the serving provider's — on Daniel's word; see below.)

**Daniel's file replaces ours:** drop `public/models/<slug>.webp` (a family's name replaces its generated picture; a model's slug
adds a picture for that one model), then run `npm run models:pictures` (`scripts/models-pictures.mts`) to refresh the manifest.
The generator never overwrites a file it did not write: `public/models/manifest.json` records the sha256 of every file it wrote;
a file whose bytes differ from its record (or that has none) is a designed file — kept and reported ("designed (kept)"). A
per-model file shows only once the manifest lists it (the run above); a family file swapped in place needs no manifest change
(its slug is already listed). Commit the WebP and the regenerated `modelPictures.ts` together; the deploy serves them.

**Nothing else on the card changed**: the caption (icons → capability words), the name, the "for" line, the price with "your key",
the provider badge, the used count, the ★, the hover. No database change; the model page is untouched.

### Part 2 — the logos (2026-10-31)
Daniel, 2026-10-31, after seeing the 16 family pictures: "I like the SVGs, but can you add the logo of the provider? So it needs to
be Atlas logo, and it also then needs to be like the actual model provider. So Atlas, Byte Plus, or what else, like OpenAI for
ChatGPT, and like Qwen, and you gotta find the actual logos of these companies and make like a logo based cards." Brief:
`opus5-changes/2026-10-31-playground-cards/BRIEF-2.md`.

**Two marks per card:** the **developer's** logo (who made the model — OpenAI, Qwen, Google, ByteDance, Kling …) is the HERO; the
**serving provider's** mark (Atlas Cloud · OpenRouter · RunPod — `chat` → OpenRouter, `face-swap` → RunPod, else Atlas Cloud) sits
small in a disc top-right; the input → output drawing stays as a strip along the foot. The 16 family files stay (re-rendered with
the strip and the provider mark, their hero the drawing) — the fallback for a catalog sync that brings a developer with no file yet.

**The logos' source and licence:** `@lobehub/icons-static-svg@1.101.0` (MIT; the set Atlas Cloud's own site serves its vendor
icons from), the needed SVGs vendored byte for byte under `scripts/models-pictures/logos/` with its `ATTRIBUTION.md` — never
under `public/` (no served path names a provider). The marks are their owners' trademarks, used to say who made / serves a
model. A `-color` file where the set has one, else the mono file in the ink. Stand-ins: BytePlus → the ByteDance mark (BytePlus
is ByteDance's cloud brand; the set has no BytePlus mark); Amazon → the Bedrock mark; the provider's own models
(`atlascloud/…`, shown as the app's) → the app's own mark. **The monogram** (no logo file — always a mark): the developer word's
initials (the first letter of its first two words: "TheDrummer" → "T", "Nex AGI" → "NA"), ink, weight 700, in a thin ring.

**The rule's new step** (`catalogView.ts`; the generator imports the two functions — one table, no copy):
`developerSlugOf(developer)` — the row's developer word (`CatRow.developer`: a media model's `vendorName(vendor)`, a chat model's
vendor, the worker's maker, the brand's name for the provider's own models) lower-cased, every run outside `[a-z0-9]` → `-`,
trimmed, then the aliases (`bytedance-seed` / `byteplus` → `bytedance` · `mistralai` → `mistral` · `spacexai` / `x-ai` → `xai` ·
`moonshotai` → `moonshot` · `z-ai` → `zai` · `arcee-ai` → `arcee` · `liquidai` → `liquid` · `rekaai` → `reka` · `kwaivgi` /
`kuaishou` → `kling` · `ltx` / `ltx-2-3-quality` → `lightricks` · `meshy-v7` → `meshy` · `tripo-h3-1` → `tripo` · `krea-2-turbo` →
`krea` · `qwen-image-3-0(-pro)` → `qwen` · `hidream-o1-1-5` → `hidream` · `nousresearch` → `nous` · `sync-so` → `sync` · the
brand's name → `ascensus-lab`). `vendorFamilySlugOf(row)` = `<developer>__<family>` (two underscores: a model slug never has one).
`pictureOf`: the model's own file → **the developer × family file** → the family's → null (then the chain). Over the one catalog
the 789 rows land on 73 developer slugs — 54 with a logo, 19 drawn as a monogram (youchuan, hi3d, veed, hidream, z-image,
thinking-machines, sao10k, thedrummer, undi95, gryphe, mancer, anthracite-org, apodex, unbiased, prismml, meituan, nex-agi,
inference-net, writer) — and on 160 developer × family pairs (with Wan's six, below): the generator writes one file per pair
(176 files with the 16 families), and every row resolves to its pair's file.

**The Wan developer slug** (Daniel, 2026-10-31, on the live cards: Wan's mark on the Wan models): the 34 Wan models — 29
`alibaba/wan-…` and 5 of the provider's own `wan-…` (shown "<brand>/wan-…") — draw `wan__<family>` (six files: image-to-video
14 · text-to-video 7 · image-to-image 4 · text-to-image 4 · reference-to-video 3 · video-to-video 2) with Wan's mark as the hero.
`isWanId(shownId)` picks them on the id the product shows (`alibaba/wan-…`, or brand.ts `ownModelRest` = "wan-…" — the provider is
never spelled) and `vendorFamilySlugOf` gives them the developer slug `wan`. Why not the alias table: the developer WORD is
"Alibaba" for all 41 `alibaba/…` models (Wan, HappyHorse, Qwen-Image) and the brand's for the provider's own, and it stays so
(the breadcrumb, the search); only the picture's developer slug changes, so HappyHorse and Qwen-Image keep `alibaba__<family>`.
Why not per-model files: five of them would carry the provider's id in a served path (§G, and no file under `public/models/`
is named after a provider); the per-model step stays reserved for Daniel's bespoke files. The mark's source: the Wan-Video
organisation's GitHub avatar (github.com/Wan-Video — the logo set has no Wan icon), vendored as
`scripts/models-pictures/logos/wan.png` with its line in `ATTRIBUTION.md`. **The provider disc grows** (pictures only): 132 →
168 px, centred at (858, 166), the mark inside 80 → 112 px (the generator's `DISC`).

**What this supersedes and what it does not:** for the PICTURES only, the old rule "the provider is never shown" gives way — the
provider's mark is pixels inside a WebP (Daniel's word, 2026-10-31). The product's STRINGS still never name a provider (the
golden's §G stands: the badge, the Provider filter, the crumb chip and the missing key's words are the only places), no file
under `public/models/` is named after one, and the logo sources live under `scripts/`.

**Gates:** `models:page-golden` 290 → 321 (PC — the slugs on the brief's examples, `developerSlugOf` on its aliases and the brand,
`isWanId`, `vendorFamilySlugOf`, the rule's order on any set (model → developer × family → family → still → cover), the 789 rows
on the table's 73 developer slugs, the 160 pairs, the 34 Wan rows on `wan__<family>` (the six and their sizes), every row on its
developer × family file and none on an own file, the 16 families and their sizes, the model slugs distinct and never a family's,
the manifest sorted / unique / its bytes / every family and pair in it, nothing else (176) / = the
`public/models/*.webp` listing, every file 1024 × 1024 ≤ 80 KB (80 × 1024 bytes), no file named after a provider, the
middleware's `.webp` skip, the grid / list / phone drawing `/models/<dev>__<fam>.webp` as is; repins — H's pictures, waveform,
VideoStill and cover-Referer checks (today's chain now read on the same rows with no file), J3's swap still, J7's glyph, K4's chat
row) · `models:golden` 164 · `wan:golden` 7/7.

## By family (PG1, 2026-11-29)
Adam, 2026-11-29 (his approved prototype): the Playground lists the models **by family, newest version first**, in two views
the user picks. **Supersedes** for the catalogue's look: AR4's Important / Others sections, VT3's corner grid / list / − / +,
and PC1's pictures on the tiles (the rows keep `picture` for the model pages, Trending and Saved; `catalogSections`,
`important.json` and `pickerLead` stay the pickers'). `docs/changes/2026-11-29-playground-families.md`.

- **The families** (`src/lib/models/families.ts`, pure): a media model through the Studio pickers' rules (`videoPicker
  familyOf` / `imagePicker imageFamilyOf`) + the audio / extra rules there; a chat model by its maker + its name's first
  word (Claude, Gemini, GPT …); the GPU worker = "Face swap". In a family the newest first (the version number in the name;
  a chat model's = its release day; the plain build before a `-developer` one); twins get their id's tail
  ("Nano Banana 2.1 · References"). The families: **`PLAYGROUND_FEATURED`** (seedance, wan, nano-banana, gpt-image,
  seedream, kling — one constant) on top, then the media families, then the chat makers by their newest release.
- **A · Families list** (the default): a row per family (mark, name, "maker · N versions", Newest <version> + its price
  + its date, the kinds, ›); a click opens its versions in place (name · date · input → output · price + badge · ★ · Try;
  12, then "Show all N" past 14). **B · Family sections**: a head per family and its version cards (4, then "+N Show all").
  Favourites (the ★, the order starred) lead both. The **switch** (two icon segments, "Families list" / "Family
  sections") sits on the title row left of "Search models"; the choice is kept on the device (`localStorage`
  `rs.playground.catalog` = `{ view }`). The filters and the search apply to both: a family shows while one of its versions
  matches; a word in its name keeps every version (closed), a word in a version opens the family on the matches.
- **Dates**: an Atlas model "Added <d MMM yyyy>" = `src/lib/models/added.json` (id → day; the EARLIEST `Last-Modified` of
  its cover / schema / readme — HEAD only, 8 at a time; git first-seen of the snapshot only when no header answers; the
  first snapshot's ids with none get no date). `npm run models:added` backfills; `models:sync` dates the ids new since the
  last snapshot the same way and never changes a stored day; the daily Action commits `added.json`. A chat model
  "Released <d MMM yyyy>" = OpenRouter's `created`. **New** = dated less than 14 days ago.
- **Gates**: `models:page-golden` 320 → 308 (H, J7, K4, PC repinned for the families / views / dates; the grid, list,
  CatalogTools and tile-picture renders went) · `models:golden` 166 → 169 (added.json: format, ids, the entry's `added`;
  the llmEntryOf pin + `released`).
