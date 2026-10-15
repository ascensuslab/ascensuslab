// Video · Seedance 2.5 — script step `transcriptAgree` ("Do the two transcripts agree?"): the two models' readings of
// the clip (transcribeA, transcribeB) compared as sdwriter compares them (transcribe_core.py turns_agree: the same merged
// speaker pattern AND the words ≥ 0.85 alike — difflib's ratio, ported) → `needTiebreak`: the third model listens only
// when they disagree (transcribe.py transcribe_clip). One reading missing (its call failed) → no tiebreak; the other
// carries the result. Bundled into ../../scripts.generated.ts by `npm run workflows:scripts`.
export default (inputs) => {
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const num = (v) => {
    const f = typeof v === "number" ? v : Number(v);
    return Number.isFinite(f) ? f : 0;
  };
  /** transcribe_core.py parse_llm_turns on a parsed answer → [{ start, end, speaker, text, who }] sorted, or null */
  const turnsOf = (answer) => {
    let obj = answer;
    if (typeof obj === "string") {
      try {
        obj = JSON.parse(obj.replace(/^```[a-zA-Z]*\s*/, "").replace(/\s*```\s*$/, ""));
      } catch {
        return null;
      }
    }
    if (obj === null || obj === undefined) return null;
    let items = Array.isArray(obj) ? obj : isObj(obj) ? (obj.turns === undefined && obj.start !== undefined && obj.start !== null ? [obj] : obj.turns) : null;
    if (!Array.isArray(items)) items = [];
    const out = [];
    for (const it of items) {
      if (!isObj(it) || it.start === undefined || it.start === null || it.end === undefined || it.end === null) continue;
      let spk = it.speaker;
      if (typeof spk === "number") spk = `SPEAKER ${Math.trunc(spk)}`;
      spk = String(spk === undefined || spk === null ? "" : spk).trim() || "SPEAKER 1";
      const m = /^\s*speaker[\s_-]*(\d+)\s*$/i.exec(spk);
      if (m) spk = `SPEAKER ${Number(m[1])}`;
      out.push({ start: num(it.start), end: num(it.end), speaker: spk, text: String(it.text || ""), who: String(it.who || "") });
    }
    return out.sort((x, y) => x.start - y.start || x.end - y.end);
  };
  const mergeAdjacent = (turns) => {
    const out = [];
    for (const t of turns) {
      const prev = out[out.length - 1];
      if (prev && prev.speaker === t.speaker) {
        const joined = prev.text || t.text ? `${prev.text} ${t.text}`.trim() : "";
        out[out.length - 1] = { start: prev.start, end: Math.max(prev.end, t.end), speaker: prev.speaker, text: joined, who: prev.who || t.who };
      } else out.push({ ...t });
    }
    return out;
  };
  const speakerPattern = (turns) => {
    const seen = new Map();
    return mergeAdjacent(turns).map((t) => {
      if (!seen.has(t.speaker)) seen.set(t.speaker, seen.size < 26 ? String.fromCharCode(65 + seen.size) : "?");
      return seen.get(t.speaker);
    }).join("");
  };
  const normText = (t) => String(t || "").replace(/[♪♫♬♩♭♯]/g, " ").toLowerCase().replace(/[^\p{L}\p{N}_' ]+/gu, " ").replace(/\s+/g, " ").trim();
  /** difflib.SequenceMatcher(None, a, b).ratio() — b's popular characters dropped from the index when b ≥ 200 long */
  const ratio = (a, b) => {
    const la = a.length;
    const lb = b.length;
    if (!la && !lb) return 1;
    const b2j = new Map();
    for (let j = 0; j < lb; j++) {
      const c = b[j];
      if (!b2j.has(c)) b2j.set(c, []);
      b2j.get(c).push(j);
    }
    if (lb >= 200) {
      const ntest = Math.floor(lb / 100) + 1;
      for (const [c, idx] of [...b2j.entries()]) if (idx.length > ntest) b2j.delete(c);
    }
    const longest = (alo, ahi, blo, bhi) => {
      let besti = alo;
      let bestj = blo;
      let bestsize = 0;
      let j2len = new Map();
      for (let i = alo; i < ahi; i++) {
        const next = new Map();
        for (const j of b2j.get(a[i]) || []) {
          if (j < blo) continue;
          if (j >= bhi) break;
          const k = (j2len.get(j - 1) || 0) + 1;
          next.set(j, k);
          if (k > bestsize) {
            besti = i - k + 1;
            bestj = j - k + 1;
            bestsize = k;
          }
        }
        j2len = next;
      }
      while (besti > alo && bestj > blo && a[besti - 1] === b[bestj - 1]) {
        besti--;
        bestj--;
        bestsize++;
      }
      while (besti + bestsize < ahi && bestj + bestsize < bhi && a[besti + bestsize] === b[bestj + bestsize]) bestsize++;
      return [besti, bestj, bestsize];
    };
    let matched = 0;
    const queue = [[0, la, 0, lb]];
    while (queue.length) {
      const [alo, ahi, blo, bhi] = queue.pop();
      const [i, j, k] = longest(alo, ahi, blo, bhi);
      if (k) {
        matched += k;
        if (alo < i && blo < j) queue.push([alo, i, blo, j]);
        if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi]);
      }
    }
    return (2 * matched) / (la + lb);
  };
  const fmt2 = (x) => {
    const q = x * 100;
    if (Number.isInteger(q * 2) && !Number.isInteger(q)) {
      const lo = Math.floor(q);
      return ((lo % 2 === 0 ? lo : lo + 1) / 100).toFixed(2);
    }
    return x.toFixed(2);
  };
  /** turns_agree → [agree, reason] */
  const agree = (a, b) => {
    const pa = speakerPattern(a);
    const pb = speakerPattern(b);
    const ta = normText(mergeAdjacent(a).map((t) => t.text).join(" "));
    const tb = normText(mergeAdjacent(b).map((t) => t.text).join(" "));
    if (!pa && !pb) return [true, "both empty"];
    if (pa !== pb) return [false, `speaker patterns differ: ${pa || "(none)"} vs ${pb || "(none)"}`];
    const sim = ta || tb ? ratio(ta, tb) : 1;
    if (sim < 0.85) return [false, `same pattern ${pa} but the words differ (similarity ${fmt2(sim)})`];
    return [true, `pattern ${pa}, text similarity ${fmt2(sim)}`];
  };

  const a = turnsOf(inputs.a);
  const b = turnsOf(inputs.b);
  if (!a || !b) return { needTiebreak: false, agree: null, reason: !a && !b ? "both readings failed" : `one reading only (${a ? "the first" : "the second"} model)` };
  const [ok, why] = agree(a, b);
  return { needTiebreak: !ok, agree: ok, reason: ok ? `consensus OK (${why})` : `DISAGREEMENT (${why})` };
};
