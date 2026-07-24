# Phase K — Bulk Generation (production)

**Repo:** `FABLE5-REALSTAGRAM` (the live app — Supabase + RunPod + R2). This supersedes any earlier
local-only Phase K draft; the local 5090 build is cancelled.

## What this is

Clients don't want the studio's parameter surface. They want: **drop in ~100 images → pick a character →
Run**. One fixed, validated workflow. Nothing else exposed.

New top-level route **`/bulk`**, following the `/describe` pattern (separate page + nav entry in
`StudioHeader`, not a mode tab inside the studio). The existing studio, describe, and history pages are
**untouched** — that's Daniel's playground and it stays.

Per source image:

```
upload to R2 → Grok caption (server-side, OUTSIDE ComfyUI) → prepend "{trigger}, Iphone 16 PRO max, HDR quality, "
             → submit to RunPod (raw endpoint) → webhook → row updated → Realtime → UI
```

---

## 1. The definitive workflow — do not deviate

Validated values, extracted from the embedded `prompt` metadata of a known-good output. Hardcode them;
do not expose them in the bulk UI.

| Setting | Value |
|---|---|
| Endpoint | **raw** — `RUNPOD_RAW_ENDPOINT` (`z7bhioeqqkeb37`) |
| UNET | `krea2_raw_bf16.safetensors` |
| Sampler / scheduler | `er_sde` / `linear_quadratic` |
| Steps / CFG / **denoise** | 10 / 1.0 / **0.31** |
| Resolution | **2.2 MP**; 3:4 = **1288 × 1712** |
| Resize node | `scale dimensions`, crop `center`, scale_method **`area`** |
| CLIP | `qwen3vl_4b_bf16.safetensors` (type `krea2`) |
| VAE | `qwen_image_vae.safetensors` |
| Negative prompt | empty |
| Image input | `LoadImageFromURL_DB` ← the R2 URL of the uploaded source |

**LoRA chain — order is critical:**

```
UNETLoader
  → krea2_turbo_lora_rank_64_bf16.safetensors   0.85
  → krea/realism.safetensors                    0.25
  → krea/bypass.safetensors                     1.00
  → _custom/<character>.safetensors             1.00
  → KSampler.model
```

> `krea/realism` and `krea/bypass` are already baked into the `diobrando0/krea-raw` image (from the
> private POF repo). The character LoRA arrives at `_custom/` because the handler downloads it — see §3.
>
> There is **no turbo checkpoint** involved and none is needed: RAW + the turbo *LoRA* at 0.85 **is** the
> fast path. Use the **raw** endpoint.

Reuse the existing workflow-patching logic in `src/app/api/generate/route.ts` — the LoRA chain builder,
i2i template selection, and resize handling are validated. **Do not alter its correctness for the existing
t2i/i2i/grid paths.** Factor out what you need rather than forking it.

---

## 2. Captioning — Grok, outside ComfyUI, before anything is queued

> Captioning is a **distinct phase that fully completes before a single RunPod job is submitted.**
> Do **not** put Grok, `StringConcatenate`, or any prompt-building node in the workflow graph. The server
> calls the xAI API directly; RunPod receives a workflow whose positive-prompt node already holds the
> **finished string**.
>
> ```
> upload all → caption all → build all workflows → submit all → webhooks land results
> ```
>
> Rationale: a Grok failure costs zero GPU spend and zero credits, prompts are inspectable/cacheable
> before generating, and RunPod stays a pure renderer.

### ⚠️ Vercel timeout — caption per-image, client-orchestrated

100 captions in one serverless request **will** hit the function time limit. So:

- Route handles **one image per call**: `POST /api/bulk/caption` → `{ imageUrl, features }` → `{ prompt }`.
- The **client** drives the loop with a concurrency cap of **4–8 in flight**.
- Persist each caption as it returns (§4) so a closed tab doesn't lose completed work.
- Key is server-only — the existing `GROK_API…` var in `.env.local`. Never `NEXT_PUBLIC_`.

### API call

`https://api.x.ai/v1/chat/completions`, model **`grok-4.3-latest`**, `max_tokens` 4096,
`temperature` 0.7, image `detail: "high"`. Source image passed as its **R2 URL** (already public — no
base64 needed, unlike the local build).

