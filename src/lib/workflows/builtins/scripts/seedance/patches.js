// Video · Seedance 2.5 — script step `patches` ("Voice patches"): the code fixes that run after the writer, because it
// drifts on them every time (docs/SEEDANCE25_HANDOFF.md §4) — a port of the automation's remake.py patch_brief +
// patch_prompt, regex for regex: the announcer words out ("clear", "crisp", "expressive" … push a TTS read), every
// @Audio line of the bindings rewritten to the one canonical sentence, the speaker's label from the BRIEF (the subject
// whose voice is audio_1), the language word after each speech verb, the articulation cues out, the delivery rules
// appended to Notes: (and to brief.constants), `voiceMode`: accent (timbre + accent + intonation, the accent named as
// heard; the default) or timbre (timbre and accent only, never its pacing). A run without a voice sample skips them all
// (they were written for a job with @Audio 1 — handoff §7). Then the provider's grammar: `@Image 1` → `@Image1`
// (`promptWire`; `prompt` stays as the writer and the patches left it — what the human reads). A hand-written prompt
// (`override`) goes as written (only the citations' spaces taken out). The golden replays the three reference runs'
// writer output and gets remake.py's own patched text back, byte for byte. Bundled into ../../scripts.generated.ts.
export default (inputs) => {
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const ANNOUNCER = ["clear", "crisp", "articulate", "articulated", "polished", "expressive", "professional", "enunciated"];
  const ANN = new RegExp(`\\b(?:${ANNOUNCER.join("|")})\\b`, "i");
  const DRY_RULE = "Phone-recorded audio: close, dry and natural, no studio polish, no reverb";
  const BLEND_RULE = "The voices sit naturally inside the scene: recorded by the phone in the same space as the action, with that place's own acoustics, distance and level; the scene's ambience stays low but continuous under every line, so the dialogue never sounds isolated, studio-clean, dubbed or pasted on";
  const CAPTIONS_RULE = "No captions, subtitles or on-screen text";
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const deliveryRule = (language) => `Both speak natural, native, unscripted ${language} with a real conversational rhythm, words running together and small natural hesitations; never a slow, over-articulated, text-to-speech or dubbed delivery`;
  const accentRule = (speaker, accent, n, language) =>
    `${speaker} speaks ${language} with exactly the accent heard in @Audio ${n}${accent ? ` (heard as a ${accent} accent)` : ""} on every word of every line, from her first word to her last; never a neutral, American or standard British accent, never softened, never exaggerated`;
  const rules = (language, mode, accent, speaker) => (mode === "accent" ? [accentRule(speaker, accent, 1, language), deliveryRule(language), BLEND_RULE, CAPTIONS_RULE] : [deliveryRule(language), DRY_RULE, CAPTIONS_RULE]);
  const retiredRules = (mode) => (mode === "accent" ? [DRY_RULE] : [BLEND_RULE]);
  const stripAnnouncer = (desc) => {
    const parts = String(desc || "").split(/,\s*/).map((p) => p.trim()).filter(Boolean);
    const full = new RegExp(`^(?:very\\s+)?(?:${ANNOUNCER.join("|")})$`, "i");
    const kept = parts.filter((p) => !full.test(p));
    return kept.length ? kept.join(", ") : desc;
  };

  // ── remake.py patch_brief ──
  const patchBrief = (b, language, mode, accent, speaker) => {
    const notes = [];
    const want = mode === "accent" ? ["timbre", "accent", "intonation"] : ["timbre", "accent"];
    const banned = mode === "accent" ? ["words", "music"] : ["words", "pacing", "delivery", "music"];
    for (const [k, a] of Object.entries(isObj(b.assets) ? b.assets : {})) {
      if (!k.startsWith("audio_") || !isObj(a)) continue;
      if (JSON.stringify(a.supplies) !== JSON.stringify(want)) {
        a.supplies = want.slice();
        notes.push(`${k} supplies ${want.join("+")}`);
      }
      const nf = (Array.isArray(a.not_for) ? a.not_for : []).filter((w) => !(mode === "accent" && (w === "pacing" || w === "delivery")));
      for (const w of banned) if (!nf.includes(w)) nf.push(w);
      if (JSON.stringify(nf) !== JSON.stringify(a.not_for)) {
        a.not_for = nf;
        notes.push(`${k} not for ${nf.join("/")}`);
      }
      const v = a.voice;
      if (isObj(v)) {
        if (v.texture && ANN.test(v.texture)) {
          v.texture = stripAnnouncer(v.texture);
          notes.push(`${k} texture -> ${v.texture}`);
        }
        if (mode === "accent" && accent && v.accent !== accent) {
          v.accent = accent;
          notes.push(`${k} accent -> ${accent}`);
        }
      }
    }
    for (const s of Array.isArray(b.subjects) ? b.subjects : []) {
      if (isObj(s) && s.voice_desc && ANN.test(s.voice_desc)) {
        s.voice_desc = stripAnnouncer(s.voice_desc);
        notes.push(`${s.label} voice -> ${s.voice_desc}`);
      }
    }
    if (!Array.isArray(b.constants)) b.constants = [];
    const cons = b.constants;
    const current = rules(language, mode, accent, speaker);
    const staleAccent = (c) => new RegExp(`^.+ speaks ${reEsc(language)} with exactly the accent heard in @Audio`).test(c) && !current.includes(c);
    const keep = cons.filter((c) => !retiredRules(mode).includes(c) && !staleAccent(c));
    if (keep.length !== cons.length) notes.push(`retired ${cons.length - keep.length} rule(s) from the other mode`);
    cons.splice(0, cons.length, ...keep);
    for (const r of current) {
      if (!cons.includes(r)) {
        cons.push(r);
        notes.push(`constant: ${r.slice(0, 40)}...`);
      }
    }
    return notes;
  };

  // ── remake.py patch_prompt ──
  const isUpper = (c) => !!c && c === c.toUpperCase() && c !== c.toLowerCase();
  const patchPrompt = (text0, language, pronoun, mode, accent, speaker) => {
    let text = text0;
    const notes = [];
    const own = mode === "accent" ? "own voice and accent" : "own voice";
    const bind = (n) => (mode === "accent"
      ? `@Audio ${n} is ${speaker}: take ${pronoun} voice timbre, accent and intonation from it, exactly as heard. Do not take its words.`
      : `@Audio ${n} is ${speaker}: take ${pronoun} voice timbre and accent from it. Do not take its words, its pacing or its delivery.`);
    const blk = /^Asset bindings:[ \t]*\n([\s\S]*?)(?=\n[ \t]*\n|(?![\s\S]))/m.exec(text);
    if (blk) {
      const start = blk.index + blk[0].length - blk[1].length;
      const end = blk.index + blk[0].length;
      const lines = blk[1].split("\n");
      lines.forEach((line, i) => {
        const a = /@Audio (\d+)/.exec(line);
        if (a) {
          const canon = bind(a[1]);
          if (line.trim() !== canon) {
            notes.push(`audio binding rewritten: ${line.trim().slice(0, 60)}`);
            lines[i] = canon;
          }
        }
      });
      text = text.slice(0, start) + lines.join("\n") + text.slice(end);
    }
    // 1. announcer adjectives in front of "voice of @Audio N"
    text = text.replace(/(using|with|in) the ((?:[\w-]+,?\s+){1,10}?)voice of @Audio (\d+)/gi, (m, g1, g2, g3) => {
      if (!ANN.test(g2)) return m;
      notes.push(`announcer voice wording removed: ${g2.trim()}`);
      return `${isUpper(g1[0]) ? "In" : "in"} ${pronoun} ${own} from @Audio ${g3}`;
    });
    // 1b. accent mode: every reference to the speaker's voice names the accent too
    if (mode === "accent") {
      const cap = (lead) => (isUpper(lead[0]) ? "In" : "in");
      let n = 0;
      text = text.replace(/\b([Ii]n) (her|his|their) own voice from @Audio (\d+)/g, (m, a, b, c) => {
        n++;
        return `${a} ${b} own voice and accent from @Audio ${c}`;
      });
      text = text.replace(/\b([Uu]sing|[Ww]ith) (?:the |her |his |their )?voice(?: timbre)? (?:of|from) @Audio (\d+)/g, (m, a, c) => {
        n++;
        return `${cap(a)} ${pronoun} own voice and accent from @Audio ${c}`;
      });
      text = text.replace(/\b([Uu]sing) @Audio (\d+)/g, (m, a, c) => {
        n++;
        return `${cap(a)} ${pronoun} own voice and accent from @Audio ${c}`;
      });
      if (n) notes.push(`accent named at ${n} voice reference(s)`);
      const before = text;
      text = text.replace(/\b(?:close, )?dry (phone-recorded)/g, "$1");
      if (text !== before) notes.push("'dry' removed from the sound description");
    }
    {
      const before = text;
      text = text.replace(/((?:^|[.!?]\s+))in (her|his|their) own voice/gm, "$1In $2 own voice");
      if (text !== before) notes.push("capitalised sentence start(s)");
    }
    // 2. articulation cues push an over-enunciated, TTS-like read
    for (const pat of [/,?\s+with (?:crisp|precise|clear|careful|exact|perfect|crisply) (?:mouth )?(?:enunciation|articulation|diction)/gi, /\s*(?:Her|His|Their) lips articulate each syllable crisply[^.]*\./gi]) {
      const before = text;
      text = text.replace(pat, "");
      if (text !== before) notes.push("articulation cue removed");
    }
    // 3. the language word right after the speech verb ("says in English {..}")
    {
      const before = text;
      text = text.replace(/\b(says|said|asks|asked|replies|retorts|responds|adds|answers|whispers|calls out)\s+(?=["{])/g, `$1 in ${language} `);
      if (text !== before) notes.push("language word added after speech verb(s)");
    }
    // speaker voice descriptions outside the @Audio phrase: "voice, low pitch, clear, friendly"
    text = text.replace(/(\bvoice,\s*)((?:[\w-]+(?:\s[\w-]+)?,\s*){0,6}[\w-]+(?:\s[\w-]+)?)/g, (m, g1, g2) => {
      const cleaned = stripAnnouncer(g2);
      if (cleaned !== g2) notes.push(`announcer word removed from ${g2}`);
      return g1 + cleaned;
    });
    // 4. Notes: retire the other mode's rules, append ours
    for (const r of retiredRules(mode)) {
      const before = text;
      text = text.replace(new RegExp(`\\n${reEsc(r)}\\.?[ \\t]*(?=\\n|$)`, "g"), "");
      if (text !== before) notes.push(`retired rule removed: ${r.slice(0, 30)}...`);
    }
    const cur = new Set(rules(language, mode, accent, speaker));
    text = text.replace(new RegExp(`\\n[^\\n]*? speaks ${reEsc(language)} with exactly the accent heard in @Audio[^\\n]*`, "g"), (m) => {
      const line = m.trim().replace(/\.+$/, "");
      if (cur.has(line)) return m;
      notes.push("stale accent rule removed");
      return "";
    });
    const missing = rules(language, mode, accent, speaker).filter((r) => !text.includes(r));
    if (missing.length) {
      const add = missing.map((r) => `\n${r}.`).join("");
      if (/^Notes:\s*$/m.test(text)) text = text.replace(/\s+$/, "") + add + "\n";
      else text = text.replace(/\s+$/, "") + "\n\nNotes:" + add + "\n";
      notes.push(`${missing.length} rule(s) appended to Notes`);
    }
    return [text, notes];
  };
  /** the provider's citation grammar: "@Image 1" → "@Image1" (the handoff §3: remove the space at submit, nothing else) */
  const wire = (t) => t.replace(/@(Image|Video|Audio) (\d+)/g, "@$1$2");

  const override = typeof inputs.override === "string" ? inputs.override.trim() : "";
  if (override) return { prompt: override, promptWire: wire(override), brief: isObj(inputs.brief) ? inputs.brief : null, changes: [], edited: true, patched: false };
  const prompt = typeof inputs.prompt === "string" ? inputs.prompt.trim() : "";
  if (!prompt) throw new Error("The writer gave no prompt — nothing to patch.");
  const brief = isObj(inputs.brief) ? JSON.parse(JSON.stringify(inputs.brief)) : null;
  const hasVoice = inputs.hasVoice === true;
  if (!hasVoice || !brief) return { prompt, promptWire: wire(prompt), brief, changes: [], edited: false, patched: false };
  const language = typeof inputs.language === "string" && inputs.language.trim() ? inputs.language.trim() : "English";
  const pronoun = typeof inputs.pronoun === "string" && inputs.pronoun.trim() ? inputs.pronoun.trim() : "her";
  const mode = inputs.voiceMode === "timbre" ? "timbre" : "accent";
  // the speaker: the brief's subject whose voice is audio_1 (remake.py patch_run), else the character's name
  const voiced = (Array.isArray(brief.subjects) ? brief.subjects : []).filter((s) => isObj(s) && s.voice === "audio_1" && s.label).map((s) => s.label);
  const speaker = voiced.length ? voiced[0] : typeof inputs.speaker === "string" && inputs.speaker.trim() ? inputs.speaker.trim() : "Subject 1";
  // the accent as heard: the listen step's, else the brief's copy of it (neutral / none / unknown name none)
  const heardAccent = isObj(inputs.heard) && isObj(inputs.heard.voice) ? String(inputs.heard.voice.accent || "") : "";
  const briefAccent = String((((isObj(brief.assets) ? brief.assets : {}).audio_1 || {}).voice || {}).accent || "");
  const named = (x) => (x && !["neutral", "none", "unknown", "unclear"].includes(x.toLowerCase()) ? x : null);
  const accent = mode === "accent" ? named(heardAccent) || named(briefAccent) : null;
  const changes = patchBrief(brief, language, mode, accent, speaker);
  const [text, pc] = patchPrompt(prompt + (prompt.endsWith("\n") ? "" : "\n"), language, pronoun, mode, accent, speaker);
  const out = text.replace(/\s+$/, "");
  return { prompt: out, promptWire: wire(out), brief, changes: changes.concat(pc), edited: false, patched: true, speaker, accent };
};
