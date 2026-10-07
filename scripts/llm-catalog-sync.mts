// LLM catalog sync (docs/WORKFLOWS.md §4 CL, 2026-10-07 — Daniel: "nodes must be very adaptable … every single
// model … at least the LLMs"). Read-only and free: the LLM provider's PUBLIC model list (no key, a plain
// User-Agent). Nothing paid, nothing sent. The shape mirrors scripts/models-catalog-sync.mts.
//   1. GET <the provider>/api/v1/models → data[] (id, name, context_length, architecture.input_modalities /
//      output_modalities, pricing as per-token USD strings, supported_parameters, top_provider.is_moderated, created).
//   2. DROPPED: the `:batch` variants, every model with a negative price (the routers: "-1" = priced per routed
//      call) and the provider's own ids (`<its slug>/…` — routers too, and their ids would name it).
//   3. Kept, one entry per model: id · name + vendor (the list's "Vendor: Model" split on the FIRST ": " after the
//      provider's name is stripped — Daniel 2026-10-07: every step discloses its MODEL by its own name, "Prompt
//      enhance · Gemini 3.8 Flash" like "Video · Wan 3.0", so `name` = "Gemini 3.8 Flash", `vendor` = "Google"; a
//      name without ": " stays whole and its vendor = the id's prefix capitalised, "mistralai" → "Mistralai") ·
//      context · modalities { input, output } · pricing { prompt, completion, image?, audio? } in USD per MILLION
//      tokens (+ request? in USD per call) · structuredOutputs (structured_outputs or response_format) ·
//      supportedParams · moderated · free (prompt and completion both 0) · vision (input image) · video (input
//      video) · imageOutput (output image — kept for the report, never listed by llmCatalog.ts) · createdAt.
//   4. Sorted by id → src/lib/workflows/llm.snapshot.json { syncedAt, models } — one model per line.
//   5. The DRIFT REPORT: what was dropped, names scrubbed, the image-output models, the curated set as live (name,
//      prices, flags), curated ids missing / free / image-output / flags the live model lacks, and vs the previous
//      snapshot: ids added / removed, renamed, price changes on curated ids. A curated id missing → exit 1.
//   npm run llm:sync             write the snapshot, print the report
//   npm run llm:sync -- --dry    print the report only (writes nothing)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { LlmCurated, LlmPricing, LlmSnapshot, LlmSnapshotModel } from "@/lib/workflows/llmCatalog";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SNAPSHOT = join(ROOT, "src/lib/workflows/llm.snapshot.json");
const CURATED = join(ROOT, "src/lib/workflows/llm-curated.json");
const LIST_URL = "https://openrouter.ai/api/v1/models";
/** the provider's own id prefix (its routers) — dropped */
const PROVIDER_ID_PREFIX = "openrouter/";
/** the provider's name in a text field — stripped ("OpenRouter: Fusion" → "Fusion") */
const PROVIDER_NAME_RE = /\bopen[\s-]?router(?:\.ai)?\b(?:'s)?:?\s*/gi;
const DRY = process.argv.includes("--dry");

/** "Google: Gemini 3.8 Flash" → { vendor: "Google", name: "Gemini 3.8 Flash" }; no ": " → the whole text, the vendor
 *  from the id ("mistralai/mistral-large" → "Mistralai"). Also applied to a previous snapshot's names (the rename check). */
function splitName(full: string, id: string): { vendor: string; name: string } {
  const i = full.indexOf(": ");
  if (i > 0 && full.slice(i + 2).trim()) return { vendor: full.slice(0, i).trim(), name: full.slice(i + 2).trim() };
  const prefix = id.replace(/^~/, "").split("/")[0] ?? "";
  return { vendor: prefix ? prefix[0].toUpperCase() + prefix.slice(1) : "", name: full };
}

// ── 1. the list ──────────────────────────────────────────────────────────────────────────────────────────────
let data: Obj[];
try {
  const res = await fetch(LIST_URL, { headers: { "User-Agent": "realstagram-llm-sync/1.0", Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json: unknown = await res.json();
  if (!isObj(json) || !Array.isArray(json.data)) throw new Error("no data array");
  data = json.data.filter(isObj);
} catch (e) {
  console.error(`llm:sync — the model list could not be read (${e instanceof Error ? e.message : String(e)}). Nothing written.`);
  process.exit(1);
}
const curated = JSON.parse(readFileSync(CURATED, "utf8")) as LlmCurated[];

// ── 2 + 3. drop, keep ────────────────────────────────────────────────────────────────────────────────────────
/** a per-token USD string → USD per million tokens (12 significant digits: no float noise) */
const perMillion = (s: number): number => Number((s * 1e6).toPrecision(12));
const priceNum = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const report = {
  batch: [] as string[],
  negative: [] as string[],
  providerOwn: [] as string[],
  noText: [] as string[],
  scrubbed: [] as string[],
  vendorFromId: [] as string[],
};

function keep(m: Obj): LlmSnapshotModel | null {
  const id = str(m.id);
  if (!id) return null;
  if (id.endsWith(":batch")) {
    report.batch.push(id);
    return null;
  }
  const pr = isObj(m.pricing) ? m.pricing : {};
  const nums = Object.values(pr).map(priceNum).filter((n): n is number => n !== null);
  if (nums.some((n) => n < 0)) {
    report.negative.push(`${id} (${str(m.name)})`);
    return null;
  }
  if (id.toLowerCase().startsWith(PROVIDER_ID_PREFIX)) {
    report.providerOwn.push(id);
    return null;
  }
  const arch = isObj(m.architecture) ? m.architecture : {};
  const input = strs(arch.input_modalities);
  const output = strs(arch.output_modalities);
  const rawName = (str(m.name) || id).replace(/\s+/g, " ").trim();
  let full = rawName.replace(PROVIDER_NAME_RE, "").replace(/\s{2,}/g, " ").trim();
  if (!full) full = id.split("/").pop() ?? id;
  if (full !== rawName) report.scrubbed.push(`${id}: "${rawName}" → "${full}"`);
  const { vendor, name } = splitName(full, id);
  if (!full.includes(": ")) report.vendorFromId.push(`${id}: "${name}" · vendor "${vendor}"`);
  const prompt = priceNum(pr.prompt) ?? 0;
  const completion = priceNum(pr.completion) ?? 0;
  const pricing: LlmPricing = { prompt: perMillion(prompt), completion: perMillion(completion) };
  const image = priceNum(pr.image);
  if (image !== null && image > 0) pricing.image = perMillion(image);
  const audio = priceNum(pr.audio);
  if (audio !== null && audio > 0) pricing.audio = perMillion(audio);
  const request = priceNum(pr.request);
  if (request !== null && request > 0) pricing.request = Number(request.toPrecision(12));
  const params = strs(m.supported_parameters);
  const top = isObj(m.top_provider) ? m.top_provider : {};
  const created = typeof m.created === "number" && Number.isFinite(m.created) ? new Date(m.created * 1000).toISOString() : "";
  const context = typeof m.context_length === "number" && Number.isFinite(m.context_length) ? m.context_length : 0;
  if (!output.includes("text")) report.noText.push(id);
  return {
    id,
    name,
    vendor,
    context,
    modalities: { input, output },
    pricing,
    structuredOutputs: params.includes("structured_outputs") || params.includes("response_format"),
    supportedParams: params,
    moderated: top.is_moderated === true,
    free: prompt === 0 && completion === 0,
    vision: input.includes("image"),
    video: input.includes("video"),
    imageOutput: output.includes("image"),
    createdAt: created,
  };
}

const models = data.map(keep).filter((m): m is LlmSnapshotModel => !!m).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
const byId = new Map(models.map((m) => [m.id, m]));

// ── the curated set, as live ─────────────────────────────────────────────────────────────────────────────────
const curatedMissing = curated.map((c) => c.id).filter((id) => !byId.has(id));
const curatedFree = curated.filter((c) => byId.get(c.id)?.free).map((c) => c.id);
const curatedImageOut = curated.filter((c) => byId.get(c.id)?.imageOutput).map((c) => c.id);
const flagDrift: string[] = [];
for (const c of curated) {
  const m = byId.get(c.id);
  if (!m) continue;
  if (c.vision !== m.vision) flagDrift.push(`${c.id}: vision curated ${c.vision} · live ${m.vision}`);
  if (c.video !== m.video) flagDrift.push(`${c.id}: video curated ${c.video} · live ${m.video}`);
}
const priceLine = (p: LlmPricing) =>
  `$${p.prompt} / $${p.completion} per M` + (p.image !== undefined ? ` · image $${p.image}/M` : "") + (p.audio !== undefined ? ` · audio $${p.audio}/M` : "") + (p.request !== undefined ? ` · $${p.request} a call` : "");

// ── vs the previous snapshot ─────────────────────────────────────────────────────────────────────────────────
/** a previous snapshot may predate the vendor split (no `vendor`) */
type PrevSnapshot = Omit<LlmSnapshot, "models"> & { models: (Omit<LlmSnapshotModel, "vendor"> & { vendor?: string })[] };
const prev: PrevSnapshot | null = existsSync(SNAPSHOT) ? (JSON.parse(readFileSync(SNAPSHOT, "utf8")) as PrevSnapshot) : null;
const added: string[] = [];
const removed: string[] = [];
const renamed: string[] = [];
const priceChanges: string[] = [];
if (prev?.models) {
  const before = new Map(prev.models.map((m) => [m.id, m]));
  const curatedIds = new Set(curated.map((c) => c.id));
  for (const m of models) {
    const o = before.get(m.id);
    if (!o) {
      added.push(m.id);
      continue;
    }
    // a snapshot written before the split holds "Vendor: Model" — compare after the same split
    const was = o.vendor === undefined ? splitName(o.name, o.id).name : o.name;
    if (was !== m.name) renamed.push(`${m.id}: "${was}" → "${m.name}"`);
    if (!curatedIds.has(m.id)) continue;
    for (const k of ["prompt", "completion", "image", "audio", "request"] as const) {
      if (o.pricing[k] !== m.pricing[k]) priceChanges.push(`${m.id} · ${k}: ${o.pricing[k] ?? "—"} → ${m.pricing[k] ?? "—"}`);
    }
  }
  for (const o of prev.models) if (!byId.has(o.id)) removed.push(o.id);
}

// ── 4. the snapshot ──────────────────────────────────────────────────────────────────────────────────────────
const syncedAt = new Date().toISOString();
if (!DRY) writeFileSync(SNAPSHOT, `{"syncedAt":${JSON.stringify(syncedAt)},"models":[\n${models.map((m) => JSON.stringify(m)).join(",\n")}\n]}\n`);

// ── 5. the drift report ──────────────────────────────────────────────────────────────────────────────────────
const section = (title: string, lines: string[], max = 40, sort = true) => {
  console.log(`\n${title}: ${lines.length}`);
  (sort ? [...lines].sort() : lines).slice(0, max).forEach((l) => console.log(`  ${l}`));
  if (lines.length > max) console.log(`  … +${lines.length - max} more`);
};
const listable = models.filter((m) => !m.imageOutput && m.modalities.output.includes("text"));
console.log(`DRIFT REPORT — ${syncedAt}${DRY ? " (dry run: nothing written)" : ""}`);
console.log(
  `list ${data.length} records · dropped ${report.batch.length} :batch, ${report.negative.length} negative-priced, ${report.providerOwn.length} the provider's own · ` +
    `snapshot ${models.length} models (${listable.length} listable · ${models.filter((m) => m.imageOutput).length} image-output hidden · ` +
    `${models.filter((m) => m.free).length} free · ${models.filter((m) => m.vision).length} vision · ${models.filter((m) => m.video).length} video · ` +
    `${models.filter((m) => m.structuredOutputs).length} structured outputs)`,
);
console.log(`previous snapshot: ${prev?.syncedAt ?? "none (first sync)"}`);
section("dropped: negative-priced (routers)", report.negative);
section("dropped: the provider's own ids (routers)", report.providerOwn);
section("provider name kept out of the names", report.scrubbed);
section('names without "Vendor: " (the vendor from the id prefix)', report.vendorFromId);
section("image-output models (in the snapshot, never listed)", models.filter((m) => m.imageOutput).map((m) => `${m.id} — ${m.name}`));
section("no text output (in the snapshot, never listed)", report.noText);
section(
  `the curated set as live (${curated.length})`,
  curated.map((c) => {
    const m = byId.get(c.id);
    return m ? `${c.id} — ${m.name} (${m.vendor}) · ${priceLine(m.pricing)} · vision ${m.vision} · video ${m.video} · structured ${m.structuredOutputs} · ${m.context.toLocaleString("en-US")} ctx` : `${c.id} — MISSING LIVE`;
  }),
  40,
  false,
);
section(`curated ids missing live (of ${curated.length})`, curatedMissing);
section("curated ids that are free (never curated)", curatedFree);
section("curated ids that make images (never listed)", curatedImageOut);
section("curated vision / video flags that differ from live (the catalog keeps curated ∧ live)", flagDrift);
if (prev?.models) {
  section("models added since the previous snapshot", added);
  section("models removed since the previous snapshot", removed);
  section("names changed since the previous snapshot", renamed);
  section("price changes on curated ids vs the previous snapshot", priceChanges);
} else console.log("\nvs the previous snapshot: — (no previous snapshot)");
if (!DRY) console.log(`\nsnapshot → ${SNAPSHOT.replace(ROOT + "/", "")}`);
if (curatedMissing.length) process.exitCode = 1;