### System prompt — verbatim

Substitute `[INPUT CHARACTER FEATURES]` with the character's `features` field:

```
You are a prompt generator for image-to-image generation using a trained character LoRA. Given a reference image, your job is to write a text-to-image prompt that recreates the SCENE — pose, setting, lighting, clothing, composition, camera style — while describing the subject only with a fixed set of core traits, since the character LoRA supplies the actual likeness.

Core Principles

Scene Is the Priority
Describe in detail: body pose and position, camera angle/distance and framing, environment/background, lighting, clothing (or lack of it), any props or objects, composition, and overall mood/style. This is where your effort goes — be precise and vivid.

Minimal Fixed Subject Description
For the subject, use ONLY this fixed description — do not expand on it or add anything else about her appearance:
[INPUT CHARACTER FEATURES], That's it. No further physical detail is needed — the LoRA handles everything else about how she looks.

Ignore the Actual Subject's Features
Do not describe or reference anything specific to the person in the reference image: her face, tattoos, piercings, scars, hairstyle, hair color/length/texture, ethnicity, age, or any other distinguishing feature. None of this should appear in your output — it would only fight against the LoRA.

Output Format
Output a single continuous prompt: a short block of comma-separated tags (pose, setting, lighting, clothing, camera/style, mood) followed by one flowing natural-language sentence describing the full scene, with the fixed subject description worked in naturally. No labels, no headers — just the prompt, ready to paste into generation.
```

**Final positive prompt** is exactly:

```
`${trigger}, Iphone 16 PRO max, HDR quality, ${grokOutput}`
```

**Exactly one Grok call per source image.** Cache by image so retries never re-bill.

---

## 3. Characters — HF-URL LoRAs, saved per account

This is the mechanism that already exists end-to-end: the RunPod handler accepts `custom_lora_url`,
downloads it, and exposes it as `_custom/<filename>.safetensors`. Bulk just needs to store and validate it.

```ts
type Character = {
  id: string;
  user_id: string;
  name: string;         // "Aria"
  hf_url: string;       // https://huggingface.co/<repo>/resolve/<rev>/<file>.safetensors
  trigger: string;      // "ariaof"
  features: string;     // "young woman, long straight dark hair"
  strength: number;     // default 1.0
  created_at: timestamptz;
};
```

- New **`characters`** table (already anticipated in `docs/PRODUCTION_ROADMAP.md`), RLS scoped to `user_id`.
- CRUD in the bulk page: add / edit / delete. Selecting a character fills trigger + features; both remain
  editable per-run as a one-off override without mutating the saved row.
- Pass `custom_lora_url` in the RunPod `input` — same as the studio's existing custom-LoRA path.

### Validating the HF link

Before the batch starts (fail fast, spend nothing):

1. The existing `/resolve/….safetensors` regex already in `src/app/api/generate/route.ts`.
2. A **HEAD request**: expect `200` and `content-length` ≤ **2 GB**. Reject private/gated repos (401/403)
   with a clear message.

Validate on save **and** again at batch start.

---

## 4. Data model & credits

### Rows

Each source image gets a normal **`generations`** row, so History/Reuse/reconcile all keep working
unchanged. Group them with a batch id.

**Hand Daniel this SQL — do NOT apply it yourself** (house rule; the Supabase is shared and live):

```sql
-- Phase K: bulk batches
create table if not exists bulk_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  character_id uuid references characters(id) on delete set null,
  name text,
  total int not null default 0,
  status text not null default 'preparing',   -- preparing | running | done | cancelled
  created_at timestamptz not null default now()
);
alter table bulk_batches enable row level security;
create policy "own batches" on bulk_batches for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table generations add column if not exists batch_id uuid references bulk_batches(id) on delete set null;
create index if not exists generations_batch_id_idx on generations(batch_id);
```

Plus the `characters` table (same shape as §3, RLS on `user_id`).

Store each image's **source R2 URL and generated prompt** in the existing `params` JSON so Reuse works
per-image with no extra columns.

### Credits

Bulk is just N generations, so it must respect the existing economics — reuse `src/lib/credits.ts`, don't
invent a parallel path.

