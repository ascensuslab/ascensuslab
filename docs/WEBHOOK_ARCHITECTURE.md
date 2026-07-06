# Webhook Architecture — Zero Polling

All specialists should read this document. It defines how async operations work across the entire platform.

## Core Principle
Every async operation uses webhooks. Zero polling anywhere. Supabase Realtime pushes updates to the frontend.

## Two Webhook Sources, Two Receivers

| Source | How to set webhook | Payload Format | Retries |
|--------|-------------------|----------------|---------|
| **WaveSpeed** | `?webhook=URL` query param on API URL | `{ id, model, outputs[], status, error }` | 3x exponential backoff |
| **RunPod** | `"webhook": "URL"` field in /run body | `{ id, status: "COMPLETED", output: {...}, executionTime }` | 3x, 10s delay |

### `/api/webhooks/wavespeed` (Website specialist builds this)
- Receives ALL WaveSpeed callbacks (user generations + dataset images)
- **Signature verification**: HMAC-SHA256
  - Headers: `webhook-id`, `webhook-timestamp`, `webhook-signature` (format: `v3,<hex>`)
  - HMAC: `HMAC_SHA256(secret_without_whsec_prefix, "{webhook-id}.{webhook-timestamp}.{raw_body}")`
  - Reject timestamps > 300s old (replay protection)
  - Secret from: `GET /api/v3/webhook/secret` with Bearer token
- Logic: match `task_id` to `generations` table (user gen) or `dataset_images` table (dataset pipeline)

### `/api/webhooks/runpod` (Website specialist builds this)
- Receives ALL RunPod callbacks (ComfyUI generation, training, merge)
- Auth: secret token in URL (`/api/webhooks/runpod?token=SECRET`)
- Logic: match `job_id` to `generations` table or `characters` table (training/merge chain)

## Supabase Tables

### `generations`
```
id (uuid), user_id, provider ("wavespeed" | "runpod"),
provider_job_id, model, prompt,
status ("pending" | "processing" | "completed" | "failed"),
image_url (R2 public URL), error,
type ("generation" | "upscale" | "video"),
created_at, completed_at
```

### `characters`
```
id (uuid), user_id, trigger_word, gender,
body_type, breast_size/muscle_definition, butt_size,
status ("generating_dataset" | "training" | "merging" | "ready" | "failed"),
dataset_path (R2 prefix), lora_url, merged_lora_url,
images_completed (0-18), total_images (18),
current_step ("dataset" | "training" | "merge"),
created_at
```

### `dataset_images`
```
id, character_id, image_number (1-18),
wavespeed_task_id, output_url,
status ("pending" | "completed" | "failed"),
depends_on (null for img 1, 1 for imgs 2/5-18, 2 for imgs 3-4)
```

Realtime enabled on: `generations`, `characters`

## Flow 1: User Generation (WaveSpeed — Seedream/NanoBanana/Kling)

```
Next.js → deduct credits → create generations row → submit to WaveSpeed with ?webhook=
  → WaveSpeed webhook fires → verify signature → download output → upload to R2
  → update generations row → Supabase Realtime → frontend shows image
```

## Flow 2: User Generation (RunPod — Qwen2512/Z-Image)

```
Next.js → deduct credits → create generations row → submit to RunPod /run with webhook
  → Handler uploads to R2 → RunPod webhook fires → verify token
  → update generations row → Supabase Realtime → frontend shows image
```

## Flow 3: Character Creation (Dataset → Training → Merge)

```
STEP 1: User uploads photo
  → Save source to R2 at lora-datasets/{user_id}/{character_id}/source.png
  → Create characters row (status: "generating_dataset", images_completed: 0)
  → Create 18 dataset_images rows
  → Submit image 1 to WaveSpeed qwen-image-2.0/edit with webhook

STEP 2: Image 1 completes (WaveSpeed webhook)
  → Upload to R2 → Fire 14 parallel WaveSpeed calls (images 2, 5-18)

STEP 3: Parallel images complete (WaveSpeed webhooks)
  → Each callback updates dataset_images + increments images_completed
  → When image 2 done → fire images 3 + 4
  → Frontend sees: "8/18 images generated..." via Realtime

STEP 4: All 18 done
  → Generate caption .txt files → upload to R2
  → Update characters.status → "training"
  → Submit LoRA training to RunPod (with webhook)

STEP 5: Training completes (RunPod webhook)
  → Update characters.lora_url, status → "merging"
  → Submit merge job to RunPod (with webhook)

STEP 6: Merge completes (RunPod webhook)
  → Update characters.merged_lora_url, status → "ready"
  → Supabase Realtime → "Your character is ready!"
```

Total dataset time: ~20-30s (3 sequential waits, not 18)

## WaveSpeed qwen-image-2.0/edit API

```
POST https://api.wavespeed.ai/api/v3/wavespeed-ai/qwen-image-2.0/edit?webhook=URL

Body: {
  "images": ["url1", "url2"],   // 1-6 reference images
  "prompt": "...",               // max 800 chars
  "size": "1152*1536",          // width*height
  "seed": -1                    // -1 for random
}

Webhook payload: {
  "id": "task_id",
  "model": "wavespeed-ai/qwen-image-2.0/edit",
  "input": { ...original request... },
  "outputs": ["https://cdn.wavespeed.ai/outputs/xxx.png"],
  "status": "completed" | "failed",
  "error": null
}
```

## R2 Storage Paths

```
generations/{48h|7d|30d}/{user_id}/{generation_id}/output.png  ← user generations
lora-datasets/{user_id}/{character_id}/source.png              ← source photo
lora-datasets/{user_id}/{character_id}/01_base_front.png       ← dataset images
lora-datasets/{user_id}/{character_id}/01_base_front.txt       ← captions
loras/{user_id}/{lora_name}.safetensors                        ← trained/merged LoRAs
assets/outfits/women/outfit_01-08.jpeg                         ← global outfit refs
assets/outfits/men/outfit_01-08.jpeg                           ← global outfit refs
```

## Env Vars

```env
WAVESPEED_WEBHOOK_SECRET=whsec_...    # from GET /api/v3/webhook/secret
RUNPOD_WEBHOOK_TOKEN=...              # random secret for RunPod webhook URL auth
```

## Security

| Concern | Solution |
|---------|----------|
| Fake WaveSpeed webhooks | HMAC-SHA256 signature verification |
| Fake RunPod webhooks | Secret token in webhook URL |
| Replay attacks | Timestamp validation (5min window) |
| Credit manipulation | Atomic deduction server-side |
| Path traversal | Regex sanitize user_id, generation_id, lora names |

## Who Builds What

| Specialist | Responsibility |
|-----------|---------------|
| **Supabase** | Tables, RLS, Realtime, auth |
| **RunPod** | Handlers (generation, training, merge) — webhook-agnostic |
| **Website** | Webhook routes, WaveSpeed/RunPod clients, Realtime frontend |
| **Stripe** | Payment webhook → users table |
| **Cloudflare** | R2 bucket, lifecycle rules, CORS (already done) |
