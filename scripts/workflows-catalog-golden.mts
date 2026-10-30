// Workflows LLM catalog golden (docs/WORKFLOWS.md §4 CL, 2026-10-07) — offline and free: `fetch` is blocked (every
// call is recorded and throws; the catalog never fetches), everything is read from the committed snapshot
// (src/lib/workflows/llm.snapshot.json, written by `npm run llm:sync`) and llm-curated.json.
//   A  the snapshot: its shape (every field typed, sorted, unique), no `:batch` id, no negative price, no id of the
//      LLM provider's own, the derived flags (free / vision / video / imageOutput / structuredOutputs) agree with
//      the modalities / prices / params, every entry has a vendor and no listable name keeps the "Vendor: " form
//      (Daniel 2026-10-07: a step discloses its model by its own name), and the LLM provider's name appears nowhere
//   B  the curated set: every id live (the drift gate), its order kept by listLlmModels(), none free, none makes
//      images, its flags equal the live ones, DEFAULT_LLM = MODELS.wanAnalyze = the first curated id, the default
//      reads pictures + video + takes a JSON schema and is "Gemini 3.8 Flash" by "Google", no text of a curated
//      model names the LLM provider
//   C  the listing: all (every text-output model, image-output hidden, the free ones flagged), vision, video,
//      getLlmModel (known / image-output / unknown), llmSnapshotSyncedAt
//   D  estimateLlmUsd: the token rule pinned on a fixture model, the defaults, a per-call price, a free model, an
//      unknown id, DEFAULT_LLM by default, junk inputs, purity; the default's estimate = the rule × its live prices
//   E  client-safe: llmCatalog.ts imports nothing but its two JSON files and (PV1) llmEstimate.ts, which imports nothing
//      — the estimate's math alone, the same words as estimateLlmUsd for a model object
//   G  PV1 (2026-10-30): the one catalog's chat-model rows (src/lib/models/unified.ts llmEntryOf) — every listable model
//      once, its key "llm:<id>", provider openrouter, the modalities / JSON / free / prices as the catalog's, the curated
//      seven flagged in their order
//   F  every model runs (moved here from spendcap:golden, retired with the app's daily cap — PK1, 2026-10-30): the
//      catalog has no run gate (Daniel, 2026-10-25: "any model can be run"); max_tokens up to 200,000 (the step's bound
//      and the field's); H2's worst-case helpers are gone with the cap
//   npm run workflows:catalog-golden     exit 0 = all passed; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { LlmCurated, LlmModel, LlmSnapshot } from "@/lib/workflows/llmCatalog";

// ── fetch is blocked ───────────────────────────────────────────────────────────────────────────────────────────
const fetchCalls: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  fetchCalls.push(url);
  throw new Error(`catalog golden is offline: fetch ${url}`);
}) as typeof fetch;

