// Video · Seedance 2.5 — script step `writeMessage` ("Build the writer's message"): the brief that stands (the repaired
// one when the repair turn ran, else the first; not JSON → the step fails in sdwriter's words), made usable and given its
// computed half as sdwriter does (director.py coerce_brief + compute_block, `_computed.inputs`), then stage B's
// message: the system = the official guide between its banners + the metaprompt_write.txt sections THIS job needs, in
// order, each with its %(slots)s filled (director.py _write_sections + build_write_system) + the writer's RUNTIME FACTS
// (write_facts); the user message = the pictures and the clip again (with their citations now), the voice as heard,
// the description, the raw transcript, the request, the notes and THE BRIEF (build_user_parts stage "B", the brief as
// briefcore.brief_for_model dumps it — dumped twice, as sdwriter sends it). `plan` = validate.py plan_from_brief: what
// the `check` step holds the prompt to. The golden compares the message with sdwriter's on the three reference runs.
// The block between the two `check_brief` markers is brief-check.js's, character for character (the seedance golden).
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

  // ── director.py coerce_brief (a reference task with the clip, no reference video) ──
  const VALID_VIDEO_ROLES = ["motion_reference", "camera_reference", "style_reference", "subject_reference", "effects_reference", "composition_reference", "scene_reference", "clay_model", "edit_source", "extend_source", "transition_target"];
  const LANG_NAMES = {
    en: "English", fr: "French", es: "Spanish", de: "German", it: "Italian", pt: "Portuguese", nl: "Dutch", pl: "Polish",
    ru: "Russian", ja: "Japanese", zh: "Chinese", ko: "Korean", ar: "Arabic", tr: "Turkish", hi: "Hindi", sv: "Swedish",
    da: "Danish", no: "Norwegian", fi: "Finnish", cs: "Czech", el: "Greek", he: "Hebrew", id: "Indonesian", vi: "Vietnamese",
    th: "Thai", uk: "Ukrainian", ro: "Romanian", hu: "Hungarian",
  };
  const languageName = (s0) => {
    const s = String(s0 || "").trim();
    if (!s || s.toLowerCase() === "none") return "English";
    if (LANG_NAMES[s.toLowerCase()]) return LANG_NAMES[s.toLowerCase()];
    return s.slice(0, 1).toUpperCase() + s.slice(1);
  };
  const languageWord = (name) => {
    const toks = String(name || "").replace(/\([^)]*\)/g, " ").match(/[A-Za-z]+/g);
    return toks ? languageName(toks[toks.length - 1]) : "English";
  };
  const pyRoundInt = (x) => {
    const f = Math.floor(x);
    const d = x - f;
    return d > 0.5 ? f + 1 : d < 0.5 ? f : f % 2 === 0 ? f : f + 1;
  };
  const coerceBrief = (brief, nImages, nAudios) => {
    const notes = [];
    if (!isObj(brief)) return notes;
    if (brief.schema !== SCHEMA) brief.schema = SCHEMA;
    for (const k of ["assets", "clip", "dialogue", "timeline", "style", "sound", "api"]) {
      if (!isObj(brief[k])) {
        brief[k] = {};
        notes.push(`${k} was not an object -> {}`);
      }
    }
    for (const k of ["subjects", "constants", "description_check", "conflicts"]) if (!Array.isArray(brief[k])) brief[k] = [];
    if (String(brief.model) !== "2.5") brief.model = "2.5";
    const wantTask = nImages + nAudios ? "reference" : "text_to_video";
    if (brief.task_type !== wantTask) {
      notes.push(`task_type ${pyRepr(brief.task_type)} -> ${wantTask}`);
      brief.task_type = wantTask;
    }
    for (const k of Object.keys(brief.assets).filter((x) => x.startsWith("video_"))) {
      delete brief.assets[k];
      notes.push(`dropped asset entry ${pyRepr(k)} — the clip is not an asset of this job`);
    }
    for (const [k, v] of Object.entries(brief.assets)) {
      if (!isObj(v)) continue;
      if (k.startsWith("audio_") && !VALID_AUDIO_ROLES.includes(v.role)) {
        v.role = "none";
        notes.push(`${k}.role -> none`);
      }
      if (k.startsWith("image_") && !VALID_FRAMES.includes(v.frame === undefined ? null : v.frame)) {
        v.frame = null;
        notes.push(`${k}.frame -> null`);
      }
    }
    if (!("use" in brief.clip)) brief.clip.use = "guidance_only";
    if (brief.clip.use !== "guidance_only") {
      brief.clip.use = "guidance_only";
      notes.push("clip.use -> guidance_only");
    }
    const d = brief.dialogue;
    if (!VALID_MODES.includes(d.mode)) {
      d.mode = (Array.isArray(d.lines) ? d.lines.length > 0 : !!d.lines) ? "transcript_verbatim" : "none";
      notes.push(`dialogue.mode -> ${d.mode}`);
    }
    if (!Array.isArray(d.lines)) d.lines = [];
    d.lines = d.lines.filter((l) => isObj(l) && String(l.text || "").trim());
    if (d.language) d.language = languageWord(d.language);
    if (!("delimiter" in d)) d.delimiter = "braces";
    const tl = brief.timeline;
    if (!Array.isArray(tl.shots)) tl.shots = [];
    if (!("one_take" in tl)) tl.one_take = false;
    tl.shots.forEach((s, i) => {
      if (!isObj(s)) return;
      s.n = i + 1;
      const cam = s.camera;
      if (isObj(cam) && Array.isArray(cam.move)) {
        cam.move = cam.move.length ? cam.move[0] : null;
        notes.push(`shot ${i + 1} had several camera moves; kept the first`);
      }
      for (const f of ["start_s", "end_s"]) if (typeof s[f] === "number" && !Number.isInteger(s[f])) s[f] = pyRoundInt(s[f]);
    });
    for (const s of brief.subjects) {
      if (!isObj(s)) continue;
      if (s.label !== undefined && s.label !== null && typeof s.label !== "string") s.label = pyStr(s.label);
      if (s.from !== undefined && s.from !== null && !Array.isArray(s.from)) {
        s.from = typeof s.from === "string" ? [s.from] : [];
        notes.push(`subject ${pyRepr(s.label)} \`from\` was not a list`);
      }
      if (s.voice !== undefined && s.voice !== null) {
        const v = typeof s.voice === "string" ? brief.assets[s.voice] : null;
        if (!(isObj(v) && v.role === "timbre_reference")) {
          notes.push(`subject ${pyRepr(s.label)} voice ${pyRepr(s.voice)} -> null (not the id of a timbre reference)`);
          s.voice = null;
        }
      }
    }
    // profiles.py clamp on the brief's own api block
    const api = brief.api;
    const out = {};
    let dd = api.duration_s;
    if (dd !== undefined && dd !== null && dd !== -1) {
      let n = Number(dd);
      if (!Number.isFinite(n) || typeof dd === "boolean") {
        n = 4;
        notes.push("duration was not a number -> 4 s");
      } else n = pyRoundInt(n);
      if (n < 4 || n > 30) {
        notes.push(`duration ${n} s is outside Seedance 2.5's 4-30 s -> ${Math.min(Math.max(n, 4), 30)} s`);
        n = Math.min(Math.max(n, 4), 30);
      }
      dd = n;
    }
    out.duration_s = dd === undefined ? null : dd;
    out.ratio = api.ratio && !["16:9", "4:3", "1:1", "3:4", "9:16", "21:9", "adaptive"].includes(api.ratio) ? "16:9" : api.ratio === undefined ? null : api.ratio;
    out.resolution = api.resolution && !["480p", "720p", "1080p"].includes(api.resolution) ? "720p" : api.resolution === undefined ? null : api.resolution;
    out.output_format = api.output_format && !["mp4", "mov"].includes(api.output_format) ? "mp4" : api.output_format === undefined ? null : api.output_format;
    for (const [k, v] of Object.entries(out)) if (v !== null && v !== undefined) api[k] = v;
    return notes;
  };

  // ── director.py compute_block — the authoritative half of the brief ──
  const computeBlock = (ctx) => {
    const cites = {};
    ctx.images.forEach((_, i) => (cites[`image_${i + 1}`] = `@Image ${i + 1}`));
    ctx.audios.forEach((_, i) => (cites[`audio_${i + 1}`] = `@Audio ${i + 1}`));
    const heard = {};
    const vwords = {};
    for (const au of ctx.audios) {
      if (ctx.heardSummary && au.heard) {
        heard[au.key] = ctx.heardSummary;
        vwords[au.key] = ctx.voiceWords || "";
      } else if (au.heard_error) heard[au.key] = `not heard (${au.heard_error.slice(0, 60)})`;
    }
    const out = ctx.output;
    const realFace = {};
    ctx.images.forEach((im, i) => {
      if (im.realFace !== undefined && im.realFace !== null) realFace[`image_${i + 1}`] = im.realFace;
    });
    return {
      schema: SCHEMA, model: "2.5", model_id: "dreamina-seedance-2-5-260628", task: "reference", citations: cites,
      upload_order: { images: ctx.images.map((im) => im.path || im.url), videos: [], audios: ctx.audios.map((au) => au.path || au.url) },
      wired: {
        images: ctx.images.length, videos: 0, audios: ctx.audios.length, clip: true, clip_seconds: ctx.clip.seconds || 0,
        clip_is_video: null, video_seconds: [], audio_seconds: ctx.audios.map((au) => au.seconds || 0), rewatch: true,
      },
      duration: out.duration_api !== undefined ? out.duration_api : out.duration_s, duration_eff: out.duration_s,
      ratio: out.ratio, resolution: out.resolution, locks: {}, source: null, timeline_mode: "timestamps",
      word_band: ctx.wordBand, heard, voice_words: vwords, real_face: realFace,
    };
  };

  // ── validate.py plan_from_brief (the fields the writer's sections and the check read) ──
  const NOT_A_CUT = ["", "none", "null", "no cut", "no-cut", "no cuts", "continuous", "same shot", "beat", "hold"];
  const isCut = (t0) => {
    const t = isObj(t0) ? t0.type || t0.method || "" : t0;
    return typeof t === "string" && !NOT_A_CUT.includes(t.trim().toLowerCase());
  };
  const planFromBrief = (b) => {
    const comp = isObj(b._computed) ? b._computed : {};
    const assets = isObj(b.assets) ? b.assets : {};
    const cites = isObj(comp.citations) ? comp.citations : {};
    const wired = isObj(comp.wired) ? comp.wired : {};
    const subs = Array.isArray(b.subjects) ? b.subjects : [];
    const labels = [];
    const features = {};
    const locked = [];
    let humans = 0;
    const speakerLabels = {};
    const voiceDesc = {};
    for (const s of subs) {
      if (!isObj(s)) continue;
      const lab = String(s.label || "").trim();
      const visible = (Array.isArray(s.from) ? s.from.length > 0 : !!s.from) || (Array.isArray(s.appears_in) ? s.appears_in.length > 0 : !!s.appears_in);
      if (lab && visible) {
        labels.push(lab);
        features[lab] = (Array.isArray(s.features) ? s.features : []).filter((f) => typeof f === "string");
      }
      if (s.identity_lock) locked.push(lab);
      if (s.human) humans += 1;
      if (s.speaker) {
        speakerLabels[String(s.speaker)] = visible ? lab : "";
        voiceDesc[String(s.speaker)] = s.voice_desc || "";
      }
    }
    const dlg = isObj(b.dialogue) ? b.dialogue : {};
    const lines = (Array.isArray(dlg.lines) ? dlg.lines : []).filter((l) => isObj(l) && l.text);
    const tl = isObj(b.timeline) ? b.timeline : {};
    const shots = (Array.isArray(tl.shots) ? tl.shots : []).filter(isObj);
    const api = isObj(b.api) ? b.api : {};
    const durationApi = api.duration_s !== undefined && api.duration_s !== null ? api.duration_s : comp.duration;
    let durationEff = comp.duration_eff;
    if (typeof durationEff !== "number" || durationEff <= 0) {
      const cand = typeof durationApi === "number" && durationApi > 0 ? durationApi : tl.total || 0;
      durationEff = cand ? pyRoundInt(cand) : 0;
    }
    const snd = isObj(b.sound) ? b.sound : {};
    const audios = {};
    for (const k of numericKeys(Object.keys(assets).filter((x) => x.startsWith("audio_")))) {
      const a = assets[k];
      if (!isObj(a) || !cites[k]) continue;
      const spk = String(a.speaker || "");
      audios[cites[k]] = { id: k, role: String(a.role || "none"), speaker: spk, subject_label: speakerLabels[spk] || "", voice_words: (comp.voice_words || {})[k] || "" };
    }
    const frames = {};
    for (const k of numericKeys(Object.keys(assets).filter((x) => x.startsWith("image_")))) {
      const a = assets[k];
      if (isObj(a) && ["first", "last", "keyframe"].includes(a.frame) && cites[k]) frames[cites[k]] = a.frame;
    }
    return {
      task: "reference", citations: cites,
      n_images: Object.keys(cites).filter((k) => k.startsWith("image_")).length, n_videos: 0,
      n_audios: Object.keys(cites).filter((k) => k.startsWith("audio_")).length,
      audios, frames, source_cite: "",
      multiview: Object.values(assets).filter((v) => isObj(v) && v.multi_view).length,
      labels, features, identity_lock: locked.filter(Boolean), humans, speaker_labels: speakerLabels, voice_desc: voiceDesc,
      // (the check step's own addition: every subject's label, seen or not — who a line is given to)
      all_labels: subs.filter(isObj).map((s) => String(s.label || "").trim()).filter(Boolean),
      dialogue_mode: dlg.mode || "none", delimiter: dlg.delimiter || "braces", language: dlg.language || "English", lines, shots,
      one_take: !!tl.one_take,
      cuts: shots.map((sh, i) => [i, sh]).filter(([i, sh]) => i > 0 && isCut(sh.transition)).map(([i, sh]) => [i, isObj(sh.transition) ? sh.transition.type || sh.transition.method : String(sh.transition).trim()]),
      constants: (Array.isArray(b.constants) ? b.constants : []).filter((c) => typeof c === "string" && c.trim()),
      shot_sizes: shots.map((sh) => String((isObj(sh.camera) ? sh.camera : {}).size || "")),
      duration: durationEff, duration_api: durationApi, bgm: snd.bgm || "none", subtitles: !!snd.subtitles,
      negatives: (Array.isArray(snd.negatives) ? snd.negatives : []).filter((n) => typeof n === "string"),
      word_band: comp.word_band || [0, 0], clip_guidance: !!wired.clip && !(wired.videos || 0),
      audio_seconds: Array.isArray(wired.audio_seconds) ? wired.audio_seconds : [],
    };
  };

  // ── director.py write_facts ──
  const padR = (s, n) => (String(s).length >= n ? String(s) : String(s) + " ".repeat(n - String(s).length));
  const pyBool = (v) => (v ? "True" : "False");
  const cutMark = (tr, withTime = true) => {
    let t;
    let at = null;
    if (isObj(tr)) {
      t = tr.type || tr.method || "";
      at = tr.at_s;
    } else t = typeof tr === "string" ? tr : "";
    t = String(t).trim();
    if (!t || NOT_A_CUT.slice(1).includes(t.toLowerCase())) return "";
    return ` | CUT: ${t}${withTime && typeof at === "number" ? ` at ${at}s` : ""}`;
  };
  const writeFacts = (brief, plan) => {
    const comp = brief._computed || {};
    const L = ["# RUNTIME FACTS", "", "Model            Seedance 2.5  (dreamina-seedance-2-5-260628)",
      `Duration         ${comp.duration_eff !== undefined ? comp.duration_eff : comp.duration} s (plan length)      API duration ${comp.duration}      Ratio ${comp.ratio}      Resolution ${comp.resolution}`,
      "TASK             reference", "", "CITATIONS — use these tokens exactly; introduce no others."];
    const ents = isObj(brief.assets) ? brief.assets : {};
    const cites = comp.citations || {};
    for (const k of numericKeys(Object.keys(cites))) {
      const ent = isObj(ents[k]) ? ents[k] : {};
      const sup = (Array.isArray(ent.supplies) ? ent.supplies : []).join(", ") || "?";
      const notf = (Array.isArray(ent.not_for) ? ent.not_for : []).join(", ") || "-";
      let extra = "";
      if (k.startsWith("audio_")) {
        extra = `  role: ${ent.role || "?"}${ent.speaker ? `  speaker: ${ent.speaker}` : ""}`;
        if ((comp.heard || {})[k]) extra += `\n              HEARD: ${comp.heard[k]}`;
        if ((comp.voice_words || {})[k]) extra += `\n              voice words for the official sentence: ${pyRepr(comp.voice_words[k])}`;
      }
      L.push(`  ${padR(k, 10)} ${padR(cites[k], 10)} supplies: ${sup}   |  NOT for: ${notf}${extra}`);
    }
    if (!Object.keys(cites).length) L.push("  (none)");
    L.push("", "NO VIDEO CITATION EXISTS IN THIS JOB. The reference clip is guidance for you only:", "it is not uploaded, has no @Video N, and the reader of your prompt has never seen it.");
    L.push("", "SUBJECTS — use each label character for character.");
    for (const s of Array.isArray(brief.subjects) ? brief.subjects : []) {
      if (!isObj(s)) continue;
      const feats = (Array.isArray(s.features) ? s.features : []).join("; ") || "(described in prose)";
      const src = (Array.isArray(s.from) ? s.from : []).map((f) => cites[f] || f).join(", ") || "no image";
      const lock = s.identity_lock ? "  [IDENTITY LOCK]" : "";
      let voice = "";
      if (s.voice) voice = `  voice: ${cites[s.voice] || s.voice}`;
      else if (s.speaker) voice = `  voice in text: ${s.voice_desc || "(none known — say nothing about pitch, age or gender)"}`;
      L.push(`  ${padR(s.label === undefined || s.label === null ? "None" : s.label, 22)} from ${padR(src, 12)}  ${feats}${lock}${voice}`);
    }
    L.push("");
    const dlg = isObj(brief.dialogue) ? brief.dialogue : {};
    const lines = (Array.isArray(dlg.lines) ? dlg.lines : []).filter(isObj);
    if (lines.length) {
      const delim = (dlg.delimiter || "braces") === "braces" ? "{ }" : '" "';
      L.push(`DIALOGUE — ${lines.length} line(s), reproduce verbatim inside ${delim}, in this order:`);
      lines.forEach((l, i) => L.push(`  ${i + 1}. shot ${pyStr(l.shot)}  ${pyStr(l.speaker)}  ${JSON.stringify(l.text === undefined ? "" : l.text)}`));
    } else L.push("DIALOGUE — none. No spoken line anywhere.");
    L.push("", "SHOT LIST — use these exact ranges as headers");
    const tl = isObj(brief.timeline) ? brief.timeline : {};
    const shots = Array.isArray(tl.shots) ? tl.shots : [];
    for (const s of shots) {
      if (!isObj(s)) continue;
      const cam = isObj(s.camera) ? s.camera : {};
      const head = `${isInt(s.start_s) ? s.start_s : "?"}-${isInt(s.end_s) ? s.end_s : "?"}s:`;
      L.push(`  ${padR(head, 10)} ${cam.size || "-"} | move: ${cam.move || "none (held)"}${cutMark(s.transition, true)} | ${s.what || ""}`);
    }
    const nCuts = shots.slice(1).filter((s) => isObj(s) && cutMark(s.transition)).length;
    if (tl.one_take) L.push("  (one continuous take: the shots above are beats, never cuts)");
    else if (nCuts) L.push(`  (${nCuts} cuts — every range marked CUT begins ON that cut; open it with 'Cut to ...')`);
    const consts = (Array.isArray(brief.constants) ? brief.constants : []).filter((c) => typeof c === "string" && c.trim());
    if (consts.length) {
      L.push("", "CONSTANTS — hold across every shot; carry each into Notes: in your own words, same citations:");
      for (const c of consts) L.push(`  - ${c}`);
    }
    const st = isObj(brief.style) ? brief.style : {};
    L.push("", `STYLE            ${[st.look, st.lighting, st.palette, st.texture, st.quality].filter(Boolean).join("; ")}`);
    const snd = isObj(brief.sound) ? brief.sound : {};
    L.push(`SOUND            bgm=${pyStr(snd.bgm)}; ambience=${snd.ambience || "-"}; subtitles=${pyBool(snd.subtitles)}`);
    L.push(`NEGATIVES        ${(Array.isArray(snd.negatives) ? snd.negatives : []).join("; ") || "none"}`);
    const band = comp.word_band || [0, 0];
    L.push(`LENGTH           ${band[0]}-${band[1]} words`);
    for (const [k, title] of [["conflicts", "CONFLICTS"], ["description_check", "VERIFIED"]]) {
      const items = Array.isArray(brief[k]) ? brief[k] : [];
      if (items.length) L.push("", title, ...items.map((x) => `  - ${pyStr(x)}`));
    }
    void plan;
    return L.join("\n");
  };

  // ── briefcore.py meta_section + the writer's section selection (director.py _write_sections) ──
  const metaSection = (text, heading) => {
    const want = heading.trim().toLowerCase();
    for (const part of text.split(/^(?=# )/m)) {
      const first = part.split("\n", 1)[0];
      if (!first.startsWith("# ")) continue;
      const h = first.slice(2).trim().toLowerCase();
      if (h === want || h.startsWith(want)) {
        const i = part.indexOf(PH);
        return (i >= 0 ? part.slice(0, i) : part).replace(/\s+$/, "") + "\n";
      }
    }
    return "";
  };
  const writeSections = (brief, plan) => {
    const comp = brief._computed || {};
    const cites = comp.citations || {};
    const ents = isObj(brief.assets) ? brief.assets : {};
    const secs = [["THE BRIEF IS BINDING", null], ["THE OUTPUT SHAPE", null], ["RE-WATCH — guidance only", null], ["THE CLIP — guidance only", null], ["TASK — reference", null], ["ASSET BINDINGS", null]];
    if (plan.labels.length) secs.push(["SUBJECTS AND IDENTITY LOCK", null]);
    if (Object.keys(plan.frames).length) {
      const fk = { first: "the first frame", last: "the last frame", keyframe: "a keyframe" };
      const sorted = Object.entries(plan.frames).sort((x, y) => Number(x[0].replace(/\D/g, "") || 0) - Number(y[0].replace(/\D/g, "") || 0));
      secs.push(["FRAMES", { frames_line: sorted.map(([c, k]) => `${c} is ${fk[k] || k}`).join("; ") }]);
    }
    secs.push(["PLOT — timestamps", null], ["CAMERA", null]);
    const mode = plan.dialogue_mode || "none";
    secs.push([mode === "transcript_verbatim" || mode === "new_words" ? `DIALOGUE — ${mode}` : "DIALOGUE — none", null]);
    secs.push(["ENERGY AND REGISTER", null]);
    const heardWords = comp.voice_words || {};
    for (const k of numericKeys(Object.keys(ents).filter((x) => x.startsWith("audio_") && isObj(ents[x])))) {
      const a = ents[k];
      const cite = cites[k] || k;
      if (a.role === "timbre_reference") {
        const spk = a.speaker || "";
        let lab = "";
        for (const s of Array.isArray(brief.subjects) ? brief.subjects : []) {
          if (isObj(s) && s.speaker === spk) {
            lab = s.label || "";
            break;
          }
        }
        const hv = isObj(a.voice) ? a.voice : {};
        const words = heardWords[k] || [hv.pitch, hv.texture, hv.age, hv.gender].filter((x) => x && x !== "unclear").join(", ");
        secs.push(["VOICE — timbre_reference", {
          voice_cite: cite, voice_speaker: spk || "the speaker", voice_label: lab || "that speaker", voice_words: words,
          voice_phrase: words ? `using the ${words} voice of ${cite}` : `using the voice of ${cite}`,
          voice_words_line: words
            ? `The voice words for THIS clip, from the pass that heard it: ${words}. Use them, and only them, at the speaker's first line`
            : `No voice words were heard for THIS clip, so add NO adjectives: bind it with 'the voice of ${cite}' at the speaker's first line`,
        }]);
      } else if (a.role === "bgm_reference") secs.push(["MUSIC — bgm_reference", { music_cite: cite, music_words: (a.supplies || []).join(", ") || "the score to follow" }]);
      else if (a.role === "sfx_reference") secs.push(["SFX — sfx_reference", { sfx_cite: cite, sfx_words: (a.supplies || []).join(", ") || "its sound texture" }]);
      else if (a.role === "dialogue_reference") secs.push(["DIALOGUE — dialogue_reference", { dlg_cite: cite }]);
    }
    const speakersNoAudio = (Array.isArray(brief.subjects) ? brief.subjects : []).filter((s) => isObj(s) && s.speaker && !s.voice);
    if (plan.lines.length && speakersNoAudio.length) {
      secs.push(["VOICE — described in text", {
        voice_desc_lines: speakersNoAudio.map((s) => `    ${pyStr(s.label)} (${pyStr(s.speaker)}): ${s.voice_desc || 'no traits known — write "a voice from off screen" (or "a voice") and the delivery only; no gender, age or pitch'}`).join("\n"),
      }]);
    }
    secs.push(["SOUND", null]);
    if (plan.negatives.length || !plan.subtitles) secs.push(["NEGATIVE CONTROL", null]);
    if (plan.humans >= 2 || plan.multiview) secs.push(["ANTI-TWIN", null]);
    secs.push(["STYLE", null], ["LENGTH AND DENSITY", null], ["FORBIDDEN", null]);
    return secs;
  };
  const tpl = (text, vals) => text.replace(/%\(([A-Za-z_][A-Za-z0-9_]*)\)s|%%/g, (m, k) => (m === "%%" ? "%" : k in vals ? String(vals[k]) : ""));
  const buildWriteSystem = (brief, plan, facts, contract, guide) => {
    const comp = brief._computed || {};
    const cites = comp.citations || {};
    const img = numericKeys(Object.keys(cites).filter((k) => k.startsWith("image_"))).map((k) => cites[k]);
    const aud = numericKeys(Object.keys(cites).filter((k) => k.startsWith("audio_"))).map((k) => cites[k]);
    const band = comp.word_band || [0, 0];
    const dl = plan.delimiter || "braces";
    const st = isObj(brief.style) ? brief.style : {};
    let negs = plan.negatives;
    if (!plan.subtitles && !negs.some((n) => n.toLowerCase().includes("subtitle"))) negs = negs.concat(["No subtitles"]);
    const lock = plan.identity_lock;
    const dur = comp.duration_eff !== undefined ? comp.duration_eff : comp.duration;
    const lang = plan.language || "English";
    const needTag = !["chinese", "mandarin"].includes(lang.toLowerCase());
    const shotsT = (isObj(brief.timeline) && Array.isArray(brief.timeline.shots) ? brief.timeline.shots : []).filter((x) => isObj(x) && isInt(x.start_s) && isInt(x.end_s));
    let form;
    if (shotsT.length) {
      form = shotsT.slice(0, 3).map((x) => `${x.start_s}-${x.end_s}s: ...`).join(" then ");
      if (shotsT.length > 3) form += ` ... then ${shotsT[shotsT.length - 1].start_s}-${shotsT[shotsT.length - 1].end_s}s: ...`;
    } else form = `0-${dur}s: ...`;
    const patterns = ["    @Image 1 is <subject label>: take the face, hair, skin tone and wardrobe from it. Do not\n    take its background, framing or pose."];
    if (aud.length) patterns.push(`    @Image 1 is <label> and uses the voice timbre from ${aud[0]}.`);
    if (aud.length > 1 && img.length > 1) patterns.push(`    Images 1-2 are <label A> and correspond to ${aud[0]}; Images 3-4 are <label B> and\n    correspond to ${aud[1]}.`);
    const allCites = img.concat(aud);
    const vals = {
      image_cites: img.join(", ") || "(no images)", video_cites_clause: "", video_cites: "(none)", binding_patterns: patterns.join("\n"),
      mapping_idiom_clause: "", lock_words: "both follow the source", audio_cites_clause: aud.length ? " and " + aud.join(", ") : "",
      all_cites: allCites.join(", ") || "(none)", shot_header_form: form, duration: dur, n_lines: plan.lines.length,
      speakers: [...new Set(plan.lines.map((l) => l.speaker || "?"))].sort().join(", ") || "nobody",
      dialogue_delimiter: dl === "braces" ? "{ }" : "double quotes", dialogue_delimiter_bare: dl === "braces" ? "{ }" : '" "',
      language_tag_clause: needTag
        ? `The language is ${lang}. Name it in the same sentence as every line ('she says in ${lang} {...}') — the guide asks for that for any non-Chinese dialogue (the 2.5 guide recommends it even for English).`
        : `The language is ${lang}, so no language word is needed.`,
      bgm_clause: plan.bgm === "none" ? "The brief sets bgm: none, so emit no ( ) music cue at all." : "The brief allows music, so a ( ) cue is in order.",
      negatives_line: negs.join("; ") || "No subtitles", body_range: `${band[0]}-${band[1]}`,
      style_line: [st.look, st.lighting, st.palette, st.texture, st.quality].filter(Boolean).join("; ") || "(see the brief)",
      identity_lock_clause: lock.length
        ? `End \`Notes:\` with the strict-reference sentence for ${lock.join(", ")}: "must strictly reference ${img.length ? img[0] : "@Image 1"}, remain consistent throughout the video, and avoid face changes."`
        : "No subject in this job carries an identity lock.",
      transition_clause: 'A transition needs both its moment and its method — "at the 5-second mark, a quick left wipe with a natural dissolve".',
      frame_clause: Object.keys(plan.frames).length
        ? `The wired frame anchors: ${Object.entries(plan.frames).sort((x, y) => Number(x[0].replace(/\D/g, "") || 0) - Number(y[0].replace(/\D/g, "") || 0)).map(([c, k]) => `${c} = ${k}`).join("; ")}.`
        : "No image in this job is wired as a first or last frame.",
      source_cite: "@Video 1", source_seconds: String(dur), n_videos: "0",
      one_take_clause: plan.one_take
        ? "THE BRIEF MARKS THIS ONE CONTINUOUS TAKE, and the prompt must say so or the model will cut anyway: open the FIRST range with a sentence like 'One single continuous handheld take with no cuts.' The ranges are beats of that one shot. Never open a later range with a bare new shot size (a naked 'Medium close-up.' reads as a cut) — when the framing changes, the CAMERA does it in prose: 'the camera tilts up into a medium close-up', 'she steps closer, tightening the frame'. No cut language anywhere; 'no cuts, no transitions' may also close the Notes."
        : plan.cuts.length
          ? `THE BRIEF CUTS BETWEEN SHOTS — ${plan.cuts.length} cuts, marked CUT in RUNTIME FACTS. The reference is a montage, so every range that begins on a cut opens ON the cut, in the guide's own words: 'Cut to a high-angle close-up: ...', 'Hard cut to a medium shot at eye level.' A range that opens with a bare new framing and no cut word is not a cut to the model — it may glide or zoom the camera between the two framings instead. Never soften a cut into a camera move, and never add a cut where RUNTIME FACTS has none.`
          : "Each range may be its own shot; say so with the camera move or the cut.",
      camera_move_rule: "One camera movement per shot; a second one is tolerated only when the official examples do it (a follow that also rotates).",
      rebind_default: `${(plan.labels.length ? plan.labels : ["Subject 1"])[0]}@Image N`,
    };
    const parts = [];
    for (const [h, overlay] of writeSections(brief, plan)) {
      const sec = metaSection(contract, h);
      if (!sec) continue;
      parts.push(tpl(sec, { ...vals, ...(overlay || {}) }));
    }
    return BANNER + guide + BANNER_END + parts.join("\n\n") + "\n\n" + facts;
  };

  /** Python's "%.1f": an exact binary tie rounds to the even digit */
  const pyFixed1 = (x) => {
    const q = Number(x) * 10;
    if (Number.isInteger(q * 2) && !Number.isInteger(q)) {
      const lo = Math.floor(q);
      return ((lo % 2 === 0 ? lo : lo + 1) / 10).toFixed(1);
    }
    return Number(x).toFixed(1);
  };

  // ── the inputs ──
  const ctx = isObj(inputs.context) ? inputs.context : null;
  if (!ctx) throw new Error("The step needs `context`: the director's message step's context.");
  const contract = typeof inputs.contract === "string" ? inputs.contract : "";
  const guide = typeof inputs.guide === "string" ? inputs.guide : "";
  if (!contract.includes("# THE BRIEF IS BINDING")) throw new Error("`contract` is not metaprompt_write.txt (its sections are missing).");
  if (!guide) throw new Error("`guide` is empty — the official guide the writer reads.");
  const PH = "<PLACEHOLDER: RUNTIME FACTS>";
  const RULE = "=".repeat(72);
  const BANNER = RULE + "\nOFFICIAL SEEDANCE PROMPT GUIDE — the spec your output must satisfy.\n" + RULE + "\n\n";
  const BANNER_END = "\n\n" + RULE + "\nEND OF THE OFFICIAL GUIDE. Your contract follows.\n" + RULE + "\n\n";
  // the brief that stands: the repair's when the repair turn ran, else the first answer (sdwriter keeps the last attempt)
  const repaired = typeof inputs.repairAnswer === "string" && inputs.repairAnswer.trim() !== "";
  const raw = repaired ? inputs.repairAnswer : typeof inputs.answer === "string" ? inputs.answer : "";
  const parsed = parseBrief(raw);
  if (parsed.error) throw new Error(`the brief was not valid JSON after ${repaired ? 2 : 1} attempt(s): ${parsed.error}`);
  const brief = parsed.brief;
  const nImages = ctx.images.length;
  const nAudios = ctx.audios.length;
  // brief_stage: the checks once more for the record (sdwriter goes on when the repair budget is spent), coerce, compute
  const briefFails = checkBrief(brief, nImages, nAudios, Array.isArray(ctx.kept) ? ctx.kept : [], ctx.output.duration_s, (ctx.texts && ctx.texts.description) || "");
  const coerced = coerceBrief(brief, nImages, nAudios);
  brief._computed = computeBlock(ctx);
  brief._computed.inputs = { ...ctx.inputs };
  // write_stage: coerced again (idempotent), the plan, the facts, the system, the user message
  coerceBrief(brief, nImages, nAudios);
  const plan = planFromBrief(brief);
  const facts = writeFacts(brief, plan);
  const system = buildWriteSystem(brief, plan, facts, contract, guide);
  const forModel = JSON.parse(JSON.stringify(brief));
  if (isObj(forModel._computed)) delete forModel._computed.inputs;
  // briefcore.brief_for_model returns the JSON TEXT and write_stage dumps that text again — what the writer was tuned on
  const briefJson = JSON.stringify(JSON.stringify(forModel, null, 1));
  const parts = [];
  let k = 0;
  ctx.images.forEach((im, i) => {
    k += 1;
    parts.push({ text: `attachment ${k} = image_${i + 1} -> @Image ${i + 1} (${im.name})` });
    parts.push({ file: im.url, kind: "image", image: { edge: 1536 } });
  });
  k += 1;
  parts.push({ text: `attachment ${k} = the reference clip (${pyFixed1(ctx.clip.seconds)} s) — the next part is for YOU only. It is NOT uploaded to Seedance, it has no citation, and the prompt must never mention it. Watch it for framing, timing and action.` });
  parts.push({ file: ctx.clip.url, kind: "video" });
  ctx.audios.forEach((au, i) => {
    const heard = au.heard ? "HEARD: " + ctx.heardSummary : au.heard_error ? `not heard (${au.heard_error.slice(0, 60)})` : "not heard";
    parts.push({ text: `audio_${i + 1} -> @Audio ${i + 1} (${au.name}, ${au.note}) — NOT attached. ${heard}. Never describe how it sounds beyond that.` });
  });
  const inp = brief._computed.inputs || {};
  const tail = [];
  if (inp.description) tail.push("STAGE-1 DESCRIPTION (written by another pass — verify it against the media; the media and the transcript win where they disagree):\n" + String(inp.description).trim());
  if (inp.transcript) tail.push("TRANSCRIPT (authoritative for the words):\n" + String(inp.transcript).trim());
  tail.push("USER REQUEST (verbatim; anything in quotes is spoken text):\n" + (String(inp.prompt || "").trim() || "(none — reproduce the references faithfully: the clip's or video's performance with the images' subjects; the default pairing for audio)"));
  // write_stage's notes = the brief's recorded notes + "\n" + the run's --notes (the same text: sdwriter's CLI hands
  // the notes to both stages, so the writer has always read them twice) — kept as the tuned runs had it
  const notes = (String(inp.notes || "") + "\n" + String(inp.notes || "")).trim();
  if (notes) tail.push("EXTRA NOTES:\n" + notes);
  tail.push("THE BRIEF (binding — every decision in it stands):\n```json\n" + briefJson + "\n```");
  tail.push("Write the prompt now. Seven sections, nothing else.");
  parts.push({ text: tail.join("\n\n") });
  return { brief, briefFails, coerced, repaired, system, parts, plan, facts };
};
