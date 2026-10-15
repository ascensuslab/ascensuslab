# Handoff — the Seedance 2.5 remake workflow, to be built into Realstagram like Wan 3.0
Written 2026-10-15 for the Realstagram dev / the Fable session. Daniel's ask: "implement this exact workflow into
Realstagram just like we have Wan 3.0". This file describes the workflow as it runs today in
`/Users/daniel/Projects/REALSTAGRAM-AUTOMATION` (this project) and in `/Users/daniel/Projects/SEEDANCE2.5` (the
prompt writer, "sdwriter"), what Realstagram would have to build, and what is still open. Sample inputs and outputs
(text only) are in `docs/seedance25-handoff/examples/` beside this file.

Read first, in this order: this file → `docs/01`–`06` of this project (pipeline, 27 lessons, voice, prompts, wardrobe,
generation) → `/Users/daniel/Projects/SEEDANCE2.5/docs/SDWRITER_HANDOFF.md` (44 KB: contracts, schemas, checks,
costs — the writer's own developer handoff; §13 says what a product still has to add).

## 1. What it does, and how it differs from Wan 3.0
One source reel + one of our characters + an outfit + the character's voice → a new video in which she does what the
woman in the reel does, **in her own voice, speaking the reel's lines**, ready for TikTok / Instagram.

| | Wan 3.0 (built) | Seedance 2.5 (this) |
|---|---|---|
| how the clip is used | uploaded as `@Video1`; the model edits it (swaps the woman) | **never uploaded** — it is watched, described and transcribed; the model generates the scene new from a written prompt (the "guidance clip" mode) |
| what carries the likeness | face / body / expression pictures + outfit (+ a Qwen frame) | face sheet, angle sheet, body sheet, outfit picture **+ a voice sample** (`@Audio1`) |
| sound | the clip's own sound is kept, her lips follow it | **new**: her voice and accent from the sample, the reel's dialogue re-spoken, ambience generated |
| the prompt | Gemini analysis + fixed templates (Daniel's words) | a two-stage LLM **writer** (brief → prompt), a validator, then code patches (see §4) |
| best for | clips with no talking, or lip-sync to a known sound | clips where she talks to camera in her own voice (docs/12, "Which engine a clip belongs to") |
| price | ≈ $0.06/s at 480p | ≈ $0.30/s at 720p (11 s = $3.32) |

## 2. The pipeline as it runs today
```
source clip(s) ─┐
character      ─┼─> plan ─> remake (write + voice patches + check) ─> [human reads the prompt] ─> generate ─> edit
wardrobe       ─┘
```
| stage | what happens | models / tools | cost |
|---|---|---|---|
| index (once) | one vision description per wardrobe image (garments, footwear, colours, settings, coverage) | Gemini via OpenRouter | $0.0087 / image |
| plan, per clip | probe the clip; **describe** (framing per beat, cuts with times, actions, setting); **transcribe** (two Gemini models + a tiebreak, diarised; Whisper word timings only for captions and condensing); **observe what she wears** (a separate call — the describer leaves clothes out on purpose); **pick an outfit** from the wardrobe | gemini-3.5-flash, gemini-3.1-pro (+ whisper-large-v3 for the edit stage) | ≈ $0.05 / clip, $0 on re-plan (all cached) |
| remake, per clip | sdwriter **brief** (stage A) → **write** (stage B) → validator → repair; then **voice patches in code**; then the free check | gemini-3.7-flash | ≈ $0.10–0.13 / clip |
| human checkpoint | someone reads the prompt: dialogue, structure, outfit (§6) | — | — |
| generate | uploads the references once each, submits, polls, downloads, logs the real price | Seedance 2.5 reference-to-video on the provider key | ≈ $0.30 / s at 720p |
| edit (**not part of the Realstagram workflow**) | hook, punch-ins, soft zooms, word captions, −14 LUFS | local ffmpeg (`automation/reel_edit.py`), done afterwards by Claude in the automation project, at Daniel's request | $0 |
Every LLM call is tagged by stage and its real cost comes from OpenRouter `usage.cost` (`run.json → costs`).
Measured example (busstop, v2voice): describe 2 calls $0.029 · transcribe 2 calls $0.017 · listen $0.005 · brief 2 calls
$0.050 · write $0.029 = **$0.131**, 8 calls, about 2 minutes.

## 3. What the generation call receives
Model id `dreamina-seedance-2-5-260628` (BytePlus) = `bytedance/seedance-2.5/reference-to-video` (the provider Realstagram
already uses for Wan). Parameters from a real run (`examples/*/api_params.json`): `resolution 720p`, `ratio 9:16`,
`duration 11` (4–30 s), `generate_audio true`, `watermark false`, `output_format mp4`, `omni_reference_task_type
reference`. No seed, no negative prompt, no cfg. Limits: ≤ 30 images, ≤ 10 videos, ≤ 10 audios (2–30 s each, 30 s in all),
image sides 300–6000 px.
References, **upload order = citation number**: `@Image1` face sheet · `@Image2` angle (profile) sheet · `@Image3` body
turnaround ("a body-measurement reference only, never appears" when it is underwear/swimwear) · `@Image4` the outfit
picture · `@Audio1` the voice sample. Citation grammar: the writer produces `@Image 1` (space); the provider route wants
`@Image1` — remove the space at submit, nothing else.
Price ≈ $13.91 per million tokens, tokens ≈ W × H × 24 × seconds / 1024 → 7 s = $2.1157, 11 s = $3.3175, 25 s = $7.5239.
Renders take about 2–3 min for 7 s, 4–9 min for 11–25 s. `data.price` appears a few seconds after completion.
**Never retry a submit**: a lost response can still be a billed job (docs/06).

The prompt's anatomy (one real example: `examples/elena-remake-8549-busstop-v2voice/prompt.txt`, 902 words):
`Asset bindings:` one line per reference · `Summary:` · `Subjects:` (`Define … as Subject 1`) · `Style:` · `Shot list:`
(`0-3s: …`, whole seconds only; dialogue as `says in English {…}`; sound cues in `<…>`) · `Sound:` · `Notes:` (standing
rules, one per line). `brief.json` is the structured version the prompt is rendered from (schema
`seedance-director-brief/2`, §5.1 of SDWRITER_HANDOFF).

## 4. The voice patches (done in code, after the writer) — why they exist
The writer drifts on these every time, so they are rewritten in code after it (`automation/remake.py`, docs/02 lessons
6–9, 13–16). Realstagram has to reproduce them or the voice breaks:
* strip announcer words ("clear, warm, expressive", "crisp enunciation") — they push a TTS read;
* rewrite every `@Audio` line in the bindings block (it comes in at least three phrasings);
* take the speaker's label from the brief (the subject whose `voice` is `audio_1`), not from the prompt;
* append the delivery rules in code (and add them to `brief.constants`), because `--notes` don't reliably become constants;
* `voice_mode` per character: **`accent`** (natural sample — timbre + accent + intonation, every line "in her own voice and
  accent from @Audio 1", the scene's acoustics blended in, the Notes name the accent *as heard*) or **`timbre`** (a TTS-ish
  sample — timbre and accent only, never its pacing). Elena is `accent`; the sample is heard as Spanish-accented English.

## 5. What Realstagram would need — mapped onto what it already has
Realstagram already has the pattern: a system workflow (`builtin:video` = "Wan 3.0 · one call", `docs/WAN30_PORT.md`,
`docs/MODELS.md`), characters with face/body/expression roles, a wardrobe with labels, the generic model-run core
("any model, zero code per model"), `run_workflow` with `stop_after` / `dry_run`, budgets and per-key billing. A
Seedance workflow would be the same shape, `builtin:` or saved, with these steps:

| step | kind | = today's |
|---|---|---|
| measure | measure | probe the clip (length, size, fps) |
| who | character | load face / angle / body sheets **and, if the character has one, a voice sample** — **a new, optional asset role `voice` (audio) and a `voice_mode` on the character**; Realstagram has no voice role today |
| describe | llm | sdwriter `describe` (framing per beat, cuts, actions, setting) |
| transcribe | llm + script | two-model transcript + diarisation; word timings (Whisper) when captions are wanted |
| observe | llm | what she wears in the clip (feeds the pick; docs/02 lesson 4) |
| pick outfit | llm | wardrobe pick (rules in docs/05, temperature 0, cached); or skip when the user gives `outfitId` |
| listen | llm | what the voice sample sounds like (gender, pitch, accent with confidences) |
| brief | llm | sdwriter stage A (`metaprompt_brief.txt` + runtime facts → brief.json; B-checks; ≤ 1 repair) |
| write | llm | sdwriter stage B (`metaprompt_write.txt`, sections chosen per job → prompt; validator; ≤ 2 repairs) |
| patches | script | the voice patches in §4 |
| check | script | the free validator (`sdwriter/validate.py`, 1,679 lines; brief checks B1–B21, prompt checks by band) |
| video | model | Seedance 2.5 reference-to-video through the generic model-run core, duration = the clip's, resolution input |

Inputs (proposal): `clip`, `characters` (one: id + optional outfit), `outfitId`, `notes`, `extra`, `resolution` (720p),
`duration` (auto = the clip's, ≤ 30), `voiceMode` (character default), `language`. A run is **one clip → one video**;
a batch is `items` as for Wan.

**Where the code would live.** sdwriter is Python 3.9, stdlib only, one choke point for LLM calls (`llm.call_llm`). The
Realstagram app is TypeScript (Next.js; `trigger.config.ts` shows background jobs), so the writer has to be **ported**
(as the Wan templates were) or run as a separate worker; SDWRITER_HANDOFF §13 says to wrap the CLI in a worker and not
to put its UI server in the product path. The texts that make it work are data and can be copied verbatim:
`sdwriter/metaprompt_brief.txt`, `sdwriter/metaprompt_write.txt`, `sdwriter/guides/` (what the LLM sees), the voice
patches in `automation/remake.py`, the pick rules in `automation/wardrobe.py` (PICK_SYSTEM). The validator is the one big
piece of logic; a first version can port only the structural checks (dialogue present and in order, cuts as in the
description, one continuous take stated) and leave the wording bands as warnings. Treat the examples as golden fixtures:
brief → prompt → patches should reproduce them within the writer's own non-determinism (the writer is **not**
deterministic even with a seed; compare structure, not bytes).

## 6. Rules that must survive the port (full list: docs/02)
1. **The human checkpoint stays**: show the prompt before anything paid — dialogue (every line present, verbatim, in order,
   right speaker), structure (cuts where the clip cuts, one take where it doesn't), outfit and footwear. Every hand review
   on 2026-10-02 found something. In Realstagram this is `stop_after` the write/patch step, as for Wan.
2. The clip is **never uploaded** — nothing of the original person or the other people goes to the model; the writer
   describes them in words.
3. Dialogue comes from the **transcript**, not the describer (it merges and misassigns lines); read the result.
4. Outfit: wardrobe first, words only when nothing fits; footwear in words must be the same kind she wears; dialogue that
   comments on her clothes keeps the original's coverage; no swimwear off the beach; no repeats within a batch.
5. Reference filenames are read by the model — use descriptive names (`outfit-black-leather-jacket-combat-boots.jpeg`).
6. A body reference in underwear / a bikini must be marked "body-measurement reference only, never appears".
7. Shot ranges are whole seconds. A non-English line needs the delivery direction **and** pronunciation notes in that
   language (IPA for the hard words) and "says in French {…}".
8. Generation: a submit is never retried; the real price is logged; costs per stage are reported, never estimated silently.
9. **Gemini `PROHIBITED_CONTENT` = stop**: no retry, no model swap, tell the user. Never edit a prompt to get past a refusal.
10. Real faces: BytePlus' own API refuses real-face uploads; the provider route accepted every sheet so far (auto-registered
    assets). 11 Seedance jobs to 2026-10-02, all succeeded.
11. Clips over 30 s must be condensed first (cut on Whisper word boundaries, then tell the writer the real scene structure;
    `examples/condense-66s-to-25s.edl.json`); a 30 s ceiling is a hard limit.

## 7. The voice sample (per character)
`docs/03-VOICE.md`: ElevenLabs v3, about 20–28 s (the model takes 2–30 s per audio reference), text with a rising
question, two laughs, a quiet moment and a bright one, **none of the reel's own lines** (the sample's words can leak),
at most three audio tags, stability Natural/Creative, 2–3 takes, keep the most natural laughs. Then run the `listen`
stage on it (≈ $0.005) and **name the accent as heard** in the prompt. Elena has one (`characters/elena/voice/`);
**Aria has none yet**, and Realstagram has no place to store one (no audio role on characters).

**The voice is optional (Daniel, 2026-10-15): with a voice sample the character speaks in that voice; without one, the default is used.** What the default is: no `@Audio` reference is sent, the writer describes each speaker's voice in words from the transcript's speaker header (the brief's `voice` is null and `voice_desc` carries the traits, e.g. "young adult female voice, mid pitch"), and Seedance invents the voice — a different one each time, so it will not match across a character's videos. Caveat: every job so far had a sample. The writer supports `voice: null`, but this project's voice patches (§4) were written for a job with `@Audio 1`, so they must be skipped when there is no sample, and a no-voice run has not been tested end to end here.

## 8. Examples (real runs of 2026-10-02; the three "Seedance reels")
Text artefacts in `docs/seedance25-handoff/examples/<run>/`: `prompt.txt`, `brief.json`, `transcript.txt`, `description.txt`,
`api_params.json`, `run.json` (costs by stage), `validate.json` (all three: status pass), `audio.json`, `assets.md`.
Also `batch-job-file.json` (the file `plan` writes and `remake`/`generate` read) and `character-profile-elena.json`.
| run | what | prompt cost | generation (720p, 11 s) |
|---|---|---|---|
| `elena-remake-8549-busstop-v2voice` | night bus shelter, POV, dialogue with an off-screen man | $0.131 | ≈ $3.32 |
| `elena-remake-8550-hallway-v2voice` | hallway, "what are you wearing?" exchange | $0.104 | ≈ $3.32 |
| `elena-remake-8654-park-v2voice` | pink hair, park bench, a hand touches her foot | $0.113 | ≈ $3.32 |
The generated videos are large and stay where they are: `/Users/daniel/Projects/SEEDANCE2.5/runs/<run>/output/*.mp4`
(14 MB, 11 MB, 17 MB for the three v2voice runs; the first-pass versions without `-v2voice` are next to them). Also
`elena-paris-joke-v3a-voice-en` (7 s French-source joke): raw render 6.4 MB and the finished edit
`…_EDIT_A.mp4` 3.8 MB; `examples/paris-joke-A.edit.json` in this project reproduces that edit pixel for pixel.
No review verdict on these is recorded in this project's files — ask Daniel which he rates.

## 9. Open questions for Daniel (the dev should not guess these)
1. **Voice** (optional per character, decided): who makes samples for the characters that get one, and does Realstagram get an
   optional `voice` asset role on the character page? Without a sample the default (§7) applies — confirm that is acceptable for Aria.
2. **Where the outfit pick runs**: the LLM picker on Realstagram's own labelled wardrobe, or always user-chosen like the
   Aria test (the 2026-10-14 Wan tests used hand-picked outfits)?
3. **Resolution default**: 720p ≈ $0.30/s (this project's default) vs 480p; 1080p only when punch-ins are planned (lesson 21).
4. ~~The edit stage~~ **Decided (Daniel, 2026-10-15): out of scope.** The Realstagram workflow makes the plain video — no captions, no zooms, no punch-ins, no hook (the prompt already says "no captions, subtitles or on-screen text"). Editing is done afterwards by Claude in the automation project (`reel_edit`), so there is no edit step to build and no Whisper word-timing step for captions.
5. **Which reels go to Seedance and which to Wan** — today a person decides (talking in her own voice → Seedance; lip-sync
   or silent → Wan). Automating it needs listening to the clip's audio (speech matching her lips vs a known sound).
6. **Content policy**: who owns the call when a generation is refused (docs/02 lessons 24–25)?

## 10. Where everything is
| what | path |
|---|---|
| this project (orchestration) | `/Users/daniel/Projects/REALSTAGRAM-AUTOMATION` — `automation/{plan,remake,generate,wardrobe,reel_edit}.py`, `docs/01`–`13`, `characters/elena/`, `batches/`, `runs/` |
| prompt writer | `/Users/daniel/Projects/SEEDANCE2.5/sdwriter/` (+ `docs/SDWRITER_HANDOFF.md`, `official_guide/`) |
| generation runner (bash + curl + jq) | `/Users/daniel/Projects/SCRIPTS/seedance25.sh`; the provider key lives in `SCRIPTS/.env` and never enters this project |
| OpenRouter key | `/Users/daniel/Projects/instances/.env`, never printed, logged or persisted |
| Realstagram | `/Users/daniel/Projects/FABLE5-REALSTAGRAM` (Next.js + Supabase) — not touched by this project except for this handoff |
Rules of this project that apply to anyone extending it: Python 3.9 stdlib only; one engine (sdwriter stays in
SEEDANCE2.5); every LLM call goes through `sdwriter.llm.call_llm` with a stage tag; no key is ever printed or stored;
the human checkpoint stays.
