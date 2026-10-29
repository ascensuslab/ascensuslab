# Video · Seedance 2.5 — the port (slice SD1, 2026-10-15)

Daniel: "implement this exact workflow into Realstagram just like we have Wan 3.0" — "we designed the workflow to be
seamless, to be fast … just do it." The spec is `docs/SEEDANCE25_HANDOFF.md` (+ `docs/seedance25-handoff/examples/`); the
writer is sdwriter (`~/Projects/SEEDANCE2.5`), the voice patches the automation's `remake.py`
(`~/Projects/REALSTAGRAM-AUTOMATION`). Both projects stay where they are; what Realstagram needed was copied (the texts)
or ported (the logic), and the port is checked against what those programs actually sent on the three reference runs.

## What it is
`builtin:seedance` — **Video · Seedance 2.5**, version 1, a system workflow beside Video · Wan 3.0
(`src/lib/workflows/builtins/seedance.ts`). One reel + one character (+ her outfit, + an optional voice sample) → a new
video in which she does what the woman in the reel does, speaking the reel's lines in her own voice. The reel is **never
sent to Seedance** (handoff §6 rule 2): Gemini watches it and the writer describes it in words.

```
measure → who (character) → plan
  → describe · transcribeA · transcribeB → transcriptAgree → [transcribeTiebreak] → transcriptPick · observe · [listen]
  → briefMessage → brief → briefCheck → [briefRepair] → writeMessage → write
  → patches → check → settings → video (model Seedance 2.5 reference-to-video)
```

