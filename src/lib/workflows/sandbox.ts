// Workflows — the `script` node's sandbox (docs/WORKFLOWS_RAW.md "The contract" §script, S1 2026-10-07 — Daniel: "a node
// would also need to accept some sort of script"; "the agent can also change the script, so we have agency on the
// workflow"). A script is ONE synchronous JavaScript function written in the open, `(inputs) => { … return { … } }`,
// run on OUR server with nothing but the language: the only way to the outside world is an llm, a model or a gpu node.
// SERVER ONLY (node:vm, node:v8).
//
// checkScript(code)  compiles `(<code>)` and evaluates it (never calls it) in a throwaway locked context: a syntax error
//                    → its message + the line; not a function / an async function / a generator → refused in words.
// runScript(args)    one run: { ok, outputs, ms } | { ok: false, error: "Script: …", kind } — never throws. The kinds:
//                    syntax (does not compile) · shape (not a function, async, made a promise, returned no plain
//                    object, a result JSON cannot hold) · runtime (the code threw: its message + the line) · timeout
//                    (the limit, default 5 s) · size (the result's JSON over maxResultBytes, default 16 MiB).
//
// The containment, per run:
//   · a FRESH context (vm.createContext) whose sandbox object has a NULL prototype — a plain `{}` would hand the code
//     the host's Object → Function → `process` (`this.constructor.constructor("return process")()`, the classic vm
//     escape). The context has its OWN intrinsics; the visible globals are exactly SCRIPT_GLOBALS (+ the values
//     undefined / NaN / Infinity): every other name of the context (Date, Promise, Intl, Reflect, Proxy, WebAssembly,
//     eval, Function, globalThis, console, Atomics, SharedArrayBuffer, WeakRef, FinalizationRegistry, the typed
//     arrays …) and the host's (require, process, fetch, Buffer, the timers …) is SHADOWED by a non-writable,
//     non-configurable `undefined` on the sandbox object — a delete or an assignment cannot uncover the real one.
//   · `codeGeneration: { strings: false, wasm: false }`: eval / new Function / any function's `.constructor("…")` /
//     WebAssembly throw (EvalError) even through the context's own intrinsics.
//   · strict mode everywhere (the whole script): `this` is undefined, no sloppy function can reach the global object.
//   · the inputs enter as a JSON STRING (`__in`) parsed inside (the script works on a copy); the result leaves as a
//     JSON string made inside, tagged with a per-run nonce (code that closes the wrapper early cannot forge an answer),
//     length-capped, then parsed out here — no object crosses either way. A throw is described INSIDE (its message,
//     its line), so the host never reads a property of a value the script made (a getter there would run outside the
//     time limit; formatting a stack out here would hand the script host-made call sites). `Error.prepareStackTrace`
//     and the `Error` binding are locked for the same reason.
//   · `timeout` on runInContext (the watchdog stops a loop, a catastrophic regex, a getter …) and
//     `microtaskMode: "afterEvaluate"`: the context's microtasks run inside the same window, under the same limit.
//   · promises: the context's %Promise% is unreachable (Promise shadowed, the promise prototype's `constructor`
//     removed, the prototype frozen, Array.fromAsync removed); while the script runs a promise hook gives every
//     promise the context makes a no-op rejection handler (the context's own frozen `then`), so a rejected async
//     function never reaches the server's unhandled-rejection handler — and a script that made ANY promise (async,
//     await, import()) fails as "shape": it must be synchronous. import() itself loads nothing (no loader is given).
// What is deliberately NOT a defence (v1): CPU inside the time limit (a script may spin for 5 s) and memory inside
// the process (a script may build strings up to V8's limits before the size cap reads the result). The stack text a
// script reads from its own `new Error().stack` names the server's frames (paths) — no values, no objects.

import { randomBytes } from "node:crypto";
import { promiseHooks } from "node:v8";
import vm from "node:vm";

// ── the numbers ──────────────────────────────────────────────────────────────────────────────────────────────────
export const SCRIPT_LIMITS = {
  /** a run's time limit (the contract's 5 s; a caller may give less, never more) */
  timeoutMs: 5_000,
  /** the result's JSON, in bytes (UTF-8) */
  maxResultBytes: 16 * 1024 * 1024,
  /** checkScript's evaluation of the expression (it never calls the function) */
  checkTimeoutMs: 250,
  /** a thrown message is cut here */
  messageMax: 2_000,
} as const;

