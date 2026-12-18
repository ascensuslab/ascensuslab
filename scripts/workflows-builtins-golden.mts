// Workflows system-workflows golden (docs/WORKFLOWS_RAW.md, 2026-10-07 — Daniel: "I want raw understanding: this specific
// prompt goes into Gemini with those specific input images/video and we get out a prompt"; "one call is one node";
// "there's a script that is also working with the Gemini prompt") — offline, free, pure: the four system workflows
// (src/lib/workflows/builtins/*.ts + their scripts, through src/lib/workflows/builtins.ts) as the engine will run them.
//   X  the scripts STANDALONE (needs no registry): the bundle (scripts.generated.ts) in sync with the .js sources, each
//      one function that compiles, none naming a global the language does not give (no clock, no timers, no network);
//      then each script's bundled code run in this file's own node:vm runner (those globals shadowed) against the
//      ORIGINAL function on real data: `prompt` vs compose() +
//      the golden files on every wan-golden case (byte for byte, the prompt AND the uploads / refers) and its refusals
//      (checkJob's words, the hand edit's); `settings` vs wanSettings() on a grid; `whoMessage` vs whoMessageParts()
//      (+ V1's instructions line); `checkWho` + `merge` vs runAnalysis() (the transport stubbed: a clean answer, a
//      messy one, an answer of the wrong shape) and mergeAnalysis() — V1 (2026-10-14, ONE Gemini call): the merge
//      takes the body sizes from the INPUTS (the same sizes for every woman with a body picture = what the two-call
//      path wrote from Gemini's answer; picture only = no figure), the standard lines into the extra instruction; `message` vs buildMessages(); `final` vs assembleFinalPrompt(joinPrefix(…)) on the
//      swap-prompt fixture; `reading` vs mergedPrompt() + analysisJsonSchema() + planSlides(); `plan` vs poseSentence()
//      + buildSlidePrompt() on the 026-1 reading (+ too few poses, a reading of the wrong shape)
//   S  the shape: each definition parses with the STRICT schema, validates against the REAL registry (statically and
//      with resolveShapes — the script node's ports and compile, the llm node's model), slug, version 3 (the Video 4); the kinds
//      (llm · script · measure · character · model · gpu); no display annotation; no provider / GPU host name; no
//      "Prompt enhance", no `recipe` / `renderer` anywhere
//   P  the pins: sha256(JSON.stringify(definition)) per built-in (a change to a built-in is a deliberate edit of the pin)
//   W  the chains node by node (key · kind · title · when · onError), every step's fields (the llm requests: model,
//      system, parts, sampling, response_format; the scripts: their bundled code, their ports, their wiring; the model /
//      gpu steps as version 2), the outputs, Kahn's order = the written order
//   L  the limits: assertBuiltinLimits() passes (the numbers, the llm requests, the response formats, every text a
//      script carries = the code's); doctored copies (a word of JOB, the analysis at 0.3, another body schema, a
//      changed append, a changed ANALYSE, a host in a title, the old ones …) are caught, each by name
//   A  the API: BUILTINS (frozen, BUILTIN_SLUGS order), getBuiltin(slug | ref), builtinRef, listBuiltins(); a custom
//      workflow calling builtin:video as one step expands with the raw keys and leaves the built-in as it was
//   I  the inputs against the approved shape (scripts/fixtures/workflows/{core,presets}/ — version 2's inputs, key for
//      key; the named differences only), the sample check, presetValuesFor's required inputs, the estimate
//   npm run workflows:builtins-golden        exit 0 = all passed; otherwise the failures, exit 1
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";
import { readPlan, slideCount } from "@/lib/carousel/types";

// the transport runAnalysis() uses is stubbed below (no network); PK1: the key is the caller's (passed in, never the env)
const LLM_KEY = "golden-stub-not-a-key";

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail: unknown = ""): void {
  const d = detail === "" ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)?.slice(0, 900)}`;
  if (ok) pass++;
  else fails.push(`${name}${d}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : d}`);
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FIX = join(ROOT, "scripts", "fixtures");

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// X. the scripts, standalone
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// the bundler itself (scripts/builtins-scripts-bundle.mts — its main runs only when it is the script tsx was given)
const { buildScriptsModule, GENERATED_FILE } = (await import(pathToFileURL(join(ROOT, "scripts", "builtins-scripts-bundle.mts")).href)) as {
  buildScriptsModule: () => { text: string; scripts: Record<string, string> };
  GENERATED_FILE: string;
};
const { SCRIPTS } = await import("@/lib/workflows/builtins/scripts.generated");
type ScriptKey = keyof typeof SCRIPTS;
const KEYS: ScriptKey[] = [
  // CB4 (2026-12-02): the grid's two (its pictures + reading request, its prompt)
  "carousel/grid-prompt", "carousel/grid-reading",
  "carousel/plan", "carousel/reading",
  // AR2 (2026-10-24): Image · Edit's two
  "image-edit/final", "image-edit/message",
  "image/final", "image/message",
  // SD1 (2026-10-15): Video · Seedance 2.5's nine
  "seedance/brief-check", "seedance/brief-message", "seedance/check", "seedance/patches", "seedance/plan", "seedance/settings",
  "seedance/transcript-agree", "seedance/transcript-pick", "seedance/write-message",
  "video/check-who", "video/merge", "video/prompt", "video/settings", "video/who-message",
];
{
  const built = buildScriptsModule();
  check("X the bundle: scripts.generated.ts = what `npm run workflows:scripts` writes from the .js sources (no drift)",
    readFileSync(GENERATED_FILE, "utf8") === built.text, "run npm run workflows:scripts");
  check("X the bundle: the twenty-two scripts (AR2: + Image · Edit's two; CB4: + the Carousel grid's two), keys sorted, = SCRIPTS", same(Object.keys(built.scripts), KEYS) && same(built.scripts, SCRIPTS), Object.keys(built.scripts));
  const bad = KEYS.filter((k) => {
    try {
      new vm.Script(`(${SCRIPTS[k]}\n)`);
      return !SCRIPTS[k].startsWith("(inputs) => {");
    } catch {
      return true;
    }
  });
  check("X each script compiles as ONE function expression `(inputs) => { … }` (new vm.Script)", bad.length === 0, bad);
  // a script is the language only (the contract: no Date, no timers, no Promise, no fetch, no require, no process)
  const NOT_GIVEN = /\b(Date|Promise|setTimeout|setInterval|setImmediate|queueMicrotask|fetch|require|process|globalThis|structuredClone|Intl|Buffer|console|Reflect|Proxy|async|await|import|eval|Function)\b/;
  const named = KEYS.flatMap((k) => (NOT_GIVEN.test(SCRIPTS[k]) ? [`${k}: ${NOT_GIVEN.exec(SCRIPTS[k])![0]}`] : []));
  check("X no script names a global the language does not give (Date · Promise · timers · fetch · require · process · Intl · console …, async / await / import)", named.length === 0, named);
}

// the runner: a node:vm context with the globals a script must not use shadowed
type RunOut = { ok: true; outputs: Obj } | { ok: false; error: string };
const SHADOW = [
  "Date", "Promise", "setTimeout", "setInterval", "setImmediate", "clearTimeout", "clearInterval", "queueMicrotask", "fetch",
  "require", "process", "globalThis", "structuredClone", "Intl", "Buffer", "console", "Reflect", "Proxy", "WebAssembly", "Function",
];
function ownRun(code: string, inputs: Obj): RunOut {
  const ctx = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false }, microtaskMode: "afterEvaluate" });
  const src = `"use strict"; (() => { const ${SHADOW.map((n) => `${n} = undefined`).join(", ")}; const __f = (${code}\n);`
    + ` const __r = __f(JSON.parse(${JSON.stringify(JSON.stringify(inputs))}));`
    + ` if (__r && typeof __r.then === "function") throw new Error("a promise"); return JSON.stringify(__r); })()`;
  try {
    return { ok: true, outputs: JSON.parse(String(vm.runInContext(src, ctx, { timeout: 5000 }))) as Obj };
  } catch (e) {
    return { ok: false, error: `Script: ${e && typeof e === "object" && "message" in e ? String((e as Error).message) : String(e)}` };
  }
}
const run: (code: string, inputs: Obj) => RunOut = ownRun;
/** a script's run → its outputs, or { error } with the words after the "Script: " prefix and its " (line N)" */
const sx = (key: ScriptKey, inputs: Obj): Any => {
  const r = run(SCRIPTS[key], inputs);
  return r.ok ? r.outputs : { error: r.error.replace(/^Script: /, "").replace(/ \(line \d+\)$/, "") };
};
/** the original's answer → its outputs, or { error } with the thrown words */
const tx = <T,>(f: () => T): T | { error: string } => {
  try {
    return f();
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
};

// ── X1. prompt vs compose() ──────────────────────────────────────────────────────────────────────────────────────
const { compose, checkPromptOverride, mergeAnalysis } = await import("@/lib/wan/compose");
const { wanSettings } = await import("@/lib/wan/settings");
const { picUrl } = await import("@/lib/wan/types");
type WanJob = import("@/lib/wan/types").WanJob;
type GoldenCase = { name: string; job: Any };
const GOLDEN_DIR = join(ROOT, "src", "lib", "wan", "golden");
const CASES = JSON.parse(readFileSync(join(GOLDEN_DIR, "cases.json"), "utf8")) as GoldenCase[];
/** v2's wan.compose template node (= wanStart's rule): the composed prompt, or the hand edit; the refers */
function todayCompose(job: WanJob, override: string | null): Any {
  return tx(() => {
    const hasOverride = typeof override === "string" && override.trim() !== "";
    const many = job.characters.length > 1 && hasOverride;
    const composed = compose(many ? { ...job, characters: job.characters.map((c) => (c.target ? c : { ...c, target: `the ${c.gender} in @Video1` })) } : clone(job));
    let prompt = composed.prompt;
    if (hasOverride) {
      const checked = checkPromptOverride(override as string);
      if (!checked.ok) throw new Error(checked.error);
      prompt = checked.prompt;
    }
    const clipUrl = picUrl(job.clip);
    return {
      prompt,
      promptWire: hasOverride ? prompt : composed.prompt.trim(),
      composedPrompt: composed.prompt,
      edited: hasOverride,
      uploads: composed.uploads,
      refers: [...composed.uploads.filter((u) => u.role !== "video").map((u) => ({ url: u.url, type: "image" })), ...(clipUrl ? [{ url: clipUrl, type: "video" }] : [])],
    };
  });
}
/** a case's job with real URLs (the pictures, the clip) — what the character step hands on */
const withUrls = (c: GoldenCase): Any => {
  const j = clone(c.job);
  j.clip = { url: `https://storage.example/u/${c.name}/clip.mp4` };
  j.characters = j.characters.map((ch: Any, i: number) => {
    const out: Any = { ...ch, name: i === 1 ? "" : `Person ${i + 1}` };
    for (const role of ["face", "body", "expressions", "outfit"]) {
      if (ch[role]) out[role] = { url: `https://storage.example/u/${c.name}/${i}-${role}.png`, name: `${role}.png` };
      else delete out[role];
    }
    return out;
  });
  if (j.background) j.background = { url: `https://storage.example/u/${c.name}/bg.png` };
  else delete j.background;
  if (Array.isArray(j.props)) j.props = j.props.map((p: Any) => ({ ...p, url: `https://storage.example/u/${c.name}/${p.url}` }));
  return j;
};
for (const c of CASES) {
  for (const [variant, job] of [["the case as written", c.job], ["with URLs", withUrls(c)]] as const) {
    const want = todayCompose(job as WanJob, null);
    const got = sx("video/prompt", { job, override: null });
    check(`X prompt · ${c.name} (${variant}): = compose() — the prompt byte for byte, promptWire, the uploads, the refers`,
      !("error" in want) && same(got, want), { got: JSON.stringify(got).slice(0, 300), want: JSON.stringify(want).slice(0, 300) });
  }
  const golden = readFileSync(join(GOLDEN_DIR, `${c.name}.txt`), "utf8");
  check(`X prompt · ${c.name}: = the golden file, byte for byte`, sx("video/prompt", { job: c.job }).prompt === golden);
}
{
  const c04 = CASES.find((c) => c.name.startsWith("04"))!;
  const c05 = CASES.find((c) => c.name.startsWith("05"))!;
  const noTargets = (c: GoldenCase) => ({ ...clone(c.job), characters: c.job.characters.map((x: Any) => ({ ...x, target: undefined })) });
  const full = { gender: "woman", face: true, body: true, expressions: true, outfit: true };
  const refusals: [string, Any, string | null][] = [
    ["two people without targets (no analysis)", noTargets(c04), null],
    ["three people without targets", noTargets(c05), null],
    ["no characters", { characters: [] }, null],
    ["no face picture", { characters: [{ gender: "woman", face: false }] }, null],
    ["a gender the templates do not have", { characters: [{ gender: "other", face: true }] }, null],
    ["a size body_words.json does not have", { characters: [{ gender: "woman", face: true, body: true, figure: { bust: "gigantic", waist: "thin", hips: "wide", butt: "big" } }] }, null],
    ["11 pictures", { characters: [full, full, { ...full, gender: "man" }].map((x, i) => ({ ...x, target: `the woman in @Video1 number ${i}` })) }, null],
    ["a reference without a label", { characters: [{ gender: "woman", face: true }], props: [{ url: "a.jpg", label: " " }] }, null],
    ["a reference label with @", { characters: [{ gender: "woman", face: true }], props: [{ url: "a.jpg", label: "the @car" }] }, null],
    ["7 references", { characters: [{ gender: "woman", face: true }], props: Array.from({ length: 7 }, (_, i) => ({ url: `p${i}.jpg`, label: `thing ${i}` })) }, null],
    ["a hand edit over 20,000 characters", c04.job, "x".repeat(20001)],
  ];
  for (const [name, job, override] of refusals) {
    const want = todayCompose(job, override);
    const got = sx("video/prompt", { job, override });
    check(`X prompt refuses ${name} in compose()'s words: ${"error" in want ? JSON.stringify(want.error).slice(0, 90) : "(no refusal!)"}`,
      "error" in want && got.error === want.error, { got: got.error ?? "no error", want });
  }
  const edits: [string, Any, string][] = [
    ["a hand edit with two people and no targets (the composed one beside it on the plain defaults)", noTargets(c04), "  @Image1 is the woman, @Image4 is the man.\n"],
    ["a hand edit on a one-person job", CASES[1].job, "A short prompt."],
    ["a blank hand edit = the composed prompt", CASES[1].job, " \n\t "],
  ];
  for (const [name, job, override] of edits) {
    const want = todayCompose(job, override);
    check(`X prompt · ${name}: = wanStart's rule`, !("error" in want) && same(sx("video/prompt", { job, override }), want), want);
  }
}

// ── X2. settings vs wanSettings() ────────────────────────────────────────────────────────────────────────────────
{
  let n = 0;
  const diffs: string[] = [];
  const durations: Any[] = [undefined, null, "auto", 1, 2, 5, 7.9, "7", 14, 28, 30, 31];
  const clips = [0, 2, 9.75, 14.25, 20, 29.5];
  const others: Obj[] = [
    {},
    { resolution: "1080p", ratio: "9:16", audio: false, seed: 7 },
    { resolution: "4k", ratio: "21:9", audio: true, seed: -1 },
    { resolution: "720p", seed: "12" },
    { seed: "" },
    { seed: 3.7 },
  ];
  for (const duration of durations) {
    for (const clipSeconds of clips) {
      for (const o of others) {
        const input = { ...o, ...(duration !== undefined && duration !== null ? { duration } : {}) };
        const want = tx(() => ({ settings: wanSettings(input as Any, clipSeconds) }));
        const got = sx("video/settings", { resolution: null, ratio: null, audio: null, seed: null, ...o, duration: duration ?? null, clipSeconds });
        n++;
        if (!same(got, want)) diffs.push(`${JSON.stringify(input)} @ ${clipSeconds}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`);
      }
    }
  }
  check(`X settings = wanSettings() on a grid of ${n} (the lengths, the clip + video rule, the defaults, the seed) — the values or the refusal's words`, diffs.length === 0, diffs.slice(0, 5));
}

