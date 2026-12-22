# Wan 3.0 character replacement — the port contract

**Read this first, then `/Users/daniel/Projects/WAN3.0/prompts/wan30-replace-template/HANDOFF.md`
(§1, §2, §4, §5, §6, §8.1), then the source files it names.** This document is the
contract between the three implementation slices (core · server · studio UI) so they
can be built in parallel and meet in the middle. Where this document and the handoff
disagree, the handoff's §2 rules win and the disagreement must be reported.

Fable (the reviewing session) owns this document, the gates and the live tests. Every
slice reports back with: files touched, decisions taken, anything that deviated from
this contract, and the gate result.

## Ground rules for every slice
- **No commits, no pushes, no `git add`.** Leave the working tree for review.
- **No secrets, ever:** never print, log or echo `.env.local` values, keys or tokens
  (env var NAMES are fine). Never write a key into code or docs.
- **No paid generations.** One Wan 3.0 video costs real money on Daniel's Atlas key —
  only Fable runs that, on Daniel's word. Gemini analysis calls through OpenRouter cost
  ~$0.01 each and are fine for testing (cap yourself at ~10 per slice).
- **No DB migrations, no new tables/columns.** Rows live in `generations`.
- **Keep the build green.** `npx tsc --noEmit` after each file; `npm run lint` before
  reporting. Never lower a check to make it pass.
