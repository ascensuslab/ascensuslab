# Local ComfyUI Studio — personal, no production layers

A **local, single-user** version of the studio that talks **directly to ComfyUI** over an SSH tunnel
instead of RunPod. No auth, no credits, no Supabase, no payments, no R2, no webhooks, **no Describe tab** —
just **generation** (t2i / i2i / grid, with negative prompt, LoRAs, samplers, and the grid mask). Daniel
runs this against his own GPU box to iterate on workflows for free, without touching RunPod/Docker.

This does **not** replace the production app. It's a separate, stripped fork.

## Where it lives
Create a **new sibling app** at `../REALSTAGRAM-LOCAL` (next to this repo). Fastest path: **copy this repo**
into it, then *subtract* the production layers and swap the transport (below). Copying keeps the exact
studio UI/UX — don't rebuild it from scratch.

## Keep (reuse as-is)
- The **studio page** UI (`src/app/page.tsx`) + its components — the form, grid, LoRA stack, sampler
  backends, negative prompt, the **grid mask lock toggle + denoise slider** (Phase J UI).
- The **workflow-building logic** in `src/app/api/generate/route.ts` — the part that patches the workflow
  JSON (t2i/i2i/grid, basic/clown/dual, LoRAs, negative, the conditional masked-grid template). This is the
  validated core; port it verbatim, only cutting the RunPod/credits/DB wrapper around it.
- `workflows/*.json` (incl. `krea2_grid.json` + `krea2_grid_masked.json`), `src/lib/options.ts`, sigmas.

## Strip (delete entirely)
- **Auth:** `middleware.ts`, `/login`, `/auth`, `src/lib/supabase/*`.
- **Credits:** `useCredits`, `src/lib/credits.ts`, all `deduct/refund/grant` calls, the header credits chip.
- **Payments:** `BuyPacks`, `/credits`, `/api/credits/checkout`, `/api/webhooks/nowpayments`.
- **Describe:** the whole `/describe` tab, `/api/describe/*`, `describes` lib/components, `/api/webhooks/wavespeed`.
- **Cloud transport:** `src/lib/runpod.ts`, R2, `/api/webhooks/runpod`, reconcile, Realtime, the
  `generations`/`describes` DB reads/writes.

## Swap (the one real change: transport)
Instead of submitting the built workflow to RunPod and reading R2 URLs, submit it **directly to ComfyUI**:
- `POST {COMFYUI_URL}/prompt` with `{ prompt: <workflow JSON>, client_id: <stable session uuid> }`.
  If `node_errors` is non-empty, surface it — don't poll.
- Poll `GET {COMFYUI_URL}/history/{prompt_id}` until the entry appears and `status.completed === true`.
- Read output images from `GET {COMFYUI_URL}/view?filename=..&subfolder=..&type=output` — render all of them
  (batch/grid outputs are multiple).
- **i2i / grid source images:** ComfyUI has a real upload folder locally, so upload the user's local images
  via `POST {COMFYUI_URL}/upload/image` and reference them with `LoadImage`, instead of the RunPod
  `LoadImageFromURL_DB` URL nodes. (The masked grid template uses `LoadImage#296` already — good.)
- **Reference:** `reference/bench-comfyui.ts` in this repo is the original direct-ComfyUI transport
  (submit/poll/upload/`/view`). Reuse its shape; it was built for exactly this.

## History
`localStorage` — no DB. Store recent generations (params + the `/view` image URLs) and hydrate on load.

## Config
```
# .env.local
COMFYUI_URL=http://localhost:8188
```
Daniel tunnels ComfyUI to his Mac: `ssh -p <port> root@<box> -L 8188:localhost:8188` (ComfyUI listens on
**8188** on the box — note his earlier tunnel forwarded 8080, which is wrong; it must be 8188).

**You (Fable) have full access to the box — use it whenever you need to test, inspect, or fix ComfyUI.**
- **SSH:** `ssh -i ~/.ssh/vastai_key -p 35804 root@192.165.134.28` (vast.ai; host/port rotate if re-rented —
  Daniel will give you new ones).
- **ComfyUI:** `/workspace/ComfyUI/`, custom nodes in `custom_nodes/` (the updated `ComfyUI-AutoGrid` is
  already there). Start it with:
  `cd /workspace/ComfyUI && python main.py --listen 0.0.0.0 --port 8188 --enable-cors-header '*'`
  (keep the `--enable-cors-header '*'` flag so the browser can read `/view` images into a canvas).
- You can restart ComfyUI, tail its logs, check `custom_nodes/` + `models/`, hit `localhost:8188/object_info`
  for available samplers/LoRAs, and install nodes/models if a test needs them.
- **Two ways in:** the app reaches ComfyUI through Daniel's tunnel at `localhost:8188` (keep it open while
  testing); you SSH to the box directly for anything server-side. If the tunnel's down you can still build
  + dry-run the workflow JSON — only real generation needs it live.

## The box it targets right now
`192.165.134.28` — ComfyUI is up on **8188**, and it **already has the updated AutoGrid node** (the mask
output). So the **grid mask feature works locally immediately** — no RunPod, no Docker rebuild.

**Build the bench for BOTH models** — turbo (t2i/i2i/grid + mask) and raw (t2i/i2i; no grid/mask, same as
production). Port the full workflow-building including the raw templates (`krea2_raw.json`,
`krea2_raw_i2i.json`); keep the model selector. Turbo is loaded on the box now; **raw is being installed**
(`krea2_raw_bf16.safetensors`) so it'll run there too. Only checkpoints actually present on the box will
generate — if raw isn't finished downloading yet, a raw run errors until it's there, which is fine.

## Done when
- App runs locally, generates **t2i / i2i / grid** against the tunneled ComfyUI, images render from `/view`.
- **Negative prompt, LoRAs, samplers, and the grid mask (lock cells → others denoise)** all work.
- History persists in `localStorage` across reloads.
- Zero auth/credits/RunPod/R2/Supabase/describe anywhere; no network calls leave for RunPod.

## Hard rules
- Don't touch the validated **workflow-building correctness** — only remove the cloud wrapper around it.
- Keep it a **separate app** — don't entangle it with the production repo.
- Local-only tool: no secrets, no deploy. `.env.local` just holds `COMFYUI_URL`.