const cat = await import("@/lib/workflows/llmCatalog");
const { MODELS } = await import("@/lib/llm-models");

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ` — ${detail}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? ` — ${detail}` : ""}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const show = (v: unknown) => JSON.stringify(v)?.slice(0, 400);

const SNAPSHOT_PATH = fileURLToPath(new URL("../src/lib/workflows/llm.snapshot.json", import.meta.url));
const CURATED_PATH = fileURLToPath(new URL("../src/lib/workflows/llm-curated.json", import.meta.url));
const CATALOG_PATH = fileURLToPath(new URL("../src/lib/workflows/llmCatalog.ts", import.meta.url));
const snapshotText = readFileSync(SNAPSHOT_PATH, "utf8");
const snapshot = JSON.parse(snapshotText) as LlmSnapshot;
const curated = JSON.parse(readFileSync(CURATED_PATH, "utf8")) as LlmCurated[];
const snapIds = new Set(snapshot.models.map((m) => m.id));
const live = new Map(snapshot.models.map((m) => [m.id, m]));
/** the LLM provider's name — never in the data, never in a curated model's text */
const PROVIDER_RE = /openrouter/i;
const PRICE_KEYS = ["prompt", "completion", "image", "audio", "request"] as const;
const listable = snapshot.models.filter((m) => !m.imageOutput && m.modalities.output.includes("text"));

// ── A. the snapshot ────────────────────────────────────────────────────────────────────────────────────────────
{
  const bad: string[] = [];
  let prev = "";
  const strArr = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === "string");
  for (const m of snapshot.models) {
    const why: string[] = [];
    if (typeof m.id !== "string" || !/^[~\w.-]+\/[\w.:-]+$/.test(m.id)) why.push("id");
    if (m.id <= prev) why.push("not sorted / duplicate");
    prev = m.id;
    if (typeof m.name !== "string" || !m.name || m.name !== m.name.trim() || /\s{2}/.test(m.name)) why.push("name");
    if (typeof m.vendor !== "string" || !m.vendor.trim() || m.vendor !== m.vendor.trim()) why.push("vendor");
    if (Object.keys(m).indexOf("vendor") !== Object.keys(m).indexOf("name") + 1) why.push("vendor not after name");
    if (!Number.isInteger(m.context) || m.context < 0) why.push("context");
    if (!m.modalities || !strArr(m.modalities.input) || !strArr(m.modalities.output) || !m.modalities.input.includes("text")) why.push("modalities");
    const p = m.pricing as Record<string, unknown>;
    if (!p || !Number.isFinite(p.prompt) || !Number.isFinite(p.completion)) why.push("pricing");
    for (const k of Object.keys(p ?? {})) if (!(PRICE_KEYS as readonly string[]).includes(k) || !Number.isFinite(p[k]) || (p[k] as number) < 0) why.push(`price ${k}`);
    for (const k of ["image", "audio", "request"]) if (k in (p ?? {}) && !((p[k] as number) > 0)) why.push(`price ${k} present but 0`);
    if (!strArr(m.supportedParams)) why.push("supportedParams");
    for (const k of ["structuredOutputs", "moderated", "free", "vision", "video", "imageOutput"] as const) if (typeof m[k] !== "boolean") why.push(k);
    if (m.free !== (m.pricing.prompt === 0 && m.pricing.completion === 0)) why.push("free flag");
    if (m.vision !== m.modalities.input.includes("image")) why.push("vision flag");
    if (m.video !== m.modalities.input.includes("video")) why.push("video flag");
    if (m.imageOutput !== m.modalities.output.includes("image")) why.push("imageOutput flag");
    if (m.structuredOutputs !== (m.supportedParams.includes("structured_outputs") || m.supportedParams.includes("response_format"))) why.push("structuredOutputs flag");
    if (typeof m.createdAt !== "string" || Number.isNaN(Date.parse(m.createdAt))) why.push("createdAt");
    if (why.length) bad.push(`${m.id}: ${why.join(", ")}`);
  }
  check(`A the snapshot's shape (${snapshot.models.length} models: every field typed, sorted, unique, the flags derived right)`, bad.length === 0 && snapshot.models.length > 300, bad.slice(0, 5).join(" | "));
  check("A syncedAt is an ISO time", typeof snapshot.syncedAt === "string" && !Number.isNaN(Date.parse(snapshot.syncedAt)), snapshot.syncedAt);
  const batch = snapshot.models.filter((m) => m.id.endsWith(":batch"));
  check("A no :batch id", batch.length === 0, batch.map((m) => m.id).join(", "));
  const neg = snapshot.models.filter((m) => Object.values(m.pricing).some((v) => typeof v === "number" && v < 0));
  check("A no negative price (the routers are dropped)", neg.length === 0, neg.map((m) => m.id).join(", "));
  check("A no id of the LLM provider's own (its routers)", snapshot.models.every((m) => !m.id.toLowerCase().startsWith("openrouter/")));
  check("A the LLM provider's name appears nowhere in the snapshot (no name, no vendor, no id)", !PROVIDER_RE.test(snapshotText));
  const withVendor = snapshot.models.filter((m) => typeof m.vendor === "string" && m.vendor.trim() !== "");
  check(`A every entry has a non-empty vendor (${withVendor.length} / ${snapshot.models.length})`, withVendor.length === snapshot.models.length);
  const colon = listable.filter((m) => m.name.includes(": "));
  check('A no listable model\'s name holds ": " (the "Vendor: Model" form is split)', colon.length === 0, colon.map((m) => `${m.id} "${m.name}"`).slice(0, 5).join(", "));
  check("A the free tier is kept and flagged (some :free ids, all free)", snapshot.models.some((m) => m.id.endsWith(":free")) && snapshot.models.filter((m) => m.id.endsWith(":free")).every((m) => m.free));
  check("A image-output models are kept in the snapshot (flagged)", snapshot.models.some((m) => m.imageOutput));
  check("A one model per line (diffs read model by model)", snapshotText.split("\n").length === snapshot.models.length + 3 && snapshotText.startsWith('{"syncedAt":'));
}