- **Templates and Gemini prompts are Daniel's words — never reworded, "improved" or
  translated by an agent.** *(Updated 2026-09-25d.)* They were copied verbatim from the WAN3.0
  folder and proven byte-identical to the Python; since the props change the **repo is the
  source of truth**: `src/lib/wan/templates.ts` is edited by hand, only with wording Daniel
  approved in a plan or a reviewed diff (the plan quotes it; agents copy it verbatim).
  `scripts/wan-sync.mts` (script deleted 2026-09-26) is retired (it prints a note and exits 0 — regenerating from WAN3.0
  would undo the repo's additions). Golden cases 01–06 stay as regression fixtures that must
  remain byte-identical; a new case (07-props …) gets its expected prompt from the TS composer
  once, reviewed by eye; a wording change that moves an existing case regenerates it
  deliberately, in a reviewed diff, never silently.
- Don't touch files outside your slice unless this contract says so.
- Runner for TS scripts: `npx tsx <file>` (tsx is a devDependency; it resolves `@/`).
  Script files in `scripts/` use the `.mts` extension.
- Log your work: append a section to `opus5-changes/2026-09-24-wan30/NOTES.md`
  (create the folder; the folder is untracked and must never be staged): what changed,
  file by file, decisions, and what you could not verify.

## Layout

```
src/lib/wan/
  types.ts        WanJob, WanCharacter, WanPic, WanFigure, WanSettings, analysis types   (slice A)
  templates.ts    JOB, CHARACTER, ANALYZE_PROMPT, ANALYZE_BODY_PROMPT — verbatim strings (slice A)
  bodyWords.ts    body_words.json as a typed const                                       (slice A)
  render.ts       the [[slot]] / [[if]] template language                                (slice A)
  compose.ts      uploads(), checkJob(), compose(), normalizeUser(), mergeAnalysis()     (slice A)
  settings.ts     wanSettings(): resolution/duration/ratio/seed validation               (slice A)
  golden/         cases.json, *.txt, expected_uploads.json copied from WAN3.0/golden    (slice A)
  analyze.ts      SERVER ONLY: Gemini messages, schemas, check(), runAnalysis()          (slice B)
  media.ts        SERVER ONLY: sharp/ffmpeg prep for the Gemini calls, clip probe        (slice B)
scripts/wan-golden.mts        6/6 byte-for-byte parity + upload order                    (slice A)
src/lib/atlas.ts              + uploadMedia(), submitWan(), User-Agent on every call      (slice B)
src/lib/wanSettle.ts          settleWanGeneration() shared by reconcile/webhook/cron      (slice B)
src/lib/generations.ts        reconcile: atlas: rows branch to settleWanGeneration        (slice B)
src/app/api/webhooks/atlas/route.ts   second lookup: generations by "atlas:"+session_id  (slice B)
src/app/api/video/route.ts    POST generate · GET price                                  (slice B)
src/app/api/video/analyze/route.ts    POST analyze                                       (slice B)
src/lib/pricing.ts            WAN_USD_PER_SECOND[res], estWanUsd(seconds, res)           (slice B)
next.config.ts                outputFileTracingIncludes += /api/video/analyze (ffmpeg)    (slice B)
src/components/studio/useWanVideo.ts  the Video tab's state hook + draft persistence     (slice C)
src/components/studio/tabs/VideoTab.tsx  the tab (replaces the stub)                     (slice C)
src/components/ui/AtlasKeyPanel.tsx   lifted from carousel/CarouselsNext.tsx             (slice C)
src/components/studio/useStudioState.ts  exposes `video`, wires queue() + reuse           (slice C)
src/components/studio/InspectorFooter.tsx video branch (cost line, blockers, CTA)        (slice C)
src/components/studio/Lightbox.tsx, LedgerDrawer.tsx  wan row meta                       (slice C)
src/lib/useSpend.ts + src/components/costs/*  BYOK video spend shown separately          (slice C)
```

`src/lib/wan/{types,templates,bodyWords,render,compose,settings}.ts` are **pure,
isomorphic TypeScript**: no Node built-ins, no `@/lib/supabase`, no `fetch`. They run in
the browser (live prompt preview) and on the server (the prompt that is actually sent).
There is exactly ONE composer.

## Types (slice A defines them in `src/lib/wan/types.ts`; B and C import them)

```ts
export type WanGender = "woman" | "man";
export type WanPictureRole = "face" | "body" | "expressions" | "outfit";
export const WAN_SCALES = ["bust", "waist", "hips", "butt"] as const;
export type WanScale = (typeof WAN_SCALES)[number];
export type WanFigure = Record<WanScale, string>;           // a size name per scale (bodyWords keys)

/** A picture slot. The UI stores the R2 public URL (+ display name); the golden
 *  cases use plain booleans. compose() only needs truthiness; uploads() needs the url. */
export type WanPic = { url: string; name?: string } | string | boolean | null | undefined;
export const picUrl = (p: WanPic): string =>
  typeof p === "string" ? p : p && typeof p === "object" ? p.url : "";
export const hasPic = (p: WanPic): boolean => Boolean(p);

export type WanCharacter = {
  name?: string;                 // shown to Gemini as `Subject N: "<name>"`; "" → "Character N"
  gender: WanGender;
  face: WanPic;                  // required (checkJob)
  body?: WanPic;
  expressions?: WanPic;
  outfit?: WanPic;
  target?: string;               // Gemini's assignments[].target (or a user-given one)
  figure?: WanFigure;            // Gemini's body sizes — only women with a body picture
};

/** The whole job = exactly the shape fill.compose() takes in Python (golden/cases.json). */
export type WanJob = {
  clip?: WanPic;                 // @Video1 (a URL in the app; absent in golden cases)
  characters: WanCharacter[];    // 1..3
  background?: WanPic;
  goal?: string;                 // the user's "Notes for Gemini" (only the analysis reads it)
  user?: string;                 // the extra instruction — normalizeUser() applied at compose
  keep?: string[];               // Gemini: who stays
  notes?: string[];              // Gemini: clip facts (max 6 reach the prompt)
  changes?: string[];            // Gemini: requested changes (max 8)
  description?: string;          // Gemini: what happens (max 3 sentences, only when describe)
  describe?: boolean;
};

export type WanUpload = { token: string; role: "video" | WanPictureRole | "background"; char: number | null; url: string };
export type ComposeResult = { uploads: WanUpload[]; prompt: string };   // prompt ends with "\n"

export type WanResolution = "480p" | "720p" | "1080p";
export type WanRatio = "adaptive" | "9:16" | "16:9" | "1:1" | "4:3" | "3:4";
export type WanSettingsInput = { resolution?: WanResolution; duration?: number | "auto"; ratio?: WanRatio; seed?: number | null };
export type WanSettings = { resolution: WanResolution; duration: number; ratio: WanRatio; audio: true; enable_thinking: false; seed?: number };

export type WanPerson = { id: string; description: string; on_screen: string };
export type WanAssignment = { label: string; person: string; target: string };
export type WanAnalysis = { people: WanPerson[]; assignments: WanAssignment[]; keep: string[]; notes: string[]; changes: string[]; description: string; problems: string[] };
export type WanBody = { label: string } & WanFigure;
export type WanAnalyzeResult = { model: string; usd: number; analysis: WanAnalysis; bodies: WanBody[]; checks: string[] };

export class WanJobError extends Error {}   // "a job Wan cannot take as it stands" — message = what to change
```

`WanJobError` messages are the handoff's messages **verbatim** (e.g. the >10 pictures
refusal with the per-subject count; "With several characters the prompt must say who in
the clip each one replaces…"; the clip+duration ≤ 30 s message with the real numbers).

## Slice A — core port (pure TS) · gate: `npm run wan:golden` → 6/6

Port `fill.py` function for function: `render`, `_sections`, `_tidy`, `_join`, `_sentence`,
`_sentences`, `_no_speech`, `_first`, `figure_text`, `normalize_user`, `uploads`, `check_job`,
`_target`, `compose`, `merge_analysis`. Names in camelCase, behaviour identical.

- `templates.ts`: the four files as template literals. Verified: they contain no
  backticks, `${` or backslashes. Add a comment header with each source file's SHA-256
  (`shasum -a 256`) so drift can be checked; also write `scripts/wan-sync.mts` (script deleted 2026-09-26) that
  regenerates `templates.ts`, `bodyWords.ts` and `golden/` from the WAN3.0 folder when it
  exists (dev-only convenience; never runs in the app).
- `render.ts`: `#` comment lines dropped; a marker alone on its line takes its newline;
  innermost `[[if]]` first (body contains no `[[if `); `[[else]]` split; unknown
  condition → throw; stray marker → throw; slots filled in ONE pass; an empty slot →
  throw `[[x]] is used outside its [[if x]]`; a missing slot → throw. Python↔JS
  pitfalls: `.` needs the `s` flag; `str.split()` ⇒ `split(/\s+/).filter(Boolean)`;
  `strip()` ⇒ `trim()`; `rstrip(".")` ⇒ `.replace(/\.+$/, "")`; Python truthiness of
  `[]`/`""` ⇒ test `.length`; `re.split(r"(?<=[.!?])\s+")` works in modern JS.
- `compose.ts`: `uploads(job)` numbers pictures by order (face, body, expressions,
  outfit per character, then background) — the face ALWAYS counts. `checkJob`,
  `compose(job): ComposeResult` (prompt + `"\n"`), `normalizeUser`, `mergeAnalysis(job,
  result)` (targets/figures fill only when absent; keep/notes/changes/description are
  overwritten; returns the problems list), `MAX_IMAGES = 10`, `MAX_CHANGES = 8`,
  `MAX_NOTES = 6`, `MAX_DESCRIPTION = 3`, `MAX_PROMPT_CHARS = 20000`, `CLIP_MAX_SECONDS = 15`,
  `TOTAL_MAX_SECONDS = 30`, `MAX_PEOPLE = 3`.
- `settings.ts`: `wanSettings(input, clipSeconds)` — `serve.py:_settings` in TS:
  default resolution **480p**, duration default = clip length rounded (`"auto"`),
  2–30, `duration + clipSeconds ≤ 30.05` else the handoff's exact message, ratio default
  `adaptive`, `audio: true`, `enable_thinking: false`, `seed` only when given and ≥ 0.
- `golden/`: copy `cases.json`, the six `.txt`, `expected_uploads.json`.
  `scripts/wan-golden.mts` runs `compose(case.job)` for each case, compares the prompt
  **byte for byte** and the upload order (`token`, `role`, `subject` = char + 1),
  prints a unified diff on mismatch, exits non-zero. Add `"wan:golden": "tsx
  scripts/wan-golden.mts"` to package.json scripts.

## Slice B — server · gate: analysis parity + one real Gemini analysis + tsc

Depends on slice A's exports. Everything here is server-only.

**`src/lib/wan/media.ts`** — inputs are always OWN-STORAGE URLs (SSRF guard:
`isOwnStorageUrl(url)` = starts with `process.env.CLOUDFLARE_R2_PUBLIC_URL ??
"https://storage.realstagram.ai"` + "/"; add it to `src/lib/media.ts`).
`prepImageForLlm(url)` → JPEG ≤ 1024 px long edge (sharp, quality 85) as a data URL;
`prepClipForLlm(url)` → the clip as a `data:video/mp4;base64,` URL, re-encoded with
`ffmpeg-static` when the file is > 8 MB (`-vf scale='if(gt(iw,ih),min(720,iw),-2)':'if(gt(iw,ih),-2,min(720,ih))' -c:v libx264 -pix_fmt yuv420p -crf 26 -movflags +faststart -c:a aac -b:a 96k`),
temp files under `os.tmpdir()`, always cleaned; `probeClipSeconds(path)` parses
`Duration: HH:MM:SS.ss` from ffmpeg's stderr (`ffmpeg -i file` with no output). Follow
the spawn pattern in `src/app/api/board/trim/route.ts`. Register the analyze route in
`next.config.ts` `outputFileTracingIncludes` exactly like `/api/board/trim`.

**`src/lib/wan/analyze.ts`** — port `analyze.py`:
- `whoMessageParts(job, seconds)` builds the user parts in the exact order of
  `items()`: `The user's notes: …` (or `none; work out who is who from the clip`),
  `@Video1, the clip (12.3 s):` + the video part, per character `Subject N: "<name>",
  a woman. Face picture:` + face, and `Subject N's outfit, @ImageK in the prompt:` +
  outfit when present, `The new background, @ImageK in the prompt:` + background,
  `Reply with the JSON object.` Body pictures and expression sheets are NEVER sent here.
- `bodyMessageParts(job)` — `Subject N:` + body picture for each **woman with a body
  picture**; empty → no call.
- `SCHEMA` and `bodySchema()` exactly as in `analyze.py` (strict, additionalProperties
  false, body sizes as `enum` from `bodyWords`).
- `check(data, job)` — all eight checks, same wording.
- `runAnalysis(job, seconds)` → `WanAnalyzeResult`: two `chatJson` calls on
  `MODELS.wanAnalyze` / `MODELS.wanBody` (`src/lib/openrouter.ts`, `src/lib/llm-models.ts`)
  in `Promise.all`; who's-who temp 0.2, body temp 0.1, `reasoning: true` for both (that
  is what the proven runs sent), `timeoutMs` 240 000; usd summed from both. A body
  failure ⇒ `bodies: []` + a check `"Gemini gave no body sizes (…), so the prompt keeps
  the picture-only body wording."`; a who's-who failure ⇒ throw (the route returns 502).
  A refusal (`refused`) is reported in plain words; **never** call another model.
