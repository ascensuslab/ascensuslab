// Workflows script golden (docs/WORKFLOWS_RAW.md "The contract" §script, S1 2026-10-07 — Daniel: "a node would also
// need to accept some sort of script"; "the agent can also change the script, so we have agency on the workflow") —
// offline, free: no provider, no LLM, no storage, no database. The sandbox runs here for real (node:vm).
//   A  the sandbox (src/lib/workflows/sandbox.ts): a pure function works; the language's tools work (JSON, Math, RegExp,
//      Map / Set, strings …); the visible globals are EXACTLY the contract's list; every other name — Date, timers,
//      fetch, require, process, console, globalThis, Function, eval, new Function, Promise, Reflect, Proxy,
//      WebAssembly, Buffer, Intl … — fails as a runtime error; code generation is off even through the context's own
//      constructors (the classic `({}).constructor.constructor("return process")` escape included); the host's
//      `process` is untouched after a script assigns / deletes; `Error.prepareStackTrace` is locked; `this` is
//      undefined; the inputs are a copy; a throw → runtime "Script: <message> (line N)"; async / a returned promise /
//      a promise made inside / import() → shape (and no unhandled rejection ever reaches the host); a non-object →
//      shape; undefined values dropped; a loop, a microtask loop, a catastrophic regex, a getter on a thrown value →
//      timeout within ≈ the limit, the process alive; the 5 s cap; a 20 MB result over a 1 MB cap → size, over the
//      16 MiB default → size; a syntax error → syntax + its line; a forged wrapper answer → shape; checkScript (not a
//      function, the line, empty, async, a generator, a loop while evaluating, a promise while evaluating);
//      500 runs < 2 s; never throws
//   B  readPorts: good declarations pass; each bad one is named (not an object, an unknown top key, not a list, a bad
//      key, __proto__, an unknown type, a duplicate, > 20, an input named code / ports, an output with optional, a long
//      label, a non-boolean optional, an unknown port field), several at once joined
//   C  the shape (scriptShapeFor = the node's `shape`): the declared inputs after code + ports (kind / accept / widget by
//      type, required unless optional), the declared outputs; a literal code with a syntax error → the problem at
//      `code` with the line; not a function / not text → at `code`; broken ports → at `ports`; `ports` a reference →
//      the base + a note; `code` a reference → the exact ports + a note; an undeclared key → the refusal words
//   D  the node through the REAL validator and registry: static (the open "*" lets anything through); resolveShapes:
//      the exact ports — a missing required input, a text wired into a number port, an unknown key, an undeclared
//      output downstream and in the outputs, a syntax error, broken ports, ports / code as references (notes), the
//      sample inputs
//   E  start: the outputs (exactly the declared keys, undefined → null, an own "constructor" key), an optional input
//      missing, a required one null → refused, undeclared fields not passed, a throw → 500, a syntax error / a
//      non-object → 422, the deadline gives the time limit, broken ports / no code → 400
//   F  the estimate (free, paidBy none, pure) and the node's contract (the nodes golden's C rules on the script node)
//   npm run workflows:script-golden        exit 0 = all passed; otherwise the failures, exit 1
import vm from "node:vm";

