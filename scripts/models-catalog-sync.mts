// Models catalog sync (docs/MODELS.md §3 A, 2026-10-06 — Daniel: "everything that's available should be on
// Realstagram … for the agent, through the MCP"). Read-only and free: the provider's two PUBLIC lists (no key;
// ATLAS_UA or Cloudflare answers 403) and its static schema / example files. Nothing paid, nothing sent.
//   1. GET /api/v1/models (531 records: model, type Video|Image|Audio|Text, displayName, profile, categories, tags,
//      familyName, schema / example / readme / coverUrl) + GET /api/v1/pricing/models (485 records: id, name,
//      vendor, discount, billing_category / billing_label / lowest_price_text, price_rows[]).
//   2. Every non-Text catalog record (developer variants included — display_console is not a filter) merged by id
//      into a CatalogEntry: name / vendor / price from the pricing list, the rest from the catalog; kind from
//      `type`; task = categories[0] lower-cased ("tools" for the TOOLS tag / IMAGE-TOOLS category; no category →
//      the first task-like tag, e.g. REFERENCE-TO-VIDEO); developer = the id says "developer"; curated from
//      src/lib/models/curated.json. The provider's own name is kept out of the product's data (Daniel 2026-10-06:
//      "the provider is never named in the product"): "AtlasCloud Image Upscaler" → "Image Upscaler", its own
//      vendor slug → "" (the ids keep it — an id is the body's `model`, never shown as a name).
//   3. Sorted by id → src/lib/models/catalog.snapshot.json { syncedAt, models } — one model per line (diffs read
//      model by model; no readme text, no logos beyond coverUrl).
//   4. Every non-Text model's schema is fetched and normalised (the unsupported ones and the x-ui-components the
//      normaliser does not map are listed); the CURATED ones are saved under scripts/fixtures/models/schemas/<slug>.json
//      (+ their examples under …/examples/), slug = the id with "/" → "-" — getModel's offline fallback and the
//      golden's record.
//   5. The DRIFT REPORT: ids in one list only, names that differ, curated ids gone, price changes vs the previous
//      snapshot, inputs added / removed vs the saved fixtures, unknown x-ui-components, unsupported models,
//      endpoints that differ from the kind.
//   npm run models:sync             write the snapshot + fixtures, print the report
//   npm run models:sync -- --dry    print the report only (writes nothing)
//   npm run models:sync -- --only=<id>,<id>   (E3, 2026-10-12) refresh ONLY those records (+ their curated fixtures) in
//                                   the committed snapshot; every other record and the snapshot's syncedAt stay as they
//                                   were (adding a curated model without taking a whole catalog's drift along)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ATLAS_UA } from "@/lib/atlas";
import { namesProvider, normalizeSchema, scrubProvider, scrubProviderName, unknownUiComponents } from "@/lib/models/schema";
import type { CatalogEntry, ModelKind, PriceRow } from "@/lib/models/types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SNAPSHOT = join(ROOT, "src/lib/models/catalog.snapshot.json");
const CURATED = join(ROOT, "src/lib/models/curated.json");
const FIX = join(ROOT, "scripts/fixtures/models");
/** = atlas.ts's IMAGE_BASE (not exported there) — the two public lists live under it */
const API = "https://api.atlascloud.ai/api/v1";
const DRY = process.argv.includes("--dry");
const ONLY = new Set(
  (process.argv.find((a) => a.startsWith("--only="))?.slice("--only=".length) ?? "").split(",").map((x) => x.trim()).filter(Boolean),
);
const slug = (id: string) => id.replaceAll("/", "-");

async function getJson(url: string, timeoutMs = 20_000): Promise<{ ok: true; json: unknown } | { ok: false; why: string }> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": ATLAS_UA, Accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return { ok: false, why: `HTTP ${res.status}` };
    return { ok: true, json: await res.json() };
  } catch (e) {
    return { ok: false, why: e instanceof Error ? e.message : String(e) };
  }
}
async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}

