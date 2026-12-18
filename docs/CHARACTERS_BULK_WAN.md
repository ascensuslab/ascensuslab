# Characters · Bulk Wan 3.0 mode — the contract

**Read this first, then the approved plan's summary in `REPORT.md` ("2026-09-24 release" —
the Wan 3.0 Studio tab this builds on), `docs/WAN30_PORT.md` (the previous contract: the Wan
types, the row format, the ground rules) and `opus5-changes/2026-09-24-wan30/NOTES.md`
(what exists, file by file).** This document is the contract between four implementation
slices (G foundation · H characters UI + Studio picker · I Bulk Wan server + engine · J Bulk
Wan UI + Board + Costs) so they can be built in parallel and meet in the middle. Where this
document and the code disagree, report it instead of guessing.

Fable (the reviewing session) owns this document, the gates and the live tests. Every slice
reports back with: files touched, decisions taken, anything that deviated from this contract,
and the gate output verbatim.

## Ground rules for every slice
- **No commits, no pushes, no `git add`.** Leave the working tree for review.
- **No secrets, ever:** never print, log or echo `.env.local` values, keys or tokens (env var
  NAMES are fine). Never write a key into code or docs.
- **No paid generations.** A Wan 3.0 video costs real money on Daniel's Atlas key — only
  Daniel starts one, in the UI. Never POST `/api/video`, `/api/bulk/generate-wan` or
  `/api/bulk/analyze-wan` for real. Gemini analysis through OpenRouter (≈ $0.01) is fine for
  testing — cap yourself at 5 per slice. Never save an Atlas key on any account.
- **Migrations are SQL files under `supabase/`, applied by Daniel by hand.** Agents never run
  SQL against the database. Routes must fail loudly (500 with "run supabase/<file>.sql") when a
  table or column is missing (Postgres `42P01` relation missing / `42703` column missing).
- **Keep the build green.** `npx tsc --noEmit` after each file; `npm run lint` (0 errors, 40
  known warnings) and `npm run wan:golden` (6/6) before reporting. Never lower a check.
- **`src/lib/wan/templates.ts`, `bodyWords.ts`, `golden/` and the `WanJob`/`WanCharacter`
  types are untouchable.** A character is turned into a plain `WanCharacter`; nothing about
  the prompt changes.
- **Every file goes to OUR R2 first** through the presigned PUT (`src/lib/uploadClient.ts` →
  `POST /api/upload/presign`); Atlas only ever gets copies; a finished video is mirrored to R2
  before its row completes (`src/lib/wanSettle.ts`, unchanged).
- **Design is not a goal in this release**: use the existing components (`src/components/ui/*`,
  `Group` from `src/components/studio/Inspector.tsx`, `WanSlot`, `AtlasKeyPanel`, `CardMedia`,
  `BillingCostBox`) and `src/app/rs.css` classes as they are. Plain copy in the app's voice.
- Don't touch files outside your slice unless this contract says so. Log your work: append a
  `## Slice <X> — <name>` section to `opus5-changes/2026-09-25-characters-bulk-wan/NOTES.md`
  (create the folder; it is untracked and must never be staged).
- Runner for TS scripts: `npx tsx <file>` (`.mts` under `scripts/`). Use
  `export PATH="$(ls -d ~/.nvm/versions/node/*/bin | tail -1):$PATH"` in every shell (nvm).
  The dev server runs on http://localhost:3005 — never restart it; routes hot-reload.

## Layout and ownership

```
supabase/phase-ab-characters.sql                 characters, character_assets, generations.character_id   (G)
supabase/phase-ac-bulk-wan.sql                   bulk_items.params jsonb                                   (G)
src/lib/wanStart.ts                              startWanJob() — the /api/video core, shared                (G)
src/lib/wan/label.ts                             wanRowLabel(settings, job)                                 (G)
src/lib/bulkKind.ts                              isVideoBatch(), isWanBatch()                               (G)
src/lib/characters.ts                            client-safe types + fetchers + characterToWan()            (G)
src/lib/charactersServer.ts                      service-role reads: getCharacterForUser(), characterPrefix (G)
src/app/api/characters/route.ts                  GET / POST / PATCH / DELETE                                 (G)
src/app/api/characters/assets/route.ts           POST / PATCH / DELETE                                      (G)
src/app/api/upload/presign/route.ts              + scope {characterId, kind}                                (G)
src/lib/uploadClient.ts                          uploadFile(file, { scope? })                               (G)
src/app/api/video/route.ts                       auth → readWanJob → key → startWanJob; characterId        (G)
src/components/studio/WanSlot.tsx                Slot lifted out of VideoTab, exported                     (G)
src/components/studio/useWanVideo.ts             exports (G) · characterIds/applyCharacter (H)             (G→H)
src/components/studio/tabs/VideoTab.tsx          AnalysisBox/PromptGroup exported (G) · picker (H)          (G→H)
src/components/studio/useStudioState.ts          reuse restores characterId                                 (H)
src/components/rail/RailShell.tsx                nav entry "Characters"                                     (H)
src/app/(app)/characters/page.tsx, [id]/page.tsx + src/components/characters/**                             (H)
src/app/api/bulk/batch-wan/route.ts              create a Wan batch                                         (I)
src/app/api/bulk/analyze-wan/route.ts            per-item Gemini analysis                                   (I)
src/app/api/bulk/generate-wan/route.ts           per-item submit via startWanJob                            (I)
src/app/api/bulk/caption/route.ts, generate/route.ts   400 for kind "wan"                                   (I)
src/components/bulk/batchEngineCore.ts, bulkDerive.ts, useBatchEngine.ts   the "wan" kind                   (I)
src/lib/bulk-handoff.ts                          BulkSeed.wan + MAX_WAN_CLIPS                               (I)
src/lib/generations.ts, src/app/api/reconcile/route.ts   reconcile time budget, maxDuration                  (I)
next.config.ts                                   ffmpeg tracing for the two new routes                      (I)
src/components/bulk/useBulkStaging.ts, BulkInspector.tsx, BulkInspectorFooter.tsx, IngestTray.tsx,
  SourcesHeader.tsx, VideoSourceList.tsx, MonitorRows.tsx, MonitorRail.tsx, MonitorHeader.tsx,
  BatchDrawer.tsx, BulkLightbox.tsx, BulkNext.tsx, BatchMonitor.tsx, SourcesGrid.tsx                        (J)
src/components/history/BatchesScope.tsx, src/components/costs/CostsNext.tsx, ContentCosts.tsx              (J)
src/components/board/motionboard.ts, BoardPage.tsx   Send to Bulk · Wan clips; card.seconds                 (J)
src/app/rs.css                                   additions only                                             (H, J — append, never edit each other's block)
```

## 1. Data model (Slice G writes the files; Daniel applies them)

`supabase/phase-ab-characters.sql`:
```sql
create table public.characters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  gender text not null default 'woman' check (gender in ('woman','man')),
  template_id uuid references public.templates(id) on delete set null, -- future LoRA/images link, unused now
  notes text not null default '',       -- default "Notes for Gemini"
  extra text not null default '',       -- default extra instruction
  settings jsonb not null default '{}', -- {resolution?, ratio?, describe?}
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index characters_user_idx on public.characters (user_id, created_at desc);
alter table public.characters enable row level security;
create policy "own characters read" on public.characters for select using (auth.uid() = user_id);

create table public.character_assets (
  id uuid primary key default gen_random_uuid(),
  character_id uuid not null references public.characters(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('face','body','expressions','outfit','background')),
  url text not null,                    -- our R2 URL under characters/{user}/{character}/…
  name text, width int, height int,
  is_default boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index character_assets_char_idx on public.character_assets (character_id, role, sort);
create unique index character_assets_one_default on public.character_assets (character_id, role) where is_default;
alter table public.character_assets enable row level security;
create policy "own character assets read" on public.character_assets for select using (auth.uid() = user_id);

alter table public.generations add column if not exists character_id uuid references public.characters(id) on delete set null;
create index if not exists generations_character_idx on public.generations (character_id, created_at desc) where character_id is not null;
```
`supabase/phase-ac-bulk-wan.sql`:
```sql
alter table public.bulk_items add column if not exists params jsonb;
```
Reads: the user's Supabase client (RLS select-own), like templates. Writes: service-role
routes only (no insert/update policies). Deleting a character cascades its assets and sets
`generations.character_id` null; R2 files are kept.

## 2. R2 keys and the presign scope
- Character material: `characters/{userId}/{characterId}/refs/{ts}-{uuid8}{ext}` (roles face,
  body, expressions), `…/wardrobe/{ts}-{uuid8}{ext}` (outfit), `…/backgrounds/{ts}-{uuid8}{ext}`.
- Videos made with a character: the row's `r2_prefix` =
  `characters/{userId}/{characterId}/videos/{generationId}`; wanSettle mirrors to
  `${r2_prefix}/output_0.mp4` (unchanged). Without a character: `generations/{userId}/{id}`.
- Bulk clips are ordinary uploads (`uploads/{userId}/…`).
- `POST /api/upload/presign` body gains `scope?: { characterId: string; kind: "refs" | "wardrobe" | "backgrounds" }`.
  With a scope the route verifies (service role) that the character belongs to the user (404
  `{error:"character not found"}` otherwise) and builds the key above; images only for a scope
  (400 otherwise). Response unchanged: `{ uploadUrl, publicUrl }`.
- `src/lib/uploadClient.ts`: `uploadFile(file: File, opts?: { scope?: PresignScope }): Promise<string>`
  — same behaviour, the scope is passed through. `export type PresignScope`.

