# Character reference sets — the playbook

How to turn **one face picture and one body reference** into a character's full reference set: 18 single-subject
pictures (plus extras) that video and image models can use as "Lego pieces". Written after the first program
(2026-11-10: Anna Lush, Aria, Katzu, Elena / Valentine, Isa = Ember): 399 paid jobs, $17.24, 111 kept pictures. Read it
before making a set for a new character; it records what worked, what was scrapped and the exact prompts.

- **Tools and the full history:** `scripts/references/` (the Atlas client, the compositing helpers, every round script as
  it ran, and `history/ledger-2026-11-10.json`: every prompt, its references, its price and whether it was kept).
- **The pictures themselves** are not in git: `opus5-changes/2026-11-10-references/` on Daniel's machine
  (`<Name>-reference-set-2026-11-10/` with slot names, `<Name>-clean-numbered/` with `NN.png` + one numbers-only sheet).
- Nothing in this program is saved into Ascensus by itself; a set goes into a character's references only on the
  owner's word.
- **The templates the app shows** (since 2026-11-13, TP1 — Daniel: "now remove all other templates and just add these 3"):
  three per character, put together from her no-background pictures by `scripts/references/kit.py` and recorded in
  `characters.templates` by `scripts/references/import-kit.mts` — **Bodies** (08 · 09 · 11: front · side · back, close
  together, cut just above the knee), **Face** (01 on white) and **Faces** (2 × 2: 14 soft smile · her three-quarter view /
  02 left profile · 03 right profile). Each keeps its own size; the file's name carries it
  (`kit-2026-11-13-<key>-<W>x<H>-<sha8>.png`). The eight 16:9 sheets of `compose.py` are no longer the app's templates.

## 1. What a set is

One picture = one subject in one framing, studio light, plain light background, plain white underwear, no jewellery,
no text. The number is the same slot for every character.

| No. | Slot | Size | No. | Slot | Size |
|---|---|---|---|---|---|
| 01 | Face front, neutral | 1776×2368 | 10 | Body right side | 1776×2368 or 1584×2816 |
| 02 | Left profile | 1776×2368 | 11 | Body back | same |
| 03 | Right profile | 1776×2368 | 12 | Relaxed front: hand on hip | same |
| 04 | Face from above | 1776×2368 | 13 | Relaxed front: looking aside | same |
| 05 | Face from below | 1776×2368 | 14 | Soft smile | 1776×2368 |
| 06 | Bust-up | 2048×2048 | 15 | Eyes to the left | 1776×2368 |
| 07 | Half body | 1776×2368 | 16 | Eyes to the right | 1776×2368 |
| 08 | Body front | 1776×2368 or 1584×2816 | 17 | Eyes down | 1776×2368 |
| 09 | Body left side | same | 18 | Looking up and away | 1776×2368 |

Extras start at 19: "relaxed front, hands at her thighs" (it was a main slot until Daniel cut it: it looks like the
plain front), second takes, a no-make-up face, three-quarter views, and **tattoo pieces** (the tattooed limb alone,
from the outside, the front, behind, close on the forearm and hand, the inner side).

Rules the owner set, in his words:
- Expressions are **small steps from neutral only** (soft smile, a glance). No frown, no surprise: "so a model does not
  lock onto one face".
- "As many as possible, as quality as possible, consistent." Realistic skin, not a render.
- Face close-ups show bare shoulders with thin white straps: no top, no accessories.
- A tattoo "must look perfect on every image".
- Every character is clearly an adult; every prompt says "an adult woman in her early twenties".

## 2. What you need to start

| Input | Minimum | Better |
|---|---|---|
| Face | one front picture (a multi-face sheet works) | plus a real profile picture per side, plus a real photo for skin |
| Body | one full-body front figure | plus the side and the back figure (a three-figure sheet is cut into single figures first) |
| Tattoos | a clear photo of each | several angles |
| The owner | a spend cap, and his word that he holds the rights to the source photos | |

A character without a body of her own can borrow one: Katzu's body is Aria's (section 5, step 2c).

## 3. Rules of the road

- **Key and money.** Atlas Cloud on Daniel's private key (`ATLAS_API_KEY_DANIEL` in `.env.fable`; never the team key,
  never printed). The repo's no-paid-generation rule is lifted for a references program only on his word and inside
  the cap he names. `atlas.quote()` is free: quote every round before sending it. `atlas.submit()` writes the ledger
  entry before the request goes and never retries a 5xx or a timeout (the job may be running and billed).