// ── 1. the two lists ─────────────────────────────────────────────────────────────────────────────────────────
const [catRes, priceRes] = await Promise.all([getJson(`${API}/models`), getJson(`${API}/pricing/models`)]);
if (!catRes.ok || !priceRes.ok) {
  console.error(`models:sync — a list could not be read: catalog ${catRes.ok ? "ok" : catRes.why} · pricing ${priceRes.ok ? "ok" : priceRes.why}. Nothing written.`);
  process.exit(1);
}
const catalog = isObj(catRes.json) && Array.isArray(catRes.json.data) ? catRes.json.data.filter(isObj) : null;
const pricing = isObj(priceRes.json) && Array.isArray(priceRes.json.data) ? priceRes.json.data.filter(isObj) : null;
if (!catalog || !pricing) {
  console.error("models:sync — a list came back without its data array. Nothing written.");
  process.exit(1);
}
const curated = JSON.parse(readFileSync(CURATED, "utf8")) as Record<string, NonNullable<CatalogEntry["curated"]>>;
const priceById = new Map(pricing.map((p) => [str(p.id), p]));
const catById = new Map(catalog.map((c) => [str(c.model), c]));

/** The pricing record's billing_explanation lines, the provider's name scrubbed (E3). */
const explanationOf = (p: Obj | undefined): string[] =>
  isObj(p?.billing_explanation) ? strs((p!.billing_explanation as Obj).lines).map((l) => scrubProvider(l)).filter(Boolean) : [];

// ── 2. the merge ─────────────────────────────────────────────────────────────────────────────────────────────
const KINDS: Record<string, ModelKind> = { Video: "video", Image: "image", Audio: "audio" };
const kept = catalog.filter((c) => str(c.type) !== "Text" && str(c.model));
const report = {
  oddType: [] as string[],
  catalogOnly: [] as string[],
  pricingOnly: [] as string[],
  renamed: [] as string[],
  scrubbedNames: [] as string[],
  scrubbedVendors: 0,
};

function taskOf(c: Obj): string {
  const cats = strs(c.categories);
  const tags = strs(c.tags);
  if (tags.includes("TOOLS") || cats.includes("IMAGE-TOOLS")) return "tools";
  if (cats.length) return cats[0].toLowerCase().replaceAll("_", "-");
  const t = tags.find((x) => /[-_]TO[-_]/.test(x) || /^(VIDEO|IMAGE|AUDIO)-(GENERATION|UNDERSTANDING|EDIT|EXTEND)$/.test(x));
  return t ? t.toLowerCase().replaceAll("_", "-") : str(c.type).toLowerCase();
}
const num0 = (v: unknown): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : 0;
};
const hasPrice = (v: unknown) => (typeof v === "number" || (typeof v === "string" && v.trim() !== "")) && Number.isFinite(Number(v));

function mergeEntry(c: Obj): CatalogEntry | null {
  const id = str(c.model);
  const kind = KINDS[str(c.type)];
  if (!kind) {
    report.oddType.push(`${id} (${str(c.type)})`);
    return null;
  }
  const p = priceById.get(id);
  if (!p) report.catalogOnly.push(id);
  const display = str(c.displayName);
  const rawName = str(p?.name) || display || id;
  if (p && display && display !== str(p.name)) report.renamed.push(`${id}: catalog "${display}" · pricing "${str(p.name)}"`);
  const name = scrubProviderName(rawName);
  if (name !== rawName) report.scrubbedNames.push(`${id}: "${rawName}" → "${name}"`);
  let vendor = str(p?.vendor) || str(c.organization).toLowerCase();
  if (namesProvider(vendor) || /atlas\s?cloud/i.test(vendor)) {
    vendor = "";
    report.scrubbedVendors++;
  }
  const rows: PriceRow[] = (p && Array.isArray(p.price_rows) ? (p.price_rows as unknown[]) : []).filter(isObj).map((r) => ({
    label: scrubProvider(str(r.model_label) || str(r.row_id)),
    unit: str(r.billing_unit),
    usd: num0(r.our_price),
    officialUsd: num0(r.official_price),
    discountText: str(r.discount_text),
    estimated: r.estimated === true || !hasPrice(r.our_price),
    quoteDefaults: isObj(r.quote_defaults) ? r.quote_defaults : null,
  }));
  const discount = Number(p?.discount);
  const entry: CatalogEntry = {
    id,
    name,
    profile: scrubProvider(str(c.profile)),
    kind,
    task: taskOf(c),
    family: str(c.familyName),
    vendor,
    tags: strs(c.tags),
    developer: id.includes("developer"),
    price: {
      category: str(p?.billing_category) || "unknown",
      label: scrubProvider(str(p?.billing_label)),
      lowestText: scrubProvider(str(p?.lowest_price_text)),
      discount: Number.isFinite(discount) ? discount : 1,
      rows,
      // E3: the page's billing explanation (what is billed — e.g. per output image), kept for model_info
      ...(explanationOf(p).length ? { explanation: explanationOf(p) } : {}),
    },
    schemaUrl: str(c.schema),
    exampleUrl: str(c.example) || null,
    readmeUrl: str(c.readme) || null,
    coverUrl: str(c.coverUrl) || null,
    ...(curated[id] ? { curated: curated[id] } : {}),
  };
  return entry;
}

