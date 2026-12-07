# 2026-12-06 · K2 · Krea 2 i2i in the Image Studio (written 12-07 from the code, ST-13)

**Why this note is late.** K2 landed on 12-06 inside commit 5aeb246 (titled "RD1b: Save to Library …") with no change
note of its own; the 12-07 audit (ST-13) asked for one. Everything below is read from the code on main (44b2493 and
after), not from the slice's brief. Later fixes are named at the end.

**What it is.** A custom Image Studio engine, `custom:krea2` (« Krea 2 », `src/lib/studio/krea2Engine.ts`): one press =
one run of the system workflow `krea2-i2i` v1 (`src/lib/krea2/definition.ts`) per original photo in the bar, on the
account's own keys (OpenRouter + RunPod; creditCost 0). Route: `POST /api/studio/krea2` → `runSystemRoute`
(`src/app/api/studio/krea2/route.ts`, maxDuration 300). Engine picker: `engineCustom.tsx` / `EnginePicker.tsx`; the bar:
`src/components/studio/play/krea2/Krea2Bar.tsx`; presses: `useKrea2Press.ts`; tries render through `SwapTry` (the step
keys mirror Character swap / Describe & generate, so stop-before-generating, the RunPod progress and Again work).

**The run's steps** (`definition.ts`, recipe `src/lib/recipes/krea2.ts`):
1. `describe` (llm) — OpenRouter, default `qwen/qwen3.8-flash` (`KREA2_READER_DEFAULT`, ≈ $0.002 a call; Settings can
   pick another reader): Image 1 = the photo, Image 2 = her full-body reference (slot 08), Bartolic's metaprompt
   (`src/lib/krea2/template.ts` `KREA2_METAPROMPT` + her look / details via `krea2MetapromptFor`), temperature 0.7,
   seed 42, 1536 px, 16 384 tokens. Skipped by the recipe when a manual / reused prompt or paragraph is given.
2. `paragraph` (script) — the described text normalised.
3. `swapPrompt` (script) — her trigger word applied (`applyKrea2Trigger`, e.g. "aria,"), 1–4 takes prepared.
4. `swaps` (gpu, worker `krea2`, mapped over the takes, concurrency 4, timeout 5 400 s, one transient retry, a failed
   take skipped) — the RunPod worker builds ComfyUI Template B (`src/lib/krea2/graph.ts` + `krea2_i2i.json`): photo,
   prompt, seed, denoise 0.67 / steps 20 / cfg 1.2 / 1.4 MP by default (`constants.ts`, limits there), and the LoRA
   chain at anchor node 11 (after turbo 0.7 → snofs 1.4 → bypass).
5. `swapCheck` (script) — the graded `final_0.png` URLs.

**Her LoRAs.** `characters.settings.krea2` = `{ trigger, loras: [{ url, strength }] (1–8), details? }` — no migration.
Set on the Character page (`src/components/characters/Krea2Loras.tsx`, quick picks `KREA2_KNOWN_LORAS` from the public
HF folder `diobrando0/AI-MODELS/krea2-final`). URLs must be Hugging Face `/resolve/…/*.safetensors` (`checkKrea2Loras`,
the same rule as the worker's `validate_hf_lora_url`), strength −5…5. Settings can chain up to 8 extra LoRAs after hers
and override her strength (`effectiveKrea2Loras`).

**Price shown.** `krea2PressUsd`: the reader once (when auto-prompting) + per try `estKrea2Usd(steps)` (RTX 5090 ≈
$0.00076/s, ≈ $0.030 at 20 steps), times the photos.

**Keys.** The RunPod key needs an endpoint id for the `krea2` worker (`provider_keys.extra.endpoints.krea2`). Since
OP5a A2 (PR 233, 12-07) a key without it is refused before any row or paid step (428, the key dialog), and the Studio's
Generate says so; OpenRouter is always required (the route counts the describe step even when a manual prompt will
skip it — a known over-ask, harmless: the key exists for every account that runs Krea 2 today).

**Later fixes.** OP5a A2 (PR 233) — the worker-aware key check above; `GPU_DEFAULT_WORKER` is the one default worker.

**Files.** `src/lib/krea2/{definition,graph,constants,loras,template}.ts`, `krea2_i2i.json`, `src/lib/recipes/krea2.ts`,
`src/lib/workflows/runpod.json` (`krea2`), `runpodWorkers.ts` (`krea2Builder`), `src/lib/studio/krea2Engine.ts`,
`src/app/api/studio/krea2/route.ts`, `src/components/studio/play/krea2/**`, `src/components/characters/Krea2Loras.tsx`.

**Migration?** None.
