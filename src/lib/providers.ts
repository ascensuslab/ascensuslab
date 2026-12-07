// Providers — the registry (docs/PROVIDER_KEYS.md). Every provider call runs on a user's OWN key — no app-level key, no
// app fallback: every cost sits with the account that spent it. One entry per service: its name, what it serves, where
// a key is made, the code a call without the key answers. Also drives the Playground's provider badge and filter and
// History's "· <provider>".
// Pure and client-safe: no key, no fetch, no import. Adding a provider = one entry here (+ its id in the database's
// provider check) + one catalog adapter + one node kind.

export const PROVIDER_IDS = ["atlas", "openrouter", "runpod"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

/** What a provider's calls make: media models (video · image · audio), chat models (llm), a self-hosted worker (gpu). */
export type ProviderServes = "video" | "image" | "audio" | "llm" | "gpu";

export type Provider = {
  id: ProviderId;
  /** the name History, a run's details and Settings › Keys write */
  name: string;
  /** the Playground's quiet badge */
  badge: string;
  serves: readonly ProviderServes[];
  /** where a key is made (the key form's "Get a key →") */
  keyUrl: string;
  /** one line under the key form: what the key pays for */
  keyHelp: string;
  /** the code a call without the user's key answers (428) — what every caller switches on */
  noKey: `no_${ProviderId}_key`;
  /** a key alone does not reach the provider: the account's endpoint id per worker rides with it
   *  (provider_keys.extra.endpoints — RunPod) */
  needsEndpoint: boolean;
};

export const PROVIDERS: Readonly<Record<ProviderId, Provider>> = Object.freeze({
  atlas: {
    id: "atlas",
    name: "Atlas Cloud",
    badge: "Atlas",
    serves: ["video", "image", "audio"],
    keyUrl: "https://www.atlascloud.ai/console/api-keys",
    keyHelp: "Videos, pictures and sound from the media models run on this key — the app adds nothing on top.",
    noKey: "no_atlas_key",
    needsEndpoint: false,
  },
  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    badge: "OpenRouter",
    serves: ["llm"],
    keyUrl: "https://openrouter.ai/settings/keys",
    keyHelp: "The LLM steps — prompt writing, reading pictures and clips — run on this key.",
    noKey: "no_openrouter_key",
    needsEndpoint: false,
  },
  runpod: {
    id: "runpod",
    name: "RunPod",
    badge: "RunPod",
    serves: ["gpu"],
    keyUrl: "https://www.runpod.io/console/user/settings",
    keyHelp: "The face swap runs on your own RunPod endpoint — its key and its endpoint id.",
    noKey: "no_runpod_key",
    needsEndpoint: true,
  },
});

/** Every provider in registry order. */
export const PROVIDER_LIST: readonly Provider[] = PROVIDER_IDS.map((id) => PROVIDERS[id]);

/** A provider id as given (a query string, a body, a stored value) → the id, else null. */
export function providerOf(v: unknown): ProviderId | null {
  return typeof v === "string" && (PROVIDER_IDS as readonly string[]).includes(v) ? (v as ProviderId) : null;
}

/** "Atlas Cloud" · "OpenRouter" · "RunPod"; "" for anything else. */
export function providerName(id: unknown): string {
  const p = providerOf(id);
  return p ? PROVIDERS[p].name : "";
}

/** A workflow step's kind → the provider its call bills: llm → OpenRouter · model → Atlas · gpu → RunPod; the free kinds
 *  (template, script, measure, character) → null. */
export function providerOfStepKind(kind: unknown): ProviderId | null {
  if (kind === "llm") return "openrouter";
  if (kind === "model") return "atlas";
  if (kind === "gpu") return "runpod";
  return null;
}

/** generations.endpoint → the provider: "atlas" · "runpod"; anything else (the old image pipeline's rows) → null. */
export function providerOfEndpoint(endpoint: unknown): ProviderId | null {
  if (endpoint === "atlas") return "atlas";
  if (endpoint === "runpod") return "runpod";
  return null;
}

/** A model id as the Playground, a favourite and the app's own tiles carry it: "llm:…" → OpenRouter · "worker:…" →
 *  RunPod · any other id (the media catalog's "<developer>/<model>") → Atlas; empty / not a string → null. */
export function providerOfKey(id: unknown): ProviderId | null {
  if (typeof id !== "string" || !id.trim()) return null;
  if (id.startsWith("llm:")) return "openrouter";
  if (id.startsWith("worker:")) return "runpod";
  return "atlas";
}

/** The providers a workflow's steps bill — registry order, each once. Sub-workflows (`kind: "workflow"`) are inlined
 *  before a run (expand.ts): pass the expanded steps to see theirs. */
export function providersOf(steps: readonly { kind: string }[]): ProviderId[] {
  const seen = new Set<ProviderId>();
  for (const s of steps) {
    const p = providerOfStepKind(s?.kind);
    if (p) seen.add(p);
  }
  return PROVIDER_IDS.filter((p) => seen.has(p));
}