- The video goes in as `{type:"video_url", video_url:{url:"data:video/mp4;base64,…"}}`,
  pictures as `image_url` data URLs — the `ContentPart` type in openrouter.ts has both.

**`src/lib/atlas.ts`** additions (keep the existing exports untouched):
- a browser-like `User-Agent` header on EVERY Atlas request (Cloudflare 1010).
- `uploadMedia(key, bytes: Buffer, filename, contentType)` → `{ok:true, url} | {ok:false, error}`
  — `POST ${IMAGE_BASE}/model/uploadMedia`, multipart field `file` (use `FormData` +
  `Blob`), URL from `url` | `data.url` | `data.download_url`.
- `submitWan(key, {prompt, refers: {url, type:"image"|"video"}[], settings: WanSettings,
  webhookUrl?})` → `AtlasSubmit` — `POST ${IMAGE_BASE}/model/generateVideo` with
  `{model:"alibaba/wan-3.0-prime/reference-to-video", prompt, refers, ...settings,
  webhook_url?}`; id from `data.id` | `id`. `refers` order = pictures in `@Image1…N`
  order, then the clip as `{type:"video"}`.

**`src/lib/wanSettle.ts`** — `settleWanGeneration(admin, row, pred?: AtlasPrediction)`
→ `"completed" | "failed" | "inflight"`. Row = `{id, user_id, provider_job_id, status,
r2_prefix, created_at, params}`. Key = `getAtlasKeyForUser(admin, row.user_id)` (no key ⇒
`inflight` + console.error, never fail the row). `pred ??= await getPrediction(key, id)`
where id = `provider_job_id` minus the `atlas:` prefix. done ⇒ `streamUrlToR2(url,
`${r2_prefix}/output_0.mp4`, "video/mp4")` then `update({status:"completed",
image_urls:[mirrored], completed_at, error:null}).eq("id", row.id).in("status",
["pending","processing"])`; failed ⇒ `status:"failed", error`; processing for more than
45 min since `created_at` ⇒ fail with `"Atlas took more than 45 minutes; prediction
<id>"`. Idempotent; credits are never touched (creditCost 0).

