// Video · Wan 3.0 — script step `merge` ("Merge the analysis"), V1 (2026-10-14 — Daniel: "replace the Video · Wan 3.0
// with Wan one call"; the code is his saved workflow "Wan 3.0 · one call" v32's, verbatim): the checked "Who is who"
// answer + the BODY INPUTS → the job the prompt is composed from. One Gemini call: the body sizes are no longer read
// from the body picture — they are inputs (`sizes` "use sizes" with bust / waist / hips / butt, or "picture only" = no
// size words), set from the character's saved look (characters.settings.body) wherever a run starts with a character.
// Gemini only fills slots: each character's target (unless it has one), the keep / notes / changes / description —
// never prompt wording. The standard lines (fitLine · naturalButt · clingyFabric · skinLine · handsLine, switches) go
// into the extra instruction verbatim, before the user's own. The analysis off (its steps skipped) → the sizes and the
// lines still apply, $0. Bundled into ../../scripts.generated.ts by `npm run workflows:scripts`.
export default (inputs) => {
  const WAN_SCALES = ["bust", "waist", "hips", "butt"];
  const SIZES = {
    bust: ["small", "medium", "big", "huge", "massive"],
    waist: ["tiny", "thin", "average", "thick"],
    hips: ["narrow", "average", "wide"],
    butt: ["small", "medium", "big", "huge"],
  };
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const filled = (o) => !!o && Object.keys(o).length > 0;
  const usdOf = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const wanLabel = (i) => `Subject ${i + 1}`;
  const hasPic = (p) => Boolean(p);
  const str = (v) => (typeof v === "string" ? v.trim() : "");

  if (!isObj(inputs.job) || !Array.isArray(inputs.job.characters)) throw new Error("The step needs `job`: the character step's job.");
  const job = JSON.parse(JSON.stringify(inputs.job));

  // ── the @ tokens, in the order the prompt step uploads them (face, body, expressions, outfit per character) ──
  const tok = [];
  let n = 0;
  job.characters.forEach((c, i) => {
    const t = {};
    for (const role of ["face", "body", "expressions", "outfit"]) {
      if (role === "face" || hasPic(c[role])) t[role] = `@Image${++n}`;
    }
    tok[i] = t;
  });

  // ── body sizes from the INPUTS (no Gemini call): one set for every woman with a body picture ──
  const sizesOn = inputs.sizes !== "picture only";
  const figure = {};
  for (const s of WAN_SCALES) {
    const v = str(inputs[s]);
    if (v && !SIZES[s].includes(v)) throw new Error(`${s} must be one of ${SIZES[s].join(", ")}, not "${v}".`);
    figure[s] = v;
  }
  const sizesComplete = WAN_SCALES.every((s) => figure[s]);
  if (sizesOn && !sizesComplete) throw new Error("Body sizes: set all four (bust, waist, hips, butt) or choose 'picture only'.");

  // ── the analysis (one Gemini call) — skipped when analyze is off ──
  const data = inputs.analysis;
  const checks = [...(Array.isArray(inputs.checks) ? inputs.checks : []), ...(Array.isArray(inputs.dropped) ? inputs.dropped : [])];
  const usd = Math.round(usdOf(inputs.whoUsd) * 1e5) / 1e5;
  const byLabel = new Map(isObj(data) ? (data.assignments || []).map((a) => [a.label, a]) : []);
  job.characters = job.characters.map((c, i) => {
    const out = { ...c };
    const a = byLabel.get(wanLabel(i));
    if (filled(a) && !c.target) out.target = a.target || "";
    // the input sizes replace whatever the character had saved; "picture only" removes them
    if (c.gender === "woman" && hasPic(c.body)) out.figure = sizesOn ? { ...figure } : {};
    return out;
  });
  if (isObj(data)) {
    job.keep = data.keep || [];
    job.notes = data.notes || [];
    job.changes = data.changes || [];
    job.description = data.description || "";
  }

  // ── the standard lines, switched by inputs, written into the extra instruction (verbatim, after Changes) ──
  const lines = [];
  job.characters.forEach((c, i) => {
    const L = wanLabel(i), t = tok[i];
    if (inputs.fitLine !== false && t.outfit && t.body) {
      lines.push(`${t.outfit} is a flat product photo: take only the garments' design, colour and fabric from it, never their narrow cut or shape; the garments fit over ${L}'s body from ${t.body} and never make her look smaller.`);
    }
    if (inputs.naturalButt !== false && c.gender === "woman" && hasPic(c.body)) {
      lines.push(`${L}'s butt is big and round but natural and in proportion with her figure — never exaggerated, never oversized.`);
    }
    if (inputs.clingyFabric === true && c.gender === "woman") {
      lines.push(`The fabric of ${L}'s clothes follows her natural curves: no exaggerated hip shelf and no lifted, padded-looking butt.`);
    }
    if (inputs.skinLine !== false) {
      lines.push(`${L}'s skin is smooth, firm and clear — even tone, fine natural texture and a healthy glow — with no wrinkles, creases, sagging, dimpling or crepey, aged-looking skin anywhere: face, neck, chest, belly, arms, hands, thighs and legs.`);
    }
  });
  // hands: built from what Gemini says the subjects hold — never names an object the clip does not have
  if (inputs.handsLine !== false && Array.isArray(job.notes) && job.notes.some((x) => /\bhold(s|ing)?\b/i.test(x))) {
    lines.push("Every hand that holds something in @Video1 stays fully visible as in @Video1 — a complete hand with all fingers, gripping the same object the same way in every frame; nothing floats and no hand disappears. Nobody holds anything that is not in @Video1.");
  }
  const user = str(job.user); // the extra instruction lives in job.user (the template's [[user]])
  job.user = [...lines, ...(user ? [user] : [])].join(" ");

  const result = { model: typeof inputs.model === "string" ? inputs.model : null, usd, analysis: isObj(data) ? data : null,
    sizes: sizesOn ? figure : "picture only", standardLines: lines, checks };
  const problems = [...(isObj(data) ? data.problems || [] : []), ...checks];
  return { job, problems, analysisUsd: usd, analysis: result };
};