const NO_KEY_RE = /\bno_(atlas|openrouter|runpod)_key\b/;
/** A refusal (a 428's `error`, an MCP refusal's text) → the provider whose key is missing: `no_atlas_key` ·
 *  `no_openrouter_key` · `no_runpod_key` anywhere in it, or the MCP's own `no_key` (the Atlas key's — docs/MODELS.md §3 E)
 *  at its start; else null. */
export function providerOfNoKey(error: unknown): ProviderId | null {
  if (typeof error !== "string") return null;
  const m = NO_KEY_RE.exec(error);
  if (m) return m[1] as ProviderId;
  return /^no_key\b/.test(error) ? "atlas" : null;
}

/** A step that surely runs, as far as a pre-check can tell: no `when`, `when: true`, or `when: "$inputs.<key>"` whose value
 *  is truthy in at least one of the runs (the run's inputs, or each item's merged over them); `when: false` and a false
 *  input never run. Any other reference (a step's output) is unknown before the run — counted, so the run asks for its
 *  key up front (the step's own 428 would only say it later). */
function surelyRuns(when: unknown, runs: readonly Record<string, unknown>[]): boolean {
  if (when === undefined || when === null || when === true) return true;
  if (when === false) return false;
  const m = typeof when === "string" ? /^\$inputs\.([A-Za-z_][\w-]{0,39})$/.exec(when) : null;
  if (!m) return true;
  return runs.some((r) => Boolean(r[m[1]]));
}

/** The providers a run of these (EXPANDED — expand.ts inlined the sub-workflows) steps will bill, given its input values:
 *  providersOf over the steps that surely run (surelyRuns) — registry order, each once. `items` = a batch's per-item
 *  values (each complete, merged over `inputs`). The run route's and run_workflow's 428 pre-check. */
export function providersOfRun(
  steps: readonly { kind: string; when?: unknown }[],
  inputs: Record<string, unknown> = {},
  items: readonly Record<string, unknown>[] = [],
): ProviderId[] {
  const runs = items.length ? items.map((it) => ({ ...inputs, ...it })) : [inputs];
  return providersOf(steps.filter((s) => surelyRuns(s.when, runs)));
}

/** The RunPod workers a run of these (EXPANDED) steps will use, given its input values (ST-5, OP5a 2026-12-07): each `gpu`
 *  step that surely runs (surelyRuns) names its worker in `with.worker` — a string, a `{ $literal }`, or
 *  `$inputs.<key>` read from the run's values (each item's merged over them); absent / null / "" = `defaultWorker` (the gpu node's
 *  default). A worker that cannot be known before the run (another step's output) is left out: the step's own 428
 *  says it then. Sorted, each once. The run route's pre-check: a RunPod key needs an endpoint for EACH of these. */
export function gpuWorkersOfRun(
  steps: readonly { kind: string; when?: unknown; with?: unknown }[],
  defaultWorker: string,
  inputs: Record<string, unknown> = {},
  items: readonly Record<string, unknown>[] = [],
): string[] {
  const runs = items.length ? items.map((it) => ({ ...inputs, ...it })) : [inputs];
  const out = new Set<string>();
  for (const s of steps) {
    if (s?.kind !== "gpu" || !surelyRuns(s.when, runs)) continue;
    const w = s.with && typeof s.with === "object" ? (s.with as Record<string, unknown>).worker : undefined;
    const lit = w && typeof w === "object" && "$literal" in w ? (w as { $literal: unknown }).$literal : w;
    if (lit === undefined || lit === null || lit === "") {
      out.add(defaultWorker);
      continue;
    }
    if (typeof lit !== "string" || !lit) continue;
    const ref = /^\$inputs\.([A-Za-z_][\w-]{0,39})$/.exec(lit);
    if (!ref) {
      if (!lit.startsWith("$")) out.add(lit);
      continue;
    }
    for (const r of runs) {
      const v = r[ref[1]];
      if (typeof v === "string" && v) out.add(v);
      else if (v === undefined || v === null || v === "") out.add(defaultWorker);
    }
  }
  return [...out].sort();
}

/** The words for missing keys (one provider or several): "No OpenRouter key on this account — add one in Settings › Keys." ·
 *  "No Atlas Cloud or OpenRouter key on this account — add them in Settings › Keys." The one sentence the engine's
 *  provider scrub keeps (NO_KEYS_TEXT_RE). */
export function noKeysText(missing: readonly ProviderId[]): string {
  const names = PROVIDER_IDS.filter((p) => missing.includes(p)).map((p) => PROVIDERS[p].name);
  if (!names.length) return "";
  return `No ${names.join(" or ")} key on this account — add ${names.length === 1 ? "one" : "them"} in Settings › Keys.`;
}

const NAMES_ALT = PROVIDER_IDS.map((p) => PROVIDERS[p].name).join("|");
/** noKeysText's sentences, anywhere in a text (the engine's provider scrub protects them) — "Settings › Keys", and the
 *  older "Costs › Keys" wording still stored on old step errors. */
export const NO_KEYS_TEXT_RE = new RegExp(`No (?:${NAMES_ALT})(?: or (?:${NAMES_ALT}))* key on this account — add (?:one|them) in (?:Settings|Costs) › Keys\\.`, "g");