## 3. Types — `src/lib/characters.ts` (client-safe: no Node, no supabase server)
```ts
import type { WanCharacter, WanGender, WanPic, WanRatio, WanResolution } from "@/lib/wan/types";
export type CharacterRole = "face" | "body" | "expressions" | "outfit" | "background";
export const CHARACTER_ROLES: readonly CharacterRole[] = ["face", "body", "expressions", "outfit", "background"];
export type CharacterSettings = { resolution?: WanResolution; ratio?: WanRatio; describe?: boolean };
export type Character = {
  id: string; user_id: string; name: string; gender: WanGender; template_id: string | null;
  notes: string; extra: string; settings: CharacterSettings; created_at: string; updated_at: string;
};
export type CharacterAsset = {
  id: string; character_id: string; role: CharacterRole; url: string; name: string | null;
  width: number | null; height: number | null; is_default: boolean; sort: number; created_at: string;
};
export type CharacterWithAssets = Character & { assets: Record<CharacterRole, CharacterAsset[]> }; // every role key present, sorted by sort
export type CharacterPick = { outfitId?: string | null; backgroundId?: string | null };
/** default asset of a role, else the first by sort, else null */
export function defaultAsset(c: CharacterWithAssets, role: CharacterRole): CharacterAsset | null;
/** the v1 WanCharacter for a job. face = defaultAsset("face") — throws WanJobError(`${name} needs a face picture first.`) when none;
 *  body/expressions = their defaults or undefined; outfit = pick.outfitId (must exist, else default outfit, else undefined; null = none);
 *  background = pick.backgroundId → {url,name} else undefined (never the default: backgrounds are opt-in per job). */
export function characterToWan(c: CharacterWithAssets, pick?: CharacterPick): { character: WanCharacter; background?: WanPic };
// fetchers (client): fetchCharacters(): Promise<CharacterWithAssets[]>; createCharacter({name, gender, notes?, extra?, settings?}); updateCharacter(id, patch); deleteCharacter(id);
// addCharacterAsset({characterId, role, url, name?, width?, height?, makeDefault?}); setDefaultAsset(id); removeAsset(id)
```
`src/lib/charactersServer.ts` (service role): `getCharacterForUser(admin, userId, id): Promise<CharacterWithAssets | null>`,
`listCharactersForUser(admin, userId)`, `characterPrefix(userId, id) = \`characters/${userId}/${id}\``.

## 4. Characters API (Slice G)
- `GET /api/characters` → `{ characters: CharacterWithAssets[] }` (own, newest first, assets grouped by role).
- `POST /api/characters {name, gender, notes?, extra?, settings?}` → `{ character: CharacterWithAssets }`; name 1–80 chars.
- `PATCH /api/characters {id, name?, gender?, notes?, extra?, settings?}` → `{ character }`; `updated_at = now()`.
- `DELETE /api/characters {id}` → `{ ok: true }`.
- `POST /api/characters/assets {characterId, role, url, name?, width?, height?, makeDefault?}` → `{ asset }`:
  `url` must pass `isOwnStorageUrl` AND start with `${R2_PUBLIC}/characters/${userId}/${characterId}/`
  (400 otherwise); the first asset of a role, or `makeDefault`, becomes the default (unset the
  others first — the partial unique index enforces one).
- `PATCH /api/characters/assets {id, isDefault?: true, sort?}` → `{ asset }`.
- `DELETE /api/characters/assets {id}` → `{ ok: true }`; if it was the default, the next by sort becomes default.
- Errors: 401 not signed in · 404 `{error:"character not found"}` when not the user's · 400 with a
  plain message · 500 `{error:"run supabase/phase-ab-characters.sql"}` when the tables are missing.

## 5. `startWanJob` — `src/lib/wanStart.ts` (Slice G), used by `/api/video` and `/api/bulk/generate-wan`
```ts
export type StartWanInput = {
  id?: string;                    // the optimistic card's UUID; anything else → randomUUID()
  job: WanJob;                    // already through readWanJob (own-storage URLs, ≤ 3 people)
  settings: WanSettingsInput;
  analysisUsd?: number;           // clamped 0 ≤ x < 5
  analysis?: unknown;             // → readAnalysisExtras → params.analysis
  characterId?: string | null;    // verified own via getCharacterForUser → 400 "character not found" if not
  batch?: { batchId: string; itemId: string; idx: number };   // → row.batch_id + params.bulk
  key: string;                    // the user's Atlas key — the CALLER handles 428
  deadlineMs?: number;            // default Date.now() + 280_000
};
export type StartWanResult =
  | { ok: true; generationId: string; jobRef: string; prompt: string; settings: WanSettings; usd: number }
  | { ok: false; status: 400 | 409 | 500 | 502; error: string; generationId?: string };
export async function startWanJob(admin: SupabaseClient, userId: string, input: StartWanInput): Promise<StartWanResult>;
```
Behaviour = today's `/api/video` POST from `compose` to the `atlas:` stamp, byte for byte
(compose → 20 000 check → clip download + `probeClip` → 15 s → `wanSettings` → row insert
FIRST (409 on duplicate id, nothing written) → uploads to Atlas in `@Image` order then the
clip → `submitWan` (webhook_url when configured) → stamp `provider_job_id`, `processing`;
any throw after the insert fails the row and returns 502; the stamp-failure 500 path stays).
Row additions: `character_id` (column) + `params.characterId` when given, `batch_id` (column)
+ `params.bulk` when `batch` is given, `r2_prefix` under the character when `characterId`
(else `generations/{userId}/{id}`); `params.prompt`, `params.uploads`, `params.settings`,
`params.analysis`, `params.atlasUsd = estWanUsd(duration, resolution)`, `params.analysisUsd`,
`params.creditCost: 0`, `params.wan: true`, `width/height` nominal, the `[video] wan3 …` label
(from `src/lib/wan/label.ts` `wanRowLabel(settings, job)`, which the Studio hook also uses).
`/api/video` POST becomes: auth (401) → `readWanJob` (400) → clip present (400) → key (428
`no_atlas_key`) → `startWanJob({ …, characterId: body.characterId })` → map the result to the
same responses as today. `WAN_REFERS_DIRECT_R2` moves into wanStart.ts, still `false`.
`WanPostBody` (`useWanVideo.ts`) gains `characterId?: string | null`.

## 6. Studio (Slice H)
- `useWanVideo.ts`: `characters: CharacterWithAssets[]` (fetched on mount + `refreshCharacters()`),
  `form.characterIds: (string | null)[]` (one per person; Subject 1's is the video's
  `characterId`), `form.outfitAssetId`, `form.backgroundAssetId`; `applyCharacter(i, c, pick?)`
  → `characterToWan` fills that person's gender/name/face/body/expressions/outfit (+ the job's
  background when picked) and, only when the fields are still empty/default, the character's
  notes/extra/settings; `pickOutfit(i, assetId | null)`; the draft persists the ids (bump
  `DRAFT_VERSION`); `queue(id)` sends `characterId`; `loadJob(job, settings, analysis, row?)`
  restores `characterId` from `row.character_id` / `params.characterId`.