- **The owner judges, the agent generates.** Show every round on one review page with a Keep button per picture (an
  artifact with the `db` capability, collection `keeps`, ids `<tag>.<ledger slot>`; `history/review-sheet/`). Read the
  ticks with ArtifactData, never guess them. Remove what he did not tick. Offer two takes where a slot is a judgement
  call; one where it is mechanical.
- **Originals are sacred.** Source photos and kept pictures are only read. Covers, crops and composites are derived
  copies.
- **One picture, one permanent preview number** on the review page (`numbers.json` + `verify()` in `build.py`). Numbering
  previews by run order once showed Elena's pictures under Aria's labels.

## 4. The model

**Seedream 5.5 edit** (`bytedance/seedream-v5.5/edit`) made 366 of the 399 paid jobs and every kept picture.

```json
{"model": "bytedance/seedream-v5.5/edit", "size": "1776*2368", "output_format": "png", "background": "opaque",
 "reference_images": ["<url of image 1>", "<url of image 2>"], "prompt": "..."}
```

- Sizes used: `2048*2048`, `1776*2368` (3:4), `1584*2816` (9:16), `2816*1584`. 1776×2368 is the largest 3:4.
- Price: $0.041 with two references at 1776×2368, $0.047 with three at 2048², $0.054 with four. Each extra reference
  adds about $0.0065. (An early guess of $0.016 was wrong: always quote.)
- It holds a face, a tattoo and the framing, follows "change ONE thing", and was never blocked.

| Model | Result | Verdict |
|---|---|---|
| Nano Banana 2 dev | best face likeness on Anna, but drew the tattoo wrong; then **every body job blocked** (6 of 6; also 2.1 dev and Pro, 2 of 2 each) | not usable for body work |
| GPT Image 2.6 (Sunburst, Flare) | 4 of 4 blocked by its safety policy | not usable |
| Wan 2.7 Pro | holds a tattoo and a body, but ignores the framing asked for and zooms out; $0.075 | no |
| Wan 2.7 | zooms out on an "edit nothing else" job; $0.03 | no |
| Qwen Image 3.0 Pro | shifts the picture slightly on an exact edit; $0.078 | no |

## 5. The procedure

Order matters: **face, then body, then everything else from those two anchors**. Each step ends with the owner's ticks.
Prompts below are the ones that produced kept pictures, with the character's own words in braces:
`{HAIR}` = "long straight honey-blonde hair with a middle part" · `{BUILD}` = "her bust with exactly that size and
shape, her narrow waist, her wide round hips, her full thighs" · `{FACE}` = "the same eyes with long lashes, the same
soft blush and lips". Every prompt ends with the tail
`She is an adult woman in her early twenties. No tattoos. No text, no watermark, no border, one single picture of one woman.`
(written `{TAIL}`; drop "No tattoos" for a tattooed character and use the tattoo wording of step 10).

### Step 1 — lock the face (close-up, alone)

Four to six takes from different mixes of the face references; then iterate on his pick, one change per take.
Do not make a bust-up or a body first: Aria's first bust-ups were all rejected until the face was locked.

```
A close-up portrait of a woman's face, from the top of her head to her collarbones, the face filling most of the
picture. She faces the camera straight on, head level, her eyes on the camera, a calm neutral face with relaxed closed
lips (no pout, no kiss shape). Below the neck only her bare shoulders and collarbones with one thin plain white strap
over each shoulder; no other clothing shows and she wears no jewellery at all, no earrings and no necklace. {HAIR}. One
single face, not a grid: the reference sheets hold several small faces, the result holds one. She is the woman shown in
image 1 and again in image 2. Make this portrait unmistakably her: the same eyes with their make-up, the same brows,
nose, full lips and face shape. An unretouched photograph of a real person taken with a portrait lens: soft, flattering
light from the front, a plain seamless light background, real skin with pores and fine detail, no beauty filter, no
heavy blush, true-to-life colour, the eyes in sharp focus. {TAIL}
```

- A real phone photo of the model as an extra reference improved skin and realism (Elena): "Image 4 is a casual phone
  photo of the same woman: take from it only how real her skin, hair and face look, not its pose, pout, clothes or room."
