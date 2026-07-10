# Realstagram — Project Report / START HERE

**If you're a fresh Fable with no context, read this first.** It's the map: what exists, what's live,
what's in flight, and where the detail lives. The `PHASE_*.md` docs have the specs; this is the orientation.

_Last updated: after Phase J (grid mask) shipped._

## What Realstagram is
An AI image-generation web app: a polished studio UI → a **Krea2 → RunPod serverless → Cloudflare R2**
pipeline. Built from scratch this cycle. **Live and invite-only** at **realstagram.ai** (Vercel). Currently
a closed POC handed to a few clients — payments are frozen and accounts are provisioned by hand.

## Current status — everything below is SHIPPED and live
| Phase | What | Commit | Doc |
|---|---|---|---|
| POC loop | Generate via RunPod, display R2 image | `3dc8098` | (Phase A in `FABLE_READ_THIS.md`) |
| E | RunPod **webhooks** + reconcile + DB-hydrated UI (zero polling) | `a6bb446` | `PHASE_E_WEBHOOKS.md` |
| — | Ghost-card fix (rapid Generate) | `86afb9c` | — |
| F | **Invite-only POC**: kill public signup + Google, username-or-email login, freeze payments, `grant_credits`, `is_active` | `f9b2965` | `PHASE_F_INVITE_ONLY.md` |
| — | Real **negative prompt** + turbo high-CFG warning | `e412cd4` | — |
| — | **Describe** tab (image→prompt) + credit **×100 rescale** | `78a5ebb` | `CREDITS.md` |
| G | **Durable async describes** (WaveSpeed webhook + persistence + reconcile) | `2b7a305` | `PHASE_G_DESCRIBE_DURABLE.md`, `PHASE_G_FINDINGS.md` |
| H | Describe tab UX (queued, persistent horizontal cards, 2 fields) | `02737bd` | `PHASE_H_DESCRIBE_UX.md` |
| I | **History split** + reproducible generations (**Reuse**) | `a0dee28` | `PHASE_I_HISTORY_REUSE.md` |
| — | Restrict Describe to a curated **6-model** allowlist | `9aad121` | — |
| J | **Grid partial-denoise** (per-cell locks + masked template) | `59d4556` | `PHASE_J_GRID_MASK.md`, `reference/autogrid-mask-node.md` |

Also predating these: Phase B (Supabase auth/generations/credits, `PHASE_B_SUPABASE.md`) and Phase C
(NOWPayments crypto, `PHASE_C_PAYMENTS.md`, now **frozen**) and Phase D (Vercel deploy, `PHASE_D_DEPLOY.md`).

## Key infrastructure (facts you'll need)
- **Live app:** realstagram.ai on **Vercel**. Invite-only (no public signup, no Google). Login is
  **username-or-email + password** (username accounts use a synthetic `@clients.realstagram.ai` email).
- **Supabase:** project `ufjvirqpzggpmxshkssd`. RLS on. Manual account creation via `create_client(...)`;
  top-ups via `grant_credits(uuid, amount)` in the SQL editor.
- **Credits:** rescaled ×100 — generation = **100 credits**, signup grant 2,000, packs 10k/35k/100k. Tunables
  `credit_value_usd`, `credit_cost_per_generation`, `describe_margin` live in `app_settings`. See `CREDITS.md`.
- **RunPod serverless:** **raw** `z7bhioeqqkeb37` (`diobrando0/krea-raw`, t2i/i2i) · **turbo**
  `e5l1qa4wt9ms09` (`diobrando0/krea-turbo:mask`, t2i/i2i/grid). Submit `/run`, webhook-driven. The `:mask`
  turbo image bakes the AutoGrid node with the grid-mask output.
- **R2:** `storage.realstagram.ai`, path `generations/{user_id}/{generation_id}`.
- **Payments:** NOWPayments (crypto) — **frozen** behind `PAYMENTS_ENABLED=false`. **Never tested with a real
  payment** (Daniel's crypto is locked); credits are hand-granted for now.
- **Describe:** WaveSpeed `any-llm/vision`, restricted to 6 models, priced per-model, durable via
  `/api/webhooks/wavespeed`.
- **Grid mask node:** public repo `github.com/workordie/ComfyUI-AutoGrid` (`GridStitchAdvanced`, mask output,
  `mask_cells` optional). Reference: `reference/autogrid-mask-node.md`.
- **GPU box (for local + workflow dev):** vast.ai RTX 5090, e.g. `192.165.134.28:35804` (rotates when
  re-rented), ComfyUI on **8188**, key `~/.ssh/vastai_key`. Provision script:
  `comfyui-test-bench/provision-krea.sh`.

## Two apps, not one
- **This repo (production):** the live cloud app (RunPod + R2 + Supabase).
- **`../REALSTAGRAM-LOCAL`:** a stripped **local single-user** fork that talks **directly to ComfyUI** over an
  SSH tunnel — no auth/credits/RunPod/R2/payments/describe. Daniel uses it to iterate on workflows for free.
  Spec: `FABLE_LOCAL_COMFYUI.md`. Same validated workflow-building; only the transport differs.

## Open / not done
- **Real crypto payment** never end-to-end tested (frozen anyway). NOWPayments code stays intact for when
  payments turn back on.
- **Turbo image + node fix:** `mask_cells` was made `optional` in the node repo (fixes a validation trap for
  graphs omitting it). The **deployed** `krea-turbo:mask` still has the older `required` version, but the app
  always sends `mask_cells: ""`, so production is fine — the fix flows in on the next turbo rebuild. Not urgent.
- **Design pass:** the UI is functional but not yet a designed product. Deferred.

## How to work here (Daniel's conventions)
- Terse, direct. He reads diffs, not summaries. Don't relitigate decided architecture.
- **Never commit `.env*`; never bake secrets into images.** Server-only keys never get `NEXT_PUBLIC_`.
- **Do NOT apply DB migrations to the shared Supabase yourself** — hand Daniel the SQL to review/run.
- Workflow JSON templates are the ComfyUI specialist's domain (a separate Claude session) — you re-copy when
  given, don't hand-build graphs.
- Read order for a cold start: this file → `CLAUDE.md` → the specific `PHASE_*.md` for the task at hand.
