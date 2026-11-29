# Carousels — how they're made (single 3:4 method)

*Updated 2026-10-04 (evening) by the SCRIPTS session. Final setup after a day of A/B tests on 55 Elena photos.
Reference implementation: `/Users/daniel/Projects/SCRIPTS/CAROUSEL/make_carousels.py` (one command, plain Python,
no Claude involved — only OpenRouter/Gemini and Atlas/Nano Banana). This doc copies its prompts verbatim.*

*In the app (2026-10-17): the Studio's Carousel mode (`/studio?mode=carousel`, docs/STUDIO.md "Carousel") runs this as the system workflow `builtin:carousel` — one photo at a time, the plan, Run, Retry one slide.*

## What a carousel is
One real source photo → **original + N new slides** that look like photos taken a few seconds before / after: same
place, outfit, body, camera position and framing; **the character's face**; natural pose changes. Nothing hidden is
revealed: if her face isn't visible in the source, it stays not visible and no face is invented.

## The pipeline (per photo)
1. **One Gemini call** — `google/gemini-3.8-flash` via OpenRouter, temperature 0.4, JSON. Returns the facts about
   the photo **and** N pose sentences for each chosen style (prompt §1). ≈ $0.004 per photo.
2. **The script fills the fixed template** (§2 base + §3 paragraph) — one prompt per slide. Gemini never writes
   the prompt; it only supplies the photo-specific facts and pose sentences.
3. **Nano Banana makes each slide** — `google/nano-banana-2/edit-developer` on Atlas, **one 3:4 photo per call**,
   **1K** (896×1200). Image 1 = source photo, image 2 = face reference, which is **not sent when her face is hidden**.
   $0.028 per slide.
4. **Retry blocked slides once** — the content filter blocks a few at random; a retry recovers most.

## The four pose styles (the product options)
| Style | What the slide's pose sentence asks for | Source |
|---|---|---|
| **now** | a small, subtle change (hand moves, slight head tilt) — closest to the original | Gemini facts (`left_panel` / `right_panel`) — **max 2** |
| **big** | a clearly visible pose change — arms, hands, head turn, body angle | Gemini `poses.big` |
| **moment** | what she naturally does a few seconds later — candid action (laughs, fixes hair, glances at phone) | Gemini `poses.moment` |
| **pro** | the next pose a confident model would strike for Instagram — posed, deliberate | Gemini `poses.pro` |

Options per run: **which styles** (any mix) and **how many per style** (`--per-style`, 1–6; each one a different
pose; "now" gives at most 2). Default: all four × 2 = **8 slides per photo ≈ $0.23**.
(A fixed "list" style — the same hand-written poses for every photo of a shot type — was tested and dropped: it
repeated across a batch.)

## The three scene styles (SC1, 2026-11-29)
Bartolic: "more modes that will also change the environment … not the actual complete change ofc but like a different
angle a different prop in the same scene". The same shoot, the same location, outfit, hair and light — the camera and
her place in the room move, like the next frames of a real photo set. Not A/B tested yet; off in the default plan.