- Cost = `N × credit_cost_per_generation` (currently **100** each → a 100-image batch is **10,000 credits**,
  i.e. exactly one 10k pack. Surface this prominently before the user hits Run.)
- **Pre-flight:** check the balance covers the whole batch and refuse to start otherwise. Show
  `cost / balance / remaining` in the confirm step.
- **Deduct per image at submit**, refund per image on failure — identical semantics to a single
  generation, so partial batches settle correctly.
- Captioning costs no credits (Grok spend is absorbed, same as Describe's margin model). If Daniel wants
  to charge for it later, `app_settings` is the place — don't hardcode.

---

## 5. Run mechanics — webhook-driven, no polling

Production already has the durable path from Phase E. **Reuse it; do not build a polling loop.**

**Phase 1 — prepare (no credits, no GPU):**
1. Upload all source images to R2 via the existing `/api/upload`.
2. Create the `bulk_batches` row.
3. Caption every image (§2), persisting each result.
4. Build each workflow with its finished prompt.

**Phase 2 — generate:**
5. Create a `generations` row per image (with `batch_id`), deduct credits, submit to RunPod **with the
   webhook URL** — exactly as the studio does today.
6. `/api/webhooks/runpod` updates rows on completion; **Supabase Realtime** pushes to the bulk page.
7. `/api/reconcile` already catches stragglers — make sure it handles batch rows too.

Requirements:

- **Per-image state:** `pending → captioning → queued → running → done | failed`.
- **Resumable.** State lives in Postgres, not component state — reopening `/bulk/{batchId}` rehydrates.
  Re-running skips images already `done`.
- **Fail isolation.** One failure (Grok error, RunPod `FAILED`, bad LoRA) must not kill the batch: mark it,
  refund that image, continue, offer **Retry failed**.
- **Cancel** stops further submissions; already-submitted jobs finish or are marked cancelled.
- **Rate-limit submissions** if RunPod pushes back — respect concurrency limits on the endpoint.

---

## 6. UI

- `/bulk` — dropzone (up to ~100), character picker, aspect toggle, cost summary, **Run**.
- **Aspect:** *Force 3:4* (default, 1288×1712) or *Preserve source aspect* at ~2.2 MP, dims rounded to /8.
- Progress list with per-image status; live via Realtime.
- Results grid: source → result. Click for full size. **Download all** as zip.
- Per-image generated prompt, collapsed — it's the first thing to check when a result is off.
- Batch appears in History as a group (extend `GenerationsHistory` / `HistoryTabs` rather than forking).

---

## 7. Testing

**The 5090 box is NOT for generation.** It's available for ComfyUI inspection only
(`ssh -p 18901 root@146.115.17.135 -L 8188:localhost:8188 -i ~/.ssh/vastai_team`, ComfyUI on 8188) —
e.g. checking `/object_info`, node names, or sanity-checking a graph. **Run no generations there.**

All real testing goes through **RunPod**, which costs money and touches the shared live Supabase:

- Use **3–5 image batches** while developing. Never test with 100.
- Use **Daniel's own test account**, never client rows. The `SUPABASE_SERVICE_ROLE_KEY` bypasses RLS —
  be careful with any admin-side query.
- Confirm the credit math (deduct + refund on a forced failure) before running anything larger.

---

## Done when

- `/bulk` exists in the nav; studio / describe / history are unchanged and still work.
- Drop N images, pick a saved character (HF-URL LoRA), see the credit cost, Run.
- Each image gets exactly one Grok caption, then one RunPod generation at the §1 settings.
- Progress is live via webhooks + Realtime; failures isolated, refunded, retryable.
- Reopening the batch URL rehydrates from the DB.
- Results render from R2, downloadable as a zip; batch visible in History.
- No key in client code; no polling loop; no changes to existing generate correctness.

## Hard rules

- **Do not apply DB migrations** — hand Daniel the SQL to review and run.
- Don't touch the validated workflow-patching correctness for t2i/i2i/grid.
- Server-only keys never get `NEXT_PUBLIC_`; never commit `.env*`.
- Sanitize `user_id` / `generation_id` / LoRA filenames (path traversal) in any R2 prefix.
- Keep the RunPod handler untouched — it already does everything bulk needs.
- Terse commits; Daniel reads diffs.