**`src/lib/generations.ts`** — in `reconcileUserGenerations`, right after the
`!row.provider_job_id` orphan branch: `if (row.provider_job_id.startsWith("atlas:")) {
const r = await settleWanGeneration(admin, {...row, user_id: userId}, undefined); count
it; continue; }` — RunPod's `fetchStatus`, the 2 h artifact rescue and refunds must never
see an atlas row. (Select `status` too.)

**`src/app/api/webhooks/atlas/route.ts`** — when the `carousel_slides` lookup returns no
slide, look up `generations` by `provider_job_id = "atlas:" + session_id` (service role);
if found and pending/processing, build the `AtlasPrediction` the same way the slide
path does and call `settleWanGeneration(admin, row, pred)`. `maxDuration` → 120.

**`src/app/api/video/analyze/route.ts`** (`maxDuration = 300`): auth (like
`/api/describe`); body `{ job: WanJob }`; every `clip`/picture URL must pass
`isOwnStorageUrl` (400 otherwise); `checkJob` is NOT required here (analysis can run
before every face is set? — no: require `clip` + at least one character with a face,
else 400); `probeClipSeconds`; a clip > 15.05 s is a 400 with the handoff's message;
`runAnalysis` → 200 `WanAnalyzeResult`; who's-who failure → 502 `{error}` (refusal →
422). Nothing is persisted.