- `VideoTab.tsx`: above each Subject a plain `<select className="rs-select">` "Character"
  (— none —, the user's characters, "Manage characters…" → `/characters`); once picked: chips
  for the wardrobe ("no outfit" + one per outfit asset, default marked) and for backgrounds;
  the slots stay editable (a per-job override; changing a slot does not unset the character).
- `useStudioState.ts` `applyReuse`: pass the row so `loadJob` restores the character.

## 7. Characters pages (Slice H)
- `RailShell.tsx` `ITEMS`: `{ dest: "characters", icon: <lucide Users or UserRound>, title: "Characters", href: "/characters" }` after "board".
- `/characters` (`CharactersNext.tsx`): list tiles (default face thumb via `thumbUrl`, name,
  gender, "n outfits · n videos"), "New character" (name + gender Seg) → creates and opens it.
- `/characters/[id]` (`CharacterPage.tsx`): header (name Input, gender Seg, Delete with confirm);
  sections (`Group`): **References** — three `WanSlot`s (face/body/expressions) showing the
  default asset; drop/pick uploads with `uploadFile(file, { scope: { characterId, kind: "refs" } })`
  then `addCharacterAsset({ role, makeDefault: true })`; a small list under each slot when the
  role has several assets (star = set default, × = remove). **Wardrobe** — grid of outfit
  assets (`thumbUrl`), drop/pick many (scope `wardrobe`), star default, ×. **Backgrounds** —
  same (scope `backgrounds`). **Defaults** — notes `Textarea`, extra `Textarea`, resolution
  `Seg`, ratio select, describe checkbox → `updateCharacter` (debounced or Save). **Videos** —
  `generations` where `character_id = id` (user client, RLS), newest first, ≤ 200, `CardMedia`
  tiles with the row label + `≈ $atlasUsd on your Atlas key`, click → `/?reuse=<id>`; header:
  count and Σ `params.atlasUsd`. Realtime is not required (poll every 15 s while any row is
  pending/processing, like the batch drawer).

## 8. Bulk Wan mode

### 8.1 Batch and item params (Slices I and J agree on these)
```ts
// bulk_batches.params for kind "wan"
export type WanBatchParams = {
  kind: "wan";
  characterId: string; characterName: string;
  character: WanCharacter;                 // SNAPSHOT: {name, gender, face:{url,name}, body?, expressions?, outfit?}
  outfitAssetId: string | null; background: WanFile | null; backgroundAssetId: string | null;
  notes: string; extra: string; describe: boolean;
  analyze: boolean;                         // the batch-wide Gemini toggle
  settings: { resolution: WanResolution; ratio: WanRatio; duration: number | "auto" };
  costPerItem: 0; clips: number;
};
// bulk_items.params for a wan item (bulk_items.source_url = the clip's R2 URL; status starts "captioned")
export type WanItemParams = {
  name?: string; seconds?: number;           // client probe; the server re-measures at analyze/submit
  notes?: string; extra?: string; duration?: number;   // per-clip overrides; absent = the batch value
  analysis?: WanAnalyzeResult; analysisUsd?: number; analyzedAt?: string; analysisBilled?: boolean;
  job?: WanJob;                              // the merged job (after analysis) that generate-wan submits
};
```
Item statuses stay `pending | captioned | failed`. Wan items are inserted `captioned`.
`bulk_items.prompt` holds the composed prompt after analysis (display only).
`src/lib/bulkKind.ts`: `isVideoBatch(p) = p?.kind === "video" || p?.kind === "wan"`,
`isWanBatch(p) = p?.kind === "wan"` — every display branch that reads `kind === "video"`
today (BatchMonitor, SourcesHeader, BulkNext, useBatchEngine, BatchDrawer, MonitorRail,
SourcesGrid, MonitorRows, BatchesScope) switches to `isVideoBatch` for the video-ness and to
`isWanBatch` for Wan-specific copy; the SKY-only copy ("SKY was removed…", the resume freeze)
stays keyed on `kind === "video"`.

### 8.2 Seed (Slice I owns the type; J and the Board use it)
```ts
// src/lib/bulk-handoff.ts
export const MAX_WAN_CLIPS = 50;             // checked by the Board (refuse, never truncate), Bulk (cut + toast) and the server (400)
export type BulkSeed = { …existing…; wan?: {
  clips: { url: string; name?: string; seconds?: number }[];
  characterId?: string | null; outfitAssetId?: string | null; backgroundAssetId?: string | null;
  notes?: string; extra?: string; describe?: boolean; analyze?: boolean;
  settings?: { resolution?: WanResolution; ratio?: WanRatio; duration?: number | "auto" };
  overrides?: Record<string /* clip url */, { notes?: string; extra?: string; duration?: number }>;
} };
```
A seed with `wan` opens Bulk in clips mode (`applySeed`), everything else about the seed is ignored.

### 8.3 Routes (Slice I)
`POST /api/bulk/batch-wan` (no long work; `maxDuration` default): body
`{ characterId, outfitAssetId?, backgroundAssetId?, notes?, extra?, describe?, analyze: boolean,
settings: { resolution, ratio, duration }, clips: [{ url, name?, seconds?, notes?, extra?, duration? }] }`
→ 401 · 428 `{error:"no_atlas_key"}` (`getAtlasKeyForUser`) · `getCharacterForUser` → 404 ·
`characterToWan` (a missing face → 400 with its message) · 1..MAX_WAN_CLIPS clips (400
"Wan batches take at most 50 clips.") · every clip `isOwnStorageUrl` (400) · `seconds` given
and > 15.05 → 400 naming the clip · settings: resolution/ratio in the enums, duration "auto"
or an integer 2–30 (400) · per-clip `duration` same rule · notes/extra ≤ 10 000 chars → insert
`bulk_batches { user_id, name: "<characterName> · <n> clips", total: n, status: "preparing",
params: WanBatchParams }` then `bulk_items` rows `{ batch_id, user_id, idx, source_url: url,
width, height (from the client probe when given), status: "captioned", prompt: null, params:
WanItemParams }` (on an items insert failure delete the batch; a missing `params` column →
500 "run supabase/phase-ac-bulk-wan.sql") → `{ batchId, total }`.

`POST /api/bulk/analyze-wan {itemId}` (`maxDuration = 300`): 401 · item + batch must be the
user's and `isWanBatch` (404) · batch cancelled → 409 · `params.analysis` present → 200 with it
(idempotent) · build `job = { clip: {url: source_url}, characters: [batch.character],
background: batch.background ?? undefined, goal: item.notes ?? batch.notes, user: item.extra
?? batch.extra, describe: batch.describe }` → download + `probeClip` (`src/lib/wan/media.ts`;
> 15.05 s → item failed with the clip message) → `runAnalysis(job, seconds)` → `mergeAnalysis`
into a copy → `compose` → `bulk_items` update `{ params: { …params, analysis, analysisUsd:
usd, analyzedAt, seconds, job: mergedJob }, prompt: composed.prompt, status: "captioned",
error: null }` → `{ analysis, usd, checks }`. A who's-who failure or refusal → `status
"failed"`, `error: "analysis: <message>"` → 502/422 with the message. Temp files always cleaned.

`POST /api/bulk/generate-wan {itemId}` (`maxDuration = 300`): 401 · own wan item (404) · 409
cancelled · `generation_id` row pending/processing/completed → `{ generationId, skipped: true }`
· key → 428 · job = `params.job` ?? the plain job above · settings = `{ …batch.settings,
duration: item.duration ?? batch.settings.duration }` · `startWanJob(admin, uid, { job,
settings, analysisUsd: params.analysisBilled ? 0 : params.analysisUsd, analysis:
params.analysis, characterId: batch.characterId, batch: { batchId, itemId, idx }, key })` →
failure: `bulk_items.error = "submit: <error>"` and the route's status (400/502/500) with
`{error}`; success: `bulk_items { generation_id, error: null, params.analysisBilled: true }`,
batch `preparing → running` (conditional), → `{ generationId, jobRef, usd }`.
`/api/bulk/caption` and `/api/bulk/generate`: `isWanBatch` → 400 `{error:"not an image batch"}`.
`next.config.ts` `outputFileTracingIncludes`: both routes trace the ffmpeg binary.
`reconcileUserGenerations(admin, userId, opts?: { budgetMs?: number })` (default 20 000):
stop the loop once over budget (Wan rows first, as today; count the rest as skipped);
`/api/reconcile` exports `maxDuration = 60`.

### 8.4 Engine (Slice I) — `batchEngineCore.ts`
- `const wan = isWanBatch(params)`; the SKY freeze (`kind === "video"`) stays.
- Wan phase 1 (only when `params.analyze`): items with no `params.analysis` and status ≠
  failed (plus failed items whose error starts with `analysis:` when the loop was started by
  Retry) → `POST /api/bulk/analyze-wan {itemId}` with `WAN_ANALYZE_PARALLEL = 3`; transient
  state `analyzing` (bulkDerive `itemState` gains it, shown as "analyzing"); a failure → the
  item shows failed with its error.
- Wan phase 2: refetch; items captioned with no live generation (or a failed one) →
  `POST /api/bulk/generate-wan {itemId}` with `WAN_SUBMIT_PARALLEL = 2`; use `generationId`
  from the response; errors → `submit: …` as today; a 428 / "no_atlas_key" stops the loop with
  the notice "Save your Atlas key first — Studio › Video".
- `bulkDerive`: `groupBySource(perItem = isVideoBatch)`; `batchCost` for wan batches = 0
  credits, `usd` = Σ `params.analysisUsd` (app) and a separate `atlasUsd` = Σ `params.atlasUsd`
  (BYOK) from the generations; `useBatchEngine` `costInfo` exposes both.

### 8.5 Staging + UI (Slice J)
- `useBulkStaging.ts`: `srcMode: "images" | "frames" | "clips"`; clips reuse `videos` +
  `measureVideo`; new `wan` state exactly the seed's `wan` shape plus `characters`
  (`fetchCharacters`), `keyMeta` (GET `/api/carousels/key` — `/api/account/atlas-key` since 2026-09-26, the `ensureKeyMeta` pattern of
  `bulkCarouselCore.ts`), `overrides` keyed by staged clip id; `ready` in clips mode = key
  saved · character with a default face · ≥ 1 clip · no clip > 15.05 s, undecodable (width 0)
  or > 200 MB · phase idle; `cost = { atlasUsd: Σ estWanUsd(duration === "auto" ?
  wanAutoDuration(clip.duration) : duration, resolution), analysisUsd: analyze ? clips × 0.01 : 0 }`;
  `runClips()`: upload local clips (`parallel(list, 4, uploadFile)`), `POST /api/bulk/batch-wan`,
  then the same `activeBatchId` / `rs.lastBatchId` handling as `run()`; `applySeed` with `wan`
  → clips mode, remote clips with `width: -1` and `patchVideoMeta` like `videoSources`.
- `IngestTray`: third option "Clips · Wan 3.0". `SourcesHeader`: "n clips". `VideoSourceList`
  in clips mode: no frame scrubber; each card shows name, length (red "over 15 s"), and an
  "override" toggle revealing notes / extra / length (auto or 2–30) inputs.
- `BulkInspector` in clips mode: a single **Wan** tab — character `<select>` (+ "Manage
  characters…"), read-only `WanSlot`s of the default refs, wardrobe chips, background chips,
  Notes for Gemini, Extra instruction, Describe checkbox, **"Analyze every clip with Gemini"**
  toggle (default on; hint "≈ $0.01 per clip, app spend; turns your notes into prompt changes"),
  settings (resolution `Seg` + the three rates, ratio select, length auto/n), `AtlasKeyPanel`
  (from `src/components/ui/AtlasKeyPanel.tsx`, `product="wan"`); Engine tab hidden.
- `BulkInspectorFooter` in clips mode: "Queue n clips"; blocker order: key · character ·
  clips · over 15 s · undecodable · uploading; `BillingCostBox count={n} byok={{ usd: atlasUsd,
  note: "on your Atlas key" }}` + a line "+ ≈ $x Gemini analysis (app)" when the toggle is on.
- Monitor for wan batches: `MonitorRows` settings line `480p · 10 s · wan3 · ≈ $0.61 on your
  Atlas key` from the row's `params`, the item's composed prompt visible (title/expand),
  "reuse source" enabled (Studio Reuse restores `params.wan`); `MonitorRail` cost card: "≈ $X
  on your Atlas key" + "$y Gemini (app)"; input snapshot: character, outfit, notes, settings,
  analysis on/off; "Reuse these inputs in Bulk" → `sendBulkSeed({ sources: [], wan: {…} })`.
  `BatchDrawer` / `history/BatchesScope`: `BatchRow` cost for wan batches; reuse → the wan seed
  (the SKY toast stays for kind "video"). `BulkLightbox` / `BatchMonitor` / `BulkNext` /
  `SourcesGrid`: `isVideoBatch`.
- Costs: `CostsNext` ledger — a row with `batch_id` belongs to its batch even when
  `isWanRow` (check `batch_id` first); the batch line's cost = Σ analysisUsd (app spend) and
  shows "≈ $X on your Atlas key" as a note; `ContentCosts` (already batch-first) gets the same
  note. Studio Wan rows (no batch) keep the "Wan 3.0 videos · on your Atlas key" line.
  `summarizeSpend` unchanged.
- Board: `BoardDeps.sendClipsToBulk(clips: {url, name, seconds?}[])` → `BoardPage.tsx`
  `sendBulkSeed({ sources: [], wan: { clips } }); router.push("/bulk")`. Buttons: "Send to Bulk
  · Wan clips" in the selection bar for an all-video selection (next to the frames send) and
  "Send B# clips → Bulk · Wan" in the bundle popover (its videos only). More than
  MAX_WAN_CLIPS → refuse with a toast, never truncate. `BoardCard.seconds?` is stored from the
  trim route's `seconds` in `saveTrim` and from a player's `loadedmetadata`; the send toasts
  "n clips are over 15 s — Bulk will refuse them" but still sends.

## 9. Gates and reporting
- Every slice: `npx tsc --noEmit` clean, `npm run lint` 0 errors, `npm run wan:golden` 6/6,
  `npm run build` exit 0 with no "Turbopack build encountered … warnings" block (G, I, J).
- **G**: in-process tests (faked DB/R2/Atlas/fetch, the way Slice B did — see
  `opus5-changes/2026-09-24-wan30/NOTES.md`): `startWanJob` reproduces today's `/api/video`
  behaviour (prompt = golden 06, row columns and label, insert-first, 409 on a replayed id,
  502 after insert) and adds `character_id` + the character prefix + `batch_id`/`params.bulk`
  when given; characters routes (ownership, first-asset default, default promotion on delete,
  url prefix check); presign scope (ownership, key scheme, images only).
- **I**: in-process tests: batch-wan validation matrix, analyze-wan idempotency + stored
  params + failure path, generate-wan idempotent skip / 409 / link / preparing→running / 428
  stop, engine phases with faked fetch (analyze then submit, parallelism, Retry re-runs).
- **H** and **J**: Playwright click-through as `daniel` (password from Fable) on
  localhost:3005 — H: create a character, upload a face (+ one outfit) through the page,
  pick it in Studio › Video → face slot filled, wardrobe chip selects the outfit, prompt
  updates; reload restores; delete path. J: Bulk clips mode: drop the two test clips from
  `/Users/daniel/Projects/WAN3.0/prompts/wan30-replace-template/runs/2026-09-24_17-53-35/who-03-video.mp4`
  (copy it twice), pick a character, toggle analysis, see the cost line and blockers in
  order, per-clip override; Board: select videos → "Send to Bulk · Wan clips" lands in clips
  mode. **Never press Queue/Generate for real**; the `daniel` account now HAS an Atlas key, so
  the button will be enabled — stop there and prove it with a screenshot.
- Report: files touched (one line each), decisions, deviations with reasons, open questions
  for Fable, gate outputs verbatim, screenshot paths (under the session scratchpad).

## Wardrobe (2026-09-25b) — what changed after the release above
Daniel's decision: the wardrobe is an **account-wide library with folders**, not per
character. Full spec: the approved plan `/Users/daniel/.claude/plans/joyful-nibbling-kahan.md`
(2026-09-25b). The corrections to the sections above:
- **§1** `character_assets.role` is `face | body | expressions` only. New table
  `wardrobe_items (id, user_id, kind outfit|background, folder path, url, name, width, height,
  sort, created_at)` and `characters.default_outfit_id → wardrobe_items (on delete set null)`;
  migration `supabase/phase-ad-wardrobe.sql` moves any outfit/background assets into the
  library (folder = the character's name) and narrows the check.
- **§2** Library uploads key under `wardrobe/{userId}/{outfit|background}/{ts}-{uuid8}{ext}`;
  folders exist only in the DB. `PresignScope = { kind: "refs"; characterId } | { kind: "wardrobe"
  | "backgrounds" }`.
- **§3** `CharacterWithAssets` has three asset roles + `default_outfit: WardrobeItem | null`;
  `CharacterPick = { outfit?: WardrobeItem | null; background?: WardrobeItem | null }` (the caller
  resolves items; `characterToWan` only consumes them: outfit = `pick.outfit === null ? none :
  (pick.outfit ?? c.default_outfit)`, background = `pick.background` only); `resolveOutfit(c,
  wardrobe, pickId?)`. New `src/lib/wardrobe.ts` (types, `normalizeFolder`, `folderTree`,
  `itemsIn`, `wardrobePic`, `wardrobeScope`, fetchers), `src/lib/useWardrobe.ts`,
  `src/lib/wardrobeServer.ts`, `src/lib/apiCall.ts`.
- **§4** `PATCH /api/characters` accepts `default_outfit_id` (null clears; must be the user's
  outfit item, else 400 "That outfit is not in your wardrobe."). New `/api/wardrobe`: `GET ?kind=`,
  `POST {kind, folder?, url, name?, width?, height?}`, `PATCH {id, folder?, sort?, name?}` or
  `PATCH {renameFolder:{kind, from, to}}`, `DELETE {id}` (rows only; files stay).
- **§6** The Studio's wardrobe/background chips are gone; the Outfit and Background `WanSlot`s
  get a browse control (`onBrowse`) that opens `WardrobeFinder`; `pickOutfit(i, item|null)` /
  `pickBackground(item|null)` write the slot. (`form.outfitAssetId` never existed — it was
  derived by URL; that derivation is gone.)
- **§7** The character page's Wardrobe and Backgrounds groups are replaced by one "Default outfit"
  row (`WardrobePickRow`); the Characters list page gets "Wardrobe" and "Backgrounds" buttons that
  open the finder in manage mode; tiles say `{gender} · {n videos}`.
- **§8** `WanBatchParams.outfitId | backgroundId` (old `outfitAssetId`/`backgroundAssetId` are
  legacy, ignored by readers); `POST /api/bulk/batch-wan` takes `outfitId` (absent = the
  character's default outfit, null = none, id = that item else 400) and `backgroundId`; the seed
  carries `wan.outfitId` / `wan.backgroundId`; Bulk's Wan tab uses two `WardrobePickRow`s.
- **The finder** `src/components/ui/WardrobeFinder.tsx`: props `{ kind, open, initialFolder?,
  selectedUrl?, onPick?(item|null), noneLabel?, onChange?, onClose }`; `onPick` absent = manage mode.
- **Slices:** W1 server + lib (+ type-fallout edits) → Daniel applies phase-ad → W2 finder +
  Studio + character pages ∥ W3 Bulk UI. Notes: `opus5-changes/2026-09-25b-wardrobe/NOTES.md`.
- **Labels (2026-10-03)** — `supabase/phase-al-wardrobe-labels.sql` adds `labels` (jsonb, the agent's structured
  description: category, garments, footwear, colors, vibe, settings, season, coverage, quality, notes…; `{}` =
  unlabelled), `tags` (text[], lowercase) and `labelled_at` to `wardrobe_items`; `WardrobeItem.labels? / tags?` (every server
  read fills them). Daniel's agent writes them through the MCP (`wardrobe_label`, `wardrobe_label_many`, `save_to_wardrobe
  {labels, tags}`) and filters on them (`list_wardrobe`); in the app they live in ONE place — the finder's search box also
  matches the tags and the label's name / category / colors / vibe (every typed word somewhere). No chips, no tag editor,
  nothing else in the UI changes. Detail: docs/MCP.md "Wardrobe labels (2026-10-03)".
- **Wardrobe descriptions (phase-bb, 2026-10-14; AN1, 2026-10-29 — the derived line only)** — `wardrobe_items.description`
  (+ `description_model`, `described_at`, `description_cost_usd`): one line ≤ 120 characters, garment-first, the outfit's
  name in the Copy sheet and the Studio (`wardrobeDescribe.ts displayNameOf`: the line ≤ 60 …, else `labels.name`
  humanized, else the file name). Since AN1 it is only ever DERIVED from the labels (`descriptionOfLabels`: the garments
  → the vibe → the settings; `description_model` "labels", $0, no model call): written in the insert when the agent saves
  an outfit with labels (`save_to_wardrobe` — its answer's item carries `description` only then) and re-derived on every
  labels write (`writeWardrobeLabels`). An upload (`POST /api/wardrobe`) has no labels, so no line; nothing runs after the
  answer. A line written from the picture by the retired describe (before AN1) is kept as it is. Golden
  `npm run wardrobe:labels-golden`.
- **The Library tab (LB1, 2026-11-04)** — the wardrobe is also a page, `/library` (a strip tab after Saved; the phone: the
  account menu), built from the pick window's parts; the kinds' top folders read Clothing · Backgrounds · Misc (display
  only); a picture's detail shows its labels and tags read-only and sets a character's default outfit ("Default for…").
  See `docs/LIBRARY.md`.
- **Character folders (LB3, 2026-11-05)** — the Library page's tree puts each character's folder first (her LINKED pictures + her
  ★ default outfit), then Everything; a link is a `wardrobe_character_items` row beside the picture (`supabase/phase-ca-library-
  character-links.sql`; `POST /api/wardrobe/links`; `GET /api/wardrobe` items carry `characters`) — no path, `kind` or
  `default_outfit_id` changes. See `docs/LIBRARY.md` "The tree, the characters' folders and the links (LB3)".
- **The Character page (CH1, 2026-11-05)** — `/characters/[id]` reads, top to bottom: the header · **References** (SUPERSEDED
  2026-11-11 by the sheet of 18 — "The character page on slots" below; was Face · Body · Expression sheet · Extras; since CH1 a click on a picture opens it full size in the app's lightbox — the group's pictures the
  set, ← →, Download original · Open original; the tile's menu moved to a "…" on its corner, desktop only; the phone's tiles
  open the lightbox too) · **Library** (NEW — her folder in the Library: her LINKED pictures + her ★ default outfit, drawn by the
  Library's own parts — `src/components/library/CharacterFolder.tsx` mounts `useLibraryData` · `useLibraryBody` with her folder
  fixed · the page's detail `LibraryDetail.tsx`: the grid with the ★ chip and the Upload tile, a picture's detail as a right
  panel (the phone: the sheet) with "Remove from <name>"; the head: **Add from the Library** — the pick window, one picture a
  pick, linked to her with ONE `POST /api/wardrobe/links` — and **Open in the Library** → `/library?folder=character:<id>`; the
  section is a drop zone for files: "Drop to upload to <name>" → the Library's upload into `outfits`, then linked to her; empty:
  "Nothing linked yet — drop pictures here or add from the Library.") · **Voice** (VO1's agency voices; since CH1 each a
  `VoiceTile`: the name + note, Download · Open, ◯▶ and a 48-bar waveform — the sample's own peaks when our storage serves it
  (decoded once in the browser), else a pattern seeded from the voice's id; the time; one voice plays at a time, at the app's
  one volume; no native player) · **Made with**. See `docs/LIBRARY.md` "Her folder on the Character page (CH1)".

## Props + editable prompt (2026-09-25d)
Any reference picture (a car, a handbag, a place) can join a Wan 3.0 job with a short label, and
the Studio's prompt can be edited by hand. Full spec: the approved plan
`/Users/daniel/.claude/plans/joyful-nibbling-kahan.md` (2026-09-25d). No migration. The wording
now lives in the repo (`src/lib/wan/templates.ts`; `scripts/wan-sync.mts` (script deleted 2026-09-26) retired — see
`docs/WAN30_PORT.md` ground rules).
- **Types** (`src/lib/wan/types.ts`): `WanProp = { url: string; name?: string; label: string }`;
  `WanJob.props?: WanProp[]`; `WanUpload.role` gains `"prop"`, and a prop upload carries
  `label` and `index` (its place in `job.props`; no other role has either). `WanCharacter` unchanged.
- **Tokens / upload order** (`uploads()`): clip, each character's face/body/expressions/outfit,
  the background, **then the props** in `job.props` order — earlier tokens never shift. A prop
  counts only once it has a url (a row still uploading takes no token; `index` still points at
  its row). Token maps key uploads with `uploadKey(char, role, index?)` → `char:role`, plus
  `:index` for a prop.
- **Composer** (`compose.ts`): `MAX_PROPS = 6`, `MAX_PROP_LABEL = 120`, `PROP_LABEL_ERROR`,
  `propLabelOk(label)`. `checkJob`: a prop label missing / blank / > 120 characters (trimmed) /
  multi-line / holding `@` → `WanJobError` "Give the reference a short label, e.g. 'the red
  Porsche'."; more than 6 → "A job takes at most 6 references; remove N."; the >10-picture
  refusal's per-list ends with `references: N`. `compose()` fills `[[props]]` (one `PROP` line per
  reference, label trimmed; `""` when none) and `[[props_tokens]]` (`@Image5, @Image6`). The JOB
  template prints them after the background line (References) and as one sentence after the
  character constraints (Constraints). Golden case `07-props` is the regression fixture.
- **Gemini** (`analyze.ts`): after the background, one text part per prop — `The user's reference
  "<label>", @ImageK in the prompt:` — plus its picture; `allowedTokens` includes prop tokens, so
  notes / changes may cite them. ANALYZE_PROMPT's "You get:" sentence names them.
- **Requests** (`request.ts`): `readWanJob` reads `job.props` (≤ 6; each `{url, name?, label}`,
  our own storage, label 1–120 on one line with no `@`, stored trimmed; name capped at 200);
  `readWanProps(raw)` does the same for a bare list (Bulk). Messages: "A job takes at most 6
  references.", "The references must be a list of pictures.", "Reference N must be one of your
  uploaded files.", "Reference N has no picture.", "Reference N must be an uploaded file.", and
  `PROP_LABEL_ERROR`.
- **The override contract** (Studio only): `POST /api/video` takes `promptOverride?: string`
  (`WanPostBody.promptOverride`; null = absent; not text → 400 "The edited prompt must be text.").
  `startWanJob` (`StartWanInput.promptOverride`) runs `checkPromptOverride(text)` right after
  `compose()` — pure, exported from `compose.ts` so the Studio can run the same check live: trimmed;
  not empty ("The edited prompt is empty."); ≤ 20 000 ("The prompt is N characters; Wan 3.0 takes
  at most 20,000 characters."). Both 400s, before anything is written. **Nothing else is checked
  (2026-09-26, Daniel: "if i decide to edit the prompt completely i will edit it")**: the edit may
  name tokens that are no upload and skip uploaded pictures — the Studio shows that as a non-blocking
  hint under the text ("Not mentioned: @Image4 (Subject 1’s outfit)", "@Image9 isn’t an uploaded
  picture"; `promptTokenHint` in `useWanVideo.ts`). Then Atlas gets the override;
  `params.prompt` = what shipped, `params.composedPrompt` = the composed prompt,
  `params.promptEdited: true`; the response `prompt` = what shipped; the row label and
  `params.job` (pure, compose-able) are as without an override. Absent → exactly the old
  behaviour (no `composedPrompt` / `promptEdited` keys).
- **Bulk snapshot**: `WanBatchParams.props: WanProp[]` beside `background` (batches made before
  have none — readers treat that as `[]`). `POST /api/bulk/batch-wan` takes `props:
  [{url, name?, label}]` (readWanProps; absent / null = none) and refuses, before writing, a
  clip job Wan cannot take (`checkJob` on the item job: e.g. > 10 pictures). `wanItemJob` adds the
  props after the background; `analyze-wan` / `generate-wan` read them through `readWanJob` as
  before; `generate-wan` never sends an override.
- **What P2 builds (Studio)**: References rows after Background (`WanSlot` + label `Input`, ×, "+ Add
  a reference" up to `MAX_PROPS`), `SlotPath {kind:"prop", i}`, props in `inputSig` /
  `pictureCount` / `cleanJob` / `toUiJob` / draft / Reuse (`params.job.props`); the "Edit prompt"
  toggle (Textarea prefilled with the composed prompt, live `checkPromptOverride`, counter, "Reset to
  composed", stale-edit notice, draft `promptOverride` + `promptBase`, `queue()` sends
  `promptOverride`, Reuse of a `params.promptEdited` row restores it). `VideoTab`'s `ROLE_WORD`
  already has `prop: "reference"` (P1 type fallout).
- **What P3 builds (Bulk)**: the wan form's `props: {slot, label}[]` (uploads via `uploadFile`),
  `wanBatchBody` sends `props: [{url, name?, label}]`, seed `wan.props`, `BulkInspector`'s Wan tab
  References rows after Background, `MonitorRail` lists the snapshot's props.
- **Slices:** P1 core + server → P2 Studio UI ∥ P3 Bulk UI. Notes:
  `opus5-changes/2026-09-25d-props-prompt/NOTES.md`.

### Misc (2026-09-30)
Daniel: "props can be anything — more clothes, another person … give props a folder in the wardrobe
like outfits and backgrounds, and rename Props to Misc." The bar's **Props** grid is now **Misc**
(title "Misc", count `n/6`, "+" tooltip "Add a reference. Mention it in your notes to use it."), and
its pictures have a library: the wardrobe's third kind.
- **Kind** `misc` (`WardrobeKind = "outfit" | "background" | "misc"`, `WARDROBE_KINDS`,
  `isWardrobeKind`); presign scope `{ kind: "misc" }` (`wardrobeScope("misc")`) → R2
  **`wardrobe/{user}/misc/`** (pictures only, the wardrobe's limits). Same table, folders, routes.
- **Migration** `supabase/phase-aj-wardrobe-misc.sql`: drops + re-adds `wardrobe_items_kind_check`
  with `'misc'`. Before it runs, a Misc row is refused (Postgres 23514) and `/api/wardrobe` answers
  500 "run supabase/phase-aj-wardrobe-misc.sql" (`wardrobeServer.ts`) — the finder shows "Upload
  failed — <file>: run supabase/phase-aj-wardrobe-misc.sql"; nothing crashes.
- **Finder**: a third tab **Misc** ("All misc", "Choose a reference", reference / references); the
  Characters page header opens it beside "Wardrobe" / "Backgrounds"; pick mode can hide its "None"
  cell (`hideNone`).
- **The grid** (`PropsGrid`, with `onAddUrl`): "+" → the finder on Misc (pick, or upload into the
  library there) → the label (`PropLabelDialog`) → the prop, by the library picture's URL. Pictures
  dropped on the grid are uploaded into Misc first (scope misc + the wardrobe row), then labelled.
  A duplicate reference is allowed (its own token, as before); removing a library picture leaves
  the R2 file, so a draft's prop keeps working. Without `onAddUrl` the old file flow stays.
- **"Misc is all"** (Daniel, same day): the grid's finder is `allKinds` — All | Outfits | Backgrounds | Misc, opens on All (every picture, newest first; search spans every kind); an upload on All lands in misc, on a kind tab in that kind.
- **Prompt**: unchanged — `src/lib/wan/**` still says "reference" (`npm run wan:golden` 7/7).
  Notes: `opus5-changes/2026-09-30-refpick-misc/misc/NOTES.md`.

## Character thumbnail (2026-09-26)
Daniel: the cards should not have to show the reference face. A character may now carry a
**thumbnail** of its own — for display only.
- **Data**: `characters.avatar_url text` (null = none) — `supabase/phase-af-character-avatar.sql`
  (Daniel runs it by hand). `Character.avatar_url: string | null`.
- **Never a reference**: Wan never sees it. `characterToWan` is unchanged — a job's face is always
  `defaultAsset(c, "face")`.
- **Showing a character**: `characterAvatar(c)` in `src/lib/characters.ts` = `c.avatar_url ??
  defaultAsset(c, "face")?.url ?? null` (SUPERSEDED 2026-11-11, DECISIONS 6: slot 01's original, else `avatar_url`, else null —
  the 01 figure; "The character page on slots" below). Every place that shows a character's picture uses it:
  the Characters cards (done). Still to switch, in Studio and Bulk: `CharacterPicker`, the
  bar's person card / who chips, and the `BulkBar` picker + stack.
  Job snapshots (History, the lightbox, the batch drawer) keep showing the job's own face.
- **API**: `PATCH /api/characters { id, avatar_url }`. The URL must be our R2 and sit under
  `characters/{user}/{character}/`, like the assets route; `null` clears it. The browser uploads with the
  existing refs presign scope (`{kind:"refs", characterId}` → `…/refs/`) — no new scope.
- **Before phase-af**: the reads select `avatar_url` and, on a missing-column error (42703 /
  PGRST204), read again without it (every `avatar_url` is null). So GET, the page and jobs keep working.
  A PATCH of `avatar_url` answers 500 `run supabase/phase-af-character-avatar.sql`
  (`charactersDbError` names phase-af when the error mentions `avatar_url`).
- **UI** (REMOVED 2026-11-11, INT1: with slot 01 as her avatar a picked thumbnail showed nowhere — the settings sheet has no
  Thumbnail row; the column stays, read by `characterAvatar` while 01 is empty, and the API and the MCP still write it; as it
  was): the character page's side panel, above the name — "Thumbnail": a 3:4 slot 78 px (cover,
  `object-position: 50% 15%`, no crop). It shows a "★ face picture" badge while it falls back to the face.
  Click or drop a picture → upload → PATCH, and the autosave footer says "Saved · hh:mm" (or the error).
  Hover ✕ (only when one is set) → null. Hint: "Shown on cards and in the bar. Not a reference —
  Wan never sees it."

## Per-clip outfit / background in Bulk (R8, 2026-09-26)
Daniel: "i input 16 videos but 4 of them with one outfit and other 4 with the other outfit and maybe a
different background … character is always the same for bulk so we can only change outfit backgrounds".
The batch's Outfit / Background stay the defaults; any clip may carry its own. No migration.
- **Client** (`useBulkStaging.ts`): `WanClipOverride.outfitId?` / `backgroundId?` — undefined = the batch's,
  null = none (the clip's own clothes / background), a wardrobe id. Independent of `on` (notes / extra /
  length). `setClipLook(ids, kind, item | null | undefined)` sets it for every selected clip;
  `wanOwnLookId` drops an id that is no longer in the wardrobe (→ the batch's); `wanClipLook` = what a
  clip will use (`clipLooks[id]`: outfit / background + own flags). The 10-picture check runs per clip
  with its own look (`jobProblems` → `perClip[id].problem` + a blocker "<clip>: …"); the batch-level
  check is used only while there are no clips.
- **Body** (`wanBatchBody`): `clips[i].overrides = { outfitId?, backgroundId? }` — only the keys the clip
  sets; absent when it has none.
- **Route** (`/api/bulk/batch-wan`): `readClipLooks` (absent / null overrides = none; each key absent,
  null, or a non-empty string — else 400 "Clip n: that outfit must be a wardrobe id or null.") → ONE read
  of every id named (`listWardrobeItemsByIds`) → `resolveClipLooks`: an id that is not the user's item of
  that kind → 400 `"<clip>": That outfit is not in your wardrobe.` / `… That background …`, before
  anything is written. Then every clip's job is `checkJob`ed (prefixed with the clip when there are
  several).
- **Item snapshot** (`WanItemParams`): `outfit?: WanFile | null`, `background?: WanFile | null` (the
  `wardrobePic` of the item; null = explicitly none; absent = the batch's) + `outfitId?` / `backgroundId?`
  for Reuse. Editing or deleting the wardrobe picture later never changes the batch.
- **`wanItemJob`**: a copy of the batch character with the item's outfit (a picture replaces it, null
  deletes it, absent keeps the snapshot's); the background likewise. `analyze-wan` and `generate-wan`
  build their jobs through it (and `generate-wan`'s `params.job` is analyze-wan's merge of that job), so
  both pick it up unchanged. Tokens renumber per clip (a clip with no outfit has one picture less).
- **Reuse**: `BulkWanSeed.overrides[url].outfitId / backgroundId`; `wanSeedOf` reads them from the items
  (`wanItemView`), `applyWanSeed` restores them (an id not read yet keeps the "Loading your wardrobe…"
  blocker until the library confirms it).
- **UI** (Daniel: "dont add more UI boxes … use the existing generation bar"): the clip grid selects
  (click = that clip, ⌘/ctrl-click toggles, shift-click = a range, ⌘A = all, esc or a click on the empty
  grid = none). With a selection, the **Bulk bar's own Outfit / Background slots edit the selection** —
  the line under each heading reads "for c-002" / "for 4 selected clips" ("every clip" with none
  selected): a pick in the finder = their own, the slot's ✕ or the finder's None = none, "Batch’s" under
  the slot = back to the batch's; the slot shows the selection's picture (the batch's at 55 % with a
  "batch’s" badge; "Mixed · pick to set all" when they differ). With nothing selected the slots edit the
  batch defaults and note "N clips use their own". ONE selected clip also gets the pre-R8 sheet beside
  the tile (its Notes / Extra instruction / Length — no outfit / background there); holding ⇧ or ⌘ fades
  it so a tile under it still takes a range / toggle click; a click outside only hides it. Each tile shows
  the outfit and background it will use as two 26 px 1:1 thumbs bottom-right (own = full opacity, the
  batch's = 55 %, none = nothing). Monitor rows show the item's own outfit / background in a fixed column
  beside the source. A trimmed clip shows only its 0:14 length (no "trimmed" badge).

## Per-clip Misc (2026-09-30)
Daniel: "make misc also be per clip in bulk". R8's override design, extended to the Misc references: the batch's
Misc (`props`) stays the default; any clip may carry its OWN list instead. No migration. Notes:
`opus5-changes/2026-09-30-bulk-clip-misc/NOTES.md`.
- **Semantics**: `clips[i].overrides.props` absent = the batch's Misc; a list (possibly empty) = THIS clip's references
  INSTEAD of the batch's — replace, not append: one list per clip, and what the clip's sheet shows is what runs. Each
  entry `{url, name?, label}` exactly as `readWanProps` reads it (our files, ≤ `MAX_PROPS` = 6, `propLabelOk`).
- **Route** (`/api/bulk/batch-wan`): `readClipLooks` reads `overrides.props` beside the outfit / background — not a list
  (null too) → 400 "<clip>: the references must be a list of pictures (an empty list = none)."; readWanProps' own words
  prefixed with the clip ("Clip 2: a job takes at most 6 references.", "Clip 1: reference 1 must be one of your uploaded
  files.", "Clip 1: give the reference a short label, …"). No wardrobe read for them (like the batch's, the pictures are
  our files). `resolveClipLooks` puts the list into the item snapshot; every clip's job is then `checkJob`ed with its
  own list (the 10-picture cap per clip, named by the clip when there are several).
- **Item snapshot**: `WanItemParams.props?: WanProp[]` — written at create; absent = the batch's. `wanItemJob`: a list
  replaces `job.props` (an empty one = no references), absent keeps the batch's; `analyze-wan` / `generate-wan` build
  their jobs through it, unchanged. Tokens renumber per clip, like the outfit case (a clip with no outfit and its own
  two references: `@Image5`, `@Image6` …). Removing the Misc row from the wardrobe later leaves the snapshot URL working.
- **Client** (`useBulkStaging.ts`): `WanClipOverride.props?` (undefined = the batch's, `[]` = none; independent of `on`);
  `setClipProps(ids, list | undefined)` (every id the same list — a selection, like `setClipLook`), `addClipPropUrl(ids,
  url, label, name)` / `removeClipProp(ids, index)` — copy-on-write: a clip on the batch's list starts from the batch's
  ready references (refused with a toast while a batch picture is still uploading; the pure steps are `withClipProps` /
  `withClipPropAdded` / `withClipPropRemoved`); `clipMisc[id] = {own, props: [{url,
  label, token?…}]}` — the tokens as THIS clip's job numbers them; `clipLooks[id].miscOwn`. The per-clip check
  (`jobProblems` → `perClip[id].problem` + the blocker "<clip>: This job needs 11 pictures …") keys on the look AND the
  list. `wanBatchBody` sends `overrides.props` only for a clip that has its own; `wanOverrideOfSeed` restores it.
- **Reuse**: `BulkWanSeed.overrides[url].props`; `wanItemView` / `wanSeedOf` read it from the items (an item without the
  key — every batch before this — is the batch's); `wanOverrideOfSeed` cleans it (`wanCleanProps`).
- **UI**: the clip's sheet (one clip selected) gains, under Length, the Studio's Misc grid (`PropsGrid` with `onAddUrl`:
  "+" → the finder over the whole wardrobe → the label; a picture dropped on it goes into Misc first) beside a list of
  the references with this clip's tokens, "The batch’s" / "This clip’s own", and "Use the batch’s Misc" (back to the batch's).
  The finder and the label dialog belong to the sheet: a click or Esc there never closes it; everything is in the store
  at once, so closing the sheet keeps it. The item detail in the monitor lists the clip's references — "misc: … · this
  clip" (its own; "none · this clip" for an own empty list), else "… · batch’s". Not built in this slice (files outside
  it — NOTES "Glue"): the clip tile's "own misc" badge (ClipGrid.tsx, from `clipLooks[id].miscOwn`), the bar's Misc grid
  editing a multi-clip selection (BulkBar.tsx; the store's setters already take `ids`), the monitor rail's "Misc" label.
- **Gate**: `npm run wan:golden` also runs "bulk per-clip checks" (readClipLooks / resolveClipLooks / the snapshot /
  wanItemJob tokens / the per-clip cap / Reuse round trip / wanBatchBody / the select-many setters) after the 7 prompt
  cases, which are unchanged: "7/7 prompts byte for byte · 7/7 upload orders" then "41/41 bulk per-clip checks".

## The saved look (V1, 2026-10-14)
A character's `settings` (jsonb, no migration) gains `body?: { sizes, bust, waist, hips, butt, fitLine,
clingyFabric, skinLine, handsLine }` (`naturalButt` removed 2026-12-18, NE1; a stored look's old key is dropped) — the one-call Video's body inputs (docs/WAN30_PORT.md "One call (V1)";
`src/lib/bodyLook.ts`). Edited in the settings sheet ("…" on the character page, the **Body** group: Body sizes
Use sizes / Picture only, the four size selects — off while Picture only —, the five lines), saved with her other
defaults. Writers: `settings.body` given = checked whole (`checkBodyLook`; missing keys take the defaults); `null` = cleared;
**absent = the stored look stays** (`updateCharacter` keeps it — the MCP's `character_update`, which cannot set a look,
never wipes it). Prefilled wherever a run of `builtin:video` starts with her: the Run popover (`useRunValues`: defaults
< preset < her look < the edits), the Copy sheet and every route run (the run route fills an item without body inputs —
the settings line says "body: …"), MCP `run_workflow` (the same function). No look = picture only.
Elena's look (bust massive · waist thin · hips wide · butt big, the lines on, clingy off) is seeded by Fable (the SQL in
`opus5-changes/2026-10-14-trending-hub/v1/NOTES.md`).

## Slots (SL1, 2026-11-11 — her 18 reference pictures; builds on EX1's four kinds below)
Daniel, 2026-11-10 / 11: "drop 13 from everyone or put it in extra … so we have 18 main ones" · "just finish everything urself the
designer is done". Decisions: `opus5-changes/2026-11-11-reference-slots/DECISIONS.md`; the constants: `src/lib/characterSlots.ts`
(the 18 numbers and names, the families, the sheet's rows, the pickers' page order, the file-name rule `slotOfFileName`, the label
rule `nextSlotLabel`, the turn's five, the eight templates). Migration `supabase/phase-cf-character-asset-slots.sql` (FOR DANIEL TO
REVIEW AND RUN; APPLIED 2026-11-11 13:05:56Z by Fable on Daniel's "apply" — its APPLIED line) + its rollback.
- **The data**: `character_assets.slot` (1–18; null = in no slot) with `character_assets_one_slot` (one picture per character and
  slot) and two checks — slot 1–18, and a slotted row's role is the slot's with for_use `any`; `character_assets.nobg_url` (its
  no-background copy, our storage under her folder; null = none yet — jobs send `url`, the original). On `characters`:
  `height_cm` (100–220), `turn` ({base, frames, width, height}) and `templates` (a template's key → its picture's URL), read-only
  for now (Fable records them; the reads keep only a turn / templates on our storage).
- **The kind follows the slot (M1)**: 01 = role `face` with the ★, 08 = role `body` with the ★, every other slot = role `extra`
  labelled with the slot's fixed name ("Left profile"). So `pickAsset` / `defaultAsset` / `characterToWan` take 01 and 08 as her
  main face and body with no change, the other sixteen ride wherever an extra rides, and no picture has role `expressions`
  any more (the Expressions position of a job is simply empty — Wan's existing no-sheet words; `src/lib/wan/**` untouched).
- **The writers** (`charactersServer.ts`, the same functions as before — the route and the MCP share them):
  - `addCharacterAsset` with `slot`: the slot gives the kind, the ★ (01 / 08 — the old ★ of the kind is unset), the label and
    the use; anything else asked with it is refused in words. A filled slot → the picture is stored in Extras as "{name} 2"
    ("… 3" — the slot's own picture holds the name), nothing replaced by a name; `replace` → stored, then the old ROW deleted
    (its file stays, it passes no ★ on), then the new one takes the slot. Two uploads racing for an empty slot: the loser's 23505
    on `character_assets_one_slot` sends it to Extras under the next label (CHANGES §5). A slot is CLAIMED with no ★ first and
    01 / 08 take the ★ after, so a lost race never touches anyone's ★. `nobgUrl` = the copy (the url's folder rule).
    A picture left in Extras by a slot add re-reads her labels: adds for one slot at once (a drop records three files at a
    time) never share one — the first stored keeps "{name} 2", the later ones take "… 3", "… 4" in stored order (best effort;
    nothing in the database keeps labels unique). Replace deletes the old row only while it is still in the slot (one moved
    to Extras in between is never deleted; `replaced` only when a row went). INT1 repair: `replace` is `true` (whoever holds the
    slot then — the MCP's) or an asset id (the page's: the picture the person saw there) — named, only that one is deleted;
    another holding the slot by then (put there from another seat, or by a Put in a slot a second earlier) stays, and the new
    picture stays in Extras under its label (`placed: "extras"`); an empty slot it simply takes.
  - `updateCharacterAsset` with `slot`: a number = Put in a slot (an empty one: it moves in; a filled one: the two swap — the
    picture there leaves first, as an extra under the slot's name, which the mover now holds, so "{name} 2" or the label the
    mover frees); null = Move to Extras (an extra under the slot's name, "{name} 2" … when another picture holds it; leaving 01
    / 08 leaves that ★ empty). Unset first, once more on a 23505 (a second failure → 409 in words). A slot change goes alone;
    slot to slot is refused (Move to Extras first). A slotted picture's ★, use and label are its slot's: a change is refused
    ("A slot's ★ is fixed …", "A slot serves every model …", "A slot's name is fixed …"); the same values pass. `nobgUrl` sets
    or clears the copy. A picture that leaves a slot goes to the end of her extras (the highest extra's sort + 1). Each write
    asks the slot it was read in: the picture a swap pushes out only while it is still there, the mover only while it is in
    no slot (one that went into a slot in between stays there, and the picture already pushed out goes back), Move to Extras
    only from its slot — a picture moved by someone else in between stays where it went; the answer is the row as it is now.
  - The copy (`nobgUrl`, add and update, the route and the MCP alike) is read from its file after every cheaper refusal
    (`copyPictureError`, the url pre-flight's probe): a PNG with its size in its header ("The no-background copy is JPEG; it
    must be a PNG …"). No size rule: the copy is trimmed to her and never reaches a model.
  - `deleteCharacterAsset`: a slotted picture passes no ★ on (removing 01 never hands the face ★ to an old face).
  - The add's answer keeps `added_by` on every path (INT1): crown's, placeInSlot's and settleLabel's answers ask no `added_by`,
    so the insert's stamp is carried onto them (`withStamp`).
  - While 01 / 08 are filled, a picture of no slot is never made the face / body ★ (add `makeDefault`, update `isDefault`):
    "Slot 01 holds her main face: put the picture in 01 instead (the ★ follows the slot)."
- **Before phase-cf**: every read goes again without the new columns (no picture is in a slot; the character has no height /
  turn / templates); a slot or a copy is refused with "the slots migration is not applied yet
  (supabase/phase-cf-character-asset-slots.sql)" — 409, nothing written; `GET /api/characters/roles` answers `{ …, slots: false,
  slotsWords }` from a no-write probe (`charactersServer.slotsApplied`). Every other body works as before.
- **The API** (`/api/characters/assets`): POST `+ { slot?, replace?: true | asset id, nobgUrl? }` (role may be left out with a slot) → `{ asset,
  placed: "slot" | "extras", replaced? }`; PATCH `+ { slot?: 1–18 | null, nobgUrl? }`. Client: `addSlotAsset`, `setAssetSlot`,
  `setAssetCopy` (`src/lib/characters.ts`); `slotOfAsset(a)` is the one reading of a picture's slot. MCP: `docs/MCP.md` "Slots".
- **Not in SL1**: the page (References), the Studio's pickers (slot order, the `slot is null` filters on the extras toggles), the
  avatar rule, the import of the five sets, the copy engine, her turn and the templates in the UI.

## The character page on slots (UI1–UI4, UI7, INT1 — 2026-11-11)
The handoff `design/2026-11-11-reference-slots-brief/handoff/reference-slots-round-1/CHANGES.md` (direction D · Sheet, picked by
Daniel), `DECISIONS.md` and the slices' pages `docs/changes/2026-11-11-reference-slots-{sl1,ui1,ui2,ui3,ui4,ui7,int1}.md`. The
model is `src/components/characters/slotsModel.ts` (pure); the figures are `public/figures/NN-shape.webp` / `NN-tone.webp`.
- **The header**: her avatar is slot 01's ORIGINAL (`characterAvatar`), else `avatar_url`, else her 01 figure on `--m-tile` (a man:
  the tile alone) — `Characters.tsx CharacterPic`, cropped 50% 30% (the card 50% 25%); the meta line `Not used yet` for a new
  character (`pageMeta`); the ambient blurs her avatar, else her first picture on the page (`ambientPicture` — off only with no
  pictures). The settings sheet ("…") has no Thumbnail row (INT1).
- **References** (`References.tsx`): the head `References` · `{n} of 18` (her filled slots) · `Pictures` | `Templates` · `Upload`;
  her turn stage (`TurnStage.tsx`, `characters.turn`: 60 frames, drag / ← → / Play; without one, the five slots it needs) beside
  the sheet of 18 (1440: 03 04 01 05 02 · 16 17 14 18 15 over the floor 06 07 · 10 08 09 11 · 12 13; 390: 5 · 5 · 4 · 4); a slot
  shows her no-background copy whole on the tile floor (else the original), an empty one her figure and the add mark; its
  Options (1440): Replace · Move to Extras · Download original · Remove picture. Extras as EX1 built them, plus **Put in a slot**
  (01–18: an empty number moves it in, a filled one swaps; a number with a picture going up to it, or one an extra is being
  put in, is off).
- **Adding**: files go by their names (`placeFiles` — a leading 01–18 to that empty slot, else Extras as "{name} 2"; no number →
  Extras, asking the label), one file on a tile takes that tile (a filled one is replaced); a toast says where they went. Each
  picture shows on its tile at 50 % with the 2 px bar (the upload 0–70 %, the record 100 %); a failed one turns its slot red.
  INT1: ONE read of her per upload batch (was one per picture as well); a bar leaves with the first read that began after its
  picture was recorded. A Put in a slot clears the slot's red and holds the slot — no Replace / Move / Remove, no drop, no
  tap, its number off in the other extras' Put in a slot — until a read that began after its PATCH lands (the bars' rule).
  Every Replace (Options, a file dropped on the tile, the lightbox's sheet) names the picture the person saw there, so the
  server replaces only it; a picture for a slot that changed in between goes to Extras and a toast says so ("{nn} changed in
  between, so {file} went to Extras as {label}.").
- **The lightbox** (UI3, wired by INT1): `slotLightbox.ts slotLightboxItems` — her filled slots by number, then her extras;
  each opens on its no-background copy with the `No background` · `Original` switch; the rows Slot (an extra: Label) · Size ·
  File · Added · Added by (team accounts, the name alone); Download original, Download no background (PNG), Open original, Copy
  id = the asset's uuid; the phone's (i) sheet adds Replace (the lightbox's own picker) · Move to Extras · Remove picture, none
  of them on a held picture (going up to its slot, a write in flight, an extra moving into its slot). A picture that leaves the
  set closes it.
- **Templates** (`TemplatesView.tsx`, `characters.templates`): three since TP1 (2026-11-13; were the eight 16:9 sheets) — Bodies
  (08 09 11) · Face (01) · Faces (14 02 03), keys `bodies` · `face-front` · `faces` (any other key is ignored), 3 to a row at 1440
  and 390, each in a white square with the picture contained; a waiting one shows its missing numbers; a click opens the stored
  file in the lightbox at its own ratio (the `<W>x<H>` in its file's name, else the template's); Download at 1440.
- **Elsewhere**: the Characters card's chips `Set · {n} of 18` / `No set` / `Turn` and its picture the same rule; ⌘K's character
  rows lead with the same avatar (one slot-01 read on the server — `characterAvatarServer.ts`, shared with the Reviews' names),
  cropped 50% 30%, and a woman with none gets her 01 figure (INT1).
- **Later** (not built): making her turn in the app, re-making the templates when a slot changes, the no-background copy for
  pictures added in the app (until then a new picture shows whole with its background), the Studio's pickers in this page's
  order.

## Roles: Face · Body · Expressions · Extras (EX1, 2026-10-25 — supersedes AR1's solo / full below)
Daniel: "in the character, there should be face, body, expressions, and like extra … that's where everything else will go
… sometimes it can be face, sometimes it can be a full character sheet." Brief: `opus5-changes/2026-10-25-extras/BRIEFS.md`
"EX1"; notes `ex1/NOTES.md`. Migration `supabase/phase-bp-extras.sql` (FOR DANIEL TO REVIEW AND RUN; Fable applies on
"apply"): every `solo` row → `extra` labelled "Solo sheet", every `full` row → `extra` "Full sheet" (their own label kept,
no ★, nothing else touched), then the role check = `('face','body','expressions','extra')`.
- **Four kinds, never another**: `CharacterRole` = face · body · expressions · **extra**; a new kind of picture is an extra with
  a label. `JOB_ROLES` = the three SLOTS (face, body, expressions — the only kinds with a ★ default). An **extra REQUIRES a
  label** (1–80, one line — the E2 `label` column; "An extra needs a label.") and **never holds a ★** (the first one too;
  `make_default` / `is_default` refused: "An extra is never the main picture …"; an extra's label cannot be cleared). The
  writers (`charactersServer.addCharacterAsset` / `updateCharacterAsset`) refuse both — the route answers 400, the MCP a
  refusal (`AssetRefusal`).
- **Before phase-bp runs**: the reader (`characters.readAssetRow` — every read: `groupAssets`, the asset reads) shows a
  solo / full row AS an extra (role `extra`, its label or "Solo sheet" / "Full sheet", no ★), so nothing breaks; `GET
  /api/characters/roles` answers `{ roles, extras: false, words: "the extras migration is not applied yet" }` from a no-write
  probe (`charactersServer.extrasApplied` — AR1's: an insert for a character id that does not exist; the CHECK answers 23514
  before the foreign key's 23503), and the character page answers an upload to Extras with "Not added · the extras migration
  is not applied yet" BEFORE anything is asked or uploaded; the route / the MCP map a 23514 on an extra to the same words.
- **The character page**: Face · Body · Expression sheet · **Extras** ("Anything else of hers: a sheet, an angle, a tattoo, a
  prop she carries. Each one gets a label; the Studio lists them under every slot and as toggles.") — any number of extras,
  all at the version size (no "Main"), in sort order; each tile = the thumb, its label in place under it (an input, the E2
  PATCH on blur / Enter; an empty one is not saved), its for_use tag ("Every model" untagged); the tile menu without "Make it
  the main one" and without the Name field. Add = Upload (the file picker, a drop) → a card per picture with the label field
  ("What is it? (required)"), Add · Cancel — the file goes up only with its label.
- **A slot is a POSITION, not a kind** (the Studio, the MCP, the workflows): `refAssets {face, body, expressions}` may name ANY
  picture of hers (an id, or one of the user's URLs) in any slot — the character node, `swapSlots.resolveSwapSlots` and
  `wanJobBuild.readRef` all take any kind; the kind only sets the default. Her extras go by id: the character item's `extras`
  (the node's output `extras` [{url, label, assetId}], `references.extras`, `refAssets.extras`), the Image built-ins'
  `extraAssets`, the MCP's `generate_image character_extras`. The writers' sheets say a slot holding another kind
  (docs/SWAP_PROMPT.md "EX1").

## Roles: the solo and full sheets (AR1, 2026-10-24 — SUPERSEDED by EX1 above: they are extras now)
Daniel: "… easily accessible to the character references for that character … multiple choices … maybe for some model it's
better to have just one, just front view." `character_assets.role` gains two roles — migration
`supabase/phase-bi-sheet-roles.sql` (FOR DANIEL TO REVIEW AND RUN; the check widened from face / body / expressions to
those + `solo` + `full`):
- **`solo`** — one front picture of her ("Solo sheet"); **`full`** — face + expressions + body in one picture ("Full sheet").
  Versions and a ★ default per role exactly as the three (the partial unique index is per character and role already).
- `src/lib/characters.ts`: `CharacterRole` = face · body · expressions · solo · full; `CHARACTER_ROLES` = the five (the
  assets route, the MCP's `character_*` tools, `groupAssets` / `emptyAssets`); **`JOB_ROLES`** = the three a VIDEO job
  takes (wanJobBuild, the Video mode — the sheets never ride in a Wan / Seedance job); `SHEET_ROLES`; `SHEET_ROLES_MIGRATION`.
- The character page: two more sections after the Expression sheet — **Solo sheet** ("Add a solo sheet: one front
  picture") · **Full sheet** ("Add a full sheet: face, expressions and body in one picture") — the same References
  component (upload, versions, ★, the tile menu). Until phase-bi is applied: `GET /api/characters/roles` answers
  `{ sheets: false, words }` (a no-write probe — `charactersServer.sheetRolesApplied`: an insert for a character id that
  does not exist; the role CHECK answers 23514 before the foreign key's 23503), and an upload to a sheet section says
  "Not added · the sheet-roles migration is not applied yet" in a toast BEFORE anything is uploaded; the assets route and
  the MCP's `character_asset_add` map a 23514 on a sheet role to the same words (409 / a refusal — never a thrown 500).
- Who uses them: the Studio's Image mode (Qwen 2.1) — only when picked (docs/STUDIO.md "References (AR1)"); the MCP's
  `generate_image` `ref_assets.solo / .full`; `run_workflow builtin:image` `refAssets`. `list_characters` lists them under
  `assets.solo` / `assets.full`; `default_assets` stays the three job roles (a sheet is never a default a job uses).
