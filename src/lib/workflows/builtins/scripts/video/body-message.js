// Video · Wan 3.0 — script step `bodyMessage` ("Build the body message"): the user message of the "Body sizes" call —
// `Subject N:` + the body picture for every WOMAN WITH A BODY PICTURE (men never get size words). `any` false = no
// call (the step's `when`); `want` = the labels asked about (the merge keeps only sizes for these). A port of
// src/lib/wan/analyze.ts bodyMessageParts() (analyze.py's body_items()) and runBodies()'s `want`. Bundled into
// ../../scripts.generated.ts by `npm run workflows:scripts`.
export default (inputs) => {
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const picUrl = (p) => (typeof p === "string" ? p : p && typeof p === "object" ? p.url : "");
  const job = inputs.job;
  if (!isObj(job) || !Array.isArray(job.characters)) throw new Error("The step needs `job`: the character step's job.");
  const parts = [];
  const want = [];
  job.characters.forEach((c, i) => {
    const url = picUrl(c.body);
    if (c.gender === "woman" && url) {
      parts.push({ text: `Subject ${i + 1}:` }, { file: url, kind: "image" });
      want.push(`Subject ${i + 1}`);
    }
  });
  if (parts.length) parts.push({ text: "Reply with the JSON object." });
  return { parts, want, any: parts.length > 0 };
};
