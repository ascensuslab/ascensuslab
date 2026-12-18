# Carousel template: 2×2 grid at 4K (Bartolic's pick, 2026-12-02)

Picked in the "Test carousel swaps" thread (test 4, page https://claude.ai/artifact/85QUh2cPZ2XD2e9NUSX8Wz).
Carousel positions to keep: now · big · moment · pro (unchanged, src/lib/carousel/prompts.ts) + this grid.
Drop: angle · spot (prop was "fine, not an angle"; not picked).

Based on Bartolic's "Grok Char Lora Carousels.txt" (GRID VARIATION MODE + shot-size rules), adapted to Nano Banana 2 edit-developer.
One Gemini 3.8 Flash reading per source (temperature 0.4, 1536px, strict JSON, 4 shots), then ONE grid per take:
4k, aspect 3:4, refs [source, face, character's Bust-up (slot 06; NG1 2026-12-15 — before it her "Bust, clothes grey" extra)]. Each grid is cut into its 4 panels by a plain crop.

## Reader prompt

```
You plan a 4-photo Instagram carousel from ONE photo of a woman. The four photos are one 2x2 grid that an image model will generate in one go, as a real photo set from the same shoot: the same woman, same outfit, hair and makeup, same location and light — but in each photo she has moved to a different spot in this place and is doing something different, and the camera stands somewhere clearly different.

Write 4 shots. Each shot is 1–2 sentences: where she is in the location, what she does (natural, playful, sometimes a bit comedic, sometimes sexy and attractive, always flattering), her pose and expression, and where the camera is (side, height, pitch) and the shot size.

The four shots must differ strongly in: her spot in the location, action, pose, expression, head direction, camera position, camera height, camera side, and shot size. The difference must be obvious even as small thumbnails.

Shot sizes (hard rule): not all the same. At least two shots clearly tighter than three-quarter body; at least one genuine close shot (close-up, head-and-shoulders or chest-up); at least one in between (waist-up, thigh-up or three-quarter); at most one full-body; no wide shot where she becomes small. One shot may keep the photo's own framing as an anchor.

Place: use anything this kind of place has, even if just off-frame in the photo (the sea and sand at a beach, wine, food and the table at a restaurant, the tub, towel and hair dryer in a bathroom, the bed in a bedroom). No other people. No view that needs a side of her or of the place the photo gives no hint of (no back view of a room only seen from the front). Same outfit; only an action that naturally needs it may make her hair or skin wet.

Also describe the photo. Answer as JSON only, following the schema.
```

## Grid prompt

```
One image made of a 2x2 grid of four separate photos from the same photoshoot, four equal 3:4 panels, no borders, gaps, frames or text between or on them. All four show the same woman as in image 1, wearing the same outfit, with the same hair and makeup, in the same location and the same light and color grading as image 1; in each panel she is somewhere else in that location doing something else, shot from a clearly different camera position. Image roles: image 1 is the photoshoot's reference: take the woman, her outfit, the location and every object in it, the light and the color grading from image 1. Image 2 is strictly her face identity reference, showing her face from several angles and expressions: use it only to make her face match that identity in every panel, and completely ignore its backgrounds, clothing, poses, lighting, framing and grid layout. Image 3 is strictly a body reference of the same woman: use it only for her body shape and bust size; its clothes, background, pose, lighting and framing never appear in the output. Keep her face identity and her body proportions exactly the same in all four panels — breast size, waist, hip width and butt size must match images 1 and 3 and must not be reduced or reshaped. Each panel must look like a real, unedited phone photo: no other people, no text.

Image 1: {shot}, {place}, {framing}. Keep these details from image 1 in every panel: {keep…}.

Top-left panel: {shot 1}
Top-right panel: {shot 2}
Bottom-left panel: {shot 3}
Bottom-right panel: {shot 4}
```

## Reader request (OpenRouter chat completions)

- model `google/gemini-3.8-flash`, temperature 0.4, `usage: {include: true}`
- messages: one user message = [text: the reader prompt above, image_url: the source as a JPEG data URL, long side 1536 px]
- response_format: `{type: "json_schema", json_schema: {name: "grid_reading", strict: true, schema: SCHEMA}}`

```js
const SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["shot", "place", "framing", "keep", "shots"],
  properties: {
    shot: { type: "string", description: "e.g. mirror selfie, photo taken by someone else" },
    place: { type: "string", description: "the kind of place, e.g. 'beach at sunset', 'restaurant table'" },
    framing: { type: "string", description: "the photo's crop and camera height" },
    keep: { type: "array", items: { type: "string" }, description: "outfit pieces, jewellery and the main things of the place that must stay" },
    shots: { type: "array", items: { type: "string" }, minItems: 4, maxItems: 4 },
  },
};
```

Fill-ins: `{shot}` `{place}` `{framing}` = the reading's fields; `{keep…}` = `keep.join("; ")`; `{shot 1..4}` = `shots[0..3]`
in order (top-left, top-right, bottom-left, bottom-right), joined with "\n".

## Image request (Atlas, POST /api/v1/model/generateImage)

```json
{ "model": "google/nano-banana-2/edit-developer", "prompt": "<grid prompt>",
  "images": ["<source>", "<face ref>", "<bust ref: the character's Bust-up, slot 06 (NG1)>"],
  "resolution": "4k", "aspect_ratio": "3:4", "seed": -1, "top_p": 0.95, "temperature": 1,
  "thinking_level": "default", "enable_sync_mode": false, "enable_web_search": false, "enable_base64_output": false }
```

Price: $0.056 per 4k grid (Atlas prediction `price`) = ~1.4¢ per slide. Output 3584×4800.

## Crop rule

Plain crop, nothing else (no resize, no re-encode beyond saving): panel width = floor(W/2), height = floor(H/2);
panel 1 = (x 0, y 0), panel 2 = (x W/2, y 0), panel 3 = (x 0, y H/2), panel 4 = (x W/2, y H/2).
At 3584×4800 each slide is 1792×2400, slide order = panel order.

Note: Bartolic's rule — Nano Banana 2 edit-developer only at 2k or 4k (the engine's current 1k default breaks it).