/** the ONLY globals a script sees (the contract's list) — the context's own intrinsics, never the host's */
export const SCRIPT_GLOBALS = [
  "JSON", "Math", "String", "Number", "Boolean", "Array", "Object", "RegExp", "Map", "Set", "Symbol",
  "parseInt", "parseFloat", "isNaN", "isFinite", "encodeURIComponent", "decodeURIComponent",
  "Error", "TypeError", "RangeError",
] as const;
/** values, not capabilities: left as the language has them */
const LANGUAGE_VALUES = ["undefined", "NaN", "Infinity"];
/** host names a context does not have — shadowed anyway, so `typeof require` is "undefined", never a ReferenceError */
const HOST_NAMES = [
  "require", "process", "module", "exports", "global", "__dirname", "__filename", "fetch", "Buffer", "console",
  "setTimeout", "setInterval", "setImmediate", "clearTimeout", "clearInterval", "clearImmediate", "queueMicrotask",
  "structuredClone", "performance", "crypto", "navigator", "atob", "btoa", "URL", "URLSearchParams",
  "TextEncoder", "TextDecoder", "AbortController", "AbortSignal", "Blob", "Request", "Response", "Headers",
  "WebSocket", "MessageChannel", "BroadcastChannel", "Worker", "EventTarget", "Event", "Temporal",
];

const CONTEXT_OPTIONS = { codeGeneration: { strings: false, wasm: false }, microtaskMode: "afterEvaluate" } as const;
const FILENAME = "script.js";
const TIMEOUT_CODE = "ERR_SCRIPT_EXECUTION_TIMEOUT";

export type ScriptErrorKind = "syntax" | "runtime" | "timeout" | "shape" | "size";
export type CheckResult = { ok: true } | { ok: false; error: string; line?: number };
export type RunResult =
  | { ok: true; outputs: Record<string, unknown>; ms: number }
  | { ok: false; error: string; kind: ScriptErrorKind };