// ── B. the curated set ─────────────────────────────────────────────────────────────────────────────────────────
{
  const ids = curated.map((c) => c.id);
  check("B llm-curated.json: an array of { id, note?, vision, video }, ids unique",
    Array.isArray(curated) && curated.length > 0 && new Set(ids).size === ids.length &&
      curated.every((c) => typeof c.id === "string" && typeof c.vision === "boolean" && typeof c.video === "boolean" && (c.note === undefined || typeof c.note === "string") && Object.keys(c).every((k) => ["id", "note", "vision", "video"].includes(k))),
    show(curated));
  const missing = ids.filter((id) => !snapIds.has(id));
  check(`B every curated id is in the snapshot (the drift gate; ${ids.length})`, missing.length === 0, missing.join(", "));
  check("B listLlmModels(): the curated set, in llm-curated.json's order", eq(cat.listLlmModels().map((m) => m.id), ids));
  check("B DEFAULT_LLM = MODELS.wanAnalyze = the first curated id", cat.DEFAULT_LLM === MODELS.wanAnalyze && ids[0] === cat.DEFAULT_LLM, `${cat.DEFAULT_LLM} · ${MODELS.wanAnalyze} · ${ids[0]}`);
  const free = ids.filter((id) => live.get(id)?.free);
  check("B no curated model is free (free tiers are never curated)", free.length === 0, free.join(", "));
  const imgOut = ids.filter((id) => live.get(id)?.imageOutput);
  check("B no curated model makes images", imgOut.length === 0, imgOut.join(", "));
  const flags = curated.filter((c) => live.get(c.id) && (live.get(c.id)!.vision !== c.vision || live.get(c.id)!.video !== c.video));
  check("B the curated vision / video flags equal the live ones", flags.length === 0, flags.map((c) => c.id).join(", "));
  const def = cat.getLlmModel(cat.DEFAULT_LLM);
  check("B the default reads pictures and video, takes a JSON schema, is curated with a note",
    !!def && def.vision && def.video && def.structuredOutputs && !def.free && typeof def.curated?.note === "string", show(def));
  check('B the default discloses its model by its own name: "Gemini 3.8 Flash", vendor "Google"', def?.name === "Gemini 3.8 Flash" && def?.vendor === "Google", `${def?.name} · ${def?.vendor}`);
  const named = cat.listLlmModels().filter((m) => PROVIDER_RE.test(JSON.stringify(m)) || PROVIDER_RE.test(JSON.stringify(curated.find((c) => c.id === m.id))));
  check("B no text of a curated model names the LLM provider", named.length === 0, named.map((m) => m.id).join(", "));
  check("B every curated model carries `curated`; a non-curated one does not",
    cat.listLlmModels().every((m) => !!m.curated) && cat.listLlmModels({ all: true }).filter((m) => !ids.includes(m.id)).every((m) => m.curated === undefined));
}

