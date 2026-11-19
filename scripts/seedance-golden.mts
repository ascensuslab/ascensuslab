// `npm run seedance:golden` — Video · Seedance 2.5 (slice SD1, 2026-10-15; docs/SEEDANCE25_PORT.md). PURE: no network,
// no database, no model. The fixtures are the three reference runs of 2026-10-02 (docs/seedance25-handoff/examples/ —
// busstop, hallway, park; scripts/fixtures/seedance/<run>/: the inputs, the models' recorded answers, and what sdwriter
// itself sent and wrote — its call ledger's messages, its brief.json, its transcript.txt, remake.py's patched prompt).
// Every script runs as the recipe runs it: its module (src/lib/workflows/builtins/scripts/<key>.js), JSON in and out.
//   T  the texts: the module in sync with src/lib/seedance/sdwriter/, each copy's sha256 = the original's (and byte for
//      byte against ~/Projects/SEEDANCE2.5 when that folder is on this machine)
//   P  the plan: the citation order, the names, the perception messages = sdwriter's (describe / transcribe / listen)
//   R  the transcript: the two recorded readings → agree → transcript.txt, byte for byte
//   A  stage A: the director's message = sdwriter's (system sha256 + its first 300 chars, every text part); the brief
//      checks on every recorded attempt = sdwriter's verdicts; the repair words = its repair turn's
//   B  stage B: the brief that stands = sdwriter's brief.json; the writer's message = sdwriter's (system + every text)
//   V  the patches: remake.py's output byte for byte; against the example prompt.txt ON STRUCTURE (the section headers in
//      order, the shot ranges and their bounds, every dialogue line verbatim and in order with its speaker, the @Image /
//      @Audio binding lines, the Notes' delivery rules); the example's validate.json passes; the example's brief passes
//      the B-checks
//   C  the check: passes on the three patched prompts and the three example prompts; a broken prompt fails in words
//   S  the settings: the references in citation order, the provider's citation grammar, the parameters
//   N  no voice: the default of handoff §7 (no @Audio, the patches skipped)
//   W  the workflow: validates, its limits = the code's
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FIX = join(ROOT, "scripts", "fixtures", "seedance");
const EXAMPLES = join(ROOT, "docs", "seedance25-handoff", "examples");
const ORIGINALS = "/Users/daniel/Projects/SEEDANCE2.5/sdwriter";
type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
let pass = 0;
const fails: string[] = [];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function check(name: string, ok: boolean, info?: unknown): void {
  if (ok) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fails.push(name);
    console.log(`FAIL  ${name}${info === undefined ? "" : ` — ${typeof info === "string" ? info : JSON.stringify(info).slice(0, 600)}`}`);
  }
}
const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
const read = (p: string) => readFileSync(p, "utf8");
const json = (p: string) => JSON.parse(read(p)) as Any;
// no fetch, ever
globalThis.fetch = (async () => {
  throw new Error("offline (the seedance golden)");
}) as typeof fetch;

