// Video · Seedance 2.5 — script step `transcriptPick` ("Write the transcript"): the reading that stands — the first
// model's when the two agree (or only one answered), else the one the tiebreaker agrees with (transcribe_core.py
// majority_pick; all three different → the first, flagged) — written as sdwriter writes transcript.txt (transcribe.py
// _finish: the turns' words spaced evenly, the speakers renumbered by first appearance, who each one is, lines cut at a
// speaker change, a pause over 1 s or 12 s, `language:` and `speakers:` headers, NO SPEECH DETECTED when nothing is
// said). The transcript is the only source of the words (handoff §6 rule 3). The golden replays the three reference
// runs' answers and gets their transcript.txt back, byte for byte. Bundled into ../../scripts.generated.ts by
// `npm run workflows:scripts`.
export default (inputs) => {
  const NO_SPEECH = "NO SPEECH DETECTED";
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const num = (v) => {
    const f = typeof v === "number" ? v : Number(v);
    return Number.isFinite(f) ? f : 0;
  };
  const LANG_CODES = {
    english: "en", french: "fr", spanish: "es", german: "de", italian: "it", portuguese: "pt", dutch: "nl", polish: "pl",
    russian: "ru", japanese: "ja", chinese: "zh", korean: "ko", arabic: "ar", turkish: "tr", hindi: "hi", swedish: "sv",
    danish: "da", norwegian: "no", finnish: "fi", czech: "cs", greek: "el", hebrew: "he", ukrainian: "uk", vietnamese: "vi",
    thai: "th", indonesian: "id", romanian: "ro", hungarian: "hu",
  };
  const NO_LANG = ["none", "null", "unknown", "n/a", "na", "-", "silence"];
  const normLanguage = (value) => {
    const v = String(value || "").trim().toLowerCase();
    if (!v) return "";
    if (LANG_CODES[v]) return LANG_CODES[v];
    return v.split("-")[0].split("_")[0];
  };
  /** the parsed answer → { turns, lang } (parse_one_call), or null when the call gave nothing */
  const readingOf = (answer) => {
    let obj = answer;
    if (typeof obj === "string") {
      try {
        obj = JSON.parse(obj.replace(/^```[a-zA-Z]*\s*/, "").replace(/\s*```\s*$/, ""));
      } catch {
        return null;
      }
    }
    if (obj === null || obj === undefined) return null;
    if (Array.isArray(obj)) obj = { turns: obj };
    if (!isObj(obj)) return null;
    let lang = normLanguage(String(obj.language || ""));
    if (NO_LANG.includes(lang)) lang = "";
    let items = obj.turns === undefined && obj.start !== undefined && obj.start !== null ? [obj] : obj.turns;
    if (!Array.isArray(items)) items = [];
    const turns = [];
    for (const it of items) {
      if (!isObj(it) || it.start === undefined || it.start === null || it.end === undefined || it.end === null) continue;
      let spk = it.speaker;
      if (typeof spk === "number") spk = `SPEAKER ${Math.trunc(spk)}`;
      spk = String(spk === undefined || spk === null ? "" : spk).trim() || "SPEAKER 1";
      const m = /^\s*speaker[\s_-]*(\d+)\s*$/i.exec(spk);
      if (m) spk = `SPEAKER ${Number(m[1])}`;
      turns.push({ start: num(it.start), end: num(it.end), speaker: spk, text: String(it.text || ""), who: String(it.who || "") });
    }
    turns.sort((x, y) => x.start - y.start || x.end - y.end);
    return { turns, lang };
  };
  // ── consensus (transcribe_core.py: merge_adjacent, speaker_pattern, turns_agree, majority_pick) ──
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
  const ratio = (a, b) => {
    const la = a.length;
    const lb = b.length;
    if (!la && !lb) return 1;
    const b2j = new Map();
    for (let j = 0; j < lb; j++) {
      if (!b2j.has(b[j])) b2j.set(b[j], []);
      b2j.get(b[j]).push(j);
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
  const agree = (a, b) => {
    const pa = speakerPattern(a);
    const pb = speakerPattern(b);
    if (!pa && !pb) return true;
    if (pa !== pb) return false;
    const ta = normText(mergeAdjacent(a).map((t) => t.text).join(" "));
    const tb = normText(mergeAdjacent(b).map((t) => t.text).join(" "));
    return (ta || tb ? ratio(ta, tb) : 1) >= 0.85;
  };

  // ── transcript.txt (transcribe.py _finish) ──
  const pyRound = (x) => {
    const f = Math.floor(x);
    const d = x - f;
    return d > 0.5 ? f + 1 : d < 0.5 ? f : f % 2 === 0 ? f : f + 1;
  };
  const fmtT = (seconds) => {
    const cs = pyRound(Math.max(0, Number(seconds)) * 100);
    const m = Math.floor(cs / 6000);
    const s = cs - m * 6000;
    return `${String(m).padStart(2, "0")}:${(s / 100).toFixed(2).padStart(5, "0")}`;
  };
  const SENTENCE_END = /[.!?…]["'”’)\]]*$/;
  const finish = (turns, lang) => {
    // turns_to_words: each turn's words spaced evenly over it
    const words = [];
    for (const t of turns) {
      const text = t.text.trim();
      if (!text) continue;
      const toks = text.split(/\s+/).filter(Boolean);
      const end = Math.max(t.end, t.start);
      const step = Math.max(0, end - t.start) / toks.length;
      toks.forEach((tok, i) => words.push({ start: t.start + i * step, end: t.start + (i + 1) * step, text: tok, speaker: t.speaker }));
    }
    if (!words.length) return { transcript: NO_SPEECH, language: lang || "none", identities: {} };
    // relabel_speakers: by first appearance
    const order = new Map();
    let last = null;
    for (const w of words) {
      let lab = w.speaker === null || w.speaker === undefined || w.speaker === "" ? last : w.speaker;
      if (lab === null) lab = "__first__";
      if (!order.has(lab)) order.set(lab, `SPEAKER ${order.size + 1}`);
      w.speaker = order.get(lab);
      last = lab;
    }
    // who_by_label: the label the words inside each turn got → its `who`
    const whos = {};
    for (const t of turns) {
      if (!t.who) continue;
      const counts = new Map();
      for (const w of words) if (w.speaker && Math.min(w.end, t.end) - Math.max(w.start, t.start) > 0) counts.set(w.speaker, (counts.get(w.speaker) || 0) + 1);
      if (counts.size) {
        let best = null;
        for (const [k, n] of counts) if (best === null || n > counts.get(best)) best = k;
        if (!(best in whos)) whos[best] = t.who;
      }
    }
    // build_lines (12 s, a 1 s pause, a 4 s lookback)
    const lines = [];
    const flush = (ws) => {
      if (ws.length) lines.push({ start: ws[0].start, end: Math.max(...ws.map((w) => w.end)), speaker: ws[0].speaker || "SPEAKER 1", words: ws.slice() });
    };
    const splitIndex = (cur) => {
      const n = cur.length;
      for (let i = n - 2; i >= 0; i--) if (SENTENCE_END.test(cur[i].text)) return i + 1;
      const limit = cur[n - 1].end - 4;
      let bestK = null;
      let bestGap = -1;
      for (let i = 1; i < n; i++) {
        if (cur[i].start >= limit) {
          const g = cur[i].start - cur[i - 1].end;
          if (g > bestGap) {
            bestK = i;
            bestGap = g;
          }
        }
      }
      return bestK !== null && bestK >= 1 ? bestK : n - 1;
    };
    let cur = [];
    for (const w of words) {
      if (!w.text) continue;
      if (cur.length && (w.speaker !== cur[cur.length - 1].speaker || w.start - cur[cur.length - 1].end > 1)) {
        flush(cur);
        cur = [];
      }
      cur.push(w);
      while (cur.length > 1 && cur[cur.length - 1].end - cur[0].start > 12) {
        const k = splitIndex(cur);
        flush(cur.slice(0, k));
        cur = cur.slice(k);
      }
    }
    flush(cur);
    const lineText = (ws) => ws.map((w) => w.text.trim()).filter(Boolean).join(" ").replace(/["“”]/g, "'").replace(/\s+([?!.,;:])/g, "$1").replace(/\s+/g, " ").trim();
    const body = [];
    for (const ln of lines) {
      const text = lineText(ln.words);
      if (text) body.push(`[${fmtT(ln.start)}-${fmtT(ln.end)}] ${ln.speaker}: "${text}"`);
    }
    if (!body.length) return { transcript: NO_SPEECH, language: lang || "none", identities: whos };
    const head = [`language: ${normLanguage(lang) || "unknown"}`];
    const labels = Object.keys(whos).sort((x, y) => Number((/(\d+)/.exec(x) || [0, 0])[1]) - Number((/(\d+)/.exec(y) || [0, 0])[1]) || (x < y ? -1 : x > y ? 1 : 0));
    const parts = labels.filter((l) => String(whos[l] || "").trim()).map((l) => `${l} = ${String(whos[l]).trim()}`);
    if (parts.length) head.push("speakers: " + parts.join("; "));
    return { transcript: head.concat(body).join("\n"), language: lang || "none", identities: whos };
  };

  const a = readingOf(inputs.a);
  const b = readingOf(inputs.b);
  const tie = readingOf(inputs.tie);
  if (!a && !b) throw new Error("Neither transcription model answered — nothing to read the words from.");
  let chosen = a || b;
  let pick = a ? "a" : "b";
  let reason = a && b ? "the two readings agree" : `one reading only (${a ? "the first" : "the second"} model)`;
  if (a && b && !agree(a.turns, b.turns)) {
    if (!tie) reason = "the readings differ and the tiebreak gave nothing; the first model's reading stands";
    else {
      const withA = agree(tie.turns, a.turns);
      const withB = agree(tie.turns, b.turns);
      if (withA && !withB) reason = "the tiebreaker agrees with the first model";
      else if (withB && !withA) {
        chosen = b;
        pick = "b";
        reason = "the tiebreaker agrees with the second model";
      } else if (withA && withB) reason = "the tiebreaker matches both (they were closer than the threshold)";
      else {
        pick = "none";
        reason = "WARNING all three readings differ — the transcript is not trustworthy; check it by hand";
      }
    }
  }
  const out = finish(chosen.turns, chosen.lang);
  return { transcript: out.transcript, language: out.language, speakers: out.identities, pick, reason };
};
