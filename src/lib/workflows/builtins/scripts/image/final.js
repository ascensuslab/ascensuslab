// Image · Qwen 2.1 — script step `final` ("Final prompt"): what Qwen reads — the two fixed appends (the realism look
// and the camera anchor, each followed by a blank line), then the template's opening (the head-swap trigger), one
// space, and the writer's answer stripped. A hand-written prompt ships as it is. `promptMeta` = what the swap row
// keeps of the writer ({ geminiOutput, usd, model }). A port of src/lib/swapPrompt.ts joinPrefix() + pyStrip() +
// assembleFinalPrompt(); the appends are src/lib/swap/swapAppends.ts's, copied verbatim (the builtins golden pins
// them). Bundled into ../../scripts.generated.ts by `npm run workflows:scripts`.
export default (inputs) => {
  // the realism append + the camera anchor (swapAppends.ts SWAP_APPENDS), and the empty delimiter (SWAP_DELIMITER)
  const SWAP_APPENDS = "maintain the realism of a candid iPhone 15 Pro photo: Smart HDR with natural highlights and shadows, sharp true-to-life detail, real skin texture with visible pores, fine vellus hair, subtle redness and small natural imperfections, unretouched, no beauty filter, no airbrushed or plastic-looking skin, natural color, slight sensor noise in the shadows\n\nthe camera does not move: same camera distance, same framing and the same crop at every edge of the frame as <image1>, no zoom-in and no zoom-out, her head the same size and in the same position in the frame as the head in <image1>, the same amount of background visible around her\n\n";
  const SWAP_DELIMITER = "";
  // Python's whitespace (str.isspace): JS trim() differs
  const PY_WS_CODES = new Set([
    0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x85, 0xa0, 0x1680,
    0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a,
    0x2028, 0x2029, 0x202f, 0x205f, 0x3000,
  ]);
  /** Python's s.strip() */
  const pyStrip = (s) => {
    let a = 0;
    let b = s.length;
    while (a < b && PY_WS_CODES.has(s.charCodeAt(a))) a++;
    while (b > a && PY_WS_CODES.has(s.charCodeAt(b - 1))) b--;
    return s.slice(a, b);
  };

  // a hand-written finished prompt wins: it ships as it is, nothing was written
  if (typeof inputs.override === "string" && inputs.override.trim()) return { prompt: inputs.override, promptMeta: null, writerUsd: 0 };
  if (typeof inputs.reply !== "string") throw new Error("The step needs `reply`: the writer's answer.");
  const prefix = typeof inputs.prefix === "string" ? inputs.prefix : "";
  const geminiOutput = prefix ? `${prefix} ${pyStrip(inputs.reply)}` : pyStrip(inputs.reply);
  const usd = typeof inputs.usd === "number" && Number.isFinite(inputs.usd) ? inputs.usd : 0;
  return {
    prompt: SWAP_APPENDS + SWAP_DELIMITER + geminiOutput,
    promptMeta: { geminiOutput, usd, model: typeof inputs.model === "string" ? inputs.model : null },
    writerUsd: usd,
  };
};
