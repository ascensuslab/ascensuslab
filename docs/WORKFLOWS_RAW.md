# RAW — one call, one node (the plan, 2026-10-07 morning; Daniel's words, Fable's slices)

## What Daniel said (verbatim where it matters)
"The point of this is to be able to see the exact prompt that goes into every LLM, so the prompt engineering can be
changed from what it currently is." "I don't care about prompt enhance — I want raw understanding: this specific prompt
goes into Gemini with those specific input images/video and we get out a prompt." "Everything needs to be raw. We have to
see every call exactly how it is — exactly which text gets into Gemini. JSON or not is just a matter of the prompt."
"One call is one node. It is two calls, so two nodes." "The point of the workflow is to see exactly what's happening,
and that also gives the agent agency on what it does — no prompt-enhance bullshit." "There's a script that is also
working with the Gemini prompt, so a node would also need to accept some sort of script." "The agent can also change the
script — we can build workflows from scratch." "Built-ins are templates: workflows I found working; a system library of
workflows; a user can delete them; you can save your own." "Remove Prompt enhance — that sounds like bullshit." "The old
bars: leave them until I confirm."

## The rule
A workflow shows EXACTLY what happens. Every call to a model is ONE node whose fields are the request as the provider
receives it: the system text, the user text (with its blanks), the attached files in order, the model, the temperature,
the response format. Every piece of logic around a call (building the message, checking the answer, merging, assembling
the next prompt) is a SCRIPT node whose code is in the open. Nothing a built-in does lives in code behind a name. The agent
reads and edits the same thing a person sees, and can build a workflow from scratch out of the same nodes.

## The node kinds after this change (the registry)
- `llm` — ONE chat call, on the acting user's own OpenRouter key (PK1, 2026-10-30 — the Authorization header only, never in
  the body or `request`; no key → 428 "No OpenRouter key on this account — add one in Settings › Keys."). Fields = the request: `model` (the LLM catalog, named), `system` (text), `user` (text with `{{blanks}}`)
  OR `parts` (an ordered list of `{ text }` / `{ file: <own-storage URL> }` for messages that interleave text and files —
  built by a script), `files` (attached after the text when `user` is used), `temperature`, `max_tokens`, `seed`,
  `response_format` (a JSON schema object, optional — an OpenRouter request field like the others), `reasoning`. Outputs:
  `text`, `json` (the answer parsed when it is JSON), `usd`, `tokens`, and the literal **`request`** (system + the user parts
  with file names) and **`response`** (the raw answer) — stored on the step, shown on the board and in the run view.
  NO recipes any more (the recipe code stays for the old bars until they are retired).
- `script` — NEW: a JavaScript function `(inputs) => outputs`, the code in the node, declared inputs and outputs (name +
  type), run on the server in a sandbox (`node:vm`, a fresh context, no `require` / `fetch` / `process` / `Date.now` /
  timers, a 5 s limit, a 16 MB result cap, pure). The editor shows and edits the code; the validator parses it at save and
  checks the declared ports; a thrown error fails the step with the message. The only way to the outside world is an `llm`,
  `model` or `gpu` node.
- `template` — plain text with `{{blanks}}` (the simple cases); anything with repetition or rules is a script.
- `measure`, `character`, `model`, `gpu` — unchanged. `character` outputs the character's own pictures as ports.
- `workflow` — a saved workflow used as a step (expanded at validation; a collapsible group on the board).

## The four system workflows, raw (what the board shows)
- **Video · Wan 3.0:** inputs (clip · characters · outfit? · background? · props · notes · extra · describe · analyze · settings)
  → `measure` → `character` → script **"build the who-message"** (the text lines + the clip + the pictures in order, from
  `whoMessageParts`) → `llm` **"who"** (system = ANALYZE_PROMPT verbatim; parts; Gemini 3.8 Flash; 0.2; the analysis schema)
  → script **"check the answer"** (keep 6 notes, known tokens, whole sentences — `analyze.check`) → script **"build the
  body message"** → `llm` **"bodies"** (ANALYZE_BODY_PROMPT with the scales filled; the body photos; the body model; 0.1;
  the body schema) → script **"merge"** (`mergeAnalysis`) → script **"assemble the Wan prompt"** (compose: the JOB /
  CHARACTER / PROP templates as text constants INSIDE the script, the loops per character / picture, the caps) →
  script "settings" (or a template) → `model` **Wan 3.0** → output. The `analyze` input gates the two LLM nodes + their
  scripts (`when`); off = the no-analysis prompt, as the bar does.
