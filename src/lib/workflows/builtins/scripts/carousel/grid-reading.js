// Carousel · Nano Banana — script step `gridReading` ("The grid's pictures and reading", CB4 2026-12-02): her picture →
// the ONE "Read for the grid" request — the owner's grid reader prompt, then the picture (long side 1536, JPEG) — and its
// strict response format ("grid_reading"); and the grid's pictures in the template's order: [her picture, her face, her
// "Bust, clothes grey" extra] (the `gridRefs` step's extras, matched by that label). No face or no bust → refused here,
// before anything is paid (the grid's steps skip with these words; the other slides go on). The texts are
// src/lib/carousel/grid.ts's (GRID_READER, GRID_SCHEMA — from docs/carousel/C-grid-2x2.md), copied verbatim (the
// builtins golden pins them). Bundled into ../../scripts.generated.ts by `npm run workflows:scripts`.
// CB5b (2026-12-02, the Carousel templates — src/lib/carousel/templates.ts): `templates.grid` (optional; absent = his
// texts, as before) — its `ask` read in place of the reader prompt, its `prompt` handed on as the output `template` for
// the grid prompt's step (null = his); each checked here (a text, at most TEMPLATE_LIMITS.text characters).
export default (inputs) => {
  // the owner's grid reader prompt (C-grid-2x2.md "Reader prompt"), verbatim
  const READER = "You plan a 4-photo Instagram carousel from ONE photo of a woman. The four photos are one 2x2 grid that an image model will generate in one go, as a real photo set from the same shoot: the same woman, same outfit, hair and makeup, same location and light — but in each photo she has moved to a different spot in this place and is doing something different, and the camera stands somewhere clearly different.\n\nWrite 4 shots. Each shot is 1–2 sentences: where she is in the location, what she does (natural, playful, sometimes a bit comedic, sometimes sexy and attractive, always flattering), her pose and expression, and where the camera is (side, height, pitch) and the shot size.\n\nThe four shots must differ strongly in: her spot in the location, action, pose, expression, head direction, camera position, camera height, camera side, and shot size. The difference must be obvious even as small thumbnails.\n\nShot sizes (hard rule): not all the same. At least two shots clearly tighter than three-quarter body; at least one genuine close shot (close-up, head-and-shoulders or chest-up); at least one in between (waist-up, thigh-up or three-quarter); at most one full-body; no wide shot where she becomes small. One shot may keep the photo's own framing as an anchor.\n\nPlace: use anything this kind of place has, even if just off-frame in the photo (the sea and sand at a beach, wine, food and the table at a restaurant, the tub, towel and hair dryer in a bathroom, the bed in a bedroom). No other people. No view that needs a side of her or of the place the photo gives no hint of (no back view of a room only seen from the front). Same outfit; only an action that naturally needs it may make her hair or skin wet.\n\nAlso describe the photo. Answer as JSON only, following the schema.";
  const SCHEMA_NAME = "grid_reading";
  const SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["shot", "place", "framing", "keep", "shots"],
    properties: {
      shot: { type: "string", description: "e.g. mirror selfie, photo taken by someone else" },
      place: { type: "string", description: "the kind of place, e.g. 'beach at sunset', 'restaurant table'" },
      framing: { type: "string", description: "the photo's crop and camera height" },
      keep: { type: "array", items: { type: "string" }, description: "outfit pieces, jewellery and the main things of the place that must stay" },
      shots: { type: "array", items: { type: "string" }, minItems: 4, maxItems: 4 },
    },
  };
  const READ_EDGE = 1536; // the picture's long side as the reader gets it
  const BUST_LABEL = "Bust, clothes grey"; // lib/characterSwap/herBody.ts SWAP_BUST_LABEL
  // CB5b: the templates' sizes (src/lib/carousel/templates.ts), verbatim
  const TEMPLATE_LIMITS = { text: 8000, name: 40, line: 200, own: 12, input: 120000 };

  const str = (v) => (typeof v === "string" ? v.trim() : "");
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  /** the Grid's texts of the run's templates (templates.ts checkTemplatesInput's grid part) */
  const gridText = (x, what) => {
    if (x === undefined || x === null) return null;
    if (typeof x !== "string" || !x.trim()) throw new Error(`${what} is empty.`);
    if (x.length > TEMPLATE_LIMITS.text) throw new Error(`${what} is ${x.length} characters; at most ${TEMPLATE_LIMITS.text}.`);
    return x;
  };
  const G = isObj(inputs.templates) && isObj(inputs.templates.grid) ? inputs.templates.grid : {};
  const ask = gridText(G.ask, "The Grid's “What Gemini is asked”") ?? READER;
  const template = gridText(G.prompt, "The Grid's prompt");
  const photo = str(inputs.photo);
  if (!photo) throw new Error("The step needs `photo`: the picture to read.");
  if (/\.(mp4|webm)(\?|$)/i.test(photo)) throw new Error("The photo must be a picture, not a video.");
  const face = str(inputs.face);
  if (!face) throw new Error("The grid needs her face picture.");
  const extras = Array.isArray(inputs.extras) ? inputs.extras : [];
  const bust = extras.find((x) => x && typeof x === "object" && str(x.label).toLowerCase() === BUST_LABEL.toLowerCase() && str(x.url));
  if (!bust) throw new Error(`The grid needs her “${BUST_LABEL}” picture: add it to her extras on her page.`);
  return {
    text: ask,
    parts: [{ text: ask }, { file: photo, kind: "image", image: { edge: READ_EDGE } }],
    response_format: { type: "json_schema", json_schema: { name: SCHEMA_NAME, strict: true, schema: SCHEMA } },
    images: [photo, face, str(bust.url)],
    // CB5b: the grid prompt to fill (null = his)
    template,
  };
};
