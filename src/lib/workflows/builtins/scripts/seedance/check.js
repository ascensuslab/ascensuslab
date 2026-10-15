// Video · Seedance 2.5 — script step `check` ("Check the prompt"): the structural half of sdwriter's validator
// (validate.py validate_seedance), on the patched prompt, free and before anything is paid. FAILS (the run stops with
// the words; edit the prompt or the notes and run again): the seven sections present and in order (ch 1, 3), no leaked
// scaffolding (ch 4), every wired reference cited and none beyond them (ch 10, 11), every planned subject label used
// and defined (ch 17), whole-second ranges from 0 that tile the length (ch 27, 30), one continuous take stated when the
// brief is one take (ch 37), the cuts written as cuts when the brief cuts (ch 39), every planned line present
// verbatim and in order, none unplanned (ch 40, 41), a line attributed to the wrong person on screen, balanced braces
// (ch 44). WARNINGS ride on the step (`warnings`): a line whose speaker is not named before it, cut language in a one-take
// prompt (ch 36), the word band (ch 56). The human reading the prompt is the validator (handoff §6 rule 1); this catches
// what a script can. A hand-written prompt (`edited`) is checked on what the run knows without the brief: the sections,
// the ranges, the citations. Bundled into ../../scripts.generated.ts by `npm run workflows:scripts`.
export default (inputs) => {
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const SECTIONS = ["Asset bindings", "Summary", "Subjects", "Style", "Shot list", "Sound", "Notes"];
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pyRepr = (s0) => {
    const s = String(s0);
    const q = s.includes("'") && !s.includes('"') ? '"' : "'";
    return q + s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").split(q).join(`\\${q}`) + q;
  };
  const splitSections = (text) => {
    const alt = SECTIONS.map(reEsc).join("|");
    const pat = new RegExp(`^[ \\t]*(${alt})[ \\t]*:[ \\t]*$|^[ \\t]*(${alt})[ \\t]*:[ \\t]*(\\S.*)$`, "gim");
    const marks = [];
    for (const m of text.matchAll(pat)) {
      const raw = m[1] || m[2];
      const name = SECTIONS.find((s) => s.toLowerCase() === raw.toLowerCase()) || raw;
      marks.push([m.index, m.index + m[0].length, name, m[3] || ""]);
    }
    const out = {};
    const order = [];
    marks.forEach(([, e, name, inline], i) => {
      const stop = i + 1 < marks.length ? marks[i + 1][0] : text.length;
      out[name] = (inline + "\n" + text.slice(e, stop)).trim();
      order.push(name);
    });
    return { sec: out, order };
  };
  const blankSpoken = (text, delim) => (delim === "braces" ? text.replace(/\{[^{}]{0,400}\}/g, "{ }") : text.replace(/"[^"\n]{0,400}"/g, '" "')).replace(/【[^】]{0,200}】/g, "【】");
  const ASSET_CITE = /(?<![A-Za-z0-9_])@?\s?\[?\s?(Image|Video|Audio)\s*[_ ]?\s*(\d{1,2})\b/gi;
  const RANGE_CITE = /(?<![A-Za-z0-9_])@?\s?\[?\s?(Image|Video|Audio)s\s*(\d{1,2})\s*(?:-|–|to|through)\s*(\d{1,2})\b/gi;
  const SCAFFOLD = /```|%\([a-z_]+\)s|<PLACEHOLDER|\[STYLE\]|\[SUBJECT\]|\[ACTION\]|<Subject\s*\d|<Picture\s*\d|<Video\s*_?\s*\d|<Image\s*_?\s*\d|<Audio\s*_?\s*\d|<\/?d>|\(S\d\)|\bfully_preserved\b|\bpartially_preserved\b|\battribute_transfer\b/i;
  const SHOT_HEAD = /^[ \t]*(?:\[?\s*shot\s*(\d+)\s*\]?)?[ \t]*(?:[([]?\s*(?:(\d+)\s*:)?(\d+)\s*(?:s|sec|seconds)?\s*[-‐-―–—]\s*(?:(\d+)\s*:)?(\d+)\s*(?:s|sec|seconds)?\s*[)\]]?)?[ \t]*[:：]/i;
  const ONE_TAKE = /\b(?:one|single)[- ](?:shot|take)\b|\bone continuous\b|\bsingle continuous\b|\bno cuts\b|\bcontinuous (?:take|shot)\b|\bunbroken\b/i;
  const CUT_LANG = /\bcuts?\s+to\b|\bcut\s+in\b|\bhard cut\b|\bthe shot changes\b|\bjump[- ]cut\b|\bmatch cut\b|\bsmash cut\b|\bquick cut\b|\bcut at the\b|\bcuts? (?:in )?between\b|\bcross-?fade\b|\bwipe\b|\bdissolve\b/i;
  const looseEq = (a, b) => {
    const na = String(a || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").split(/\s+/).filter(Boolean);
    const nb = String(b || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").split(/\s+/).filter(Boolean);
    return na.length > 0 && na.join(" ") === nb.join(" ");
  };

  const text = typeof inputs.prompt === "string" ? inputs.prompt : "";
  if (!text.trim()) throw new Error("No prompt to check.");
  const plan = isObj(inputs.plan) ? inputs.plan : null;
  const edited = inputs.edited === true || !plan;
  const assets = isObj(inputs.assets) ? inputs.assets : {};
  const fails = [];
  const warns = [];
  const bad = (n, msg) => fails.push(`ch ${n}: ${msg}`);
  const warn = (n, msg) => warns.push(`ch ${n}: ${msg}`);
  const delim = plan && plan.delimiter === "quotes" ? "quotes" : "braces";
  const { sec, order } = splitSections(text);
  const prose = blankSpoken(text, delim);

  // band 1: the document
  const missing = SECTIONS.filter((s) => !(s in sec));
  if (missing.length) bad(1, `missing section(s): ${missing.join(", ")}`);
  else if (order.join("|") !== SECTIONS.join("|")) bad(1, `sections out of order: got ${order.join(" -> ")}, want ${SECTIONS.join(" -> ")}`);
  for (const s of SECTIONS) if (s in sec && !sec[s].trim()) bad(3, `section ${pyRepr(s)} is empty`);
  const sc = SCAFFOLD.exec(text);
  if (sc) bad(4, `leaked scaffolding or a placeholder label: ${pyRepr(sc[0].slice(0, 40))} — cite assets as @Image N / @Audio N (angle brackets are the sound-effect delimiter)`);

  // band 2: the references — the wired ones (the plan's citations; a hand-written prompt: the run's files)
  const want = new Set(
    plan && isObj(plan.citations)
      ? Object.values(plan.citations)
      : [...(Array.isArray(assets.images) ? assets.images : []).map((_, i) => `@Image ${i + 1}`), ...(isObj(assets.voice) ? ["@Audio 1"] : [])],
  );
  const seen = new Map();
  for (const m of prose.matchAll(ASSET_CITE)) {
    const token = `@${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${Number(m[2])}`;
    seen.set(token, (seen.get(token) || 0) + 1);
  }
  for (const m of prose.matchAll(RANGE_CITE)) {
    const a = Number(m[2]);
    const b = Number(m[3]);
    for (let k = Math.min(a, b); k <= Math.max(a, b); k++) {
      const token = `@${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${k}`;
      seen.set(token, (seen.get(token) || 0) + 1);
    }
  }
  for (const token of [...want].sort()) if (!seen.has(token)) bad(10, `${token} is supplied but never cited in the prompt — every wired asset must be bound in the text`);
  for (const token of [...seen.keys()].sort()) {
    if (want.has(token)) continue;
    if (token.startsWith("@Video")) bad(20, `${token} is cited but no reference video is sent — the clip is never uploaded; describe what it shows in words`);
    else {
      const kind = token.split(" ")[0].slice(1);
      bad(11, `${token} is cited but only ${[...want].filter((t) => t.startsWith("@" + kind)).length} ${kind.toLowerCase()} reference(s) exist`);
    }
  }
  const subjectsSec = sec.Subjects || "";
  if (plan) {
    for (const lab of Array.isArray(plan.labels) ? plan.labels : []) {
      if (!lab) continue;
      const uses = (text.match(new RegExp(reEsc(lab), "g")) || []).length;
      if (!uses) bad(17, `subject label ${pyRepr(lab)} is planned but never appears`);
      else if (!subjectsSec.includes(lab)) bad(17, `subject label ${pyRepr(lab)} is used ${uses} time(s) but never defined in Subjects:`);
    }
  }

  // band 4: the timeline — whole-second ranges tiling 0..duration
  const body = sec["Shot list"] || "";
  const heads = [];
  for (const ln of body.split("\n")) {
    const m = SHOT_HEAD.exec(ln);
    if (m && (m[1] || m[3])) heads.push([m, ln]);
  }
  // the length the ranges must tile: the brief's plan length; a hand-written prompt: the run's (auto = the clip's, 4–30 s)
  const pyRound = (x) => {
    const f = Math.floor(x);
    const d = x - f;
    return d > 0.5 ? f + 1 : d < 0.5 ? f : f % 2 === 0 ? f : f + 1;
  };
  const asked = inputs.duration;
  const clipSeconds = typeof inputs.clipSeconds === "number" ? inputs.clipSeconds : 0;
  const runLength = asked === undefined || asked === null || asked === "" || asked === "auto" ? (clipSeconds ? pyRound(clipSeconds) : 0) : Math.trunc(Number(asked));
  const dur = plan && plan.duration ? Math.trunc(Number(plan.duration)) : runLength ? Math.min(Math.max(runLength, 4), 30) : 0;
  const spans = heads.filter(([m]) => m[3] !== undefined).map(([m, ln]) => [Number(m[3]) + (m[2] ? Number(m[2]) * 60 : 0), Number(m[5]) + (m[4] ? Number(m[4]) * 60 : 0), ln.trim().slice(0, 48)]);
  if (!spans.length) bad(30, "Seedance 2.5 wants a timestamped timeline; no `N-Ms:` shot ranges found");
  else {
    if (spans[0][0] !== 0) bad(30, `the timeline starts at ${spans[0][0]}s, not 0s`);
    spans.forEach(([a, b, lab], i) => {
      if (b <= a) bad(30, `range ${pyRepr(lab)} does not move forward`);
      if (i) {
        const pb = spans[i - 1][1];
        if (a > pb) bad(30, `gap between ${pb}s and ${a}s — the guide: avoid gaps such as '0-3s... 5-6s...'. A gap is time the model fills freely.`);
        else if (a < pb) bad(30, `ranges overlap: ${pyRepr(lab)} starts at ${a}s but the previous ends at ${pb}s`);
      }
    });
    if (dur && spans[spans.length - 1][1] !== dur) bad(27, `the timeline ends at ${spans[spans.length - 1][1]}s but the target duration is ${dur}s`);
  }
  if (plan && plan.one_take) {
    if (!ONE_TAKE.test(text)) bad(37, "the brief marks this ONE CONTINUOUS TAKE but the prompt never says so — open the first range with 'One single continuous take with no cuts.' (or equivalent); without it the model cuts between the ranges");
    const c = CUT_LANG.exec(body);
    if (c) warn(36, `one continuous take, but the shot list uses cut language (${pyRepr(c[0])})`);
  }
  const cuts = plan && Array.isArray(plan.cuts) ? plan.cuts.filter(([i]) => i > 0 && i < heads.length) : [];
  if (cuts.length && !(plan && plan.one_take) && !CUT_LANG.test(body)) {
    bad(39, `the brief cuts between shots (${cuts.length} cuts) but the shot list never says so — open each range that begins on a cut with 'Cut to ...' / 'Hard cut to ...'; a bare new framing is not a cut, and the model may glide the camera between the framings instead of cutting`);
  }

  // band 5: the dialogue — every planned line, verbatim, in order, by the right person
  const spanRe = delim === "braces" ? /\{([^{}]{0,400})\}/g : /"([^"\n]{0,400})"/g;
  const spoken = [...text.matchAll(spanRe)].map((m) => ({ text: m[1].replace(/\s+/g, " ").trim(), at: m.index, end: m.index + m[0].length }));
  if (plan) {
    const lines = (Array.isArray(plan.lines) ? plan.lines : []).filter((l) => isObj(l) && l.text);
    const planned = lines.map((l) => String(l.text).replace(/\s+/g, " ").trim());
    if (plan.dialogue_mode === "none") {
      if (spoken.length) bad(41, `the brief plans no dialogue but the prompt speaks ${spoken.length} line(s)`);
    } else {
      // the labels of the people who speak: a visible subject's (the plan's speaker_labels) and every subject label
      const speakerLabels = isObj(plan.speaker_labels) ? plan.speaker_labels : {};
      const allLabels = Array.isArray(plan.all_labels) ? plan.all_labels : [];
      const visible = new Set(Object.values(speakerLabels).filter(Boolean).map((x) => x.toLowerCase()));
      let pos = 0;
      planned.forEach((probe, li) => {
        let found = -1;
        for (let i = pos; i < spoken.length; i++) {
          const got = spoken[i].text;
          if (got.includes(probe) || probe.includes(got) || looseEq(probe, got)) {
            found = i;
            break;
          }
        }
        if (found < 0) {
          if (spoken.some((g) => looseEq(probe, g.text) || g.text.includes(probe))) bad(40, `line ${pyRepr(probe.slice(0, 48))} appears out of order`);
          else bad(40, `planned line ${pyRepr(probe.slice(0, 48))} does not appear verbatim inside ${delim === "braces" ? "{ }" : "a quoted span"}`);
          return;
        }
        // who says it: the last subject label named between the previous line (or the range's start) and this one
        const from = found > 0 ? spoken[found - 1].end : 0;
        const win = text.slice(from, spoken[found].at).toLowerCase();
        let lastLab = null;
        let lastAt = -1;
        for (const lab of allLabels) {
          const i = win.lastIndexOf(String(lab).toLowerCase());
          if (i > lastAt) {
            lastAt = i;
            lastLab = String(lab).toLowerCase();
          }
        }
        const own = String(speakerLabels[String(lines[li].speaker)] || "").toLowerCase();
        if (own) {
          if (lastLab && lastLab !== own && visible.has(lastLab)) bad(40, `line ${pyRepr(probe.slice(0, 48))} is ${lines[li].speaker}'s (${speakerLabels[String(lines[li].speaker)]}) but the prompt gives it to ${lastLab}`);
          else if (lastLab !== own) warn(40, `line ${pyRepr(probe.slice(0, 48))}: its speaker (${speakerLabels[String(lines[li].speaker)]}) is not named before it`);
        } else if (lastLab && visible.has(lastLab) && !/off[- ]?screen|unseen|camera (?:holder|person|operator)/.test(win.slice(lastAt))) {
          warn(40, `line ${pyRepr(probe.slice(0, 48))} is spoken off screen, but the last person named before it is ${lastLab}`);
        }
        pos = found + 1;
      });
      if (spoken.length > planned.length) {
        const unplanned = spoken.map((s) => s.text).filter((s) => !planned.some((p) => looseEq(s, p) || s.includes(p) || p.includes(s)));
        if (unplanned.length) bad(41, `${unplanned.length} spoken line(s) the brief did not plan, e.g. ${pyRepr(unplanned[0].slice(0, 48))}`);
      }
    }
    const band = Array.isArray(plan.word_band) ? plan.word_band : null;
    const words = text.split(/\s+/).filter(Boolean).length;
    if (band && band[1] && words > band[1]) warn(56, `${words} words for a ${dur}s video; above the ${band[0]}-${band[1]} band derived from BytePlus's own examples (there is no official limit)`);
  }
  const opens = (text.match(/\{/g) || []).length;
  const closes = (text.match(/\}/g) || []).length;
  if (opens !== closes) bad(44, `unbalanced dialogue braces: ${opens} '{' against ${closes} '}'`);

  if (fails.length) throw new Error(`The prompt failed ${fails.length} check(s) — edit the prompt (or the notes) and run again: ${fails.join(" · ")}`);
  return { ok: true, fails, warnings: warns, words: text.split(/\s+/).filter(Boolean).length };
};
