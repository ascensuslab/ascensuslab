// Image · Edit — script step `final` ("Final prompt"), AR2 (2026-10-24): what the model reads — a hand-written prompt as
// it is, else the writer's answer, its outer whitespace trimmed (nothing glued around it: the edit models take a plain
// prompt — Qwen's trigger and appends are its own). Refused when it is longer than the model takes (Grok's schema: 8000
// characters; `models` = src/lib/imageEdit/models.ts EDIT_MODEL_FACTS). Bundled into ../../scripts.generated.ts by
// `npm run workflows:scripts`.
export default (inputs) => {
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const m = isObj(inputs.models) && typeof inputs.model === "string" && isObj(inputs.models[inputs.model]) ? inputs.models[inputs.model] : null;
  let prompt;
  if (typeof inputs.override === "string" && inputs.override.trim()) prompt = inputs.override;
  else {
    if (typeof inputs.reply !== "string" || !inputs.reply.trim()) throw new Error("The writer gave no prompt.");
    prompt = inputs.reply.trim();
  }
  if (m && typeof m.promptMax === "number" && prompt.length > m.promptMax) {
    throw new Error(`${m.label} takes a prompt of at most ${m.promptMax} characters; this one has ${prompt.length}.`);
  }
  return { prompt };
};
