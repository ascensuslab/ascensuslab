# How credits work

*Applied 2026-07-07 (the ×100 rescale). Everything here is DB-tunable from the Supabase dashboard —
no deploy needed to change a number.*

## Costs is the spend only (ST1, 2026-11-05)

Daniel: "there should be like costs and setting please and settings is where everything else thats not costs". The Costs page
(`/credits`, `src/components/costs/CostsNext.tsx`, desktop and phone) shows the SPEND only: the title + Week ∣ Month, the stats
(what the range cost per provider, what is left on the Atlas key, one Wan video), By day, By workflow / By character, Download
CSV (and the dev-only credits view). The boxes it carried moved, unchanged, to **Settings** (`/settings` — `docs/SETTINGS.md`):
Keys (`/settings#keys`), the Claude connector (`/settings#connect`), Trend Hub (`/settings#hub`) and Members (`/settings#members`).
The account menu: "This week" and Costs → `/credits`; Settings → `/settings`; Connect → `/settings#connect`.

**The same money, for the CRM (CC1, 2026-12-23):** `GET /api/agency/character-costs?from=YYYY-MM&to=YYYY-MM` answers each character's
cost by month (Paris months) with this ledger's rule, on its own machine key — `docs/changes/2026-12-23-character-costs-cc1.md`.

## The anchor

**1 credit ≈ $0.000264 of GPU cost.** Derivation: a worst-case generation runs 60s on a GPU billed at
$0.00044/s → $0.0264, and we define a generation = **100 credits**. Realistic runs are cheaper than the
anchor (turbo ≈ 15–25s ≈ $0.007–0.011; raw ≈ 40–60s ≈ $0.018–0.026), so the margin on generations is
built in before pack pricing even starts.

## What things cost

| Action | Credits | Where the number lives |
|---|---|---|
| Generation (any model/mode/backend) | **100** | `app_settings.credit_cost_per_generation` |
| Describe (image → prompt) | **per model, ~1–150** | computed live: see formula below |

**App spend outside credits — the outfit pick (Trending, H2, 2026-10-14) — RETIRED 2026-10-29 (AN1).** The Copy
sheet's Auto outfit asked Claude Haiku 5.5 to pick an outfit from 6 frames of the reel (≈ $0.001 a pick on the app's key),
and the wardrobe describe wrote an unlabelled outfit's line with it; both are gone (Daniel: "We don't need the guessing of
the outfits"), with the Costs line "Outfit picks" (`costsModel.pickRowsOf`) and the picks' daily cap
(`profiles.agent_daily_cap_usd` — the column stays, read by nothing). The app calls no Anthropic model and reads no
Anthropic key since. The old rows stay in `outfit_picks` (not shown).

**App spend — the LLM calls and the GPU swap, and their daily cap (Spend caps H2, 2026-10-24) — RETIRED 2026-10-30
(PK1, `docs/PROVIDER_KEYS.md`).** Daniel: "make runpod/atlas/openrouter all be through private keys … any user can add
their own keys" — with no app fallback. Every paid call now runs on the acting user's own key (Atlas Cloud · OpenRouter ·
RunPod, saved in Settings › Keys — Costs › Keys until ST1), so the app spends nothing: H2's per-user daily cap on the app's keys
(`profiles.app_daily_cap_usd`, `src/lib/appSpend.ts`) has nothing left to count and its code is gone (the column and the
phase-aw / phase-bo SQL objects stay, unused). Costs shows the week's money per provider ("$94.99 Atlas Cloud · $3.84
OpenRouter · $1.20 RunPod"); the header chip says "on your keys".

**Describe pricing formula** (in `src/lib/credits.ts`):

```
credits = max(1, ceil( margin × (priceIn × 1500 + priceOut × 400) / 1e6 / credit_value_usd ))
```

- `priceIn`/`priceOut` = the model's live $/Mtoken prices from the catalog (OpenRouter, which
  WaveSpeed's any-llm/vision proxies), fetched hourly.