// throwaway settings, set before anything reads them (the registry pulls every node and its core — the nodes golden's)
delete process.env.CLOUDFLARE_R2_PUBLIC_URL;
process.env.R2_ENDPOINT = "https://golden-account.r2.cloudflarestorage.com";
process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "golden-access-key";
process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "golden-secret-key";
process.env.R2_BUCKET = "golden-bucket";
process.env.ATLAS_KEY_SECRET = "workflows-script-golden-throwaway-secret";
process.env.OPENROUTER_API_KEY = "golden-stub-not-a-key";
process.env.RUNPOD_API_KEY = "golden-stub-runpod-key";
process.env.RUNPOD_SWAP_ENDPOINT = "goldenendpoint";
process.env.ATLAS_WEBHOOK_BASE_URL = "https://www.realstagram.ai";
process.env.RUNPOD_WEBHOOK_TOKEN = "golden-hook-token";

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail: unknown = ""): void {
  const d = detail === "" ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)?.slice(0, 600)}`;
  if (ok) pass++;
  else fails.push(`${name}${d}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : d}`);
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// nothing may leave: every fetch is counted (a script cannot reach it — the host's is the only one)
let fetches = 0;
globalThis.fetch = (async () => {
  fetches++;
  throw new Error("no network in this golden");
}) as typeof fetch;
// a rejected promise the sandbox let through would land here (counted only — never read)
let unhandled = 0;
process.on("unhandledRejection", () => {
  unhandled++;
});

const S = await import("@/lib/workflows/sandbox");
const SN = await import("@/lib/workflows/nodes/script");
const { registry, getNode, scriptShapeFor, readPorts } = await import("@/lib/workflows/nodes/index");
const { ANY_FIELD, validateDefinition } = await import("@/lib/workflows/validate");
const T = await import("@/lib/workflows/types");
const { validateInputs } = await import("@/lib/models/validate");
type NodeCtx = import("@/lib/workflows/types").NodeCtx;

const run = (code: string, inputs: Obj = {}, more: Obj = {}): Any => S.runScript({ code, inputs, ...more });
const isKind = (r: Any, kind: string, re?: RegExp) => !!r && r.ok === false && r.kind === kind && typeof r.error === "string" && r.error.startsWith("Script: ") && (!re || re.test(r.error));
const timed = <X,>(f: () => X): [X, number] => {
  const t0 = performance.now();
  const x = f();
  return [x, performance.now() - t0];
};

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// A. the sandbox
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
{
  const r = run("(i) => ({ sum: i.a + i.b, text: i.s.toUpperCase() })", { a: 2, b: 3, s: "hi" });
  check("A a pure function: (i) => ({ sum, text }) → its outputs, the time taken", r.ok && same(r.outputs, { sum: 5, text: "HI" }) && typeof r.ms === "number" && r.ms >= 0, r);
  check("A function (inputs) { … } is taken too; a trailing ';' and a trailing // comment as well",
    run("function (i) { return { ok: true } }").ok && run("(i) => ({ a: 1 });").ok && run("(i) => ({ a: 1 }) // done").ok);

  const tools = run(`(i) => {
    const m = new Map([["a", 1]]); const s = new Set([1, 1, 2]);
    return {
      json: JSON.parse(JSON.stringify({ x: [1, 2] })).x.length, math: Math.max(3, 7) + Math.floor(2.7),
      re: "a1b22".replace(/\\d+/g, "#"), map: m.get("a"), set: s.size, str: "  Hi ".trim().toLowerCase().padStart(4, "-"),
      num: Number("4.5") + parseInt("10", 10) + parseFloat("0.5"), bool: Boolean(""), nan: isNaN(NaN) && !isFinite(Infinity),
      uri: decodeURIComponent(encodeURIComponent("a b/é")), sym: typeof Symbol("x"), arr: Array.from({ length: 3 }, (_, k) => k * 2),
      keys: Object.keys({ p: 1, q: 2 }), err: new TypeError("t") instanceof Error && new RangeError("r") instanceof Error,
      tpl: \`\${1 + 1}\`, spread: [...[1, 2], 3].length, destr: (({ a, ...rest }) => Object.keys(rest).length)({ a: 1, b: 2, c: 3 }),
      undef: typeof undefined, inf: Infinity > 1,
    };
  }`);
  check("A the language's tools work: JSON, Math, RegExp, Map / Set, string / number methods, Symbol, Array / Object, the URI functions, Error / TypeError / RangeError",
    tools.ok && same(tools.outputs, {
      json: 2, math: 9, re: "a#b#", map: 1, set: 2, str: "--hi", num: 15, bool: false, nan: true, uri: "a b/é", sym: "symbol",
      arr: [0, 2, 4], keys: ["p", "q"], err: true, tpl: "2", spread: 3, destr: 2, undef: "undefined", inf: true,
    }), tools);

  // the visible globals = exactly the contract's list (+ NaN / Infinity, values)
  const CONTRACT = ["JSON", "Math", "String", "Number", "Boolean", "Array", "Object", "RegExp", "Map", "Set", "Symbol", "parseInt", "parseFloat",
    "isNaN", "isFinite", "encodeURIComponent", "decodeURIComponent", "Error", "TypeError", "RangeError"];
  check("A SCRIPT_GLOBALS is the contract's list, in its order", same([...S.SCRIPT_GLOBALS], CONTRACT), S.SCRIPT_GLOBALS);
  const realm = vm.runInContext("Object.getOwnPropertyNames(globalThis)", vm.createContext()) as string[];
  const HOST = ["require", "process", "module", "exports", "global", "fetch", "Buffer", "console", "setTimeout", "setInterval", "setImmediate",
    "clearTimeout", "queueMicrotask", "structuredClone", "performance", "crypto", "navigator", "atob", "btoa", "URL", "TextEncoder", "TextDecoder",
    "AbortController", "Blob", "Request", "Response", "Headers", "WebSocket", "Temporal"];
  const names = [...new Set([...realm, ...HOST])].filter((n) => /^[A-Za-z_$][\w$]*$/.test(n));
  const seen = run(`(i) => ({ ${names.map((n) => `${JSON.stringify(n)}: typeof ${n}`).join(", ")} })`);
  const visible = seen.ok ? names.filter((n) => seen.outputs[n] !== "undefined").sort() : null;
  check(`A the visible globals are exactly the contract's ${CONTRACT.length} + NaN / Infinity (of ${names.length} names a context or the host has)`,
    !!visible && same(visible, [...CONTRACT, "NaN", "Infinity"].sort()), visible ?? seen);
  check("A … Date, Promise, Intl, Reflect, Proxy, WebAssembly, globalThis, Function, eval, console are among the hidden ones",
    seen.ok && ["Date", "Promise", "Intl", "Reflect", "Proxy", "WebAssembly", "globalThis", "Function", "eval", "console", "Atomics", "SharedArrayBuffer", "FinalizationRegistry", "WeakRef"].every((n) => seen.outputs[n] === "undefined"));

  const FORBIDDEN = [
    "new Date()", "Date.now()", "setTimeout(() => {}, 0)", "setInterval(() => {}, 1)", "setImmediate(() => {})", "queueMicrotask(() => {})",
    "fetch('https://example.com')", "require('fs')", "process.env", "console.log('x')", "globalThis.process", "Function('return 1')()",
    "eval('1')", "new Function('return 1')()", "Promise.resolve(1)", "Reflect.ownKeys({})", "new Proxy({}, {})", "WebAssembly.Module",
    "Buffer.from('x')", "Intl.DateTimeFormat().format()", "new SharedArrayBuffer(8)", "Atomics.wait", "structuredClone({})", "new WeakRef({})",
  ];
  const bad = FORBIDDEN.map((e) => [e, run(`(i) => { const x = ${e}; return { x: typeof x } }`)] as const).filter(([, r]) => !isKind(r, "runtime"));
  check(`A each of ${FORBIDDEN.length} host / clock / reflection uses (Date, timers, fetch, require, process, console, globalThis, Function, eval, new Function, Promise, Reflect, Proxy, WebAssembly, Buffer, Intl …) → a runtime error`,
    bad.length === 0, bad.map(([e, r]) => ({ e, r })));
  check("A … in the script's words: `require` is not a function, `process` cannot be read",
    isKind(run("(i) => require('fs')"), "runtime", /require is not a function/) && isKind(run("(i) => process.env"), "runtime", /Cannot read properties of undefined \(reading 'env'\)/));

  const GEN = [
    ["a function's constructor", "(function () {}).constructor('return 1')()"],
    ["an async function's constructor", "Object.getPrototypeOf(async function () {}).constructor('return 1')"],
    ["a generator's constructor", "Object.getPrototypeOf(function* () {}).constructor('yield 1')"],
    ["({}).constructor.constructor — the classic vm escape", "({}).constructor.constructor('return process')()"],
  ];
  const genBad = GEN.filter(([, e]) => !isKind(run(`(i) => ({ x: ${e} })`), "runtime", /Code generation from strings disallowed/));
  check("A code generation is off through the context's own constructors (a function's, an async function's, a generator's, ({}).constructor.constructor)", genBad.length === 0, genBad);

  const p0 = process;
  const exit0 = process.exit;
  const env0 = process.env.OPENROUTER_API_KEY;
  const tamper = run(`(i) => {
    try { process = 1 } catch (e) {} try { require = function () { return 1 } } catch (e) {} try { Date = function () { return 1 } } catch (e) {}
    try { Error = { prepareStackTrace: function (e, s) { return s } } } catch (e) {}
    try { delete Error.prepareStackTrace } catch (e) {}
    return { p: typeof process, r: typeof require, d: typeof Date, st: typeof new Error("x").stack, e: typeof Error };
  }`);
  check("A assigning / deleting a hidden global or `Error` changes nothing inside (still hidden; the stack is still text)",
    tamper.ok && same(tamper.outputs, { p: "undefined", r: "undefined", d: "undefined", st: "string", e: "function" }), tamper);
  check("A … and the host's process is untouched (same object, exit, env)", globalThis.process === p0 && process.exit === exit0 && process.env.OPENROUTER_API_KEY === env0);
  check("A Error.prepareStackTrace is locked: setting it is a runtime error (the script never gets call sites)",
    isKind(run("(i) => { Error.prepareStackTrace = (e, s) => s; return {} }"), "runtime", /read only|Cannot assign/));
  check("A `this` is undefined (strict) — in a function and in an arrow",
    same(run("(function () { return { t: typeof this } })").outputs, { t: "undefined" }) && same(run("(i) => ({ t: typeof this })").outputs, { t: "undefined" }));

  const inp = { list: [1, 2], o: { a: 1 } };
  const before = JSON.stringify(inp);
  const mut = run("(i) => { i.list.push(3); i.o.a = 2; i.added = true; return { n: i.list.length } }", inp);
  check("A the inputs are a copy: the script mutates its own, the caller's stay as they were", mut.ok && mut.outputs.n === 3 && JSON.stringify(inp) === before, { mut, inp });

  const boom = run('(i) => {\n  const a = 1;\n  throw new Error("boom");\n}');
  check("A a throw → runtime, `Script: <message> (line N)`", isKind(boom, "runtime") && boom.error === "Script: boom (line 3)", boom);
  const deref = run("(i) => {\n\n  return i.nope.deeper;\n}");
  check("A … a TypeError in the script: its message and line", isKind(deref, "runtime") && deref.error === "Script: Cannot read properties of undefined (reading 'deeper') (line 3)", deref);
  const jp = run('(i) => {\n  return JSON.parse("{");\n}');
  check("A … thrown by a built-in the script called (JSON.parse): the script's line", isKind(jp, "runtime", /\(line 2\)$/), jp);
  const str = run('(i) => { throw "plain words" }');
  check("A … a thrown string: the words, no line", isKind(str, "runtime") && str.error === "Script: plain words", str);
  const first = run("(i) => i.a.b");
  check("A … line 1 of a one-line script is line 1", isKind(first, "runtime", /\(line 1\)$/), first);

  check("A async (i) => ({}) → shape (synchronous)", isKind(run("async (i) => ({})"), "shape", /must be synchronous — an async function/));
  check("A a returned thenable → shape", isKind(run("(i) => ({ then: () => 1 })"), "shape", /must be synchronous — it returned a promise/));
  check("A a promise made inside (an async helper left running) → shape",
    isKind(run('(i) => { (async () => { throw new Error("late") })(); return { a: 1 } }'), "shape", /made a promise/));
  check("A import() → shape (and it loads nothing: no loader is given)", isKind(run('(i) => { import("node:fs"); return {} }'), "shape", /made a promise/));
  check("A a hostile rejection (a getter that never returns on the reason) → shape, quickly — the host never reads it",
    (() => {
      const [r, ms] = timed(() => run("(i) => { (async () => { throw { get message() { while (true) {} } } })(); return {} }", {}, { timeoutMs: 300 }));
      return isKind(r, "shape", /made a promise/) && ms < 1_000;
    })());
  check("A Array.fromAsync is gone (a promise source the list does not name)", same(run("(i) => ({ f: typeof Array.fromAsync })").outputs, { f: "undefined" }));

  const NON = ["(i) => [1, 2]", '(i) => "text"', "(i) => null", "(i) => undefined", "(i) => 42", "(i) => { sum: 1 }"];
  const nonBad = NON.filter((c) => !isKind(run(c), "shape", /must return an object/));
  check("A an array / a string / null / undefined / a number / a block by mistake → shape (an object)", nonBad.length === 0, nonBad);
  const und = run("(i) => ({ a: undefined, b: 1 })");
  check("A an undefined value is dropped (JSON) — the node then gives null", und.ok && same(und.outputs, { b: 1 }), und);
  check("A a result JSON cannot hold (a cycle, a BigInt) → shape",
    isKind(run("(i) => { const o = {}; o.o = o; return o }"), "shape", /cannot be written as JSON/) && isKind(run("(i) => ({ n: 10n })"), "shape", /cannot be written as JSON/));

  const [loop, loopMs] = timed(() => run("(i) => { while (true) {} }", {}, { timeoutMs: 300 }));
  check("A while (true) {} → timeout within ≈ the limit (300 ms)", isKind(loop, "timeout", /300 ms/) && loopMs >= 290 && loopMs < 1_500, { loop, loopMs });
  check("A … and the process is alive: the next run works", run("(i) => ({ ok: 1 })").ok);
  const [micro, microMs] = timed(() => run("(i) => { (async () => { await 0; while (true) {} })(); return {} }", {}, { timeoutMs: 300 }));
  check("A a loop in a microtask runs inside the same window → timeout", isKind(micro, "timeout") && microMs < 1_500, { micro, microMs });
  const [rx, rxMs] = timed(() => run('(i) => ({ t: /(a+)+$/.test("a".repeat(40) + "b") })', {}, { timeoutMs: 300 }));
  check("A a catastrophic regex → timeout", isKind(rx, "timeout") && rxMs < 1_500, { rx, rxMs });
  const [gt, gtMs] = timed(() => run("(i) => { throw { get message() { while (true) {} } } }", {}, { timeoutMs: 300 }));
  check("A a getter on a thrown value is read INSIDE → timeout, never a hang", isKind(gt, "timeout") && gtMs < 1_500, { gt, gtMs });
  const [cap, capMs] = timed(() => run("(i) => { while (true) {} }", {}, { timeoutMs: 60_000 }));
  check("A a caller cannot raise the limit past 5 s (60 s asked → stopped at 5 s)", S.SCRIPT_LIMITS.timeoutMs === 5_000 && isKind(cap, "timeout", /5 s/) && capMs < 6_500, { cap, capMs });

  const big = run('(i) => ({ big: "x".repeat(20 * 1024 * 1024) })', {}, { maxResultBytes: 1024 * 1024 });
  check("A a 20 MB result with a 1 MB cap → size, in MB", isKind(big, "size", /20\.0 MB — at most 1\.0 MB/), big);
  const big2 = run('(i) => ({ big: "é".repeat(9 * 1024 * 1024) })');
  check("A the default cap is 16 MiB, in UTF-8 bytes (9 Mi 'é' = 18 MB → size)", S.SCRIPT_LIMITS.maxResultBytes === 16 * 1024 * 1024 && isKind(big2, "size", /at most 16\.0 MB/), big2);

  const syn = run("(i) => {\n  const a = 1\n  a b\n}");
  check("A a syntax error → syntax, its words and line", isKind(syn, "syntax") && syn.error === "Script: Unexpected identifier 'b' (line 3)", syn);
  const open = run("(i) => ({\n  a: 1,\n");
  check("A … an unclosed bracket: the code's last line", isKind(open, "syntax", /\(line 2\)$/), open);
  check("A not a function → shape", isKind(run("1 + 1"), "shape", /not a function/));
  check("A a generator → shape", isKind(run("function* (i) { yield 1 }"), "shape", /generator/));
  check("A a forged answer (code that closes the wrapper early) → shape, never taken as a result",
    isKind(run('0); return "R[1]"; (0'), "shape", /one function expression/) && isKind(run('0); return "R{\\"x\\":1}"; (0'), "shape", /one function expression/));

  const c1 = S.checkScript("1 + 1");
  check("A checkScript: \"1 + 1\" → not a function", !c1.ok && /not a function/.test(c1.error), c1);
  const c2 = S.checkScript("(i) => {\n\n  x y\n}");
  check("A checkScript: a syntax error → its words + the line", !c2.ok && c2.error === "Unexpected identifier 'y'" && c2.line === 3, c2);
  check("A checkScript: a good function → ok; empty / async / a generator → refused in words",
    S.checkScript("(i) => ({ a: i.x })").ok && /empty/.test((S.checkScript("  ") as Any).error) && /async/.test((S.checkScript("async (i) => ({})") as Any).error) &&
    /generator/.test((S.checkScript("function* (i) {}") as Any).error));
  const [c3, c3Ms] = timed(() => S.checkScript("(() => { while (true) {} })()"));
  check("A checkScript never calls the function, and an expression that loops while evaluated is stopped (250 ms)", !c3.ok && /took longer than 250 ms/.test((c3 as Any).error) && c3Ms < 1_000, { c3, c3Ms });
  check("A checkScript: an expression that makes a promise → refused", /made a promise/.test((S.checkScript("((async () => 1)(), (i) => ({}))") as Any).error));
  check("A checkScript: a forged answer → refused", !S.checkScript('0); return "F"; (0').ok);

  const [, many] = timed(() => {
    for (let k = 0; k < 500; k++) run("(i) => ({ n: i.n * 2 })", { n: k });
  });
  check(`A 500 runs (a fresh context each) in < 2 s (${Math.round(many)} ms)`, many < 2_000, many);

  let threw = false;
  let odd: Any[] = [];
  try {
    odd = [S.runScript({ code: 5 as Any, inputs: {} }), S.runScript({ code: "(i) => ({})", inputs: { n: BigInt(10) } as Any }), S.runScript({ code: "(i) => ({})", inputs: null as Any }), S.checkScript(null as Any)];
  } catch {
    threw = true;
  }
  check("A never throws: code not text, inputs JSON cannot hold, inputs null, checkScript(null)",
    !threw && odd[0].ok === false && isKind(odd[1], "runtime", /inputs cannot be written as JSON/) && odd[2].ok === true && odd[3].ok === false, odd);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// B. readPorts
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
const PORTS = {
  inputs: [{ key: "a", type: "number" }, { key: "s", type: "text", optional: true, label: "Some text" }],
  outputs: [{ key: "sum", type: "number" }, { key: "text", type: "text", label: "Upper" }],
};
const CODE = "(i) => ({ sum: i.a + 1, text: String(i.s ?? '').toUpperCase() })";
{
  const g = readPorts(PORTS) as Any;
  check("B good ports → the inputs (optional + label kept) and outputs",
    g.ok && same(g.inputs, [{ key: "a", type: "number" }, { key: "s", type: "text", label: "Some text", optional: true }]) &&
    same(g.outputs, [{ key: "sum", type: "number" }, { key: "text", type: "text", label: "Upper" }]), g);
  check("B empty lists, no inputs at all, the same key on an input and an output, an output named code → taken",
    (readPorts({ inputs: [], outputs: [] }) as Any).ok && (readPorts({ outputs: [{ key: "x", type: "json" }] }) as Any).ok &&
    (readPorts({ inputs: [{ key: "x", type: "text" }], outputs: [{ key: "x", type: "text" }, { key: "code", type: "text" }] }) as Any).ok);
  const err = (v: unknown) => {
    const r = readPorts(v) as Any;
    return r.ok ? "" : String(r.error);
  };
  const CASES: [string, unknown, RegExp][] = [
    ["not an object (null)", null, /^`ports` is an object/],
    ["not an object (a list)", [], /^`ports` is an object/],
    ["not an object (text)", "a, b", /^`ports` is an object/],
    ["an unknown top key", { inputs: [], outputs: [], extra: 1 }, /takes "inputs" and "outputs" only — not "extra"/],
    ["inputs not a list", { inputs: {}, outputs: [] }, /`ports\.inputs` is a list of \{ key, type, label, optional \}/],
    ["a port not an object", { inputs: ["a"], outputs: [] }, /`ports\.inputs\[0\]` is \{ key, type, label, optional \}/],
    ["a bad key", { inputs: [{ key: "1a", type: "text" }], outputs: [] }, /`ports\.inputs\[0\]\.key` "1a" is not a key/],
    ["__proto__ as a key", { inputs: [], outputs: [{ key: "__proto__", type: "json" }] }, /`ports\.outputs\[0\]\.key` "__proto__" is not a key/],
    ["an unknown type", { inputs: [{ key: "a", type: "string" }], outputs: [] }, /`ports\.inputs\[0\]\.type` "string" is not a type — one of text, json, number, boolean, image/],
    ["a duplicate", { inputs: [{ key: "a", type: "text" }, { key: "a", type: "json" }], outputs: [] }, /`ports\.inputs\[1\]\.key` "a" is declared twice/],
    ["more than 20", { inputs: Array.from({ length: 21 }, (_, k) => ({ key: `i${k}`, type: "text" })), outputs: [] }, /`ports\.inputs` declares 21 ports — at most 20/],
    ["an input named code", { inputs: [{ key: "code", type: "text" }], outputs: [] }, /"code" is the script's own field/],
    ["an input named ports", { inputs: [{ key: "ports", type: "json" }], outputs: [] }, /"ports" is the script's own field/],
    ["an output with optional", { inputs: [], outputs: [{ key: "x", type: "text", optional: true }] }, /`ports\.outputs\[0\]` takes key, type, label — not "optional"/],
    ["a label over 80", { inputs: [{ key: "a", type: "text", label: "x".repeat(81) }], outputs: [] }, /`ports\.inputs\[0\]\.label` is text of at most 80 characters/],
    ["optional not true / false", { inputs: [{ key: "a", type: "text", optional: "yes" }], outputs: [] }, /`ports\.inputs\[0\]\.optional` is true or false/],
    ["an unknown port field", { inputs: [{ key: "a", type: "text", default: 1 }], outputs: [] }, /takes key, type, label, optional — not "default"/],
  ];
  for (const [what, v, re] of CASES) check(`B ${what} → named`, re.test(err(v)), err(v));
  const several = err({ inputs: [{ key: "1a", type: "nope" }], outputs: [{ key: "x" }] });
  check("B several problems at once, joined", several.split("; ").length === 3, several);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// C. the shape
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
{
  const sh = scriptShapeFor({ code: CODE, ports: PORTS }) as Any;
  const f = (n: string) => sh.inputs.find((x: Any) => x.name === n);
  check("C the inputs: code, ports, then the declared a / s; the outputs sum / text; no model, no problem, no note",
    same(sh.inputs.map((x: Any) => x.name), ["code", "ports", "a", "s"]) && same(sh.outputs, [{ key: "sum", type: "number" }, { key: "text", type: "text", description: "Upper" }]) &&
    sh.model === null && !sh.problems && !sh.note && !sh.refused, sh);
  check("C a (number) → kind number, required; s (text, optional) → textarea, not required, nullable, its label",
    f("a").kind === "number" && f("a").required === true && f("s").kind === "textarea" && f("s").required === false && f("s").nullable === true && f("s").label === "Some text" &&
    f("code").required === true && f("code").kind === "textarea" && f("ports").required === true && f("ports").kind === "json", sh.inputs);
  check("C the node's shape(with) = scriptShapeFor; shapeBy = [ports]", same(registry.script.shape!({ code: CODE, ports: PORTS }), sh) && same(registry.script.shapeBy, ["ports"]));
  const ALL = T.OUTPUT_TYPES.map((t) => ({ key: `p_${t}`, type: t }));
  const all = scriptShapeFor({ ports: { inputs: ALL, outputs: ALL } }) as Any;
  const kinds = Object.fromEntries(all.inputs.slice(2).map((x: Any) => [x.name.slice(2), [x.kind, x.accept ?? null, x.widget]]));
  check("C each type → its field: text textarea · number · boolean · image / video / audio / file upload (accept) · images / videos / files uploads · json / job / any json",
    same(kinds, {
      text: ["textarea", null, "textarea"], json: ["json", null, "json"], number: ["number", null, "number"], boolean: ["boolean", null, "checkbox"],
      image: ["upload", "image", "upload"], images: ["uploads", "image", "uploads"], video: ["upload", "video", "upload"], videos: ["uploads", "video", "uploads"],
      audio: ["upload", "audio", "upload"], file: ["upload", "any", "upload"], files: ["uploads", "any", "uploads"], job: ["json", null, "json"], any: ["json", null, "json"],
    }) && same(all.outputs.map((o: Any) => o.type), [...T.OUTPUT_TYPES]), kinds);
  const syn = scriptShapeFor({ code: "(i) => {\n  return i.a +\n}", ports: PORTS }) as Any;
  check("C a literal code with a syntax error → the problem at `code`, with the line", syn.problemAt === "code" && syn.problems?.length === 1 && /^Script: .+ \(line 3\)$/.test(syn.problems[0]), syn);
  const nf = scriptShapeFor({ code: "1 + 1", ports: PORTS }) as Any;
  const nt = scriptShapeFor({ code: 5, ports: PORTS }) as Any;
  check("C code not a function / not text → at `code`", nf.problemAt === "code" && /not a function/.test(nf.problems?.[0]) && nt.problemAt === "code" && /`code` is text/.test(nt.problems?.[0]), [nf.problems, nt.problems]);
  const bp = scriptShapeFor({ code: CODE, ports: { inputs: [{ key: "a", type: "string" }], outputs: [] } }) as Any;
  check("C broken ports → the problem at `ports` (readPorts' words), the selector fields only", bp.problemAt === "ports" && /"string" is not a type/.test(bp.problems?.[0]) && same(bp.inputs.map((x: Any) => x.name), ["code", "ports"]), bp);
  const pr = scriptShapeFor({ code: CODE, ports: "$inputs.p" }) as Any;
  check("C ports a reference → the base (code, ports, \"*\" open; outputs \"*\") with a note, no problem",
    same(pr.inputs.map((x: Any) => x.name), ["code", "ports", ANY_FIELD]) && same(pr.outputs.map((o: Any) => o.key), [ANY_FIELD]) && /is a reference/.test(pr.note) && !pr.problems, pr);
  const cr = scriptShapeFor({ code: "$inputs.c", ports: PORTS }) as Any;
  check("C code a reference → the exact ports, a note at `code` (compiled when the run reaches it)", same(cr.inputs.map((x: Any) => x.name), ["code", "ports", "a", "s"]) && cr.problemAt === "code" && /compiled when the run reaches/.test(cr.note) && !cr.problems, cr);
  const un = scriptShapeFor({ code: CODE, ports: PORTS, a: 1, zz: 2 }) as Any;
  check("C an undeclared key → the refusal words (its inputs, declare it in ports)", same(Object.keys(un.refused ?? {}), ["zz"]) && /"zz" is not an input of this script — its inputs: a, s \(declare it in `ports`\)/.test(un.refused.zz), un.refused);
  check("C ports as { $literal } → the same exact shape; no ports yet → the base, no problem",
    same(scriptShapeFor({ code: CODE, ports: { $literal: PORTS } }), sh) && same((scriptShapeFor({ code: CODE }) as Any).inputs.map((x: Any) => x.name), ["code", "ports", ANY_FIELD]) && !(scriptShapeFor({}) as Any).problems);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// D. the node through the REAL validator
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
const S2_PORTS = { inputs: [{ key: "x", type: "number" }], outputs: [{ key: "twice", type: "number" }] };
function def(over: { s?: Obj; s2?: Obj; outputs?: Obj[]; inputs?: Obj[] } = {}): Any {
  const s: Obj = { code: CODE, ports: PORTS, a: "$inputs.n", s: "$inputs.t", ...(over.s ?? {}) };
  for (const [k, v] of Object.entries(s)) if (v === undefined) delete s[k];
  return {
    name: "Script golden",
    version: 1,
    inputs: [{ key: "n", type: "number", required: true }, { key: "t", type: "text" }, ...(over.inputs ?? [])],
    steps: [
      { key: "s", kind: "script", with: s },
      { key: "s2", kind: "script", with: { code: "(i) => ({ twice: i.x * 2 })", ports: S2_PORTS, x: "$steps.s.outputs.sum", ...(over.s2 ?? {}) } },
    ],
    outputs: over.outputs ?? [{ key: "out", from: "$steps.s2.outputs.twice" }, { key: "text", from: "$steps.s.outputs.text" }],
  };
}
const at = (r: Any, path: string, re?: RegExp) => !r.ok && r.errors.some((e: Any) => e.path === path && (!re || re.test(e.message)));
{
  const st = validateDefinition(def(), registry) as Any;
  check("D static (no resolveShapes): the definition validates", st.ok && !st.notes, st);
  const loose = validateDefinition(def({ s: { zz: "$inputs.t" }, s2: { x: "$steps.s.outputs.nope" } }), registry) as Any;
  check("D static: the open \"*\" lets an undeclared key and an undeclared output through (the exact check needs resolveShapes)", loose.ok, loose);
  const noCode = validateDefinition(def({ s: { code: undefined } }), registry) as Any;
  check("D static: code and ports are required even so", at(noCode, "steps[0].with.code", /"code" is required by script/), noCode);

  const ok = (await validateDefinition(def(), registry, { resolveShapes: true })) as Any;
  check("D resolveShapes: validates on the exact ports, no notes, the order s → s2", ok.ok && !ok.notes && same(ok.order, ["s", "s2"]), ok);
  const miss = (await validateDefinition(def({ s: { a: undefined } }), registry, { resolveShapes: true })) as Any;
  check("D a required declared input missing → at steps[0].with.a", at(miss, "steps[0].with.a", /"a" is required by script/), miss);
  check("D … an optional one missing → still valid", ((await validateDefinition(def({ s: { s: undefined } }), registry, { resolveShapes: true })) as Any).ok);
  const wrong = (await validateDefinition(def({ s: { a: "$inputs.t" } }), registry, { resolveShapes: true })) as Any;
  check("D a text input wired into a number port → the type error", at(wrong, "steps[0].with.a", /\$inputs\.t is text; "a" of script takes a number/), wrong);
  const flow = (await validateDefinition(def({ s2: { x: "$steps.s.outputs.text" } }), registry, { resolveShapes: true })) as Any;
  check("D … a script's text output into another's number port → the type error", at(flow, "steps[1].with.x", /\$steps\.s\.outputs\.text is text/), flow);
  const unk = (await validateDefinition(def({ s: { zz: "$inputs.t" } }), registry, { resolveShapes: true })) as Any;
  check("D an undeclared key → the shape's refusal words", at(unk, "steps[0].with.zz", /"zz" is not an input of this script — its inputs: a, s/), unk);
  const nope = (await validateDefinition(def({ s2: { x: "$steps.s.outputs.nope" } }), registry, { resolveShapes: true })) as Any;
  check("D $steps.s.outputs.nope downstream → an error naming the declared outputs", at(nope, "steps[1].with.x", /step "s" \(script\) has no output "nope" — it has: sum, text/), nope);
  const outNope = (await validateDefinition(def({ outputs: [{ key: "o", from: "$steps.s.outputs.nope" }] }), registry, { resolveShapes: true })) as Any;
  check("D … and in the workflow's outputs", at(outNope, "outputs[0].from", /has no output "nope"/), outNope);
  const synD = (await validateDefinition(def({ s: { code: "(i) => {\n  return (\n}" } }), registry, { resolveShapes: true })) as Any;
  check("D a syntax error in the code → at steps[0].with.code, with the line", at(synD, "steps[0].with.code", /^Script: .+\(line \d\)$/), synD);
  const badP = (await validateDefinition(def({ s: { ports: { inputs: [{ key: "a", type: "nope" }], outputs: [] } } }), registry, { resolveShapes: true })) as Any;
  check("D broken ports → at steps[0].with.ports", at(badP, "steps[0].with.ports", /"nope" is not a type/), badP);
  const refP = (await validateDefinition(def({ s: { ports: "$inputs.p" }, inputs: [{ key: "p", type: "json" }] }), registry, { resolveShapes: true })) as Any;
  check("D ports a reference → valid on the base, a note at steps[0].with.ports", refP.ok && refP.notes?.some((n: Any) => n.path === "steps[0].with.ports" && /is a reference/.test(n.message)), refP);
  const refC = (await validateDefinition(def({ s: { code: "$inputs.c" }, inputs: [{ key: "c", type: "text" }] }), registry, { resolveShapes: true })) as Any;
  check("D code a reference → valid on the exact ports, a note at steps[0].with.code", refC.ok && refC.notes?.some((n: Any) => n.path === "steps[0].with.code" && /compiled when the run reaches/.test(n.message)), refC);
  const refCbad = (await validateDefinition(def({ s: { code: "$inputs.c", zz: 1 }, inputs: [{ key: "c", type: "text" }] }), registry, { resolveShapes: true })) as Any;
  check("D … the exact ports still checked then (an undeclared key refused)", at(refCbad, "steps[0].with.zz", /not an input of this script/), refCbad);
  const smp = (await validateDefinition(def(), registry, { resolveShapes: true, sampleInputs: { n: 2, t: "x" } })) as Any;
  const smpBad = (await validateDefinition(def(), registry, { resolveShapes: true, sampleInputs: { n: "two" } })) as Any;
  check("D sample inputs: good ones pass; text into the number port is refused", smp.ok && !smpBad.ok, [smp, smpBad]);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// E. start
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
function ctxFor(over: Partial<NodeCtx> = {}): NodeCtx {
  const runId = "00000000-0000-4000-8000-0000000000aa";
  const stepId = "00000000-0000-4000-8000-0000000000bb";
  return {
    admin: {} as NodeCtx["admin"], // never touched: a script reads no database
    userId: "11111111-1111-4111-8111-111111111111",
    runId,
    stepId,
    stepKey: "s",
    attempt: 1,
    generationId: () => "00000000-0000-4000-8000-0000000000cc",
    deadlineMs: Date.now() + 280_000,
    extraParams: { workflow: { runId, stepId, key: "s", attempt: 1 } },
    characterId: null,
    now: () => Date.now(),
    ...over,
  };
}
{
  const n = SN.scriptNode;
  const r = (await n.start(ctxFor(), { code: CODE, ports: PORTS, a: 2, s: "hi" })) as Any;
  check("E start → the declared outputs exactly, usd 0", r.ok && same(r.outputs, { sum: 3, text: "HI" }) && same(Object.keys(r.outputs), ["sum", "text"]) && r.usd === 0, r);
  const opt = (await n.start(ctxFor(), { code: CODE, ports: PORTS, a: 2 })) as Any;
  check("E an optional input left out → null for the script", opt.ok && same(opt.outputs, { sum: 3, text: "" }), opt);
  const req = (await n.start(ctxFor(), { code: CODE, ports: PORTS, a: null, s: "x" })) as Any;
  check("E a required input null → refused in words (400)", !req.ok && req.status === 400 && /"a" is missing/.test(req.error), req);
  const extra = (await n.start(ctxFor(), {
    code: "(i) => ({ keys: Object.keys(i).join(','), sum: undefined, dropped: 1 })",
    ports: { inputs: PORTS.inputs, outputs: [{ key: "keys", type: "text" }, { key: "sum", type: "number" }, { key: "constructor", type: "json" }] },
    a: 1, s: "x", zz: 5,
  })) as Any;
  check("E only the declared inputs reach the script; undefined → null; an undeclared output dropped; an output named constructor the script did not give → null",
    extra.ok && same(extra.outputs, { keys: "a,s", sum: null, constructor: null }), extra);
  const thr = (await n.start(ctxFor(), { code: "(i) => { throw new Error('kaboom') }", ports: PORTS, a: 1 })) as Any;
  check("E a throw → 500 with the script's words", !thr.ok && thr.status === 500 && thr.error === "Script: kaboom (line 1)" && !thr.transient && !thr.refused, thr);
  const syn = (await n.start(ctxFor(), { code: "(i) => {", ports: PORTS, a: 1 })) as Any;
  const shp = (await n.start(ctxFor(), { code: "(i) => [i.a]", ports: PORTS, a: 1 })) as Any;
  check("E a syntax error / a non-object result → 422 (the code's own fault)", !syn.ok && syn.status === 422 && /^Script: /.test(syn.error) && !shp.ok && shp.status === 422 && /must return an object/.test(shp.error), [syn, shp]);
  const now = Date.now();
  const [late, lateMs] = await (async () => {
    const t0 = performance.now();
    const x = (await n.start(ctxFor({ deadlineMs: now + 800, now: () => now }), { code: "(i) => { while (true) {} }", ports: PORTS, a: 1 })) as Any;
    return [x, performance.now() - t0] as const;
  })();
  check("E the deadline gives the limit (800 ms left − ½ s → 300 ms) → a timeout, 500", !late.ok && late.status === 500 && /300 ms/.test(late.error) && lateMs < 1_500, { late, lateMs });
  const bp = (await n.start(ctxFor(), { code: CODE, ports: { inputs: "a" }, a: 1 })) as Any;
  const nc = (await n.start(ctxFor(), { code: 7, ports: PORTS, a: 1 })) as Any;
  check("E broken ports / code not text → 400 in words", !bp.ok && bp.status === 400 && /`ports\.inputs` is a list/.test(bp.error) && !nc.ok && nc.status === 400 && /needs `code`/.test(nc.error), [bp, nc]);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// F. the estimate and the node's contract
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
{
  const n = SN.scriptNode;
  const FREE = { usd: 0, estimated: false, text: "free", paidBy: "none" };
  check("F the estimate: free, paidBy none, the same every time (references or not)",
    same(n.estimate({}), FREE) && same(n.estimate({ code: CODE, ports: PORTS, a: "$inputs.n" }), FREE) && same(n.estimate({}), n.estimate({})));
  check("F the registry holds it: getNode(\"script\") = registry.script = scriptNode", getNode("script") === n && registry.script === n);
  check("F kind, title, free, instant (no onSettle), never retried, 30 s (≤ 120 s ≤ the engine's ceiling), 5 s to start, shapeBy ports",
    n.kind === "script" && n.title === "Script" && n.paid === false && n.onSettle === undefined && n.retryable === false && n.timeoutS === 30 &&
    n.maxTimeoutS === 120 && n.maxTimeoutS <= T.WORKFLOW_LIMITS.maxTimeoutS && n.minStartLeftMs === 5_000 && same(n.shapeBy, ["ports"]));
  const FIELD_KINDS = new Set(["text", "textarea", "integer", "number", "boolean", "select", "slider", "upload", "uploads", "json"]);
  const fieldBad = (list: Any[]) => list.flatMap((f) => {
    const out: string[] = [];
    if (f.name !== ANY_FIELD && !T.KEY_RE.test(f.name)) out.push(`${f.name}: not a key`);
    if (!FIELD_KINDS.has(f.kind)) out.push(`${f.name}: kind ${f.kind}`);
    if (typeof f.label !== "string" || !f.label || typeof f.description !== "string") out.push(`${f.name}: label / description`);
    if (typeof f.required !== "boolean") out.push(`${f.name}: required`);
    if (f.widget !== undefined && !(T.WIDGETS as readonly string[]).includes(f.widget)) out.push(`${f.name}: widget ${f.widget}`);
    return out;
  });
  const ALL = T.OUTPUT_TYPES.map((t) => ({ key: `p_${t}`, type: t, optional: t === "json" }));
  const exact = scriptShapeFor({ code: CODE, ports: { inputs: ALL, outputs: ALL } }) as Any;
  const bad = [...fieldBad(n.inputs), ...fieldBad(exact.inputs)];
  check("F the base fields and an exact shape's fields are FieldSpecs (kinds, labels, required, widgets of WIDGETS)", bad.length === 0, bad);
  const any = n.inputs.find((f) => f.name === ANY_FIELD);
  check("F open: one \"*\" field (hidden json, not required) and one \"*\" output (any)",
    !!any && any.kind === "json" && any.hidden === true && any.required === false && same(n.outputs.map((o) => [o.key, o.type]), [[ANY_FIELD, "any"]]));
  const pseudo = { id: "script", name: "script", kind: "image", task: "", endpoint: "generateImage", resultPath: "prediction", fields: n.inputs, price: { category: "fixed_request", label: "", lowestText: "", discount: 1, rows: [] } } as Any;
  check("F the models layer's validateInputs takes the base fields with a sample (code + ports)", validateInputs(pseudo, { code: CODE, ports: PORTS }, { userId: "u" }).ok);
  const words = JSON.stringify({ t: n.title, d: n.description, i: n.inputs, o: n.outputs, e: n.estimate({}), s: exact });
  check("F the node's words never name the provider, the LLM provider or the GPU host", !/atlas|openrouter|runpod/i.test(words));
  check("F the description says where the outside world is: an LLM, a model or a GPU node", /the only way to the outside world is an LLM, a model or a GPU node/.test(n.description ?? ""));
}

check("no fetch went anywhere", fetches === 0, fetches);
// a rejection would be reported on a later tick — wait one
await new Promise((r) => setTimeout(r, 50));
check("no unhandled rejection ever reached the host (the promise guard)", unhandled === 0, unhandled);
console.log(`\n${pass} passed, ${fails.length} failed${fails.length ? `:\n  ${fails.join("\n  ")}` : ""}`);
process.exit(fails.length ? 1 : 0);