// ── X3–X5. the analysis: whoMessage vs analyze.ts; checkWho + merge vs runAnalysis() (V1: the sizes as inputs) ──────
const { whoMessageParts, runAnalysis } = await import("@/lib/wan/analyze");
const { MODELS } = await import("@/lib/llm-models");
const asParts = (items: Any[]) => items.map((it) => (it.kind === "text" ? { text: it.text } : { file: it.src, kind: it.kind }));
{
  const seconds = [0, 2, 7.75, 14.25];
  const goals = [undefined, "", "  she waves at the camera \u3000\n", "Subject 1 drives @Image3 "];
  let n = 0;
  const diffs: string[] = [];
  for (const c of CASES) {
    for (const [k, s] of seconds.entries()) {
      const job = { ...withUrls(c), goal: goals[k % goals.length] };
      const want = asParts(whoMessageParts(job, s));
      const got = sx("video/who-message", { job, seconds: s });
      n++;
      if (!same(got, { parts: want })) diffs.push(`${c.name} @ ${s}: ${JSON.stringify(got).slice(0, 200)}`);
    }
  }
  check(`X whoMessage = whoMessageParts() on every case × 4 lengths / notes (${n}): the text lines word for word, the files in order (the clip as video, the pictures)`, diffs.length === 0, diffs.slice(0, 3));
  const noClip = sx("video/who-message", { job: { ...withUrls(CASES[0]), clip: undefined }, seconds: 2 });
  check("X whoMessage refuses a job without its clip (the recipe's words: \"The source clip is missing.\")", noClip.error === "The source clip is missing.", noClip);
  // V1: the optional instructions — one line after the notes; empty / blank = the message as analyze.ts builds it
  const job = withUrls(CASES[0]);
  const plain = sx("video/who-message", { job, seconds: 2 });
  const told = sx("video/who-message", { job, seconds: 2, instructions: "  only the one in red is replaced \n" });
  const blank = sx("video/who-message", { job, seconds: 2, instructions: "   " });
  check("X whoMessage + instructions: \"Instructions for this analysis: …\" (trimmed) right after the notes; blank = no line",
    same(told.parts, [plain.parts[0], { text: "Instructions for this analysis: only the one in red is replaced" }, ...plain.parts.slice(1)]) && same(blank, plain), told);
}
{
  // runAnalysis() with the transport stubbed: the who's-who and the body sizes answer per scenario
  const OR_URL = "https://openrouter.ai/api/v1/chat/completions";
  const realFetch = globalThis.fetch;
  let answers: { who: unknown; bodies: unknown; bodiesFail?: boolean } = { who: null, bodies: null };
  const USD = { who: 0.0042, bodies: 0.0011 };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url !== OR_URL) throw new Error(`unstubbed fetch: ${url}`);
    const body = JSON.parse(String(init?.body)) as Any;
    const name = body?.response_format?.json_schema?.name;
    const reply = (content: string, usd: number) =>
      new Response(JSON.stringify({ model: "google/gemini-3.8-flash", choices: [{ finish_reason: "stop", message: { content } }], usage: { cost: usd, prompt_tokens: 10, completion_tokens: 5 } }), { status: 200 });
    if (name === "wan_body_sizes" && answers.bodiesFail) return new Response(JSON.stringify({ error: { message: "the picture could not be read", code: 400 } }), { status: 400 });
    if (name === "wan_body_sizes") return reply(JSON.stringify(answers.bodies), USD.bodies);
    return reply(JSON.stringify(answers.who), USD.who);
  }) as typeof fetch;
  const media = async () => "data:image/png;base64,AA==";
  const c04 = CASES.find((c) => c.name.startsWith("04"))!;
  const c02 = CASES.find((c) => c.name.startsWith("02"))!;
  const c07 = CASES.find((c) => c.name.startsWith("07"))!;
  const bare = (c: GoldenCase) => {
    const j = withUrls(c);
    j.characters = j.characters.map((x: Any) => ({ ...x, target: undefined, figure: undefined }));
    for (const k of ["keep", "notes", "changes", "description"]) delete j[k];
    return JSON.parse(JSON.stringify(j));
  };
  const cleanWho = (c: GoldenCase) => ({
    people: c.job.characters.map((_: Any, i: number) => ({ id: `P${i + 1}`, description: `person ${i + 1}`, on_screen: "0–5 s" })),
    assignments: c.job.characters.map((g: Any, i: number) => ({ label: `Subject ${i + 1}`, person: `P${i + 1}`, target: g.target ?? `the ${g.gender} in @Video1` })),
    keep: c.job.keep ?? [], notes: c.job.notes ?? [], changes: c.job.changes ?? [], description: c.job.description ?? "", problems: [],
  });
  const sizesOf = (c: GoldenCase) => ({ bodies: c.job.characters.flatMap((g: Any, i: number) => (g.figure ? [{ label: `Subject ${i + 1}`, ...g.figure }] : [])) });
  const messy = {
    people: [{ id: "P1", description: "left", on_screen: "all" }, "not a person"],
    assignments: [
      { label: "Subject 2", person: "P9", target: "the man at the bar" },
      { label: "Subject 1", person: "P1", target: "  …  " },
      "not an assignment",
    ],
    keep: ["The waiter stays {as he is}.", "@Image9 stays.", 3],
    notes: ["one.", "two.", "three.", "four.", "five.", "six.", "seven @Image2."],
    changes: Array.from({ length: 9 }, (_, i) => `Change ${i + 1} on @Image${i}.`),
    description: "One. Two!  Three?\u3000Four. {Hello}",
    problems: ["the notes name nobody"],
  };
  type Scenario = { name: string; c: GoldenCase; who: unknown; figure: Obj | null; seconds: number };
  const BIG = { bust: "big", waist: "thin", hips: "wide", butt: "big" };
  const scenarios: Scenario[] = [
    { name: "04 · a clean answer (targets, keep, notes, changes, description), the sizes as inputs", c: c04, who: cleanWho(c04), figure: BIG, seconds: 9.5 },
    { name: "02 · one woman, her sizes as inputs", c: c02, who: cleanWho(c02), figure: (c02.job.characters[0] as Any).figure ?? BIG, seconds: 4 },
    { name: "07 · the props' tokens allowed", c: c07, who: cleanWho(c07), figure: BIG, seconds: 6 },
    { name: "04 · a messy answer (labels, people, tokens, 7 notes, 9 changes, 4 sentences, quoted words, a blank target)", c: c04, who: messy, figure: BIG, seconds: 9.5 },
    { name: "04 · picture only (no size words)", c: c04, who: cleanWho(c04), figure: null, seconds: 9.5 },
  ];
  const OFF = { fitLine: false, naturalButt: false, clingyFabric: false, skinLine: false, handsLine: false };
  const bodyIn = (figure: Obj | null) => (figure ? { sizes: "use sizes", ...figure } : { sizes: "picture only" });
  /** the women the sizes go to: a woman with a body picture (merge.js / the two-call path's bodyMessage rule) */
  const sized = (job: Any) => job.characters.flatMap((g: Any, i: number) => (g.gender === "woman" && g.body ? [i] : []));
  for (const sc of scenarios) {
    const job = bare(sc.c);
    // the two-call path with Gemini answering the SAME sizes for every sized woman = what the inputs now say
    answers = { who: sc.who, bodies: { bodies: sc.figure ? sized(job).map((i: number) => ({ label: `Subject ${i + 1}`, ...sc.figure })) : [] } };
    const raw = await runAnalysis(job, sc.seconds, { media, key: LLM_KEY });
    // picture only: the two-call path's "sized 0 of n" problem is no problem now (no call was asked for sizes)
    const result = sc.figure ? raw : { ...raw, bodies: [], checks: raw.checks.filter((x: string) => !/^Gemini (sized|gave no body sizes)/.test(x)) };
    const who = sx("video/check-who", { answer: sc.who, job });
    const merged = sx("video/merge", {
      job, analysis: who.analysis, checks: who.checks, dropped: who.dropped, whoUsd: USD.who, model: MODELS.wanAnalyze, ...bodyIn(sc.figure), ...OFF,
    });
    const usd = Math.round(USD.who * 1e5) / 1e5;
    check(`X checkWho + merge · ${sc.name}: the analysis = { model, usd (the one call), runAnalysis()'s analysis, the sizes, no lines, its checks }`,
      same(merged.analysis, { model: MODELS.wanAnalyze, usd, analysis: result.analysis, sizes: sc.figure ?? "picture only", standardLines: [], checks: result.checks }),
      { got: merged.analysis, want: result });
    const todayJob = clone(job);
    const problems = mergeAnalysis(todayJob, result);
    // the merge writes the user line (no lines → the extra as it was, "" when none) and, picture only, an empty figure
    const want = { ...todayJob, user: typeof todayJob.user === "string" ? todayJob.user.trim() : "",
      characters: todayJob.characters.map((g: Any, i: number) => (sized(job).includes(i) && !sc.figure ? { ...g, figure: {} } : g)) };
    check(`X merge · ${sc.name}: the job and the problems = mergeAnalysis() with those sizes`, same(merged.job, want) && same(merged.problems, problems) && merged.analysisUsd === usd,
      { got: merged.job, want, problems: [merged.problems, problems] });
    const p1 = sx("video/prompt", { job: merged.job });
    const p2 = todayCompose(want as WanJob, null);
    check(`X merge → prompt · ${sc.name}: the composed prompt = compose() of that job (${sc.figure ? "the size words in" : "no size words"})`,
      "error" in p2 ? p1.error === p2.error : p1.prompt === p2.prompt && (sc.figure ? p1.prompt.includes("a thin waist") : !/a thin waist|big breasts/.test(p1.prompt)),
      { got: p1.prompt?.slice(0, 200) ?? p1.error, want: "error" in p2 ? p2.error : "" });
  }
  {
    // the standard lines (Daniel's words in the saved workflow, verbatim) — each switch, its condition, the order, the
    // user's own extra last; handsLine only when Gemini's notes say a subject holds something
    const job = bare(c02);
    job.user = "  keep the neon sign ";
    const holds = { ...cleanWho(c02), notes: ["Subject 1 holds a phone."] };
    const who = sx("video/check-who", { answer: holds, job });
    const on = sx("video/merge", { job, analysis: who.analysis, checks: who.checks, dropped: who.dropped, whoUsd: USD.who, model: MODELS.wanAnalyze, sizes: "picture only",
      fitLine: true, naturalButt: true, clingyFabric: true, skinLine: true, handsLine: true });
    const L = on.analysis.standardLines as string[];
    const g = job.characters[0];
    const want: string[] = [];
    if (g.outfit && g.body) want.push("fit");
    if (g.gender === "woman" && g.body) want.push("butt");
    if (g.gender === "woman") want.push("clingy");
    want.push("skin", "hands");
    const kind = (x: string) => (x.includes("flat product photo") ? "fit" : x.includes("butt is big and round") ? "butt" : x.includes("follows her natural curves") ? "clingy" : x.includes("skin is smooth") ? "skin" : x.includes("holds something in @Video1") ? "hands" : "?");
    check("X merge · the standard lines: each switch's line, in order, the user's extra last (trimmed)",
      same(L.map(kind), want) && on.job.user === [...L, "keep the neon sign"].join(" ") &&
      L.includes("Subject 1's skin is smooth, firm and clear — even tone, fine natural texture and a healthy glow — with no wrinkles, creases, sagging, dimpling or crepey, aged-looking skin anywhere: face, neck, chest, belly, arms, hands, thighs and legs.") &&
      L.includes("Every hand that holds something in @Video1 stays fully visible as in @Video1 — a complete hand with all fingers, gripping the same object the same way in every frame; nothing floats and no hand disappears. Nobody holds anything that is not in @Video1."),
      { L, want, user: on.job.user });
    const noHold = sx("video/merge", { job, analysis: sx("video/check-who", { answer: cleanWho(c02), job }).analysis, sizes: "picture only", handsLine: true, fitLine: false, naturalButt: false, skinLine: false });
    check("X merge · handsLine: no line when Gemini's notes hold nothing (never names an object the clip does not have)", same(noHold.analysis.standardLines, []), noHold.analysis.standardLines);
    const dflt = sx("video/merge", { job, analysis: null, sizes: "picture only" });
    check("X merge · the switches absent = their defaults (fitLine · naturalButt · skinLine · handsLine on, clingyFabric off)",
      dflt.analysis.standardLines.some((x: string) => x.includes("skin is smooth")) && !dflt.analysis.standardLines.some((x: string) => x.includes("natural curves")), dflt.analysis.standardLines);
  }
  {
    const job = bare(c02);
    const bad = sx("video/merge", { job, analysis: null, sizes: "use sizes", bust: "gigantic", waist: "thin", hips: "wide", butt: "big" });
    check("X merge refuses a size the scale does not have, in words", /^bust must be one of small, medium, big, huge, massive, not "gigantic"\.$/.test(bad.error ?? ""), bad);
    const part = sx("video/merge", { job, analysis: null, sizes: "use sizes", bust: "big" });
    check("X merge refuses \"use sizes\" without all four", part.error === "Body sizes: set all four (bust, waist, hips, butt) or choose 'picture only'.", part);
    const po = sx("video/merge", { job, analysis: null, sizes: "picture only", bust: "big" });
    check("X merge · picture only ignores a stray size (no figure on anyone)", !po.error && po.job.characters.every((g: Any) => !g.figure || Object.keys(g.figure).length === 0), po);
  }
  {
    answers = { who: ["not", "an", "object"], bodies: null };
    const job = bare(c02);
    const want = await runAnalysis(job, 4, { media, key: LLM_KEY }).then(() => null, (e: Error) => e.message);
    const got = sx("video/check-who", { answer: ["not", "an", "object"], job });
    check("X checkWho refuses an answer of the wrong shape in runWho()'s words", typeof want === "string" && got.error === want, { got, want });
  }
  const off = sx("video/merge", { job: bare(c04), analysis: null, checks: null, dropped: null, whoUsd: null, model: null, sizes: "picture only", ...OFF });
  check("X merge with the analysis off (its inputs null), picture only, the lines off: the job as it is (an empty figure for the sized women), no problems, $0",
    same(off.job.characters.map((g: Any) => g.figure ?? null), bare(c04).characters.map((g: Any) => (g.gender === "woman" && g.body ? {} : null))) && same(off.problems, []) && off.analysisUsd === 0 &&
    same(off.analysis, { model: null, usd: 0, analysis: null, sizes: "picture only", standardLines: [], checks: [] }), off);
  globalThis.fetch = realFetch;
}