**`src/app/api/video/route.ts`**:
- `GET` → `{ usdPerSecond: WAN_USD_PER_SECOND }` (the per-resolution table).
- `POST` (`maxDuration = 300`): auth; body `{ job: WanJob, settings: WanSettingsInput,
  analysisUsd?: number }`; own-storage guard on every URL; BYOK key via
  `getAtlasKeyForUser` else **428 `{error:"no_atlas_key"}`**; `probeClipSeconds`;
  `compose(job)` server-side (400 with the `WanJobError` message on failure — the client
  prompt is preview only, the server's composition is what ships); `wanSettings`;
  prompt length ≤ 20 000; **insert the `generations` row first**:
  `{user_id, status:"pending", endpoint:"atlas", model:"wan3", mode:"video",
  sampler_backend:"atlas", prompt: label, params, r2_prefix:
  `generations/${user.id}/${id}`}` where `label` = `[video] wan3 · ${duration}s ·
  ${resolution} — ${(job.goal || job.user || "").slice(0,80)}` (the `[video]` prefix is
  what `isVideoJob` and History rely on) and `params` = `{ wan: true, job, prompt,
  uploads, settings, analysis: {people, assignments, keep, notes, changes, problems},
  atlasUsd: estWanUsd(duration, resolution), analysisUsd: analysisUsd ?? 0, creditCost: 0, seed:
  settings.seed ?? null, width/height: from resolution+ratio when known }`; then fetch
  each upload from R2 and `uploadMedia` it (images in token order, then the clip),
  `submitWan(key, {…, webhookUrl: atlasWebhookUrl()})` where `atlasWebhookUrl()` is
  `carouselWebhookUrl()` generalized in `src/lib/atlasWebhook.ts` (same path); on
  success `update({provider_job_id: "atlas:"+id, status:"processing"})` and return
  `{generationId, jobRef, prompt, settings, usd}`; on any failure after the insert
  `update({status:"failed", error})` and return 502 `{error}`.
- The upload path is the proven one. Leave a clearly marked 3-line switch
  (`WAN_REFERS_DIRECT_R2 = false`) that would pass the R2 URLs straight into `refers`
  instead — Fable flips it during the live test.

**`src/lib/pricing.ts`**: `WAN_USD_PER_SECOND` = USD per second of output by resolution (480p 0.0612 ·
720p 0.126 · 1080p 0.252: Atlas's unit price on 2026-09-25), `estWanUsd(seconds, resolution)`.

Gate B (report the outputs): `tsc`/lint green; a message-parity script
(`scripts/wan-analysis-dryrun.mts`) that builds the who/body message text lines for
`WAN3.0/…/runs/2026-09-24_17-53-35/` (inputs are in that folder; `who-message.txt` /
`body-message.txt` hold the expected text lines — media lines will differ in file
names/sizes, compare the text parts) — and, once parity holds, ONE real
`runAnalysis` on those inputs (≈ $0.01) whose result is schema-valid with `checks: []`.
Do not call `/api/video` POST for real.

## Slice C — Studio UI · gate: click-through on localhost:3005 with the routes stubbed or real

Depends on slices A (compose, types) and B (route contracts above — code against the
contract; if B is not merged yet, mock the fetches behind a tiny `WAN_API_MOCK` flag).

- `src/components/studio/useWanVideo.ts` — `useWanVideo()` returning `WanVideoState`:
  `job: WanJob` (pictures as `{url, name}` after `uploadFile` from `src/lib/uploadClient.ts`;
  the clip also carries `seconds` from a `<video>` metadata probe), `people` helpers
  (`addPerson`, `removePerson`, `setPerson(i, patch)`, `setPic(i, role, file|null)`),
  `setClip(file|null)`, `setBackground`, `notes`(=job.goal)/`extra`(=job.user)/`describe`,
  `analysis: WanAnalyzeResult | null`, `analysisStale: boolean` (inputs changed after
  the last Analyze: clip, faces, outfits, background, gender, names, notes), `analyze()`
  (POST `/api/video/analyze`), `settings: WanSettingsInput`, `keyMeta` (GET
  `/api/carousels/key`, `/api/account/atlas-key` since 2026-09-26), `usdPerSecond` (GET `/api/video`), `preview: {prompt, uploads} |
  {error}` = `compose(mergedJob)` on every change (`WanJobError` → the error text shown
  under the prompt), `blockers: string[]` in this order: no Atlas key · no clip · a
  person without a face · several people and no (fresh) analysis · more than 10
  pictures · clip > 15 s · clip + length > 30 s · compose error · uploading; `queue()`
  → returns the POST body. Draft persisted in `localStorage["rs.wan.draft"]` (job, notes,
  extra, describe, analysis, settings) and restored on mount; a version field so a
  future shape change can discard old drafts.
- `useStudioState.ts`: `const video = useWanVideo()`; expose it as `video`; `canQueue`
  for `mode === "video"` = `video.blockers.length === 0`; `queue()` for video creates
  the optimistic `Job` (`status:"submitting"`, `prompt` = the label above, width/height
  from the resolution) and POSTs `/api/video`, then patches `dbId/jobRef/status:"queued"`
  like `queueOne` does; 428 → toast "Save your Atlas key first" and open the key
  panel; 400 → toast the message. Reuse (`applyReuse`, `row.mode === "video"`): a row
  with `params.wan` → `video.loadJob(params.job, params.settings)` + toast; an old SKY
  row (`params.videoUrl`/`params.imageUrl`) → clip + Subject 1 face pre-filled + toast
  "SKY was removed — inputs loaded into the Wan 3.0 flow".
- `tabs/VideoTab.tsx`: top: `AtlasKeyPanel` (lift `AtlasKeyPanel` out of
  `src/components/carousel/CarouselsNext.tsx` into `src/components/ui/AtlasKeyPanel.tsx`
  and re-import it there — behaviour unchanged) shown until a key is saved, then a
  one-line "Atlas key ·••••1234" row. Then, in `Group`s using the existing field
  components (`src/components/ui/fields.tsx`, `chips.tsx`, `Button.tsx`, `feedback.tsx`,
  `SourceDrop`-style drops): **Clip** (drop/pick, name, length, "over 15 s" warning) ·
  **People** (1–3): Woman/Man `Seg`, name `Input`, four picture slots (face required,
  body, expression sheet, outfit) each showing its live `@ImageN` token, a thumbnail,
  "skipped" when empty, remove; "+ Add a person" · **Background** slot · **Notes for
  Gemini** `Textarea` + **Analyze with Gemini** button (busy state) + the result box:
  who replaces whom, sizes, who stays, changes, notes, description (+ "in the prompt"
  when describe is on), problems, everyone seen; "analysis is out of date" warning when
  stale · **Describe** toggle · **Extra instruction** `Textarea` · **Prompt**: read-only
  `<pre>`-like block with `@Image…/@Video1` tokens highlighted (hovering a slot
  highlights its token), `n / 20 000`, Copy, the upload order list · **Video**:
  resolution `Seg` (480p default), length (auto = clip length, or 2–30), ratio, seed.
  Keep the copy plain and in the app's voice; no marketing words.
- `InspectorFooter.tsx`: video branch: `what` = `1 × ${resolution} · ${duration}s ·
  wan3`; the cost line uses `fmtUsdFlat(estWanUsd(duration, resolution))` + "on your Atlas key"
  (mirror how carousels show BYOK cost in `BillingCostBox`/`CarouselsNext` — add a
  `byok` prop to `BillingCostBox` if needed); `blocker` = `video.blockers[0]`; label
  "Generate video".
- `Lightbox.tsx` / `LedgerDrawer.tsx`: rows with `params.wan` show model `wan3 ·
  Atlas`, dims from `params.width/height` when present, cost `≈ $atlasUsd on your Atlas
  key`; old SKY rows keep showing `sky`.
- Costs: `src/lib/useSpend.ts` — `rowUsd` returns 0 for `params.wan` rows (BYOK, like
  carousels) and `summarizeSpend` gains `wanVideoUsd` (sum of `params.atlasUsd`) +
  `wanVideoCount`; `CostsNext.tsx`/`ContentCosts.tsx` show it as its own line "Wan 3.0
  videos · on your Atlas key", never inside `totalUsd`; `params.analysisUsd` IS app
  spend — add it to `totalUsd`.

Gate C: `tsc`/lint green; on localhost:3005 (dev server is running; log in as
`daniel` — the password is in the session notes, ask Fable): key panel gates the tab;
drop a clip + face → live prompt appears and matches golden case 01's shape; add a
second person → the "several people" blocker; Analyze on a real clip (≈$0.01) fills
the result box; refresh → draft restored; Generate stays disabled with the right
blocker until everything is set. Do not press Generate for real.

## One call (V1, 2026-10-14)
Daniel: "replace the Video · Wan 3.0 with Wan one call and just remove the system one please." The system workflow
`builtin:video` (`src/lib/workflows/builtins/video.ts`, **version 4**) is now his saved "Wan 3.0 · one call" (admin
account, v32): **one Gemini call** ("Who is who", `ANALYZE_PROMPT` + `SCHEMA`, 0.2, reasoning — unchanged). What moved
from Gemini to inputs:
- **The body sizes.** The "Body sizes" call (`bodySystem()` / `bodySchema()`, one size per scale from a woman's body
  picture) is gone from the workflow. `sizes` = `use sizes` (then `bust` / `waist` / `hips` / `butt`, the words of
  `bodyWords.ts`, smallest first — pinned in `builtins.ts`) or `picture only` (no size words; the default). The same
  sizes go to every woman with a body picture (men never get size words). The words in the prompt are unchanged
  (`bodyWords.ts` → `prompt.js`'s BODY_WORDS).
- **The standard lines** (switches, written into the extra instruction before the user's own, verbatim from the saved
  workflow): `fitLine` (outfit picture = design only, when she wears an outfit and has a body picture) · `clingyFabric`
  (off by default) · `skinLine` · `handsLine` (only when Gemini's notes say someone holds something). The fifth,
  `naturalButt` ("Butt natural, never exaggerated"), was removed on 2026-12-18 (NE1, docs/changes/2026-12-18-ne1-never-exaggerated.md).
- **`instructions`** ("Instructions for Gemini (this clip)") — one line after the notes in the who-message; empty = the
  message as `whoMessageParts()` builds it.
- The sizes come from the **character's saved look** (`characters.settings.body`, `src/lib/bodyLook.ts`) wherever a run
  starts with a character (the Run popover prefills; the run route and MCP `run_workflow` fill an item that gives no body
  input itself — `withSavedLooks`); none saved = picture only.
`src/lib/wan/**` is untouched (`npm run wan:golden` 7/7 byte for byte). `analyze.ts`'s `runAnalysis` (both calls) stays
for the MCP's single-reel `generate_video` and `compose_prompt` (act.ts / prompt.ts — not workflows; a follow-up). The parity golden proves the one-call run ships today's Wan body byte for
byte when its size inputs = what today's body call answers (and `picture only` = today's failed body call).

**EX2 (2026-10-25) — her extras ride as props.** A character's Extras pictures (a sheet, an angle, a tattoo — each with
its label) reach Wan as labelled references: the workflow character node's `extrasAsProps` (the Video built-in's who
step) puts Subject 1's extras into `job.props` FIRST, before the run's own props, ≤ MAX_PROPS 6 together — so compose's
`uploads()` numbers them like any prop (after the background) and the PROP line carries the label. Nothing in
`src/lib/wan/**` changed; `npm run wan:golden` 7/7 byte for byte (the parity golden ships 07-props with its first reference
as her extra = the golden prompt).

## After the slices (Fable)
Gate 3 live run on Daniel's go, `webhook_url` confirmation, direct-R2 `refers`
experiment, docs (`REPORT.md`, `CLAUDE.md`, `docs/TO_IMPLEMENT.md`), memory, the push.