- To steer the pick: "Image 1 is an approved portrait of this woman. Make the same portrait again and keep everything
  that is not named below … Change ONE thing, {her eye area …}". Used for "a bit younger", "a bit paler", "more
  definition", "she looks tired".

### Step 2 — the body anchor (full-body front)

**Never describe a body. Re-take a picture of it.** Words always shrink the bust and slim the figure, even with
measurements. Pick the route that fits what you were given.

**2a. A single figure of her own body** (a render, a cut-out, an older sheet). Isa and Elena.

```
Image 1 is a full-body picture of a woman, cut out on a black background. Her body is exactly right: KEEP HER BODY
EXACTLY AS IT IS, every proportion: {BUILD}, her legs, her arms, her height. Do not slim her, do not enlarge her, do not
change her shape in any way. Keep her face and her {HAIR} as they are. Keep her pose and the framing from head to feet
exactly as in image 1. Change only these things. Re-take it as a real, high-quality studio photograph: soft even light,
a plain seamless white background with a soft contact shadow under her feet, real skin over the whole body (fine pores,
slight natural variation in tone, small moles, natural creases, real knees and elbows) in place of smooth plastic skin,
real hair in separate strands, true-to-life colour, sharp focus from head to feet. She wears basic plain white
underwear, a simple smooth white bra with thin straps and a simple white thong, covering her the same way as the bikini
and keeping the size and shape of her bust; no other clothing. She wears no jewellery at all: no necklace, no earrings,
no belly piercing, no bracelets, no rings. {TAIL}
```

