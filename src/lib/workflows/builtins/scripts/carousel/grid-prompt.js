// Carousel · Nano Banana — script step `gridPlan` ("Write the grid's prompt", CB4 2026-12-02): the reader's answer → the
// grid prompt (the owner's fixed paragraph, a blank line, "Image 1: {shot}, {place}, {framing}. Keep these details from
// image 1 in every panel: {keep…}." — keep joined with "; ", a field's own closing dot dropped before the template's, no
// keep → that sentence left out —, a blank line, the four panels' lines: top-left, top-right, bottom-left, bottom-right)
// and one item per grid counted (1–3), each the same prompt and pictures (its own seed -1 at the call), the reading's cost
// on grid 1 alone. A port of src/lib/carousel/grid.ts checkGridReading + gridPrompt; the paragraph and the panels' words
// copied verbatim (the builtins golden pins them). Bundled into ../../scripts.generated.ts by `npm run workflows:scripts`.
// CB5b (2026-12-02, the Carousel templates — src/lib/carousel/templates.ts): `template` (the pictures step's: the
// account's grid prompt; null = his, the prompt as before, byte for byte) filled with the reading (a port of fillSlots +
// gridSlots: {shot} {place} {framing} {keep} {shot 1}…{shot 4}; a part in [ ] goes when a slot in it has nothing).
export default (inputs) => {
  // the grid prompt's fixed paragraph (C-grid-2x2.md "Grid prompt"), verbatim
  const BASE = "One image made of a 2x2 grid of four separate photos from the same photoshoot, four equal 3:4 panels, no borders, gaps, frames or text between or on them. All four show the same woman as in image 1, wearing the same outfit, with the same hair and makeup, in the same location and the same light and color grading as image 1; in each panel she is somewhere else in that location doing something else, shot from a clearly different camera position. Image roles: image 1 is the photoshoot's reference: take the woman, her outfit, the location and every object in it, the light and the color grading from image 1. Image 2 is strictly her face identity reference, showing her face from several angles and expressions: use it only to make her face match that identity in every panel, and completely ignore its backgrounds, clothing, poses, lighting, framing and grid layout. Image 3 is strictly a body reference of the same woman: use it only for her body shape and bust size; its grey clothes, background, pose, lighting and framing never appear in the output. Keep her face identity and her body proportions exactly the same in all four panels — breast size, waist, hip width and butt size must match images 1 and 3 and must not be reduced or reshaped. Each panel must look like a real, unedited phone photo: no other people, no text.";
  const PANELS = ["Top-left", "Top-right", "Bottom-left", "Bottom-right"];
  const GRID_MAX = 3;
  // CB5b: the slots a picture prompt may hold (src/lib/carousel/templates.ts), verbatim
  const SLOT_NAMES = "shot [1-4]|shot|framing|holding|keep|face|pose|place";

  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  /** grid.ts checkGridReading */
  const check = (v) => {
    if (!isObj(v)) return { error: "the answer is not a JSON object" };
    for (const k of ["shot", "place", "framing"]) if (typeof v[k] !== "string") return { error: `${k} is not a string` };
    if (!Array.isArray(v.keep) || !v.keep.every((x) => typeof x === "string")) return { error: "keep is not a list of strings" };
    const shots = Array.isArray(v.shots) ? v.shots.filter((x) => typeof x === "string" && !!x.trim()) : [];
    if (shots.length !== 4) return { error: `the reader gave ${shots.length} shots, not 4` };
    return { reading: { shot: v.shot, place: v.place, framing: v.framing, keep: [...v.keep], shots } };
  };
  const rstripDots = (s) => s.trim().replace(/\.+$/, "");
  /** grid.ts gridPrompt */
  const gridPrompt = (r) => {
    const keep = r.keep.map((k) => k.trim()).filter(Boolean);
    const image1 = `Image 1: ${r.shot.trim()}, ${r.place.trim()}, ${rstripDots(r.framing)}.` + (keep.length ? ` Keep these details from image 1 in every panel: ${rstripDots(keep.join("; "))}.` : "");
    const panels = PANELS.map((p, i) => `${p} panel: ${r.shots[i].trim()}`).join("\n");
    return `${BASE}\n\n${image1}\n\n${panels}`;
  };

  /** templates.ts fillSlots (as plan.js's) */
  const fillSlots = (text, slots) => {
    const SLOT_RE = new RegExp(`\\{(${SLOT_NAMES})\\}`, "g");
    const PART_RE = new RegExp(`\\[([^[\\]]*)\\]|\\{(${SLOT_NAMES})\\}`, "g");
    const has = (k) => Object.prototype.hasOwnProperty.call(slots, k);
    const one = (k) => (has(k) ? (slots[k] ?? "") : `{${k}}`);
    return text.replace(PART_RE, (m, inner, slot) => {
      if (slot !== undefined) return one(slot);
      const names = [...(inner ?? "").matchAll(SLOT_RE)].map((x) => x[1]);
      if (!names.length) return m;
      if (names.some((k) => has(k) && slots[k] === null)) return "";
      return (inner ?? "").replace(SLOT_RE, (_x, k) => one(k));
    });
  };
  /** templates.ts gridSlots: gridPrompt's values (keep null = none) */
  const gridSlots = (r) => {
    const keep = r.keep.map((k) => k.trim()).filter(Boolean);
    return {
      shot: r.shot.trim(), place: r.place.trim(), framing: rstripDots(r.framing), keep: keep.length ? rstripDots(keep.join("; ")) : null,
      "shot 1": r.shots[0].trim(), "shot 2": r.shots[1].trim(), "shot 3": r.shots[2].trim(), "shot 4": r.shots[3].trim(),
    };
  };

  const read = check(inputs.answer);
  if (read.error) throw new Error(`Couldn't read the picture for the grid: the reading came back in the wrong shape (${read.error})`);
  const images = Array.isArray(inputs.images) ? inputs.images.filter((u) => typeof u === "string" && u) : [];
  if (images.length !== 3) throw new Error("The step needs `images`: her picture, her face and her bust picture.");
  const n = typeof inputs.grid === "number" && Number.isFinite(inputs.grid) ? Math.max(0, Math.min(GRID_MAX, Math.floor(inputs.grid))) : 0;
  const template = typeof inputs.template === "string" && inputs.template.trim() ? inputs.template : null;
  const prompt = template ? fillSlots(template, gridSlots(read.reading)) : gridPrompt(read.reading);
  const spent = typeof inputs.usd === "number" && Number.isFinite(inputs.usd) && inputs.usd > 0 ? inputs.usd : null;
  return {
    grids: Array.from({ length: n }, (_, i) => ({ n: i + 1, prompt, images: [...images], analysisUsd: i === 0 ? spent : null })),
    prompt,
    reading: read.reading,
  };
};
