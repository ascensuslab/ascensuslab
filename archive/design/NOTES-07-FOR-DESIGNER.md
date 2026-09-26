# NOTES-07 — what shipped from ADDENDUM-07 (Describe · History · Auth · Credits)

All four screens are built on the real app. Everything below is where reality
diverged from the mocks — deliberate product calls, not misses.

## Credits screen → ships as a **$-transparency page first**
The product is currently an internal tool, so user-facing credits are OFF.
Your credits.html layout is reused wholesale, re-pointed at real dollars:
- **balance block → spend block**: "$x.xx · last 30 days" big number + the
  runway strip becomes images / videos / describes counts.
- **rates panel → $ rates**: $0.00044 per GPU-second (RunPod list price),
  image ≈ est from the user's recent average (exact GPU seconds are captured
  per render now), video est, describe ≈ token est, failed → $0 never billed.
- **ledger → spend ledger**: day-aggregated rows (Bulk · 〈name〉 → batch link,
  Studio · n generations → history, Describe · n), reconciles with History.
- **packs grid**: built and wired to the REAL DB packs, but only renders when
  the billing mode flips back to credits. Real prices are
  **$5 / 100 · $15 / 350 · $40 / 1000** — not the mock's 10k/50k/200k
  placeholders. Keep that in mind for any future pass on the packs cards.
- No card block, no low-balance alert (needs backend we don't have yet).

## Auth
- **No free-credits grant today.** The product is invite-only; signup ships
  fully built but **gated off** behind an env flag. While gated, the signup
  page shows an invite-only note instead of the form, and login does NOT link
  to signup. Your "1,000 free credits" grant chip renders only when signups
  open.
- **No password-reset flow exists** (invite-only, admin-provisioned), so the
  "Forgot?" affordance was dropped rather than linking to nothing.
- The wall uses the founder's banner render (monochrome — sits well in the
  ink system), object-position 32% 38% per your mock.

## Describe
- Describes are **free** (charge 0) — the meta line reads "2.4s · free" and
  the model note says so; your "1 cr" copy would have been a lie.
- The 5 preset chips shipped as designed; "For i2i reuse" is the legacy
  default instruction verbatim, so old rows label themselves correctly.

## History
- **"All templates" filter dropped** — template name isn't stored per
  generation, so the dropdown can't be honest. Search covers prompt/seed
  (trigger lives in the prompt).
- **Delete ships disabled** (tooltip explains) — there is no delete API yet;
  storage lifecycle work comes later. Same on the describes rows.
- Batches scope reuses the batch-drawer row component (one row, two mounts,
  as you specced in Addendum 06) — taller variant, day-grouped.
- Per-day cost lines and the lifetime line show $ in the transparency mode,
  credits when the mode flips back.

## Top bars everywhere
The credits chip ("40,200 credits · Buy more") is now "$x.xx this week ·
Costs" in $ mode across Studio / Bulk / Batch monitor / Describe / History.
The credits version returns with the mode flip — nothing was deleted.
