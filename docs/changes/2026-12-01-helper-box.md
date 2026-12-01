# CS2 · Create · Studio: the helper box, its Prompt tool and Templates (2026-12-01)

Bartolic (owner), on slice 1: "where is the helper box on the left? also we will be adding more tools to the helper box
too". Slice 2 of the designer's handoff (`design/2026-12-01-creation-brief/handoff/studio/`, README section 4–5, boards
CB-B1 / B2 / B4 / B5). Built in the cloud, on the PR's branch, not merged without Bartolic's go.

**The box.** Left of the composer in the dock: 448 px open, 196 px folded (the composer takes the room). Its top row is
the tools as one segmented row, then fold. The tools are one list, `HELPER_TOOLS` in `helper/HelperBox.tsx`: a new tool
is one entry (its tab, its panel, its two folded lines). Folded, it shows what the tool runs on and its state ("Gemini 4
Neon · Ready · Copy"). On a phone it takes the dock's width and the composer steps aside while it is open.

**Prompt** (the first tool). The model chip (Gemini 4 Neon by default; the menu lists Gemini 4 Neon, Gemini 3.8 Flash,
Grok 4.7 and the one in use, each with what it takes, picture and reel icons; a model that can't take what is ticked is
greyed with the reason; "All models" searches every OpenRouter model that sees pictures) and the Template chip. Its own
pictures, 90×160, numbered 1, 2… among the ticked (a reel shows ▶ and its length; one reel up to 30 s). The template's
text in full, editable for this run, with three slots drawn as chips: `@1`… the numbered inputs, `{{look}}` her look
(blue, her face; a click edits the words, kept per character), `{{note}}` your note (yellow; "+ your note" while empty, a
click writes it; empty, the slot goes away). Write the prompt with its price, on the person's OpenRouter key (no key →
the key dialog). The answer: green Ready, the text (five lines, a click shows all), Copy, Write again; the template box
shrinks to a few lines. The answer is never pasted into the composer for you.

**One black button** on the page: Write the prompt while the composer's prompt is empty, then Copy once the answer is
ready, then Generate as soon as the prompt has text.

**A call is a run.** Write the prompt runs a one-step workflow (one `llm` step, reasoning on, the message as ordered parts:
the text, then each ticked file, labelled `[N]` when there are several) stamped `params.studio.page = "helper"`, so it is
in History with its request and answer and stays out of the Studio feed. A Generate made with a helper answer stamps the
helper's draft with it: "Use these inputs" puts the helper back as it was; opening a helper call from History opens it in
the helper box.

**Templates.** A dialog from the Template chip: search, All | Pictures | Reels, New. The list shows an example input, the
name, one line, what it reads. The chosen one: "Reads … · writes …", Edit; What it needs (numbered, the same numbers as the
tiles and the text's `@1`); Examples of use (its inputs, the note, what the model wrote; Try this example loads it; Keep
as an example under an answer adds one); the text with its slots; Use this template. Five built-ins, in the reel recipe's
own words where it has them: Describe the frame with her look (= `neonDescribe`, byte for byte, with no note), Remake a
reel with other pieces, Read the reel, Motion script (= `NEON_MOTION`), Prompt from a reel. Editing a built-in saves the
account's copy in its place; deleting the copy brings the original back. Stored in `workflow_presets`
(`workflow_slug` "studio:helper"), through `GET/POST/DELETE /api/studio/helper-templates`; deleting goes to the Trash.

**Files.** New: `src/lib/studio/helper.ts` (pure), `src/lib/studio/helperTemplates.ts` (server),
`src/app/api/studio/helper-templates/route.ts`, `src/components/studio/create/ChipText.tsx` (the chip text box the
composer's prompt and the template text share), `src/components/studio/create/helper/` (`HelperBox`, `PromptTool`,
`useHelper`, `LlmMenu`, `TemplateText`, `TemplatesDialog`, `helper.css`). Changed: `CreateStudio.tsx` (the dock),
`useComposer.ts` (the helper's part of a stamp), `TagPrompt.tsx` (now on `ChipText`), `PicGrid.tsx` (numbering, ▶ length),
`play.ts` (`StudioStamp.helper`).

**What comes next** (Bartolic: "implement that too instead of old blueprint mode", on the handoff's new section 9).
3 — Keyframe, Cut-out, Depth in the helper box. 4 — Blueprint mode: a third tab, Image | Video | Blueprint (pick a
blueprint and a batch, every reel a column, steps you check as rows and automatic steps as chips, Run for N with the
price, ticks and OK all, the lightbox as the check); the old `/blueprints` test page goes. 5 — the magnifying glass (one
reel's step or all of them in the two boxes, Run again, Save to the blueprint, older results) and the Blueprints dialog.
The first blueprints: the two swap recipes (the depth-map one, and the room-only one where SAM 3 cuts the source girl out
of the depth map and Neon sees her body pictures) and the Aria reel.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · studio-play 110/110 (+11 helper checks: the built-ins equal the reel
recipe's prompts byte for byte, slots, numbers, parts, refusals, the merge, a stamp read back) · shell-ui 147/147 ·
feed-ui 297/297 · history-ui 98/98 · edit 25/25 · blueprints 34/34 · workflows-presets 131/131 · build clean · a walk at
1440 light + dark and 390 on sample data (the cloud has no production access), never Write the prompt or Generate.

**Migration?** None (`workflow_presets` and `workflow_runs` as they are).

## CS2b — the default templates can be deleted (2026-12-01, live fix)
Bartolic: "i cant delete the default templates". The five built-ins are code (`BUILTINS`), so there was nothing to delete;
an edited copy of one only had "Back to the original".
- **Delete on every template**, beside Edit in the detail and in the form. One of the account's own goes to the Trash as
  before. A built-in, or the account's copy of it, is **hidden for the account**: `values.hidden: true` on its copy's row,
  or a marker row `{ builtin, hidden: true, text: "" }` when it has none (no migration; same `workflow_presets` rows).
- **Deleted defaults** at the end of the list names each hidden one with **Bring back**: the copy loses the flag (its
  edits and examples are kept), or the marker row goes and the built-in shows again.
- `mergeTemplates` leaves hidden ones out; `hiddenBuiltins` lists them. A helper draft still on a hidden template keeps its
  text. Route: `DELETE ?builtin=<key>` hides, `PATCH { builtin, hidden: false }` brings back.
- studio-play golden 117/117 (a marker and a flagged copy leave the list; the flag is read only on a built-in's row).
  Walk at 1440 light and dark: delete the open one, the list and Deleted defaults update, Bring back selects it again.