// ── the words ────────────────────────────────────────────────────────────────────────────────────────────────────
const W = {
  empty: "the code is empty — write one function: (inputs) => { … return { … } }",
  notFunction: "the code is not a function — write (inputs) => { … return { … } }",
  async: "the script must be synchronous — an async function is not taken",
  generator: "the script must be a plain function — a generator is not taken",
  thenable: "the script must be synchronous — it returned a promise",
  promise: "the script must be synchronous — it made a promise (async, await or import())",
  notObject: "the script must return an object — { <output>: value, … }",
  notJson: (m: string) => `the result cannot be written as JSON — ${m}`,
  notOne: "the code must be one function expression, (inputs) => { … }",
  timeout: (ms: number) => `the script ran longer than ${ms >= 1000 && ms % 1000 === 0 ? `${ms / 1000} s` : `${ms} ms`} and was stopped`,
  tooBig: (bytes: number, max: number) => `the result is ${mb(bytes)} — at most ${mb(max)}`,
  badInputs: (m: string) => `the inputs cannot be written as JSON — ${m}`,
  unreadable: "the script threw something that cannot be read",
  failed: (m: string) => `the sandbox failed — ${m}`,
} as const;
const mb = (n: number) => (n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`);
const words = (m: string, line?: number | null) => `Script: ${m}${line ? ` (line ${line})` : ""}`;

// ── the wrapper (one line before the code, so the code's line N is the script's line N) ─────────────────────────────
// `__d` describes a thrown value INSIDE the context (message + the script.js positions of its stack), as JSON.
const DESCRIBE = String.raw`__d=function(e){var m="",p=[];try{if(e!==null&&(typeof e==="object"||typeof e==="function")){var v=e.message;m=typeof v==="string"?v:v===undefined?__S(e):__S(v);var s=e.stack;if(typeof s==="string"){var re=/script\.js:(\d+):(\d+)/g,x;while((x=re.exec(s))!==null&&p.length<20)p.push([+x[1],+x[2]]);}}else{m=__S(e);}}catch(_){m=null;p=[];}return __J.stringify({m:m,p:p});}`;
const PREFIX =
  String.raw`"use strict";(function(){const __J=JSON,__S=String,__A=Array.isArray,__G=Object.getPrototypeOf,` +
  String.raw`__AF=__G(async function(){}),__GF=__G(function*(){}),__AG=__G(async function*(){}),` +
  DESCRIBE +
  String.raw`;try{const __fn=(`;
// Every answer the wrapper gives starts with a per-run NONCE written only in the suffix's literals: code that closes the
// wrapper early (`0); return "…"; (0`) cannot know it, so a forged answer is refused as "not one function expression".
const tagged = (nonce: string, tag: string) => JSON.stringify(nonce + tag);
/** the checks on the evaluated expression, shared by both modes */
const kindChecks = (n: string) =>
  `if(typeof __fn!=="function")return ${tagged(n, "S")}+${JSON.stringify(W.notFunction)};` +
  `if(__G(__fn)===__AF)return ${tagged(n, "S")}+${JSON.stringify(W.async)};` +
  `if(__G(__fn)===__GF||__G(__fn)===__AG)return ${tagged(n, "S")}+${JSON.stringify(W.generator)};`;
const suffixRun = (n: string) =>
  "\n);" +
  kindChecks(n) +
  `const __out=__fn(__J.parse(__in));` +
  `if(__out!==null&&(typeof __out==="object"||typeof __out==="function")&&typeof __out.then==="function")return ${tagged(n, "S")}+${JSON.stringify(W.thenable)};` +
  `if(__out===null||typeof __out!=="object"||__A(__out))return ${tagged(n, "S")}+${JSON.stringify(W.notObject)};` +
  `let __t;try{__t=__J.stringify(__out);}catch(e){return ${tagged(n, "J")}+__d(e);}` +
  `return ${tagged(n, "R")}+__t;}catch(e){return ${tagged(n, "E")}+__d(e);}})()`;
const suffixCheck = (n: string) => "\n);" + kindChecks(n) + `return ${tagged(n, "F")};}catch(e){return ${tagged(n, "E")}+__d(e);}})()`;
const newNonce = () => randomBytes(9).toString("base64url");
/** the wrapper's answer → its tag and payload; null = not the wrapper's (no nonce) */
function answer(value: unknown, nonce: string): { tag: string; body: string } | null {
  if (typeof value !== "string" || !value.startsWith(nonce) || value.length <= nonce.length) return null;
  return { tag: value[nonce.length], body: value.slice(nonce.length + 1) };
}

/** the context's own Promise prototype, its `then`, a no-op, its Error — locked BEFORE any script code runs */
const PRELUDE_SOURCE = String.raw`"use strict";(function(){var P=Object.getPrototypeOf((async function(){})());delete P.constructor;Object.freeze(P);delete Array.fromAsync;Object.defineProperty(Error,"prepareStackTrace",{value:undefined,writable:false,enumerable:false,configurable:false});return [Error,P,P.then,function(){}];})()`;
let prelude: vm.Script | null = null;
let shadowNames: string[] | null = null;

/** every global a fresh context has, less the allowed ones, plus the host's — computed once */
function shadows(): string[] {
  if (shadowNames) return shadowNames;
  const probe = vm.createContext(Object.create(null), CONTEXT_OPTIONS);
  const own = JSON.parse(vm.runInContext("JSON.stringify(Object.getOwnPropertyNames(globalThis))", probe)) as string[];
  const keep = new Set<string>([...SCRIPT_GLOBALS, ...LANGUAGE_VALUES]);
  shadowNames = [...new Set([...own, ...HOST_NAMES])].filter((n) => !keep.has(n));
  return shadowNames;
}

const LOCKED = { writable: false, enumerable: false, configurable: false } as const;

/** a fresh locked context: the shadows, the prelude run, `Error` locked; `__in` set when given */
function freshContext(inputsJson: string | null): { ctx: vm.Context; promiseProto: object; then: unknown; noop: unknown } {
  const sandbox: Record<string, unknown> = Object.create(null);
  for (const name of shadows()) Object.defineProperty(sandbox, name, { value: undefined, ...LOCKED });
  const ctx = vm.createContext(sandbox, CONTEXT_OPTIONS);
  prelude ??= new vm.Script(PRELUDE_SOURCE, { filename: "prelude.js" });
  // the context's own array, read by index (never through its iterator)
  const got = prelude.runInContext(ctx, { timeout: 1_000 }) as unknown[];
  const [realmError, promiseProto, then, noop] = [got[0], got[1] as object, got[2], got[3]];
  Object.defineProperty(sandbox, "Error", { value: realmError, ...LOCKED });
  if (inputsJson !== null) Object.defineProperty(sandbox, "__in", { value: inputsJson, writable: false, enumerable: false, configurable: true });
  return { ctx, promiseProto, then, noop };
}

/** how many lines the code spans (V8's line terminators) */
const lineCount = (code: string) => code.split(/\r\n|[\r\n\u2028\u2029]/).length;
/** the code as it is placed in the wrapper: trailing blanks and semicolons dropped (`(i) => ({});` is taken) */
const tidy = (code: string) => code.replace(/[\s;]+$/u, "");

/** a position in the wrapped script → the code's line, or null when it is the wrapper's own */
function codeLine(line: number, col: number | null, lines: number): number | null {
  if (line === 1) return col === null || col > PREFIX.length ? 1 : null;
  return line >= 2 && line <= lines ? line : null;
}

/** compile the wrapped code; a SyntaxError → its words and line (the stack's "script.js:N" head — a host error) */
function compile(code: string, suffix: string): { ok: true; script: vm.Script } | { ok: false; error: string; line?: number } {
  try {
    return { ok: true, script: new vm.Script(PREFIX + code + suffix, { filename: FILENAME }) };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const head = e instanceof Error && typeof e.stack === "string" ? /^script\.js:(\d+)/.exec(e.stack) : null;
    const lines = lineCount(code);
    // past the code's end (an unclosed bracket is found at the wrapper's closing one) → the code's last line
    const line = head ? Math.min(Number(head[1]), lines) : undefined;
    return { ok: false, error: message, ...(line ? { line } : {}) };
  }
}

type Evaluated = { value: unknown; promises: number } | { timeout: true } | { escaped: true };

/** run a compiled wrapper in a fresh context with the promise guard on — values out are inspected only by the caller,
 *  and only when they are strings */
function evaluate(script: vm.Script, inputsJson: string | null, timeoutMs: number): Evaluated {
  const { ctx, promiseProto, then, noop } = freshContext(inputsJson);
  let promises = 0;
  let busy = false;
  // every promise the context makes gets a no-op rejection handler through the context's own frozen `then` (no user
  // code runs: the prototype is frozen and the promise is new); our own handler's derived promise is skipped
  const stop = promiseHooks.onInit((p: object) => {
    if (busy || p instanceof Promise) return; // a host promise: not the script's
    promises++;
    if (Object.getPrototypeOf(p) !== promiseProto || typeof then !== "function") return;
    busy = true;
    try {
      Reflect.apply(then, p, [undefined, noop]);
    } catch {
      // nothing to do: the run's own result says what happened
    } finally {
      busy = false;
    }
  });
  try {
    const value = script.runInContext(ctx, { timeout: timeoutMs, breakOnSigint: false });
    return { value, promises };
  } catch (e) {
    // the watchdog's error carries an own `code`; read it as a DESCRIPTOR (a value the script threw is never read
    // through a getter out here)
    const d = e !== null && typeof e === "object" ? Object.getOwnPropertyDescriptor(e, "code") : undefined;
    if (d && "value" in d && d.value === TIMEOUT_CODE) return { timeout: true };
    return { escaped: true };
  } finally {
    stop();
  }
}

/** the inside description of a throw → words + the code's line */
function described(raw: string, lines: number): { message: string; line: number | null } {
  try {
    const d = JSON.parse(raw) as { m?: unknown; p?: unknown };
    const m = typeof d.m === "string" ? d.m.slice(0, SCRIPT_LIMITS.messageMax) : null;
    let line: number | null = null;
    if (Array.isArray(d.p)) {
      for (const pos of d.p) {
        if (!Array.isArray(pos) || typeof pos[0] !== "number") continue;
        line = codeLine(pos[0], typeof pos[1] === "number" ? pos[1] : null, lines);
        if (line !== null) break;
      }
    }
    return { message: m === null ? W.unreadable : m.trim() ? m : "an error without a message", line };
  } catch {
    return { message: W.unreadable, line: null };
  }
}

const clampMs = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(1, Math.min(max, Math.floor(v))) : max);

/** Is `code` one synchronous function expression? Compiles it and evaluates the expression (never calls it) in a
 *  throwaway locked context. Never throws. */
export function checkScript(code: string): CheckResult {
  try {
    if (typeof code !== "string" || !code.trim()) return { ok: false, error: W.empty };
    const src = tidy(code);
    const nonce = newNonce();
    const c = compile(src, suffixCheck(nonce));
    if (!c.ok) return c;
    const r = evaluate(c.script, null, SCRIPT_LIMITS.checkTimeoutMs);
    if ("timeout" in r) return { ok: false, error: `evaluating the code took longer than ${SCRIPT_LIMITS.checkTimeoutMs} ms — ${W.notOne}` };
    const a = "escaped" in r ? null : answer(r.value, nonce);
    if (!a || "escaped" in r) return { ok: false, error: W.notOne };
    if (a.tag === "E") {
      const d = described(a.body, lineCount(src));
      return { ok: false, error: d.message, ...(d.line ? { line: d.line } : {}) };
    }
    if (r.promises > 0) return { ok: false, error: W.promise };
    if (a.tag === "F") return { ok: true };
    if (a.tag === "S") return { ok: false, error: a.body };
    return { ok: false, error: W.notOne };
  } catch (e) {
    return { ok: false, error: W.failed(e instanceof Error ? e.message : String(e)) };
  }
}

/** One run of a script on its inputs (see the header). Never throws. */
export function runScript(args: { code: string; inputs: Record<string, unknown>; timeoutMs?: number; maxResultBytes?: number }): RunResult {
  const t0 = performance.now();
  const fail = (kind: ScriptErrorKind, message: string, line?: number | null): RunResult => ({ ok: false, kind, error: words(message, line) });
  try {
    const timeoutMs = clampMs(args.timeoutMs, SCRIPT_LIMITS.timeoutMs);
    const maxBytes = clampMs(args.maxResultBytes, SCRIPT_LIMITS.maxResultBytes);
    if (typeof args.code !== "string" || !args.code.trim()) return fail("syntax", W.empty);
    const src = tidy(args.code);
    let inputsJson: string;
    try {
      inputsJson = JSON.stringify(args.inputs ?? {}) ?? "{}";
    } catch (e) {
      return fail("runtime", W.badInputs(e instanceof Error ? e.message : String(e)));
    }
    const nonce = newNonce();
    const c = compile(src, suffixRun(nonce));
    if (!c.ok) return fail("syntax", c.error, c.line);
    const r = evaluate(c.script, inputsJson, timeoutMs);
    if ("timeout" in r) return fail("timeout", W.timeout(timeoutMs));
    const a = "escaped" in r ? null : answer(r.value, nonce);
    if (!a || "escaped" in r) return fail("shape", W.notOne);
    if (a.tag === "E") {
      const d = described(a.body, lineCount(src));
      return fail("runtime", d.message, d.line);
    }
    if (r.promises > 0) return fail("shape", W.promise);
    if (a.tag === "S") return fail("shape", a.body);
    if (a.tag === "J") return fail("shape", W.notJson(described(a.body, lineCount(src)).message));
    if (a.tag !== "R") return fail("shape", W.notOne);
    // UTF-8 bytes ≥ UTF-16 units: the length alone settles most cases
    const bytes = a.body.length > maxBytes ? a.body.length : Buffer.byteLength(a.body, "utf8");
    if (bytes > maxBytes) return fail("size", W.tooBig(bytes, maxBytes));
    let parsed: unknown;
    try {
      parsed = JSON.parse(a.body);
    } catch {
      return fail("shape", W.notObject);
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return fail("shape", W.notObject);
    return { ok: true, outputs: parsed as Record<string, unknown>, ms: Math.round((performance.now() - t0) * 10) / 10 };
  } catch (e) {
    return fail("runtime", W.failed(e instanceof Error ? e.message : String(e)));
  }
}
