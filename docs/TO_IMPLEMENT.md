# To Implement — parked features (designs ready, build on Daniel's go)

## Parked 2026-11-06 — the event log's outcome (WD1, `docs/TEAM.md` "Who did it (WD1)")
- **The app's rows record the ATTEMPT, not the outcome** (`account_events.status` null for source `app`): the routes share no wrapper
  that sees the answer, so the session gate notes a write before its handler runs. A shared route wrapper (or a status written back by
  the handlers that matter — the run, the Library, the keys, the members) would add the outcome and the body's ids; the MCP's rows
  already carry 200 / 400 / 500. Also open: `save_to_wardrobe` (act.ts) stamps no `uploaded_by` yet.

## Parked 2026-11-05 — the team seat's accept step (EM3 → EM4, `docs/TEAM.md` "The Members page")
- **An accept step for a team seat** (pending invites + a page) — Daniel 2026-11-05: "or it will only add if they accepts". Since EM4
  (2026-11-09) the box seats at once, with no accept: a login that exists gets the seat + "You're on <team>"; an address with no login
  gets a login made for it + the seat + "You're invited to <team>" (its first password in the email). `npm run login:make` stays for a
  login with no team.

## Parked 2026-11-01 — TH3, the new Trend Hub edit surfaces (TH2's follow-ups, `docs/TRENDING.md` "Trend Hub both ways (TH2)")
- **TH3 — the edit surfaces**, designed with the features session on top of TH2's writer `POST /api/trending/hub` (the allow-list
  already takes every call of the agency's contract §2 — `docs/changes/2026-11-01-trend-hub-two-way.md`): add a trend by link
  (`PUT /api/trends`), tags (`tag`, the tag catalogue for admins), assign models (`assign`), followed profiles (add / delete / note /
  assignModels / watch / retry / scrapeHighlight), account types (create / rename / members / models / order / personal / follow /
  notes), model briefs (brief / star / typeNote / example / type / addOther / editOther). Each surface: optimistic at most, the
  webhook the truth; the 428 → `useCopyData.toastHubRefusal` (the words with "Settings" → `/settings#hub` — ST1).
- **The MCP as the person:** `mark_done` / `unmark_done` / `mark_trending` (the connector acting for its token's user) still write
  through the app key (today's path). Routing them through `hub.ts asPerson` when the token's user is connected is a small change in
  `src/lib/mcp/tools/trending.ts` (its own slice — the MCP golden pins those tools).
- **A quiet "as the app" hint** in the lightbox's For row when the person is not connected (TH2 shows nothing there: no cheap state
  read was at hand) — the mark route's answer already says `via: "hub" | "app"`.
- **A dev callback** registered by Adam on the CRM (e.g. `http://localhost:3005/api/agency/oauth/callback`) would let the sign-in run
  end to end from a dev server; today only the production callback is accepted.

## Parked 2026-10-31 — model briefs in the UI (SY1, `docs/TRENDING.md` "The mirror (SY1)")
- The agency's model briefs (`/api/v1/model-briefs`: per country + model — the brief, notes, its account types, other good
  accounts) are STORED since SY1 (`trending_model_briefs`, the row as received in `raw`, kept in step by the hourly mirror and
  the `model_brief.*` webhook). No reader yet: where they show (a character's page beside its agency names? the Account types
  section? an MCP tool?) is Daniel's call. The table is service role only — a reader through the service role needs no
  policy; a signed-in select would add one.
- The Account types section now lists the agency's CRM types (DE · IT · ES · NO · BR, empty placeholders today) — if Daniel
  wants them hidden until they hold accounts, that is a reader rule (e.g. leave out a type with no accounts and no models),
  not a mirror rule.

## Parked 2026-10-31 — the Workflows tab (Daniel: "such a mess, I never use it, it doesn't seem useful")
- A candidate slice. Nothing touched. Before any work: ask Daniel what he wants the tab to be (or whether it goes) — the
  editor is the library and a run starts from its Run popover (`docs/WORKFLOWS.md`), so "the tab" may mean the list, the
  editor, or both.

## Provider keys — PK1's follow-ups (2026-10-30, `docs/PROVIDER_KEYS.md`)
- ✅ DONE 2026-10-30 (slice HK1, `docs/changes/2026-10-30-housekeeping.md`) — **PK1 F — after the app AND the worker run
  PK1 in production:** `supabase/phase-bt-drop-atlas-keys-view.sql` drops the transitional view `atlas_keys` (Fable applies
  it after the deploy); the alias routes `/api/account/atlas-key` + `/atlas-balance` are deleted (nothing in the app called
  them).