const T = await import("@/lib/seedance/texts.generated");
const { SCRIPTS } = await import("@/lib/workflows/builtins/scripts.generated");
// each script's module, as the recipe imports it (src/lib/recipes/seedance.ts)
const FNS = new Map<string, (inputs: Obj) => Obj>();
for (const key of Object.keys(SCRIPTS)) {
  FNS.set(key, ((await import(pathToFileURL(join(ROOT, "src", "lib", "workflows", "builtins", "scripts", `${key}.js`)).href)) as Any).default);
}
const runScript = (key: keyof typeof SCRIPTS, inputs: Obj): { ok: true; outputs: Any } | { ok: false; error: string } => {
  try {
    return { ok: true, outputs: JSON.parse(JSON.stringify(FNS.get(key)!(JSON.parse(JSON.stringify(inputs))))) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
};
const run = (key: keyof typeof SCRIPTS, inputs: Obj): Any => {
  const r = runScript(key, inputs);
  if (!r.ok) throw new Error(`${key}: ${r.error}`);
  return r.outputs;
};
const runErr = (key: keyof typeof SCRIPTS, inputs: Obj): string => {
  const r = runScript(key, inputs);
  return r.ok ? "" : r.error;
};

// ── T ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const { buildTextsModule, TEXTS_FILE, TEXT_FILES, TEXTS_DIR } = (await import(pathToFileURL(join(ROOT, "scripts", "seedance-texts.mts")).href)) as Any;
  check("T texts.generated.ts = what `npm run seedance:texts` writes (no drift)", read(TEXTS_FILE) === buildTextsModule());
  // the sha256 of sdwriter's own files on 2026-10-15 (docs/SEEDANCE25_PORT.md "The prompts")
  const PINS: Record<string, string> = {
    "metaprompt_brief.txt": "5f4567b0fbe777a5fc757572645c83d597acc3019b8edd8fb1c151a516976f0b",
    "metaprompt_write.txt": "e4f501ca59d3e4f93a81c4f4683b61d8b379e17efea3503c65102f2c4d5afc06",
    "seedance-2.5-spec.md": "c6fcb0e406ec790109a12ce686e567fbb8786be9a5c864f39385dbfdb94c81b6",
  };
  for (const [file, pin] of Object.entries(PINS)) check(`T ${file}: the copy's sha256 = sdwriter's (${pin.slice(0, 12)}…)`, sha(read(join(TEXTS_DIR, file))) === pin);
  if (existsSync(ORIGINALS)) {
    const orig = { "metaprompt_brief.txt": "metaprompt_brief.txt", "metaprompt_write.txt": "metaprompt_write.txt", "seedance-2.5-spec.md": "guides/seedance-2.5-spec.md" } as Record<string, string>;
    for (const [file, o] of Object.entries(orig)) check(`T ${file}: byte for byte = ${ORIGINALS}/${o}`, read(join(TEXTS_DIR, file)) === read(join(ORIGINALS, o)));
  } else console.log(`(T: ${ORIGINALS} is not on this machine — the originals' byte check skipped; the pins above hold)`);
  const names = (TEXT_FILES as [string, string][]).map(([n]) => n);
  check("T the module exports the seven texts", names.every((n) => typeof (T as Obj)[n] === "string" && ((T as Obj)[n] as string).length > 100), names);
}

// the shared check_brief block: brief-check.js and write-message.js carry it character for character
{
  const block = (code: string) => {
    const a = code.indexOf("// ── check_brief (shared");
    const b = code.indexOf("// ── end check_brief ──");
    return a >= 0 && b > a ? code.slice(a, b) : "";
  };
  const one = block(SCRIPTS["seedance/brief-check"]);
  check("T the check_brief block is the same text in brief-check.js and write-message.js", one.length > 1000 && one === block(SCRIPTS["seedance/write-message"]), [one.length, block(SCRIPTS["seedance/write-message"]).length]);
}

const RUNS = ["busstop", "hallway", "park"] as const;
const ROLES = ["face", "expressions", "body", "outfit"];
for (const short of RUNS) {
  const inp = json(join(FIX, short, "inputs.json"));
  const rep = json(join(FIX, short, "replies.json"));
  const exp = json(join(FIX, short, "expected.json"));
  const ex = join(EXAMPLES, `${inp.run}-v2voice`);
  const tag = `[${short}]`;
  const clipUrl = `https://storage.realstagram.ai/uploads/u/${inp.clip.name}`;

  // ── P ──
  const job = { characters: [{ name: "Elena", gender: "female", ...Object.fromEntries(ROLES.map((r, i) => [r, { url: `https://storage.realstagram.ai/u/${r}.png?i=${i}` }])) }] };
  const plan = run("seedance/plan", { clip: clipUrl, seconds: inp.clip.seconds, job, references: { outfit: { name: "Black leather jacket & combat boots" } }, voice: "https://storage.realstagram.ai/u/elena-english.mp3", override: null });
  check(`P ${tag} the pictures in citation order — face, expressions / angles, body, outfit — named by role (the outfit by its name)`,
    same(plan.assets.images.map((x: Any) => [x.role, x.name]), [["face", "face-ref.png"], ["expressions", "face-angles-ref.png"], ["body", "body-ref.png"], ["outfit", "outfit-black-leather-jacket-combat-boots.png"]]), plan.assets.images);
  check(`P ${tag} write on, listen on (a voice), her pronoun, the plan's notes (the outfit picture, the voice clip)`,
    plan.write === true && plan.listen === true && plan.pronoun === "her" &&
    plan.planNotes === "She wears the outfit from the outfit picture, never the clothes she wears in the clip. Her voice timbre and accent come from the voice clip.");
  check(`P ${tag} describe: sdwriter's system verbatim and its user text (the clip, then the length to 0.1 s)`,
    T.DESCRIBE_SYSTEM === exp.describe.system && same(plan.describeParts.map((x: Any) => ("text" in x ? x.text : x.kind)), [...exp.describe.shape.map((k: string) => (k === "video_url" ? "video" : null)).filter(Boolean), ...exp.describe.user]),
    [plan.describeParts, exp.describe.user]);
  check(`P ${tag} transcribe: sdwriter's one-call system verbatim and its user text (the length to 0.01 s)`,
    T.TRANSCRIBE_SYSTEM === exp.transcribe.system && plan.transcribeParts[1].text === exp.transcribe.user[0] && plan.transcribeParts[0].kind === "video", [plan.transcribeParts[1].text, exp.transcribe.user[0]]);
  check(`P ${tag} listen: sdwriter's system verbatim; its user text without the length sentence (unknown before the call — sdwriter's own rule for an unmeasured file)`,
    T.LISTEN_SYSTEM === exp.listen.system && plan.listenParts[1].text === exp.listen.user[0].replace(/ It is [\d.]+ seconds long\./, "") && plan.listenParts[0].kind === "audio", [plan.listenParts[1].text, exp.listen.user[0]]);

  // ── R ──
  const a = JSON.parse(rep.transcribeA);
  const b = JSON.parse(rep.transcribeB);
  const agree = run("seedance/transcript-agree", { a, b });
  const pick = run("seedance/transcript-pick", { a, b, tie: null });
  check(`R ${tag} the two readings agree (sdwriter's words: ${agree.reason}) — no tiebreak`, agree.needTiebreak === false && /^consensus OK \(pattern [AB]+, text similarity \d\.\d\d\)$/.test(agree.reason), agree);
  check(`R ${tag} transcript.txt, byte for byte (the first model's reading, the speakers and who they are, the lines)`, pick.transcript === exp.transcript.replace(/\n$/, "") && pick.pick === "a", [pick.transcript, exp.transcript]);

  // ── A ──
  const assets = {
    clip: { url: clipUrl, name: inp.clip.name, seconds: inp.clip.seconds, hasSound: inp.clip.hasSound, path: inp.clip.path },
    images: inp.images.map((im: Any, i: number) => ({ role: ROLES[i], url: `https://storage.realstagram.ai/u/${im.name}`, name: im.name, width: im.width, height: im.height, path: im.path, realFace: im.realFace })),
    voice: { url: "https://storage.realstagram.ai/u/voice.mp3", name: inp.voice.name, path: inp.voice.path },
  };
  const bm = run("seedance/brief-message", {
    contract: T.METAPROMPT_BRIEF, guide: T.SEEDANCE_GUIDE, assets, seconds: inp.clip.seconds, width: 1080, height: 1920,
    description: rep.describe.trim(), transcript: pick.transcript, heard: rep.listen, voiceSeconds: inp.voice.seconds,
    notes: inp.notes, duration: inp.duration, ratio: inp.ratio, resolution: "720p",
  });
  check(`A ${tag} stage A's system = sdwriter's, byte for byte (${exp.brief.systemChars} chars, sha256 ${exp.brief.systemSha256.slice(0, 12)}…)`, sha(bm.system) === exp.brief.systemSha256 && bm.system.length === exp.brief.systemChars);
  check(`A ${tag} its first 300 chars (the pin)`, bm.system.slice(0, 300) === exp.brief.systemHead);
  const textsA = bm.parts.filter((p: Any) => "text" in p).map((p: Any) => p.text);
  check(`A ${tag} stage A's user message = sdwriter's: every text part verbatim, the files in their places (4 pictures at 1536, the clip)`,
    same(textsA, exp.brief.user) && same(bm.parts.map((p: Any) => ("text" in p ? "text" : p.kind === "image" ? "image_url" : "video_url")), exp.brief.shape) &&
    bm.parts.filter((p: Any) => p.kind === "image").every((p: Any) => p.image?.edge === 1536), { textsA: textsA.map((t: string) => t.slice(0, 80)) });
  const attempts = rep.brief as string[];
  attempts.forEach((ans, i) => {
    const c = run("seedance/brief-check", { answer: ans, context: bm.context, parts: bm.parts });
    check(`A ${tag} attempt ${i + 1}: the brief checks = sdwriter's verdict (${rep.briefFails[i].length ? rep.briefFails[i][0].slice(0, 60) + "…" : "pass"})`, same(c.fails, rep.briefFails[i]) && c.repair === rep.briefFails[i].length > 0, c.fails);
    if (i === 0 && exp.brief.repairUser) {
      check(`A ${tag} the repair turn's words = sdwriter's; the repair message = the stage-A message + the answer + those words`,
        c.repairText === exp.brief.repairUser && c.repairParts.length === bm.parts.length + 2 && c.repairParts[c.repairParts.length - 1].text === exp.brief.repairUser &&
        c.repairParts[c.repairParts.length - 2].text.endsWith(ans));
    }
  });

  // ── B ──
  const wm = run("seedance/write-message", { contract: T.METAPROMPT_WRITE, guide: T.SEEDANCE_GUIDE, context: bm.context, answer: attempts[0], repairAnswer: attempts[1] ?? null });
  check(`B ${tag} the brief that stands (${attempts.length > 1 ? "the repaired one" : "the first"}) coerced and computed = sdwriter's brief.json, key for key`, same(wm.brief, exp.briefAtWrite) && wm.repaired === attempts.length > 1);
  check(`B ${tag} stage B's system = sdwriter's, byte for byte (${exp.write.systemChars} chars — the sections this job needs, the writer's facts)`, sha(wm.system) === exp.write.systemSha256 && wm.system.length === exp.write.systemChars);
  check(`B ${tag} its first 300 chars (the pin)`, wm.system.slice(0, 300) === exp.write.systemHead);
  const textsB = wm.parts.filter((p: Any) => "text" in p).map((p: Any) => p.text);
  check(`B ${tag} stage B's user message = sdwriter's (the citations, the raw transcript, the notes twice, THE BRIEF dumped twice)`,
    same(textsB, exp.write.user) && same(wm.parts.map((p: Any) => ("text" in p ? "text" : p.kind === "image" ? "image_url" : "video_url")), exp.write.shape));
  check(`B ${tag} the brief passes its checks once more (sdwriter's record)`, same(wm.briefFails, []), wm.briefFails);

  // ── V ──
  const pt = run("seedance/patches", {
    prompt: rep.write, brief: wm.brief, hasVoice: true, voiceMode: "accent", language: "English", pronoun: "her", heard: rep.listenV2, speaker: "Elena",
  });
  check(`V ${tag} the patched prompt = remake.py's patch_prompt (accent mode, heard as Spanish, the brief's speaker "${inp.speakerV2}"), byte for byte`,
    pt.prompt === exp.patched.replace(/\s+$/, "") && pt.speaker === inp.speakerV2 && pt.accent === "Spanish", pt.prompt.slice(0, 200));
  check(`V ${tag} the provider's grammar on the wire: @Image1 … @Audio1, nothing else changed`,
    pt.promptWire === pt.prompt.replace(/@(Image|Audio) (\d)/g, "@$1$2") && !/@(Image|Audio) \d/.test(pt.promptWire));
  const example = read(join(ex, "prompt.txt")).replace(/\s+$/, "");
  const exBrief = json(join(ex, "brief.json"));
  const headers = (t: string) => t.split("\n").filter((l) => /^(Asset bindings|Summary|Subjects|Style|Shot list|Sound|Notes):\s*$/.test(l));
  const ranges = (t: string) => [...t.matchAll(/^(\d+)-(\d+)s:/gm)].map((m) => [Number(m[1]), Number(m[2])]);
  const bindings = (t: string) => t.split("\n\n")[0].split("\n").slice(1);
  const notes = (t: string) => t.slice(t.indexOf("\nNotes:\n") + 8).split("\n").filter(Boolean);
  const delim = exBrief.dialogue.delimiter === "braces" ? /\{([^{}]*)\}/g : /"([^"\n]*)"/g;
  const spoken = (t: string) => [...t.matchAll(delim)].map((m) => m[1]);
  check(`V ${tag} vs the example prompt.txt: the seven section headers in order`, same(headers(pt.prompt), headers(example)) && headers(example).length === 7, [headers(pt.prompt), headers(example)]);
  check(`V ${tag} vs the example: the same ${ranges(example).length} shot ranges, the same second bounds`, same(ranges(pt.prompt), ranges(example)), [ranges(pt.prompt), ranges(example)]);
  check(`V ${tag} vs the example: every dialogue line verbatim, in order (${exBrief.dialogue.lines.length} lines, the brief's speakers)`,
    same(spoken(pt.prompt), exBrief.dialogue.lines.map((l: Any) => l.text)) && same(spoken(example), exBrief.dialogue.lines.map((l: Any) => l.text)) &&
    same(wm.brief.dialogue.lines.map((l: Any) => [l.speaker, l.text]), exBrief.dialogue.lines.map((l: Any) => [l.speaker, l.text])), [spoken(pt.prompt), exBrief.dialogue.lines.map((l: Any) => l.text)]);
  check(`V ${tag} vs the example: the @Image / @Audio binding lines`, same(bindings(pt.prompt), bindings(example)), [bindings(pt.prompt), bindings(example)]);
  const RULES = ["Both speak natural, native, unscripted English", "No captions, subtitles or on-screen text.", "The voices sit naturally inside the scene", `${inp.speakerV2} speaks English with exactly the accent heard in @Audio 1 (heard as a Spanish accent)`];
  check(`V ${tag} vs the example: the Notes — the same lines (the delivery rules among them), the order aside (the example was patched twice)`,
    same([...notes(pt.prompt)].sort(), [...notes(example)].sort()) && RULES.every((r) => notes(pt.prompt).some((l) => l.startsWith(r))), [notes(pt.prompt).length, notes(example).length]);
  check(`V ${tag} the example's validate.json: status pass, nothing failed`, (() => {
    const v = json(join(ex, "validate.json"));
    return v.status === "pass" && v.checks.failed === 0;
  })());
  // the example's brief (the patched one) through the B-checks
  const exCheck = run("seedance/brief-check", { answer: JSON.stringify(exBrief), context: bm.context, parts: bm.parts });
  check(`V ${tag} the example's brief.json passes the brief checks`, exCheck.fails.length === 0, exCheck.fails);
  check(`V ${tag} the brief's patches: audio_1 supplies timbre + accent + intonation, the accent Spanish, the four rules in the constants`,
    same(pt.brief.assets.audio_1.supplies, ["timbre", "accent", "intonation"]) && pt.brief.assets.audio_1.voice.accent === "Spanish" &&
    RULES.slice(0, 3).every((r) => pt.brief.constants.some((c: string) => c.startsWith(r.replace(/\.$/, "")))));

  // ── C ──
  const ck = run("seedance/check", { prompt: pt.prompt, plan: wm.plan, assets: plan.assets, edited: false });
  check(`C ${tag} the patched prompt passes the checks (warnings: ${ck.warnings.length ? ck.warnings.map((w: string) => w.slice(0, 50)).join(" | ") : "none"})`, ck.ok === true && ck.fails.length === 0, ck);
  const ckEx = run("seedance/check", { prompt: example, plan: wm.plan, assets: plan.assets, edited: false });
  check(`C ${tag} the example prompt.txt passes the checks`, ckEx.ok === true, ckEx);
  check(`C ${tag} the check's speaker rule: no line given to the wrong person on screen`, !ck.warnings.some((w: string) => /given to|but the prompt gives/.test(w)), ck.warnings);
  const line0 = exBrief.dialogue.lines[0].text as string;
  const broken = [
    ["a dialogue line dropped", pt.prompt.replace(line0, "Hello there."), /ch 40: planned line/],
    ["the shot ranges with a gap", pt.prompt.replace(/^(\d+)-(\d+)s:/m, (m: string, x: string, y: string) => `${x}-${Number(y) - 1}s:`), /ch 30: gap|ch 30/],
    ["the sections out of order", pt.prompt.replace("Summary:", "Summaryx:").replace("\nStyle:", "\nSummary:\nx\n\nStyle:"), /ch 1: sections out of order/],
    ["the one take never stated", pt.prompt.replace(/One single continuous[^.]*\./i, "").replace(/single continuous|one continuous|continuous (?:take|shot)|one-take|single-take|no cuts|unbroken|one take|single take/gi, "flowing"), /ch 37/],
    ["@Image 4 never cited", pt.prompt.split("\n").filter((l: string) => !l.includes("@Image 4")).join("\n").replace(/@Image 4/g, "the outfit"), /ch 10: @Image 4 is supplied but never cited/],
    ["a @Video citation", pt.prompt.replace("Shot list:\n", "Shot list:\nRefer to @Video 1.\n"), /ch 20: @Video 1/],
  ] as const;
  for (const [what, prompt, want] of broken) {
    const err = runErr("seedance/check", { prompt, plan: wm.plan, assets: plan.assets, edited: false });
    check(`C ${tag} a broken prompt fails in words: ${what}`, want.test(err), err.slice(0, 300));
  }

  if (short === "busstop") {
    const wrong = pt.prompt.replace("The off-screen companion says in English {You look really good.}", "Subject 1 says in English {You look really good.}");
    const err = runErr("seedance/check", { prompt: wrong, plan: wm.plan, assets: plan.assets, edited: false });
    check(`C ${tag} a line given to the wrong person on screen fails in words (the companion's "You look really good." given to Subject 1)`,
      wrong !== pt.prompt && /ch 40: line 'You look really good\.' is S1's \(the off-screen companion\) but the prompt gives it to subject 1/.test(err), err.slice(0, 300));
  }

  // ── S ──
  const ok = run("seedance/settings", { checked: true, assets: plan.assets, prompt: pt.promptWire, resolution: "720p", duration: "auto", ratio: "9:16", clipSeconds: inp.clip.seconds, planned: wm.plan.duration, voiceSeconds: inp.voice.seconds });
  check(`S ${tag} what Seedance gets: the four pictures then the voice in citation order, the patched prompt, 720p · 9:16 · ${wm.plan.duration} s · sound · no watermark · mp4 (= the run's api_params.json)`, (() => {
    const api = json(join(ex, "api_params.json")).parameters;
    return same(ok.images, plan.assets.images.map((x: Any) => x.url)) && same(ok.audios, [plan.assets.voice.url]) && ok.prompt === pt.promptWire &&
      same(ok.settings, { resolution: api.resolution, duration: api.duration, ratio: api.ratio, generate_audio: api.generate_audio, watermark: api.watermark, output_format: api.output_format });
  })(), ok.settings);
}