// ── X6–X7. the Image: message vs buildMessages(); final vs assembleFinalPrompt(joinPrefix(…)) ──────────────────────
const SP = await import("@/lib/swapPrompt");
const { BFS_FULLBODY_TEMPLATE } = await import("@/lib/swap/bfsFullbodyTemplate");
{
  const { prefix, system } = SP.composeSystem(BFS_FULLBODY_TEMPLATE);
  const GRAPH = JSON.parse(readFileSync(join(FIX, "swap-prompt", "graph_api.json"), "utf8")) as Record<string, { inputs: Obj }>;
  const GOLDEN_TASK = String(GRAPH["609"].inputs.prompt);
  const u = (n: string) => `https://storage.example/u/${n}`;
  const cases: [string, Obj][] = [
    ["the four pictures, the golden task", { photo: u("canvas.webp"), face: u("head.png"), body: u("body.png"), expressions: u("expr.png"), outfit: null, extras: null, task: GOLDEN_TASK, override: null, sheet: system }],
    ["+ the clothing + two extras", { photo: u("canvas.webp"), face: u("head.png"), body: u("body.png"), expressions: u("expr.png"), outfit: u("clothing.jpeg"), extras: [u("e1.png"), u("e2.png")], task: "keep the beach", override: null, sheet: system }],
    ["no notes (an empty task)", { photo: u("canvas.webp"), face: u("head.png"), body: u("body.png"), expressions: u("expr.png"), outfit: "", extras: [], task: null, override: "", sheet: system }],
  ];
  for (const [name, inputs] of cases) {
    const images = [inputs.photo, inputs.face, inputs.body, inputs.expressions, inputs.outfit, ...((inputs.extras as string[] | null) ?? [])].filter((x) => typeof x === "string" && x) as string[];
    const messages = SP.buildMessages(system, (inputs.task as string | null) ?? "", images.map((dataUrl) => ({ dataUrl })));
    const got = sx("image/message", inputs);
    const wire = (got.parts ?? []).map((p: Any) => ("text" in p ? { type: "text", text: p.text } : { type: "image_url", image_url: { url: p.file } }));
    const sizes = (got.parts ?? []).filter((p: Any) => "file" in p).map((p: Any) => p.image);
    check(`X message · ${name}: = buildMessages()'s user message (the <imageN> tags, the pictures in order, "Images, in order: …" + the notes); the system message = composeSystem()'s — AR1: the script's own \`system\` (the sheet for these pictures) = it, byte for byte`,
      same(wire, (messages[1] as Any).content) && (messages[0] as Any).content === system && got.system === system && got.needWriter === true && got.prefix === prefix, { got: wire.slice(-1), want: (messages[1] as Any).content.slice(-1), system: got.system === system });
    check(`X message · ${name}: each picture's size = writeSwapPrompt()'s (<image1> ${SP.SWAP_CANVAS_MEGAPIXELS} MP, the rest ${SP.SWAP_REF_MEGAPIXELS} MP, PNG)`,
      same(sizes, images.map((_, i) => ({ megapixels: i === 0 ? SP.SWAP_CANVAS_MEGAPIXELS : SP.SWAP_REF_MEGAPIXELS, format: "png" }))), sizes);
  }
  const hand = sx("image/message", { photo: u("c.png"), face: u("h.png"), task: "x", override: "a finished prompt" });
  // EX1: + `extras` (every extra in order, hers first — what the gpu step sends; none here)
  check("X message · a hand-written prompt: no writer (needWriter false, no parts, no system), the prefix still said, the gpu step's extras (none)", same(hand, { parts: null, needWriter: false, prefix, system: null, extras: [] }), hand);
  // EX1: the extras (hers + the others) are capped at the worker's five, so 11 pictures cannot be given any more: six
  // extras are refused in the worker's words; no picture at all keeps writeSwapPrompt()'s
  const six = sx("image/message", { photo: u("c.png"), face: u("h.png"), body: u("b.png"), expressions: u("e.png"), outfit: u("o.png"), extras: [1, 2, 3, 4, 5, 6].map((i) => u(`x${i}.png`)) });
  const none = sx("image/message", { task: "x" });
  const longTask = sx("image/message", { photo: u("c.png"), task: "x".repeat(SP.SWAP_TASK_MAX + 1) });
  check("X message refuses in writeSwapPrompt()'s words: no picture (\"1 to 10 pictures are needed.\"), notes over 2,000 characters; EX1: six extras (\"At most 5 extra pictures …\")",
    none.error === "1 to 10 pictures are needed." && six.error === "At most 5 extra pictures (hers and the others together)." && longTask.error === `The task is longer than ${SP.SWAP_TASK_MAX} characters.`, { none, six, longTask });
  // final: the swap-prompt fixture (the golden run's answer → the prompt Qwen read)
  const goldenGemini = SP.pyStrip(readFileSync(join(FIX, "swap-prompt", "gemini_output.txt"), "utf8"));
  const finalFile = readFileSync(join(FIX, "swap-prompt", "final_prompt_to_qwen.txt"), "utf8");
  const continuation = goldenGemini.slice(prefix.length + 1);
  const replies = [`\n ${continuation} \n`, continuation, `\u3000\u0085${continuation}\u2029`, `\ufeff${continuation}`, "  short answer\t"];
  for (const [k, reply] of replies.entries()) {
    const want = SP.assembleFinalPrompt(SP.joinPrefix(prefix, SP.pyStrip(reply)));
    const got = sx("image/final", { reply, prefix, override: null, usd: 0.0031, model: "google/gemini-3.8-flash" });
    check(`X final · reply ${k + 1}: = assembleFinalPrompt(joinPrefix(prefix, pyStrip(reply))) (Python's whitespace); promptMeta = { geminiOutput, usd, model } (= startSwapJob's)`,
      got.prompt === want && same(got.promptMeta, { geminiOutput: SP.joinPrefix(prefix, SP.pyStrip(reply)), usd: 0.0031, model: "google/gemini-3.8-flash" }) && got.writerUsd === 0.0031,
      { got: JSON.stringify(got).slice(0, 200) });
  }
  check("X final · the golden run's answer → final_prompt_to_qwen.txt, byte for byte (its one saved newline aside)",
    sx("image/final", { reply: `\n ${continuation} \n`, prefix, override: null }).prompt === finalFile.slice(0, -1));
  const handFinal = sx("image/final", { reply: null, prefix, override: " my prompt ", usd: null, model: null });
  check("X final · a hand-written prompt ships as it is (not trimmed — startSwapJob's), no promptMeta, $0", same(handFinal, { prompt: " my prompt ", promptMeta: null, writerUsd: 0 }), handFinal);
}

