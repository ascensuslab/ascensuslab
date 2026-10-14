// Video · Wan 3.0 — script step `whoMessage` ("Build the who-message"): the user message of the "Who is who" call, in
// the order Gemini gets it — the notes, the clip, each face (and outfit), the background, each labelled reference.
// Body pictures and expression sheets never go here. A port of src/lib/wan/analyze.ts whoMessageParts() (analyze.py's
// items()), text for text; `npm run workflows:builtins-golden` compares the two on wan-golden's cases. V1 (2026-10-14,
// the one-call Video — Daniel's saved "Wan 3.0 · one call", v32): the optional `instructions` input ("Instructions for
// Gemini (this clip)") goes in as one line after the notes; empty = the message is analyze.ts's, byte for byte. Bundled
// into ../../scripts.generated.ts by `npm run workflows:scripts`.
export default (inputs) => {
  // Python's str.strip() whitespace (str.isspace): JS trim() differs (it strips U+FEFF, keeps U+001C–U+001F and U+0085)
  const PY_WS = "[\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]";
  const PY_STRIP = new RegExp(`^${PY_WS}+|${PY_WS}+$`, "g");
  const pyStrip = (s) => s.replace(PY_STRIP, "");
  /** Python's "%.1f": an exact tie (x.25 / x.75) rounds to the even digit, where toFixed rounds it up */
  const fixed1 = (x) => {
    const q = x * 4;
    return Number.isInteger(q) && Math.abs(q % 4) === 1 ? (Math.trunc(x * 10) / 10).toFixed(1) : x.toFixed(1);
  };
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const picUrl = (p) => (typeof p === "string" ? p : p && typeof p === "object" ? p.url : "");
  const hasPic = (p) => Boolean(p);
  const wanLabel = (i) => `Subject ${i + 1}`;
  const uploadKey = (char, role, index) => (index === undefined ? `${char}:${role}` : `${char}:${role}:${index}`);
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

  const job = inputs.job;
  if (!isObj(job) || !Array.isArray(job.characters)) throw new Error("The step needs `job`: the character step's job.");
  if (!hasPic(job.clip)) throw new Error("The source clip is missing.");
  if (!job.characters.length) throw new Error("The job has no characters.");
  const seconds = typeof inputs.seconds === "number" && Number.isFinite(inputs.seconds) ? inputs.seconds : 0;
  const order = uploads(job);
  const tokens = new Map(order.map((u) => [uploadKey(u.char, u.role, u.index), u.token]));
  const goal = pyStrip(job.goal || "") || "none; work out who is who from the clip";
  // the message: { text } lines and { file } entries in order (a picture goes ≤ 1024 px JPEG, the clip as it is or
  // shrunk to 720p over 8 MB — the llm node's default transports)
  const parts = [
    { text: `The user's notes: ${goal}` },
    ...(typeof inputs.instructions === "string" && inputs.instructions.trim() ? [{ text: `Instructions for this analysis: ${inputs.instructions.trim()}` }] : []),
    { text: `@Video1, the clip${seconds ? ` (${fixed1(seconds)} s)` : ""}:` },
    { file: picUrl(job.clip), kind: "video" },
  ];
  job.characters.forEach((c, i) => {
    const label = wanLabel(i);
    parts.push({ text: `${label}: "${c.name || `Character ${i + 1}`}", a ${c.gender}. Face picture:` }, { file: picUrl(c.face), kind: "image" });
    if (hasPic(c.outfit)) {
      parts.push({ text: `${label}'s outfit, ${tokens.get(`${i}:outfit`)} in the prompt:` }, { file: picUrl(c.outfit), kind: "image" });
    }
  });
  if (hasPic(job.background)) {
    parts.push({ text: `The new background, ${tokens.get("null:background")} in the prompt:` }, { file: picUrl(job.background), kind: "image" });
  }
  // the labelled references, after the background, each with its label and its token
  for (const u of order.filter((x) => x.role === "prop")) {
    parts.push({ text: `The user's reference "${(u.label ?? "").trim()}", ${u.token} in the prompt:` }, { file: u.url, kind: "image" });
  }
  parts.push({ text: "Reply with the JSON object." });
  return { parts };
};
