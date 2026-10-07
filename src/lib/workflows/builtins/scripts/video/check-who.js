// Video · Wan 3.0 — script step `checkWho` ("Check the answer"): Gemini's "Who is who" answer → the analysis the merge
// uses + the problems to show, in analyze.check()'s words: the assignments against the characters, a person not in
// Gemini's list, a description without @Video1, an @ token the job has no picture for, more than 6 notes / 8 changes,
// a description past 3 sentences, quoted spoken words; then a blank target dropped (`dropped` — said after the body
// sizes' problem, as today). A port of src/lib/wan/analyze.ts check() + toAnalysis() + dropBlankTargets(); never
// changes the answer's words. Bundled into ../../scripts.generated.ts by `npm run workflows:scripts`.
export default (inputs) => {
  const MAX_NOTES = 6; // "the prompt keeps the first 6"
  const MAX_CHANGES = 8; // compose.ts MAX_CHANGES
  // Python's str.isspace() / re's \s (str patterns)
  const PY_WS = "[\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]";
  const PY_STRIP = new RegExp(`^${PY_WS}+|${PY_WS}+$`, "g");
  const SENTENCE_BREAK = new RegExp(`(?<=[.!?])${PY_WS}+`);
  const TOKEN = /@(?:Image|Video)\p{Nd}+/gu; // analyze._TOKEN — Python's \d is any Unicode decimal digit
  const pyStrip = (s) => s.replace(PY_STRIP, "");
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const get = (o, k) => o[k] ?? null; // dict.get(): a missing key and a JSON null are both None
  const NOT_PRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;
  const hex = (n, width) => n.toString(16).padStart(width, "0");
  /** Python's repr() of a JSON value — the %r in analyze.py's messages */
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
  const pyStr = (v) => (typeof v === "string" ? v : pyRepr(v)); // str() of what %s formats
  const pyLen = (v) => (Array.isArray(v) || typeof v === "string" ? v.length : 0); // `x or []` then len()
  const picUrl = (p) => (typeof p === "string" ? p : p && typeof p === "object" ? p.url : "");
  const hasPic = (p) => Boolean(p);
  const wanLabel = (i) => `Subject ${i + 1}`;
  /** the files in @ order (compose.ts uploads()): the clip, each character's pictures, the background, the references */
  const uploads = (job) => {
    const out = [{ token: "@Video1", role: "video", char: null, url: picUrl(job.clip) }];
    let n = 0;
    (job.characters || []).forEach((c, i) => {
      for (const role of ["face", "body", "expressions", "outfit"]) {
        if (role === "face" || hasPic(c[role])) out.push({ token: `@Image${++n}`, role, char: i, url: picUrl(c[role]) });
      }
    });
    if (hasPic(job.background)) out.push({ token: `@Image${++n}`, role: "background", char: null, url: picUrl(job.background) });
    (job.props || []).forEach((p, index) => {
      if (p && hasPic(p.url)) out.push({ token: `@Image${++n}`, role: "prop", char: null, url: p.url, label: p.label, index });
    });
    return out;
  };
  /** the @ tokens keep / notes / changes / description may use: @Video1, the outfits, the background, the references */
  const allowedTokens = (job) => {
    const ok = (r) => r === "outfit" || r === "background" || r === "prop";
    return new Set(["@Video1", ...uploads(job).filter((u) => ok(u.role)).map((u) => u.token)]);
  };

  const data = inputs.answer;
  const job = inputs.job;
  if (!isObj(data)) throw new Error("Gemini's analysis came back in the wrong shape.");
  if (!isObj(job) || !Array.isArray(job.characters)) throw new Error("The step needs `job`: the character step's job.");

  // ── analyze.check(): the problems with the answer; empty = the prompt can use it ──
  const checks = [];
  const labels = job.characters.map((_, i) => wanLabel(i));
  const assignments = (Array.isArray(data.assignments) ? data.assignments : []).map((a) => (isObj(a) ? a : {}));
  const got = assignments.map((a) => get(a, "label"));
  if (got.length !== labels.length || got.some((g, i) => g !== labels[i])) {
    checks.push(`Gemini assigned ${pyRepr(got)}, but the characters are ${pyRepr(labels)}.`);
  }
  const ids = new Set((Array.isArray(data.people) ? data.people : []).map((p) => (isObj(p) ? get(p, "id") : null)));
  for (const a of assignments) {
    if (!ids.has(get(a, "person"))) checks.push(`${pyStr(get(a, "label"))} points at ${pyRepr(get(a, "person"))}, who is not in Gemini's list of people.`);
    const target = get(a, "target");
    if (!(typeof target === "string" ? target : "").includes("@Video1")) checks.push(`${pyStr(get(a, "label"))}'s description does not name @Video1: ${pyRepr(target)}.`);
  }
  const texts = (field) => {
    const v = get(data, field);
    if (typeof v === "string") return v ? [v] : [];
    return Array.isArray(v) ? v : [];
  };
  const ok = allowedTokens(job);
  for (const field of ["keep", "notes", "changes", "description"]) {
    for (const text of texts(field)) {
      const bad = (typeof text === "string" ? text.match(TOKEN) ?? [] : []).filter((t) => !ok.has(t));
      if (bad.length) checks.push(`The ${field} uses ${bad.join(", ")}, which this job has no picture for: ${pyRepr(text)}.`);
    }
  }
  if (pyLen(get(data, "notes")) > MAX_NOTES) checks.push(`Gemini wrote ${pyLen(data.notes)} notes; the prompt keeps the first ${MAX_NOTES}.`);
  const description = get(data, "description");
  if (pyStrip(typeof description === "string" ? description : "").split(SENTENCE_BREAK).length > 3) {
    checks.push("Gemini's description runs past 3 sentences; the prompt keeps the first 3.");
  }
  for (const field of ["keep", "notes", "description"]) {
    for (const text of texts(field)) {
      if (typeof text === "string" && text.includes("{")) checks.push(`The ${field} quotes spoken words, which the prompt leaves out: ${pyRepr(text)}.`);
    }
  }
  if (pyLen(get(data, "changes")) > MAX_CHANGES) checks.push(`Gemini wrote ${pyLen(data.changes)} changes; the prompt keeps the first ${MAX_CHANGES}.`);

  // ── toAnalysis(): the answer as the analysis (the identity for a schema-valid answer) ──
  const str = (v) => (typeof v === "string" ? v : "");
  const strs = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  const objs = (v) => (Array.isArray(v) ? v.filter(isObj) : []);
  const analysis = {
    people: objs(data.people).map((p) => ({ id: str(p.id), description: str(p.description), on_screen: str(p.on_screen) })),
    assignments: objs(data.assignments).map((a) => ({ label: str(a.label), person: str(a.person), target: str(a.target) })),
    keep: strs(data.keep),
    notes: strs(data.notes),
    changes: strs(data.changes),
    description: str(data.description),
    problems: strs(data.problems),
  };

  // ── dropBlankTargets(): a blank target (empty, whitespace, only punctuation) would reach the prompt as an empty slot ──
  const dropped = [];
  analysis.assignments = analysis.assignments.filter((a) => {
    a.target = a.target.trim();
    if (/[\p{L}\p{N}]/u.test(a.target)) return true;
    dropped.push(`Gemini gave no target for ${a.label || "a subject"} — add a note saying who they replace and analyze again.`);
    return false;
  });
  return { analysis, checks, dropped };
};