const models = kept.map(mergeEntry).filter((e): e is CatalogEntry => !!e).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
report.pricingOnly = pricing.filter((p) => str(p.type) !== "chat" && !catById.has(str(p.id))).map((p) => str(p.id));
const ids = new Set(models.map((m) => m.id));
const curatedMissing = Object.keys(curated).filter((id) => !ids.has(id));

// ── price changes vs the previous snapshot ───────────────────────────────────────────────────────────────────
const prev: { syncedAt?: string; models?: CatalogEntry[] } | null = existsSync(SNAPSHOT) ? JSON.parse(readFileSync(SNAPSHOT, "utf8")) : null;
const priceChanges: string[] = [];
const added: string[] = [];
const removed: string[] = [];
if (prev?.models) {
  const before = new Map(prev.models.map((m) => [m.id, m]));
  for (const m of models) {
    const o = before.get(m.id);
    if (!o) {
      added.push(m.id);
      continue;
    }
    const was = new Map(o.price.rows.map((r) => [r.label, r]));
    const now = new Map(m.price.rows.map((r) => [r.label, r]));
    for (const [label, r] of now) {
      const w = was.get(label);
      if (!w) priceChanges.push(`${m.id} · ${label}: new tier $${r.usd} ${r.unit}`);
      else if (w.usd !== r.usd || w.unit !== r.unit) priceChanges.push(`${m.id} · ${label}: $${w.usd} ${w.unit} → $${r.usd} ${r.unit}`);
    }
    for (const label of was.keys()) if (!now.has(label)) priceChanges.push(`${m.id} · ${label}: tier gone`);
    if (o.price.category !== m.price.category) priceChanges.push(`${m.id}: billing ${o.price.category} → ${m.price.category}`);
  }
  for (const o of prev.models) if (!ids.has(o.id)) removed.push(o.id);
}

// ── 4. the schemas ───────────────────────────────────────────────────────────────────────────────────────────
const schemaFailed: string[] = [];
const unsupported: string[] = [];
const kindMismatch: string[] = [];
const unknownUi = new Map<string, string[]>();
const inputDrift: string[] = [];
const fixturesWritten: string[] = [];
const exampleFailed: string[] = [];
const ENDPOINT_KIND: Record<string, ModelKind> = { generateVideo: "video", generateImage: "image", generateAudio: "audio" };
const inputNames = (json: unknown): string[] => {
  const input = isObj(json) && isObj(json.components) && isObj(json.components.schemas) ? json.components.schemas.Input : null;
  return isObj(input) && isObj(input.properties) ? Object.keys(input.properties).sort() : [];
};
if (!DRY) {
  mkdirSync(join(FIX, "schemas"), { recursive: true });
  mkdirSync(join(FIX, "examples"), { recursive: true });
}
if (ONLY.size) {
  const missing = [...ONLY].filter((id) => !ids.has(id));
  if (missing.length) {
    console.error(`models:sync --only — not in the live catalog: ${missing.join(", ")}. Nothing written.`);
    process.exit(1);
  }
}
await pool(ONLY.size ? models.filter((m) => ONLY.has(m.id)) : models, 8, async (m) => {
  const got = m.schemaUrl ? await getJson(m.schemaUrl) : ({ ok: false, why: "no schema URL" } as const);
  if (!got.ok) {
    schemaFailed.push(`${m.id} (${got.why})`);
    unsupported.push(`${m.id}: no schema (${got.why})`);
    return;
  }
  const n = normalizeSchema(m, got.json);
  if (n.unsupported) unsupported.push(`${m.id}: ${n.unsupported}`);
  else if (ENDPOINT_KIND[n.endpoint] !== m.kind) kindMismatch.push(`${m.id}: ${m.kind === "image" ? "an" : "a"} ${m.kind} model whose schema submits to ${n.endpoint} (/${n.resultPath})`);
  for (const u of unknownUiComponents(got.json)) unknownUi.set(u, [...(unknownUi.get(u) ?? []), m.id]);
  if (!m.curated) return;
  const file = join(FIX, "schemas", `${slug(m.id)}.json`);
  if (existsSync(file)) {
    const was = inputNames(JSON.parse(readFileSync(file, "utf8")));
    const now = inputNames(got.json);
    const plus = now.filter((x) => !was.includes(x));
    const minus = was.filter((x) => !now.includes(x));
    if (plus.length || minus.length) inputDrift.push(`${m.id}: ${plus.map((x) => `+${x}`).concat(minus.map((x) => `-${x}`)).join(" ")}`);
  }
  if (!DRY) {
    writeFileSync(file, JSON.stringify(got.json, null, 2) + "\n");
    fixturesWritten.push(m.id);
  }
  if (m.exampleUrl) {
    const ex = await getJson(m.exampleUrl);
    if (!ex.ok) exampleFailed.push(`${m.id} (${ex.why})`);
    else if (!DRY) writeFileSync(join(FIX, "examples", `${slug(m.id)}.json`), JSON.stringify(ex.json, null, 2) + "\n");
  }
});