// ── C. the listing ─────────────────────────────────────────────────────────────────────────────────────────────
{
  const all = cat.listLlmModels({ all: true });
  check(`C listLlmModels({ all }): every text-output model, sorted by id (${all.length})`, eq(all.map((m) => m.id), listable.map((m) => m.id)) && all.length > 300);
  check("C all: no image-output model", all.every((m) => !m.imageOutput) && snapshot.models.filter((m) => m.imageOutput).every((m) => !all.some((x) => x.id === m.id)));
  check("C all: the free ones included, flagged", all.some((m) => m.free) && all.filter((m) => m.free).every((m) => m.pricing.prompt === 0 && m.pricing.completion === 0));
  const vis = cat.listLlmModels({ all: true, vision: true });
  check("C vision: only the models that read pictures", vis.length > 0 && vis.length < all.length && vis.every((m) => m.vision) && vis.length === all.filter((m) => m.vision).length, `${vis.length}`);
  const vid = cat.listLlmModels({ all: true, video: true });
  check("C video: only the models that read video", vid.length > 0 && vid.every((m) => m.video) && vid.length === all.filter((m) => m.video).length, `${vid.length}`);
  const curVid = cat.listLlmModels({ video: true });
  check("C curated + video: the curated order kept, the default first", curVid.length > 0 && curVid[0].id === cat.DEFAULT_LLM && eq(curVid.map((m) => m.id), curated.filter((c) => c.video && live.get(c.id)?.video).map((c) => c.id)), show(curVid.map((m) => m.id)));
  check("C curated + vision: the curated ones that read pictures", eq(cat.listLlmModels({ vision: true }).map((m) => m.id), curated.filter((c) => c.vision && live.get(c.id)?.vision).map((c) => c.id)));
  check("C vision / video false = no filter", eq(cat.listLlmModels({ vision: false, video: false }).map((m) => m.id), cat.listLlmModels().map((m) => m.id)));
  const img = snapshot.models.find((m) => m.imageOutput)!;
  check("C getLlmModel: an image-output model → null (the llm node never calls one)", cat.getLlmModel(img.id) === null, img.id);
  check("C getLlmModel: unknown → null", cat.getLlmModel("nope/nope") === null && cat.getLlmModel("google/gemini-3.8-flash:batch") === null);
  const freeOne = all.find((m) => m.id.endsWith(":free"))!;
  check("C getLlmModel: a free model → flagged free", cat.getLlmModel(freeOne.id)?.free === true, freeOne.id);
  check("C llmSnapshotSyncedAt = the snapshot's", cat.llmSnapshotSyncedAt() === snapshot.syncedAt);
}