| Style | What the slide's instruction asks for | Source |
|---|---|---|
| **angle** | the same moment from a clearly different camera position — above, low, side, behind, closer | Gemini `poses.angle` |
| **spot** | she moves to another place in the same location (on the tub's edge, in it, beside it, by the wall) | Gemini `poses.spot` |
| **prop** | she uses something that belongs in the scene (bath foam, a towel, a glass, a chair) | Gemini `poses.prop` |

A scene slide always goes with her face reference (a new angle may show the face the photo hid) and uses the §2c base
(§2d when she has no face picture) and the short §3c paragraph — no "keep" details, no "holds it the same way".

Example — photo 026-1 (leaning on a car, taken by someone else):
- **now:** she relaxes her pout into a soft closed-mouth smile while keeping her chin on her arms
- **moment:** She lowers her eyes and chuckles, head dropping slightly toward her arms.
- **pro:** She props her chin in the palm of her right hand, elbow on the car surface, looking directly into the lens.
- **big:** She props her chin up in one palm with that elbow on the car ledge while her other arm rests flat, smiling warmly at the camera.

## Command (reference implementation)
```bash
python3 make_carousels.py <photo folder or files> \
    --character elena                  # face reference from characters.json
    --styles now,big,moment,pro        # any mix (default: all four)
    --per-style 2                      # different poses per style, 1-6
    --resolution 1k                    # 1k | 2k (same price) | 4k (double)
    --out <dir>                        # default: <folder>_carousels
    --retries 1                        # extra tries for blocked slides
    --dry-run                          # plan + cost only, calls nothing
```
Output: `<out>/<photo>/original.<ext>`, `<style>_<n>.jpg`, plus `prompts.json` (Gemini answers, cached),
`runs.jsonl` (every call with its prompt, status, cost inputs), `summary.json`, `carousels.html` (self-contained,
images embedded). Re-running only does what is missing (new photos, extra styles, higher `--per-style`).

## Face reference (Elena)
`/Users/daniel/Projects/instances/elena-references/face-ref-bottom2.png` (2424×1300) — the **bottom two selfies**
of `face-ref.png` on **one grey background** (RGB 210,213,215). Only this one image. Not used: the 6-angle grid
(`side-angle.png`), `Frame 46.png`, `body-ref.png`, the top row of `face-ref.png` (made her look like someone else).
Characters live in `CAROUSEL/characters.json` (`{"elena": {"face_ref": "…"}}`).

## Settings
| | |
|---|---|
| Gemini | `POST https://openrouter.ai/api/v1/chat/completions`, model `google/gemini-3.8-flash`, temperature 0.4, `response_format: json_object`, photo as JPEG data URI (long side 1536) |
| Nano Banana request | `{model:"google/nano-banana-2/edit-developer", prompt, images:[photo_url, face_ref_url], resolution:"1k", aspect_ratio:"3:4", seed:-1, top_p:0.95, temperature:1, thinking_level:"default", enable_sync_mode:false, enable_web_search:false, enable_base64_output:false}` |
| Atlas flow | `POST https://api.atlascloud.ai/api/v1/model/uploadMedia` (multipart `file`) → `data.download_url`; `POST …/model/generateImage` → `data.id`; poll `GET …/model/prediction/{id}` until `status` completed / failed; `outputs[0]` = image URL |
| Auth | `Authorization: Bearer <key>`; keys `ATLAS_API`, `OPENROUTER_API` in `SCRIPTS/.env` (names only here) |
| **User-Agent** | Send a **browser User-Agent** on every Atlas call incl. the download — Cloudflare answers Python's default UA with 403 (before a job exists, nothing billed). |
| Never retry the submit | A lost response can still be a billed job; uploads and polls may retry. |
| Prices | Gemini ≈ $0.004/photo · Nano 1K and 2K $0.028/slide, 4K $0.056/slide (Atlas lists only the 1K price) |

## §1 Gemini — the one call (verbatim, for styles big + moment + pro, 2 each)
The first part is the tested photo-reading prompt; the "poses" part is added for the chosen styles (only the
chosen ones are listed; N = `--per-style`).
```
You prepare an AI image edit. The photo shows a young woman. An image model will turn it into a
2-panel carousel: two more photos from the same moment, as if taken a few seconds before and after on the same
phone. Everything stays as in the photo (scene, outfit, body, camera, framing, light); her face is swapped to a
fixed identity WHEN it is visible; only small natural pose changes are allowed. Nothing hidden may be revealed:
if her face is not visible, it must stay not visible.

Look at the photo and reply with one JSON object only:
{"shot": one of "mirror selfie", "front-camera selfie", "photo taken by someone else", "from behind", "distant full body", "body close-up", "other",
 "face_visible": "full" (face clearly visible), "partial" (partly hidden by phone, hair, hand, crop or a strong side/profile angle) or "hidden" (turned away, out of frame, fully covered),
 "face_notes": "one short phrase: how her face is shown, e.g. 'three-quarter view, phone covers chin' or 'not visible, she faces the mirror away'",
 "holding": "what she holds in her hands, e.g. 'phone in right hand' or 'nothing'",
 "framing": "camera distance and crop, e.g. 'close arm's-length selfie, head to chest' or 'full body from behind, mid distance'",
 "keep": ["2-4 details the edit must keep that a model could easily lose, e.g. 'phone held up covering the mouth', 'hair over the left shoulder', 'right hand on hip'"],
 "left_panel": "one small, specific, natural pose change for the first panel that stays inside what the shot already shows and does not reveal anything hidden, e.g. 'her free hand moves from her hip to her hair; head tilts slightly left'",
 "right_panel": "a different small change for the second panel, same rules",
 "reveal_left": "ONLY when face_visible is 'partial' (side/profile angle, phone or hair covering part of it): a version of the first panel's change in which she naturally turns her head somewhat more toward the camera so more of her face shows, e.g. 'she turns her head toward the mirror so her face shows in three-quarter view; free hand moves to her hair'; otherwise null",
 "reveal_right": "same for the second panel, a different natural moment; otherwise null"}
Pose changes: arm or hand position, weight shift, a slight head tilt or turn (never toward the camera when her face is
hidden), a different small expression only when the face is visible. Keep the phone, the camera position and her place
in the frame. No new objects, no new people.

Also add the key "poses" to the same JSON object: pose instructions for the new photos in 3 styles, 2 per style (all must differ from each other and from the photo). Each is one sentence describing her body, arms, hands and head, specific enough to draw. Same rules as above: she stays in the same spot, the camera and framing stay, she keeps holding what she holds, and if her face is not visible she never turns toward the camera.
- "big": a clearly visible pose change — different arm and hand positions, head turn or tilt, body angle or weight shift (e.g. free hand runs through her hair, head turned to look out of frame, hip pushed out, arm across her body)
- "moment": what she naturally does a few seconds later — a candid action, not a pose (e.g. laughs and looks down, fixes a strand of hair, glances at her phone screen, turns her head toward a sound, adjusts her top's strap)
- "pro": the next pose a confident model would strike for Instagram in this exact spot — posed, flattering, deliberate (e.g. hand on hip with shoulders angled, chin slightly down eyes up, weight on one leg with knee bent)
"poses": {"big": ["...", "..."], "moment": ["...", "..."], "pro": ["...", "..."]}
```

## §2 Base prompt — face visible (photo + face reference)
```
A single photo from the same photoshoot as image 1. Image roles: image 1 is the base photo being edited — reproduce image 1's exact scene, location, outfit, lighting and color grading. Image 2 is strictly a face identity reference, showing her face from several angles and expressions: use it only to make the person's face match that identity, and completely ignore its backgrounds, clothing, poses, lighting, framing and grid layout. Nothing from image 2 other than the face identity may appear in the output. Keep her body exactly as it is in image 1: her body shape and proportions — breast size, waist, hip width and butt size — must match image 1 exactly and must not be reduced or reshaped; take no body proportions from image 2, only the face. Only the body proportions stay fixed — the pose, arms, hands and head angle change as described for this photo below. Show the person from image 1 with her face exactly matching the identity in image 2, a natural, candid variation as if taken moments before or after image 1. Same background and color grading as image 1, no borders, no text.
```

### §2b Base prompt — face hidden (photo only, no reference sent)
```
A single photo from the same photoshoot as image 1. Image roles: image 1 is the base photo being edited — reproduce image 1's exact scene, location, outfit, lighting and color grading. Keep her body exactly as it is in image 1: her body shape and proportions — breast size, waist, hip width and butt size — must match image 1 exactly and must not be reduced or reshaped. Only the body proportions stay fixed — the pose, arms, hands and head angle change as described for this photo below. Show the person from image 1, a natural, candid variation as if taken moments before or after image 1. Same background and color grading as image 1, no borders, no text.
```

## §3 Photo paragraph (added after the base, blank line between)
```
This photo: {shot}, {framing}.
In image 1 she holds: {holding}; she keeps holding it the same way.        ← only if she holds something
Keep these details from image 1: {keep[0]}; {keep[1]}; ….
Her face in image 1: {face_notes}; show her face only as much as image 1 does.
  — face hidden instead: Her face is not visible in image 1 ({face_notes}) and stays hidden: she does not
    turn toward the camera and no face is shown or invented.
The change in this photo: {the pose sentence for this slide}.
```

## §1c Gemini — the part after ANALYSE when scene styles are on (verbatim, big + angle + spot + prop, 2 each)
```
Also add the key "poses" to the same JSON object: instructions for the new photos in 4 styles, 2 per style (all must differ from each other and from the photo). For the pose styles, each is one sentence describing her body, arms, hands and head, specific enough to draw. Same rules as above: she stays in the same spot, the camera and framing stay, she keeps holding what she holds, and if her face is not visible she never turns toward the camera.
- "big": a clearly visible pose change — different arm and hand positions, head turn or tilt, body angle or weight shift (e.g. free hand runs through her hair, head turned to look out of frame, hip pushed out, arm across her body)
The scene styles below are different: it is the same photoshoot in the same location — the same room and its objects, the same outfit, hair, makeup and light — but the camera may move anywhere in the room and she may move within it, like the next shots of a real photo set. Never add other people, never change the location or her outfit. Each scene instruction is one or two sentences: where the camera is (angle and distance), where she is in the location, what she holds or uses, and her body, arms, hands and head.
- "angle": the same moment shot by a photographer from a clearly different camera position — e.g. from directly above, from a low angle, from the side, from behind, or much closer on her face or body; her pose adjusts naturally to the new view (say where the camera is, how close, and her pose)
- "spot": she moves to a different place in this same location and poses there — e.g. sits on the edge of the tub, lies back in it, kneels in it, stands beside it, leans on the wall or the counter; only furniture and surfaces that are in the photo or plainly belong to this room (say where she is, her pose, and where the camera is)
- "prop": she uses or plays with something that belongs in this scene — e.g. holds up a handful of bath foam, wraps a towel around her shoulders, sips from a glass, pulls a curtain aside, sits on the chair in the corner; only something that is in the photo or that this kind of place naturally has (say what she uses and how, her pose, and where the camera is)
"poses": {"big": ["...", "..."], "angle": ["...", "..."], "spot": ["...", "..."], "prop": ["...", "..."]}
```

## §2c Base prompt — a scene style (photo + face reference)
```
A new photo from the same photoshoot as image 1: the same woman in the same location, wearing the same outfit, with the same hair and makeup, in the same light and color grading, taken a little later from a different camera position. Image roles: image 1 is the photoshoot's reference: take the location and every object in it, the outfit, the light and the color grading from image 1, but not its camera angle, her place in the room or her pose. Image 2 is strictly a face identity reference, showing her face from several angles and expressions: use it only to make her face match that identity wherever it shows, and completely ignore its backgrounds, clothing, poses, lighting, framing and grid layout. Nothing from image 2 other than the face identity may appear in the output. Keep her body exactly as it is in image 1: her body shape and proportions — breast size, waist, hip width and butt size — must match image 1 exactly and must not be reduced or reshaped; take no body proportions from image 2, only the face. The camera position, her place in the location and her pose change as described below. It must look like a real, unedited photo from the same shoot: no other people, no new location, no borders, no text.
```

### §2d Base prompt — a scene style, she has no face picture (photo only)
```
A new photo from the same photoshoot as image 1: the same woman in the same location, wearing the same outfit, with the same hair and makeup, in the same light and color grading, taken a little later from a different camera position. Image roles: image 1 is the photoshoot's reference: take the location and every object in it, the outfit, the light and the color grading from image 1, but not its camera angle, her place in the room or her pose. Keep her body exactly as it is in image 1: her body shape and proportions — breast size, waist, hip width and butt size — must match image 1 exactly and must not be reduced or reshaped. The camera position, her place in the location and her pose change as described below. It must look like a real, unedited photo from the same shoot: no other people, no new location, no borders, no text.
```

## §3c Scene paragraph (added after §2c / §2d, blank line between)
```
Image 1: {shot}, {framing}. Keep her outfit, hair, jewellery and the location exactly as in image 1. The new photo: {the scene instruction for this slide}.
```

### Full example (photo 026-1, slide "moment 1")
```
A single photo from the same photoshoot as image 1. Image roles: image 1 is the base photo being edited — reproduce image 1's exact scene, location, outfit, lighting and color grading. Image 2 is strictly a face identity reference, showing her face from several angles and expressions: use it only to make the person's face match that identity, and completely ignore its backgrounds, clothing, poses, lighting, framing and grid layout. Nothing from image 2 other than the face identity may appear in the output. Keep her body exactly as it is in image 1: her body shape and proportions — breast size, waist, hip width and butt size — must match image 1 exactly and must not be reduced or reshaped; take no body proportions from image 2, only the face. Only the body proportions stay fixed — the pose, arms, hands and head angle change as described for this photo below. Show the person from image 1 with her face exactly matching the identity in image 2, a natural, candid variation as if taken moments before or after image 1. Same background and color grading as image 1, no borders, no text.

This photo: photo taken by someone else, high-angle close-up, head and shoulders leaning on car surface. Keep these details from image 1: both arms crossed leaning on black car edge; white beaded necklace; black spaghetti strap top; pine tree and hillside background. Her face in image 1: front view looking up, chin resting on crossed forearms, making a pout; show her face only as much as image 1 does. The change in this photo: She lowers her eyes and chuckles, head dropping slightly toward her arms.
```

## What the tests showed (2026-10-04)
| Tested | Result |
|---|---|
| Old fixed prompt (3:2 two-panel image, "clearly different new pose and head angle", realism add-on) | **Lost** — invented faces on from-behind shots, dropped the phone in mirror selfies, moved / zoomed the camera. |
| Fixed template + Gemini photo paragraph | **Won** — keeps phone, framing and hidden faces. |
| 3:2 two-panel image vs **single 3:4 photo per call** | **Single 3:4 won — "the big difference".** |
| References: face-ref + 6-angle grid → face-ref → **bottom-2 selfies** | Grid and top-right selfie made her look like someone else; **bottom-2 on one background** is best. |
| 1K vs 4K | 4K didn't improve the face, costs double, got blocked more. **1K kept.** |
| Pose styles now / big / moment / pro / list | All usable; **list dropped** (repeats across a batch). Daniel's favourites: moment and pro. |
| Two Gemini calls (facts, then poses) vs **one merged call** | **One call works** (5 photos × 8 slides, 2026-10-04): same facts, distinct poses per style. |

## Known issues
- **Content filter:** Atlas blocks some edits of revealing photos (≈ 2–25 % of slides depending on the photo; mirror
  selfies in revealing tops most). A retry recovers most; blocked calls produce no image and aren't billed.
- Close selfies vary less (mostly expression and head tilt) — natural for the framing.
- 1K is 896 px wide (under Instagram's 1080); 2K is the same price if that matters.

## Where everything is (SCRIPTS session)
| | |
|---|---|
| `CAROUSEL/make_carousels.py` | **the reference implementation** (one command, options above) |
| `CAROUSEL/carousel_prompts.py` | photo-reading prompt (`ANALYSE`), base prompts (`SINGLE_FACE`, `SINGLE_HIDDEN`), paragraph builder (`build_single`) |
| `CAROUSEL/characters.json` | character → face reference |
| `CAROUSEL/ab_run.py` | Atlas upload / generate / poll helpers (also the A/B test runner) |
| Test runs | `/Volumes/SSD 1TB/AIOFM/ADAM_OF_UPLOADS/elena-pics-4oct_plan/` — `merged_test/` (final setup), `single_all/` (50 photos, "now" style), `ab_test_1/` (A/B tests) |
| Shareable report | `…/elena-pics-4oct_plan/elena-carousels-single-3x4.html` |

## In the app (as built, server) — 2026-10-04
*Everything above is the SCRIPTS recipe, verbatim. This section is the app's server side (slice A2); the plan is
`opus5-changes/2026-10-04-carousel/PLAN.md`.*

| | |
|---|---|
| Rows | **One `generations` row per slide**: `mode "carousel"`, `endpoint "atlas"`, `model google/nano-banana-2/edit-developer`, `prompt` (the slide's full prompt, "" until the reading), `character_id`, `atlas_key_id`, `r2_prefix characters/{user}/{char}/carousels/{carouselId}` (one folder per carousel); `batch_id` + `params.bulk` when Bulk starts it. `params.carousel` = `CarouselParams` (`src/lib/carousel/types.ts`): `id` (the group key), `idx` 1…`of`, `style`, `n`, `plan`, `photoUrl`, `characterName`, `faceAssetId`, then after the reading `faceVisible`, `shot`, `sentence`, `useRef`, `inputs {photo, face?}` (the Atlas upload URLs), `analysis`, `keep`; `retried`. Also `atlasUsd 0.028`, `atlasKey`, `creditCost 0`, `width 896`, `height 1200`; `progress {phase: "reading photo"}` until the slide is submitted; `analysisUsd` + `analysisModel` on slide 1 only; `resubmittedAt` once a slide was sent again. The original photo is not a row. |
| Start | `POST /api/carousel { ids, photoUrl, characterId, faceAssetId?, styles, perStyle, counts? }` → `src/lib/carousel/start.ts` `startCarousel`. Refusals before any write: 400 body / photo not hers / a video / face picture · 404 character · 428 `no_atlas_key` · 500 reader not configured · 409 the same photo + character in flight. Then: all rows inserted (under the client's ids) → the photo fetched once and read (**one** Gemini call, `src/lib/carousel/read.ts`: temperature 0.4, strict json_schema `carousel_reading`, JPEG long side 1536, no reasoning, one retry on a transient error) → the photo uploaded to Atlas once, the face reference once **only when `face_visible` is full or partial** → per slide (4 at a time): prompt (`buildSlidePrompt`), the row updated while `pending`, `generateImage` (`submitNanoEdit`, the Settings row's body + `webhook_url` in prod; only a 429 is retried), stamp `atlas:<id>` + `processing`. Answer `{ carouselId, generationIds, usd, jobs }`. |
| Failures | Reading failed → every slide `failed` "Couldn't read the photo: …" (422 refused / 502), nothing sent. Fewer poses than asked → those slides fail "The reader gave n poses for <style>". A submit error fails that slide; a key refusal (401/403) fails it and every unsent slide ("The key … was refused …"), nothing more is sent. Past the deadline (285 s) → "The server stopped before the slide was sent". A stamp that fails after a submit never fails the row. |
| Settle | `src/lib/wanSettle.ts` (webhook / reconcile / cron), as for Wan: mirror to `<r2_prefix>/<style>_<n>.jpg` with Atlas's own content type, then `completed` with `image_urls [url]`. Atlas `failed` with the content-filter wording (`isDeclinedReason`) on a slide with `retried < 1` → sent **once more** automatically (`src/lib/carousel/retry.ts`: the same prompt, the stored inputs — re-uploaded from our storage once if Atlas answers 4xx — `retried 1`, the row stays `processing`). Exactly-once under races: the retry first claims the row off the old prediction with a conditional write; a slide's terminal writes are also conditional on the prediction the settle read. A resent slide's 15-min orphan rule and 45-min limit count from `params.resubmittedAt`. |
| Retry by hand | `POST /api/carousel/retry { generationId }` → `{ generationId, jobRef, job }`: a `failed` slide of the user's goes back to `processing` (error cleared, `retried + 1`, on the **active** key), no Gemini again. 409 while in flight · 400 done / never got a prompt (the photo wasn't read: make the carousel again) · 428 no key · 502 the submit failed (the row failed again). |
| Costs | `atlasUsd` per slide = the BYOK line (Costs, the chip, MCP `list_keys` week spend); `analysisUsd` on slide 1 = app spend. `useSpend.isWanRow` takes carousel rows; Costs' kind label "carousel". |
| Feed | `rowToJob`: a slide → `kind "image"`, `carousel: CarouselParams` on the Job (`isCarouselJob`); a params-less Realtime UPDATE keeps the card's `carousel`. |
| Golden | `npm run carousel:golden` — the prompts (1–6) + the server half (7–9) offline: fetch stubbed, a fake database, no paid call. |

## In the app (as built, Studio) — 2026-10-04, Slice B
- **The mode**: Studio's fourth bar mode, "Carousel · Nano Banana" (`BarMode` "carousel", kept in `rs.bar.mode`; the
  drop-up and the phone seg list four modes). `CarouselBar.tsx` is the Image bar's shell to the pixel (the walk
  measured both: the same bar, stack, middle, separator, run column and Generate).
