# ELS2 — the ElevenLabs credits on the lip-sync buttons (2026-12-22)

Adam, on « Lip-sync again ≈ $1.89 »: for every lip-sync that uses ElevenLabs, the credits too, not only the dollars.

- « Lip-sync again », « Resume lip-sync » and « Resume all N » read « ≈ 10,388 credits · $1.89 » with Eleven Lipsync, and
  « ≈ $0.343 » as before with LatentSync, which uses no credits (`resumePriceText`, `resumeCredits` in
  `src/lib/studio/voiceResume.ts`). A length not known yet: no price, as before.
- The bar already showed the run's credits beside Generate: unchanged.
- When the words and the price do not fit on one line, the price goes under the words (`voiceResume.css`).

Gates: `tsc` 0 · eslint 0 errors on the touched files · `voice-engine:golden` 68/68 (4 checks added to the resume case).
No migration, nothing generated.
