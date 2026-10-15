// Video · Seedance 2.5 — script step `briefMessage` ("Build the director's message"): stage A of the prompt writer —
// the system text (the official guide between its banners + metaprompt_brief.txt with its %(slots)s filled and the
// RUNTIME FACTS in place of its placeholder) and the user message (each reference picture announced then attached, the
// clip announced then attached — guidance only —, the voice described as heard, the description, the transcript, the
// request, the notes), exactly as sdwriter/director.py brief_stage() builds them (brief_facts, build_brief_system,
// build_user_parts stage "A"; briefcore.py's transcript plumbing; listen.py's heard summary). The texts come in as the
// step's fields (METAPROMPT_BRIEF, SEEDANCE_GUIDE — verbatim copies, src/lib/seedance/sdwriter/). The golden
// (`npm run seedance:golden`) compares the result with the messages sdwriter sent on the three reference runs, byte for
// byte. `context` carries what the later steps need (the assets, the parameters, the kept transcript lines, the texts).
// Bundled into ../../scripts.generated.ts by `npm run workflows:scripts`.
export default (inputs) => {
  // ── the 2.5 profile (sdwriter/profiles.py) ──
  const PROFILE = {
    key: "2.5", label: "Seedance 2.5", model_id: "dreamina-seedance-2-5-260628", duration_s: [4, 30],
    resolutions: ["480p", "720p", "1080p"], ratios: ["16:9", "4:3", "1:1", "3:4", "9:16", "21:9", "adaptive"],
    output_formats: ["mp4", "mov"], max_images: 30, max_videos: 10, max_audios: 10,
  };
  const WORDS_PER_SECOND_BAND = [15, 38];
  const WORDS_FLOOR = 150;
  const WORDS_CEIL = 1200;
  const SUBJECTS_IMAGE_STABLE = [1, 8];
  const MULTIVIEW_MAX_SUBJECTS = 5;
  const PH = "<PLACEHOLDER: RUNTIME FACTS>";
  const RULE = "=".repeat(72);
  const BANNER = RULE + "\nOFFICIAL SEEDANCE PROMPT GUIDE — the spec your output must satisfy.\n" + RULE + "\n\n";
  const BANNER_END = "\n\n" + RULE + "\nEND OF THE OFFICIAL GUIDE. Your contract follows.\n" + RULE + "\n\n";
  const MIN_CONF = 0.7; // listen.py: a trait below this never reaches the brief
  const VOICE_HINT = "a speaker's voice timbre (--voice)"; // __main__.py's role hint for a --voice file
  const LANG_NAMES = {
    en: "English", fr: "French", es: "Spanish", de: "German", it: "Italian", pt: "Portuguese", nl: "Dutch", pl: "Polish",
    ru: "Russian", ja: "Japanese", zh: "Chinese", ko: "Korean", ar: "Arabic", tr: "Turkish", hi: "Hindi", sv: "Swedish",
    da: "Danish", no: "Norwegian", fi: "Finnish", cs: "Czech", el: "Greek", he: "Hebrew", id: "Indonesian", vi: "Vietnamese",
    th: "Thai", uk: "Ukrainian", ro: "Romanian", hu: "Hungarian",
  };

  // ── Python's formatting ──
  /** "%.Nf": an exact binary tie rounds to the even digit (toFixed rounds it up) */
  const pyFixed = (x, d) => {
    const q = x * 10 ** d;
    if (Number.isInteger(q * 2) && !Number.isInteger(q)) {
      const lo = Math.floor(q);
      return ((lo % 2 === 0 ? lo : lo + 1) / 10 ** d).toFixed(d);
    }
    return x.toFixed(d);
  };
  const padR = (s, n) => (String(s).length >= n ? String(s) : String(s) + " ".repeat(n - String(s).length));
  /** Python's str.strip() / str.split() whitespace */
  const strip = (s) => String(s).replace(/^\s+|\s+$/g, "");
  const tpl = (text, vals) => text.replace(/%\(([A-Za-z_][A-Za-z0-9_]*)\)s|%%/g, (m, k) => (m === "%%" ? "%" : k in vals ? String(vals[k]) : ""));
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

  // ── briefcore.py ──
  const languageName = (codeOrName) => {
    const s = strip(codeOrName || "");
    if (!s || s.toLowerCase() === "none") return "English";
    if (LANG_NAMES[s.toLowerCase()]) return LANG_NAMES[s.toLowerCase()];
    return s.slice(0, 1).toUpperCase() + s.slice(1);
  };
  const transcriptLanguage = (text) => {
    for (const raw of String(text || "").split(/\r\n|\r|\n/)) {
      const m = /^\s*language:\s*(\S+)/i.exec(raw);
      if (m) return strip(m[1]);
    }
    return "";
  };
  const parseSpeakers = (text) => {
    const out = {};
    for (const raw of String(text || "").split(/\r\n|\r|\n/)) {
      const m = /^\s*speakers:\s*(.+)$/i.exec(strip(raw));
      if (!m) continue;
      for (const part of m[1].split(/;\s*(?=SPEAKER\s+\d+\s*=)/i)) {
        const p = /^\s*SPEAKER\s+(\d+)\s*=\s*(.+?)\s*$/i.exec(part);
        if (p && strip(p[2]) && !(Number(p[1]) in out)) out[Number(p[1])] = strip(p[2]);
      }
      break;
    }
    return out;
  };
  const OFFSCREEN_WORDS = ["off-screen", "offscreen", "off screen", "not visible"];
  const isOffscreen = (who) => OFFSCREEN_WORDS.some((x) => String(who || "").toLowerCase().includes(x));
  const speakerTraits = (speakers) => {
    const out = {};
    for (const [n, ident0] of Object.entries(speakers)) {
      const ident = strip(ident0 || "");
      const i = ident.indexOf(";");
      const who = strip(i < 0 ? ident : ident.slice(0, i));
      const voice = i < 0 ? "" : strip(ident.slice(i + 1));
      out[Number(n)] = { who: who || ident, voice, offscreen: isOffscreen(who) };
    }
    return out;
  };
  const LINE_RE = /^\[(\d\d):(\d\d(?:\.\d+)?)-(\d\d):(\d\d(?:\.\d+)?)\]\s+SPEAKER\s+(\d+):\s+"(.*)"\s*$/;
  const LOOSE_RE = /^(?:\[[^\]]*\]\s*)?SPEAKER\s+(\d+):\s*"?(.*?)"?\s*$/;
  const parseTranscript = (text) => {
    const out = [];
    for (const raw of String(text || "").split(/\r\n|\r|\n/)) {
      const s = strip(raw);
      if (!s || s.toUpperCase().startsWith("NO SPEECH DETECTED") || /^(?:language|speakers):/i.test(s)) continue;
      let spk;
      let start;
      let end;
      let t;
      let m = LINE_RE.exec(s);
      if (m) {
        spk = Number(m[5]);
        start = Number(m[1]) * 60 + Number(m[2]);
        end = Number(m[3]) * 60 + Number(m[4]);
        t = strip(m[6]);
      } else {
        m = LOOSE_RE.exec(s);
        if (!m) continue;
        spk = Number(m[1]);
        t = strip(m[2]);
        start = end = out.length ? out[out.length - 1].end : 0;
      }
      if (!t) continue;
      t = t.replace(/"/g, "'");
      if (!".?!".includes(t[t.length - 1])) t += ".";
      out.push({ speaker: spk, start, end, text: t });
    }
    return out;
  };
  const fmtTs = (seconds) => {
    const x = Math.max(0, Number(seconds));
    const m = Math.floor(x / 60);
    const s = x - m * 60;
    return `${String(m).padStart(2, "0")}:${pyFixed(s, 2).padStart(5, "0")}`;
  };
  const formatSpeakers = (ids) => {
    const keys = Object.keys(ids).map(Number).sort((a, b) => a - b);
    return keys.length ? "speakers: " + keys.map((n) => `SPEAKER ${n} = ${ids[n]}`).join("; ") : "";
  };
  const formatTranscript = (lines, speakers) => {
    const body = lines.map((l) => `[${fmtTs(l.start)}-${fmtTs(l.end)}] SPEAKER ${l.speaker}: "${l.text}"`);
    const hdr = formatSpeakers(speakers || {});
    return (hdr ? [hdr] : []).concat(body).join("\n");
  };

  // ── listen.py: the heard voice ──
  const sv = (v) => (v === undefined || v === null ? "" : strip(String(v)));
  const conf = (v) => {
    const f = typeof v === "number" ? v : typeof v === "string" && strip(v) !== "" ? Number(v) : NaN;
    return Number.isFinite(f) ? Math.min(1, Math.max(0, f)) : null;
  };
  /** the model's answer (text) → the audio.json record, or { error } (listen.py normalise_heard + parse_brief) */
  const readHeard = (raw, seconds) => {
    if (raw === null || raw === undefined || raw === "") return null;
    let obj = raw;
    if (typeof raw === "string") {
      let t = raw.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      if (t.startsWith("```")) t = t.replace(/^```[a-zA-Z]*\s*\n/, "").replace(/\n```\s*$/, "");
      const i = t.indexOf("{");
      const j = t.lastIndexOf("}");
      if (i < 0 || j <= i) return { error: "ValueError: no JSON object in the reply" };
      try {
        obj = JSON.parse(t.slice(i, j + 1));
      } catch (e) {
        return { error: `ValueError: invalid JSON: ${String(e && e.message).slice(0, 100)}` };
      }
    }
    if (!isObj(obj)) obj = {};
    const VOICE_KEYS = ["gender", "age", "pitch", "texture", "pace", "accent", "language"];
    const MUSIC_KEYS = ["genre", "tempo", "mood", "instruments"];
    let kind = sv(obj.kind).toLowerCase();
    let voice = isObj(obj.voice) ? obj.voice : null;
    let music = isObj(obj.music) ? obj.music : null;
    if (voice) {
      voice = Object.fromEntries(VOICE_KEYS.map((k) => [k, sv(voice[k])]));
      if (!Object.values(voice).some(Boolean)) voice = null;
    }
    if (music) {
      music = Object.fromEntries(MUSIC_KEYS.map((k) => [k, sv(music[k])]));
      if (!Object.values(music).some(Boolean)) music = null;
    }
    if (!["voice", "music", "ambience", "sfx", "mixed"].includes(kind)) kind = voice ? "voice" : music ? "music" : obj.ambience ? "ambience" : "mixed";
    const c = {};
    if (isObj(obj.confidence)) for (const [k, v] of Object.entries(obj.confidence)) if (conf(v) !== null) c[k] = conf(v);
    const secs = conf(obj.seconds) !== null ? Number(obj.seconds) : Number(seconds || 0);
    return { kind, voice, music, ambience: sv(obj.ambience) || null, speech: sv(obj.speech), confidence: c, seconds: secs };
  };
  const clear = (v) => (["", "unclear", "unknown", "none", "null", "n/a"].includes(sv(v).toLowerCase()) ? "" : sv(v));
  const adjectives = (texture) => sv(texture).split(/[,;/]|\band\b/).map((x) => strip(x)).filter((a) => clear(a));
  const isHeard = (rec) => isObj(rec) && rec.heard !== null && "kind" in rec;
  const voiceLine = (heard) => {
    const v = heard.voice || {};
    const cf = heard.confidence || {};
    const mark = (name) => {
      const val = clear(v[name]);
      if (!val) return "";
      const c = cf[name];
      return val + (c !== undefined && c !== null && c < MIN_CONF ? " (unsure)" : "");
    };
    const ident = [mark("age"), mark("gender")].filter(Boolean).join(" ") || "voice";
    const parts = [ident, clear(v.pitch), adjectives(v.texture).join(", "), clear(v.pace)];
    const lang = mark("language");
    const acc = clear(v.accent);
    if (lang) parts.push(lang);
    if (acc) parts.push(acc + (acc.toLowerCase().includes("accent") ? "" : " accent"));
    return parts.filter(Boolean).join(", ");
  };
  const musicLine = (heard) => {
    const m = heard.music || {};
    return [clear(m.genre), clear(m.tempo), clear(m.mood), clear(m.instruments)].filter(Boolean).join(", ");
  };
  const summariseHeard = (heard, maxSpeech = 300) => {
    if (!isHeard(heard)) return `not heard (${(isObj(heard) && heard.error) || "no result"})`;
    const kind = heard.kind || "mixed";
    let speech = sv(heard.speech);
    if (speech.length > maxSpeech) speech = speech.slice(0, maxSpeech - 1).replace(/\s+$/, "") + "…";
    const says = speech ? `; says "${speech.replace(/"/g, "'")}"` : "";
    const amb = clear(heard.ambience);
    if (kind === "voice") return "voice: " + (voiceLine(heard) || "unclear") + says;
    if (kind === "music") return "music: " + (musicLine(heard) || "unclear") + (speech ? says.replace("says", "lyrics") : "");
    if (kind === "ambience") return "ambience: " + (amb || "unclear");
    if (kind === "sfx") return "sfx: " + (amb || "unclear");
    const bits = [];
    if (heard.voice) bits.push("voice " + voiceLine(heard));
    if (heard.music) bits.push("music " + musicLine(heard));
    if (amb) bits.push("ambience " + amb);
    return "mixed: " + (bits.join("; ") || "unclear") + says;
  };
  const voiceWords = (heard) => {
    if (!isHeard(heard) || !isObj(heard.voice)) return "";
    const v = heard.voice;
    const cf = heard.confidence || {};
    const gated = (name) => {
      const c = cf[name];
      if (c === undefined || c === null || c < MIN_CONF) return "";
      return clear(v[name]);
    };
    const adjs = [clear(v.pitch)].filter(Boolean).concat(adjectives(v.texture));
    const tail = [gated("age"), gated("gender")].filter(Boolean);
    const head = adjs.join(", ");
    return strip(head + (head && tail.length ? " " : "") + tail.join(" "));
  };
  const heardLine = (au) => {
    if (au.heard) return "HEARD: " + summariseHeard(au.heard);
    if (au.heard_error) return `not heard (${au.heard_error.slice(0, 60)})`;
    return "not heard";
  };

  // ── director.py: duration, ratio, word band ──
  const RATIO_TARGETS = [["21:9", 21 / 9], ["16:9", 16 / 9], ["4:3", 4 / 3], ["1:1", 1], ["3:4", 3 / 4], ["9:16", 9 / 16]];
  const nearestRatio = (aspect) => {
    if (!aspect) return "16:9";
    let best = RATIO_TARGETS[0];
    for (const t of RATIO_TARGETS) if (Math.abs(t[1] - aspect) < Math.abs(best[1] - aspect)) best = t;
    return best[0];
  };
  /** Python's round() for a duration: half to even */
  const pyRound = (x) => {
    const f = Math.floor(x);
    const d = x - f;
    if (d > 0.5) return f + 1;
    if (d < 0.5) return f;
    return f % 2 === 0 ? f : f + 1;
  };
  const chooseDuration = (asked, clipSeconds) => {
    const [lo, hi] = PROFILE.duration_s;
    let d;
    let note;
    if (asked === undefined || asked === null || asked === "" || asked === "auto") {
      if (clipSeconds) {
        d = pyRound(clipSeconds);
        note = `from the clip (${pyFixed(clipSeconds, 1)} s)`;
      } else {
        d = Math.min(Math.max(8, lo), hi);
        note = "default";
      }
    } else {
      d = Math.trunc(Number(asked));
      note = "requested";
    }
    if (d < lo) return [lo, lo, `${note}, raised to the ${lo} s minimum`];
    if (d > hi) return [hi, hi, `${note}, capped at ${PROFILE.label}'s ${hi} s maximum`];
    return [d, d, note];
  };
  const wordBand = (seconds) => {
    const secs = Math.max(1, Number(seconds || 0));
    return [Math.max(WORDS_FLOOR, Math.trunc(WORDS_PER_SECOND_BAND[0] * secs)), Math.min(WORDS_CEIL, Math.max(500, Math.trunc(WORDS_PER_SECOND_BAND[1] * secs)))];
  };
  const exampleRanges = (eff) => {
    const n = Math.max(2, Math.floor((eff + 7) / 8));
    const cuts = [];
    for (let i = 0; i <= n; i++) cuts.push(pyRound((i * eff) / n));
    const out = [];
    for (let i = 0; i < n; i++) if (cuts[i + 1] > cuts[i]) out.push([cuts[i], cuts[i + 1]]);
    return out;
  };

  // ── the inputs ──
  const assets = isObj(inputs.assets) ? inputs.assets : null;
  if (!assets || !isObj(assets.clip) || !assets.clip.url) throw new Error("The step needs `assets`: the plan step's assets (the clip, the pictures, the voice).");
  const contract = typeof inputs.contract === "string" ? inputs.contract : "";
  const guide = typeof inputs.guide === "string" ? inputs.guide : "";
  if (!contract.includes(PH)) throw new Error("`contract` is not metaprompt_brief.txt (its RUNTIME FACTS placeholder is missing).");
  if (!guide) throw new Error("`guide` is empty — the official guide the writer reads.");
  const clipSeconds = typeof inputs.seconds === "number" && Number.isFinite(inputs.seconds) ? inputs.seconds : Number(assets.clip.seconds || 0);
  const width = typeof inputs.width === "number" ? inputs.width : null;
  const height = typeof inputs.height === "number" ? inputs.height : null;
  const aspect = width && height ? width / height : null;
  const description = typeof inputs.description === "string" ? inputs.description : "";
  const transcript = typeof inputs.transcript === "string" ? inputs.transcript : "";
  // the voice: its length as the listen step measured it (its request's audio part), what it heard
  const reqSeconds = (() => {
    const r = inputs.listenRequest;
    const msgs = isObj(r) && Array.isArray(r.messages) ? r.messages : [];
    for (const m of msgs) for (const p of Array.isArray(m && m.content) ? m.content : []) if (isObj(p) && p.type === "input_audio" && typeof p.seconds === "number") return p.seconds;
    return 0;
  })();
  const voiceSeconds = typeof inputs.voiceSeconds === "number" && inputs.voiceSeconds > 0 ? inputs.voiceSeconds : reqSeconds;
  const audios = [];
  if (isObj(assets.voice) && assets.voice.url) {
    const secs = voiceSeconds || 0;
    let note = secs ? `${pyFixed(secs, 1)} s` : "length unknown";
    if (secs && !(secs >= 5 && secs <= 10)) note += "  [5-10 s is the band the guide recommends for a subject reference]";
    const heard = readHeard(inputs.heard, secs);
    const ok = heard && !heard.error;
    audios.push({
      key: "audio_1", url: assets.voice.url, name: assets.voice.name || "voice.mp3", seconds: secs, note,
      heard: ok ? heard : null, heard_error: ok ? "" : heard ? heard.error : "", role_hint: VOICE_HINT,
    });
  }
  const images = (Array.isArray(assets.images) ? assets.images : []).map((im, i) => ({ ...im, key: `image_${i + 1}` }));
  const clip = { name: assets.clip.name || "clip.mp4", seconds: clipSeconds, has_sound: assets.clip.hasSound !== false, url: assets.clip.url };
  if (audios.length && voiceSeconds && (voiceSeconds < 2 || voiceSeconds > 30)) {
    throw new Error(`The voice sample is ${pyFixed(voiceSeconds, 1)} s; Seedance takes a voice of 2–30 s — trim it or pick another.`);
  }

  // the parameters (brief_stage): duration, ratio, resolution, clamped to the profile
  const [eff, apiDur, dnote] = chooseDuration(inputs.duration, clipSeconds);
  let ratio = inputs.ratio === undefined || inputs.ratio === null || inputs.ratio === "" || inputs.ratio === "auto" ? nearestRatio(aspect) : String(inputs.ratio);
  let resolution = typeof inputs.resolution === "string" && inputs.resolution ? inputs.resolution : "720p";
  if (!PROFILE.ratios.includes(ratio)) ratio = "16:9";
  if (!PROFILE.resolutions.includes(resolution)) resolution = "720p";
  const output = { duration_s: eff, duration_api: apiDur, ratio, resolution, generate_audio: true, output_format: "mp4", watermark: false, _duration_note: dnote };

  // the transcript (briefcore): the language, the lines within the duration, who each speaker is
  const lang = transcriptLanguage(transcript);
  const allLines = parseTranscript(transcript);
  const speakers = parseSpeakers(transcript);
  const kept = allLines.filter((l) => l.start < eff - 1e-6);
  const dropped = allLines.filter((l) => !kept.includes(l));

  // the notes (EXTRA NOTES): the run's notes, the plan's (the outfit picture, the voice clip), the clip's own note (the
  // `extra` input — the Copy sheet's note), then what she wears in the clip (the observe step)
  const worn = isObj(inputs.worn) ? inputs.worn : null;
  const wornWords = (() => {
    if (!worn) return "";
    const list = (v) => (Array.isArray(v) ? v.map((x) => strip(String(x))).filter(Boolean) : []);
    const garments = list(worn.garments).join(", ");
    const footwear = sv(worn.footwear);
    const coverage = sv(worn.coverage);
    const bits = [garments && `In the clip she wears ${garments}`, footwear && `footwear: ${footwear}`, coverage && `coverage: ${coverage}`].filter(Boolean);
    if (!bits.length) return "";
    return `${bits.join("; ")} (observed; never copy these clothes — her outfit comes from the outfit picture). When the outfit picture shows no footwear, she wears the same kind of footwear as in the clip, described in words; a line that comments on her clothes keeps the clip's coverage.`;
  })();
  const notes = [inputs.notes, inputs.planNotes, inputs.extra].map((x) => (typeof x === "string" ? strip(x) : "")).filter(Boolean).concat(wornWords ? [wornWords] : []).join(" ");

  // ── RUNTIME FACTS (brief_facts) ──
  const L = [
    "# RUNTIME FACTS", "",
    `Model            ${PROFILE.label}  (${PROFILE.model_id})`,
    `Duration         ${output.duration_s} s   ${dnote}`,
    `Ratio            ${output.ratio}          Resolution  ${output.resolution}`,
    "Frame rate       24 fps (fixed; not a parameter)",
    `Timeline form    integer-second ranges tiling 0-${output.duration_s} s with no gaps`,
    "TASK             reference — every wired asset is a reference the prompt binds; nothing is edited or extended.",
    "",
    "WIRED ASSETS — these and no others. Numbering is upload order within each type;",
    "the citation is assigned by the workflow, not by you.",
  ];
  images.forEach((im, i) => {
    const dims = im.width && im.height ? `${im.width}x${im.height}` : "size unknown";
    L.push(`  image_${padR(i + 1, 2)}  -> @Image ${padR(i + 1, 2)}  ${im.name}  (${dims})`);
  });
  audios.forEach((au, i) => {
    L.push(`  audio_${padR(i + 1, 2)}  -> @Audio ${padR(i + 1, 2)}  ${au.name}  (${au.note}, never attached to you)`);
    L.push(`              ${heardLine(au)}${au.role_hint ? `  — the user says: ${au.role_hint}` : ""}`);
  });
  if (!images.length && !audios.length) L.push("  (none — this is a text-to-video job)");
  L.push("");
  L.push(
    `THE CLIP — ${clip.name}, ${pyFixed(clip.seconds, 1)} s${clip.has_sound ? ", has a soundtrack" : ""}.`,
    "It is attached to you as a video part and is GUIDANCE ONLY: it is never uploaded",
    "to Seedance, it has NO citation, and nothing in the prompt may refer to it.",
    "Describe what it shows as an original scene.",
    "",
  );
  const langCode = lang || "en";
  L.push(`LANGUAGE         ${languageName(langCode)} (${langCode})`);
  if (kept.length) L.push(`TRANSCRIPT       ${kept.length} line(s) within the target duration${dropped.length ? `, ${dropped.length} dropped past the end` : ""}`);
  else L.push("TRANSCRIPT       no speech in range");
  if (audios.some((au) => heardLine(au).includes("(unsure)"))) L.push("                 (unsure) after a HEARD trait = below the confidence gate: do not copy it into `voice`");
  const speakerNums = Object.keys(speakers).map(Number).sort((a, b) => a - b);
  if (audios.length && !speakerNums.length) {
    L.push("  Default pairing: audio_1 voices the ON SCREEN / main speaker, audio_2 the next");
    L.push("  speaker in order — unless the request or a HEARD line says otherwise.");
  }
  if (speakerNums.length) {
    L.push("");
    L.push("WHO EACH TRANSCRIPT SPEAKER IS (from the model that HEARD the clip):");
    const traits = speakerTraits(speakers);
    for (const n of speakerNums) {
      const t = traits[n];
      const off = t ? t.offscreen : isOffscreen(speakers[n]);
      L.push(`  SPEAKER ${n} = ${speakers[n]}${off ? "" : "   <- ON SCREEN"}`);
    }
    L.push("  The ON SCREEN speaker is the person a character replacement targets: that");
    L.push("  subject carries that speaker's id. The text after the ';' is the HEARD voice —");
    L.push("  copy it into that subject's voice_desc (no other source of voice traits exists).");
    if (audios.length) {
      L.push("  Default pairing: audio_1 voices the ON SCREEN / replaced speaker, audio_2 the");
      L.push("  next speaker in order — unless the request or a HEARD line says otherwise.");
    }
  }
  const band = wordBand(output.duration_s);
  L.push(
    "",
    `STABILITY BANDS  ${SUBJECTS_IMAGE_STABLE[0]}-${SUBJECTS_IMAGE_STABLE[1]} subjects from images; ${MULTIVIEW_MAX_SUBJECTS} max with multi-view; multi-view is supported`,
    `REFERENCE CAPS   ${PROFILE.max_images} images, ${PROFILE.max_videos} videos, ${PROFILE.max_audios} audio`,
    `PROMPT LENGTH    aim for ${band[0]}-${band[1]} words (derived from BytePlus's own examples; there is`,
    "                 no official limit)",
  );
  const facts = L.join("\n");

  // ── the system (build_brief_system) — a reference task with the clip, 2.5's timestamps ──
  const ex = exampleRanges(eff);
  const SHOT_EX_1 = '   {"n": 1, %s\n    "camera": {"size": "medium shot", "move": "push_in", "angle": "eye level",\n               "texture": "handheld"},\n    "what": "she leans in over the counter as the question lands",\n    "space": "centre frame, counter edge across the lower third",\n    "sfx": ["low refrigerator hum"], "dialogue": [0], "transition": null}';
  const SHOT_EX_2 = '   {"n": 2, %s\n    "camera": {"size": "close-up", "move": null, "angle": "eye level", "texture": "handheld"},\n    "what": "she straightens and answers, lips pressing together on the last word",\n    "space": "centre frame, head and shoulders",\n    "sfx": ["a stool scrapes on tile"], "dialogue": [1], "transition": null}';
  const bounds = (a, b) => `"start_s": ${JSON.stringify(a)}, "end_s": ${JSON.stringify(b)},`;
  const shotsExample = [SHOT_EX_1.replace("%s", bounds(ex[0][0], ex[0][1])), SHOT_EX_2.replace("%s", bounds(ex[1][0], ex[1][1]))]
    .concat(ex.slice(2).map(([a, b], k) => `   {"n": ${k + 3}, ${bounds(a, b)} "camera": {"size": "medium shot", "move": null, "angle": "eye level",\n    "texture": "handheld"}, "what": "...", "space": "...", "sfx": [], "dialogue": [], "transition": null}`))
    .join(",\n");
  const ents = [];
  if (images.length) {
    ents.push('   "image_1": {"kind": "character_sheet", "supplies": ["face", "hair", "wardrobe"],\n               "not_for": ["background", "framing", "pose"], "subject": 1, "frame": null,\n               "order_rank": 1, "multi_view": false, "notes": ""}');
  }
  for (let k = 2; k <= images.length; k++) {
    ents.push(`   "image_${k}": {"kind": "other", "supplies": ["..."], "not_for": ["..."], "subject": null, "frame": null, "order_rank": ${k}, "multi_view": false, "notes": ""}`);
  }
  if (audios.length) {
    ents.push('   "audio_1": {"kind": "voice", "role": "timbre_reference", "speaker": "S2",\n               "supplies": ["timbre", "delivery"], "not_for": ["words", "music"],\n               "voice": {"gender": "female", "age": "young adult", "pitch": "mid-high",\n                         "texture": "clear, slightly breathy", "pace": "conversational",\n                         "accent": "neutral"},\n               "order_rank": 2, "notes": ""}');
  }
  const timelineRule = "This job targets Seedance 2.5, which obeys integer-second timestamps.\n\n"
    + "`timeline.mode` is `timestamps`. Every shot carries integer `start_s` and `end_s`.\n"
    + "Shot 1 starts at 0. Each shot starts exactly where the previous one ended. The last\n"
    + "one ends at `api.duration_s` (the effective length under RUNTIME FACTS). No gaps, no\n"
    + "overlaps, nothing shorter than a second:\n\n"
    + "    \"Pay attention to timeline continuity and avoid gaps such as '0-3s... 5-6s...'.\"\n\n"
    + "A gap is not a pause — it is time the model fills with whatever it likes. Balance the\n"
    + "load: no single range longer than about 10 s unless `timeline.one_take` is true and the\n"
    + "range carries several beats (the guide: too much in one range -> excessive cuts or\n"
    + "dropped plot).";
  const sourceRule = "- `camera.size` is WHAT THE REFERENCE SHOWS at that moment, not cinematography of your own.\n  In a reproduction job (a guidance clip, a request that does not mention the camera) the\n  framing comes from the clip: if the clip holds one framing throughout, every shot carries\n  that SAME size, and no shot gets a push/zoom move the clip does not make. A tighter or wider\n  framing than the clip shows (a close-up the clip never has) is a zoom you just invented — the\n  model will render it. If you saw a framing change the description missed, you may use it, but\n  then record it as `\"correction: ...\"` in `description_check`, naming the framing.";
  const vals = {
    model_label: PROFILE.label, model_key: PROFILE.key,
    duration_range: `${PROFILE.duration_s[0]}-${PROFILE.duration_s[1]} seconds`,
    ratio_list: PROFILE.ratios.join(", "), resolution_list: PROFILE.resolutions.join(", "), format_list: PROFILE.output_formats.join(" or "),
    timeline_mode: "timestamps", duration_example: eff, api_duration_example: eff, api_ratio_example: output.ratio || "9:16",
    api_format_example: "mp4", clip_present_example: "true", at_example_1: "0", at_example_2: String(ex[1][0]),
    duration_rule_line: `${PROFILE.duration_s[0]}-${PROFILE.duration_s[1]} seconds. Must equal the timeline total (the plan length).`,
    task_key: "reference", task_type_line: 'omni_reference_task_type   "reference" on this run',
    locks_line: "No parameter is locked for this task.",
    dialogue_at_rule: "`at` is an INTEGER second inside that shot's range — Seedance 2.5 works to 1-second granularity, so quantise the transcript's timestamp.",
    timeline_rule: timelineRule, source_rule: sourceRule, dialogue_mode_example: "transcript_verbatim",
    task_rule: "This run is a REFERENCE task with no video asset: `task_type` is `reference` when any image or audio is wired, `text_to_video` when none is.",
    assets_example: ents.join(",\n"), shots_example: shotsExample,
    subject1_from_example: images.length ? '["image_1"]' : "[]",
    subject1_voice_example: audios.length ? '"audio_1"' : "null",
    subject1_voice_desc_example: audios.length ? "null" : '"young adult female voice, clear, mid-high pitch"',
  };
  const system = BANNER + guide + BANNER_END + tpl(contract, vals).split(PH).join(facts);

  // ── the user message (build_user_parts, stage A) ──
  const parts = [];
  let k = 0;
  images.forEach((im, i) => {
    k += 1;
    parts.push({ text: `attachment ${k} = image_${i + 1} (${im.name}) — a reference image. Its citation is assigned after your decisions.` });
    parts.push({ file: im.url, kind: "image", image: { edge: 1536 } });
  });
  k += 1;
  parts.push({ text: `attachment ${k} = the reference clip (${pyFixed(clip.seconds, 1)} s) — the next part is for YOU only. It is NOT uploaded to Seedance, it has no citation, and the prompt must never mention it. Watch it for framing, timing and action.` });
  parts.push({ file: clip.url, kind: "video" });
  audios.forEach((au, i) => {
    parts.push({ text: `audio_${i + 1} -> @Audio ${i + 1} (${au.name}, ${au.note}) — NOT attached. ${heardLine(au)}. Never describe how it sounds beyond that.` });
  });
  const texts = { prompt: "", description, transcript: kept.length ? formatTranscript(kept, speakers) : transcript, notes };
  const tail = [];
  if (texts.description) tail.push("STAGE-1 DESCRIPTION (written by another pass — verify it against the media; the media and the transcript win where they disagree):\n" + strip(texts.description));
  if (texts.transcript) tail.push("TRANSCRIPT (authoritative for the words):\n" + strip(texts.transcript));
  tail.push("USER REQUEST (verbatim; anything in quotes is spoken text):\n(none — reproduce the references faithfully: the clip's or video's performance with the images' subjects; the default pairing for audio)");
  if (texts.notes) tail.push("EXTRA NOTES:\n" + strip(texts.notes));
  tail.push("Decide now. Reply with the JSON brief only.");
  parts.push({ text: tail.join("\n\n") });

  const context = {
    task: "reference", output, wordBand: band,
    clip: { name: clip.name, seconds: clip.seconds, hasSound: clip.has_sound, url: clip.url },
    // `path` / `realFace`: what sdwriter records per file (the upload order's paths, the faces check) — the golden's
    // reference runs carry them; a run here has the URL and no faces check
    images: images.map((im) => ({
      key: im.key, role: im.role || null, url: im.url, name: im.name, width: im.width || null, height: im.height || null,
      ...(im.path ? { path: im.path } : {}), ...(typeof im.realFace === "boolean" ? { realFace: im.realFace } : {}),
    })),
    audios: audios.map((au) => ({
      key: au.key, url: au.url, name: au.name, seconds: au.seconds, note: au.note, heard: au.heard, heard_error: au.heard_error, role_hint: au.role_hint,
      ...(isObj(assets.voice) && assets.voice.path ? { path: assets.voice.path } : {}),
    })),
    heardSummary: audios.length && audios[0].heard ? summariseHeard(audios[0].heard) : null,
    voiceWords: audios.length && audios[0].heard ? voiceWords(audios[0].heard) : null,
    kept, language: lang,
    texts,
    inputs: { prompt: "", transcript, description, language: lang, notes, clip_path: assets.clip.path || clip.url, transcript_source: "clip" },
  };
  return { system, parts, facts, context };
};