// ── 3. the snapshot ──────────────────────────────────────────────────────────────────────────────────────────
const syncedAt = ONLY.size && prev?.syncedAt ? prev.syncedAt : new Date().toISOString();
// --only: the previous records, the listed ones replaced by today's (a listed id new to the snapshot is added in order)
const written: CatalogEntry[] = ONLY.size && prev?.models
  ? [...prev.models.filter((o) => !ONLY.has(o.id)), ...models.filter((m) => ONLY.has(m.id))].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  : models;
if (!DRY) {
  writeFileSync(SNAPSHOT, `{"syncedAt":${JSON.stringify(syncedAt)},"models":[\n${written.map((m) => JSON.stringify(m)).join(",\n")}\n]}\n`);
}

// ── 5. the drift report ──────────────────────────────────────────────────────────────────────────────────────
const byKind = (k: ModelKind) => models.filter((m) => m.kind === k).length;
const section = (title: string, lines: string[], max = 40) => {
  console.log(`\n${title}: ${lines.length}`);
  lines.sort().slice(0, max).forEach((l) => console.log(`  ${l}`));
  if (lines.length > max) console.log(`  … +${lines.length - max} more`);
};
console.log(`DRIFT REPORT — ${syncedAt}${DRY ? " (dry run: nothing written)" : ""}`);
console.log(
  `catalog ${catalog.length} records (Text skipped: ${catalog.length - kept.length}) · pricing ${pricing.length} records · snapshot ${models.length} models ` +
    `(${byKind("video")} video · ${byKind("image")} image · ${byKind("audio")} audio · ${models.filter((m) => m.developer).length} developer · ` +
    `${models.filter((m) => m.task === "tools").length} tools)`,
);
console.log(`previous snapshot: ${prev?.syncedAt ?? "none (first sync)"}`);
section("ids in the catalog only (non-Text, no pricing record)", report.catalogOnly);
section("ids in the pricing list only (non-chat, not in the catalog)", report.pricingOnly);
section("names that differ (catalog displayName vs pricing name; the pricing name is kept)", report.renamed);
section("odd catalog types skipped", report.oddType);
section(`provider name kept out of the data (${report.scrubbedVendors} vendor slugs blanked; names)`, report.scrubbedNames);
section(`curated ids missing live (of ${Object.keys(curated).length})`, curatedMissing);
if (prev?.models) {
  section("models added since the previous snapshot", added);
  section("models removed since the previous snapshot", removed);
  section("price changes vs the previous snapshot", priceChanges);
} else console.log("\nprice changes vs the previous snapshot: — (no previous snapshot)");
section("curated inputs added / removed vs the saved fixtures", inputDrift);
section(
  "x-ui-component values the normaliser does not map (they fall back to the type rules)",
  [...unknownUi].map(([u, list]) => `"${u}" ×${list.length}: ${list.slice(0, 4).join(", ")}${list.length > 4 ? " …" : ""}`),
);
section("unsupported (listed, never run)", unsupported);
section("endpoint differs from the kind (kept: the schema's word)", kindMismatch);
console.log(`\nschemas: ${models.length - schemaFailed.length} read, ${schemaFailed.length} failed · curated fixtures ${DRY ? "not written (dry)" : `written: ${fixturesWritten.length}`}` +
  `${exampleFailed.length ? ` · examples failed: ${exampleFailed.join(", ")}` : ""}`);
if (!DRY) console.log(`snapshot → ${SNAPSHOT.replace(ROOT + "/", "")}${ONLY.size ? ` (--only: ${[...ONLY].join(", ")} refreshed; the other ${written.length - ONLY.size} records as they were)` : ""}`);
if (curatedMissing.length) process.exitCode = 1;
