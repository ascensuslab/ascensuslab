// Video · Seedance 2.5 — script step `briefCheck` ("Check the brief"): the director's answer read as sdwriter reads it
// (briefcore.py parse_brief: <think> blocks and code fences dropped, the outermost {…}) and checked with the brief
// checks a script can run (director.py check_brief: B1–B20; B21 and the request's quotes are idea-mode only — this
// workflow always has a clip and no typed request). A failed check → `repair` true and `repairParts`: the stage-A
// message again, then the answer and the failures in sdwriter's own repair words (llm.py repair_loop) — ONE repair
// turn (the `briefRepair` step). sdwriter replays the answer as an assistant turn; an llm step sends one user message,
// so the answer rides in that message, marked as the previous reply (docs/SEEDANCE25_PORT.md "Decisions").
// The block between the two `check_brief` markers is the same text in write-message.js (the seedance golden checks).
// Bundled into ../../scripts.generated.ts by `npm run workflows:scripts`.
export default (inputs) => {
  // ── check_brief (shared with write-message.js — keep the two copies identical) ──
  const SCHEMA = "seedance-director-brief/2";
  const SCHEMAS_OK = ["seedance-director-brief/1", SCHEMA];
  const VALID_TASK = ["reference", "edit", "extend", "text_to_video"];
  const VALID_IMAGE_KINDS = ["character_sheet", "character_photo", "headshot", "product", "background", "outfit", "style", "prop", "storyboard", "keyframe", "first_frame", "last_frame", "logo", "other"];
  const VALID_FRAMES = [null, "first", "last", "keyframe"];
  const VALID_AUDIO_ROLES = ["timbre_reference", "bgm_reference", "sfx_reference", "dialogue_reference", "none"];
  const VALID_MODES = ["transcript_verbatim", "new_words", "none"];
  const VALID_BGM = ["none", "described", "referenced"];
  const ZOOMY = ["push_in", "push in", "zoom_in", "zoom in", "zoom", "dolly_in", "dolly in", "crash_in"];
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  /** Python's isinstance(v, int) on a parsed JSON value (a bool counts, as in Python) */
  const isInt = (v) => typeof v === "boolean" || (typeof v === "number" && Number.isInteger(v));
  /** Python's repr() of a JSON value, for the check's words */
  const pyRepr = (v) => {
    if (v === null || v === undefined) return "None";
    if (v === true) return "True";
    if (v === false) return "False";
    if (typeof v === "number") return String(v);
    if (Array.isArray(v)) return `[${v.map(pyRepr).join(", ")}]`;
    if (isObj(v)) return `{${Object.entries(v).map(([k, x]) => `${pyRepr(k)}: ${pyRepr(x)}`).join(", ")}}`;
    const s = String(v);
    const q = s.includes("'") && !s.includes('"') ? '"' : "'";
    const body = s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t").split(q).join(`\\${q}`);
    return q + body + q;
  };
  const pyStr = (v) => (typeof v === "string" ? v : pyRepr(v));
  /** briefcore.py _norm_words: punctuation-blind, case-blind */
  const normWords = (s) => String(s || "").toLowerCase().replace(/[^\w']+/g, " ").replace(/\s+/g, " ").trim();
  /** briefcore.py parse_brief → the object, or the reason */
  const parseBrief = (raw) => {
    if (typeof raw !== "string") return { error: "the reply is not text" };
    let t = raw.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    if (t.startsWith("```")) t = t.replace(/^```[a-zA-Z]*\s*\n/, "").replace(/\n```\s*$/, "");
    const i = t.indexOf("{");
    const j = t.lastIndexOf("}");
    if (i < 0 || j <= i) return { error: "no JSON object in the reply" };
    let obj;
    try {
      obj = JSON.parse(t.slice(i, j + 1));
    } catch (e) {
      return { error: `invalid JSON: ${String(e && e.message).slice(0, 100)}` };
    }
    if (!isObj(obj)) return { error: "the JSON is not an object" };
    return { brief: obj };
  };
  // validate.py's framing families (B20)
  const SIZE_PHRASE = /\b(extreme\s+close[- ]?up|medium[- ]close[- ]?up|medium[- ]full|medium[- ]long|close[- ]?up|closeup|mcu|ecu|mid[- ]shot|medium|(?:wide|full|long)[- ]?(?:shot|angle|framing|frame|view)|wide(?=\s+of\b))s?\b/gi;
  const SIZE_ALIAS = { mcu: "medium close up", ecu: "extreme close up", closeup: "close up", mid: "medium", "mid shot": "medium" };
  const normSize = (s) => {
    let t = String(s || "").toLowerCase().replace(/[-_]/g, " ").trim();
    t = t.replace(/\s+(two|three)[- ]?shots?$/, "").trim();
    t = t.replace(/\s+(shot|angle|framing|frame|view)s?$/, "").trim();
    t = t.replace(/\s+/g, " ");
    return SIZE_ALIAS[t] || t;
  };
  const sizeFamilies = (text) => {
    const out = new Set();
    for (const m of String(text || "").matchAll(SIZE_PHRASE)) out.add(normSize(m[1]));
    return out;
  };
  const CAMERA_WORDS = /\b(camera|framing|close[- ]?up|closeup|wide shot|zoom|push[- ]?in|dolly|pan|tilt|angle|lens)\b/i;
  const numericKeys = (keys) => [...keys].sort((a, b) => Number(String(a).replace(/\D/g, "") || 0) - Number(String(b).replace(/\D/g, "") || 0));
  /** director.py check_brief on a reference task with the clip (B1–B20) → ["B1: …"]; never throws */
  const checkBrief = (brief, nImages, nAudios, transcriptLines, durationEff, description) => {
    const out = [];
    const bad = (n, msg) => out.push(`B${n}: ${msg}`);
    if (!isObj(brief)) return ["B1: the reply is not a JSON object"];
    if (!SCHEMAS_OK.includes(brief.schema)) bad(1, `schema must be ${pyRepr(SCHEMA)}, got ${pyRepr(brief.schema)}`);
    const required = ["model", "intent", "task_type", "assets", "clip", "subjects", "dialogue", "timeline", "style", "sound", "api"];
    for (const k of required) if (!(k in brief)) bad(1, `missing required key ${pyRepr(k)}`);
    const known = new Set([...required, "schema", "constants", "keep", "change", "description_check", "conflicts", "_computed"]);
    for (const k of Object.keys(brief)) if (!known.has(k)) bad(1, `unknown top-level key ${pyRepr(k)}`);
    if (brief.model && String(brief.model) !== "2.5") bad(2, `model is ${pyRepr(brief.model)} but this run targets 2.5`);
    const tt = brief.task_type;
    if (!VALID_TASK.includes(tt)) bad(3, `task_type ${pyRepr(tt)} is not one of ${VALID_TASK.join(", ")}`);
    else if (tt === "edit" || tt === "extend") bad(3, `task_type ${pyRepr(tt)} needs \`--task ${tt}\` on the command line (it changes the API routing: ratio/duration locks, trigger words). This run is a reference task.`);
    else if (tt === "text_to_video" && nImages + nAudios) bad(3, `task_type text_to_video but ${nImages + nAudios} asset(s) are wired — use 'reference'`);
    const a = isObj(brief.assets) ? brief.assets : {};
    const want = new Set([...Array.from({ length: nImages }, (_, i) => `image_${i + 1}`), ...Array.from({ length: nAudios }, (_, i) => `audio_${i + 1}`)]);
    for (const k of [...want].filter((x) => !(x in a)).sort()) bad(4, `${k} is wired but has no entry in \`assets\``);
    for (const k of Object.keys(a).filter((x) => !want.has(x)).sort()) {
      if (k.startsWith("video_")) bad(5, `\`assets\` contains ${pyRepr(k)} but no reference video is attached (--ref-video). The guidance clip is NOT an asset: it is never uploaded, has no citation, and an entry for it is what puts @Video N into the prompt and misroutes the task.`);
      else bad(4, `${pyRepr(k)} has an entry but is not wired`);
    }
    for (const [k, v] of Object.entries(a)) {
      if (!isObj(v)) {
        bad(6, `asset ${pyRepr(k)} must be an object`);
        continue;
      }
      if (k.startsWith("image_")) {
        if (!VALID_IMAGE_KINDS.includes(v.kind)) bad(6, `image kind ${pyRepr(v.kind)} is not in the vocabulary`);
        const frame = v.frame === undefined ? null : v.frame;
        if (!VALID_FRAMES.includes(frame)) bad(6, `${k}.frame ${pyRepr(v.frame)} is not one of null | first | last | keyframe`);
      }
      if (k.startsWith("audio_") && !VALID_AUDIO_ROLES.includes(v.role)) bad(6, `audio role ${pyRepr(v.role)} is not in the vocabulary`);
      if (!Array.isArray(v.supplies) || !v.supplies.length) {
        if (!(k.startsWith("audio_") && v.role === "none")) bad(6, `${k}.supplies must be a non-empty list saying what it is a reference for`);
      }
    }
    const roles = Object.entries(a).filter(([k, v]) => k.startsWith("video_") && isObj(v)).map(([, v]) => v.role);
    const srcs = roles.filter((r) => r === "edit_source" || r === "extend_source");
    if (srcs.length) bad(7, `video role ${srcs[0]} is only for --task edit/extend; in a reference task a video is a motion / camera / style / subject / effects / composition / scene / clay_model reference`);
    const api = isObj(brief.api) ? brief.api : {};
    const clip = isObj(brief.clip) ? brief.clip : {};
    if (clip.use !== undefined && clip.use !== null && clip.use !== "guidance_only") bad(7, `clip.use must be 'guidance_only'; ${pyRepr(clip.use)} is not a mode this pack has`);
    const subs = Array.isArray(brief.subjects) ? brief.subjects : [];
    const ids = new Set();
    const labels = new Set();
    const timbreAudio = new Set(Object.entries(a).filter(([k, v]) => k.startsWith("audio_") && isObj(v) && v.role === "timbre_reference").map(([k]) => k));
    const d = isObj(brief.dialogue) ? brief.dialogue : {};
    const lines = Array.isArray(d.lines) ? d.lines : [];
    const speaking = new Set(lines.filter((l) => isObj(l) && l.speaker).map((l) => String(l.speaker)));
    for (const s of subs) {
      if (!isObj(s)) {
        bad(8, "every entry in `subjects` must be an object");
        continue;
      }
      if (!isInt(s.id)) bad(8, `subject id ${pyRepr(s.id)} must be an integer`);
      else if (ids.has(s.id)) bad(8, `duplicate subject id ${pyStr(s.id)}`);
      ids.add(s.id);
      const lab = String(s.label || "").trim();
      if (typeof s.label !== "string") bad(8, `subject ${pyStr(s.id)} label must be a string`);
      if (lab.length < 2) bad(8, `subject ${pyStr(s.id)} needs a label of at least 2 characters`);
      else if (labels.has(lab)) bad(8, `duplicate subject label ${pyRepr(lab)} — labels must be unique and stable`);
      labels.add(lab);
      const feats = s.features;
      if (feats !== undefined && feats !== null && !Array.isArray(feats)) bad(8, `subject ${pyRepr(lab)} features must be a list`);
      else if (Array.isArray(feats) && feats.length > 3) bad(8, `subject ${pyRepr(lab)} has ${feats.length} features; the guide asks for 2-3 stable static traits`);
      const frm = s.from;
      if (frm !== undefined && frm !== null && !Array.isArray(frm)) bad(8, `subject ${pyRepr(lab)} \`from\` must be a list of asset ids`);
      for (const src of Array.isArray(frm) ? frm : []) if (!want.has(src)) bad(8, `subject ${pyRepr(lab)} cites ${pyRepr(src)}, which is not wired`);
      const voice = s.voice === undefined ? null : s.voice;
      if (voice !== null && (typeof voice !== "string" || !timbreAudio.has(voice))) bad(8, `subject ${pyRepr(lab)} voice ${pyRepr(voice)} must be the id of a wired audio with role timbre_reference (a string like "audio_1"), or null`);
      const spk = String(s.speaker || "");
      if (spk && speaking.has(spk) && voice === null && !("voice_desc" in s) && brief.schema === SCHEMA) {
        bad(17, `subject ${pyRepr(lab)} speaks (${spk}) with no audio reference: add voice_desc (from the transcript's voice traits) or null with a note in conflicts`);
      }
    }
    if (!VALID_MODES.includes(d.mode)) bad(9, `dialogue.mode ${pyRepr(d.mode)} is not one of ${VALID_MODES.join(", ")}`);
    if (d.mode === "transcript_verbatim" && transcriptLines.length) {
      const got = lines.filter(isObj).map((l) => normWords(l.text || ""));
      for (const tl of transcriptLines) {
        if (!got.includes(normWords(tl.text))) bad(9, `transcript_verbatim drops the line ${pyRepr(tl.text.slice(0, 48))} — every line must be kept, character for character`);
      }
      if (lines.length < transcriptLines.length) bad(9, `transcript_verbatim keeps ${lines.length} of ${transcriptLines.length} transcript lines`);
      const byNorm = new Map(transcriptLines.map((tl) => [normWords(tl.text), tl.text]));
      for (const l of lines) {
        if (!isObj(l)) continue;
        const t = String(l.text || "").trim();
        const src = byNorm.get(normWords(t));
        if (src && "?!".includes(src.slice(-1)) && src.slice(-1) && t.slice(-1) === ".") {
          bad(18, `line ${pyRepr(t.slice(0, 40))} ends with ${pyRepr(src.slice(-1))} in the transcript but '.' here — keep the intonation`);
        }
      }
    }
    if (d.mode === "none" && lines.length) bad(9, `dialogue.mode is none but ${lines.length} line(s) are planned`);
    // B16 audio roles
    const tspk = {};
    const bgm = [];
    for (const k of numericKeys(Object.keys(a).filter((x) => x.startsWith("audio_") && isObj(a[x])))) {
      const v = a[k];
      if (v.role === "timbre_reference") {
        const spk = String(v.speaker || "");
        if (!/^S\d+$/.test(spk)) bad(16, `${k} is a timbre_reference and needs \`speaker\` like "S1"`);
        else if (lines.length && !speaking.has(spk)) bad(16, `${k} voices ${spk} but ${spk} never speaks in dialogue.lines`);
        else if (!lines.length) bad(16, `${k} is a timbre_reference but nobody speaks — use role none, or plan the speech`);
        else if (spk in tspk) bad(16, `${tspk[spk]} and ${k} are both the timbre of ${spk} — one clip per speaker`);
        else tspk[spk] = k;
      } else if (v.role === "bgm_reference") bgm.push(k);
    }
    if (bgm.length > 1) bad(16, `${bgm.join(" and ")} are both bgm_reference — only one clip can be the score`);
    const tl = isObj(brief.timeline) ? brief.timeline : {};
    const shots = Array.isArray(tl.shots) ? tl.shots : [];
    if (!shots.length) bad(10, "timeline.shots is empty");
    const eff = durationEff || (isInt(api.duration_s) && api.duration_s > 0 ? api.duration_s : tl.total);
    let prevEnd = 0;
    shots.forEach((s, i) => {
      if (!isObj(s)) {
        bad(10, `shot ${i + 1} is not an object`);
        return;
      }
      if (s.n !== i + 1) bad(10, `shot at position ${i + 1} is numbered ${pyRepr(s.n)}; numbering runs 1..n in order`);
      const cam = isObj(s.camera) ? s.camera : {};
      if (Array.isArray(cam.move)) bad(12, `shot ${i + 1} lists ${cam.move.length} camera moves; exactly one or null`);
      const a0 = s.start_s;
      const b0 = s.end_s;
      if (!isInt(a0) || !isInt(b0)) {
        bad(10, `shot ${i + 1} needs integer start_s and end_s on Seedance 2.5`);
        return;
      }
      if (b0 - a0 < 1) bad(10, `shot ${i + 1} spans ${b0 - a0} s; the unit is 1 second`);
      if (i === 0 && a0 !== 0) bad(10, `the timeline must start at 0 s, not ${a0}`);
      if (i && a0 !== prevEnd) bad(10, `shot ${i + 1} starts at ${a0} s but shot ${i} ended at ${prevEnd} s — the ranges must tile with no gaps and no overlaps`);
      prevEnd = b0;
    });
    const dur = api.duration_s;
    if (isInt(dur) && !(dur >= 4 && dur <= 30)) bad(15, `duration ${dur} s is outside Seedance 2.5's 4-30 s`);
    if (api.ratio && !["16:9", "4:3", "1:1", "3:4", "9:16", "21:9", "adaptive"].includes(api.ratio)) bad(15, `ratio ${pyRepr(api.ratio)} is not supported`);
    if (api.resolution && !["480p", "720p", "1080p"].includes(api.resolution)) bad(15, `resolution ${pyRepr(api.resolution)} is not available on Seedance 2.5`);
    if (api.output_format && !["mp4", "mov"].includes(api.output_format)) bad(15, `output_format ${pyRepr(api.output_format)} is not available on Seedance 2.5`);
    if (isInt(eff) && shots.length && isObj(shots[shots.length - 1])) {
      const end = shots[shots.length - 1].end_s;
      if (isInt(end) && end !== eff) bad(11, `the timeline ends at ${end} s but the target duration is ${eff} s`);
    }
    // B19 density
    if (isInt(eff) && eff && shots.length && !tl.one_take && brief.schema === SCHEMA) {
      for (const s of shots) {
        if (isObj(s) && isInt(s.start_s) && isInt(s.end_s)) {
          const span = s.end_s - s.start_s;
          if (span > 10 || (shots.length === 1 && span >= 0.8 * eff)) {
            bad(19, `shot ${pyStr(s.n)} spans ${span} s of ${eff} — split the timeline into more ranges, or set timeline.one_take true when it really is one continuous shot with beats`);
            break;
          }
        }
      }
    }
    // B20 invented framing (the request is empty: never camera words)
    if (description) {
      const descSizes = sizeFamilies(description);
      const corrections = (Array.isArray(brief.description_check) ? brief.description_check : [])
        .map((x) => pyStr(x)).filter((x) => x.toLowerCase().startsWith("correction")).join(" ").toLowerCase().replace(/[-_]/g, " ");
      const descL = description.toLowerCase();
      for (const sh of shots) {
        if (!isObj(sh)) continue;
        const cam = isObj(sh.camera) ? sh.camera : {};
        const size = String(cam.size || "");
        const fam = normSize(size);
        if (fam && descSizes.size && !descSizes.has(fam) && !corrections.includes(fam)) {
          bad(20, `shot ${pyStr(sh.n)} frames a ${pyRepr(size)} but the clip's description never shows that framing (it mentions: ${[...descSizes].sort().join(", ")}) and the request says nothing about the camera — use the clip's framing, or record the framing you actually saw as a 'correction: ...' in description_check`);
          break;
        }
      }
      const zoomWords = /\b(push|zoom|doll(?:y|ies|ied)|crash|tighten|widen|closes? in|moves? (?:in|closer)|toward)/;
      for (const sh of shots) {
        if (!isObj(sh)) continue;
        const cam = isObj(sh.camera) ? sh.camera : {};
        const mv = String(cam.move || "").toLowerCase().replace(/-/g, "_");
        if (ZOOMY.includes(mv) && !zoomWords.test(descL) && !zoomWords.test(corrections) && !corrections.includes(mv.replace(/_/g, " "))) {
          bad(20, `shot ${pyStr(sh.n)} pushes/zooms in but the clip's description shows no such move — the clip's camera is the camera; drop the move or record a 'correction: ...' naming it`);
          break;
        }
      }
    }
    const snd = isObj(brief.sound) ? brief.sound : {};
    if (snd.bgm !== undefined && snd.bgm !== null && !VALID_BGM.includes(snd.bgm)) bad(14, `sound.bgm ${pyRepr(snd.bgm)} is not one of ${VALID_BGM.join(", ")}`);
    const st = isObj(brief.style) ? brief.style : {};
    if (!String(st.look || "").trim()) bad(13, "style.look is empty — an unstated style drifts toward flat realism");
    void CAMERA_WORDS;
    return out;
  };
  // ── end check_brief ──

  const ctx = isObj(inputs.context) ? inputs.context : null;
  if (!ctx) throw new Error("The step needs `context`: the director's message step's context.");
  const parts = Array.isArray(inputs.parts) ? inputs.parts : [];
  const raw = typeof inputs.answer === "string" ? inputs.answer : "";
  const parsed = parseBrief(raw);
  const nImages = Array.isArray(ctx.images) ? ctx.images.length : 0;
  const nAudios = Array.isArray(ctx.audios) ? ctx.audios.length : 0;
  const eff = ctx.output && ctx.output.duration_s;
  const fails = parsed.error ? [`B1: ${parsed.error}`] : checkBrief(parsed.brief, nImages, nAudios, Array.isArray(ctx.kept) ? ctx.kept : [], eff, (ctx.texts && ctx.texts.description) || "");
  const repair = fails.length > 0;
  // llm.py repair_loop's words: the failures, the brief stage's empty hint, the repair instruction
  const REPAIR_INSTRUCTION = "\n\nFix every one of them and return the corrected output in full, nothing else — no apology, no explanation.";
  const repairText = "That output failed these mechanical checks:\n\n" + fails.join("\n") + REPAIR_INSTRUCTION;
  const repairParts = repair ? parts.concat([{ text: "YOUR PREVIOUS REPLY (the brief as you wrote it):\n" + raw }, { text: repairText }]) : null;
  return { brief: parsed.brief || null, fails, repair, repairParts, repairText: repair ? repairText : null };
};