// ── D. estimateLlmUsd ──────────────────────────────────────────────────────────────────────────────────────────
{
  const FIX: LlmModel = {
    id: "fixture/flash",
    name: "Fixture Flash",
    vendor: "Fixture",
    context: 1_000_000,
    modalities: { input: ["text", "image", "video"], output: ["text"] },
    pricing: { prompt: 0.75, completion: 3.75 },
    structuredOutputs: true,
    supportedParams: ["max_tokens", "response_format", "seed", "temperature"],
    moderated: false,
    free: false,
    vision: true,
    video: true,
    imageOutput: false,
    createdAt: "2026-10-07T00:00:00.000Z",
  };
  // ⌈2001 / 4⌉ = 501 + 2 × 1000 + 7.5 × 300 = 2250 → 4751 prompt tokens; 1024 completion (the default)
  // (4751 × 0.75 + 1024 × 3.75) / 1e6 = 0.00740325 → 0.007403
  const e1 = cat.estimateLlmUsd(FIX, { promptChars: 2001, images: 2, videoSeconds: 7.5 });
  check("D the token rule, pinned: 2,001 chars + 2 images + 7.5 s → 4,751 in + 1,024 out → $0.007403",
    e1.usd === 0.007403 && e1.estimated === true && eq(e1.tokens, { prompt: 4751, completion: 1024 }) &&
      e1.text === "Fixture Flash · $0.75 / $3.75 per M tokens × 4,751 in + 1,024 out ≈ $0.0074", show(e1));
  // ⌈400 / 4⌉ = 100 prompt, 300 completion: (100 × 0.75 + 300 × 3.75) / 1e6 = 0.0012 + $0.002 a call = 0.0032
  const e2 = cat.estimateLlmUsd({ ...FIX, pricing: { prompt: 0.75, completion: 3.75, request: 0.002 } }, { promptChars: 400, maxTokens: 300 });
  check("D maxTokens + a per-call price: 100 in + 300 out + $0.002 → $0.0032", e2.usd === 0.0032 && eq(e2.tokens, { prompt: 100, completion: 300 }) && e2.text.endsWith("+ $0.002 a call × 100 in + 300 out ≈ $0.0032"), show(e2));
  const e3 = cat.estimateLlmUsd(FIX);
  check("D no input: 0 in + 1,024 out → $0.00384", e3.usd === 0.00384 && eq(e3.tokens, { prompt: 0, completion: 1024 }), show(e3));
  const e4 = cat.estimateLlmUsd(FIX, { promptChars: -5, images: Number.NaN, videoSeconds: Infinity, maxTokens: -1 });
  check("D junk inputs count as 0 (maxTokens → the default)", eq(e4, e3), show(e4));
  const e5 = cat.estimateLlmUsd({ ...FIX, pricing: { prompt: 0, completion: 0 }, free: true }, { promptChars: 10_000, images: 3 });
  check("D a free model → $0, said so", e5.usd === 0 && /· free ×/.test(e5.text) && e5.text.endsWith("≈ $0"), show(e5));
  const e6 = cat.estimateLlmUsd("nope/nope", { promptChars: 100 });
  check("D an unknown id → $0, estimated, said so", e6.usd === 0 && e6.estimated === true && /"nope\/nope" is not a model of the catalog/.test(e6.text), show(e6));
  const dm = cat.getLlmModel(cat.DEFAULT_LLM)!;
  const input = { promptChars: 3000, images: 3, videoSeconds: 14, maxTokens: 2000 };
  const want = Math.round((((Math.ceil(3000 / 4) + 3000 + 14 * 300) * dm.pricing.prompt + 2000 * dm.pricing.completion) / 1e6 + (dm.pricing.request ?? 0)) * 1e6) / 1e6;
  const d1 = cat.estimateLlmUsd(cat.DEFAULT_LLM, input);
  check("D DEFAULT_LLM: the rule × its live prices", d1.usd === want && d1.text.startsWith("Gemini 3.8 Flash · $") && !d1.text.includes("Google") && eq(d1.tokens, { prompt: 7950, completion: 2000 }), `${d1.usd} vs ${want} · ${d1.text}`);
  check("D null / undefined → DEFAULT_LLM (the node's default)", eq(cat.estimateLlmUsd(null, input), d1) && eq(cat.estimateLlmUsd(undefined, input), d1));
  check("D pure: the same answer twice, no fetch", eq(cat.estimateLlmUsd(cat.DEFAULT_LLM, input), d1) && fetchCalls.length === 0, show(fetchCalls));
  check("D the estimate text never names the LLM provider", cat.listLlmModels({ all: true }).every((m) => !PROVIDER_RE.test(cat.estimateLlmUsd(m, input).text)));
}