| step | kind | what it does (= sdwriter / the automation) |
|---|---|---|
| measure | measure | the reel's length and size; over 30 s refused (the Copy sheet trims to the first 30 s) |
| who | character | the character's face / expressions / body pictures (E2's per-model picks) + the outfit |
| plan | script | the files in citation order (@Image 1 face · 2 expressions/angles · 3 body · 4 outfit, @Audio 1 voice), their names (`face-ref.png`, `face-angles-ref.png`, `body-ref.png`, `outfit-<its name>.jpg`), the perception messages, `write` (off = a hand-written prompt: every call skipped) |
| describe | llm · Gemini 3.5 Flash | describe.py `describe_clip`: framing per beat, cuts, actions, setting — prose (the prompt asks for prose; it is fed as text) |
| transcribeA / B | llm · Gemini 3.5 Flash / 3.1 Pro Preview | transcribe.py: the one-call diarised transcript, two models (strict schema of the prompt's own shape) |
| transcriptAgree | script | turns_agree: the same speaker pattern and ≥ 0.85 alike (difflib ported) → the tiebreak only on a disagreement |
| transcribeTiebreak | llm · Gemini 2.5 Pro | sdwriter's TIEBREAK_MODEL_DEFAULT |
| transcriptPick | script | majority_pick + `_finish` → transcript.txt, byte for byte |
| observe | llm · Gemini 3.5 Flash | wardrobe.py OBSERVE_SYSTEM: what she wears in the reel → a line of the notes (never copy it; same kind of footwear; coverage kept) |
| listen | llm · Gemini 3.5 Flash | listen.py: the voice sample's gender / pitch / accent with confidences (only with a voice) |
| briefMessage | script | stage A: the guide + metaprompt_brief.txt (slots filled, RUNTIME FACTS) + the user message — brief_stage, byte for byte |
| brief | llm · Gemini 3.7 Flash | 0.3, seed 7, reasoning on (sdwriter's defaults) |
| briefCheck | script | parse_brief + check_brief B1–B20 → ONE repair turn when a check fails |
| briefRepair | llm · Gemini 3.7 Flash | seed 8 (seed + attempt) |
| writeMessage | script | the brief that stands, coerced + `_computed`; stage B: the sections this job needs + the writer's facts + the brief — write_stage, byte for byte |
| write | llm · Gemini 3.7 Flash | 0.7, seed 7, reasoning on |
| patches | script | remake.py patch_brief + patch_prompt (accent / timbre mode), byte for byte; `@Image 1` → `@Image1` on the wire |
| check | script | validate.py's structural checks (below); a failure stops the run with the words |
| settings | script | the references in citation order + the parameters; waits for the check |
| video | model · Seedance 2.5 reference-to-video | the prompt, `reference_images`, `reference_audios`, duration, resolution, ratio, sound, no watermark, mp4 — **never retried** |

Inputs: `clip` (≤ 30 s) · `characters` (one: characterId · outfitId? · refAssets?) · `voice` (audio, 2–30 s, optional) ·
`voiceMode` (accent | timbre, accent) · `notes` (read by the writer; default = the reference character profile's standing
notes) · `extra` (this clip's note — the Copy sheet's note) · `language` (English — the delivery rules' language) ·
`resolution` (480p | 720p | 1080p, 720p) · `duration` (auto | 4…30, auto = the reel's) · `ratio` (9:16) · `promptOverride`.
Outputs: `video`, `prompt` (patched, as read), `brief` (patched), `transcript`.

## The prompts (data, verbatim)
`src/lib/seedance/sdwriter/` holds the copies; `npm run seedance:texts` writes them into
`src/lib/seedance/texts.generated.ts` (Next never reads a .txt), the definition imports them:

| constant | file | from |
|---|---|---|
| METAPROMPT_BRIEF | metaprompt_brief.txt | sdwriter/metaprompt_brief.txt — sha256 5f4567b0… |
| METAPROMPT_WRITE | metaprompt_write.txt | sdwriter/metaprompt_write.txt — sha256 e4f501ca… |
| SEEDANCE_GUIDE | seedance-2.5-spec.md | sdwriter/guides/seedance-2.5-spec.md — sha256 c6fcb0e4… |
| DESCRIBE_SYSTEM | describe_system.txt | describe.SYSTEM % (Seedance, RULE_REPLACE) |
| TRANSCRIBE_SYSTEM | transcribe_system.txt | transcribe_core.one_call_prompt(…, has_video) |
| LISTEN_SYSTEM | listen_system.txt | listen.SYSTEM % (Seedance) |
| OBSERVE_SYSTEM | observe_system.txt | automation/wardrobe.py OBSERVE_SYSTEM |

The metaprompts go into the two message scripts as fields (`contract`, `guide` — visible in the editor), the four
perception prompts are the llm steps' `system`. The voice patches' rules (the delivery rule, the blend rule, the captions
rule, the accent rule) are constants of `scripts/seedance/patches.js` (remake.py's, word for word).

**To change a prompt:** edit the file under `src/lib/seedance/sdwriter/`, `npm run seedance:texts`, then
`npm run seedance:golden` — its parity checks (the systems' sha256 against sdwriter's own messages) will fail on purpose;
re-pin them in `scripts/fixtures/seedance/*/expected.json` only when the change is meant, and bump the built-in's pin in
`scripts/workflows-builtins-golden.mts`. To change a script: edit `src/lib/workflows/builtins/scripts/seedance/*.js`,
`npm run workflows:scripts`, the goldens.

## The model mapping
sdwriter's model ids are the catalog's own strings: `google/gemini-3.5-flash` (describe / transcribe / listen; the
automation's observe), `google/gemini-3.1-pro-preview` (the transcript's verify model), `google/gemini-2.5-pro` (the
tiebreak), `google/gemini-3.7-flash` (brief + write). The video: sdwriter's `dreamina-seedance-2-5-260628` (BytePlus) =
`bytedance/seedance-2.5/reference-to-video` (the generic model-run core, the user's key).

## Decisions (Fable's on Daniel's "just do it", and this slice's)
- 720p default, 9:16, the reel's length (4–30), sound on, no watermark, mp4. The outfit is the Copy sheet's / Run
  popover's (the sheet's default since AN1, 2026-10-29: her ★ default outfit, else None — the Haiku pick is retired);
  sdwriter's own outfit picker is not ported; `observe` still runs.
- The voice is a run input; no voice → the default of handoff §7 (no @Audio, the writer describes a voice, the voice
  patches skipped — all of them, they were written for a job with @Audio 1).
- No edit stage. The validator is the structural part only (below); the human reading the prompt is the validator:
  **a Plan review stops this workflow after `patches`** (`src/lib/reviews/store.ts` PLAN_STOP_AFTER).
- **The brief has no JSON schema** — sdwriter asked for `json_object` and checks the answer itself (B-checks + one repair);
  a strict schema cannot hold the contract (assets keyed per job, null everywhere) and Gemini refused a big schema on
  2026-10-14 (H4). The answer is parsed as sdwriter parses it (parse_brief). The transcripts and what she wears have
  strict schemas of their prompts' own shapes (flat, no null); the voice's answer (nullable objects) is parsed as text.
- **The repair turn is one user message**: sdwriter replays the answer as an assistant turn; an llm step sends system +
  one user message, so the repair message = the stage-A message, then "YOUR PREVIOUS REPLY (the brief as you wrote it):"
  + the answer, then sdwriter's own repair words (byte for byte).
- Ported **as sdwriter sends it, quirks included** (the writer was tuned on them): the brief reaches stage B dumped
  twice (a JSON string of the JSON), the notes reach stage B twice (`inputs.notes + "\n" + --notes`).
- Not ported: the faces check (a second describe call that only feeds a moderation warning — the provider route accepted
  every sheet so far, handoff §6 rule 10); the write stage's own validator repair rounds (the `check` step instead);
  `reasoning_effort: low` (the llm node takes reasoning on/off only). The listen user text has no length sentence (the
  file is measured by the call itself — sdwriter's own rule for an unmeasured file). Picture sizes in the facts read
  "size unknown" (the character step gives URLs; sdwriter's fallback words). `has_sound` is assumed (a reel to copy talks).
- Every llm step carries its own cost (no `usdOnRow` — nine calls, and a run that fails before the video must still
  count them); every llm step retries once on a transient failure (E1); the transcribe / observe / listen calls are
  `onError: skip` (one model failing still carries the result, as in sdwriter); the Seedance submit has NO retry.
- `omni_reference_task_type` is left out (the catalog's schema marks it `disabled`; `auto` = reference here).
- The llm node's 14 s clip cap is a per-step `maxSeconds` now (absent = 14, the Wan words); every call that watches the
  reel here says 30.

## The check (what a script holds the prompt to)
FAILS: the seven sections present and in order (ch 1, 3) · no leaked scaffolding (ch 4) · every wired reference cited and
none beyond them, no @Video (ch 10, 11, 20) · every planned subject label used and defined (ch 17) · whole-second ranges
from 0 tiling the length (ch 27, 30) · one take stated when the brief is one take (ch 37) · the cuts written as cuts when
the brief cuts (ch 39) · every planned line verbatim, in order, none unplanned (ch 40, 41) · a line given to a different
person on screen (ch 40) · balanced braces (ch 44). WARNINGS: a line whose speaker is not named before it, cut language in a
one-take prompt (ch 36), the word band (ch 56 — the three reference prompts are 835–902 words for 11 s).

## The gates
`npm run seedance:golden` (pure; the fixtures in `scripts/fixtures/seedance/` are the three reference runs — the inputs,
the models' recorded answers, what sdwriter sent and wrote): the two stages' messages = sdwriter's byte for byte (system +
every text part), the brief = sdwriter's brief.json, the B-check verdicts = sdwriter's, the transcript = transcript.txt,
the patched prompt = remake.py's, the example prompt.txt on structure, the checks pass, broken prompts fail in words.
`workflows:builtins-golden` pins the definition (sha256) and its numbers; `trending:copy-golden` the sheet's menu and price.

## Open (Daniel)
The character `voice` role (a voice sample per character) — the run input stands in today. Which reels go to Seedance
and which to Wan. Whether the Copy sheet should also stop after the prompt (today only a Plan review does). The estimate
counts every Gemini call at its cap (the tiebreak and the repair included; ≈ $0.30 estimated vs ≈ $0.10–0.13 measured).
