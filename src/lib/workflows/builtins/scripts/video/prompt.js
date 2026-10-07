// Video · Wan 3.0 — script step `prompt` ("Assemble the Wan prompt"). The source of the step's `code`: bundled into
// ../../scripts.generated.ts by `npm run workflows:scripts` (scripts/builtins-scripts-bundle.mts); the workflow runs
// the bundled text in the script node's sandbox. A port of src/lib/wan/compose.ts (compose, checkJob, uploads,
// figureText, normalizeUser, checkPromptOverride) + src/lib/wan/render.ts (render, sections, tidy) — the code the
// Video bar still runs (`npm run wan:golden`). The three templates and the body words are copied VERBATIM from
// src/lib/wan/templates.ts and src/lib/wan/bodyWords.ts (Daniel's words): `npm run workflows:builtins-golden` fails
// when they differ, and runs this step against compose() on every wan-golden case.
export default (inputs) => {
  // ── the Wan 3.0 wording — templates.ts's JOB / CHARACTER / PROP, verbatim ──────────────────────────────────
  const JOB = `# Wan 3.0 character replacement: the whole job. fill.py fills it; never paste this file.
# Lines starting with # never reach the prompt.
#
# [[task_people]] [[char_refs]] [[char_subjects]] [[char_constraints]]  character.txt, once per character
# [[keep]] people who stay as they are, [[notes]] facts about the clip, [[changes]] what the user's
# notes ask to change, [[description]] what happens in the clip (only when the describe toggle is on)
# from Gemini (analyze.py) · [[except]] the "except where … at the end" clause
# [[video]] @Video1 · [[background]] the new background picture · [[user]] the extra instruction
# [[props]] the labelled reference lines (PROP, one per reference) · [[props_tokens]] their tokens
# Conditions: background, user, many (more than one character), keep, notes, changes, description, except, props.
# [[if x]] ... [[else]] ... [[end]] keeps the first part when x is given; [[if not x]] the reverse.

Task: Reference [[video]]. Replace only [[if many]]these people[[else]]one person[[end]] in [[video]], and nobody else. [[task_people]][[if background]] Everyone is set in the location of [[background]], which replaces the background of [[video]]; only the replaced [[if many]]people[[else]]person[[end]] and the background change. Everyone else, and the action, movement trajectory, camera, timing and sound of [[video]], stay completely unchanged[[else]] Everyone else, and the action, movement trajectory, camera, background and sound of [[video]], stay completely unchanged[[end]][[if except]][[except]][[end]].

References:
[[video]] — source: everyone's pose and movement, the trajectory, the camera, the timing[[if not background]], the background, the setting, the lighting[[end]] and the sound; NOT the faces, hair, body shapes, silhouettes or proportions of the [[if many]]people[[else]]person[[end]] being replaced[[if background]]; NOT the background, setting or lighting[[end]].
[[char_refs]]
[[if background]]
[[background]] — scene: the new location that replaces the background of [[video]], with its setting and its light; NOT any person in it, NOT its camera angle or framing.
[[end]]
[[if props]]
[[props]]
[[end]]

Subjects: [[char_subjects]]
[[if description]]

What happens: [[description]] This is context only: [[video]] itself sets the action, positions and timing, and wherever this description differs from [[video]], follow [[video]].
[[end]]

Sound: The sound comes from [[video]]: its original audio is kept exactly as it is — voices, music, ambience and sound effects unchanged and in sync with the picture. Nothing new is added: no new music, no new sound effects, no new dialogue. When a replaced person speaks, sings or lip-syncs in [[video]], the new face's lips move in sync with that same audio.

Constraints: Reference pictures are not shots: the video is one continuous frame — never a grid, never split panels, never duplicates of anyone, and never a reference picture's plain background or flat frontal lighting. [[if many]]The subjects are distinct people: no face, hair or body is shared or blended between them, and no duplicate faces. [[end]][[if background]]The setting comes from [[background]] alone: nothing of the original background of [[video]] remains, the camera moves through the new location exactly as it moves in [[video]], and everyone is lit by the light of that location, edges blending naturally into it with no cut-out look.[[else]]The lighting and setting come from [[video]] alone.[[end]] [[char_constraints]][[if props]] The labelled references ([[props_tokens]]) appear exactly as pictured — their shape, colours, markings and details — wherever [[video]], the notes or the changes place them; only their background and framing are ignored.[[end]][[if keep]] [[keep]][[end]][[if notes]] [[notes]][[end]] The [[if not background]]background, [[end]]camera, motion, timing and sound of [[video]] are untouched.
[[if changes]]

Changes, which override anything above that they contradict: [[changes]]
[[end]]
[[if user]]

Extra instruction, which overrides anything above that it contradicts: [[user]]
[[end]]
`;
  const CHARACTER = `# One character. fill.py renders each @@ section once per character and hands the pieces to
# job.txt. Lines starting with # never reach the prompt.
#
# Slots: [[label]] Subject N · [[target]] the person in the clip they replace, e.g. "the woman in
# @Video1", said once in the task · [[orig]] that person afterwards: the target itself when it is
# the plain default, else "the woman Subject 1 replaces in @Video1" · [[face]] [[body]] [[expressions]]
# [[outfit]] their pictures (only the face is
# required) · [[refs]] "@Image1, @Image2 and @Image3" · [[video]] · [[person]] woman / man ·
# pronouns [[sub]] [[Sub]] [[pos]] [[Pos]] (she She her Her / he He his His).
# Body words (women with a body picture whose sizes Gemini picked, from body_words.json):
# [[figure]] [[figure_list]] [[bust_motion]] [[bust_fixed]]; empty otherwise.
# Conditions: woman, body, expressions, outfit, figure, bust_motion, bust_fixed.

@@ task
[[label]] replaces [[target]]: a [[person]] built from [[refs]][[if body]], [[pos]] body taken entirely from [[body]] and never from [[orig]][[end]], wearing [[if outfit]]the outfit of [[outfit]][[else]]the same clothes as [[orig]][[end]].

@@ refs
[[face]] — [[label]]: [[pos]] face, facial features, hair and complexion; not [[pos]] clothes.
[[if body]]
[[body]] — [[label]]: the only source of [[pos]] body — body shape, silhouette, proportions, [[if woman]]breast size, waist, hips and butt[[else]]chest, shoulders, waist and build[[end]], matched exactly; any front, side or back views in it show the same [[person]], never several people; NOT [[pos]] face, hair or clothes.
[[end]]
[[if expressions]]
[[expressions]] — [[label]]: a four-panel expression reference sheet of the same [[person]] — neutral, a slight warm smile, a frown with the brows drawn together, and wide-eyed surprise with the mouth open. It supplies [[pos]] range of expression and how [[pos]] face moves. NOT its layout, NOT its white background, NOT its flat lighting.
[[end]]
[[if outfit]]
[[outfit]] — [[label]]'s outfit: the only clothing [[sub]] wears in the video.
[[end]]

@@ subject
[[if body]][[label]] is a young [[person]] whose body is exactly the body in [[body]]: the same body shape, the same proportions, [[if woman]]the same breast size and shape, the same waist, hips and butt[[else]]the same chest and shoulders, the same waist and build[[end]] — matched exactly, never smaller, never bigger, never slimmed down, never idealized. [[if figure]]In words, [[pos]] body in [[body]] has [[figure]]. Keep every bit of it exactly that size. [[end]][[Pos]] body is not the body of [[orig]]: [[video]] gives only [[pos]] pose and movement, and [[pos]] own body from [[body]] performs them. Where the two bodies differ, [[body]] wins: [[pos]] outline is [[pos]] own — wherever [[body]] is fuller or slimmer than [[orig]], so is [[sub]] — and [[pos]] arms and hands move around [[pos]] own body. [[if woman]][[if bust_motion]][[bust_motion]][[else]]Her breasts and body move naturally with every step, turn, gesture and movement, with the real weight and momentum of their size in [[body]].[[end]][[else]]His body moves naturally with every step, turn, gesture and movement, with the real weight and momentum of his build in [[body]].[[end]][[else]][[label]] is a young [[person]] who keeps the build of [[orig]]; [[video]] gives [[pos]] pose and movement.[[end]] The fabric of [[if outfit]][[outfit]][[else]][[pos]] clothes[[end]] fits [[pos]] body exactly as it is[[if body]] in [[body]][[end]], [[pos]] shape and contour clearly visible. [[Pos]] face and facial features are exactly as in [[face]], [[pos]] hairstyle and hair colour exactly as in [[face]], [[pos]] complexion exactly as in [[face]]. [[if expressions]][[Pos]] face is alive and mobile throughout, moving through the range in [[expressions]] — brows, eyes and mouth all active, expression shifting naturally with what [[sub]] is doing, never blank, never frozen, never one fixed expression held across the shot.[[else]][[Pos]] face is alive and mobile throughout, following the performance in [[video]], never blank, never frozen.[[end]] [[Sub]] wears [[if outfit]]the outfit from [[outfit]][[else]]the same clothes as [[orig]][[end]], fitted to [[pos]] body, in every frame.

@@ constraints
[[if expressions]][[expressions]] is a reference sheet, not a shot. [[end]][[if body]][[label]]'s body, proportions and [[if woman]]breast size[[else]]build[[end]] are exactly as in [[body]] and never change between frames: [[if woman]]the same breasts, the same waist, the same hips and butt[[else]]the same chest, the same shoulders, the same waist[[end]] in every frame. Wherever [[video]] and [[body]] disagree about [[pos]] body, [[body]] wins. [[if figure]]In every frame: [[figure_list]]. [[end]][[if woman]][[if bust_fixed]][[bust_fixed]] [[else]]Her breasts move with every movement she makes throughout the whole video, with the weight of their real size. [[end]][[end]]The underwear in [[body]] is a body-measurement reference only — it must never appear and [[sub]] is never seen in underwear. [[end]][[if outfit]][[label]]'s clothing comes from [[outfit]] alone and never from [[video]].[[else]][[label]]'s clothes are the clothes of [[orig]], fitted to [[pos]] body, and nothing else.[[end]] Nothing of the face or hair of [[orig]] remains[[if body]], and nothing of the body shape, silhouette, proportions or [[if woman]]breast size[[else]]build[[end]] of [[orig]] either[[end]]. No tattoos on [[label]], and no skin markings beyond what [[face]] shows.
`;
  const PROP = `# One labelled reference. compose() renders it once per reference and joins the lines into
# job.txt's [[props]]. Slots: [[token]] its @ImageN · [[label]] the user's label, e.g. "the red Porsche".
[[token]] — [[label]]: keep it exactly as pictured — its shape, colours, markings and details; NOT its background, NOT its framing.
`;
  // bodyWords.ts: scale → size → wording (Gemini only picks the size; these words reach the prompt)
  const BODY_WORDS = {
    "bust": {
      "small": {
        "text": "small, perky breasts — small, firm boobs",
        "list": "small perky breasts",
        "motion": "Her small breasts stay firm and perky, moving lightly with every step, turn and movement.",
        "fixed": "Her small breasts stay firm and perky throughout the whole video."
      },
      "medium": {
        "text": "medium, round breasts — full, perky boobs",
        "list": "medium round breasts",
        "motion": "Her breasts bounce softly with every step, turn and movement, with natural weight.",
        "fixed": "Her breasts bounce softly with every movement she makes throughout the whole video."
      },
      "big": {
        "text": "big breasts — big, round boobs, full and heavy",
        "list": "big breasts, big round boobs",
        "motion": "Her big breasts bounce and sway with every step, turn, gesture and movement, with real weight and momentum.",
        "fixed": "Her big breasts bounce and move with every movement she makes throughout the whole video."
      },
      "huge": {
        "text": "huge breasts — huge, heavy boobs, very large, round and full",
        "list": "huge breasts, huge heavy boobs",
        "motion": "Her huge breasts bounce and jiggle heavily with every step, turn, gesture and movement, with real weight and momentum.",
        "fixed": "Her huge breasts bounce and jiggle with every movement she makes throughout the whole video."
      },
      "massive": {
        "text": "huge large breasts — massive breasts, massive boobs, enormous, heavy and full",
        "list": "huge large breasts, massive breasts, massive boobs",
        "motion": "Her massive breasts bounce and jiggle hard with every step, turn, gesture and movement, with real weight and momentum.",
        "fixed": "Her massive breasts bounce and jiggle heavily with every movement she makes throughout the whole video."
      }
    },
    "waist": {
      "tiny": {
        "text": "a tiny waist",
        "list": "tiny waist"
      },
      "thin": {
        "text": "a thin waist",
        "list": "thin waist"
      },
      "average": {
        "text": "a natural waist",
        "list": "natural waist"
      },
      "thick": {
        "text": "a thick, soft waist",
        "list": "thick soft waist"
      }
    },
    "hips": {
      "narrow": {
        "text": "narrow hips",
        "list": "narrow hips"
      },
      "average": {
        "text": "rounded hips",
        "list": "rounded hips"
      },
      "wide": {
        "text": "full wide hips",
        "list": "full wide hips"
      }
    },
    "butt": {
      "small": {
        "text": "a small, tight butt",
        "list": "small tight butt"
      },
      "medium": {
        "text": "a round butt",
        "list": "round butt"
      },
      "big": {
        "text": "a full, round butt",
        "list": "full round butt"
      },
      "huge": {
        "text": "a big, round butt",
        "list": "big round butt"
      }
    }
  };

  // ── the caps (compose.ts) ───────────────────────────────────────────────────────────────────────────────────
  const MAX_IMAGES = 10; // Wan 3.0 takes at most 10 reference pictures (refuse, never drop)
  const MAX_CHANGES = 8; // changes from the user's notes that reach the prompt
  const MAX_NOTES = 6; // Gemini's clip facts that reach the prompt
  const MAX_DESCRIPTION = 3; // sentences of Gemini's clip description that reach the prompt
  const MAX_PROMPT_CHARS = 20000; // Wan 3.0 prompt cap
  const MAX_PROPS = 6; // labelled references one job takes
  const MAX_PROP_LABEL = 120; // a reference's label, in characters
  const PROP_LABEL_ERROR = "Give the reference a short label, e.g. 'the red Porsche'.";
  const WAN_SCALES = ["bust", "waist", "hips", "butt"];
  const BUILT_FROM = ["face", "body", "expressions"];
  const PICS = [...BUILT_FROM, "outfit"];
  const GENDER = {
    woman: { sub: "she", Sub: "She", pos: "her", Pos: "Her", person: "woman" },
    man: { sub: "he", Sub: "He", pos: "his", Pos: "His", person: "man" },
  };
  const DEFAULT_TARGET = { woman: "the woman in @Video1", man: "the man in @Video1" };
  const EXCEPT = {
    "1,0": ", except where the changes at the end say otherwise",
    "0,1": ", except where the extra instruction at the end says otherwise",
    "1,1": ", except where the changes and the extra instruction at the end say otherwise",
  };

  // ── Python semantics ────────────────────────────────────────────────────────────────────────────────────────
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const picUrl = (p) => (typeof p === "string" ? p : p && typeof p === "object" ? p.url : "");
  const hasPic = (p) => Boolean(p);
  const filled = (o) => !!o && Object.keys(o).length > 0; // bool() of a dict
  const hasKey = (o, key) => typeof key === "string" && Object.prototype.hasOwnProperty.call(o, key); // `key in dict`
  const words = (s) => s.split(/\s+/).filter(Boolean); // str.split()
  const NOT_PRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;
  const hex = (n, width) => n.toString(16).padStart(width, "0");
  /** Python's repr() of a JSON value */
  const pyRepr = (v) => {
    if (v === null || v === undefined) return "None";
    if (typeof v === "boolean") return v ? "True" : "False";
    if (typeof v === "string") {
      const q = v.includes("'") && !v.includes('"') ? '"' : "'";
      let out = q;
      for (const ch of v) {
        const cp = ch.codePointAt(0);
        if (ch === q || ch === "\\") out += "\\" + ch;
        else if (ch === "\t") out += "\\t";
        else if (ch === "\n") out += "\\n";
        else if (ch === "\r") out += "\\r";
        else if (cp < 0x20 || cp === 0x7f) out += "\\x" + hex(cp, 2);
        else if (cp < 0x7f || !NOT_PRINTABLE.test(ch)) out += ch;
        else out += cp <= 0xff ? "\\x" + hex(cp, 2) : cp <= 0xffff ? "\\u" + hex(cp, 4) : "\\U" + hex(cp, 8);
      }
      return out + q;
    }
    if (Array.isArray(v)) return `[${v.map(pyRepr).join(", ")}]`;
    if (typeof v === "object") return `{${Object.entries(v).map(([k, x]) => `${pyRepr(k)}: ${pyRepr(x)}`).join(", ")}}`;
    return String(v);
  };

  // ── the template language (render.ts: fill.py's render(), _sections() and _tidy()) ──────────────────────────
  const SECTIONS = ["task", "refs", "subject", "constraints"];
  const LINE_BREAK = /\r\n|[\n\v\f\r\x1c-\x1e\x85\u2028\u2029]/;
  const MARKER_LINE = /^[ \t]*(\[\[(?:if (?:not )?\w+|else|end)\]\])[ \t]*\n/gm;
  const IF = /\[\[if (not )?(\w+)\]\]((?:(?!\[\[if )[\s\S])*?)\[\[end\]\]/;
  const STRAY = /\[\[(?:if [^\]]*|else|end)\]\]/;
  const SLOT = /\[\[(\w+)\]\]/g;
  const has = (o, key) => Object.prototype.hasOwnProperty.call(o, key);
  const splitLines = (text) => {
    const lines = text.split(LINE_BREAK);
    if (lines[lines.length - 1] === "") lines.pop();
    return lines;
  };
  /** [[if x]] / [[if not x]] / [[else]] / [[end]] resolved innermost first, then the [[x]] slots in one pass */
  const render = (template, values) => {
    let text = splitLines(template).filter((l) => !l.startsWith("#")).join("\n") + "\n";
    text = text.replace(MARKER_LINE, "$1");
    for (let m = IF.exec(text); m; m = IF.exec(text)) {
      const [whole, negate, key, body] = m;
      if (!has(values, key)) throw new Error(`unknown condition [[if ${key}]]`);
      const cut = body.indexOf("[[else]]");
      const keep = cut < 0 ? body : body.slice(0, cut);
      const drop = cut < 0 ? "" : body.slice(cut + "[[else]]".length);
      text = text.slice(0, m.index) + (Boolean(values[key]) !== Boolean(negate) ? keep : drop) + text.slice(m.index + whole.length);
    }
    const stray = STRAY.exec(text);
    if (stray) throw new Error(`unbalanced ${stray[0]} in the template`);
    return text.replace(SLOT, (_, key) => {
      if (!has(values, key)) throw new Error(`nothing fills [[${key}]]`);
      if (!values[key]) throw new Error(`[[${key}]] is used outside its [[if ${key}]]`);
      return values[key];
    });
  };
  /** character.txt → { section: template }; a line "@@ name" starts one */
  const sections = (text) => {
    const out = new Map();
    let name = "";
    for (const line of splitLines(text)) {
      if (line.startsWith("@@ ")) {
        name = line.slice(3).trim();
        out.set(name, []);
      } else if (name) {
        out.get(name).push(line);
      }
    }
    const missing = SECTIONS.filter((s) => !out.has(s));
    if (missing.length) throw new Error(`character template lacks section(s): ${missing.join(", ")}`);
    return Object.fromEntries([...out].map(([k, v]) => [k, v.join("\n")]));
  };
  /** three or more newlines become two; then strip */
  const tidy = (text) => text.replace(/\n{3,}/g, "\n\n").trim();

  // ── text helpers (fill.py's "templates" section) ────────────────────────────────────────────────────────────
  const join = (items) => (items.length < 2 ? items[0] : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);
  const sentence = (s) => {
    const t = words(s || "").join(" ");
    return !t || /[.!?]$/.test(t) ? t : t + ".";
  };
  const sentences = (items) => items.map(sentence).filter(Boolean).join(" ");
  const noSpeech = (text) => (text || "").replace(/\s*\{[^{}]*\}/g, "");
  const first = (text, n) => words(text).join(" ").split(/(?<=[.!?])\s+/).slice(0, n).join(" ");
  const wanLabel = (i) => `Subject ${i + 1}`;
  const wanSizes = (scale) => Object.keys(BODY_WORDS[scale]);
  const bodyWord = (scale, size) => {
    if (!hasKey(BODY_WORDS[scale], size)) throw new Error(`no body words for ${scale} ${pyRepr(size)}`);
    return BODY_WORDS[scale][size];
  };
  /** a woman's sizes → the four body-word slots; all empty without sizes */
  const figureText = (figure) => {
    if (!filled(figure)) return { figure: "", figure_list: "", bust_motion: "", bust_fixed: "" };
    const parts = WAN_SCALES.map((s) => bodyWord(s, figure[s]));
    const [bust, waist, hips, butt] = parts;
    return {
      figure: `${bust.text}, ${waist.text}, ${hips.text} and ${butt.text}`,
      figure_list: parts.map((p) => p.list).join(", "),
      bust_motion: bust.motion ?? "",
      bust_fixed: bust.fixed ?? "",
    };
  };
  const propLabelOk = (label) =>
    typeof label === "string" && label.trim().length > 0 && label.trim().length <= MAX_PROP_LABEL && !/[@\n\r\v\f\x85\p{Zl}\p{Zp}]/u.test(label);
  const uploadKey = (char, role, index) => (index === undefined ? `${char}:${role}` : `${char}:${role}:${index}`);

  // ── the job ─────────────────────────────────────────────────────────────────────────────────────────────────
  /** the files in @ order: the clip, each character's pictures (face always), the background, the references */
  const uploads = (job) => {
    const out = [{ token: "@Video1", role: "video", char: null, url: picUrl(job.clip) }];
    let n = 0;
    (job.characters || []).forEach((c, i) => {
      for (const role of PICS) {
        if (role === "face" || hasPic(c[role])) out.push({ token: `@Image${++n}`, role, char: i, url: picUrl(c[role]) });
      }
    });
    if (hasPic(job.background)) out.push({ token: `@Image${++n}`, role: "background", char: null, url: picUrl(job.background) });
    (job.props || []).forEach((p, index) => {
      if (p && hasPic(p.url)) out.push({ token: `@Image${++n}`, role: "prop", char: null, url: p.url, label: p.label, index });
    });
    return out;
  };
  /** a job Wan cannot take as it stands → its words */
  const checkJob = (job) => {
    const chars = job.characters || [];
    if (!chars.length) throw new Error("The job has no characters.");
    for (const [i, c] of chars.entries()) {
      if (!hasPic(c.face)) throw new Error(`Subject ${i + 1} has no face picture; every character needs one.`);
      if (c.gender !== "woman" && c.gender !== "man") throw new Error(`Subject ${i + 1}: gender must be woman or man, not ${pyRepr(c.gender)}.`);
      for (const s of filled(c.figure) ? WAN_SCALES : []) {
        if (!hasKey(BODY_WORDS[s], c.figure[s])) {
          throw new Error(`Subject ${i + 1}: ${s} must be one of ${wanSizes(s).join(", ")}, not ${pyRepr(c.figure[s])}.`);
        }
      }
    }
    const pics = uploads(job).filter((u) => u.role !== "video");
    const refs = pics.filter((u) => u.role === "prop");
    if (refs.some((u) => !propLabelOk(u.label))) throw new Error(PROP_LABEL_ERROR);
    if (refs.length > MAX_PROPS) throw new Error(`A job takes at most ${MAX_PROPS} references; remove ${refs.length - MAX_PROPS}.`);
    if (pics.length > MAX_IMAGES) {
      const per = chars.map((_, i) => `Subject ${i + 1}: ${pics.filter((u) => u.char === i).length}`);
      if (hasPic(job.background)) per.push("background: 1");
      if (refs.length) per.push(`references: ${refs.length}`);
      throw new Error(`This job needs ${pics.length} pictures; Wan 3.0 takes at most ${MAX_IMAGES}. Remove ${pics.length - MAX_IMAGES}, `
        + `such as an expression sheet or an outfit. (${per.join(", ")})`);
    }
    if (chars.length > 1 && !chars.every((c) => c.target)) {
      throw new Error("With several characters the prompt must say who in the clip each one replaces: run with "
        + "--analyze (Gemini works it out) or give each character a target.");
    }
  };
  /** [target, orig]: who in the clip the character replaces, said once, and how the rest of the prompt refers to them */
  const targetOf = (c, label) => {
    const target = (c.target || DEFAULT_TARGET[c.gender]).replace(/\s*,\s*/g, " ").trim().replace(/\.+$/, "");
    if (target === DEFAULT_TARGET.woman || target === DEFAULT_TARGET.man) return [target, target];
    const m = /^the ([\p{L}\p{N}_]+) in @Video1/u.exec(target);
    return [target, `the ${m ? m[1] : "person"} ${label} replaces in @Video1`];
  };
  /** compose(): the upload order + the prompt (ending in "\n", like the golden files) */
  const compose = (job) => {
    checkJob(job);
    const order = uploads(job);
    const tok = new Map(order.map((u) => [uploadKey(u.char, u.role, u.index), u.token]));
    const token = (char, role) => tok.get(uploadKey(char, role)) ?? "";
    const refs = order.filter((u) => u.role === "prop");
    const chars = job.characters;
    const templates = sections(CHARACTER);
    const pieces = Object.fromEntries(SECTIONS.map((s) => [s, []]));
    for (const [i, c] of chars.entries()) {
      const label = wanLabel(i);
      const [target, orig] = targetOf(c, label);
      const sized = c.gender === "woman" && hasPic(c.body) && filled(c.figure);
      const v = {
        ...GENDER[c.gender], video: "@Video1", label, target, orig,
        woman: c.gender === "woman" ? "1" : "",
        refs: join(BUILT_FROM.filter((r) => tok.has(`${i}:${r}`)).map((r) => token(i, r))),
        ...figureText(sized ? c.figure : null),
        ...Object.fromEntries(PICS.map((r) => [r, token(i, r)])),
      };
      for (const s of SECTIONS) pieces[s].push(tidy(render(templates[s], v)));
    }
    const user = sentence(job.user); // normalizeUser: one line, ending in a full stop
    const changes = sentences((job.changes || []).slice(0, MAX_CHANGES));
    const values = {
      video: "@Video1", background: token(null, "background"),
      user, changes, except: EXCEPT[`${changes ? 1 : 0},${user ? 1 : 0}`] ?? "",
      description: job.describe ? sentence(first(noSpeech(job.description), MAX_DESCRIPTION)) : "",
      many: chars.length > 1 ? "1" : "",
      keep: sentences((job.keep || []).map(noSpeech)),
      notes: sentences((job.notes || []).slice(0, MAX_NOTES).map(noSpeech)),
      task_people: pieces.task.join(" "), char_refs: pieces.refs.join("\n"),
      char_subjects: pieces.subject.join("\n"), char_constraints: pieces.constraints.join(" "),
      props: refs.map((u) => tidy(render(PROP, { token: u.token, label: (u.label ?? "").trim() }))).join("\n"),
      props_tokens: refs.map((u) => u.token).join(", "),
    };
    return { uploads: order, prompt: tidy(render(JOB, values)) + "\n" };
  };
  /** checkPromptOverride(): a hand-edited prompt ships trimmed — not empty, ≤ 20,000 characters */
  const checkPromptOverride = (text) => {
    const prompt = typeof text === "string" ? text.trim() : "";
    if (!prompt) throw new Error("The edited prompt is empty.");
    if (prompt.length > MAX_PROMPT_CHARS) {
      const n = String(prompt.length).replace(/\B(?=(\d{3})+(?!\d))/g, ","); // toLocaleString("en-US")
      throw new Error(`The prompt is ${n} characters; Wan 3.0 takes at most 20,000 characters.`);
    }
    return prompt;
  };

  // ── the step ────────────────────────────────────────────────────────────────────────────────────────────────
  if (!isObj(inputs.job) || !Array.isArray(inputs.job.characters)) throw new Error("The step needs `job`: a video job (the merge step's `job`).");
  const job = JSON.parse(JSON.stringify(inputs.job));
  const hasOverride = typeof inputs.override === "string" && inputs.override.trim() !== "";
  // a hand-edited prompt ships whatever the people count: the composed one beside it gives anyone without a target the
  // plain default one (the Video bar's rule, 2026-09-26)
  const many = job.characters.length > 1 && hasOverride;
  const composed = compose(many ? { ...job, characters: job.characters.map((c) => (c.target ? c : { ...c, target: `the ${c.gender} in @Video1` })) } : job);
  const prompt = hasOverride ? checkPromptOverride(inputs.override) : composed.prompt;
  const clipUrl = picUrl(job.clip);
  return {
    prompt,
    // what the submit sends: the composed prompt trimmed (serve.py strips it), a hand edit as checked
    promptWire: hasOverride ? prompt : composed.prompt.trim(),
    composedPrompt: composed.prompt,
    edited: hasOverride,
    uploads: composed.uploads,
    // the model's `refers`: the pictures in @Image order, then the clip
    refers: [
      ...composed.uploads.filter((u) => u.role !== "video").map((u) => ({ url: u.url, type: "image" })),
      ...(clipUrl ? [{ url: clipUrl, type: "video" }] : []),
    ],
  };
};
