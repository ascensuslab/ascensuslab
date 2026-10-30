# Swap prompt writer (2026-09-29)

The swap (Qwen Image 2.1 + the BFS head-swap LoRA on RunPod, `docs/SWAP_QWEN21.md`) reads one finished
prompt. This slice writes it: **`POST /api/swap/prompt`** → `src/lib/swapPrompt.ts` → Gemini 3.8 Flash
on OpenRouter (≈ $0.01 a call — on the user's own OpenRouter key since PK1, 2026-10-30; `SwapPromptInput.key`) → the prompt the user sees, may edit, and sends to
`POST /api/swap`.

It is a TypeScript port of the qwen21 HANDOFF's ComfyUI node, and it matches that node byte for byte on
every string:

| What | Source of truth (read-only, `~/Projects/instances/qwen21/`) | Here |
|---|---|---|
| The node (`OpenRouter Chat`, golden graph node 609) | `HANDOFF/prompt-writer/ComfyUI-OpenRouter/nodes.py` | `src/lib/swapPrompt.ts` |
| The template | `HANDOFF/prompt-writer/ComfyUI-OpenRouter/templates/bfs_fullbody.txt` (1 190 words) | `src/lib/swap/bfsFullbodyTemplate.ts` |
| The appends (Concatenate node 666, `string_a`, delimiter `""`) | `HANDOFF/golden/graph_api.json` | `src/lib/swap/swapAppends.ts` |
| The golden run | `HANDOFF/golden/` (`prompt_box.txt`, `gemini_output.txt`, `final_prompt_to_qwen.txt`) | `scripts/fixtures/swap-prompt/` |
| How it all works | `BFS_FULLBODY_PROMPTING.md` | this file |

**Rule: the template text and the appends are Daniel's and the prompt specialist's.** They change only
in the HANDOFF. Then re-copy them here: the template into `bfsFullbodyTemplate.ts`, the appends into
`swapAppends.ts`, and the fixtures via `make_fixtures.py` (see "The golden" below). Then run
`npm run swap:prompt-golden`. Never edit the wording in this repo first.

## How the prompt is built

### 1. Slots: the pictures, in `<imageN>` order

| Slot | Role | From |
|---|---|---|
| `<image1>` | canvas: the photo being edited | `canvasUrl` |
| `<image2>` | head: face and hair | the character's default **face** asset |
| `<image3>` | body: shape and proportions | the character's default **body** asset |
| `<image4>` | expressions | the character's default **expressions** asset |
| `<image5>` | clothing (optional) | `outfitId`: one of the user's wardrobe outfits. Absent, null or "" means none, and the canvas clothes stay. |
| next slots | extras (optional, at most 5) | `extraUrls` |

**AR1 (2026-10-24): the slots are a list.** The references are a choice (docs/STUDIO.md "References (AR1)"): the head is
required (Qwen 2.1's head swap is built on it), the body, the expressions and the two sheet roles — **solo** (one front
picture) and **full** (face + expressions + body in one) — go when picked. The fixed order is kept for what goes —
canvas, head, body, expressions, solo, full, clothing, extras — numbered `<image1>`…`<imageN>` with **no gaps**
(`swapGraph.swapRefsOf`); nothing is sent for an absent role; ≤ 10 pictures in all. With the three standard pictures the
numbers are the table above, as before. **The instruction sheet follows the list** (`src/lib/swap/sheet.ts sheetFor` —
the writer's `writeSwapPrompt({ roles })` and the workflow's message script run the same steps; `npm run swap:graph` S):
- the slot list gets a line per picture that goes and nothing for an absent one; the template's three lines (Daniel's
  wording) stay byte for byte whenever they hold, only their numbers follow the list: `- <image2> FACE/HEAD reference and
  <imageB> BODY reference: the same incoming person.` (B = the body, else the full sheet — it holds her body) and
  `- <imageK> onward: ADDITIONAL references, …` (the expression sheet, the clothing, the extras — `<image4>, <image7>
  onward` when the sheets sit between them; dropped when none goes);
- every `<image3>` after the slot list (the body rules) reads the BODY reference's number; with no body-bearing picture
  it is one past the last picture — the template's own "When there is no <image3> … there is no body swap" path;
- NEW lines (for review — opus5-changes/2026-10-24-adam-review/ar1/NOTES.md): `- <image2> FACE/HEAD reference: the
  incoming person. There is no BODY reference.` · `- <imageS> SOLO reference: the same incoming person in one front
  picture. Its pose, framing, clothing and background are not used.` · `- <imageF> FULL reference: the same incoming
  person on one sheet, her face, expressions and body together. Its poses, clothing and background are not used.`