- `1500 / 400` = token estimate for one call: a ≤1MP image (inputs are downscaled server-side to
  cap this) + a one-paragraph answer. Constants `DESCRIBE_TOKENS_IN/OUT`.
- `margin` = `app_settings.describe_margin` (currently **2**).
- `credit_value_usd` = `app_settings.credit_value_usd` (currently **0.000264**).

Examples at today's prices: Qwen3-VL 32B ≈ 3 cr, Gemini 2.5 Flash ≈ 11 cr, GPT-5.5 ≈ 148 cr (an
expensive describe really can cost more than a generation — that's honest pricing, shown in the UI
before you run it).

> **Known limitation (follow-up):** pricing assumes a fixed **400-token** completion, but the API call
> allows `max_tokens: 1024` — a verbose response on an expensive model can under-charge by up to ~2.5×
> the output component. Acceptable while payments are frozen (POC). Fix later by either lowering
> `max_tokens` to match the estimate, or metering the provider's actual `completion_tokens` and
> charging/adjusting from real usage.

## Packs (crypto top-ups — currently frozen behind `PAYMENTS_ENABLED`)

| Pack | Price | Credits | = generations | Worst-case GPU cost | Floor margin |
|---|---|---|---|---|---|
| Starter | $5 | 10,000 | 100 | $2.64 | 47% |
| Plus | $15 | 35,000 | 350 | $9.24 | 38% |
| Pro | $40 | 100,000 | 1,000 | $26.40 | 34% |

Floor margin assumes every generation hits the 60s worst case; realistic mixed usage runs 70–80%.
Packs live in the `credit_packs` table — edit price/credits/active there.

## Mechanics

- **Deduct up front, refund on failure.** Generations deduct at submit and store the deducted amount
  on the row (`params.creditCost`); a failed job refunds exactly that, exactly once (idempotent
  conditional transition — webhook, poll and reconcile can all fire without double-refunding).
  Describes deduct before the provider call and refund on any failure path.
- **New accounts** start with **2,000 credits** (= 20 generations; `profiles.credits` column default).
- **Manual grants:** `select grant_credits('<user-uuid>', 10000);` in the SQL editor — the balance
  updates live in the user's header via Realtime.
- **All writes are server-side** (service role); the browser only reads its own balance under RLS.
- **The member cap (TM1, 2026-11-04 — docs/TEAM.md).** A team account's paid runs go on the account's own keys (the
  owner's — `provider_keys` stay the account's). The owner gives each MEMBER a daily cap in USD (`account_members.
  daily_cap_usd`, default $25, 0 – 1,000; the Members box on Settings, `/settings#members` — on Costs until ST1); owners are never capped. One helper decides
  (`src/lib/memberCap.ts`): today's (UTC) spend of what the person started — the account's `generations` rows of today
  with `started_by` = them, made by one of their MCP tokens, or made by a step of one of their runs (`workflow_runs.
  started_by`), each row once, by the guard's own money rules (`rowSpendUsd`), + those runs' LLM steps' own `usd` — against
  the cap, the run's estimate counted. It is checked where a run is CREATED: the run route and `run-definition` (the
  Studio, the Playground, a Trending copy run, a review's queue all go through them), `/api/models/run`, and every MCP paid
  tool (the request's guard). Over it → **402** `{ error: "Your daily cap of $25.00 is used up — ask the owner.", code:
  "member_cap" }`, nothing written; a dry run is never refused. A run's later steps are not checked again.

## Tuning cheat-sheet (SQL editor)

```sql
-- make generations cost 120 credits
update app_settings set value = 120 where key = 'credit_cost_per_generation';
-- raise describe margin to 3×
update app_settings set value = 3 where key = 'describe_margin';
-- reprice a pack
update credit_packs set credits = 12000 where id = 'starter';
```

In-flight jobs are safe across changes — refunds always return what was actually deducted.

## History

- **2026-07-07:** ×100 rescale (1 gen: 1 → 100 credits). All balances, packs and the signup default
  were multiplied together in one transaction; pre-rescale balances are snapshotted in
  `_backup_profiles_pre_rescale`.
