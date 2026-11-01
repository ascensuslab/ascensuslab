# 2026-11-01 · VO1: the agency's model voices on the Characters page

**Claim (2026-11-01, an Opus agent for Fable — BACKEND).** NEW `src/lib/trending/agencyVoices.ts`,
`src/app/api/trending/voices/route.ts`, `src/components/characters/useAgencyVoices.ts`, this file. CHANGED
`src/components/characters/{CharacterPage.tsx, Characters.tsx, characterModel.ts, characters.css}`,
`scripts/characters-ui-golden.mts`, `docs/TRENDING.md` (one section), `docs/TO_IMPLEMENT.md` (one item),
`docs/HAIRLINE_PLAN.md` (the D7 row).

**Ask.** Adam, 2026-11-01 (relayed by Daniel): the agency CRM serves its cloned model voices to Ascensus Lab —
`GET /api/v1/voices` (one row per voice, a clean ~5 s sample) and `POST /api/v1/voices/speak` (text → MP3); "can Fable wire it
into the Characters voice tile and the Seedance audio slot?" Contract: `docs/changes/2026-11-02-agency-voices.md`. This slice
is the Characters side only; the Seedance side is VO2, parked (the Seedance pane waits for its templates).

**Decision.**
- **The reader** (`agencyVoices.ts`): `readVoices(raw)` checks every row (strings, `tags` strings, `note` string | null,
  `sample_url` https on the agency's media host or our storage — `isPlayableSample`); a bad row or a repeat (model +
  voice_id) is skipped into ONE line. `voicesForNames(voices, agency_names)` matches a voice's `model` to a character's
  agency names (case aside, trimmed), several per model, the listing's order. `agencyVoices(now?)` reads the listing once an
  hour per server instance (`AGENCY_VOICES_TTL_MS`; the contract: samples are made lazily on the agency side), callers
  arriving during a read share it, a failed read is never kept, the agency not configured → `source: "mock"` with no call.
  The module imports nothing of `agency.ts` (the client imports its pure parts), so the 15 s timeout, the error words and
  `agencyConfigured()`'s rule are restated; the bearer is read inside the call only.
- **The route** `GET /api/trending/voices`: `requireActiveUser`, `{ voices, as_of, cached, source }`, `private, max-age=300`,
  the agency's failures 502 / 504 — the `agency-names` route's shape.
- **The page:** `useAgencyVoices()` — one GET per mount, a failure = no voices, no toast. A character's Voice section
  (`VoiceSection`): one `.ch-voicetile` per matching voice — `voice_name`, the `note` when given, a native
  `<audio controls preload="none">` only for a sample on an allowed host — under "Voice from the agency — the sample, as the
  agent and the video workflows will use it"; no match → D7's empty tile, unchanged. The cards: "Voice" / "Voice · 2" /
  "No voice". The phone stacks the tiles. No upload, no "Say this…", no Seedance change, no MCP tool, no provider named in
  the UI.
- **Parked (VO2, `docs/TO_IMPLEMENT.md`):** "Her voice" into Seedance's `@Audio 1`, "Say this…" → `/speak`, MCP `speak_as`.

**Gates.** `npx tsc --noEmit` 0 · `npm run lint` 0 errors · `npm run characters:ui-golden` 91/91 (72 → 91: (a) +2 with
voices; (k) +17 — readVoices on the listing's shape and its bad rows, voicesForNames, agencyVoices' hour cache / mock /
failures / shared read / the call with fetch stubbed, the route and the hook by source, the voice section rendered with one,
two and no voices, the CSS, the words) · `npm run wan:golden` 7/7 · `hardening:golden` 70/70 · `brand:golden` 52/52. The
build and the walk: Fable's.

**Migration?** None.