// ── E. client-safe ─────────────────────────────────────────────────────────────────────────────────────────────
{
  const src = readFileSync(CATALOG_PATH, "utf8");
  const imports = src.split("\n").filter((l) => /^\s*import\b/.test(l));
  check("E llmCatalog.ts imports only its two JSON files and the pure estimate (no node:, no server module)",
    eq(imports.slice(0, 2), ['import snapshotJson from "./llm.snapshot.json";', 'import curatedJson from "./llm-curated.json";']) && imports.length === 3 &&
      /from "\.\/llmEstimate";$/.test(imports[2]) && !/\brequire\(|process\.|node:/.test(src), show(imports));
  const est = readFileSync(fileURLToPath(new URL("../src/lib/workflows/llmEstimate.ts", import.meta.url)), "utf8");
  check("E (PV1) llmEstimate.ts imports nothing; estimateLlmCall = estimateLlmUsd on a model object",
    !est.split("\n").some((l) => /^\s*import\b/.test(l)) && !/\bfetch\(|process\.|node:/.test(est) &&
      eq(cat.estimateLlmCall(cat.getLlmModel("google/gemini-3.8-flash")!, { promptChars: 4000, images: 2 }), cat.estimateLlmUsd("google/gemini-3.8-flash", { promptChars: 4000, images: 2 })));
  check("E the catalog never fetches", fetchCalls.length === 0 && !/\bfetch\(/.test(src));
}

// ── F. every model runs (from spendcap:golden A1–A3, PK1) ───────────────────────────────────────────────────────
{
  const c = cat as Record<string, unknown>;
  check("F1 the catalog has no run gate (Daniel, 2026-10-25: \"any model can be run\")",
    ["isRunnableLlm", "isCuratedLlm", "llmNotRunnable", "runnableLlmProblems", "SYSTEM_PINNED_LLMS"].every((k) => !(k in c)));
  const { llmNode, llmFieldProblems } = await import("@/lib/workflows/nodes/llm");
  check("F2 max_tokens: 200,000 passes, 200,001 is refused in words",
    llmFieldProblems({ user: "x", max_tokens: 200000 }).length === 0 &&
      llmFieldProblems({ user: "x", max_tokens: 200001 }).some((p) => p.field === "max_tokens" && p.message === "max_tokens must be a whole number from 1 to 200000."),
    show(llmFieldProblems({ user: "x", max_tokens: 200001 })));
  check("F3 the field's bound is 200,000", llmNode.inputs.find((f) => f.name === "max_tokens")?.max === 200000);
  check("F4 H2's worst-case helpers are gone with the app's daily cap (PK1)", ["worstLlmUsd", "worstAnyCuratedLlmUsd", "LLM_ASSUMED_MAX_TOKENS"].every((k) => !(k in c)) &&
    !("worstUsd" in llmNode.estimate({ user: "x" })) && llmNode.estimate({ user: "x" }).paidBy === "key");
}

// ── G. PV1: the one catalog's chat-model rows (unified.ts llmEntryOf) ────────────────────────────────────────────
{
  const uni = await import("@/lib/models/unified");
  const all = cat.listLlmModels({ all: true });
  const rows = all.map(uni.llmEntryOf);
  check("G1 every listable model once — the key llm:<id>, provider openrouter, kind llm", rows.length === all.length && new Set(rows.map((r) => r.id)).size === rows.length &&
    rows.every((r, i) => r.id === `llm:${all[i].id}` && r.modelId === all[i].id && r.provider === "openrouter" && r.kind === "llm"));
  check("G2 the facts are the catalog's: name, vendor, context, pictures / video / audio, JSON, free, prices", rows.every((r, i) => {
    const m = all[i];
    return r.name === m.name && r.vendor === m.vendor && r.context === m.context && r.vision === m.vision && r.video === m.video &&
      r.audio === m.modalities.input.includes("audio") && r.structuredOutputs === m.structuredOutputs && r.free === m.free && eq(r.pricing, m.pricing);
  }));
  check("G3 the curated seven flagged (their notes kept), in llm-curated.json's order; no other one", eq(rows.filter((r) => r.curated).map((r) => r.modelId).sort(), cat.listLlmModels().map((m) => m.id).sort()) &&
    eq(uni.listUnified({ providers: ["openrouter"] }).map((e) => e.id), cat.listLlmModels().map((m) => `llm:${m.id}`)) &&
    uni.llmEntryOf(cat.getLlmModel(cat.DEFAULT_LLM)!).curated?.note === cat.getLlmModel(cat.DEFAULT_LLM)!.curated?.note);
  check("G4 the tags a search reads: text always, + image / video / audio / json / free when the model has them", rows.every((r) =>
    r.tags[0] === "text" && r.tags.includes("image") === r.vision && r.tags.includes("video") === r.video && r.tags.includes("audio") === r.audio &&
    r.tags.includes("json") === r.structuredOutputs && r.tags.includes("free") === r.free));
}

console.log(`\n${fails.length ? `FAILED ${fails.length}` : "OK"} — ${pass}/${pass + fails.length} passed`);
if (fails.length) {
  fails.forEach((f) => console.log(`  ✗ ${f}`));
  process.exit(1);
}
