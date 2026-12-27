// Models catalog sync (docs/MODELS.md §3 A, 2026-10-06 — Daniel: "everything that's available should be on
// Realstagram … for the agent, through the MCP"). Read-only and free: the provider's two PUBLIC lists (no key;
// ATLAS_UA or Cloudflare answers 403) and its static schema / example files. Nothing paid, nothing sent.
//   (QP1, 2026-10-21: the pricing record → ModelPrice lives in src/lib/models/pricingList.ts, shared with the daily
//   task src/trigger/modelPrices.ts that keeps the prices fresh in the model_prices table — the snapshot stays the
//   goldens' and the offline copy, and the curated set / schemas / names are still this script's job.)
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
//   MS2 (2026-12-19, docs/changes/2026-12-19-models-sync-withdrawn-ms2.md): a curated model the provider WITHDREW (in
//      curated.json, gone from its list) leaves curated.json and its live fixtures in the same run, and the run stays
//      green — it had turned every daily sync red since 12-13 (Flux 2 Pro), so no new model reached the app. More than
//      WITHDRAWN_MAX of them at once reads as a broken list: nothing is written, the run fails.
//   npm run models:sync             write the snapshot + fixtures, print the report
//   npm run models:sync -- --dry    print the report only (writes nothing)
//   npm run models:sync -- --only=<id>,<id>   (E3, 2026-10-12) refresh ONLY those records (+ their curated fixtures) in
//                                   the committed snapshot; every other record and the snapshot's syncedAt stay as they
//                                   were (adding a curated model without taking a whole catalog's drift along)
//   npm run models:sync -- --mirror=<dir>   read every URL from <dir>/<host><path> instead of the network
//                                   (a machine whose network cannot reach the provider: mirror the files elsewhere first,
//                                   e.g. with curl, keeping that layout; everything else is the same run)
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ATLAS_UA } from "@/lib/atlas";
import { PRICING_LIST_URL, priceFromRecord } from "@/lib/models/pricingList";
import { namesProvider, normalizeSchema, scrubProvider, scrubProviderName, unknownUiComponents } from "@/lib/models/schema";
// PV1 (2026-10-30): the snapshot stores its entries without `provider` (catalog.ts sets it at load)
import type { SnapshotEntry as CatalogEntry, ModelKind } from "@/lib/models/types";
import { readAdded, stampNew, writeAdded } from "./models-added-lib.mjs";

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
const MIRROR = process.argv.find((a) => a.startsWith("--mirror="))?.slice("--mirror=".length) || null;
const slug = (id: string) => id.replaceAll("/", "-");

async function getJson(url: string, timeoutMs = 20_000): Promise<{ ok: true; json: unknown } | { ok: false; why: string }> {
  if (MIRROR) {
    const u = new URL(url);
    try {
      return { ok: true, json: JSON.parse(await readFile(join(MIRROR, u.host, u.pathname), "utf8")) };
    } catch (e) {
      return { ok: false, why: `not in the mirror (${e instanceof Error ? e.message.split("\n")[0] : String(e)})` };
    }
  }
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
// the pricing list takes ≈ 26 s to answer (measured 2026-12-27; the 20 s default had failed every run since 12-25)
const [catRes, priceRes] = await Promise.all([getJson(`${API}/models`), getJson(PRICING_LIST_URL, 90_000)]);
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
    // QP1 (2026-10-21): the price as src/lib/models/pricingList.ts builds it — the daily task (src/trigger/modelPrices.ts)
    // builds the same into the model_prices table
    price: priceFromRecord(p, c),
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
/** MS2: withdrawn curated models a run takes out at once; more reads as a broken list (the provider's, not its catalog) */
const WITHDRAWN_MAX = Math.max(3, Math.ceil(Object.keys(curated).length / 10));
if (curatedMissing.length > WITHDRAWN_MAX) {
  console.error(`models:sync — ${curatedMissing.length} curated models are missing from the provider's list at once (more than ${WITHDRAWN_MAX}): read as a broken list. Nothing written.\n  ${curatedMissing.join("\n  ")}`);
  process.exit(1);
}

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

// ── 3b. the added dates (PG1, 2026-11-29 — scripts/models-added-lib.mts): a model NEW to the snapshot gets the earliest
// Last-Modified of its cover / schema / readme, else today (the day it reached our catalog). A stored date never
// changes; a model already in the previous snapshot is never dated here (the backfill's undated ids stay undated). Not
// in a dry run; a mirror has no headers, so its new ids get today.
const prevIds = new Set((prev?.models ?? []).map((m) => m.id));
const fresh = prev?.models ? written.filter((m) => !prevIds.has(m.id)) : [];
const today = syncedAt.slice(0, 10);
const dated = DRY ? null : await stampNew(MIRROR ? [] : fresh, readAdded(), { fallback: () => today });
if (dated && MIRROR) for (const m of fresh) if (!dated.store[m.id]) { dated.store[m.id] = today; dated.fallback.push(m.id); }
// MU1 (2026-12-11): a model the provider removed leaves added.json too (the store = dates of snapshot models only;
// models:golden checks it — a removal had turned every daily sync red since 11-30)
const keptIds = new Set(written.map((m) => m.id));
const gone = dated ? Object.keys(dated.store).filter((id) => !keptIds.has(id)) : [];
if (dated) for (const id of gone) delete dated.store[id];
if (dated && (dated.header.length || dated.fallback.length || gone.length)) writeAdded(dated.store);

// ── 3c. MS2 (2026-12-19): the curated models the provider withdrew leave curated.json and their live fixtures (the
// fixtures follow the curated set; a golden that tests our code on one reads its frozen copy, fixtures/models/frozen/).
// Not in a dry run, not with --only (that run touches only the ids it names).
const withdrawn = DRY || ONLY.size ? [] : curatedMissing;
if (withdrawn.length) {
  const left = Object.fromEntries(Object.entries(curated).filter(([id]) => !withdrawn.includes(id)));
  writeFileSync(CURATED, JSON.stringify(left, null, 1) + "\n");
  for (const id of withdrawn) for (const dir of ["schemas", "examples"]) rmSync(join(FIX, dir, `${slug(id)}.json`), { force: true });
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
section(
  `curated ids missing live (of ${Object.keys(curated).length}) — withdrawn by the provider${withdrawn.length ? ": taken out of curated.json and their fixtures" : ""}`,
  curatedMissing,
);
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
if (dated) console.log(`added dates → src/lib/models/added.json: ${dated.header.length} new by header, ${dated.fallback.length} new as of today${dated.fallback.length ? ` (${dated.fallback.join(", ")})` : ""}, ${gone.length} removed`);
if (withdrawn.length) console.log(`curated → src/lib/models/curated.json: ${withdrawn.length} withdrawn taken out (${withdrawn.join(", ")})`);