// ── X8–X9. the Carousel: reading vs mergedPrompt / analysisJsonSchema / planSlides; plan vs buildSlidePrompt ─────────
const CP = await import("@/lib/carousel/prompts");
const CT = await import("@/lib/carousel/types");
const { checkReading, READ_EDGE } = await import("@/lib/carousel/read");
const { CAROUSEL_WORDS } = await import("@/lib/carousel/start");
{
  const PHOTO = "https://storage.example/u/photo-026.jpg";
  const plans: Obj[] = [
    { ...CT.DEFAULT_PLAN },
    { styles: ["now"], perStyle: 2 },
    { styles: ["now"], perStyle: 5 },
    { styles: ["big", "pro"], perStyle: 3 },
    { styles: ["moment", "now"], perStyle: 1, counts: { moment: 6, now: 2 } },
    { styles: ["pro", "big", "moment", "now"], perStyle: 6, counts: { big: 1 } },
    { styles: ["big"], perStyle: 2, counts: null },
  ];
  for (const plan of plans) {
    const p = CT.readPlan(plan)!;
    const styles = p.styles.filter(CP.isPoseStyle);
    const n = CT.readCount(p);
    const want = {
      text: CP.mergedPrompt(styles, n),
      parts: [{ text: CP.mergedPrompt(styles, n) }, { file: PHOTO, kind: "image", image: { edge: READ_EDGE } }],
      response_format: { type: "json_schema", json_schema: { name: CP.ANALYSIS_SCHEMA_NAME, strict: true, schema: CP.analysisJsonSchema(styles, n) } },
      styles,
      slides: CT.planSlides(p).map((s, i) => ({ idx: i + 1, style: s.style, n: s.n })),
      // CB5b: the run's templates handed on (none here)
      templates: null,
    };
    const got = sx("carousel/reading", { plan, photo: PHOTO });
    check(`X reading · ${JSON.stringify(plan)}: = readPhoto()'s request (mergedPrompt, the photo at ${READ_EDGE}, the strict schema) + planSlides() in order`, same(got, want), { got: JSON.stringify(got).slice(0, 300) });
  }
  const badPlans: unknown[] = [null, {}, { styles: [], perStyle: 2 }, { styles: ["now", "now"], perStyle: 2 }, { styles: ["big"], perStyle: 7 }, { styles: ["wow"], perStyle: 2 }, { styles: ["big"], perStyle: 2, counts: { big: 9 } }];
  check("X reading refuses every plan readPlan() refuses, in the bar's words (\"Pick 1–7 different styles …\")",
    badPlans.every((plan) => CT.readPlan(plan) === null && sx("carousel/reading", { plan, photo: PHOTO }).error === CAROUSEL_WORDS.plan));
  check("X reading refuses a video as the photo (\"The photo must be a picture, not a video.\")", sx("carousel/reading", { plan: CT.DEFAULT_PLAN, photo: "https://storage.example/u/x.mp4" }).error === CAROUSEL_WORDS.notPicture);

  const sample = JSON.parse(readFileSync(join(FIX, "workflows", "parity", "carousel-026-1.reading.json"), "utf8")) as { analysis: Obj; poses: Obj };
  const FACE = "https://storage.example/u/face.png";
  const reading = sx("carousel/reading", { plan: CT.DEFAULT_PLAN, photo: PHOTO });
  for (const fv of ["full", "partial", "hidden"]) {
    const answer = { ...sample.analysis, face_visible: fv, poses: sample.poses };
    const read = checkReading(answer, reading.styles);
    if (!read.ok) throw new Error(read.error);
    const useRef = fv !== "hidden";
    const want = CT.planSlides(CT.DEFAULT_PLAN).map((s, i) => {
      const sentence = CP.poseSentence(read.analysis, read.poses, s.style, s.n)!;
      return { idx: i + 1, style: s.style, n: s.n, sentence, prompt: CP.buildSlidePrompt(read.analysis, sentence).prompt, images: useRef ? [PHOTO, FACE] : [PHOTO], analysisUsd: i === 0 ? 0.004 : null };
    });
    const got = sx("carousel/plan", { answer, styles: reading.styles, slides: reading.slides, photo: PHOTO, face: FACE, usd: 0.004 });
    check(`X plan · 026-1, the face ${fv}: each slide = buildSlidePrompt(the reading, poseSentence(its style, n)); its pictures (${useRef ? "the photo, then the face" : "the photo alone"}); the reading's cost on slide 1 only; the analysis = checkReading()'s`,
      same(got.slides, want) && same(got.analysis, read.analysis) && same(got.poses, read.poses) && got.useRef === useRef, { got: JSON.stringify(got.slides?.[0]).slice(0, 300) });
  }
  // SC1: a scene slide = prompts.ts buildSlidePrompt(…, its style, hasFace) — §2c with the face even when the face is hidden
  {
    const plan = { styles: ["big", "angle", "prop"], perStyle: 1 };
    const rd = sx("carousel/reading", { plan, photo: PHOTO });
    const lines = { big: ["She turns."], angle: ["Camera from directly above; she lies back in the tub."], prop: ["She holds up a handful of foam."] };
    for (const face of [FACE, null]) {
      const answer = { ...sample.analysis, face_visible: "hidden", poses: lines };
      const read = checkReading(answer, rd.styles);
      if (!read.ok) throw new Error(read.error);
      const want = CT.planSlides(CT.readPlan(plan)!).map((sl, i) => {
        const sentence = CP.poseSentence(read.analysis, read.poses, sl.style, sl.n)!;
        const scene = sl.style !== "big";
        return { idx: i + 1, style: sl.style, n: sl.n, sentence, prompt: CP.buildSlidePrompt(read.analysis, sentence, sl.style, !!face).prompt, images: scene && face ? [PHOTO, face] : [PHOTO], analysisUsd: i === 0 ? 0.004 : null };
      });
      const got = sx("carousel/plan", { answer, styles: rd.styles, slides: rd.slides, photo: PHOTO, face, usd: 0.004 });
      check(`X plan · SC1 scene slides, the face hidden, ${face ? "a face picture" : "no face picture"}: big = §2b (no reference), angle / prop = ${face ? "§2c + the face" : "§2d, the photo alone"}`,
        same(got.slides, want), { got: JSON.stringify(got.slides?.[1]).slice(0, 300) });
    }
  }
  const few = { ...sample.analysis, poses: { ...sample.poses, big: [(sample.poses.big as string[])[0]], pro: [] } };
  const fewGot = sx("carousel/plan", { answer: few, styles: reading.styles, slides: reading.slides, photo: PHOTO, face: FACE, usd: 0 });
  const missing = (fewGot.slides ?? []).filter((s: Any) => s.prompt === null);
  check("X plan · too few poses: those slides keep prompt null with startCarousel's words (\"The reader gave 1 poses for big\" / \"… 0 poses for pro\"), the others planned; no cost when the reading had none",
    missing.length === 3 && missing[0].error === "The reader gave 1 poses for big" && missing[1].error === "The reader gave 0 poses for pro" &&
    fewGot.slides.filter((s: Any) => s.prompt !== null).length === 5 && fewGot.slides.every((s: Any) => s.analysisUsd === null), fewGot.slides?.map((s: Any) => s.error ?? "ok"));
  const wrong = { ...sample.analysis, face_visible: "maybe", poses: sample.poses };
  const wrongWant = checkReading(wrong, reading.styles);
  const wrongGot = sx("carousel/plan", { answer: wrong, styles: reading.styles, slides: reading.slides, photo: PHOTO, face: FACE, usd: 0 });
  check("X plan refuses a reading of the wrong shape in the bar's words (\"Couldn't read the photo: the reading came back in the wrong shape (…)\")",
    !wrongWant.ok && wrongGot.error === `Couldn't read the photo: the reading came back in the wrong shape (${wrongWant.error})`, wrongGot);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// S P W L A I — the definitions through the REAL registry (S1's script node + S2's raw llm node)
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
let B: typeof import("@/lib/workflows/builtins");
try {
  B = await import("@/lib/workflows/builtins");
} catch (e) {
  check("S the built-ins load against the real registry (waiting on S1's script node / S2's raw llm node?)", false, e instanceof Error ? e.message : String(e));
console.log(`\n${pass}/${pass + fails.length} passed — ${fails.length} FAILED:\n  ${fails.join("\n  ")}`);
  process.exit(1);
}
const T = await import("@/lib/workflows/types");
const { registry } = await import("@/lib/workflows/nodes/index");
const { validateDefinition, ANY_FIELD } = await import("@/lib/workflows/validate");
const { estimateRun } = await import("@/lib/workflows/estimate");
const { presetValuesFor } = await import("@/lib/workflows/presets");
type BuiltinSlug = import("@/lib/workflows/types").BuiltinSlug;
type WorkflowDefinition = import("@/lib/workflows/types").WorkflowDefinition;

// ── P. the pins (sha256 of JSON.stringify(definition) as built — change a built-in, change its pin, on purpose) ──────
const PINS: Record<BuiltinSlug, string> = {
  // RAW (2026-10-07): version 3 — the llm requests in the open, the logic in scripts. E1 (2026-10-12): + `retry` on every
  // llm and paid step ({ on: "transient", times: 1 }; the carousel's edits on: ["declined", "transient"]) and nothing
  // else — with those fields taken out each definition hashes to its RAW pin again (fd79b808… / 3f0f6bf2… / 95a2f753… /
  // 7ba50069…; opus5-changes/2026-10-12-hairline/e1/NOTES.md)
  video: "0bd4edabb36cc0956b11e9d616de71041337fc775292252c40e8fc23d147a8ea", // WL1 (2026-11-04): the words say "Wan 3.0 Prime" — the name "Video · Wan 3.0 Prime", the video step's title, the description's "the Wan 3.0 Prime model"; version 5 kept (was 2e74b9fc… — PK1's). PK1 (2026-10-30): the analyze note "· app" → "· your key" (one word; was 43c1cf97… — EX2's). EX2 (2026-10-25): version 5 — the who step's `extrasAsProps` (her extras = the job's first props), the characters / props notes, the description (was fb35f71a… — V1's version 4, one Gemini call)
  image: "477edcb4dcc9593e92a593fdfde8d801a44dff7bc9e2ac3cf8b996b81d5a321b", // EX1 (2026-10-25): version 5 — the slots are positions, her extras (`extraAssets` → the who step's `extras`), the message's kinds / herExtras / extras out, the gpu step's extras from it, AR1's solo / full gone (was 5e0eb717… — AR1's version 4; before it 22d1f136…)
  upscale: "f4c492532608716f6999f4cb61693d688797734266055647fa72fe04a8947376",
  carousel: "30c15e76ca0c906ca43c5eb60cfaf56f221bc5bfaece4271899a6cb5990e4445", // CT1 (2026-12-18): the optional `slideModels` input (json — each position's own model) after `size`, the header's CT1 paragraph; steps unchanged, version 4 kept (was 0237d6ee… NG1 (2026-12-15): the Grid's bust = her Bust-up 06 (the gridReading script takes the extra it is given, no label; the grid prompt says "its clothes", not "its grey clothes"; the bust note); version 4 kept (was f40d9011… CM1 (2026-12-12): the ten optional model inputs (reader · readerName · maker · makerSpec · makerName · size · gridMaker · gridMakerSpec · gridMakerName · gridSize), the header's CM1 paragraph; steps unchanged, version 4 kept (was 25041c6f… CB5b (2026-12-02): the `templates` input (json, ≤ 120 000 characters, optional — the account's Carousel templates) wired into the four scripts (reading → its output `templates` → plan; gridReading → its output `template` → gridPlan); version 4 kept (was daf8ae28… 12-02: the grid steps titled plainly (Grid meta prompt · Grid · Cut into 4; was 7483db01…) — CB4 (2026-12-02): version 4 — the owner's 2×2 grid: the `grid` (0–3) and `bust` inputs, the grid's six steps (gridRefs · gridReading · gridRead · gridPlan · grid at 4k · split), `when` on both branches, the outputs grids / gridSlides (was 8513e4cd… CP1 (2026-11-29): every slide at once (edit.concurrency 38 = MAX_CAROUSEL_SLIDES; the description says so); version 3 kept (was b107c78a… SC1: the scene styles, was c0e21ec6…)))))
  seedance: "690838c904be410dbab392b513b45ed47594a16652213bbc94ab48e582efd238", // MU1 (2026-12-11): the tiebreak on Gemini 3.8 Flash (OpenRouter dropped gemini-2.5-pro; was dfca3518…). EX2 (2026-10-25): version 2 — the plan step's `extras` (← the who step's; after the outfit, named by their labels, ≤ SEEDANCE_MAX_IMAGES), the characters note, the description (was 305213db… — SD1's version 1)
  "image-edit": "0b17edae1cf1174420e88c69d17271f0bd882e6e7c03ddf3f4dd1e843a805c7e", // EX1 (2026-10-25): version 2 — the slots are positions, her extras, the message's kinds / herExtras / cross, AR1's solo / full gone (was ec59dc86… — AR2's version 1: Nano Banana 2 · Grok Imagine Image 2.0 · GPT Image 2)
};
for (const slug of T.BUILTIN_SLUGS) {
  const got = createHash("sha256").update(JSON.stringify(B.BUILTIN_SOURCES[slug])).digest("hex");
  check(`P ${slug}: sha256(JSON.stringify(definition)) = the pin`, got === PINS[slug], got);
}

// ── S. the shape ──────────────────────────────────────────────────────────────────────────────────────────────────
const DISPLAY_KEYS = new Set(["paid", "cost", "inside", "locked", "builtIn", "savedAt", "trim"]);
const TOP_KEYS = new Set(Object.keys(T.WorkflowDefinitionSchema.shape));
const STEP_KEYS = new Set(Object.keys(T.StepSpecSchema.shape));
const INPUT_KEYS = new Set(Object.keys(T.InputSpecSchema.shape));
const OUTPUT_KEYS = new Set(Object.keys(T.OutputSpecSchema.shape));
/** every key and every string in a JSON value, with its path */
function walk(v: unknown, at: string, keys: string[][], texts: string[][]): void {
  if (typeof v === "string") texts.push([at, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${at}[${i}]`, keys, texts));
  else if (isObj(v)) {
    for (const [k, x] of Object.entries(v)) {
      keys.push([`${at}.${k}`, k]);
      walk(x, `${at}.${k}`, keys, texts);
    }
  }
}
const NAMES_RE = /atlas|runpod|run pod|openrouter|open router/i;
// CB4: + media (the Carousel's grid cut into four on the worker — plain sharp work, no call)
const RAW_KINDS = ["llm", "script", "measure", "character", "model", "gpu", "media"];
// the model node reads a model's schema for its exact ports: offline here, so every fetch fails and the shape falls back
// to the node's base (said in a note) — the script and llm shapes need no network
const offlineFetch = globalThis.fetch;
globalThis.fetch = (async () => {
  throw new Error("offline (the builtins golden)");
}) as typeof fetch;
for (const slug of T.BUILTIN_SLUGS) {
  const j = JSON.parse(JSON.stringify(B.BUILTIN_SOURCES[slug])) as Obj;
  const parsed = T.WorkflowDefinitionSchema.safeParse(j);
  check(`S ${slug}: parses with the strict schema`, parsed.success, parsed.success ? "" : parsed.error.issues);
  const v = validateDefinition(j, registry);
  check(`S ${slug}: validates against the real registry`, v.ok, v.ok ? "" : v.errors);
  const shaped = await validateDefinition(j, registry, { resolveShapes: true });
  check(`S ${slug}: validates with resolveShapes (the script steps' declared ports + their code compiled; the llm steps' model)`, shaped.ok, shaped.ok ? shaped.notes ?? "" : shaped.errors);
  const wantVersion = slug === "video" ? 5 : slug === "image" ? 5 : slug === "image-edit" ? 2 : slug === "seedance" ? 2 : slug === "carousel" ? 4 : 3; // CB4: the Carousel 4 // EX1 (2026-10-25): the Image 5, Image · Edit 2 (AR1: the Image 4; AR2: Image · Edit 1); EX2: the Video 5 (was 4), Seedance 2 (was 1)
  check(`S ${slug}: slug "${slug}", version ${wantVersion}, a name and a description`, j.slug === slug && j.version === wantVersion && typeof j.name === "string" && typeof j.description === "string");
  check(`S ${slug}: raw — every step a node of the seven (llm · script · measure · character · model · gpu · media); no template, no core.*`,
    ((j.steps as Obj[]) ?? []).every((st) => RAW_KINDS.includes(String(st.kind))));
  const keys: string[][] = [];
  const texts: string[][] = [];
  walk(j, slug, keys, texts);
  const display = keys.filter(([, k]) => DISPLAY_KEYS.has(k));
  const steps = (j.steps as Obj[]) ?? [];
  const inputs = (j.inputs as Obj[]) ?? [];
  const outputs = (j.outputs as Obj[]) ?? [];
  const stray = [
    ...Object.keys(j).filter((k) => !TOP_KEYS.has(k)).map((k) => `${slug}.${k}`),
    ...steps.flatMap((s, i) => Object.keys(s).filter((k) => !STEP_KEYS.has(k)).map((k) => `steps[${i}].${k}`)),
    ...inputs.flatMap((s, i) => Object.keys(s).filter((k) => !INPUT_KEYS.has(k)).map((k) => `inputs[${i}].${k}`)),
    ...outputs.flatMap((s, i) => Object.keys(s).filter((k) => !OUTPUT_KEYS.has(k)).map((k) => `outputs[${i}].${k}`)),
  ];
  check(`S ${slug}: no display annotation anywhere (paid · cost · inside · locked · builtIn · savedAt · trim; a step's note / outputs)`,
    display.length === 0 && stray.length === 0 && steps.every((s) => !("note" in s) && !("outputs" in s)), { display, stray });
  const named = [...texts.filter(([, t]) => NAMES_RE.test(t)), ...keys.filter(([, k]) => NAMES_RE.test(k))];
  check(`S ${slug}: no provider or GPU host name in any text, script or key`, named.length === 0, named.map(([at]) => at));
  const enhance = [...texts.filter(([, t]) => /prompt enhance|renderer: wan\./i.test(t)), ...keys.filter(([, k]) => k === "recipe" || k === "renderer")];
  check(`S ${slug}: no "Prompt enhance", no \`recipe\` / \`renderer\` anywhere (the words, the keys)`, enhance.length === 0, enhance.map(([at]) => at));
  const unknownWith = steps.flatMap((s) => {
    const node = registry[String(s.kind)];
    if (!node) return [`${String(s.key)}: no node ${String(s.kind)}`];
    const names = new Set(node.inputs.map((f) => f.name));
    return Object.keys((s.with as Obj) ?? {}).filter((k) => !names.has(k) && !names.has(ANY_FIELD)).map((k) => `${String(s.key)}.with.${k}`);
  });
  check(`S ${slug}: every \`with\` key is a field its node declares (or its "*")`, unknownWith.length === 0, unknownWith);
}
globalThis.fetch = offlineFetch;

// ── W. the chains, node by node ─────────────────────────────────────────────────────────────────────────────────────
type Link = [key: string, kind: string, title: string, when?: string, onError?: string];
const CHAINS: Record<BuiltinSlug, Link[]> = {
  video: [
    ["measure", "measure", "Measure the clip"],
    ["who", "character", "Characters"],
    ["whoMessage", "script", "Build the who-message", "$inputs.analyze"],
    ["analysis", "llm", "Who is who", "$inputs.analyze"],
    ["checkWho", "script", "Check the answer", "$inputs.analyze"],
    ["merge", "script", "Merge the analysis"],
    ["prompt", "script", "Assemble the Wan prompt"],
    ["settings", "script", "Video settings"],
    ["video", "model", "Wan 3.0 Prime"],
  ],
  image: [
    ["who", "character", "Character"],
    ["message", "script", "Build the writer message"],
    ["write", "llm", "Write the prompt", "$steps.message.outputs.needWriter"],
    ["final", "script", "Final prompt"],
    ["swap", "gpu", "Qwen 2.1"],
  ],
  upscale: [
    ["measure", "measure", "Measure the clip"],
    ["upscale", "model", "BytePlus Video Upscaler", "$steps.measure.outputs.seconds"],
  ],
  // CB4: the slides' branch runs for a plan with a style; the grid's for a grid counted, each grid step after the pictures on the step before it (her bust missing → nothing paid sent), each skipped on a failure
  carousel: [
    ["who", "character", "Character"],
    ["reading", "script", "Build the reading", "$inputs.plan.styles"],
    ["read", "llm", "Read the photo", "$inputs.plan.styles"],
    ["plan", "script", "Plan the slides", "$inputs.plan.styles"],
    ["edit", "model", "Nano Banana 2", "$inputs.plan.styles", "skip"],
    ["gridRefs", "character", "Her bust picture", "$inputs.grid", "skip"],
    ["gridReading", "script", "The grid's pictures and reading", "$inputs.grid", "skip"],
    ["gridRead", "llm", "Grid meta prompt", "$steps.gridReading.outputs.parts", "skip"],
    ["gridPlan", "script", "Write the grid's prompt", "$steps.gridRead.outputs.json", "skip"],
    ["grid", "model", "Grid", "$steps.gridPlan.outputs.grids", "skip"],
    ["split", "media", "Cut into 4", "$steps.grid.outputs.image", "skip"],
  ],
  // SD1 (2026-10-15): the remake workflow — perception, the two-stage writer, the patches, the checks, one Seedance run
  seedance: [
    ["measure", "measure", "Measure the clip"],
    ["who", "character", "Character"],
    ["plan", "script", "Plan the run"],
    ["describe", "llm", "Describe the clip · Gemini 3.5 Flash", "$steps.plan.outputs.write"],
    ["transcribeA", "llm", "Transcribe · Gemini 3.5 Flash", "$steps.plan.outputs.write", "skip"],
    ["transcribeB", "llm", "Transcribe again · Gemini 3.1 Pro", "$steps.plan.outputs.write", "skip"],
    ["transcriptAgree", "script", "Do the two transcripts agree?", "$steps.plan.outputs.write"],
    ["transcribeTiebreak", "llm", "Transcribe, the tiebreak · Gemini 2.5 Pro", "$steps.transcriptAgree.outputs.needTiebreak", "skip"],
    ["transcriptPick", "script", "Write the transcript", "$steps.plan.outputs.write"],
    ["observe", "llm", "What she wears in the clip · Gemini 3.5 Flash", "$steps.plan.outputs.write", "skip"],
    ["listen", "llm", "Listen to the voice · Gemini 3.5 Flash", "$steps.plan.outputs.listen", "skip"],
    ["briefMessage", "script", "Build the director's message", "$steps.plan.outputs.write"],
    ["brief", "llm", "The director's brief · Gemini 3.7 Flash", "$steps.plan.outputs.write"],
    ["briefCheck", "script", "Check the brief", "$steps.plan.outputs.write"],
    ["briefRepair", "llm", "Repair the brief · Gemini 3.7 Flash", "$steps.briefCheck.outputs.repair"],
    ["writeMessage", "script", "Build the writer's message", "$steps.plan.outputs.write"],
    ["write", "llm", "Write the prompt · Gemini 3.7 Flash", "$steps.plan.outputs.write"],
    ["patches", "script", "Voice patches"],
    ["check", "script", "Check the prompt"],
    ["settings", "script", "Video settings"],
    ["video", "model", "Seedance 2.5"],
  ],
  // AR2 (2026-10-24): Image · Edit — the chosen edit model (its `model` input), the writer with that model's sheet
  "image-edit": [
    ["who", "character", "Character"],
    ["message", "script", "Build the writer message"],
    ["write", "llm", "Write the prompt", "$steps.message.outputs.needWriter"],
    ["final", "script", "Final prompt"],
    ["edit", "model", "Image edit"],
  ],
};
for (const slug of T.BUILTIN_SLUGS) {
  const got: Link[] = B.BUILTINS[slug].steps.map((s) => {
    const l: Link = [s.key, s.kind, s.title ?? ""];
    if (s.when !== undefined || s.onError !== undefined) l.push(typeof s.when === "string" ? s.when : (undefined as unknown as string));
    if (s.onError !== undefined) l.push(s.onError);
    return l;
  });
  check(`W ${slug}: the chain (key · kind · title · when · onError) = ${CHAINS[slug].map((l) => `${l[0]}:${l[1]}`).join(" → ")}`, same(got, CHAINS[slug]), got);
  const v = validateDefinition(B.BUILTINS[slug], registry);
  check(`W ${slug}: Kahn's order = the written order`, v.ok && same(v.order, B.BUILTINS[slug].steps.map((s) => s.key)), v.ok ? v.order : v.errors);
}
{
  const { ANALYZE_PROMPT } = await import("@/lib/wan/templates");
  const { SCHEMA, bodySchema, bodySystem } = await import("@/lib/wan/analyze");
  const { READ_TEMPERATURE } = await import("@/lib/carousel/read");
  const fmt = (name: string, schema: unknown) => ({ type: "json_schema", json_schema: { name, strict: true, schema } });
  const stepIn = (slug: BuiltinSlug, key: string) => B.BUILTINS[slug].steps.find((s) => s.key === key)!;
  /** a script step's fields: its bundled code, then the ports, then the wiring */
  const script = (slug: BuiltinSlug, key: string, code: ScriptKey, ports: Obj, wiring: Obj) => {
    const s = stepIn(slug, key);
    const { code: c, ports: p, ...rest } = s.with as Obj;
    check(`W ${slug} ${key} (script "${s.title}"): its code = scripts.generated.ts' "${code}", its ports, its inputs wired`,
      c === SCRIPTS[code] && same(p, ports) && same(rest, wiring), { ports: p, wiring: rest });
  };
  const port = (key: string, type: string, optional = false) => (optional ? { key, type, optional: true } : { key, type });
  // ── video ──
  const V = B.BUILTINS.video;
  check("W video measure: the clip, refused over 14 s", same(stepIn("video", "measure").with, { video: "$inputs.clip", maxSeconds: 14 }));
  check("W video who (character): the people, the clip, the background, the props, the notes, the extra, describe — all from the inputs; EX2: her extras ride as the job's first props (extrasAsProps)",
    same(stepIn("video", "who").with, { characters: "$inputs.characters", clip: "$inputs.clip", backgroundId: "$inputs.backgroundId", props: "$inputs.props", notes: "$inputs.notes", extra: "$inputs.extra", describe: "$inputs.describe", extrasAsProps: true }));
  script("video", "whoMessage", "video/who-message", { inputs: [port("job", "job"), port("seconds", "number", true), port("instructions", "text", true)], outputs: [port("parts", "json")] },
    { job: "$steps.who.outputs.job", seconds: "$steps.measure.outputs.seconds", instructions: "$inputs.instructions" });
  check("W video analysis (llm \"Who is who\"): Gemini 3.8 Flash (MODELS.wanAnalyze), ANALYZE_PROMPT verbatim as the system text, the who-message's parts, 0.2, reasoning on, the strict wan_replace_analysis schema (SCHEMA), its cost on the video's row",
    same(stepIn("video", "analysis").with, {
      model: MODELS.wanAnalyze, system: ANALYZE_PROMPT, parts: "$steps.whoMessage.outputs.parts", temperature: 0.2, reasoning: true,
      response_format: fmt("wan_replace_analysis", SCHEMA), usdOnRow: true,
    }));
  script("video", "checkWho", "video/check-who", {
    inputs: [port("answer", "json"), port("job", "job")], outputs: [port("analysis", "json"), port("checks", "json"), port("dropped", "json")],
  }, { answer: "$steps.analysis.outputs.json", job: "$steps.who.outputs.job" });
  check("W video: ONE Gemini call — no step asks for the body sizes (V1)", V.steps.filter((x) => x.kind === "llm").map((x) => x.key).join() === "analysis" && !V.steps.some((x) => x.key === "bodies" || x.key === "bodyMessage"));
  const BODY = ["sizes", "bust", "waist", "hips", "butt", "fitLine", "naturalButt", "clingyFabric", "skinLine", "handsLine"];
  script("video", "merge", "video/merge", {
    inputs: [
      port("job", "job"), port("analysis", "json", true), port("checks", "json", true), port("dropped", "json", true), port("whoUsd", "number", true), port("model", "text", true),
      ...BODY.map((k) => port(k, ["sizes", "bust", "waist", "hips", "butt"].includes(k) ? "text" : "boolean", true)),
    ],
    outputs: [port("job", "job"), port("problems", "json"), port("analysisUsd", "number"), port("analysis", "json")],
  }, {
    job: "$steps.who.outputs.job", analysis: "$steps.checkWho.outputs.analysis", checks: "$steps.checkWho.outputs.checks", dropped: "$steps.checkWho.outputs.dropped",
    whoUsd: "$steps.analysis.outputs.usd", model: "$steps.analysis.outputs.request.model",
    ...Object.fromEntries(BODY.map((k) => [k, `$inputs.${k}`])),
  });
  script("video", "prompt", "video/prompt", {
    inputs: [port("job", "job"), port("override", "text", true)],
    outputs: [port("prompt", "text"), port("promptWire", "text"), port("composedPrompt", "text"), port("edited", "boolean"), port("uploads", "json"), port("refers", "json")],
  }, { job: "$steps.merge.outputs.job", override: "$inputs.promptOverride" });
  script("video", "settings", "video/settings", {
    inputs: [port("resolution", "text", true), port("duration", "any", true), port("ratio", "text", true), port("audio", "boolean", true), port("seed", "number", true), port("clipSeconds", "number", true)],
    outputs: [port("settings", "json")],
  }, {
    resolution: "$inputs.resolution", duration: "$inputs.duration", ratio: "$inputs.ratio", audio: "$inputs.audio", seed: "$inputs.seed", clipSeconds: "$steps.measure.outputs.seconds",
  });
  check("W video video (model, Wan 3.0 reference-to-video): promptWire, the refers, the settings, thinking off, the seed, the characters, the analysis's cost (the merge's), the estimate's stand-ins; 5400 s",
    same(stepIn("video", "video").with, {
      model: "alibaba/wan-3.0-prime/reference-to-video", prompt: "$steps.prompt.outputs.promptWire", refers: "$steps.prompt.outputs.refers",
      resolution: "$steps.settings.outputs.settings.resolution", duration: "$steps.settings.outputs.settings.duration", ratio: "$steps.settings.outputs.settings.ratio",
      audio: "$steps.settings.outputs.settings.audio", enable_thinking: false, seed: "$steps.settings.outputs.settings.seed",
      characterId: "$steps.who.outputs.characterId", characterIds: "$steps.who.outputs.characterIds", analysisUsd: "$steps.merge.outputs.analysisUsd",
      budget: { resolution: "$inputs.resolution", duration: 14 },
    }) && stepIn("video", "video").timeoutS === 5400);
  check("W video outputs: the video, the prompt that composed, the analysis (the merge's { model, usd, analysis, sizes, standardLines, checks })", same(V.outputs, [
    { key: "video", from: "$steps.video.outputs.video" }, { key: "prompt", from: "$steps.prompt.outputs.prompt" }, { key: "analysis", from: "$steps.merge.outputs.analysis" },
  ]));
  // ── image ──
  const I = B.BUILTINS.image;
  const P = "$steps.who.outputs.job.characters[0]";
  check("W image who (character): the character, its outfit, its picked picture per slot (EX1: any of hers), her extras (`extraAssets`); AR1: only the face needed (Qwen 2.1's head swap — refused before the writer is paid); body / expressions a choice",
    same(stepIn("image", "who").with, { characters: [{ characterId: "$inputs.characterId", outfitId: "$inputs.outfitId", refAssets: "$inputs.refAssets", extras: "$inputs.extraAssets" }], need: ["face"] }));
  script("image", "message", "image/message", {
    inputs: [
      port("photo", "image"), port("face", "image", true), port("body", "image", true), port("expressions", "image", true),
      port("outfit", "image", true), port("herExtras", "json", true), port("extras", "images", true), port("kinds", "json", true), port("task", "text", true), port("override", "text", true), port("sheet", "text", true),
    ],
    outputs: [port("parts", "json"), port("needWriter", "boolean"), port("prefix", "text"), port("system", "text"), port("extras", "images")],
  }, {
    photo: "$inputs.photo", face: `${P}.face.url`, body: `${P}.body.url`, expressions: `${P}.expressions.url`,
    outfit: `${P}.outfit.url`, herExtras: "$steps.who.outputs.extras", extras: "$inputs.extras", kinds: "$steps.who.outputs.kinds", task: "$inputs.task", override: "$inputs.prompt", sheet: SP.composeSystem(BFS_FULLBODY_TEMPLATE).system,
  });
  check("W image write (llm \"Write the prompt\"): MODELS.swapPrompt, the message script's system (AR1: composeSystem(bfs_fullbody)'s text with the slot list following the pictures — the standard set verbatim), the message's parts, 0.4 / 8192 / seed 0 (the writer's constants), its cost on the row through promptMeta; skipped for a hand-written prompt",
    same(stepIn("image", "write").with, {
      model: MODELS.swapPrompt, system: "$steps.message.outputs.system", parts: "$steps.message.outputs.parts",
      temperature: SP.SWAP_PROMPT_TEMPERATURE, max_tokens: SP.SWAP_PROMPT_MAX_TOKENS, seed: SP.SWAP_PROMPT_SEED, usdOnRow: true,
    }));
  script("image", "final", "image/final", {
    inputs: [port("reply", "text", true), port("prefix", "text", true), port("override", "text", true), port("usd", "number", true), port("model", "text", true)],
    outputs: [port("prompt", "text"), port("promptMeta", "json"), port("writerUsd", "number")],
  }, { reply: "$steps.write.outputs.text", prefix: "$steps.message.outputs.prefix", override: "$inputs.prompt", usd: "$steps.write.outputs.usd", model: "$steps.write.outputs.model" });
  check("W image swap (gpu qwen21-bfs): the worker's pictures from the character's job, the final prompt + its meta, the inputs' knobs, the character / picture ids / outfit / notes kept for Reuse; 5400 s",
    same(stepIn("image", "swap").with, {
      worker: "qwen21-bfs", canvas: "$inputs.photo", head: `${P}.face.url`, body: `${P}.body.url`, expressions: `${P}.expressions.url`,
      clothing: `${P}.outfit.url`,
      extras: "$steps.message.outputs.extras", prompt: "$steps.final.outputs.prompt", seed: "$inputs.seed", batch: "$inputs.batch", steps: "$inputs.steps", lutStrength: "$inputs.lutStrength",
      megapixels: "$inputs.megapixels", characterId: "$steps.who.outputs.characterId", refAssets: "$steps.who.outputs.refAssets", outfitId: "$inputs.outfitId",
      task: "$inputs.task", promptMeta: "$steps.final.outputs.promptMeta",
    }) && stepIn("image", "swap").timeoutS === 5400);
  check("W image outputs: graded, raw, the prompt Qwen read", same(I.outputs, [
    { key: "graded", from: "$steps.swap.outputs.graded" }, { key: "raw", from: "$steps.swap.outputs.raw" }, { key: "prompt", from: "$steps.final.outputs.prompt" },
  ]));
  // ── upscale ──
  const U = B.BUILTINS.upscale;
  check("W upscale: measure (≤ 60 s) → model{byteplus/video/upscaler} with today's fixed settings, the resolution, the character; run once the clip is measured; 5400 s",
    same(U.steps[0].with, { video: "$inputs.source", maxSeconds: 60 }) &&
    same(U.steps[1].with, { model: "byteplus/video/upscaler", video_url: "$inputs.source", tool_version: "standard", resolution: "$inputs.resolution", bitrate_level: "high", scene: "common", fps: 60, characterId: "$inputs.characterId", budget: { inputSeconds: 60 } }) &&
    U.steps[1].timeoutS === 5400 && same(U.outputs, [{ key: "video", from: "$steps.upscale.outputs.video" }]));
  // ── carousel ──
  const C = B.BUILTINS.carousel;
  check("W carousel who: the character's face (the picked one, else ★)", same(stepIn("carousel", "who").with, { characters: [{ characterId: "$inputs.characterId", refAssets: { face: "$inputs.faceAssetId" } }] }));
  script("carousel", "reading", "carousel/reading", {
    inputs: [port("plan", "json"), port("photo", "image"), port("templates", "json", true)],
    outputs: [port("text", "text"), port("parts", "json"), port("response_format", "json"), port("styles", "json"), port("slides", "json"), port("templates", "json")],
  }, { plan: "$inputs.plan", photo: "$inputs.photo", templates: "$inputs.templates" });
  check("W carousel read (llm \"Read the photo\"): MODELS.carouselRead, the reading's parts (its text, then the photo at 1536), its response format, 0.4 — no system message, no reasoning (readPhoto's call); its cost on slide 1's row",
    same(stepIn("carousel", "read").with, {
      model: MODELS.carouselRead, parts: "$steps.reading.outputs.parts", temperature: READ_TEMPERATURE, response_format: "$steps.reading.outputs.response_format", usdOnRow: true,
    }));
  script("carousel", "plan", "carousel/plan", {
    inputs: [port("answer", "json"), port("styles", "json"), port("slides", "json"), port("photo", "image"), port("face", "image", true), port("usd", "number", true), port("templates", "json", true)],
    outputs: [port("slides", "json"), port("analysis", "json"), port("poses", "json"), port("useRef", "boolean")],
  }, {
    answer: "$steps.read.outputs.json", styles: "$steps.reading.outputs.styles", slides: "$steps.reading.outputs.slides", photo: "$inputs.photo",
    face: "$steps.who.outputs.job.characters[0].face.url", usd: "$steps.read.outputs.usd", templates: "$steps.reading.outputs.templates",
  });
  const edit = stepIn("carousel", "edit");
  check("W carousel edit: model Nano Banana 2 edit mapped over the planned slides — the prompt, the pictures, the carousel's fixed settings, the character, the reading's cost ($item: slide 1's only); every slide at once (CP1: 38), declined or out of time → once more (E1), a failed slide skipped; estimated × the plan's slides; 5400 s",
    edit.map === "$steps.plan.outputs.slides" && edit.expect === "$inputs.plan" && edit.concurrency === 38 && same(edit.retry, { on: ["declined", "transient"], times: 1 }) && edit.onError === "skip" &&
    same(edit.with, { model: "google/nano-banana-2/edit-developer", prompt: "$item.prompt", images: "$item.images", resolution: "1k", aspect_ratio: "3:4", seed: -1, top_p: 0.95,
      temperature: 1, thinking_level: "default", enable_web_search: false, characterId: "$inputs.characterId", analysisUsd: "$item.analysisUsd" }) && edit.timeoutS === 5400);
  check("W carousel outputs: the slides' pictures (in order), the original; CB4: the grids, the grids' slides (four per grid, in order)",
    same(C.outputs, [{ key: "slides", from: "$steps.edit.outputs.image" }, { key: "original", from: "$inputs.photo" }, { key: "grids", from: "$steps.grid.outputs.image" }, { key: "gridSlides", from: "$steps.split.outputs.urls" }]));
  // CB4 (2026-12-02): the grid's branch
  check("W carousel gridRefs (character): her, her face (the press's pick) and her bust extra (`$inputs.bust`; an empty one is no extra)",
    same(stepIn("carousel", "gridRefs").with, { characters: [{ characterId: "$inputs.characterId", refAssets: { face: "$inputs.faceAssetId" }, extras: ["$inputs.bust"] }] }));
  script("carousel", "gridReading", "carousel/grid-reading", {
    inputs: [port("photo", "image"), port("face", "image", true), port("extras", "json", true), port("templates", "json", true)],
    outputs: [port("text", "text"), port("parts", "json"), port("response_format", "json"), port("images", "json"), port("template", "text")],
  }, { photo: "$inputs.photo", face: "$steps.gridRefs.outputs.job.characters[0].face.url", extras: "$steps.gridRefs.outputs.extras", templates: "$inputs.templates" });
  check("W carousel gridRead (llm): Gemini 3.8 Flash at 0.4, the script's parts and strict format, its cost on grid 1's row; once more on a transient failure",
    same(stepIn("carousel", "gridRead").with, { model: "google/gemini-3.8-flash", parts: "$steps.gridReading.outputs.parts", temperature: 0.4, response_format: "$steps.gridReading.outputs.response_format", usdOnRow: true }) &&
    same(stepIn("carousel", "gridRead").retry, { on: "transient", times: 1 }));
  script("carousel", "gridPlan", "carousel/grid-prompt", {
    inputs: [port("answer", "json"), port("grid", "number"), port("images", "json"), port("usd", "number", true), port("template", "text", true)],
    outputs: [port("grids", "json"), port("prompt", "text"), port("reading", "json")],
  }, { answer: "$steps.gridRead.outputs.json", grid: "$inputs.grid", images: "$steps.gridReading.outputs.images", usd: "$steps.gridRead.outputs.usd", template: "$steps.gridReading.outputs.template" });
  const gridStep = stepIn("carousel", "grid");
  check("W carousel grid: Nano Banana 2 edit-developer mapped over the grids — the prompt, [picture, face, bust], 4k, 3:4, seed -1; ≤ 3 at once, declined or out of time → once more, a failed grid skipped; estimated × $inputs.grid; 5400 s",
    gridStep.map === "$steps.gridPlan.outputs.grids" && gridStep.expect === "$inputs.grid" && gridStep.concurrency === 3 && same(gridStep.retry, { on: ["declined", "transient"], times: 1 }) && gridStep.onError === "skip" &&
    same(gridStep.with, { model: "google/nano-banana-2/edit-developer", prompt: "$item.prompt", images: "$item.images", resolution: "4k", aspect_ratio: "3:4", seed: -1, top_p: 0.95,
      temperature: 1, thinking_level: "default", enable_web_search: false, characterId: "$inputs.characterId", analysisUsd: "$item.analysisUsd" }) && gridStep.timeoutS === 5400);
  check("W carousel split (media): the grids cut into four (op split), skipped on a failure",
    same(stepIn("carousel", "split").with, { op: "split", grids: "$steps.grid.outputs.image" }) && stepIn("carousel", "split").onError === "skip" && stepIn("carousel", "split").map === undefined);
  // ── seedance (SD1) ──
  const SD = B.BUILTINS.seedance;
  check("W seedance measure: the clip, refused over 30 s (Seedance's ceiling)", same(stepIn("seedance", "measure").with, { video: "$inputs.clip", maxSeconds: 30 }));
  check("W seedance who (character): the one character and the clip — no notes / extra (the writer reads them, not the Wan job)",
    same(stepIn("seedance", "who").with, { characters: "$inputs.characters", clip: "$inputs.clip" }));
  check("W seedance video (model Seedance 2.5 reference-to-video): the settings' prompt, the pictures and the voice in citation order, the parameters, the characters, the 30 s stand-in — NO clip, NO retry; 5400 s",
    same(stepIn("seedance", "video").with, {
      model: "bytedance/seedance-2.5/reference-to-video", prompt: "$steps.settings.outputs.prompt",
      reference_images: "$steps.settings.outputs.images", reference_audios: "$steps.settings.outputs.audios",
      duration: "$steps.settings.outputs.settings.duration", resolution: "$steps.settings.outputs.settings.resolution", ratio: "$steps.settings.outputs.settings.ratio",
      generate_audio: "$steps.settings.outputs.settings.generate_audio", watermark: "$steps.settings.outputs.settings.watermark", output_format: "$steps.settings.outputs.settings.output_format",
      characterId: "$steps.who.outputs.characterId", characterIds: "$steps.who.outputs.characterIds", budget: { resolution: "$inputs.resolution", duration: 30 },
    }) && stepIn("seedance", "video").timeoutS === 5400 && stepIn("seedance", "video").retry === undefined);
  // EX2 (2026-10-25): her extras reach the plan from the who step; the picture cap is the MODEL's (its schema — the
  // catalog's own fixture), not the four fixed references
  {
    const SDM = await import("@/lib/workflows/builtins/seedance");
    const schema = JSON.parse(readFileSync(join(FIX, "models", "schemas", "bytedance-seedance-2.5-reference-to-video.json"), "utf8"));
    check("W seedance plan: her extras from the who step (`extras`), a port of their own; the cap SEEDANCE_MAX_IMAGES = the schema's reference_images maxItems (30)",
      stepIn("seedance", "plan").with.extras === "$steps.who.outputs.extras" &&
      same((stepIn("seedance", "plan").with.ports as Obj).inputs instanceof Array ? ((stepIn("seedance", "plan").with.ports as { inputs: Obj[] }).inputs.find((x) => x.key === "extras") ?? null) : null, { key: "extras", type: "json", optional: true }) &&
      SDM.SEEDANCE_MAX_IMAGES === schema.components.schemas.Input.properties.reference_images.maxItems && SDM.SEEDANCE_MAX_IMAGES === 30,
      { with: stepIn("seedance", "plan").with.extras, cap: SDM.SEEDANCE_MAX_IMAGES });
  }
  check("W seedance: nine Gemini calls as llm steps, the clip only ever in their parts (never a model field)",
    SD.steps.filter((x) => x.kind === "llm").length === 9 && SD.steps.filter((x) => x.kind === "model").length === 1);
  check("W seedance outputs: the video, the prompt that was read, the patched brief, the transcript", same(SD.outputs, [
    { key: "video", from: "$steps.video.outputs.video" }, { key: "prompt", from: "$steps.patches.outputs.prompt" },
    { key: "brief", from: "$steps.patches.outputs.brief" }, { key: "transcript", from: "$steps.transcriptPick.outputs.transcript" },
  ]));
  const { getLlmModel } = await import("@/lib/workflows/llmCatalog");
  check("W seedance's models are in the LLM catalog (Gemini 3.5 Flash · 3.1 Pro Preview · 2.5 Pro · 3.7 Flash), each watching video",
    SD.steps.filter((x) => x.kind === "llm").every((x) => getLlmModel(String(x.with.model))?.video === true), SD.steps.filter((x) => x.kind === "llm").map((x) => x.with.model));
  check("W the llm steps' models are the code's (MODELS.wanAnalyze / swapPrompt / carouselRead) — Gemini 3.8 Flash in the LLM catalog",
    [MODELS.wanAnalyze, MODELS.swapPrompt, MODELS.carouselRead].every((m) => getLlmModel(m)?.name === "Gemini 3.8 Flash"));
}

// ── L. the limits ─────────────────────────────────────────────────────────────────────────────────────────────────
{
  let threw: unknown = null;
  try {
    B.assertBuiltinLimits();
  } catch (e) {
    threw = e;
  }
  check("L assertBuiltinLimits(): the numbers, the llm requests, the response formats and every text a script carries = the code's", threw === null && B.builtinLimitProblems().length === 0, threw instanceof Error ? threw.message : B.builtinLimitProblems());
  const doctor = (f: (d: Record<BuiltinSlug, WorkflowDefinition>) => void) => {
    const d = JSON.parse(JSON.stringify(B.BUILTINS)) as Record<BuiltinSlug, WorkflowDefinition>;
    f(d);
    return B.builtinLimitProblems(d);
  };
  const st = (d: Record<BuiltinSlug, WorkflowDefinition>, slug: BuiltinSlug, key: string) => d[slug].steps.find((s) => s.key === key)!;
  const code = (d: Record<BuiltinSlug, WorkflowDefinition>, slug: BuiltinSlug, key: string, from: string, to: string) => {
    const s = st(d, slug, key);
    if (!String(s.with.code).includes(from)) throw new Error(`the doctor: "${from}" is not in ${slug}.${key}'s code`);
    s.with.code = String(s.with.code).replace(from, to);
  };
  const cases: [string, (d: Record<BuiltinSlug, WorkflowDefinition>) => void, RegExp][] = [
    ["a 15 s clip", (d) => (d.video.inputs.find((i) => i.key === "clip")!.maxSeconds = 15), /video\.inputs\.clip\.maxSeconds is 15; the code says 14/],
    ["the measure step's cap", (d) => (st(d, "video", "measure").with.maxSeconds = 20), /video\.steps\.measure\.with\.maxSeconds is 20/],
    ["4 people", (d) => (d.video.inputs.find((i) => i.key === "characters")!.maxItems = 4), /characters\.maxItems is 4; the code says 3/],
    ["a 7th prop", (d) => (d.video.inputs.find((i) => i.key === "props")!.maxItems = 7), /props\.maxItems is 7; the code says 6/],
    ["a 15 s length", (d) => (d.video.inputs.find((i) => i.key === "duration")!.options = ["auto", 2, 15]), /duration\.options/],
    ["a Wan step that times out before its row gives up", (d) => (st(d, "video", "video").timeoutS = 1200), /video\.steps\.video\.timeoutS is 1200/],
    ["the Video estimate's length budget past the clip cap", (d) => ((st(d, "video", "video").with.budget as Obj).duration = 15), /video\.steps\.video\.with\.budget\.duration is 15; the code says 14/],
    ["thinking on", (d) => (st(d, "video", "video").with.enable_thinking = true), /video\.steps\.video\.with\.enable_thinking is true; the code says false/],
    ["the who-is-who call at 0.3", (d) => (st(d, "video", "analysis").with.temperature = 0.3), /video\.steps\.analysis\.with\.temperature is 0\.3; the code says 0\.2/],
    ["the who-is-who call on another model", (d) => (st(d, "video", "analysis").with.model = "openai/gpt-5.5"), /video\.steps\.analysis\.with\.model/],
    ["a word of ANALYZE_PROMPT changed", (d) => (st(d, "video", "analysis").with.system = String(st(d, "video", "analysis").with.system).replace("Watch the whole", "Skim the")), /video\.steps\.analysis\.with\.system/],
    ["a second Gemini call back (the body sizes)", (d) => d.video.steps.splice(4, 0, { ...clone(st(d, "video", "analysis")), key: "bodies", title: "Body sizes" }), /video's llm steps \(one Gemini call\)/],
    ["a size the port contract does not have", (d) => (d.video.inputs.find((i) => i.key === "bust")!.options = ["small", "gigantic"]), /video\.inputs\.bust\.options/],
    ["Elena's look as the default (not safe for every character)", (d) => (d.video.inputs.find((i) => i.key === "sizes")!.default = "use sizes"), /video\.inputs\.sizes\.default is "use sizes"; the code says "picture only"/],
    ["the merge reading a size from elsewhere", (d) => (st(d, "video", "merge").with.butt = "huge"), /video\.steps\.merge\.with\.butt/],
    ["a word of JOB changed in the prompt script", (d) => code(d, "video", "prompt", "stay completely unchanged", "stay unchanged"), /video\.steps\.prompt's JOB \(scripts\/video\/prompt\.js\) differs/],
    ["a body word changed in the prompt script", (d) => code(d, "video", "prompt", "a full, round butt", "a big butt"), /video\.steps\.prompt's BODY_WORDS/],
    ["the prompt script's 10-picture cap at 11", (d) => code(d, "video", "prompt", "const MAX_IMAGES = 10;", "const MAX_IMAGES = 11;"), /video\.steps\.prompt's MAX_IMAGES/],
    ["a size missing from the merge's scales", (d) => code(d, "video", "merge", '"massive"]', "]"), /video\.steps\.merge's SIZES/],
    ["the settings' 30 s rule at 32", (d) => code(d, "video", "settings", "const TOTAL_MAX_SECONDS = 30;", "const TOTAL_MAX_SECONDS = 32;"), /video\.steps\.settings's TOTAL_MAX_SECONDS/],
    ["steps to 300", (d) => (d.image.inputs.find((i) => i.key === "steps")!.max = 300), /steps\.min\/max is \[4,300\]; the code says \[4,200\]/],
    ["batch 4", (d) => (d.image.inputs.find((i) => i.key === "batch")!.max = 4), /batch\.min\/max/],
    ["LUT default 0.5", (d) => (d.image.inputs.find((i) => i.key === "lutStrength")!.default = 0.5), /lutStrength\.default is 0\.5; the code says 0\.3/],
    ["a megapixels default", (d) => (d.image.inputs.find((i) => i.key === "megapixels")!.default = 1.4), /megapixels\.default is 1\.4/],
    ["6 extras", (d) => (d.image.inputs.find((i) => i.key === "extras")!.maxItems = 6), /extras\.maxItems is 6; the code says 5/],
    ["a 900 s swap", (d) => (st(d, "image", "swap").timeoutS = 900), /image\.steps\.swap\.timeoutS is 900/],
    ["the writer at 8000 tokens", (d) => (st(d, "image", "write").with.max_tokens = 8000), /image\.steps\.write\.with\.max_tokens is 8000; the code says 8192/],
    ["the writer with reasoning", (d) => (st(d, "image", "write").with.reasoning = true), /image\.steps\.write\.with\.reasoning is true/],
    ["the trigger changed in the message script", (d) => code(d, "image", "message", "head_swap: start with", "head swap: start with"), /image\.steps\.message's PREFIX/],
    ["the canvas at 1.5 MP", (d) => code(d, "image", "message", "const CANVAS_MEGAPIXELS = 1.4;", "const CANVAS_MEGAPIXELS = 1.5;"), /image\.steps\.message's CANVAS_MEGAPIXELS/],
    ["a word of the realism append changed", (d) => code(d, "image", "final", "candid iPhone 15 Pro photo", "candid photo"), /image\.steps\.final's SWAP_APPENDS/],
    ["a 120 s upscale", (d) => (d.upscale.inputs.find((i) => i.key === "source")!.maxSeconds = 120), /source\.maxSeconds is 120; the code says 60/],
    ["a 4K upscale", (d) => (d.upscale.inputs.find((i) => i.key === "resolution")!.options = ["720p", "1080p", "4k"]), /upscale\.inputs\.resolution\.options/],
    ["a 30 fps upscale", (d) => (st(d, "upscale", "upscale").with.fps = 30), /upscale\.steps\.upscale\.with\.fps is 30; the code says 60/],
    ["another upscaler", (d) => (st(d, "upscale", "upscale").with.model = "tencent/video/upscaler"), /upscale\.steps\.upscale\.with\.model/],
    ["the upscale's measure past 60 s", (d) => (st(d, "upscale", "measure").with.maxSeconds = 90), /upscale\.steps\.measure\.with\.maxSeconds is 90; the code says 60/],
    ["5 edits at a time", (d) => (st(d, "carousel", "edit").concurrency = 5), /carousel\.steps\.edit\.concurrency is 5; the code says 38/],
    ["another slide model", (d) => (st(d, "carousel", "edit").with.model = "google/nano-banana-2/edit"), /carousel\.steps\.edit\.with\.model/],
    ["a 2K slide", (d) => (st(d, "carousel", "edit").with.resolution = "2k"), /carousel\.steps\.edit\.with\.resolution is "2k"; the code says "1k"/],
    ["a declined slide sent twice more", (d) => (st(d, "carousel", "edit").retry = { on: "declined", times: 2 }), /carousel\.steps\.edit\.retry/],
    ["the reading at 0.7", (d) => (st(d, "carousel", "read").with.temperature = 0.7), /carousel\.steps\.read\.with\.temperature is 0\.7; the code says 0\.4/],
    ["a system message on the reading", (d) => (st(d, "carousel", "read").with.system = "Be brief."), /carousel\.steps\.read\.with\.system/],
    ["a word of ANALYSE changed", (d) => code(d, "carousel", "reading", "Look at the photo", "Read the photo"), /carousel\.steps\.reading's ANALYSE|carousel\.steps\.reading \(the default plan\) → text/],
    ["a style's words changed", (d) => code(d, "carousel", "reading", "a candid action, not a pose", "a candid action"), /carousel\.steps\.reading's GEMINI_STYLES/],
    ["the reading's photo at 1024", (d) => code(d, "carousel", "reading", "const READ_EDGE = 1536;", "const READ_EDGE = 1024;"), /carousel\.steps\.reading's READ_EDGE|carousel\.steps\.reading \(the default plan\) → parts/],
    ["the reading's schema loosened", (d) => code(d, "carousel", "reading", "additionalProperties: false, required: Object.keys(properties)", "additionalProperties: true, required: Object.keys(properties)"), /carousel\.steps\.reading \(the default plan\) → response_format/],
    ["a word of the face base changed", (d) => code(d, "carousel", "plan", "strictly a face", "only a face"), /carousel\.steps\.plan's BASE_FACE/],
    ["a plan of 9 per style", (d) => (d.carousel.inputs.find((i) => i.key === "plan")!.default = { styles: ["big"], perStyle: 9 }), /plan\.default is not a plan/],
    ["the mockup's plan (× 1) instead of DEFAULT_PLAN", (d) => (d.carousel.inputs.find((i) => i.key === "plan")!.default = { styles: ["now", "big", "moment", "pro"], perStyle: 1 }), /carousel\.inputs\.plan\.default is .*perStyle":1.*the code says .*perStyle":2/],
    ["the mockup's 720p instead of the bar's 480p", (d) => (d.video.inputs.find((i) => i.key === "resolution")!.default = "720p"), /video\.inputs\.resolution\.default is "720p"; the code says "480p"/],
    ["a host's name in a step title", (d) => (st(d, "image", "swap").title = "Qwen 2.1 on RunPod"), /image\.steps\.swap\.title names a host/],
    // SD1: Video · Seedance 2.5
    ["a 31 s Seedance clip", (d) => (d.seedance.inputs.find((i) => i.key === "clip")!.maxSeconds = 31), /seedance\.inputs\.clip\.maxSeconds is 31; the code says 30/],
    ["the Seedance writer watching only 14 s", (d) => delete st(d, "seedance", "write").with.maxSeconds, /seedance\.steps\.write\.with\.maxSeconds/],
    ["a retried Seedance submit", (d) => (st(d, "seedance", "video").retry = { on: "transient", times: 1 }), /seedance\.steps\.video\.retry/],
    ["the brief on another model", (d) => (st(d, "seedance", "brief").with.model = "google/gemini-3.8-flash"), /seedance\.steps\.brief\.with\.model/],
    ["a word of metaprompt_brief changed", (d) => (st(d, "seedance", "briefMessage").with.contract = String(st(d, "seedance", "briefMessage").with.contract).replace("You decide.", "Decide.")), /seedance\.steps\.briefMessage\.with\.contract is not the writer's text/],
    ["a word of the describe prompt changed", (d) => (st(d, "seedance", "describe").with.system = String(st(d, "seedance", "describe").with.system).replace("Be literal.", "Be vivid.")), /seedance\.steps\.describe\.with\.system/],
    ["the outfit before the body", (d) => code(d, "seedance", "plan", 'add("body", ', 'add("bodyX", '), /seedance\.steps\.plan \(a sample job\) → the pictures' order/],
    ["a 31 s length option", (d) => (d.seedance.inputs.find((i) => i.key === "duration")!.options = ["auto", 4, 31]), /seedance\.inputs\.duration\.options/],
    ["the clip sent to Seedance", (d) => (st(d, "seedance", "video").with.reference_videos = "$inputs.clip"), /the clip is never sent to Seedance/],
    // EX2: her extras — props to Wan, references after the outfit to Seedance
    ["Wan's extras not as props", (d) => delete st(d, "video", "who").with.extrasAsProps, /video\.steps\.who\.with\.extrasAsProps/],
    ["Seedance's plan without her extras", (d) => delete st(d, "seedance", "plan").with.extras, /seedance\.steps\.plan\.with\.extras/],
    ["her extras before the last fixed picture", (d) => code(d, "seedance", "plan", 'images.push({ role: "extra", url: x.url, name, label });', 'images.splice(images.length - 1, 0, { role: "extra", url: x.url, name, label });'), /seedance\.steps\.plan \(her extras\) → after the outfit/],
    ["a Seedance plan capped at 4 pictures", (d) => code(d, "seedance", "plan", "const MAX_IMAGES = 30;", "const MAX_IMAGES = 4;"), /seedance\/plan.*MAX_IMAGES|MAX_IMAGES/],
  ];
  for (const [name, f, want] of cases) {
    const p = doctor(f);
    check(`L a doctored copy is caught: ${name}`, p.length >= 1 && p.some((x) => want.test(x)), p);
  }
}

// ── A. the API ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const deepFrozen = (v: unknown): boolean => !v || typeof v !== "object" || (Object.isFrozen(v) && Object.values(v as Obj).every(deepFrozen));
  check("A BUILTINS: the six (AR2: + image-edit), in BUILTIN_SLUGS order, deep-frozen", same(Object.keys(B.BUILTINS), [...T.BUILTIN_SLUGS]) && T.BUILTIN_SLUGS.length === 6 && deepFrozen(B.BUILTINS));
  check("A getBuiltin: by slug and by ref; anything else null",
    B.getBuiltin("video") === B.BUILTINS.video && B.getBuiltin("builtin:image") === B.BUILTINS.image && B.getBuiltin("builtin:carousel") === B.BUILTINS.carousel &&
    B.getBuiltin("nope") === null && B.getBuiltin("builtin:nope") === null && B.getBuiltin("") === null && B.getBuiltin("Video") === null);
  check("A builtinRef: builtin:<slug> (= types.ts BUILTIN_PREFIX; builtinSlugOf reads it back)",
    T.BUILTIN_SLUGS.every((s) => B.builtinRef(s) === `builtin:${s}` && T.builtinSlugOf(B.builtinRef(s)) === s));
  const list = B.listBuiltins();
  check("A listBuiltins(): { slug, name, version (3; the Video 5 — EX2; the Image 5 — EX1; Seedance 2 — EX2; Image · Edit 2 — EX1), description, steps: kinds } per built-in, in order",
    same(list, T.BUILTIN_SLUGS.map((slug) => ({ slug, name: B.BUILTINS[slug].name, version: slug === "image" ? 5 : slug === "video" ? 5 : slug === "image-edit" ? 2 : slug === "seedance" ? 2 : slug === "carousel" ? 4 : 3, description: B.BUILTINS[slug].description, steps: CHAINS[slug].map((l) => l[1]) }))), list);
  check("A listBuiltins(): the names", same(list.map((x) => x.name), ["Video · Wan 3.0 Prime", "Image · Qwen 2.1", "Upscale · BytePlus", "Carousel · Nano Banana", "Video · Seedance 2.5", "Image · Edit"]));
  check("A SCRIPT_STEPS: every bundled script is one step of a built-in, and every script step is one bundled script",
    same(Object.keys(B.SCRIPT_STEPS).sort(), KEYS) &&
    T.BUILTIN_SLUGS.every((slug) => B.BUILTINS[slug].steps.filter((s) => s.kind === "script").every((s) => Object.values(B.SCRIPT_STEPS).some(([w, k]) => w === slug && k === s.key))));
  const before = JSON.stringify(B.BUILTINS.video);
  const custom = {
    name: "Trending → video", version: 1,
    inputs: [{ key: "clip", type: "video", required: true }, { key: "who", type: "character", required: true }],
    steps: [{ key: "vid", kind: "workflow", with: { workflow: "builtin:video", clip: "$inputs.clip", characters: [{ characterId: "$inputs.who" }], resolution: "480p" } }],
    outputs: [{ key: "video", from: "$steps.vid.outputs.video" }],
  };
  const sub = validateDefinition(custom, registry, { resolveWorkflow: (ref: string) => B.getBuiltin(ref) });
  check("A a custom workflow with builtin:video as one step: expanded and valid (the raw keys, vid__<key>), the built-in untouched",
    sub.ok && same(sub.order, CHAINS.video.map((l) => `vid__${l[0]}`)) && JSON.stringify(B.BUILTINS.video) === before, sub.ok ? sub.order : sub.errors);
}

// ── I. the inputs against the approved shape; samples; presets; the estimate ─────────────────────────────────────────
{
  const WF = join(FIX, "workflows");
  // SD1: Video · Seedance 2.5 is new (no approved mockup shape — its inputs are pinned by builtinLimitProblems and V2 below)
  const approved: Partial<Record<BuiltinSlug, WorkflowDefinition>> = {
    video: JSON.parse(readFileSync(join(WF, "core", "video.def.json"), "utf8")),
    image: JSON.parse(readFileSync(join(WF, "presets", "image.def.json"), "utf8")),
    upscale: JSON.parse(readFileSync(join(WF, "presets", "upscale.def.json"), "utf8")),
    carousel: JSON.parse(readFileSync(join(WF, "presets", "carousel.def.json"), "utf8")),
  };
  /** the differences made on purpose (nb/NOTES.md, rb2/NOTES.md) */
  const KNOWN: Record<string, (string | number)[]> = {
    // today's bars' defaults, not the mockups' (Fable, 2026-10-07: an empty Run sheet behaves like an untouched bar)
    "video.resolution": ["default"],
    "video.describe": ["default", "note"],
    // V1 (2026-10-14): one Gemini call
    "video.analyze": ["note"],
    "upscale.resolution": ["default"],
    // SC1 (2026-11-29): the note names the three scene styles (angle · spot · prop)
    "carousel.plan": ["default", "note"],
    "image.megapixels": ["default", "note"],
    "image.prompt": ["maxLength"],
    // EX1 (2026-10-25): a slot is a position — the picture per slot, any of hers
    "image.refAssets": ["note"],
    // EX2 (2026-10-25): the same for Video — the picture per slot (any of hers) and her extras on the entry; the props share
    // the 6 with them
    "video.characters": ["note"],
    "video.props": ["note"],
    "upscale.source": ["required", "note"],
  };
  /** RB2: the raw Upscale takes a finished video as its FILE + its character — no row id */
  const REMOVED = new Set(["upscale.sourceId"]);
  const ADDED = new Set(["upscale.characterId",
    // V1: the one-call Video's instructions + body inputs (Daniel's saved "Wan 3.0 · one call")
    ...["instructions", "sizes", "bust", "waist", "hips", "butt", "fitLine", "naturalButt", "clingyFabric", "skinLine", "handsLine"].map((k) => `video.${k}`),
    // EX1: her extras by id
    "image.extraAssets",
    // CB4: the Carousel's grids (0–3) and her bust extra
    "carousel.grid", "carousel.bust",
    // CB5b: the account's Carousel templates
    "carousel.templates",
    // CM1 (2026-12-12): the Carousel's models, each optional (lib/carousel/makers.ts) — absent = today's requests
    ...["reader", "readerName", "maker", "makerSpec", "makerName", "size", "gridMaker", "gridMakerSpec", "gridMakerName", "gridSize"].map((k) => `carousel.${k}`),
    // CT1 (2026-12-18): each position's own model (optional; absent = every slide on `maker`)
    "carousel.slideModels"]);
  for (const slug of T.BUILTIN_SLUGS) {
    const ok = approved[slug];
    if (!ok) continue;
    const mine = B.BUILTINS[slug].inputs;
    const diffs: string[] = [];
    for (const want of ok.inputs) {
      const got = mine.find((i) => i.key === want.key);
      if (!got) {
        if (!REMOVED.has(`${slug}.${want.key}`)) diffs.push(`${want.key}: missing`);
        continue;
      }
      for (const k of new Set([...Object.keys(want), ...Object.keys(got)])) {
        if ((KNOWN[`${slug}.${want.key}`] ?? []).includes(k)) continue;
        if (!same((want as Obj)[k], (got as Obj)[k])) diffs.push(`${want.key}.${k}: ${JSON.stringify((want as Obj)[k])} → ${JSON.stringify((got as Obj)[k])}`);
      }
    }
    const added = mine.filter((i) => !ok.inputs.some((w) => w.key === i.key)).map((i) => i.key);
    check(`I ${slug}: the approved inputs, keys / types / widgets / labels / defaults / limits as approved (the named differences aside)`,
      diffs.length === 0 && added.every((k) => ADDED.has(`${slug}.${k}`)), { diffs, added });
  }
  // version 2's inputs, key for key (the Run sheet and presetValuesFor read them): only the words that said Prompt enhance
  const V2: Record<BuiltinSlug, string[]> = {
    video: ["clip", "characters", "backgroundId", "props", "notes", "extra", "instructions", "sizes", "bust", "waist", "hips", "butt", "fitLine", "naturalButt", "clingyFabric", "skinLine", "handsLine",
      "describe", "analyze", "resolution", "duration", "ratio", "audio", "seed", "promptOverride"],
    // EX1: + extraAssets (her extras) after refAssets
    image: ["photo", "characterId", "refAssets", "extraAssets", "outfitId", "extras", "task", "prompt", "steps", "batch", "seed", "lutStrength", "megapixels"],
    upscale: ["source", "characterId", "resolution"],
    // CM1: + the models (reader · the slides' maker and size · the grid's)
    // CT1: + slideModels after size
    carousel: ["photo", "characterId", "faceAssetId", "plan", "grid", "bust", "templates", "reader", "readerName", "maker", "makerSpec", "makerName", "size", "slideModels", "gridMaker", "gridMakerSpec", "gridMakerName", "gridSize"],
    seedance: ["clip", "characters", "voice", "voiceMode", "notes", "extra", "language", "resolution", "duration", "ratio", "promptOverride"],
    // AR2: the Image built-in's keys (no Qwen settings) + the model and its settings
    "image-edit": ["photo", "characterId", "refAssets", "extraAssets", "outfitId", "extras", "task", "prompt", "model", "settings"],
  };
  check("I the input keys = version 2's + V1's eleven after extra, in order (the Run sheet, the presets, presetValuesFor); EX1: + extraAssets", T.BUILTIN_SLUGS.every((slug) => same(B.BUILTINS[slug].inputs.map((i) => i.key), V2[slug])));
  const inp = (slug: BuiltinSlug, key: string) => B.BUILTINS[slug].inputs.find((i) => i.key === key)!;
  check("I the words: \"Analyze the clip with Gemini\" (one Gemini call · ≈ $0.01 · your key — PK1), the notes \"read by Gemini\", the Image notes \"the prompt is written from it + the pictures\", \"a hand-written prompt skips the writer\" — the widgets and defaults as version 2's",
    inp("video", "analyze").label === "Analyze the clip with Gemini" && inp("video", "analyze").note === "one Gemini call · ≈ $0.01 · your key" && inp("video", "analyze").widget === "enhance" &&
    inp("video", "analyze").default === true && inp("video", "notes").label === "Notes · read by Gemini" &&
    inp("image", "task").note === "what to change; the prompt is written from it + the pictures" && inp("image", "prompt").note === "a hand-written prompt skips the writer");
  check("I image megapixels: no default (a value would land in params.swap — the bar never sends one); the note names 1.4 MP",
    !("default" in inp("image", "megapixels")) && /1\.4 MP/.test(inp("image", "megapixels").note ?? ""));
  const { toUpscaleResolution } = await import("@/lib/upscaleView");
  const { DEFAULT_PLAN } = await import("@/lib/carousel/types");
  check("I today's bars' defaults: Video 480p (wanSettings' fallback), describe off with the note, Upscale = the bar's (toUpscaleResolution, lib/upscaleView), Carousel = DEFAULT_PLAN",
    inp("video", "resolution").default === "480p" && inp("video", "resolution").default === wanSettings({}, 0).resolution &&
    inp("video", "describe").default === false && /prefills the character's saved setting/.test(inp("video", "describe").note ?? "") &&
    inp("upscale", "resolution").default === toUpscaleResolution(undefined) && inp("upscale", "resolution").default === "720p" &&
    same(inp("carousel", "plan").default, DEFAULT_PLAN));
  check("I upscale: the clip is required (a finished video by its file); no sourceId; an optional characterId",
    inp("upscale", "source").required === true && !B.BUILTINS.upscale.inputs.some((i) => i.key === "sourceId") &&
    inp("upscale", "characterId").type === "character" && inp("upscale", "characterId").required === false);

  const U = "11111111-1111-4111-8111-111111111111";
  const C = "22222222-2222-4222-8222-222222222222";
  const own = (p: string) => `https://storage.realstagram.ai/uploads/${U}/${p}`;
  const SAMPLES: Record<BuiltinSlug, Obj> = {
    video: { clip: own("clip.mp4"), characters: [{ characterId: C, outfitId: null }], notes: "she waves", resolution: "480p", duration: 5, analyze: false },
    image: { photo: own("photo.jpg"), characterId: C, task: "keep the beach", steps: 40, batch: 2, seed: 7 },
    upscale: { source: own("clip.mp4"), characterId: C, resolution: "720p" },
    carousel: { photo: own("photo.jpg"), characterId: C, plan: { styles: ["big", "pro"], perStyle: 3 } },
    seedance: { clip: own("reel.mp4"), characters: [{ characterId: C, outfitId: null }], voice: own("voice.mp3"), resolution: "720p", duration: 11 },
    "image-edit": { photo: own("photo.jpg"), characterId: C, refAssets: { face: null }, task: "keep the beach", model: "openai/gpt-image-2-developer/edit", settings: { size: "1024x1536", quality: "high" } },
  };
  for (const slug of T.BUILTIN_SLUGS) {
    const v = validateDefinition(B.BUILTINS[slug], registry, { sampleInputs: SAMPLES[slug] });
    check(`I ${slug}: the sample check (rule 12) passes on realistic values`, v.ok, v.ok ? "" : v.errors);
    const pv = presetValuesFor(B.BUILTINS[slug], SAMPLES[slug], { mode: "run" });
    check(`I ${slug}: presetValuesFor (run mode) takes the sample, the defaults filled`, pv.ok && B.BUILTINS[slug].inputs.every((i) => i.default === undefined || (pv.ok && i.key in pv.values)), pv.ok ? "" : pv.errors);
  }
  const required: Record<BuiltinSlug, string[]> = { video: ["clip", "characters"], image: ["photo", "characterId"], upscale: ["source"], carousel: ["photo", "characterId"], seedance: ["clip", "characters"], "image-edit": ["photo", "characterId"] };
  for (const slug of T.BUILTIN_SLUGS) {
    const pv = presetValuesFor(B.BUILTINS[slug], {}, { mode: "run" });
    const errs = pv.ok ? [] : pv.errors.map((e) => e.path);
    check(`I ${slug}: a run without values asks for exactly ${required[slug].join(", ")}`, same(errs, required[slug].map((k) => `values.${k}`)), errs);
  }
  const by = (e: Any, k: string) => e.steps.find((s: Any) => s.key === k);
  const SCRIPT_KEYS: Record<BuiltinSlug, string[]> = {
    video: ["whoMessage", "checkWho", "merge", "prompt", "settings"], image: ["message", "final"], upscale: [], carousel: ["reading", "plan", "gridReading", "gridPlan"],
    seedance: ["plan", "transcriptAgree", "transcriptPick", "briefMessage", "briefCheck", "writeMessage", "patches", "check", "settings"],
    "image-edit": ["message", "final"],
  };
  const on = estimateRun(B.BUILTINS.video, { ...SAMPLES.video, analyze: true }, [], registry);
  const off = estimateRun(B.BUILTINS.video, SAMPLES.video, [], registry);
  // V1: ONE Gemini call — on the user's key (PK1, 2026-10-30) when the analysis is on, skipped when off; no body-size step
  check("I video estimate: the one Gemini call on the user's key (PK1) when the analysis is on; skipped when off; no body-size step; the video on the key; measure / who / the scripts free",
    by(on, "analysis").usd > 0 && by(on, "analysis").paidBy === "key" && / · your key$/.test(by(on, "analysis").text) && !by(on, "bodies") &&
    by(off, "analysis").usd === 0 &&
    by(off, "video").paidBy === "key" && by(off, "video").usd > 0 &&
    ["measure", "who", ...SCRIPT_KEYS.video].every((k) => by(on, k).usd === 0 && by(on, k).paidBy === "none") &&
    on.steps.filter((x: Any) => x.kind === "llm" && x.paidBy === "key" && x.usd > 0).length === 1 && !on.steps.some((x: Any) => x.paidBy === "app") &&
    Math.abs(on.usd - (off.usd + by(on, "analysis").usd)) < 2e-6, { on: on.steps, off: off.steps, usd: [on.usd, off.usd] });
  const { estWanUsd, estSwapUsd } = await import("@/lib/pricing");
  const auto = estimateRun(B.BUILTINS.video, { ...SAMPLES.video, duration: "auto", resolution: "720p" }, [], registry);
  check("I video estimate: the model step priced on the input's resolution × 14 s (the budget's stand-ins)",
    by(auto, "video").usd === Math.round(estWanUsd(14, "720p") * 1e6) / 1e6 && by(auto, "video").paidBy === "key", by(auto, "video"));
  const img = estimateRun(B.BUILTINS.image, SAMPLES.image, [], registry);
  const imgHand = estimateRun(B.BUILTINS.image, { ...SAMPLES.image, prompt: "a finished prompt" }, [], registry);
  check("I image estimate: the writer on the user's key (PK1) + the GPU; the scripts free; a hand-written prompt still estimates the writer (PINNED: its `when` reads a step, unknown before the run)",
    by(img, "write").usd > 0 && by(img, "write").paidBy === "key" && by(img, "swap").usd === Math.round(estSwapUsd(40, 2) * 1e6) / 1e6 &&
    SCRIPT_KEYS.image.every((k) => by(img, k).usd === 0) && by(imgHand, "write").usd === by(img, "write").usd &&
    Math.abs(img.usd - (by(img, "write").usd + by(img, "swap").usd)) < 2e-6, { img: img.steps, hand: imgHand.steps });
  const ups = estimateRun(B.BUILTINS.upscale, SAMPLES.upscale, [], registry);
  check("I upscale estimate: the clip budgeted at its longest (60 s) × the catalog's price, on the key, estimated",
    by(ups, "upscale").usd === Math.round(60 * 0.00344333 * 1e6) / 1e6 && by(ups, "upscale").paidBy === "key" && ups.estimated, by(ups, "upscale"));
  const car = estimateRun(B.BUILTINS.carousel, SAMPLES.carousel, [], registry);
  const planSlidesN = slideCount(readPlan(SAMPLES.carousel.plan) ?? { styles: ["now", "big", "moment", "pro"], perStyle: 2 });
  check(`I carousel estimate: the reading on the user's key (PK1) + the edits on the key × the plan's ${planSlidesN} slides (expect: $inputs.plan); the scripts free`,
    by(car, "read").usd > 0 && by(car, "read").paidBy === "key" && Math.abs(by(car, "edit").usd - 0.028 * planSlidesN) < 1e-9 && by(car, "edit").paidBy === "key" &&
    SCRIPT_KEYS.carousel.every((k) => by(car, k).usd === 0), car.steps);
  // CB4: the grid's branch — skipped without a grid ($0, its `when`); with 2: its reading on the key + 2 × the 4K row ($0.056);
  // Grid alone (a plan with no style): the slides' branch skipped
  const GRID_KEYS = ["gridRefs", "gridReading", "gridRead", "gridPlan", "grid", "split"];
  const skippedAll = (e: Any, keys: string[]) => keys.every((k) => by(e, k).usd === 0 && /^skipped/.test(by(e, k).text));
  const g2 = estimateRun(B.BUILTINS.carousel, { ...SAMPLES.carousel, grid: 2 }, [], registry);
  const g0 = estimateRun(B.BUILTINS.carousel, { ...SAMPLES.carousel, plan: { styles: [], perStyle: 2 }, grid: 1 }, [], registry);
  check("I carousel estimate (CB4): no grid → the grid's six steps skipped, $0; grid 2 → its reading on the key + 2 × $0.056 (4k) on the key, split free; the slides as before",
    skippedAll(car, GRID_KEYS) &&
    by(g2, "gridRead").usd > 0 && by(g2, "gridRead").paidBy === "key" && Math.abs(by(g2, "grid").usd - 2 * 0.056) < 1e-9 && by(g2, "grid").paidBy === "key" && by(g2, "split").usd === 0 &&
    Math.abs(by(g2, "edit").usd - by(car, "edit").usd) < 1e-9, { car: car.steps.filter((s: Any) => GRID_KEYS.includes(s.key)), g2: g2.steps });
  check("I carousel estimate (CB4): Grid alone (a plan with no style) → the slides' reading and edits skipped ($0); one grid priced",
    skippedAll(g0, ["reading", "read", "plan", "edit"]) && Math.abs(by(g0, "grid").usd - 0.056) < 1e-9, g0.steps);
}

// ── SD1: the Seedance estimate ──
{
  const { registry: reg } = await import("@/lib/workflows/nodes/index");
  const { estimateRun: est } = await import("@/lib/workflows/estimate");
  const e = est(B.BUILTINS.seedance, { clip: "https://storage.realstagram.ai/uploads/x/reel.mp4", characters: [{ characterId: "c" }], resolution: "720p" }, [], reg);
  const s = (k: string) => e.steps.find((x: Any) => x.key === k) as Any;
  const llm = B.BUILTINS.seedance.steps.filter((x) => x.kind === "llm").map((x) => x.key);
  // MU2 (2026-12-11): the 720p rate is the snapshot's (the daily sync moves it; was pinned at $0.300456)
  const sdRate720 = (await import("@/lib/models/catalog")).getCatalogEntry("bytedance/seedance-2.5/reference-to-video")!.price.rows.find((r) => r.label === "720p · without reference video")!.usd;
  check("I seedance estimate: every Gemini call on the user's key (PK1, named), Seedance on the key at 720p × the 30 s stand-in (the sheet re-prices by the reel's seconds), the scripts free",
    llm.every((k) => s(k).paidBy === "key" && s(k).usd > 0) && s("video").paidBy === "key" && Math.abs(s("video").usd - sdRate720 * 30) < 1e-6 &&
    ["measure", "who", "plan", "transcriptAgree", "transcriptPick", "briefMessage", "briefCheck", "writeMessage", "patches", "check", "settings"].every((k) => s(k).usd === 0),
    e.steps.map((x: Any) => [x.key, x.usd, x.paidBy, x.text]));
}

// ── AR2 (2026-10-24): Image · Edit — the scripts, the sheet per model, the estimate ──
{
  const { EDIT_MODELS, EDIT_MODEL_FACTS } = await import("@/lib/imageEdit/models");
  const { EDIT_CROSS, EDIT_FIRST, EDIT_LINES, EDIT_NAMING, EDIT_SHEET, editPictureName } = await import("@/lib/imageEdit/sheet");
  const { registry: reg } = await import("@/lib/workflows/nodes/index");
  const { estimateRun: est } = await import("@/lib/workflows/estimate");
  const u = (n: string) => `https://storage.realstagram.ai/uploads/u/${n}.jpg`;
  const texts = { models: EDIT_MODEL_FACTS, sheet: EDIT_SHEET, first: EDIT_FIRST, lines: EDIT_LINES, naming: EDIT_NAMING, cross: EDIT_CROSS };
  // EX1: AR1's solo / full sheets are her extras now — they come in `herExtras` with their labels, after the clothing
  const herSheets = [{ url: u("solo"), label: "Solo sheet" }, { url: u("full"), label: "Full sheet" }];
  const all = { photo: u("photo"), face: u("face"), body: u("body"), expressions: u("expr"), outfit: u("outfit"), herExtras: herSheets, extras: [u("x1"), u("x2")], task: "keep her smile", ...texts };
  const NANO = "google/nano-banana-2/edit-developer";
  const GROK = "xai/grok-imagine-image-2.0/edit";
  const GPT = "openai/gpt-image-2-developer/edit";
  const msg = (inputs: Obj) => sx("image-edit/message", inputs);
  // the full set on Nano Banana 2: nine pictures in the fixed order, under `images`, named in words
  const n = msg({ ...all, model: NANO });
  const nineRoles = ["photo", "face", "body", "expressions", "clothing", "extra", "extra", "extra", "extra"];
  check("AR2 / EX1 message · Nano Banana 2: the photo, face, body, expressions, clothing, her extras (her solo / full sheets), the extras — under `images` (image_urls null), 9 pictures",
    same(n.roles, nineRoles) && same(n.images, [u("photo"), u("face"), u("body"), u("expr"), u("outfit"), u("solo"), u("full"), u("x1"), u("x2")]) && n.image_urls === null && n.count === 9 && n.needWriter === true, n);
  check("AR2 message · Nano Banana 2: each picture after its name in words (\"The first picture\" …), then the order and the notes",
    n.parts[0].text === "The first picture" && n.parts[1].file === u("photo") && n.parts[1].kind === "image" && !("image" in n.parts[1]) && n.parts[16].text === "The ninth picture" &&
    n.parts[18].text === "Pictures, in order: the first picture, the second picture, the third picture, the fourth picture, the fifth picture, the sixth picture, the seventh picture, the eighth picture, the ninth picture.\n\nkeep her smile", n.parts);
  const sheetN = String(n.system);
  check("AR2 / EX1 message · Nano Banana 2: the sheet = EDIT_SHEET filled — the model named, one line per picture (its role's line; her extras with their labels), the photo's name, the person pictures (the three slots) in the first rule, the words rule; no <imageN>, no blank left",
    sheetN.startsWith("You write the prompt for Nano Banana 2, an image-editing model.") && sheetN.includes("- The first picture: the PHOTO to edit.") && sheetN.includes("- The fifth picture: the CLOTHING she wears.") &&
    sheetN.includes('- The seventh picture: an EXTRA reference, "Full sheet" — used for what it shows (the notes say what).') && sheetN.includes("- The ninth picture: an EXTRA reference, used for what it shows") &&
    sheetN.includes("replace the person in the first picture with the incoming person shown in the second picture, the third picture and the fourth picture.") &&
    sheetN.includes(`Name the pictures only as ${EDIT_NAMING.rule.ordinal}.`) && !/<image\d/.test(sheetN) && !/\{[a-z]+\}/.test(sheetN), sheetN);
  // EX1: kind ≠ slot — the suffix on the slot's own line (her full sheet in the Face slot, her face picture in the Body slot)
  const crossed = msg({ ...all, model: NANO, kinds: { face: { kind: "extra", label: "Full sheet" }, body: { kind: "face" } }, herExtras: [], extras: [] });
  check('EX1 message · Nano Banana 2: a slot holding another kind of hers gets the suffix on its line — "her FACE … — here her "Full sheet"; use the face on it." · "her BODY … — here her face picture; use the body on it."',
    String(crossed.system).includes('- The second picture: her FACE, the incoming person\'s face and hair. — here her "Full sheet"; use the face on it.') &&
    String(crossed.system).includes("- The third picture: her BODY, the incoming person's body shape and skin. — here her face picture; use the body on it.") &&
    !String(crossed.system).includes("use the expressions on it"), crossed.system);
  // Grok: its schema's citations, 0-based; 5 pictures at most
  const g = msg({ ...all, model: GROK, herExtras: [], outfit: null, extras: [u("x1")], expressions: null });
  check("AR2 message · Grok Imagine Image 2.0: under `image_urls` (images null), named <IMAGE_0>… in the parts and the sheet",
    same(g.image_urls, [u("photo"), u("face"), u("body"), u("x1")]) && g.images === null && g.parts[0].text === "<IMAGE_0>" && g.parts[6].text === "<IMAGE_3>" &&
    String(g.system).includes("- <IMAGE_0>: the PHOTO to edit.") && String(g.system).includes("shown in <IMAGE_1> and <IMAGE_2>.") && String(g.system).includes(`Name the pictures only as ${EDIT_NAMING.rule.grok}.`), g);
  const gOver = msg({ ...all, model: GROK });
  check("AR2 message · Grok: 9 pictures → refused in words before the writer (5 in all, the photo included)", gOver.error === "Grok Imagine Image 2.0 takes 5 pictures in all, the photo included: leave 4 out.", gOver);
  // every role a choice — the face too (refAssets.face null), the person rule without a picture of her
  const noFace = msg({ ...all, model: GPT, refAssets: { face: null, body: null, expressions: null }, herExtras: [], outfit: null, extras: [] });
  check("AR2 message · GPT Image 2: the face left out (refAssets.face null) does not go; only the photo → the notes rule (no picture of her)",
    same(noFace.roles, ["photo"]) && same(noFace.images, [u("photo")]) && String(noFace.system).includes(EDIT_FIRST.notes.replace("{photo}", "the first picture")), noFace);
  const typed = msg({ ...all, model: GPT, override: "  my own prompt " });
  check("AR2 message: a hand-written prompt skips the writer (needWriter false, parts / system null) — the pictures still listed",
    typed.needWriter === false && typed.parts === null && typed.system === null && typed.count === 9 && Array.isArray(typed.images), typed);
  check("AR2 message: an unknown model / no photo → refused in words",
    /^No image model "nope" here/.test(String(msg({ ...all, model: "nope" }).error)) && msg({ ...all, photo: null, model: NANO }).error === "Pick a photo first: it is the picture the model edits.");
  check("AR2 editPictureName (sheet.ts) = the script's naming", editPictureName("ordinal", 0) === "the first picture" && editPictureName("ordinal", 13) === "the fourteenth picture" && editPictureName("grok", 4) === "<IMAGE_4>");
  // final
  const fin = (inputs: Obj) => sx("image-edit/final", { models: EDIT_MODEL_FACTS, ...inputs });
  check("AR2 final: the typed prompt as it is; else the writer's answer trimmed; nothing glued around it",
    fin({ override: "  typed  ", reply: "x", model: NANO }).prompt === "  typed  " && fin({ reply: "\n  the answer.  \n", model: NANO }).prompt === "the answer.");
  check("AR2 final: no answer → refused; Grok's 8000 characters → refused in words",
    fin({ reply: "  ", model: NANO }).error === "The writer gave no prompt." &&
    fin({ override: "x".repeat(8001), model: GROK }).error === "Grok Imagine Image 2.0 takes a prompt of at most 8000 characters; this one has 8001." &&
    typeof fin({ override: "x".repeat(8001), model: GPT }).prompt === "string");
  // the estimate: the writer on the user's key (PK1), the edit on the key at the model's chosen tier
  const e = (model: string, settings: Obj) => est(B.BUILTINS["image-edit"], { photo: u("photo"), characterId: "c", model, settings }, [], reg);
  const st = (x: Any, k: string) => x.steps.find((y: Any) => y.key === k) as Any;
  const nano2k = e(NANO, { resolution: "2k" });
  const grokLow = e(GROK, { quality: "low", resolution: "1k" });
  const gpt = e(GPT, { size: "1024x1024", quality: "medium" });
  check("AR2 estimate: the writer on the user's key (PK1 — Gemini 3.8 Flash), the edit on the key at the chosen tier — Nano Banana 2 2K $0.042, Grok low 1K $0.05, GPT Image 2 medium 1024² ≈ $0.02884; the scripts free",
    st(nano2k, "write").paidBy === "key" && st(nano2k, "write").usd > 0 && st(nano2k, "edit").paidBy === "key" && st(nano2k, "edit").usd === 0.042 &&
    st(grokLow, "edit").usd === 0.05 && st(gpt, "edit").usd === 0.02884 && ["who", "message", "final"].every((k) => st(gpt, k).usd === 0),
    [nano2k.steps, grokLow.steps, gpt.steps].map((x: Any) => x.map((y: Any) => [y.key, y.usd, y.paidBy, y.text])));
  check("AR2 the three models, in the switch's order, each a catalog id the definition's `model` input offers",
    same(EDIT_MODELS.map((m) => m.id), [NANO, GROK, GPT]) && same(B.BUILTINS["image-edit"].inputs.find((i) => i.key === "model")?.options, [NANO, GROK, GPT]));
}

console.log(`\n${pass}/${pass + fails.length} passed${fails.length ? ` — ${fails.length} FAILED:\n  ${fails.join("\n  ")}` : ""}`);
process.exit(fails.length ? 1 : 0);