// ── S / N / R: the edges ─────────────────────────────────────────────────────────────────────────────────────────
{
  const assets = { clip: { url: "https://storage.realstagram.ai/u/reel.mp4", name: "reel.mp4", seconds: 9.6 }, images: [{ role: "face", url: "https://storage.realstagram.ai/u/f.png", name: "face-ref.png" }], voice: null };
  check("S unchecked → refused (the video waits for the checks)", /has not passed its checks/.test(runErr("seedance/settings", { checked: false, assets, prompt: "x" })));
  const s = run("seedance/settings", { checked: true, assets, prompt: "@Image 1 is her.", duration: "auto", clipSeconds: 9.6 });
  check("S auto = the clip rounded (9.6 → 10 s); no voice → reference_audios left out; the defaults 720p · 9:16", s.settings.duration === 10 && s.audios === null && s.settings.resolution === "720p" && s.settings.ratio === "9:16" && s.prompt === "@Image1 is her.", s);
  check("S a voice of 31 s → refused before the paid step", /voice sample is 31\.0 s/.test(runErr("seedance/settings", { checked: true, assets, prompt: "x", voiceSeconds: 31 })));
  check("S a length of 40 → 30 (the model's ceiling); 2 → 4", run("seedance/settings", { checked: true, assets, prompt: "x", duration: 40 }).settings.duration === 30 && run("seedance/settings", { checked: true, assets, prompt: "x", duration: 2 }).settings.duration === 4);
  // N: no voice — the writer describes a voice; the patches are skipped
  const inp = json(join(FIX, "busstop", "inputs.json"));
  const rep = json(join(FIX, "busstop", "replies.json"));
  const exp = json(join(FIX, "busstop", "expected.json"));
  const nv = run("seedance/brief-message", {
    contract: T.METAPROMPT_BRIEF, guide: T.SEEDANCE_GUIDE, seconds: inp.clip.seconds, description: rep.describe.trim(), transcript: exp.transcript.replace(/\n$/, ""),
    assets: { clip: { url: "https://storage.realstagram.ai/u/c.mp4", name: "c.mp4", seconds: inp.clip.seconds }, images: [{ role: "face", url: "https://storage.realstagram.ai/u/f.png", name: "face-ref.png" }], voice: null },
    notes: "Copy the clip.", duration: "auto", ratio: "9:16",
  });
  check("N no voice: no audio_1 anywhere in the facts, the example asks for a voice_desc (null voice), the audio example left out; the duration from the clip (10.9 s → 11)",
    !/audio_1/.test(nv.facts) && /"voice": null/.test(nv.system) && /"voice_desc": "young adult female voice, clear, mid-high pitch"/.test(nv.system) && !/"audio_1": \{"kind"/.test(nv.system) &&
    /Duration         11 s   from the clip \(10\.9 s\)/.test(nv.facts) && /size unknown/.test(nv.facts));
  const np = run("seedance/patches", { prompt: "Asset bindings:\n@Image 1 is Subject 1.\n\nNotes:\nNo BGM.", brief: { subjects: [] }, hasVoice: false, voiceMode: "accent" });
  check("N no voice: the patches skipped (the prompt as written, only the wire grammar)", np.patched === false && np.prompt === "Asset bindings:\n@Image 1 is Subject 1.\n\nNotes:\nNo BGM." && np.promptWire.includes("@Image1"));
  const ov = run("seedance/patches", { prompt: null, override: "  My own prompt with @Image 1.  ", hasVoice: true });
  check("N a hand-written prompt goes as written (edited), the wire grammar only", ov.edited === true && ov.prompt === "My own prompt with @Image 1." && ov.promptWire === "My own prompt with @Image1.");
  const plan0 = run("seedance/plan", { clip: "https://storage.realstagram.ai/u/reel.mp4", seconds: 12, job: { characters: [{ name: "Ana", gender: "female", face: { url: "https://storage.realstagram.ai/u/f.jpg" } }] }, voice: null, override: "x" });
  check("N plan: a hand-written prompt → write off (every call skipped); no voice → listen off, no listenParts; only the face → one picture", plan0.write === false && plan0.listen === false && plan0.listenParts === null && plan0.assets.images.length === 1);
  check("N plan: a character without a face picture → refused in words", /has no face picture yet/.test(runErr("seedance/plan", { clip: "https://storage.realstagram.ai/u/r.mp4", job: { characters: [{ name: "Ana" }] } })));
  // R: a disagreement and its tiebreak
  const t = (spk: number[], words: string[]) => ({ language: "en", speech: true, turns: spk.map((s, i) => ({ speaker: s, start: i * 2, end: i * 2 + 1.5, text: words[i], who: s === 1 ? "off-screen; adult male voice" : "woman in red; young adult female voice" })) });
  const A = t([1, 2], ["Hi there.", "Hello!"]);
  const Bd = t([1, 1], ["Hi there.", "Hello!"]);
  const ag = run("seedance/transcript-agree", { a: A, b: Bd });
  check("R two readings that differ → the tiebreak (sdwriter's words)", ag.needTiebreak === true && /^DISAGREEMENT \(speaker patterns differ: AB vs A\)$/.test(ag.reason), ag);
  const pk = run("seedance/transcript-pick", { a: A, b: Bd, tie: Bd });
  check("R the tiebreaker agrees with the second → the second reading stands", pk.pick === "b" && /SPEAKER 1: "Hi there\. Hello!"/.test(pk.transcript), pk);
  const pk2 = run("seedance/transcript-pick", { a: null, b: A, tie: null });
  check("R one reading only → it carries the transcript", pk2.pick === "b" && /\[00:00\.00-00:01\.50\] SPEAKER 1: "Hi there\."/.test(pk2.transcript) && /speakers: SPEAKER 1 = off-screen; adult male voice; SPEAKER 2 = woman in red/.test(pk2.transcript), pk2.transcript);
  check("R both failed → refused in words", /Neither transcription model answered/.test(runErr("seedance/transcript-pick", { a: null, b: null })));
  check("R no speech → NO SPEECH DETECTED", run("seedance/transcript-pick", { a: { language: "none", speech: false, turns: [] }, b: null }).transcript === "NO SPEECH DETECTED");
}

// ── E (EX2, 2026-10-25): her extras — references after the outfit, each named by its label, ≤ the model's 30 ──────────
{
  const U_ = "https://storage.realstagram.ai/characters/u/c/refs";
  const job = { characters: [{ name: "Elena", gender: "female", face: { url: `${U_}/xf.png` }, expressions: { url: `${U_}/e.png` }, outfit: { url: "https://storage.realstagram.ai/wardrobe/u/o.jpg" } }] };
  const extras = [{ url: `${U_}/xt.png`, label: "Tattoo on her left wrist", assetId: "xt" }, { url: `${U_}/xs.webp`, label: "Solo sheet", assetId: "xs" }, { url: `${U_}/xt2.png`, label: "Tattoo on her left wrist", assetId: "xt2" }];
  const plan = run("seedance/plan", { clip: "https://storage.realstagram.ai/u/reel.mp4", seconds: 9, job, references: { outfit: { name: "Red dress" } }, voice: null, override: null, extras });
  check("E plan: her extras after the outfit (no body picture = one number fewer), each named by its label — the writer reads what a picture is for from its name; a second of the same name gets -2",
    same(plan.assets.images.map((x: Any) => [x.role, x.name]), [["face", "face-ref.png"], ["expressions", "face-angles-ref.png"], ["outfit", "outfit-red-dress.jpg"], ["extra", "tattoo-on-her-left-wrist.png"], ["extra", "solo-sheet.webp"], ["extra", "tattoo-on-her-left-wrist-2.png"]]), plan.assets.images);
  const bm = run("seedance/brief-message", {
    contract: T.METAPROMPT_BRIEF, guide: T.SEEDANCE_GUIDE, assets: plan.assets, seconds: 9, width: 1080, height: 1920,
    description: "A woman walks.", transcript: "NO SPEECH DETECTED", heard: null, notes: "Copy the clip.", duration: "auto", ratio: "9:16",
  });
  check("E the director's facts list them by name and citation (@Image 4–6), and each is an attachment of its own",
    /image_4 +-> @Image 4 +tattoo-on-her-left-wrist\.png/.test(bm.facts) && /image_5 +-> @Image 5 +solo-sheet\.webp/.test(bm.facts) && /image_6 +-> @Image 6 +tattoo-on-her-left-wrist-2\.png/.test(bm.facts) &&
      (bm.parts as Any[]).filter((x) => typeof x.text === "string" && /^attachment \d+ = image_\d+ \(/.test(x.text)).length === 6, bm.facts);
  const st = run("seedance/settings", { checked: true, assets: plan.assets, prompt: "@Image 1 is her; @Image 4 on her wrist.", duration: "auto", clipSeconds: 9 });
  check("E settings: reference_images in citation order, her extras last; the wire grammar", same(st.images, [`${U_}/xf.png`, `${U_}/e.png`, "https://storage.realstagram.ai/wardrobe/u/o.jpg", `${U_}/xt.png`, `${U_}/xs.webp`, `${U_}/xt2.png`]) && st.prompt === "@Image1 is her; @Image4 on her wrist.", st.images);
  const many = Array.from({ length: 27 }, (_, i) => ({ url: `${U_}/m${i}.png`, label: `Extra ${i}` }));
  check("E plan: past the model's 30 pictures → refused in words, before anything is paid", /Seedance 2\.5 takes at most 30 pictures; this run has 31\. Leave out 1 of her extras\./.test(runErr("seedance/plan", { clip: "https://storage.realstagram.ai/u/reel.mp4", job: { characters: [{ ...job.characters[0], body: { url: `${U_}/b.png` } }] }, extras: many })));
  const none = run("seedance/plan", { clip: "https://storage.realstagram.ai/u/reel.mp4", seconds: 9, job, references: {}, voice: null, override: null });
  check("E no extras = the plan as before (face, expressions, outfit)", same(none.assets.images.map((x: Any) => x.role), ["face", "expressions", "outfit"]));
}

// ── W ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const B = await import("@/lib/workflows/builtins");
  check("W builtin:seedance loads (validated against the real registry) and its limits = the code's", !!B.getBuiltin("builtin:seedance") && B.builtinLimitProblems().length === 0, B.builtinLimitProblems());
  const SD = B.BUILTINS.seedance;
  check("W the step order: perception → the brief (+ one repair) → the prompt → patches → check → settings → Seedance",
    same(SD.steps.map((s) => s.key), ["measure", "who", "plan", "describe", "transcribeA", "transcribeB", "transcriptAgree", "transcribeTiebreak", "transcriptPick", "observe", "listen",
      "briefMessage", "brief", "briefCheck", "briefRepair", "writeMessage", "write", "patches", "check", "settings", "video"]));
}

console.log(`\n${pass}/${pass + fails.length} passed${fails.length ? ` — ${fails.length} FAILED:\n  ${fails.join("\n  ")}` : ""}`);
process.exit(fails.length ? 1 : 0);