- the standard set (canvas, head, body, expressions, then the clothing / extras) gives the template back byte for byte
  (`swap:graph` S + `swap:prompt-golden` unchanged + `workflows:parity-golden` — every writer request as before).

**EX1 (2026-10-25): the slots are POSITIONS; her extras.** AR1's solo / full lines are GONE (a character's sheets are her
EXTRAS now — docs/CHARACTERS_BULK_WAN.md "Roles: EX1"); the order is canvas, the head / body / expressions slots, the
clothing, her extras, the other extras. Daniel's three lines stay byte for byte; two kinds of NEW line, both pinned by
`swap:graph` (S EX1 by hand), the parity golden and builtins.ts (the message script carries them verbatim):
- **Kind ≠ slot** (Daniel, 2026-10-25, after "will the prompts adapt?"): a slot holding a picture of hers of ANOTHER kind gets a
  short line right under the line that names the slot — its number, then the brief's suffix. Daniel's person line names two
  slots (`<image2> FACE/HEAD … and <image3> BODY …`), so the words go on a line of their own, never onto his:
  `- <image2> — here her "Full sheet"; use the face on it.` · `- <image3> — here her "Full sheet"; use the body on it.` ·
  (under the ADDITIONAL line) `- <image4> — here her "Solo sheet"; use the expressions on it.` · another kind:
  `- <image2> — here her body picture; use the face on it.` (`her face picture` · `her body picture` · `her expression
  sheet`). A Library / Upload pick (no kind known) gets none. Constants: `SHEET_CROSS_LINES`, `SHEET_CROSS_WHAT`.
- **An extra of hers** (labelled): its own line `- <image6>: an EXTRA reference, "Tattoo" — used for what it shows (the notes
  say what).` (`SHEET_EXTRA_LINE`) — it is not in the ADDITIONAL line; an extra without a label (the hand-added ones, the MCP's
  `extra_urls`) stays in the ADDITIONAL line as before.