Use the same prompt for the side and the back figure. If the pose must change (crossed legs, arms held out), do it in a
**second** call that changes only the pose ("Change ONE thing, her pose: she stands in a plain, neutral standing pose,
like a reference photo … feet close together … arms hanging straight down … head level"). Changing pose and look in one
call cost Isa her bust and hips.

**2b. A real photo of the body with the wrong or no usable face** (Aria). Paint a flat red oval over the face on a copy
(`facebox` gives the box), then:

```
Image 1 is a photograph of a woman whose face has been painted over with a flat red oval. KEEP EVERYTHING ELSE IN IMAGE
1 EXACTLY AS IT IS: her body, {BUILD}, her white bra and thong, her {HAIR}, her pose, the framing, the light and the
plain background. Change ONE thing: put her face back, in exactly that place and at exactly that size, and make it
EXACTLY the face of image 2, a close-up of this same woman: copy it feature for feature, the same eyes and lashes, the
same brows, the same nose, the same lips, the same cheeks, jaw and chin, the same skin and the same make-up, looking
straight into the camera with the same calm neutral expression, lit like the rest of image 1. Nothing of the cover may
remain. A real photograph with natural skin texture. {TAIL}
```

The same call can swap the clothes and the room ("Two: replace the red set with basic plain white underwear … Three:
the skin tone of image 2 over the whole body"); that is how Aria's real body was kept.

**2c. Another character's body** (Katzu on Aria's pictures). Cover the **whole head**, not the inner face: with only the
face covered, the donor's hairline and face outline stay and close up it reads as the donor.

```
Image 1 is a photograph of a woman whose whole head has been painted over with a flat red oval. KEEP EVERYTHING BELOW
THE HEAD EXACTLY AS IT IS: her body, {BUILD}, her white bra, her shoulders and arms, the hair falling over her shoulders
and chest, her pose, the framing, the light and the plain background. Change only two things. One: draw her head again
in that place, facing the camera straight on, and make it the head of the woman in image 2 (image 3 is the same woman):
her face EXACTLY, feature for feature, and above all her FACE SHAPE, {soft and rounded with full cheeks and a short,
soft jaw and chin, not long and not narrow}; {FACE}; her {HAIR} frames the face as in image 2 and joins the hair already
on her shoulders. Two: her skin, over the whole body, takes the {fair, slightly pale} tone of image 2. Nothing of the
red cover may remain. A real photograph with natural skin texture. {TAIL}
```

Say the skin tone first if the first take keeps the donor's tone. For a side view the oval reaches back over the hair
behind the face and image 2 is her profile (`history/rounds/katzu_round5.py`).

**Optional realism pass** on a kept body: "Make the same picture again and KEEP EVERYTHING … Change ONE thing: it must
look like a real photograph of a real woman, not a render. Real skin over the whole body: fine pores … soft natural
creases … the fabric of the underwear shows real seams and slight tension …"

### Step 3 — side and back

- Best: re-take her own side and back figures with the step 2a prompt.
- No side figure: make it from the kept front and back. "Image 1 shows this woman from the front and image 2 from
  behind … Make a full-body picture of her in a STRICT side view: she stands upright with her RIGHT side to the camera,
  her whole body turned exactly 90 degrees and facing the right edge of the picture, her feet together, her legs
  straight, her arm hanging naturally at her side, her head in profile looking straight ahead …" followed by her shape
  spelled out for the side ("seen from the side her bust … projects well forward, her waist is narrow with a clear arch
  in her lower back, her bottom … Do not slim her"). This is the one place where describing shape is needed; make two
  takes.
- To correct a kept side, one thing at a time: Katzu went "slimmer below the bust", then "a fuller, rounder bottom".
  Aria's waist was slimmed in two passes ("Change ONE thing: her waist …" with "Her bottom does NOT change: it is not
  smaller, not flatter and not bigger"), each pass starting from the last take. Name what must stay as firmly as what
  changes, and offer the other side mirrored when one side drifts (`history/rounds/aria_round16.py`, `aria_round17.py`).
- **The other side is the kept side mirrored** (`ffmpeg -vf hflip`) when she has no tattoos or other one-sided marks.
  It is exact and free; the owner accepted it every time.

### Step 4 — her face in every body picture

In a full body the face is about 250 px of a 2368 px picture and never matches the close-up. Redraw it at full size:

1. `facebox` on the body picture. Crop a 3:4 window around the head, `k` × the face width wide (k = 3.0 for a full
   body, 2.4 for a half body, 1.9 for a bust-up), and scale the crop to 1776×2368.
2. One Seedream call with image 1 = the crop, image 2 = the locked face (or her kept profile for a side view):

```
Image 1 is a close crop from a photograph, enlarged, so her face is soft and lacks detail. KEEP EVERYTHING EXACTLY WHERE
IT IS: the position, size and angle of her head, her hair, her neck, her shoulders, the straps of her white bra, the
light and the background. Change ONE thing: redraw her face in full, sharp, real detail so that it is EXACTLY the face
of image 2, the same woman close up: {FACE}. Her face keeps the angle, the turn of the head, the expression and the
direction of her eyes it has in image 1. Real skin with pores, no smoothing. No jewellery. {TAIL}
```

3. Scale the result back to the crop's size and set only a soft-edged oval (the face, forehead to chin: `chin` gives
   the lower edge) into the body picture. The body's pixels are untouched. Code: step B of `history/rounds/isa_round5.py`.

### Step 5 — bust-up and half body

From the kept front (image 1) and the locked face (image 2); then step 4 on each.

- Say where the picture **ends**, not what it is called. "A tight bust-up portrait: the picture starts just above the
  top of her head and ENDS just under the band of her bra; both breasts are fully in the picture and her waist is not."
  "A half-body picture from the top of her head to her hips."
- If the head fills the frame and the bust is cut: "from a little above the top of her head to the bottom of her
  ribcage … Her head takes up about a third of the picture's height", with the kept half body as image 1.
- Always: "Do not make her bust smaller or flatter."

### Step 6 — relaxed fronts

Image 1 = the kept front (with her face set in), image 2 = the locked face, size as the front. The pose is the one change.

```
A full-body picture from head to feet, framed like image 1, with a little space above her head and below her feet.
Change ONE thing, her pose; it is relaxed and natural, the way a person stands when nobody is posing her. Nothing stiff,
no fashion pose. Seen from the front: {POSE} Image 1 is the approved full-body photograph of this woman: it is exactly
how she looks. KEEP HER EXACTLY, every proportion: {BUILD}, her {skin tone}, her {HAIR}, her plain white bra with thin
straps and her white thong; no jewellery. Do not slim her, do not make her bust or her hips smaller, do not make her
skin paler. Her face is the face of image 2, the same woman close up: {FACE}. A real studio photograph on the same plain
white background, soft even light, real skin texture, sharp focus. {TAIL}
```

- Hand on hip: "her weight on one leg, her right hand resting lightly on her hip, her other arm hanging loosely, a soft
  closed-lip smile, her head facing the camera and her eyes on the camera."
- Looking aside: "her weight on one leg, her arms hanging loosely, her head turned a little to one side and her eyes
  looking off to that side."
- Hands at her thighs (extra 19): "her feet a little apart, her arms loose with the hands resting lightly against the
  front of her thighs, a calm relaxed face, her eyes on the camera."

Then step 4 on each.

### Step 7 — profiles

- **If a real profile picture of her exists, re-take it; do not invent the profile from the front.** Invented profiles
  were rejected for Aria and Elena ("side profiles look bad").

```
The result is a SIDE PROFILE, never a front view: only one eye is visible. Image 1 is a profile photograph of a woman,
facing the {left} edge of the picture. It is exactly how she looks from the side: KEEP her profile line (forehead, nose,
lips, chin, jaw), her eye, the strict side-on angle and the close-up framing from the top of her head to her
collarbones. Re-take it as a real, high-quality photograph on a plain light background: real skin with pores, real hair
in separate strands, the eye in sharp focus. Image 2 is the same woman from the front: match her to it, the same skin,
the same eye make-up with long lashes, the same soft blush and lip colour, the same {HAIR}. {Her hair falls straight
down beside her face and covers her ear. | Her hair is tucked behind her ear, so the ear shows.} Bare shoulders with one
thin plain white strap over each and no other clothing; no jewellery at all. Her lips are closed and relaxed. {TAIL}
```

- No profile exists (Katzu): generate it from the locked face and describe the line: "Her profile follows her front
  face: a soft forehead, a small straight nose with a rounded tip, full lips, a soft short chin and a rounded cheek."
  Two takes per side.
- The second side may be the first one mirrored, or its own re-take; offer both.

### Step 8 and 9 — face angles and expressions

All from the locked face as image 1 (image 2 = a sheet of her from other angles, "only to keep her consistent"):

```
Image 1 is the approved portrait of this woman. Make the same portrait again and keep everything that is not named
below: the same person, the same face, the same eye make-up with long lashes, the same blush and lips, the same real
skin, the same {HAIR}, the same close-up framing from the top of her head to her collarbones, the same soft light and
plain light background. Image 2 shows the same woman from other angles; use it only to keep her consistent. Bare
shoulders with one thin plain white strap over each and no other clothing; no jewellery at all. {CHANGE} {MILD} An
unretouched photograph of a real person with real skin texture, the eyes in sharp focus. {TAIL}
```

`{MILD}` (expressions only) = "The change is natural and mild, only a small step away from her relaxed neutral face;
nothing exaggerated, no pout, no raised eyebrows, no wide eyes."

| Slot | `{CHANGE}` that worked |
|---|---|
| 04 from above | Change the angle only: the camera is raised well above her eye level and points down at her, so we see more of the top of her head and her forehead; her head is upright, NOT tilted to either side, and she looks up into the camera; calm neutral face, lips closed. |
| 05 from below | Change the angle only: a low camera angle. The camera is well below her face, at the height of her chest, pointing up at her; her chin is raised. We see the underside of her chin and jaw and a little of her nostrils … Her head is NOT tilted to either side; she looks down into the camera; calm neutral face, lips closed. |
| 14 soft smile | Change one thing: a soft closed-lip smile, the corners of her mouth lifting slightly, her eyes relaxed and on the camera. |
| 15 / 16 eyes left / right | Change one thing: her head stays still and faces the camera, but she is NOT looking at the camera: her eyes glance sideways toward the {left} edge of the picture, the irises sitting in the {left}-hand corners of both eyes. Relaxed mouth, lips closed. |
| 17 eyes down | Change one thing: her head stays upright and level and still faces the camera, the chin NOT lowered; only her eyes look down toward the bottom edge of the picture, her upper eyelids lowered so that we see her lashes. Her brows stay smooth and relaxed exactly as in image 1, no frown, no tension between the brows; a calm, soft, peaceful face, lips closed and relaxed. |
| 18 looking up and away | Change one thing: her eyes look up and to one side, away from the camera, as if thinking; her head stays facing the camera; lips closed, relaxed. |
| extra: three-quarter | Change the angle only: a three-quarter view, her head and shoulders turned about 45 degrees toward the {left} edge of the picture; her eyes come back to look into the camera; calm neutral face, lips closed. |

"Left" and "right" always mean the **edge of the picture**. For a missing eye direction the owner twice chose the kept
opposite picture mirrored over a new generation.

### Step 10 — tattoos (Anna)

- In every picture that shows the limb, name the designs **from the top down, in their places**, name the arm, and say
  what is not there. The script on her inner arm leaked onto the outer arm until the wording said: "There is no
  lettering, word or script anywhere on the outer arm. Her right arm has no tattoos." Add "only the part of the sleeve
  that is in frame shows" and "the sleeve is on the same arm as in image 1".
- Give the tattoo photos as their own references (a whole-sleeve picture plus close photos), after the face and body.
- Then make the **tattoo pieces**: the limb alone on white, one per side. "A clean tattoo reference photograph for a
  character sheet. The only subject is one woman's LEFT arm, close up … The black-and-grey line-work tattoo is crisp and
  fully legible and is copied exactly from the reference images: the same designs in the same places, nothing added,
  nothing left out … The arm hangs straight down, relaxed, and is seen from her left side, so the OUTER side of the arm
  faces the camera, from the top of the shoulder to the fingertips …" (`history/rounds/anna_round3.py`). The owner's
  verdict: "tattoo references look great".
- A tattooed character gets no mirrored pieces.

### Step 11 — exact edits (when "the picture must stay EXACTLY the same")

For "remove the top and the necklace, add thin white straps" on finished face pictures (Elena):

1. Seedream edits the picture: "Edit this photograph and change as little as possible. Do not move, resize, crop,
   reframe or redraw anything … Make only these changes below her chin: remove the necklace … remove the black top
   completely … add one thin plain white strap over each shoulder … No other clothing appears: no cups, no fabric …"
2. `inpaint.composite(orig, edit, out, yline)` sets **only the changed region below the chin line** into the original.
   Above the line every pixel is the original's (`inpaint.untouched` should print 1.000).
3. For a change inside the face (eyes, a smile), `inpaint.composite_oval` takes a soft oval from the edit instead.

Never write "white bra" for a close-up: the model adds cups. Say "thin white straps". Pictures with a tilted head did
not survive this method (the edit moved); make those again from the exact front instead.

### Step 12 — package

- `<Name>-reference-set-<date>/NN_<group>_<slot>.png`, numbered as in section 1; extras from 19.
- `<Name>-clean-numbered/`: the same pictures as `NN.png` and **one sheet with nothing on it but a number in each
  corner** (`history/packaging/make.py`). Daniel: "I NEED CLEAN PICS numbered no text".
- One page with every character, by character and by slot (`history/one-page/`).
- Renaming scripts check by hash that no picture is lost (`unify.py`, `reorder18.py`).

## 6. What did not work

| Tried | What happened | Do instead |
|---|---|---|
| Describing the body in words, with or without measurements (Aria rounds 5 to 7) | the bust comes out smaller and the figure slimmer, on every model | re-take a picture of the body (step 2) |
| "Edit the body": the body cut-out as image 1, ask the model to add a head, underwear and a studio | the body was not kept | the fill-in on the real picture with the face covered (2b) |
| A bust-up straight from face pictures, before the face was locked | "doesn't look good", face off | lock the face first, alone |
| The body from real phone photos of the model (Elena round 3) | a body the owner rejected; the character's body was her saved sheet's | ask which body is hers before generating |
| Inventing profiles from the front face | "side profiles look bad" (Aria, Elena) | re-take a real profile picture (step 7) |
| Changing pose, clothes and look in one call | proportions drift: Isa lost bust and hips | one change per call |
| Covering only the inner face on another person's body | the donor's face outline stays | cover the whole head (2c) |
| Trusting the face in a full-body picture | too small to match | redraw at full size and set back (step 4) |
| "A plain white bra" on a face close-up | cups and fabric appear | "thin white straps", then the exact edit (step 11) |
| The exact edit on tilted-head pictures | the edit moved, the composite showed it | regenerate the angles from the exact front |
| "Her eyes look to the right" | eyes stayed on the camera | say where the irises sit |
| "Chin lowered, eyes down" | the head drops and the brow frowns | head level, lids lowered, brows relaxed |
| A profile or a low angle asked for in the middle of the prompt | came back as a front view / not from below | put the hard constraint first, in capitals |
| "A bust-up" / "a half body" by name | bust-up came out as a half body; or the head filled the frame | say where the picture ends; give the head's share of the height |
| A short character with no height cue (Aria) | long legs, tall | "about 150 cm, only about six heads tall … clear empty space above her head" |
| Borrowed body, tone not stated first | the donor's tan stays | open the prompt with the skin tone |
| Tattoo wording that lists everything once | the inner-arm script appears on the outer arm | separate wording per side; say what is absent |
| Frown and surprise as expressions | dropped by the owner | small steps from neutral only |
| Six more smile variations (Elena round 10) | all dropped; he liked the first | one or two takes of an expression are enough |
| GPT Image 2.6, Nano Banana (body work), Wan 2.7, Qwen 3.0 Pro | blocked, or ignored the framing, or shifted the picture | Seedream 5.5 edit |
| Review-page previews numbered by run order | wrong pictures under a character | permanent numbers + a content check |

## 7. How each character was made

| Character | Face | Body | Notes | Spent |
|---|---|---|---|---|
| Anna Lush | two benchmark pictures Daniel made | her saved body figures (cut from her sheets), re-taken with the benchmark face | tattoo sleeve on the left arm, five tattoo pieces; first set, done without steps 4 and 11 | $2.14, 46 jobs |
| Aria | a blend of her sheets, then one-change iterations | route 2b: her real photo with the face covered | short build stated in every body prompt; the longest search (129 jobs) because the body was first described in words; side views given a slimmer waist at the end | $5.87 |
| Katzu | her saved face, made younger, paler, more real | route 2c: Aria's kept pictures with the whole head redrawn | profiles generated from the front; sides slimmed, then given a rounder bottom | $1.96, 47 jobs |
| Elena (Valentine shares her) | saved face + a real phone photo for realism | route 2a: her saved three-figure sheet, then a realism pass, then a neutral pose | steps 4 and 11 were invented here; right side and eyes-left are mirrors | $4.15, 102 jobs |
| Isa (Ember) | "studio look" from her sheets, eyes fixed in one change | route 2a: her default body's single figures, pose kept | left side is the right side mirrored | $3.12, 75 jobs |

About one generated picture in four was kept. Estimate for a new character with this playbook: 40 to 60 jobs, $2 to $3
(18 slots at about two takes, plus the face redraws of step 4).

Known loose ends in the 2026-11-10 sets: Elena's full-body pictures still show her necklace; Katzu's front and back are
Aria's fuller build while her sides are slimmer; Anna's and Aria's early PDFs and zips carry older numbering.

## 8. The kit (`scripts/references/`)

| File | What it does |
|---|---|
| `atlas.py` | `upload` (cached by hash), `quote` (free), `submit` (paid; ledger first; budget check; no retry), `wait` (downloads outputs as `<slot>.png`), `spent` |
| `inpaint.py` | `facebox`, `chin`, `drift`, `composite` (changed region below a line), `composite_oval`, `untouched` |
| `facebox.swift`, `chin.swift`, `lift.swift` | macOS Vision helpers: face rectangle, chin line, subject cut-out on white. Build once: `swiftc -O facebox.swift -o facebox` (same for the others) |
| `kit.py`, `import-kit.mts` | the three templates the app shows since 2026-11-13 (TP1; see the top of this page): `kit.py` puts them together from her no-background pictures, `import-kit.mts` uploads them unchanged and records them |
| `compose.py` | the eight 16:9 template sheets the app showed from 2026-11-11 to 2026-11-13 — a record, no longer the app's templates |
| `history/rounds/` | the 47 round scripts as they ran; each opens with what the owner said and what the round tried |
| `history/ledger-2026-11-10.json` | all 453 entries (399 paid jobs, 54 local composites and mirrors): prompt, references (local file names), size, price, status, `final` (its name in the set) or `dropped` |
| `history/review-sheet/`, `history/packaging/`, `history/one-page/` | the review page with Keep buttons, the numbering and sheet scripts, the all-characters page |

To run: copy `atlas.py`, `inpaint.py`, the three Swift helpers (built) and the round script nearest to your case into
a working folder outside git, change its paths and the character's words, and run it there with the key in the
environment: `set -a; source .env.fable; set +a; DRY_RUN=1 python3 <round script>` quotes without sending. The ledger,
the upload cache and the outputs are written beside the scripts (or into `REF_WORKDIR`). The round scripts in
`history/rounds/` carry the first program's absolute paths and are a record, not a tool.