- **Image · Qwen 2.1:** inputs → `character` → script "build the message" (`<image1>`… order) → `llm` **"write the
  prompt"** (the swap system prompt verbatim; the pictures; Gemini; the writer's settings) → script "final prompt"
  (`swap.final_prompt`: the trigger + the continuation) → `gpu` Qwen 2.1 → output. A hand-written prompt skips the LLM.
- **Upscale · BytePlus:** `measure` → `model` upscaler (unchanged).
- **Carousel · Nano Banana:** inputs → `character` → `llm` **"read the photo"** (ANALYSE verbatim + the styles' words; the
  photo; the reading schema) → script "plan the slides" (`planSlides` + `poseSentence` + `buildSlidePrompt` → one prompt
  per slide, which picture to attach) → `model` Nano Banana (map, 4 at a time, declined → one resend) → output.
Every text constant moves from `src/lib/wan/{templates,analyze,compose}.ts`, `src/lib/swapPrompt.ts`, `src/lib/carousel/
{prompts,read}.ts` INTO the workflow JSON (system texts, user-text templates) and the scripts (the logic, ported to
standalone JS with no imports). The code files stay for the OLD BARS until Daniel retires them; the parity golden proves
byte for byte that the raw workflow sends the same requests (to Gemini, Wan, RunPod, Nano Banana) as the code path.

## The system library
The four ship as SYSTEM workflows (read-only originals, "system" in the library). A user can delete one (hidden for that
user; "Show system workflows" restores), and editing one saves a copy under the user's own name (the editor's "duplicate
to edit" becomes automatic on the first edit: "Saved as a copy — Video · Wan 3.0 (yours)"). "Run…" lists the system ones
and the user's copies. Later: a copy can be marked as the default for its slot.

## "Prompt enhance" is removed everywhere
The word disappears from the new UI, the Run sheet (an optional step's switch carries the step's own name: "who · bodies"
→ "Analyze the clip with Gemini"), Costs ("Gemini · app" for the LLM spend), the MCP's words, the docs and the old bars'
toggle ("Gemini analysis"). The LLM provider (the router) stays unnamed; the models are named.

## What a run shows
Per `llm` node: the literal message sent (system + the parts with the file names) and the literal answer; per `script`
node: its inputs and outputs; per `model` / `gpu` node: the exact request body and the files. On the board (the inspector of
a node while a run is selected) and in the run view's item detail ("what went in" / "what came out").

## Slices (Opus, parallel where disjoint; Fable integrates)
- **S1 — the script node + the sandbox** (`src/lib/workflows/nodes/script.ts`, `src/lib/workflows/sandbox.ts`, the validator's
  parse + ports, `shape` from the declared io, the MCP / routes node listing, `workflows:nodes-golden` cases; docs).
- **S2 — the LLM node raw** (`parts`, `files`, `response_format` as a plain field, `request` / `response` outputs stored on
  the step; the recipes removed from the node (the recipe functions stay in code for the bars); the catalog's
  `structuredOutputs` check; the golden).
- **S3 — the four system workflows raw** (`builtins/*.json` version 3 with the texts and the scripts ported; `builtins.ts`;
  the parity golden proving the LLM request bytes = the code path's `messageText` / the chat body, and the model requests
  unchanged; the system-library semantics in the store: hidden-per-user + copy-on-edit).
- **S4 — the UI** (the Script node on the board: a code field, ports from the declared io; the LLM node's system / user /
  parts / files / response_format visible; the run's request / response in the inspector and the run view; the Run sheet
  and the library without "Prompt enhance"; the system library's delete / restore / copy-on-edit; the old bars' toggle
  word).
