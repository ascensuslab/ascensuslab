# Phase H — Describe tab UX (queue, persistent horizontal cards, two-field layout)

An **intermediate UX polish step** on top of Phase G. The durable async/webhook/Realtime/reconcile pipeline
is done and correct — this phase only improves how describes are *presented and queued*. **Do not touch**
the describe API route, webhook receiver, `describes.ts` transitions, credit accounting, or the
model-catalog/pricing UI. UI + hydration only.

## Goal
Make the Describe tab feel like the studio: you can **queue** multiple describes, they show as **persistent
horizontal cards** that survive reload, and every describe (in the tab *and* in History) shows **two
labeled, copyable fields** — the instruction used and the generated description.

## 1. Queue describes (mirror the studio's job list)
- Today `src/app/describe/page.tsx` keys runs by model id and **replaces** the set on each submit
  (`setRuns(Object.fromEntries(...))`) — so you can't queue, and a reload loses everything.
- Convert to an **accumulating list of describe cards**, one card per describe row (one image × one model ×
  one instruction), mirroring the studio's `jobs` pattern: each submit **prepends** new cards without
  wiping the existing ones, so several describes can be in flight and stack up.
- **Key cards by `describeId` and dedupe on it** — same race the generation ghost-card fix solved (the DB
  insert + Realtime can beat the submit response; don't let that mint a duplicate card).

## 2. Hydrate on mount + survive reload
- On mount, load the user's recent `describes` rows from Supabase into the card list (exactly like the
  studio hydrates `generations`), then keep the existing Realtime subscription + reconcile fallback.
- Reloading the page must **keep the describe cards** and fill any still-pending ones live.

## 3. Horizontal, text-oriented cards (not square tiles)
- Render each describe card as a **horizontal row**: the **source image thumbnail on the left**, and on the
  right a stacked column with details (model name, status, credits, timestamp) + the two fields below.
- Running/pending cards show a loading state on the right and fill in when the row goes terminal.
- Reuse existing styling where sensible, but the shape is **horizontal and sized for reading text** — not
  the square generation tiles.

## 4. Two labeled, copyable fields — in the tab cards AND History
Every describe — in both `src/app/describe/page.tsx` cards **and** `src/components/DescribesHistory.tsx` —
always shows two fields:
- **"Instruction"** — the prompt that was *used* (`prompt` column) + a **copy button**.
- **"Description"** — the *generated* text (`result_text`) + a **copy button**, and keep the existing
  **"Use as prompt →"** action.
- `DescribesHistory` currently renders only `result_text` with no instruction or copy — add the instruction
  field + both copy buttons there too. It already selects `prompt` from the DB, so the data is present.

## Done when
- You can fire several describes that **queue and run concurrently** as horizontal cards.
- A **reload keeps** all describe cards, and still-pending ones complete live.
- Every describe card — tab **and** History — shows a **copyable Instruction** and a **copyable
  Description** with "Use as prompt →".
- No duplicate cards under rapid submits.

## Hard rules
- UI + hydration only — don't touch the describe route, webhook, `describes.ts`, credits, or pricing UI.
- Reuse the studio's hydrate + dedupe-by-id + Realtime patterns; don't invent a new sync mechanism.
- No DB changes. If you somehow think you need one, stop and flag it for Daniel — never apply to the shared DB.
