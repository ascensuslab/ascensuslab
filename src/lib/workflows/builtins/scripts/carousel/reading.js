// Carousel · Nano Banana — script step `reading` ("Build the reading"): the plan → the ONE "Read the photo" request:
// the tested reading prompt (ANALYSE) + the pose instructions for the plan's pose styles, n per style (n = the largest
// count among them; a `now`-only plan reads with ANALYSE alone), then the photo (long side 1536, JPEG); the strict
// response format (the §1 fields + `poses` with exactly the chosen styles); the slides of the plan in order (`now` at
// most 2; idx 1-based). A port of src/lib/carousel/types.ts readPlan / countFor / planSlides / readCount and
// src/lib/carousel/prompts.ts mergedPrompt + analysisJsonSchema; ANALYSE and the styles' words are copied verbatim
// (the builtins golden pins them). Bundled into ../../scripts.generated.ts by `npm run workflows:scripts`.
// CB5b (2026-12-02, the Carousel templates — src/lib/carousel/templates.ts): `templates` (optional; absent = the code's
// texts, a reading as before, byte for byte) — Now's "What Gemini is asked" as the reading's start, a style's ask in
// place of its line, an account's own position (its key in the plan) read as a pose style; checked here (a port of
// checkTemplatesInput: the sizes, the keys, an own position's three texts) and handed on as the output `templates`.
export default (inputs) => {
  // the tested photo-reading prompt (carousel_prompts.py ANALYSE), verbatim
  const ANALYSE = `You prepare an AI image edit. The photo shows a young woman. An image model will turn it into a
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
in the frame. No new objects, no new people.`;
  // the styles Gemini writes (make_carousels.py GEMINI_STYLES — A/B tested 2026-10-04), verbatim
  const GEMINI_STYLES = {
    "big": "a clearly visible pose change — different arm and hand positions, head turn or tilt, body angle or weight shift (e.g. free hand runs through her hair, head turned to look out of frame, hip pushed out, arm across her body)",
    "moment": "what she naturally does a few seconds later — a candid action, not a pose (e.g. laughs and looks down, fixes a strand of hair, glances at her phone screen, turns her head toward a sound, adjusts her top's strap)",
    "pro": "the next pose a confident model would strike for Instagram in this exact spot — posed, flattering, deliberate (e.g. hand on hip with shoulders angled, chin slightly down eyes up, weight on one leg with knee bent)",
    // SC1 (2026-11-29): the scene styles — the same shoot, the camera and her place in it move
    "angle": "the same moment shot by a photographer from a clearly different camera position — e.g. from directly above, from a low angle, from the side, from behind, or much closer on her face or body; her pose adjusts naturally to the new view (say where the camera is, how close, and her pose)",
    "spot": "she moves to a different place in this same location and poses there — e.g. sits on the edge of the tub, lies back in it, kneels in it, stands beside it, leans on the wall or the counter; only furniture and surfaces that are in the photo or plainly belong to this room (say where she is, her pose, and where the camera is)",
    "prop": "she uses or plays with something that belongs in this scene — e.g. holds up a handful of bath foam, wraps a towel around her shoulders, sips from a glass, pulls a curtain aside, sits on the chair in the corner; only something that is in the photo or that this kind of place naturally has (say what she uses and how, her pose, and where the camera is)"
  };
  // SC1: the scene styles' rules (prompts.ts SCENE_RULES), verbatim
  const SCENE_RULES = "The scene styles below are different: it is the same photoshoot in the same location — the same room and its objects, the same outfit, hair, makeup and light — but the camera may move anywhere in the room and she may move within it, like the next shots of a real photo set. Never add other people, never change the location or her outfit. Each scene instruction is one or two sentences: where the camera is (angle and distance), where she is in the location, what she holds or uses, and her body, arms, hands and head.";
  const SCENE_STYLES = ["angle", "spot", "prop"];
  const SCHEMA_NAME = "carousel_reading";
  const READ_EDGE = 1536; // the photo's long side as the reader gets it
  const STYLES = ["now", "big", "moment", "pro", "angle", "spot", "prop"];
  const NOW_MAX = 2; // `now` = the reading's two small changes
  const PER_STYLE = { min: 1, max: 6 };
  const PLAN_WORDS = "Pick 1–7 different styles (now, big, moment, pro, angle, spot, prop) and 1–6 poses per style.";
  // CB5b: the templates' sizes and an own position's key (src/lib/carousel/templates.ts), verbatim
  const TEMPLATE_LIMITS = { text: 8000, name: 40, line: 200, own: 12, input: 120000 };
  const OWN_KEY = "^[a-z][a-z0-9]{0,23}$";

  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  /** CB5b — templates.ts checkTemplatesInput: null = none; throws the refusal in words */
  const checkTemplates = (v) => {
    if (v === undefined || v === null) return null;
    if (!isObj(v)) throw new Error("The carousel templates are not an object.");
    const size = JSON.stringify(v).length;
    if (size > TEMPLATE_LIMITS.input) throw new Error(`The carousel templates are ${size} characters together; at most ${TEMPLATE_LIMITS.input}.`);
    const text = (x, what) => {
      if (x === undefined || x === null) return undefined;
      if (typeof x !== "string" || !x.trim()) throw new Error(`${what} is empty.`);
      if (x.length > TEMPLATE_LIMITS.text) throw new Error(`${what} is ${x.length} characters; at most ${TEMPLATE_LIMITS.text}.`);
      return x;
    };
    const isOwn = (k) => new RegExp(OWN_KEY).test(k) && !STYLES.includes(k) && k !== "grid";
    const out = { v: 1 };
    const reading = text(v.reading, "Now's “What Gemini is asked”");
    if (reading !== undefined) out.reading = reading;
    if (v.poses !== undefined && v.poses !== null) {
      if (!isObj(v.poses)) throw new Error("The carousel templates' positions are not an object.");
      const poses = {};
      let own = 0;
      for (const [k, p] of Object.entries(v.poses)) {
        const mine = isOwn(k);
        if (!mine && !STYLES.includes(k)) throw new Error(`“${k}” is not a position the carousel can take (a plain lower-case word).`);
        if (mine && ++own > TEMPLATE_LIMITS.own) throw new Error(`At most ${TEMPLATE_LIMITS.own} positions of your own.`);
        if (!isObj(p)) throw new Error(`The position “${k}” is not an object.`);
        const o = {};
        if (p.name !== undefined && p.name !== null) {
          if (typeof p.name !== "string" || p.name.length > TEMPLATE_LIMITS.name) throw new Error(`The position “${k}”'s name is not a name of at most ${TEMPLATE_LIMITS.name} characters.`);
          o.name = p.name;
        }
        for (const f of ["ask", "prompt", "promptNoFace"]) {
          const t = text(p[f], `The position “${k}”'s ${f === "ask" ? "“What Gemini is asked”" : f === "prompt" ? "picture prompt" : "picture prompt with her face hidden"}`);
          if (t !== undefined) o[f] = t;
        }
        if (mine && (!o.ask || !o.prompt || !o.promptNoFace)) throw new Error(`The position “${k}” needs its three texts.`);
        poses[k] = o;
      }
      if (Object.keys(poses).length) out.poses = poses;
    }
    // the Grid's texts are its own steps' (grid-reading.js)
    return out.reading || out.poses ? out : null;
  };
  const T = checkTemplates(inputs.templates);
  /** the account's own positions in this run: they ride in the plan as styles */
  const OWN = Object.keys(T?.poses ?? {}).filter((k) => !STYLES.includes(k));
  const isStyle = (v) => typeof v === "string" && (STYLES.includes(v) || OWN.includes(v));
  const isPerStyle = (n) => typeof n === "number" && Number.isInteger(n) && n >= PER_STYLE.min && n <= PER_STYLE.max;
  /** readPlan(): styles 1–7 distinct known ones, perStyle 1–6, counts (optional) known styles → 1–6 */
  const readPlan = (v) => {
    if (!isObj(v)) return null;
    const { styles, perStyle, counts } = v;
    if (!Array.isArray(styles) || styles.length < 1 || styles.length > STYLES.length + OWN.length) return null;
    if (!styles.every(isStyle) || new Set(styles).size !== styles.length) return null;
    if (!isPerStyle(perStyle)) return null;
    if (counts === undefined || counts === null) return { styles: [...styles], perStyle };
    if (!isObj(counts)) return null;
    const out = {};
    for (const [k, n] of Object.entries(counts)) {
      if (!isStyle(k) || !isPerStyle(n)) return null;
      out[k] = n;
    }
    return Object.keys(out).length ? { styles: [...styles], perStyle, counts: out } : { styles: [...styles], perStyle };
  };
  const clampInt = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(Math.floor(v), hi)) : lo);
  const countFor = (plan, style) => clampInt(plan.counts?.[style] ?? plan.perStyle, PER_STYLE.min, style === "now" ? NOW_MAX : PER_STYLE.max);
  const planSlides = (plan) => {
    const styles = [...new Set(plan.styles.filter(isStyle))];
    return styles.flatMap((style) => Array.from({ length: countFor(plan, style) }, (_, i) => ({ style, n: i + 1 })));
  };
  const readCount = (plan) => {
    const pose = [...new Set(plan.styles.filter((s) => isStyle(s) && s !== "now"))];
    return pose.length ? Math.max(...pose.map((s) => countFor(plan, s))) : clampInt(plan.perStyle, PER_STYLE.min, PER_STYLE.max);
  };
  /** make_carousels.py merged_prompt: ANALYSE + the pose instructions for the chosen styles, n per style (CB5b
   *  prompts.ts mergedPromptWith: the templates' start and asks in place of ANALYSE and the styles' lines) */
  const BASE = T?.reading ?? ANALYSE;
  const askOf = (s) => (s !== "now" && T?.poses?.[s]?.ask) || GEMINI_STYLES[s] || "";
  const mergedPrompt = (styles, n) => {
    if (!styles.length) return BASE;
    // SC1: a plan with scene styles lists them after the pose styles, under SCENE_RULES
    const scene = styles.filter((s) => SCENE_STYLES.includes(s));
    if (scene.length) {
      const pose = styles.filter((s) => !SCENE_STYLES.includes(s));
      const line = (s) => `- "${s}": ${askOf(s)}`;
      const example = [...pose, ...scene].map((s) => `"${s}": [` + Array(Math.max(0, n)).fill('"..."').join(", ") + "]").join(", ");
      return (
        BASE +
        "\n\n" +
        `Also add the key "poses" to the same JSON object: instructions for the new photos in ` +
        `${styles.length} style${styles.length > 1 ? "s" : ""}, ${n} per style (all must differ from each other and ` +
        "from the photo)." +
        (pose.length
          ? " For the pose styles, each is one sentence describing her body, arms, hands and head, specific enough to " +
            "draw. Same rules as above: she stays in the same spot, the camera and framing stay, she keeps holding what " +
            "she holds, and if her face is not visible she never turns toward the camera.\n" +
            pose.map(line).join("\n")
          : "") +
        "\n" +
        SCENE_RULES +
        "\n" +
        scene.map(line).join("\n") +
        "\n" +
        '"poses": {' +
        example +
        "}"
      );
    }
    const lines = styles.map((s) => `- "${s}": ${askOf(s)}`).join("\n");
    const example = styles.map((s) => `"${s}": [` + Array(Math.max(0, n)).fill('"..."').join(", ") + "]").join(", ");
    return (
      BASE +
      "\n\n" +
      `Also add the key "poses" to the same JSON object: pose instructions for the new photos in ` +
      `${styles.length} style${styles.length > 1 ? "s" : ""}, ${n} per style (all must differ from each other and ` +
      "from the photo). Each is one sentence describing her body, arms, hands and head, specific enough to draw. " +
      "Same rules as above: she stays in the same spot, the camera and framing stay, she keeps holding what she " +
      "holds, and if her face is not visible she never turns toward the camera.\n" +
      lines +
      "\n" +
      '"poses": {' +
      example +
      "}"
    );
  };
  /** the strict schema of the answer: the §1 fields + `poses` with exactly the chosen styles (every key required) */
  const analysisJsonSchema = (styles) => {
    const str = { type: "string" };
    const strList = { type: "array", items: str };
    const properties = {
      shot: str,
      face_visible: { type: "string", enum: ["full", "partial", "hidden"] },
      face_notes: str,
      holding: str,
      framing: str,
      keep: strList,
      left_panel: str,
      right_panel: str,
      reveal_left: { type: ["string", "null"] },
      reveal_right: { type: ["string", "null"] },
    };
    const uniq = [...new Set(styles)];
    if (uniq.length) {
      properties.poses = { type: "object", additionalProperties: false, required: uniq, properties: Object.fromEntries(uniq.map((s) => [s, strList])) };
    }
    return { type: "object", additionalProperties: false, required: Object.keys(properties), properties };
  };

  const plan = readPlan(inputs.plan);
  if (!plan) throw new Error(PLAN_WORDS);
  const photo = typeof inputs.photo === "string" ? inputs.photo : "";
  if (!photo) throw new Error("The step needs `photo`: the photo to read.");
  if (/\.(mp4|webm)(\?|$)/i.test(photo)) throw new Error("The photo must be a picture, not a video.");
  const styles = plan.styles.filter((s) => s !== "now");
  const n = readCount(plan);
  const text = mergedPrompt(styles, n);
  return {
    text,
    parts: [{ text }, { file: photo, kind: "image", image: { edge: READ_EDGE } }],
    response_format: { type: "json_schema", json_schema: { name: SCHEMA_NAME, strict: true, schema: analysisJsonSchema(styles) } },
    styles,
    slides: planSlides(plan).map((s, i) => ({ idx: i + 1, style: s.style, n: s.n })),
    // CB5b: the templates checked, for the plan step (null = the code's texts)
    templates: T,
  };
};