- **S5 — the MCP + docs** (`list_workflows {nodes}` with `script`; `get_workflow` returns the texts and the scripts in full;
  docs/WORKFLOWS.md, docs/MCP.md, the brief's addendum for the designer).
Gates: tsc 0 · lint 0 · every golden (the parity golden is the proof) · `wan:golden` 7/7 (the code path, untouched) ·
build · the UI walk · no "Prompt enhance" string anywhere in `src/` (a grep gate).

## The contract (Fable, 2026-10-07 — S1 / S2 / S3 code to THIS; the UI and the MCP read it)

### `script` (S1) — `src/lib/workflows/nodes/script.ts` + `src/lib/workflows/sandbox.ts`
`with`:
- `code` (text, required): the source of ONE synchronous JavaScript function expression — `(inputs) => { … return { … } }`
  or `function (inputs) { … }` — evaluated as `(<code>)`. It gets ONE argument, `inputs` (the declared input ports by key),
  and returns a plain object; each declared output = `result[key]` (`undefined` → `null`). A thenable result, a throw, a
  non-object result, a syntax error = the step FAILS with the message (`Script: <message>` + the line when known).
- `ports` (json, required): `{ "inputs": [{ "key", "type", "label"?, "optional"? }], "outputs": [{ "key", "type", "label"? }] }`
  — `key` matches `KEY_RE`, `type` ∈ `OUTPUT_TYPES` (text · json · number · boolean · image · images · video · videos ·
  audio · file · files · job · any), ≤ 20 each, keys unique, no input key named `code` / `ports`.
- `<inputKey>` for every declared input: a reference or a literal (required unless `optional: true`).
The node is OPEN (`"*"`); `shape(with)` = exactly the declared ports (`shapeBy: ["ports"]`), so the validator checks the
wired keys, the required ones and the types against the declaration, and `$steps.<k>.outputs.<o>` against the declared
outputs; `shape` also COMPILES the code (`checkScript`) and reports a syntax error as a problem at `code`. Instant, free,
pure, `retryable: false` (a script is deterministic — a failure is the code's), `timeoutS` 30, `minStartLeftMs` 5 s.
`sandbox.ts`: `checkScript(code) → { ok } | { ok: false, error, line? }` and `runScript({ code, inputs, timeoutMs = 5_000,
maxResultBytes = 16 MiB }) → { ok: true, outputs, ms } | { ok: false, error, kind: "syntax" | "runtime" | "timeout" |
"shape" | "size" }`: `node:vm`, a fresh context per run (`vm.createContext(sandboxGlobals, { codeGeneration: { strings:
false, wasm: false }, microtaskMode: "afterEvaluate" })`) whose globals are ONLY `JSON Math String Number Boolean Array
Object RegExp Map Set Symbol parseInt parseFloat isNaN isFinite encodeURIComponent decodeURIComponent Error TypeError
RangeError` — no `Date`, no timers, no `Promise`, no `fetch`, no `require`, no `process`, no `globalThis` escape (the
wrapper runs in strict mode; the inputs enter as a JSON string parsed INSIDE the context; the result leaves as a JSON string
`JSON.stringify`-ed inside the context after a thenable check, is length-capped, then parsed outside). `timeout` on
`runInContext`. The step's `outputs` = the result; nothing else is stored.

### `llm` (S2) — `src/lib/workflows/nodes/llm.ts`, RAW
`with` = the request:
- `model` (the LLM catalog id; default `DEFAULT_LLM`; adaptive as today — `shapeBy: ["model"]`).
- `system` (text, `{{blanks}}` from the open fields / `vars`, as today) — optional.
- `user` (text, `{{blanks}}`) — the user message's text; attachments after it: `images` (≤ 10 own-storage pictures),
  `video` (one clip ≤ 14 s), `audio` (one sound) — the ports a model takes (slice AD, unchanged); the wire order is the
  text part, then the pictures, the clip, the sound. **OR**
- `parts` (json): the user message as an ORDERED list — `{ "text": "…" }` | `{ "file": "<own-storage URL>", "kind"?:
  "image" | "video" | "audio", "image"?: { "edge"?: n } | { "megapixels"?: x, "format": "png" } }` — for messages that
  interleave text and files (a script builds it). `parts` and `user` / `images` / `video` / `audio` are exclusive.
  A file's prep = today's transports, chosen by the entry: default picture → `prepImageForLlm` (≤ 1024 px, JPEG 85);
  `image.edge` → `prepImageForLlm(url, { edge })`; `image.megapixels` + `format: "png"` → `preparePicture` (the swap
  writer's PNG, lanczos3); a clip → `prepClipFileForLlm`; a sound → `prepAudioForLlm`. The model must take each kind
  (the shape's words); every file is the user's own.
- `temperature` (0–2; the field's default 0.7 = the transport's), `max_tokens`, `seed`, `reasoning` (`true` → the
  request's `{ "enabled": true }`), `response_format` (json, optional): EXACTLY the request field's value —
  `{ "type": "json_schema", "json_schema": { "name": "<name>", "strict": true, "schema": { … } } }` (`strict` absent =
  true; anything else refused with words; a model without `structuredOutputs` refuses it). With it the answer is parsed
  (`json`); without, `json` = the answer parsed when it is JSON, else null.
- `usdOnRow` (unchanged). GONE: `recipe` (and `job` / `notes` / `task` / `override` / `photo` / `plan`), `output`, `schema`,
  `prompt` (→ `user`). `template.ts` keeps ONLY the `text` renderer (the `wan.*` / `carousel.*` / `swap.*` renderers go).
Outputs: `text` (the answer as text), `json`, `usd`, `model` (the one that served), `tokens { in, out }`, and
- `request`: the body as sent, with each media data URL replaced by `{ "file": "<url>", "bytes": n, "mime", "width"?,
  "height"?, "seconds"? }` — `{ model, messages: [{ role: "system", content }?, { role: "user", content: [parts…] |
  "text" }], temperature, max_tokens?, seed?, reasoning?, response_format? }` — what the editor's inspector and the run
  view show as "what went in";
- `response`: `{ content, finish_reason, model, usage: { prompt_tokens, completion_tokens, cost } }` — "what came out".
Both ride in the step's `outputs` (jsonb). `minStartLeftMs`: 45 s with a clip, 15 s otherwise. One transient retry as
today. The three recipe functions (`analyzeOwnClip` / `writeSwapPrompt` / `readPhoto`) are NOT called from here any more
— they stay in code for the old bars. The estimate: the token rule on the texts + the files.

### The system library (S3) — `store.ts` + the handlers
- `hideSystemWorkflow(admin, userId, slug)` / `restoreSystemWorkflow(admin, userId, slug)` / `hiddenSystemSlugs(admin,
  userId)`: NO migration — a hidden system workflow is a MARKER ROW in `workflows` (`user_id`, `slug` = the system slug,
  `name`, `version`, `definition` = the system definition at hide time, `created_by: "system"`, `archived_at` = now);
  restore = the marker deleted. The unique index is on live rows, so a user's own copy with the same slug may exist.
- Copy-on-edit: `saveWorkflow` given `id: "builtin:<slug>"` (or the PATCH / MCP `save_workflow` on a system ref) → a NEW
  row of the user's (`created_by` user | agent, `slug` = the system slug when free, else `<slug>-2`…, the name as given,
  version 1) and the answer says `copiedFrom: "builtin:<slug>"` (the UI's toast: "Saved as a copy — Video · Wan 3.0 (yours)").
- The library (`GET /api/workflows`): `builtins[]` gains `hidden: boolean`; `?hidden=1` lists the hidden ones too;
  `DELETE /api/workflows/builtin:<slug>` = hide (200 `{ hidden: true }`); `POST /api/workflows/builtin:<slug>/restore`
  = restore; `PATCH /api/workflows/builtin:<slug>` = the copy (201 with the new row + `copiedFrom`). The words: the
  library's group is **System** (WORKFLOW_WORDS.builtinReadOnly → "a system workflow — your first edit saves a copy of
  your own"); the ref prefix `builtin:` stays (the MCP's and the presets' address).

### Words (every slice)
"Prompt enhance" exists nowhere in `src/` after S4 (the grep gate). The LLM steps carry their OWN titles (the chips and
cells: "<title> · <model name>"; consecutive steps on one model fold to "<model name> × 2"); the Video's `analyze` input
is labelled "Analyze the clip with Gemini"; the old bars' switch reads "Gemini analysis"; Costs' line "Gemini · app".

## As built (2026-10-07)
Logs: `opus5-changes/2026-10-07-workflows/{s1,s2,s3,sl,s5}/NOTES.md` (+ a patch each). The full record per slice is
`docs/WORKFLOWS.md` "As built — RAW"; the node contract there is §4 NN, the system workflows and the library §4 NB.
- **S1 — the script node + the sandbox** (`sandbox.ts`, `nodes/script.ts`; `workflows:script-golden` **115**). As contracted,
  with the containment hardened where a probe found a hole: a NULL-prototype sandbox object (a plain `{}` let
  `this.constructor.constructor("return process")()` reach the host), a WHITELIST of globals (every other name shadowed —
  `Intl` reads the clock, `FinalizationRegistry` runs later), a throw described inside the context, a per-run nonce on the
  answer, a promise guard (any promise made = "must be synchronous"). Not a defence in v1: CPU inside 5 s, memory inside the
  process.
- **S2 — the llm node RAW** (`nodes/llm.ts`, `nodes/template.ts`, `openrouter.ts` `chatBody`; `workflows:nodes-golden`
  **255**). The fields are the request; `request` / `response` on the step; the recipes, `output`, `schema`, `prompt` gone
  (named when a step still writes them); `parts` reproduces today's four LLM calls byte for byte; the template node is text
  only. `parts` with `image.megapixels` absent = 1.0 (the swap writer's own figure — S2's call).
- **S3 — the four system workflows RAW** (version 3: `builtins/{video,image,upscale,carousel}.ts` — the JSON files became TS
  modules so the texts are IMPORTED — + 10 scripts in `builtins/scripts/<slug>/*.js` bundled by `npm run workflows:scripts`
  into `scripts.generated.ts`; `workflows:builtins-golden` **243**, `workflows:parity-golden` **379**). Video: measure →
  character → script → llm "Who is who" → script → script → llm "Body sizes" → script → script "Assemble the Wan prompt" →
  script "Video settings" → model Wan 3.0; Image: character → script → llm "Write the prompt" → script → gpu Qwen 2.1;
  Carousel: character → script → llm "Read the photo" → script → model Nano Banana 2 (map); Upscale: measure → model. The
  LLM requests are today's byte for byte; three pinned differences (a script's refusal reads "Script: … (line N)"; a failed
  body-size call's sentence has no reason; a slide without its pose is refused before any row).
- **SL — the system library** (`store.ts`, the handlers, `[id]/restore/route.ts`; `workflows:golden` **330**,
  `workflows:routes-golden` **197**). Hide = a marker row (the slug index is partial, so no migration); restore = the marker
  deleted; copy-on-edit = `saveWorkflow({ copyOf })`; `GET ?hidden=1`, `DELETE builtin:<slug>` = hide, `POST …/restore`,
  `PATCH builtin:<slug>` = the copy (201 + `copiedFrom`).
- **S4a — the editor + the run view** (`editor:ui-golden` **737**, `runs:ui-golden` **85**): the Script node (ports from
  `with.ports` client-side, a mono code box + ports tables in the inspector), the LLM node's fields as the request (System ·
  User or parts · Response format · Temperature · Reasoning …; no lock, no recipe), every node leads with its title, "what
  went in / what came out" folds (`runs/callView.ts` + `CallBlocks.tsx`) in the inspector while a run is on the board and in
  the item detail, system workflows editable with the first save a copy (the toast + the address moves to the copy), the
  run view's cells "<title> · <model>" and the folded chip line.
- **S4b — the library + the Run sheet + the sweep** (library-ui **179**, run-sheet **94**, feed 50, history 39, the Studio /
  Bulk / Costs goldens unchanged): the System group with Hide / "Show system workflows · n hidden" / Restore, the Feed's menu,
  the Run sheet's switch card titled by its input's label + the model, the folded header chips, "+ Gemini 3.8 Flash ≈ $0.01 ·
  app", "read by Gemini"; the old bars' words swept ("Gemini analysis") with no behaviour change; `grep "Prompt enhance" src/`
  = 0.
- **S5 — the MCP + the docs** (`src/lib/mcp/tools/workflows.ts`; `mcp:workflows-golden` **155**; **71 tools**).
  `get_workflow` = the definition whole + `calls` / `scripts` / `line`; the steps named "<title> · <model>", consecutive
  calls on one model folded ("Gemini 3.8 Flash × 2"); `get_run` / `wait_for_run` lift an llm step's `request` / `response`
  and give a script step its `inputs`; `save_workflow` on a system ref = the copy; `delete_workflow` (hide / archive, with
  `confirm`) and `restore_workflow`; `list_workflows { include_hidden }`; the script node's rules for the agent in one sentence
  (pinned to the sandbox's globals). The old switch's name and "built-in" are gone from `src/lib/mcp`; docs/WORKFLOWS.md,
  docs/MCP.md, the changelog and the designer's `RAW_ADDENDUM.md` written.
- **MF (the same day, after the agent's first real runs)**: the model node's start floor = 45 s + 10 s per file to send, capped
  at 110 s — a multi-file Wan step is started by the tick / the run route, never inside `wait_for_run`'s 48 s (where two of the
  agent's runs died mid-upload with "Ran out of time sending the files").
- **Fable's glue applied across zones**: the `code` widget (`WIDGETS` in types.ts; the script's `code` field carries it);
  `fieldProblems` called by validate.ts (rule 4b — the llm's user-or-parts rule, its response format, its numbers reported
  at Validate, not first at the run); the listings' sentence for a node whose ports are its own declaration ("Its ports are
  the ones its `ports` field declares …" in handlers.ts and the MCP).
