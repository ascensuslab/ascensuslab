// Carousel · Nano Banana — script step `plan` ("Plan the slides"): the reader's answer → one edit per planned slide,
// in order: its prompt (the fixed base — the face reference's when her face shows, full or partial, else the hidden
// one — then this photo's facts and the slide's own pose sentence: `now` 1 / 2 = the two panels, any other style its
// n-th pose), its pictures (the photo, then the face reference only when the face shows), the reading's cost on slide 1
// alone. A slide the reader gave no pose for keeps `prompt: null` and says why (its edit is refused, the others go on).
// A port of src/lib/carousel/read.ts checkReading() and src/lib/carousel/prompts.ts poseSentence() +
// buildSlidePrompt(); the two bases are copied verbatim (the builtins golden pins them). Bundled into
// ../../scripts.generated.ts by `npm run workflows:scripts`.
// CB5b (2026-12-02, the Carousel templates — src/lib/carousel/templates.ts): `templates` (the reading step's, checked
// there; null = the code's texts, every prompt as before, byte for byte) — a position with its own picture prompt (her
// face shows → `prompt`, hidden → `promptNoFace`) has it filled with this photo's facts and the slide's sentence (a port
// of fillSlots + poseSlots: a part in [ ] goes when a slot in it has nothing); an account's own position is a pose style.
export default (inputs) => {
  // §2 — face visible: image 1 = the photo, image 2 = the face reference (carousel_prompts.py SINGLE_FACE), verbatim
  const BASE_FACE = "A single photo from the same photoshoot as image 1. Image roles: image 1 is the base photo being edited — reproduce image 1's exact scene, location, outfit, lighting and color grading. Image 2 is strictly a face identity reference, showing her face from several angles and expressions: use it only to make the person's face match that identity, and completely ignore its backgrounds, clothing, poses, lighting, framing and grid layout. Nothing from image 2 other than the face identity may appear in the output. Keep her body exactly as it is in image 1: her body shape and proportions — breast size, waist, hip width and butt size — must match image 1 exactly and must not be reduced or reshaped; take no body proportions from image 2, only the face. Only the body proportions stay fixed — the pose, arms, hands and head angle change as described for this photo below. Show the person from image 1 with her face exactly matching the identity in image 2, a natural, candid variation as if taken moments before or after image 1. Same background and color grading as image 1, no borders, no text.";
  // §2b — face hidden: the photo only (carousel_prompts.py SINGLE_HIDDEN), verbatim
  const BASE_HIDDEN = "A single photo from the same photoshoot as image 1. Image roles: image 1 is the base photo being edited — reproduce image 1's exact scene, location, outfit, lighting and color grading. Keep her body exactly as it is in image 1: her body shape and proportions — breast size, waist, hip width and butt size — must match image 1 exactly and must not be reduced or reshaped. Only the body proportions stay fixed — the pose, arms, hands and head angle change as described for this photo below. Show the person from image 1, a natural, candid variation as if taken moments before or after image 1. Same background and color grading as image 1, no borders, no text.";
  // §2c (SC1) — a scene style: the same shoot from another camera position, with / without the face reference, verbatim
  const BASE_SCENE_FACE = "A new photo from the same photoshoot as image 1: the same woman in the same location, wearing the same outfit, with the same hair and makeup, in the same light and color grading, taken a little later from a different camera position. Image roles: image 1 is the photoshoot's reference: take the location and every object in it, the outfit, the light and the color grading from image 1, but not its camera angle, her place in the room or her pose. Image 2 is strictly a face identity reference, showing her face from several angles and expressions: use it only to make her face match that identity wherever it shows, and completely ignore its backgrounds, clothing, poses, lighting, framing and grid layout. Nothing from image 2 other than the face identity may appear in the output. Keep her body exactly as it is in image 1: her body shape and proportions — breast size, waist, hip width and butt size — must match image 1 exactly and must not be reduced or reshaped; take no body proportions from image 2, only the face. The camera position, her place in the location and her pose change as described below. It must look like a real, unedited photo from the same shoot: no other people, no new location, no borders, no text.";
  const BASE_SCENE = "A new photo from the same photoshoot as image 1: the same woman in the same location, wearing the same outfit, with the same hair and makeup, in the same light and color grading, taken a little later from a different camera position. Image roles: image 1 is the photoshoot's reference: take the location and every object in it, the outfit, the light and the color grading from image 1, but not its camera angle, her place in the room or her pose. Keep her body exactly as it is in image 1: her body shape and proportions — breast size, waist, hip width and butt size — must match image 1 exactly and must not be reduced or reshaped. The camera position, her place in the location and her pose change as described below. It must look like a real, unedited photo from the same shoot: no other people, no new location, no borders, no text.";
  const SCENE_STYLES = ["angle", "spot", "prop"];
  const FACE_VISIBLE = ["full", "partial", "hidden"];
  // CB5b: the slots a picture prompt may hold (src/lib/carousel/templates.ts), verbatim
  const SLOT_NAMES = "shot [1-4]|shot|framing|holding|keep|face|pose|place";

  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const isStrList = (v) => Array.isArray(v) && v.every((x) => typeof x === "string");
  /** read.ts checkReading(): the reader's JSON → { analysis, poses }, or why it is the wrong shape */
  const checkReading = (data, styles) => {
    if (!isObj(data)) return { error: "the answer is not a JSON object" };
    if (!FACE_VISIBLE.includes(data.face_visible)) return { error: `face_visible is ${JSON.stringify(data.face_visible)}` };
    for (const k of ["shot", "face_notes", "holding", "framing"]) if (typeof data[k] !== "string") return { error: `${k} is not a string` };
    if (!isStrList(data.keep)) return { error: "keep is not a list of strings" };
    for (const k of ["left_panel", "right_panel"]) {
      if (data[k] !== undefined && data[k] !== null && typeof data[k] !== "string") return { error: `${k} is not a string` };
    }
    const poses = {};
    const uniq = [...new Set(styles)];
    if (uniq.length) {
      if (!isObj(data.poses)) return { error: "poses is missing" };
      for (const s of uniq) {
        const list = data.poses[s];
        if (!isStrList(list)) return { error: `poses.${s} is not a list of strings` };
        poses[s] = [...list];
      }
    }
    const txt = (v) => (typeof v === "string" ? v : "");
    const revealOf = (v) => (typeof v === "string" ? v : null);
    const analysis = {
      shot: data.shot,
      face_visible: data.face_visible,
      face_notes: data.face_notes,
      holding: data.holding,
      framing: data.framing,
      keep: [...data.keep],
      left_panel: txt(data.left_panel),
      right_panel: txt(data.right_panel),
      reveal_left: revealOf(data.reveal_left),
      reveal_right: revealOf(data.reveal_right),
    };
    return { analysis, poses };
  };
  /** this slide's pose sentence: `now` → left_panel (n 1) / right_panel (n 2); else poses[style][n-1]; null = none */
  const poseSentence = (a, poses, style, n) => {
    let s;
    if (style === "now") s = n === 1 ? a.left_panel : n === 2 ? a.right_panel : undefined;
    else s = Number.isInteger(n) && n >= 1 ? poses[style]?.[n - 1] : undefined;
    return typeof s === "string" && s.trim() ? s : null;
  };
  /** how many sentences the reader gave for a style (`now`: the two panels) — for the words of a missing one */
  const posesGiven = (a, poses, style) =>
    style === "now"
      ? [a.left_panel, a.right_panel].filter((s) => typeof s === "string" && s.trim()).length
      : (poses[style] ?? []).filter((s) => typeof s === "string" && s.trim()).length;
  const rstripDots = (s) => s.replace(/\.+$/, ""); // Python's str.rstrip(".")
  /** make_carousels.py slide_prompt: the base, a blank line, the §3 paragraph; useRef = the face reference goes along */
  const buildSlidePrompt = (a, sentence) => {
    const useRef = a.face_visible === "full" || a.face_visible === "partial";
    const s = [`This photo: ${a.shot ?? "photo"}, ${rstripDots(a.framing ?? "")}.`];
    const holding = (a.holding ?? "").trim();
    if (holding && !["nothing", "none"].includes(holding.toLowerCase())) s.push(`In image 1 she holds: ${rstripDots(holding)}; she keeps holding it the same way.`);
    const keep = (a.keep ?? []).filter((k) => typeof k === "string" && !!k);
    if (keep.length) s.push("Keep these details from image 1: " + keep.join("; ") + ".");
    const notes = rstripDots(a.face_notes ?? "");
    if (useRef) s.push(`Her face in image 1: ${notes}; show her face only as much as image 1 does.`);
    else s.push(`Her face is not visible in image 1 (${notes}) and stays hidden: she does not turn toward the camera and no face is shown or invented.`);
    s.push(`The change in this photo: ${rstripDots(sentence)}.`);
    return { prompt: (useRef ? BASE_FACE : BASE_HIDDEN) + "\n\n" + s.join(" "), useRef };
  };
  /** CB5b — templates.ts fillSlots: a [ ] part with a slot that has nothing (null) goes, else its brackets; each slot
   *  its value; a slot this kind has not stays as written; a [ ] without a slot is plain text */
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
  /** templates.ts poseSlots: buildSlidePrompt's values (null = nothing: she holds nothing, no keep details) */
  const poseSlots = (a, sentence) => {
    const holding = (a.holding ?? "").trim();
    const keep = (a.keep ?? []).filter((k) => typeof k === "string" && !!k);
    return {
      shot: a.shot ?? "photo",
      framing: rstripDots(a.framing ?? ""),
      holding: holding && !["nothing", "none"].includes(holding.toLowerCase()) ? rstripDots(holding) : null,
      keep: keep.length ? keep.join("; ") : null,
      face: rstripDots(a.face_notes ?? ""),
      pose: rstripDots(sentence),
    };
  };
  /** prompts.ts buildScenePrompt (SC1): §2c, a blank line, the photo's facts and the new photo */
  const buildScenePrompt = (a, sentence, hasFace) => {
    const s = [`Image 1: ${a.shot ?? "photo"}, ${rstripDots(a.framing ?? "")}.`];
    s.push("Keep her outfit, hair, jewellery and the location exactly as in image 1.");
    s.push(`The new photo: ${rstripDots(sentence)}.`);
    return { prompt: (hasFace ? BASE_SCENE_FACE : BASE_SCENE) + "\n\n" + s.join(" "), useRef: hasFace };
  };

  const styles = Array.isArray(inputs.styles) ? inputs.styles : [];
  const T = isObj(inputs.templates) ? inputs.templates : null;
  const read = checkReading(inputs.answer, styles);
  if (read.error) throw new Error(`Couldn't read the photo: the reading came back in the wrong shape (${read.error})`);
  const { analysis, poses } = read;
  const photo = typeof inputs.photo === "string" && inputs.photo.trim() ? inputs.photo.trim() : null;
  if (!photo) throw new Error("The step needs `photo`: the photo being edited.");
  const face = typeof inputs.face === "string" && inputs.face.trim() ? inputs.face.trim() : null;
  const useRef = analysis.face_visible === "full" || analysis.face_visible === "partial";
  const spent = typeof inputs.usd === "number" && Number.isFinite(inputs.usd) && inputs.usd > 0 ? inputs.usd : null;
  const slides = (Array.isArray(inputs.slides) ? inputs.slides : []).map((sl) => {
    const sentence = poseSentence(analysis, poses, sl.style, sl.n);
    if (sentence === null) {
      return { idx: sl.idx, style: sl.style, n: sl.n, sentence: null, prompt: null, images: null, analysisUsd: null, error: `The reader gave ${posesGiven(analysis, poses, sl.style)} poses for ${sl.style}` };
    }
    const scene = SCENE_STYLES.includes(sl.style);
    // CB5b: the position's own picture prompt (her face shows → prompt, hidden → promptNoFace), else the code's
    const own = scene ? null : (T?.poses?.[sl.style] ?? null);
    const text = own ? (useRef ? own.prompt : own.promptNoFace) : null;
    const { prompt } = scene ? buildScenePrompt(analysis, sentence, !!face) : text ? { prompt: fillSlots(text, poseSlots(analysis, sentence)) } : buildSlidePrompt(analysis, sentence);
    return {
      idx: sl.idx, style: sl.style, n: sl.n, sentence, prompt,
      // the face reference only when the face shows (the Carousel bar's rule); a scene slide always takes it (SC1)
      images: (useRef || scene) && face ? [photo, face] : [photo],
      // the reading's cost rides on the first slide's row only
      analysisUsd: sl.idx === 1 ? spent : null,
    };
  });
  return { slides, analysis, poses, useRef };
};