- **The bar**: the photo card (one photo; drop / click / paste → `uploads/`; a new one replaces it) · the character
  card (its face peek: "Face reference", her face versions, ★ = default, the pick kept per character in the draft;
  "Sent only when her face shows in the photo.") · the slide plan (`components/carousel/SlidePlan.tsx`, shared with
  Bulk) · the run column: "8 slides", "+ the original", "$0.028 / slide", "8 slides ≈ $0.23 · on your Atlas key"
  (ceil to the cent), Generate (⌘⏎). Blocked, in order: Add a photo · (Uploading…) · Pick a character · {Name} has no
  face picture · Pick at least one style · Add your Atlas key in Settings to run carousels.
- **One count per style** (Slice D, 2026-10-05): the plan is `{ styles, perStyle, counts? }` — each tile's stepper
  sets THAT style's count (`counts[style]`, 1–6, `now` max 2; `perStyle` = the default for a style without one, so
  older drafts / rows / seeds read as before), and the ONE reading asks Gemini for the largest count among the pose
  styles, each style using its first n (the script's `merged_prompt(need, max(per[s]))`); the summary reads
  "now · big · moment · pro × 2" when the counts agree, else "now 2 · big 1 · moment 4 · pro 3".
- **The draft**: `localStorage["rs.carousel.draft"]` = `{ version 1, photo {url,name,w,h}, characterId, faceAssetId,
  facePicks, plan }`.
- **Generate** (`useCarousel.ts`): one optimistic card per planned slide at once (mode "carousel",
  `params.carousel` from the plan, `progress.phase "reading photo"`, a client group key `carouselKey`), then
  `POST /api/carousel` with their ids. 428 → the key dialog; a refusal fails the cards with the reason.
- **The gallery**: a carousel's slide rows are ONE entry (`groupCarousels` — at the newest slide's place, slides by
  idx), drawn as the Image batch's joined group, flowing across rows. Pending (reading · queued · generating) = the
  Wan / Image card's tint (GenTint, Slice E 2026-10-05: the original photo's colours read once per carousel, reading =
  the Image card's "writing prompt" stage, queued, generating; each slide its own drift; frozen toward --bad on a
  declined / failed slide), the state in the tooltip only; done = the slide comes into focus; declined =
  the dark overlay + "Retrying usually clears it." + ↺ Retry (`POST /api/carousel/retry`); failed = the red overlay,
  the reason verbatim, ↺ Retry — "↺ Make again" on a slide the reading never wrote (the server can't resend it).
  The original is not in the gallery.
- **The lightbox**: the group is one item; the strip = the original (white dot) then the slides, stacked; the picture
  at 3:4 with "n / N"; the rail (This slide, The photo, Face, Kept, Slides and poses, cost · file); the foot ↓ Download
  all · zip (00-original.<ext>, 01-<style>_<n>.jpg …), ↓ This slide, ↺ Retry slide (a declined / failed slide that
  has its prompt), Make again. ↑ ↓ / 0–9 pick; ← → move between gallery cards.
- **History › Videos and the character page** draw the same group and open the same lightbox (no Retry there; Make
  again = `/?reuse=<slide id>` → the Carousel tab). The selection zip holds the original + the done slides.