- The BODY reference = the picture in the Body slot (whatever its kind); none → the no-body line (AR1).
- Where the kinds come from: the character node's `kinds` (the workflow — the message script reads it), `resolveSwapSlots`'
  slots `kind` / `label` (the MCP's `generate_image` → `writeSwapPrompt({ roles })` with `SheetPicture`s). The standard set,
  with or without each slot's own kind named, gives the template back byte for byte.

This is the same order `POST /api/swap` wires into the graph (`swapStart` / `swapGraph`). Gemini and Qwen
must see the same pictures in the same order, so that `<image3>` means the same picture to both. Since
2026-09-29 one function resolves the slots for both routes: `resolveSwapSlots` in `src/lib/swapSlots.ts`. At
most 10 pictures (the node's `MAX_IMAGES`). Every URL must be on our storage (`isOwnStorageUrl`). This is
checked for all of them before anything is fetched.

### 2. Picture prep: what Gemini sees

The golden graph did not send the originals to Gemini. It sent the pictures its Resize nodes made, and
Qwen gets those same pictures. `preparePicture` repeats that chain:

1. **ComfyUI `LoadImage`**: EXIF orientation applied. `convert("RGB")` then **drops** the alpha channel
   without compositing: a Photoroom cut-out stays on the black its transparent pixels hold. The embedded
   ICC profile is **ignored**. The golden canvas is tagged Display P3, and PIL never converts it.
2. **Resize nodes 619–622**: "scale total pixels", lanczos. The canvas goes to **1.4 MP**, every
   reference to **1.0 MP**, scaled up or down. The formula is ComfyUI's `scale_total_pixels`:
   `total = int(MP·2²⁰)`, `s = √(total / (w·h))`, `round(w·s) × round(h·s)` (Python's
   round-half-even). The route's `megapixels` overrides the canvas value, like `POST /api/swap`'s.
3. **The node's `_data_url`**: PIL `thumbnail` to at most **1 536 px** on the long side (Pillow's
   aspect-preserving floor/ceil rule), then **PNG**, sent **inline** as `data:image/png;base64,…`.

This is done with sharp in two passes: decode to 8-bit RGB, then one lanczos3 resize straight to the
final size and a PNG encode. The **sizes** are exact, and the golden checks them against real PIL. The
**pixels** are not byte-exact (libvips vs Pillow lanczos, different PNG encoder). On the golden inputs
they differ from a PIL emulation of the chain by a mean |Δ| of 0.10–0.22/255 (p99 = 1).

Golden sizes: canvas 1000×1499 → **990×1483**, head 1362×1471 → **985×1064**, body 2357×2560 →
**983×1067**, expressions 1254×1254 → **1024×1024**. That is about **10 MB of data URLs** in one
request. Ten pictures could reach about 25 MB, which may be over a provider's inline cap. The node had
the same limit.

### 3. The system message

`readTemplate` takes the template (Python `.strip()`, with Python's exact whitespace set) and splits off
the block `@prefix … @end`. What is inside is the **prefix**: the BFS LoRA trigger, 368 characters,
`head_swap: start with <image1> … sharp details, 4k.`. The rest is the instruction sheet.
`composeSystem` then appends the node's fixed paragraph, joined with `\n\n`:

```
<template body>

Your output is appended directly after this fixed text, which the editing model reads first:

<prefix>

Write only what follows it. Do not repeat or paraphrase it, and do not contradict it.
```

The result is 7 269 bytes. There is no extra system prompt: the node's `system_prompt` was "" in the
golden run.

### 4. The user message

`buildMessages` builds one user message with these content parts:

```
{text "<image1>"} {image_url data:…} {text "<image2>"} {image_url …} … 
{text "Images, in order: <image1>, <image2>, <image3>, <image4>.\n\n<task>"}
```

The task is the prompt-box text, sent **as-is**: the node does not strip it. It is capped at 2 000
characters. The golden task:
`body swap, her skin is pale white, remove all tattoos if any if none then dont mention them, soft smile, she is looking down`.

### 5. The request

`chatText` (`src/lib/openrouter.ts`) sends the request with the golden node-609 settings: model
`MODELS.swapPrompt` = `google/gemini-3.8-flash`, `temperature: 0.4`, `max_tokens: 8192`, `seed: 0`. The
house client adds `usage: {include: true}` (for the real cost) and its own attribution headers. Neither
changes what the model reads.

- **One retry**, only on a transient failure (429, 5xx, network or empty reply), after 2 s, and only
  while less than 45 s have gone by. There is **never** a retry on a refusal.
- A refusal (content_filter, `message.refusal`, or a reply that opens "I'm sorry / I can't …") is a
  **422** with `refused: true`.
- A reply that has text but a missing usage block or an odd `finish_reason` is a **success**. The golden
  run's reply came back as `finish=error in=0 out=0` and still carried its full text. The cost is then
  reported as 0.

### 6. Output and the appends

- `geminiOutput` = `prefix + " " + reply.strip()` (`OpenRouterChat.run`). The trigger never depends on
  Gemini copying it.
- `prompt` = `SWAP_APPENDS + "" + geminiOutput` (node 666). The appends are the **realism append**
  (style: a candid iPhone photo) and the **camera anchor** (same camera, framing and crop as `<image1>`).
  Each is followed by a blank line. They go first, so Qwen reads them before the `head_swap:` trigger.

Gemini writes the seven sentences the template asks for, in this order:

1. `Framed exactly as <image1>,`
2. `Her hair is`
3. `Her body`
4. `Her skin is`
5. `She keeps the pose of <image1>:`
6. `She wears`
7. `The … of <image1> remain unchanged`

The paragraph is 100–220 words. At temperature 0.4 the wording changes from call to call, but the
structure does not.

## The route

`POST /api/swap/prompt`, `maxDuration = 120`, session auth. There are no credits and nothing is written.
The Studio's Image tab does not call it: its one click sends the task to `POST /api/swap`, which runs
this same writer on the server after inserting the row (docs/SWAP_QWEN21.md "The one-click flow").

```jsonc
// request
{ "characterId": "<uuid>", "canvasUrl": "https://storage.realstagram.ai/…",
  "task": "body swap, …",            // ≤ 2 000 chars, may be ""
  "outfitId": "<uuid>" | null,        // optional → <image5> clothing
  "extraUrls": ["https://storage.realstagram.ai/…"],  // optional, ≤ 5
  "megapixels": 1.4 }                 // optional canvas resize, 0.25–2.5 (= POST /api/swap's)
// 200
{ "prompt": "<appends + geminiOutput>", "geminiOutput": "head_swap: … remain unchanged, …",
  "usd": 0.0102, "model": "google/gemini-3.8-flash",
  "slots": [{ "n": 1, "role": "canvas", "url": "…" }, { "n": 2, "role": "head", "url": "…" }, …] }
```

The checks run in this order:

| Step | Failure |
|---|---|
| auth | 401 |
| types and limits | 400 |
| the character, which must be the user's | 400 `character not found` |
| its default face, body and expressions pictures | 400 `<name> has no <role> picture yet — …` |
| the outfit, which must be a wardrobe outfit of the user | 400 `outfit not found` |
| every URL on our storage | 400 |
| picture fetch or decode | 400. Storage trouble is a 502. |
| Gemini | 422 on a refusal (`refused: true`), 502 on an upstream failure, 428 `no_openrouter_key` when no key is given (PK1) |

The pictures are fetched from R2 in parallel, with a browser User-Agent, redirects refused and a cap of
32 MB. They are prepared one at a time.

## The golden: `npm run swap:prompt-golden`

It runs offline and costs nothing. Every `fetch` is stubbed, and an unexpected one fails the run. It
prints `5/5 OK`:

| Check | What it compares |
|---|---|
| (a) | `BFS_FULLBODY_TEMPLATE` against `bfs_fullbody.txt` (7 101 bytes), byte for byte |
| (b) | `readTemplate`'s prefix against the node's `read_template` (`prefix.txt`), and against `gemini_output.txt` up to "4k." (followed by one space) |
| (c) | `composeSystem` against the node's `compose_system("bfs_fullbody")` (`system.txt`) |
| (d) | `buildMessages` with 4 placeholder data URLs and the golden task, against the node's `build_messages` (`messages.json`, byte-identical pretty JSON) |
| (e) | `assembleFinalPrompt(gemini_output)` against `final_prompt_to_qwen.txt` (2 088 characters). `SWAP_APPENDS` and `SWAP_DELIMITER` against node 666 |

It also runs two extras:

| Extra | What it checks |
|---|---|
| (f) | The picture sizes of 36 cases against ComfyUI's formula plus real PIL `thumbnail` |
| (g) | `writeSwapPrompt` end to end with stubbed R2 and OpenRouter (below) |

Extra (g) covers:
- A golden-like reply (finish `error`, no usage) is a success and reproduces the golden prompt.
- The body sent has model, temperature, max_tokens and seed equal to node 609.
- The message, with placeholders swapped in, equals `messages.json`.
- The pictures are 3-band 8-bit PNGs at PIL's sizes. This covers alpha dropped, EXIF rotation, 16-bit
  grey input and an upscale.
- A refusal is a 422 after one call.
- A 503 is retried once.
- A foreign URL is a 400, with nothing fetched.

**Trailing newlines.** The HANDOFF's `.txt` files were saved with one `\n` at the end. The node's
output can never end in whitespace, so `gemini_output.txt` is compared after the node's own `.strip()`.
`final_prompt_to_qwen.txt` is compared after dropping exactly its one saved `\n`: its start is the
appends, which the node never strips. `prompt_box.txt` is node 609's `prompt` plus that saved `\n`.

**Fixtures.** `scripts/fixtures/swap-prompt/make_fixtures.py [HANDOFF]` copies the golden files and runs
the node's own Python on them. It calls `nodes.compose_system`, and `nodes.build_messages` with
`_data_url` replaced by the placeholders. It uses ComfyUI's formula plus Pillow's `thumbnail` for the
sizes. `nodes.py` imports cleanly (numpy + Pillow only), so nothing is re-implemented in Python except
ComfyUI's four-line size formula. That formula was copied from `comfy_extras/nodes_post_processing.py`
at the box's commit `f02c1452`.

## Cost and time

Each call is one Gemini 3.8 Flash request with 4–5 pictures of about 1 MP. It costs **≈ $0.01**
(the live check on 2026-09-29: $0.0102) and takes **≈ 20 s** (picture prep ≈ 0.4 s of that). The cost is
the app's, and `usd` is OpenRouter's real `usage.cost`.

## Where byte-exactness with the node is impossible

- **Picture bytes**: see §2. Sizes are exact, pixels are within rounding, and the PNG encoder differs.
  Only the first frame of an animated picture is used. ComfyUI would have sent every frame as its own
  `<imageN>`.
- **JSON on the wire**: Python's `json.dumps` escapes non-ASCII as `\uXXXX`. JS sends UTF-8. The server
  decodes both to the same strings.
- **Reply strip**: the house client `trim()`s the reply before `pyStrip`. The only difference from
  Python's `.strip()` is that a leading or trailing U+FEFF would also be removed. Gemini does not emit
  one.
