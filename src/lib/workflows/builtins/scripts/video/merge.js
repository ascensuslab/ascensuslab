// Video · Wan 3.0 — script step `merge` ("Merge the analysis"): the checked "Who is who" answer + the "Body sizes"
// answer → the job the prompt is composed from. Gemini only fills slots: each character's target (unless it has one)
// and a woman's sizes (unless she has them), the keep / notes / changes / description — never prompt wording. Also
// the analysis as the Video bar keeps it ({ model, usd, analysis, bodies, checks }) and its cost, rounded as today.
// The analysis off (its steps skipped, every input here null) → the job as it is, $0. A body-size call that failed
// or was declined (its step skipped) only drops the size words, with a problem said. A port of src/lib/wan/analyze.ts
// runBodies() (the sizes kept: the labels asked about, every scale a size of body_words.json) + runAnalysis()'s
// result + src/lib/wan/compose.ts mergeAnalysis(). Bundled into ../../scripts.generated.ts by `npm run workflows:scripts`.
export default (inputs) => {
  const WAN_SCALES = ["bust", "waist", "hips", "butt"];
  // the sizes on each scale, in body_words.json order (src/lib/wan/bodyWords.ts — the body-size schema's enums)
  const SIZES = {
    bust: ["small", "medium", "big", "huge", "massive"],
    waist: ["tiny", "thin", "average", "thick"],
    hips: ["narrow", "average", "wide"],
    butt: ["small", "medium", "big", "huge"],
  };
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const filled = (o) => !!o && Object.keys(o).length > 0; // Python's bool() of a dict
  const usdOf = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const wanLabel = (i) => `Subject ${i + 1}`;

  if (!isObj(inputs.job) || !Array.isArray(inputs.job.characters)) throw new Error("The step needs `job`: the character step's job.");
  const job = JSON.parse(JSON.stringify(inputs.job));
  const data = inputs.analysis;
  // no analysis (the analysis switched off: its steps were skipped) → the job goes on as it is
  if (!isObj(data)) return { job, problems: [], analysisUsd: 0, analysis: null };

  // ── the body sizes (analyze.run_bodies): a failed call costs only the size words, never the analysis ──
  let bodies = [];
  let bodyUsd = 0;
  let bodyProblem = null;
  if (inputs.any === true) {
    const want = Array.isArray(inputs.want) ? inputs.want : [];
    const answer = inputs.bodiesAnswer;
    if (answer === null || answer === undefined) {
      bodyProblem = "Gemini gave no body sizes, so the prompt keeps the picture-only body wording.";
    } else {
      bodyUsd = usdOf(inputs.bodiesUsd);
      const list = isObj(answer) && Array.isArray(answer.bodies) ? answer.bodies : [];
      bodies = list
        .filter((b) => isObj(b) && want.includes(b.label) && WAN_SCALES.every((s) => SIZES[s].includes(b[s])))
        .map((b) => ({ label: b.label, bust: b.bust, waist: b.waist, hips: b.hips, butt: b.butt }));
      if (bodies.length !== want.length) bodyProblem = `Gemini sized ${bodies.length} of ${want.length} body pictures; the others keep the picture-only wording.`;
    }
  }
  const checks = [
    ...(Array.isArray(inputs.checks) ? inputs.checks : []),
    ...(bodyProblem ? [bodyProblem] : []),
    ...(Array.isArray(inputs.dropped) ? inputs.dropped : []),
  ];
  // both calls' cost, rounded as analyze.ts rounds it (the app's spend, kept on the video's row as analysisUsd)
  const usd = Math.round((usdOf(inputs.whoUsd) + bodyUsd) * 1e5) / 1e5;
  const result = { model: typeof inputs.model === "string" ? inputs.model : null, usd, analysis: data, bodies, checks };

  // ── mergeAnalysis(): a target or figure the job already has wins; keep / notes / changes / description overwritten ──
  const byLabel = new Map((data.assignments || []).map((a) => [a.label, a]));
  const sizes = new Map(bodies.map((b) => [b.label, b]));
  job.characters = job.characters.map((c, i) => {
    const a = byLabel.get(wanLabel(i));
    const b = sizes.get(wanLabel(i));
    const out = { ...c };
    if (filled(a) && !c.target) out.target = a.target || "";
    if (filled(b) && !filled(c.figure)) out.figure = Object.fromEntries(WAN_SCALES.map((s) => [s, b[s]]));
    return out;
  });
  job.keep = data.keep || [];
  job.notes = data.notes || [];
  job.changes = data.changes || [];
  job.description = data.description || "";
  const problems = [...(data.problems || []), ...checks];
  return { job, problems, analysisUsd: usd, analysis: result };
};
