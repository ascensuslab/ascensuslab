# Exact ComfyUI option lists (ground truth from the live box — use these in options.ts)

Pulled from the RTX 6000 box's `object_info` (identical nodes to the deployed images). These are the
**exact** valid values. Guessing/truncating these is what broke ClownsharK + hid sampler options.

## LoRAs (LoraLoaderModelOnly.lora_name) — the 7 baked into the images
```
krea/NSFW.safetensors
krea/NSFW_alt.safetensors
krea/bypass.safetensors
krea/hina_aoki.safetensors        (test character, turbo)
krea/hina_aoki_raw.safetensors    (test character, raw)
krea/on_off.safetensors
krea/realism.safetensors
```
(Fable 5's guesses were CORRECT — LoRAs were never the problem.)
Custom LoRAs land at `_custom/<file>.safetensors` (handler downloads them).

## Basic backend = KSampler (60+ samplers, 11 schedulers)
```
samplers: euler, euler_cfg_pp, euler_ancestral, euler_ancestral_cfg_pp, heun, heunpp2,
  exp_heun_2_x0, exp_heun_2_x0_sde, dpm_2, dpm_2_ancestral, lms, dpm_fast, dpm_adaptive,
  dpmpp_2s_ancestral, dpmpp_2s_ancestral_cfg_pp, dpmpp_sde, dpmpp_sde_gpu, dpmpp_2m,
  dpmpp_2m_cfg_pp, dpmpp_2m_sde, dpmpp_2m_sde_gpu, dpmpp_2m_sde_heun, dpmpp_2m_sde_heun_gpu,
  dpmpp_3m_sde, dpmpp_3m_sde_gpu, ddpm, lcm, ipndm, ipndm_v, deis, res_multistep,
  res_multistep_cfg_pp, res_multistep_ancestral, res_multistep_ancestral_cfg_pp,
  gradient_estimation, gradient_estimation_cfg_pp, er_sde, seeds_2, seeds_3, sa_solver,
  sa_solver_pece, ddim, uni_pc, uni_pc_bh2, legacy_rk, rk, rk_beta, deis_3m_ode, deis_2m_ode,
  deis_3m, deis_2m, res_6s_ode, res_5s_ode, res_3s_ode, res_2s_ode, res_3m_ode, res_2m_ode,
  res_6s, res_5s, res_3s, res_2s, res_3m, res_2m
schedulers: simple, sgm_uniform, karras, exponential, ddim_uniform, beta, normal,
  linear_quadratic, kl_optimal, bong_tangent, beta57
default used by templates: sampler=er_sde, scheduler=linear_quadratic
```

## ClownsharK backend = ClownsharKSampler_Beta (V3 schema — 119 samplers)
**CRITICAL: sampler_name is `category/name` format.** `"res_2s"` is INVALID; `"exponential/res_2s"` is valid.
```
sampler_name (common ones; 119 total):
  multistep/res_2m, multistep/res_3m, multistep/dpmpp_2m, multistep/dpmpp_3m,
  multistep/deis_2m, multistep/deis_3m, multistep/deis_4m,
  multistep/abnorsett_2m, multistep/abnorsett_3m, multistep/abnorsett_4m,
  exponential/res_2s, exponential/res_2s_stable, exponential/res_3s, exponential/res_3s_alt,
  exponential/res_4s_krogstad, exponential/res_5s, exponential/res_6s,
  exponential/dpmpp_2s, exponential/dpmpp_3s, exponential/ddim
  (plus ~90 more exponential/res_Ns + etdrk/lawson variants — full list via object_info if needed)
scheduler: simple, sgm_uniform, karras, exponential, ddim_uniform, beta, normal,
  linear_quadratic, kl_optimal, bong_tangent, beta57      (default beta57)
sampler_mode: unsample, standard, resample
node defaults: sampler_name=multistep/res_2m, scheduler=beta57, sampler_mode=standard
matrix-validated: stage1 exponential/res_2s + beta57 (standard); stage2 exponential/res_3s + beta57 (resample)
```

## Reminder: the dual (×2) wiring the route must produce
Two `ClownsharKSampler_Beta` nodes, ONE total `steps` split between them:
- stage 1 (at the sampler node id): `steps_to_run = split`, `sampler_mode="standard"`, carries model/positive/negative.
- stage 2 (at id `${ksampler}90`): `steps_to_run = -1`, `sampler_mode="resample"`, `denoise=1`,
  `latent_image=[stage1,0]`, **NO model/positive/negative** (resample reuses run state).
- Rewire `VAEDecode.samples` → `[stage2, 0]`.
Both nodes always: `eta=0.5`, `bongmath=true`, `cfg`, `seed`, the chosen sampler_name/scheduler.