- **Old rows' payer:** the run view and Costs read the LLM / GPU money of runs made before PK1 as "your key" too (the app
  paid them) — the copy started with no such runs; a "before PK1 → app" rule if old runs ever matter.
- ✅ DONE by PV1 (637b245, 2026-10-30) — **The provider in History and a run's details** ("· OpenRouter") and the
  Playground's provider badge.
- **A RunPod key per worker:** the key form asks one endpoint per worker of runpod.json (one today); a second worker = one
  more field, no migration.

## Hairline — not in R1 (parked, named — docs/HAIRLINE_PLAN.md §7, 2026-10-12; recorded by U8 2026-10-13)
- **The invite store + the sign-up route** — replaced by EM1 (2026-11-05: invite by email from a team's Members box; U7's invite-code
  view and `/auth/invite` removed — `docs/TEAM.md` "Emails (EM1)").
- **Custom SMTP + the token-hash email template** — the SMTP ✅ EM1 (Resend, Fable's config); the token-hash RECOVERY template still
  open (the PKCE recovery link works only in the browser that asked for it — `docs/TEAM.md` "Emails (EM1)" › Limits).
- **The voice player** — ✅ VO1 (2026-11-01, `docs/changes/2026-11-01-agency-voices-vo1.md`): the agency's voices play on a
  character's page (one tile per voice for her agency names; the cards' "Voice" chip); the asset role (her own recording)
  still later. **VO2 — parked for the Seedance templates round** (the Seedance pane is locked until its templates are
  designed): **"Her voice"** = the agency's sample into the Seedance `@Audio 1` slot (today a ≤ 3 MB data URL from a file —
  `useStudio.ts:686` `setVoice`; the sample would be fetched server-side and handed as a data URL, or copied under the agency's key
  `voiceovers/samples/<id>.mp3` on our storage); **"Say this…"** → `POST /api/v1/voices/speak` `{ model, text, voice_id?,
  tone, member: { name, email }, purpose: "seedance" }` (≤ 1 000 characters; `400 unsafe` → its `error` shown as is; the
  agency's credits pay); an MCP tool `speak_as` later (repins the 92).
- **Seedance / transcribe** — not in the toolset yet (a talking or lip-synced clip needs Seedance 2.5; content rules).
- **The Vercel / Supabase Pro plans** — at the commercial step (E6), with the subscription billing path (D5).
- **The worker as the default (R2)** — E5 built Trigger.dev behind `WORKFLOWS_WORKER=trigger`; the minute tick stays the net.
- **WASM scripts** — the Script node stays `node:vm` (D6) until scripts move to a WASM interpreter or the worker (E6).
- **The subscription billing path** (app-billed generation, a pooled key + a margin — not designed, parked by Daniel).
- **The step-by-step task flows the designer listed** (round 7).
- **After R1, on Daniel's word:** drop migrations for any retired table (plan §3 — `bulk_batches` / `bulk_items` stay: the
  MCP's carousel batches write them); the in-app agent A3 (R2).

**2026-10-06 — Board and Describe removed** on Daniel's decision ("completely remove the Describe and
Board features, remove them completely from live and any connection to them, they are useless"): the
/board and /describe pages and their API routes, the dock items, History › Describes, the describe lines
in Costs and the spend chip, Send to Board (Studio lightbox, batch monitors) and the Describe › Studio
Notes hand-off are gone; the tables go with `supabase/phase-am-drop-board-describe.sql` (Daniel runs it).
The Board's origin, **MotionBoard**, lives on as a local tool outside the app (`~/Projects/motionboard`).
Items below that mention the Board or Describe are history.

## 0. SKY worker: silent driving videos crash the job — ✅ SHIPPED 2026-08-26 · MOOT 2026-09-24

**SKY was removed from the app 2026-09-24** (the Studio Video tab is now
Wan 3.0 character replacement on Atlas — see REPORT.md). Everything in
this section is history; nothing here needs doing.

**Shipped exactly as designed below** via Daniel's vast.ai box: handler ffprobe
→ `_has_audio` flag → builder drops the output node's optional `audio` input.
28/28 offline tests (flag False changes ONLY the audio link; True/absent =
byte-identical graph). Image patched + pushed (digest 64305d55…); OWNER
endpoint `pqsh8ifjsf22qs` template `h8k41st8de` re-saved env-verbatim +
drained 0→8; AGENCY endpoint `5ht3w7dyd03cvy` (template `eungvfejwc` — now
documented) re-saved, drain deferred past a live batch. Verified live: a 3s
silent lavfi clip — the guaranteed crash — COMPLETED in 5.3min, output has no
audio stream, audio path untouched. The app-side ffmpeg alternative (§ below)
is now moot. sky_api/ on disk is the patched source of truth (no git there).

### (historical design, now shipped)

**Bug:** a driving video with NO audio stream fails the whole SKY job at the
very END of the run (GPU burned, then refunded): output node
`VHS_VideoCombine` ("255") statically links `audio = ["274", 2]`; VHS's
ffmpeg audio-extract dies on a silent source → `workflow failed: VHS failed
to extract audio…`. Hits the MotionBoard→Videos flow whenever board clips
are silent. Workaround until deployed: use clips WITH audio.

**Fix (designed + reviewed, ~20 lines, comfyui-test-bench/sky_api):**
`audio` is an OPTIONAL VideoCombine input (node_schema.json; scail_api's
combine ships without it) — so:
- `handler.py`: after staging inputs (~L225-230), ffprobe the staged video
  (`ffprobe -v error -select_streams a -show_entries stream=codec_type -of
  csv=p=0 <path>`, 30s timeout, fail-OPEN to today's behavior) →
  `sky["_has_audio"]`; add the flag to the build log line.
- `builder.py` `build()`: `has_audio = p.pop("_has_audio", True)` (pop
  BEFORE unknown-param validation), then when False:
  `wf[N_OUT]["inputs"].pop("audio", None)`. Silent in ⇒ no audio track out;
  sources with audio byte-identical to today. Don't touch WAN injection
  (600 between 292→289) or the derived-node guard.
- `test_local.py`: flag-False drops the key (rest byte-identical);
  flag-True/absent keeps `["274", 2]`; flag never leaks into the graph.

**Deploy:** the code-only patch path (deploy/patch_images_20260806.sh as
template): pull sky-api:latest → docker cp handler.py+builder.py into
`/sky/` → commit → push; then the rollout dance on BOTH endpoints —
saveTemplate on `h8k41st8de` (resend env verbatim) + drain `pqsh8ifjsf22qs`
8→0→8, AND the agency endpoint `5ht3w7dyd03cvy` (template id undocumented —
read via RUNPOD_API_KEY_AGENCY). **BLOCKER: the old build box
(159.48.242.1:35139/35486/35075) is dead — Daniel spins a fresh Docker box
(~130 GB disk, docker login diobrando0) when he has time.**

**Verify:** `python3 sky_api/test_local.py` offline; then the bug IS the
version probe — a 3s silent lavfi clip on R2 through /api/video fails on
the old image, completes on the new one with NO audio stream in the output;
one audio-carrying job to confirm AAC still passes through. Full recipe in
the 2026-08-20 plan (joyful-nibbling-kahan.md).

**App-side alternative (discovered 2026-08-23):** the "nothing app-side can
help" assumption above is WRONG — `/api/board/trim` already runs a real
`ffmpeg-static` binary in production (Vercel Fluid Compute; see
`next.config.ts` `outputFileTracingIncludes`), reading straight from an R2
URL and writing a new object back. So a pre-submit "add silent audio"
normalize (`anullsrc` + `-c:v copy`, sub-second, +~5 KB) is buildable with
NO build box: detect a missing audio stream at the video submit paths and
remux before SKY sees the clip. Daniel parked it for now (manual local
fixing instead); it becomes redundant once the worker fix ships. Related
latent flaw: the board trim's `-c:a aac` cannot conjure audio from a silent
source, so a trimmed silent clip stays silent — and trimming an
audio-fixed clip DROPS the track (re-encodes from the source).

## 1. WAN character LoRAs in sky videos — ✅ SHIPPED (Phase X) · RETIRED 2026-09-24
**Retired with SKY on 2026-09-24:** the SKY `/api/video` is gone (the
route now serves Wan 3.0), and the template fields `wan_hf_url` /
`wan_strength` are no longer read or written (the DB columns stay). Wan
3.0 takes a character as pictures (face, body, expression sheet,
outfit), not as a LoRA.
App + worker + rollout all went live (`/api/video` wanLoraUrl/wanLoraStrength,
builder.py node-600 injection, image pushed via patch_images_20260806.sh).
Historical design kept below for reference.

### (historical design, superseded by the shipped Phase X)

Per-character WAN LoRAs from HF URLs applied to video generations.
Placement verified against the baked graph; full plan below.

**Graph insertion (confirmed):** new `LoraLoaderModelOnly` (node id "600")
BETWEEN 292 (motion LoRA — end of the existing stack: 278 UNETLoader → 279
lightx2v distill ×1.0 → 292 Running motion ×0.2) and 289
PathchSageAttentionKJ. Reasons: character LoRA last in the stack (krea
convention, distill strength untouched); weight merges complete before the
attention patch (289) and sampling wrap (95 ModelSamplingSD3); that single
model path feeds ALL samplers (18/19/63/192) so one insertion covers every
segment/pass.

**Worker** (comfyui-test-bench/sky_api): port krea's `fetch_custom_lora`
into handler.py (HF-only regex, 2 GB cap, → `models/loras/_custom/` — same
dir layout as krea, verified); builder.py params `wan_lora_url` +
`wan_lora_strength` (default 1, |s| ≤ 3), inject node 600 + rewire
`289.model`, absent → byte-identical graph; test_local cases.

**Image delivery:** sky build cache is gone (old box dead) — use
pull-patch-commit on the build box: pull sky-api:latest (~70 GB down),
`docker cp` builder/handler/base_workflow into `/sky/`, commit, push (only
the small layer uploads). Then the rollout dance: GraphQL `saveTemplate` on
`h8k41st8de` (resend env verbatim), drain `pqsh8ifjsf22qs` 8→0→8, version
probe (width=63 error text changes with the /32 snap that ships in the same
image: "…(snaps down to /32)…"). Bonus: that same push bakes the /32
dimension fix worker-side.

**App:** /api/video accepts `wanLoraUrl`/`wanLoraStrength` (HF_LORA_RE +
live checkHfLora pre-deduct), passes `wan_lora_url`/`wan_lora_strength` in
the sky object, persists in params; video tab gets an optional
"Character WAN LoRA" field (URL + strength, character quick-fill). Later:
template integration for bulk-video.

**Needs from Daniel at build time:** a PUBLIC HF URL of a WAN character
LoRA for the E2E (worker has no HF token at runtime by design — private
repos won't download).

## 2. 14-day retention

See `docs/RETENTION_14D_PLAN.md` — parked until storage costs real money
(7.7 GB as of 2026-08-02, inside R2's 10 GB free tier).

## 3. Smaller parked items

- ~~**SKY worker /32 snap baked in**~~ — **MOOT 2026-09-24**: SKY was
  removed from the app. (The builder.py + base_workflow.json fix was
  written & tested in comfyui-test-bench/sky_api to ship with the next
  sky image push, e.g. the WAN LoRA one above; whether it did is not
  recorded here.)
- ~~**t2i face detailer**~~ — **DROPPED 2026-08-22**: Daniel removed the face
  detailer (and faceswap) from the product entirely, so there is no i2i version
  left to port. See the banner on `archive/docs/PHASE_T_FACE_DETAILER.md`.
- **Bulk-video mode — ✅ SHIPPED 2026-08-19/20 (Phase Z6/Z7) · REMOVED
  2026-09-24 with SKY**: the /bulk Videos mode (video+image pairs → SKY,
  per-pair res/fps) is gone, with `/api/bulk/batch-video`,
  `/api/bulk/generate-video` and the Board's "Send bundles → Videos"; old
  video batches stay viewable but can't be re-staged. MotionBoard stays at
  /board as "Board" (drop, trim, bundles, Send to Bulk ▸ frames/images).
  Successor: the Bulk Wan clips mode (§4, done 2026-09-25). See
  REPORT.md.
- **Moot — image pipeline removed 2026-09-26** (archive/image-pipeline/README.md, tag `image-pipeline-final`). (The file moved to `archive/image-pipeline/workflows/` with the edit still uncommitted.)
  **workflows/krea2_raw_i2i.json stray edit** — uncommitted working-tree
  change `er_sde` → `erw_sde` (invalid sampler name, harmless since the
  app always patches the sampler). Daniel to revert or keep.

## 4. Wan 3.0 video — v2 (v1 = the Studio Video tab, shipped 2026-09-24)

v1 is the Studio Video tab (REPORT.md, "2026-09-24 release"; the
contract is `docs/WAN30_PORT.md`). The first v2 round shipped
2026-09-25: Characters + Bulk Wan 3.0 mode (REPORT.md, "2026-09-25
release"; the contract is `docs/CHARACTERS_BULK_WAN.md`), followed the
same day by the account-wide wardrobe (2026-09-25b) and dev mode —
images off in production (2026-09-25c) — local until Gate 4 runs and
the push. Each item below on Daniel's go:

- **Bulk Wan mode — ✅ DONE 2026-09-25.** Bulk's third mode, "Clips ·
  Wan 3.0": one saved character × up to 50 clips (`MAX_WAN_CLIPS`), one
  Wan 3.0 video per clip on the user's Atlas key (0 credits). Shared
  notes / extra instruction / settings with per-clip overrides (notes,
  extra, length); a batch-wide "Analyze every clip with Gemini" toggle
  (≈ $0.01 a clip, app spend); the batch keeps a snapshot of the
  character. Routes `/api/bulk/batch-wan`, `/api/bulk/analyze-wan` and
  `/api/bulk/generate-wan` (the last through `startWanJob`,
  `src/lib/wanStart.ts`, shared with `/api/video`); the engine's two Wan
  phases (3 analyses, then 2 submits in flight; a failed generation is
  re-sent only by "Retry n failed"; a 428 stops the loop); monitor,
  History › Batches and Costs lines with the "on your Atlas key" note;
  "Reuse these inputs in Bulk"; time budgets for reconcile and the
  cron. It came with **Characters** (the `characters` +
  `character_assets` tables, `/characters` and `/characters/[id]`, the
  Studio › Video picker). Needs `supabase/phase-ab-characters.sql` and
  `supabase/phase-ac-bulk-wan.sql` (Daniel applies).
- **Board bundles → videos — ✅ DONE 2026-09-25.** "Send B# clips →
  Bulk · Wan" in the bundle popover (the bundle's videos only) and
  "Send to Bulk · Wan clips" for an all-video selection open Bulk in
  clips mode; more than 50 clips are refused, never truncated; clips
  over 15 s go with a warning; a card remembers its length
  (`card.seconds`). The board hint now ends "selected clips → Bulk ·
  Wan 3.0". Old boards still store each bundle's SKY `resolution` /
  `fps`, not shown and not editable.
- **An Analyze-only cost record** — `/api/video/analyze` persists
  nothing (by contract). Its OpenRouter cost (≈ $0.01) reaches Costs
  only as `params.analysisUsd` on the row a Generate creates, so an
  Analyze that is never followed by Generate is recorded nowhere.
  (Bulk's analyze-wan keeps its cost on the item,
  `bulk_items.params.analysisUsd`, shown in the batch monitor; Costs
  still counts only what reached a completed generations row.)
- **Handoff §9, vague changes — prompt tweak pending Daniel's OK.** When
  the notes leave a change open ("change the wall colour of the
  stores"), Gemini writes it open too, with no colour named (WAN3.0 run
  `runs/2026-09-24_17-53-35`). The fix is one line in the analysis
  prompt ("choose a concrete value when the user doesn't"). The prompts
  are copied verbatim, so the change is made in the WAN3.0 folder
  (`analyze.prompt.txt`) and re-synced — the procedure is in the
  `src/lib/wan/templates.ts` header. After it,
  `scripts/wan-analysis-dryrun.mts` differs from its recorded run on the
  prompt lines; that is expected.

### Follow-ups from the 2026-09-25 release (each on Daniel's go)

- **Moot — image pipeline removed 2026-09-26** (archive/image-pipeline/README.md, tag `image-pipeline-final`).
  **Characters ↔ templates / LoRA, and Krea images on the character
  page.** `characters.template_id` (a nullable link to `templates`) is
  reserved for this and read or written by nothing yet; the character
  page lists only the Wan videos made with the character.
- **Atlas upload-URL caching per batch.** Every clip of a Bulk Wan
  batch uploads the character's pictures to Atlas again (v1's path,
  proven). Cache the Atlas URLs per batch once their lifetime is known
  — or try the direct-R2 refers (`WAN_REFERS_DIRECT_R2` in
  `src/lib/wanStart.ts`, still `false`, untried).
- **Per-item paid retry.** A failed Wan generation is re-sent only by
  the monitor header's "Retry n failed", which re-sends every failed
  clip of the batch; the per-row "retry" chip is hidden on Wan rows (it
  would be a paid action from a row chip). A one-clip resend needs its
  own engine path.
- **A refill button for a picked character.** Studio › Video keeps the
  pictures it has when the character is edited after it was picked (no
  automatic refill, so per-job overrides survive), and picking the same
  option again does nothing — today a refill is "— none —", then the
  character.
- **Design pass — ✅ DONE 2026-09-26 (the Stone redesign, §5 below).** (the design agent) over the Characters pages and
  Bulk's clips mode: this release used the existing components and
  classes as they are, by decision.
- **The two-tabs submit race.** Two tabs running one Bulk Wan batch can
  submit the same clip twice (two paid predictions) and analyze it
  twice (both Gemini calls paid; the stored analysis is the first). The
  engine's guard is per tab; a server-side item claim would close it.

### Follow-ups from the wardrobe (2026-09-25b) and dev mode (2026-09-25c) (each on Daniel's go)

- **Moot — image pipeline removed 2026-09-26** (archive/image-pipeline/README.md, tag `image-pipeline-final`). Images come back only as a new pipeline (new model, to be researched).
  **Images return.** Today the Krea image features (Studio › Image,
  templates, Bulk Images / Video frames, Carousels) need an allowlisted
  email AND `profiles.dev_mode` on. To bring them back for everyone,
  either remove the gate — the `requireDevMode` calls in the 12 routes
  (listed in REPORT.md "Dev mode (2026-09-25c)"; the gate lives in
  `src/lib/devModeServer.ts`) and the UI's `useDevMode().images`
  checks (or make `images` always true) — or flip the default (on
  unless an account opts out). Flipping `profiles.dev_mode`'s column
  default alone does nothing: the allowlist is checked first. For one
  account, no code: put its email on the allowlist and switch dev mode
  on in the account menu.
- **Moot — image pipeline removed 2026-09-26** (archive/image-pipeline/README.md, tag `image-pipeline-final`). (Dev mode and its allowlist are gone.)
  **A per-user allowlist UI.** The allowlist is env only
  (`DEV_MODE_ACCOUNTS`, server-only; when set it replaces the built-in
  two emails, and a change needs a redeploy). Managing it from the app
  needs a stored list (a table or a profiles column written by the
  service role) and an admin surface — the plan's "Not doing".
- **Wardrobe search — ✅ DONE 2026-09-26** (the Stone wardrobe window searches every folder by name
  or folder; "Move to…" is the keyboard-free move). Was: the finder has folders (tree, New folder…,
  Rename…, drag to move) and no search; a big library needs a name
  filter (and keyboard moves — today a drag is the only way).
- **Moot — image pipeline removed 2026-09-26** (archive/image-pipeline/README.md, tag `image-pipeline-final`). (The Board's image sends and the toggle are gone.)
  **Board re-init on toggle.** The Board module reads its Bulk sends
  (`sendVideosToBulk` / `sendImagesToBulk`) once at init, so a dev-mode
  toggle while on the Board applies only after a reload (the toast
  says "reload other tabs"). Re-init the board, or pass a getter that
  reads the flag at click time.
- **The Ledger header chip on image rows — MOOT 2026-09-26** (the LedgerDrawer is gone with the
  Stone redesign). Was: with dev mode off, the
  LedgerDrawer's header "Reuse exact inputs" chip stays visible but
  disabled on an image row (hiding it would shift the bar); hide or
  replace it in the design pass.

## 4b. Hardening noted in the 2026-09-26 cleanup (slice 3)
- **Moot — Describe removed 2026-10-06** (the route is gone).
  **`/api/describe/prepare` fetches any https `imageUrl` a signed-in user sends** (then re-hosts it on
  R2 for Describe). Restrict it to our own storage host (`storage.realstagram.ai` / the R2 public URL) or
  to a presigned upload, like the video routes ("own-storage URLs only reach ffmpeg"). Small, on Daniel's go.

## 5. After the redesign (Stone, 2026-09-26) — each on Daniel's go

The Stone redesign (`docs/REDESIGN_2026-09.md`, "As built (2026-09-26)") left these open:

- **Folder chip at 100+ folders.** The Outfit row's folder list is a plain scrolled list with a
  search input (the contract said "no virtualization"); virtualize it once a library passes a few
  hundred folders.
- **ETA refinement.** The monitor's "about N min left" = mean elapsed of the done items × ⌈remaining
  ÷ `WAN_SUBMIT_PARALLEL`⌉, "—" until one is done. Weight by each clip's length / resolution, and
  count the Gemini step separately.
- **Per-clip prompt editing in Bulk.** Studio edits the composed prompt per job (`promptOverride`);
  Bulk's per-clip sheet has notes / extra instruction / length only. The server path exists
  (`checkPromptOverride`); the item would need to carry the override.
- **Props in the wardrobe finder.** Props are per job / per batch uploads today; a saved prop library
  (a `wardrobe_items` kind "prop", or its own table) **needs a migration**.
- **Per-item retry.** "Retry" re-sends every failed clip (`retryLoop`); a single-clip retry needs an
  engine entry point (and stays paid on the Atlas key — confirm before sending).
- **Moot — Board removed 2026-10-06.**
  **"Send to Board" for a single History video.** The lightbox rail in the design has it;
  `SendToBoardChip` is built on a batch engine, and there is no single-item board import from History
  yet (Studio's lightbox has `SendToBoard`).
- **Character filter pills for old rows.** The Studio's pills read `params.job.characters[0].name`
  (or `params.characterId`); older Wan rows have neither. Backfill from `generations.character_id`
  (a one-off service-role update of `params`), or read the character by `character_id` in the feed.
- **The designer's light theme.** The light values are provisional; the designer's final set replaces
  ONE block — `[data-theme="light"]` in `src/app/stone.css` — no component changes.
- **DONE 2026-09-26 (route deleted in the cleanup) — `/next/stone` before a public launch.** The dev page of the kit is public to any signed-in user:
  put it behind dev mode or remove it.
- **A Wan batch is marked done only by its monitor.** Seen in Gate 5 (2026-09-26): both items had
  completed, but `bulk_batches.status` stayed "running" until the monitor page ran its settle → done
  PATCH. Move that flip server-side (the reconcile sweep or `/api/webhooks/atlas` can mark a batch done
  when its last generation settles), so History › Batches and the dock's "Batch monitor" link are right
  without a visit.

## The runner on a worker (scale — Daniel, 2026-10-07: "think about this platform as if it had 100 users daily")
Today a run is advanced inside whatever short-lived function is running (the MCP request ≈ 60 s, a webhook 120 s, the
minute tick / the run route 300 s) with a lease per run and a time FLOOR per step (a paid node 45 s; the model node 45 s +
10 s per file it sends, ≤ 110 s; an LLM call 15 / 45 s). The ceilings: no step may hold our server over 300 s; a step
left behind idles up to a minute for the tick; ONE tick serves every due run (the head gets 120 s, the rest share). The
first real symptom: "Ran out of time sending the files" when a multi-file Wan step started inside `wait_for_run`'s 48 s
(fixed by the model node's floor the same day).
The move, when a ceiling is near (or at ~100 daily users): a worker with no clock calls `advanceRun(admin, runId,
{ budgetMs: ∞ })` in a loop per due run — Inngest or Trigger.dev on Next.js (a day), or a container polling
`next_wake_at`; the tick stays as the net. Nothing in the engine changes: the runner is already "advance this run with
this budget". Then the floors can go (or stay harmless).

## Parked 2026-10-24 (Adam's review — Daniel: "we do it later")
- **Making character sheets in-app** (face · body · expression · solo · full sheets generated by the best model, Adam's
  ask 5): after AR1 lands and the per-model sheet preference is known. Briefs for the rest: opus5-changes/2026-10-24-adam-review/BRIEFS.md.
- **Merging duplicate characters** (one person = one character; a body-only set becomes a sheet, not a second character).

- **SO1 follow-ups (2026-10-28 — Save your own outputs; not in the slice, each on Daniel's word):** a saved mark on the
  Feed's tiles and an `In:` row in the Feed's lightbox; drag an output tile onto a Saved folder; History's lightbox
  `Save to…`; a folder's outputs on Trending's profile pages; saved outputs as a Studio source; the Saved outputs' names /
  ids through `useFeedRuns` (today the row's own, as the Trash — no Open workflow row). docs/SAVED.md "Not done / open".
- **PI1 follow-ups (2026-10-28 — a picture of a post by itself; not in the slice, each on Daniel's word):** Recreate's
  slide-1 rule (a set of POSTS — AR3; a picture saved alone is not a Recreate input); picking single pictures in
  Trending's grid (the tile is the post — a picture is saved from the lightbox); a saved picture as a Studio source from
  the Saved tab (the clip pickers skip picture entries; the photo picker's Trending tab is the post's slides); the Feed /
  History (their outputs are rows — SO1). opus5-changes/2026-10-28-saved-pictures/NOTES.md "Not in this slice".

- **Feed lag (LG1 follow-ups, 2026-10-28 — not in the slice, each on Daniel's word):** a lean `ROW_COLUMNS` for the Feed's
  hydrate (params is ≈ 80 % of the bytes — the mount's six 100-row reads are ≈ 5 MB on the admin account; a lean read +
  a per-card detail read for the lightbox is a bigger change).
- **Feed lag — the database (LG1, 2026-10-28):** the compute Micro → Small if IO stays the ceiling after LG1 (iowait 2.5×
  user time this week; the 100-row reads up to 6.8 s under load).

- ~~**Haiku outfit pick → OpenRouter (BR1 follow-up, 2026-10-29)**~~ — **removed instead (AN1, 2026-10-29, Daniel:
  "Anthropic needs to be removed completely … We don't need the guessing of the outfits"):** the outfit pick and the
  wardrobe describe are gone with `src/lib/haiku/` and the SDK; no code reads `ANTHROPIC_API_KEY` — Fable removes it from
  Vercel (production + preview) and `.env.local` after the deploy, on Daniel's word. A copy of the app needs no Anthropic
  key. Left in the database, unused: `outfit_picks`, `trending_copies.pick_id`, `profiles.agent_daily_cap_usd` (a drop is
  a migration on his word).

- **Studio redesign (2026-10-25, Daniel): waits for his video of how he makes content; then a designer round. Nothing Studio-shaped (incl. the Sheet mode — Wan 2.7 body front/side/back + GPT expression sheet, decided 2026-10-25) is built before it.** The view tools' floating control = designer round 11 (`design/brief-view-tools-2026-10-25/`).

- **Playground card pictures (2026-10-31, Daniel designs).** One designed square per capability family (input → output inside the
  picture; 16 media families + chat + face swap), 1024 px WebP in `public/`; the catalog picks a per-model file, else the family's, else
  today's fallbacks (`catalogView.ts mediaRowOf` → `picture`). Brief: https://claude.ai/artifact/SzC1gbtpkZo3dBQuQJdwTf. Code slice after the
  files land (the features session). Open: keep the account's own newest still as an override, or always the designed picture.

- **The Workflows tab (Daniel, 2026-10-31: "such a mess … I never use it, it doesn't seem useful to me, it's very messy").** A candidate slice
  for the features session; ask Daniel what he wants from it before touching it (the editor is the library and the Run popover starts runs —
  the tab's purpose may need re-stating, not more UI).

- **Trending live — two limits of the `since` merge (RT1, 2026-10-31; `docs/TRENDING.md` "Live (RT1)").** A ring re-runs the page's
  `since` merge, which adds and replaces cards but never removes one, and the list answers no deleted row — so an `item.deleted` ring
  leaves the card until the next reload; a trend the walk back-fills with an `updated_at` older than the newest card is not in a `since`
  answer either (both pre-existing: the 3-minute poll has the same two limits). The fix is a quiet reload on `item.deleted` / `walk` rings
  (≈ 2 lines in `useTrending.ts`; it drops pages loaded with Load more) — on Daniel's go, if a stale deleted card ever bothers anyone.

## Saved — `withCopies` reads its chunks one after another (LT1 follow-up, 2026-11-04)
`src/lib/trending/copies.ts withCopies` still reads its 100-id chunks sequentially: 2 reads per Saved page of 60, ≈ 17 when a filter or a sort
loads the whole set. A `Promise.all` with a bound of 10 (as `store.ts items()` does since LT1) takes it to one round trip. Also: the Studio's
source tabs still say "Trending" (a tuple of keys the Studio matches) — a display map would show "Trending Hub" (the features session's file).

- **The MCP's folder arguments → tags (LB5 follow-up, 2026-11-06 — `docs/LIBRARY.md` "Flat (LB5)").** The Library page no longer shows path folders, but `wardrobe_rename_folder`, `wardrobe_move { folder }` and `save_to_wardrobe { folder }` still write paths (now invisible structure); make them set the kind (and, later, her folders) instead — the MCP is WD1's lane today.
- **Delete the default outfit for good (LB6 follow-up, 2026-11-06 — `docs/LIBRARY.md` "Cuts and Select (LB6)").** Since LB6 no UI sets or shows it (the Library's Default for… / ★ and the character settings' row are gone; none is set today), but `characters.default_outfit_id`, `PATCH /api/characters`' field, the Studio's OutfitRow ★ default and the MCP's `list_characters` `default_outfit` still carry it, dormant — drop them together (a migration for the column) on Daniel's word.
