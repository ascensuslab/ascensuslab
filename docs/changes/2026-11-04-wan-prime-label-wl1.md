# 2026-11-04 · WL1 — the product says "Wan 3.0 Prime" (Fable — BACKEND; one Opus agent)

**Claim (2026-11-04 ~16:00Z, in flight; words only).** Every `.ts` / `.tsx` under `src/` that names the model as "Wan 3.0" for a user or the MCP
agent: `src/components/studio/{fromRow,prepareView,studioView}.ts`, `studio/door/doorView.ts` (the features session's files — words only),
`feed/{feedItems,jobsView}.ts`, `history/historyModel.ts`, `trending/panel/panelModel.ts`, `ui/ProviderKeyPanel.tsx`, `lightbox/Lightbox.tsx`,
`src/lib/studio/prepare.ts`, `src/lib/wanStart.ts`, `src/lib/workflows/builtins/video.ts` (`name`, the step `title`), `src/lib/mcp/tools/{read,prompt,
saved,act,models,workflows,budget,reviews}.ts` (descriptions; 92 tools, no tool renamed), the goldens that pin those words, `docs/MODELS.md` /
`STUDIO.md` / `WORKFLOWS.md` one line each. Untouched: `src/lib/wan/**` (frozen), ids, keys, matched values, comments.

**Ask.** Daniel, 2026-11-04: "can we go from wan3.0 to wan 3.0 prime in the video, or have an option to choose" → the workflow has run on
Wan 3.0 Prime since 2026-10-07 (`alibaba/wan-3.0-prime/reference-to-video`; Standard = `alibaba/wan-3.0/…`, a third cheaper: $0.04 vs $0.0612 /s at
480p, $0.08 vs $0.126 at 720p); only the words said "Wan 3.0" → "do wan label for now". A Prime / Standard choice in the Video mode = a later
slice with the features session (the Studio's settings + the price line + `wanStart`).

**Files (the Opus agent, 2026-11-04; words only — 47 lines in 23 source files, 13 goldens repinned, 3 docs lines).**
- The words: `src/components/ui/ProviderKeyPanel.tsx` (the Atlas key's two lines) · `src/components/studio/fromRow.ts` (the Video hint,
  `MODE_WORD.video`, the no-seed note) · `studio/prepareView.ts` (`STUDIO_MODELS` wan `label` — it also names the model in the no-key
  refusal, "Preparing with …", "Written for …" and prepare.ts's extras cap) · `studio/studioView.ts` (no clip, no face, the picker's foot,
  Prepare's tooltip, `WORKFLOW_NAMES.wan`, the bulk's three lines) · `studio/door/doorView.ts` (`MODE_NAMES.wan` — the tile, the h1, the
  Continue / Recent runs rows, the panel's destination) · `feed/feedItems.ts` (`BAR_NAMES.video`) · `feed/jobsView.ts` (`MODEL_NAMES.wan3`)
  · `history/historyModel.ts` (a bar row's and a batch's system workflow) · `trending/panel/panelModel.ts` (the tooltip, the reel line,
  the two Open lines) · `trending/copy/useCopyData.ts` (`DEFAULT_CHOICE.name` — beyond the claim's list) · `lightbox/Lightbox.tsx` (the
  header comment, as the brief says; the meta is the item's name, from the two above) · `src/lib/studio/prepare.ts` (two refusals) ·
  `src/lib/wanStart.ts` (the prompt-length refusal) · `src/lib/trending/copyRun.ts` (the no-clip refusal — beyond the claim's list) ·
  `src/lib/workflows/builtins/video.ts` (`name` "Video · Wan 3.0 Prime", the description's "the Wan 3.0 Prime model", the `video` step's
  `title`; version 5 kept) · `src/lib/mcp/tools/{read,prompt,saved,models,act,budget,workflows,reviews}.ts` (descriptions, titles, one
  hint, one blocker — 92 tools, none renamed).
- The goldens (only what failed; every repin is the new words): `workflows-builtins` (the Video sha `2e74b9fc…` → `0bd4edab…`, the chain's
  title, listBuiltins' names) · `history-ui` (A8, A10, F2; D1 / D5 — see below) · `feed-ui` · `runs-ui` · `run-sheet-ui` · `editor-ui` ·
  `workflows-library-ui` · `mcp-workflows` · `workflows-routes` · `trending-ui` · `trending-copy` · `search` · `studio-ui`.
  `workflows:parity-golden` green with no repin (411/411).
- Docs: `docs/MODELS.md` (end of §3 E), `docs/STUDIO.md` (after the round-11 paragraph), `docs/WORKFLOWS.md` (the Video built-in) — one line
  each.
- Left alone: `src/lib/wan/**`; 121 comments; `builtins/scripts.generated.ts` + `builtins/scripts/video/*.js` (the prompt script's bytes:
  Daniel's JOB template and its two refusals "… Wan 3.0 takes at most 10 / 20,000 …" are `src/lib/wan`'s own words — `wan:golden` pins
  one); the ids (`wan3`, `/studio/wan`, `builtin:video`, `alibaba/wan-3.0-prime/…`), the CSS comments. The full hit list:
  `opus5-changes/2026-11-04-wan-prime-label/NOTES.md`.
- **Seen, not changed (words only):** History's runs are named by their run's snapshot (`definition->>name`), so the runs made before
  this change keep "Video · Wan 3.0" while an old bar row / batch and every new run read "Video · Wan 3.0 Prime" — History's Workflow
  filter lists both (history-ui D1 / D5 pin that). One name would need History to name a `builtin:` run by today's built-in (a later slice).

**Gates (the Opus agent).** `npx tsc --noEmit` 0 · `npm run lint` 0 errors (27 warnings, none from this change — the touched builtins golden's three are unused names at lines 333 / 736, untouched) · `wan:golden` 7/7 ·
`workflows:builtins-golden` 319/319 (repinned) · `workflows:parity-golden` 411/411 (no repin) · `mcp:golden` 127 · `mcp:notes-golden` 48
(92 tools) · every golden in `package.json` run before and after: the same counts as before the change — the repinned 13 back to
history 92 · feed 286 · runs 117 · run-sheet 120 · editor 813 · library 170 · mcp:workflows 170 · routes 292 · trending:ui 276 ·
trending:copy 94 · search 69 · studio 343; two failures that were there before and are not this slice: `carousel:golden` (needs the
untracked `design/loop/carousel/samples/…`) and `models:page-golden` 320/321 (its strip check still wants "Trending" — LT1's
"Trending Hub"). Fable: build + the walk + deploy.


_The landing: filled when the slice lands._

**Fable's review and the landing (2026-11-04 ~16:50Z).** The diff spot-checked (the model's name only; `src/lib/wan/**` 0 lines; ids and model ids
untouched; 92 tools). Decisions on the agent's three points: (1) History's Workflow filter shows "Video · Wan 3.0" for runs made before today
(a run's name is its definition snapshot) and "Video · Wan 3.0 Prime" for new runs and bar rows — accepted; naming a `builtin:` run by today's
built-in = a later slice; (2) the prompt step's own refusal words stay (they are `src/lib/wan`'s wording, frozen); (3) `list_models`' "best first
(Wan 3.0 Prime, …)" kept. Fable's glue: the `models:page-golden` strip pin "Trending" → "Trending Hub" (LT1's leftover). tsc 0 · lint 0 ·
builtins 319/319 (the Video sha repinned) · parity 411/411 · history 92 · feed 286 · studio 343 · trending:ui 276 · models:page 321/321 ·
mcp:notes 92 tools · wan 7/7 · `npm run build` clean · walk 6/7 (`design/showcase/wl1-walk.mjs`, untracked: the Studio door and the Video mode
say "Wan 3.0 Prime" with no plain "Wan 3.0" left, at 1440 and 390; the feed clean; the one miss = History's first screen holds only runs made
before today, whose snapshot names still read "Video · Wan 3.0" — as decided; 0 console errors).
