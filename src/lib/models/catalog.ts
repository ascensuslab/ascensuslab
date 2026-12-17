// Models — the catalog (docs/MODELS.md): every model the provider offers (the committed snapshot, `npm run
// models:sync`) and the curated set (src/lib/models/curated.json), with each model's inputs read lazily from its
// published schema. SERVER ONLY (fetch, fs).
//   listCatalog({ all?, vertical?, kind?, query? }) — the curated set in curated.json's order by default (an id the
//       snapshot lacks is skipped: the golden's drift gate catches it); `all` = the whole snapshot (sorted by id);
//       `kind` video | image | audio | "tools" (the task); `query` = every word found in the id / name / family / tags,
//       any case. curated.json is overlaid at load, so a curation change needs no sync.
//   getCatalogEntry(id) · snapshotSyncedAt() ("prices as of" — the newest of the snapshot and the daily rows)
//   refreshPrices() — the daily task's model_prices rows newer than the snapshot overlay its prices (10 min
//       in-process; the table absent → the snapshot, never an error); overlayPrice(entry, row, at) is the rule.
//   getModel(id) — the entry + normalizeSchema(the schema) + the example's inputs: fetched on first use (10 s each,
//       ATLAS_UA), kept in-process 24 h. When the schema cannot be fetched, the saved fixture
//       (scripts/fixtures/models/schemas/<slug>.json — local and the goldens; not deployed) stands in, kept 5 min
//       only; neither → null and one logged line.
//   getModelReadme(id) — the model's readme, ≤ 2,000 chars, the provider's name scrubbed; null when unreadable.
// Every entry carries `provider: "atlas"` (set at load); the Playground's list over every provider is
// src/lib/models/unified.ts (listUnified).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ATLAS_UA } from "@/lib/atlas";
import snapshotJson from "./catalog.snapshot.json";
import addedJson from "./added.json";
import curatedJson from "./curated.json";
import { exampleInputsFrom, normalizeSchema, scrubProvider } from "./schema";
import type { CatalogEntry, CatalogModel, ModelKind, ModelPrice, SnapshotEntry } from "./types";

type Snapshot = { syncedAt: string; models: SnapshotEntry[] };
type Curated = Record<string, NonNullable<CatalogEntry["curated"]>>;
const SNAPSHOT = snapshotJson as unknown as Snapshot;
const CURATED = curatedJson as unknown as Curated;

/** the snapshot's entries with curated.json overlaid (the file is the source of truth for the curation) and the
 *  provider that serves them (every media model is Atlas Cloud's) */
const ADDED = addedJson as Record<string, string>;
/** VX2 (2026-12-17, Bartolic: "Can you just remove vid from everywhere?"): VEED's models (veed/lipsync, Fabric) are left
 *  out of the catalog, so no Playground page, picker or Show all models offers them and a run of one is refused as an
 *  unknown model. The snapshot keeps them on purpose: the sync then never reports them as new. */
export const isRemovedModel = (id: string): boolean => /^veed\//i.test(id);
const ENTRIES: CatalogEntry[] = SNAPSHOT.models.filter((m) => !isRemovedModel(m.id)).map((m) => {
  const { curated: _snap, ...rest } = m;
  void _snap;
  const c = CURATED[m.id];
  // PG1: the day the provider added it (src/lib/models/added.json), when known
  const added = ADDED[m.id] ? { added: ADDED[m.id] } : {};
  return c ? { provider: "atlas" as const, ...rest, ...added, curated: c } : { provider: "atlas" as const, ...rest, ...added };
});
const BY_ID = new Map(ENTRIES.map((e) => [e.id, e]));
const CURATED_LIST: CatalogEntry[] = Object.keys(CURATED).flatMap((id) => {
  const e = BY_ID.get(id);
  return e ? [e] : [];
});

export const MODEL_KINDS: readonly ModelKind[] = ["video", "image", "audio"];
/** the list's `kind` filter: a model kind, or "tools" (the task) */
export const isCatalogKind = (v: unknown): v is ModelKind | "tools" =>
  v === "tools" || (typeof v === "string" && (MODEL_KINDS as readonly string[]).includes(v));

export type ListOptions = { all?: boolean; vertical?: string; kind?: string; query?: string };

export function listCatalog(opts: ListOptions = {}): CatalogEntry[] {
  let list = opts.all ? ENTRIES : CURATED_LIST;
  if (overlay.rows.size) list = list.map((e) => withPrice(e)!);
  const vertical = opts.vertical?.trim().toLowerCase();
  if (vertical) list = list.filter((e) => e.curated?.vertical.some((v) => v.toLowerCase() === vertical));
  const kind = opts.kind?.trim().toLowerCase();
  if (kind) list = list.filter((e) => (kind === "tools" ? e.task === "tools" : e.kind === kind));
  const words = (opts.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length) {
    list = list.filter((e) => {
      const hay = [e.id, e.name, e.family, ...e.tags].join(" ").toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }
  return list;
}

export const getCatalogEntry = (id: string): CatalogEntry | null => withPrice(BY_ID.get(id) ?? null);
/** "prices as of": the newest of the snapshot's syncedAt and the daily task's rows that overlay it */
export const snapshotSyncedAt = (): string => (overlay.newest && overlay.newest > SNAPSHOT.syncedAt ? overlay.newest : SNAPSHOT.syncedAt);

// ── the prices kept fresh — the daily task's rows (model_prices, src/trigger/modelPrices.ts) ──
// An entry's price = its model_prices row when that row is NEWER than the snapshot's syncedAt, else the snapshot's. The
// rows are read in ONE select, kept in-process 10 min (refreshPrices — awaited by getModel, the list route and the
// MCP's list_models; the sync getters use what was last read). The table missing / empty / unreadable → the snapshot,
// one logged line, never an error. The curated set, the schemas and the names stay the snapshot's.
export type PriceOverlayRow = { model_id: string; price: ModelPrice; price_version?: string | null; synced_at: string };
const PRICES_TTL_MS = 10 * 60 * 1000;
let overlay: { until: number; rows: Map<string, PriceOverlayRow>; newest: string | null } = { until: 0, rows: new Map(), newest: null };
let refreshing: Promise<void> | null = null;

const isPrice = (v: unknown): v is ModelPrice =>
  !!v && typeof v === "object" && Array.isArray((v as ModelPrice).rows) && typeof (v as ModelPrice).category === "string";

/** The price an entry shows: the row's when it is newer than the snapshot (and a ModelPrice), else the entry's. Pure. */
export function overlayPrice(entry: Pick<CatalogEntry, "price">, row: Pick<PriceOverlayRow, "price" | "synced_at"> | null | undefined, snapshotAt: string): ModelPrice {
  if (!row || !isPrice(row.price) || typeof row.synced_at !== "string") return entry.price;
  const at = Date.parse(row.synced_at);
  const snap = Date.parse(snapshotAt);
  return Number.isFinite(at) && (!Number.isFinite(snap) || at > snap) ? row.price : entry.price;
}
function withPrice(e: CatalogEntry | null): CatalogEntry | null {
  if (!e || !overlay.rows.size) return e;
  const row = overlay.rows.get(e.id);
  if (!row) return e;
  const price = overlayPrice(e, row, SNAPSHOT.syncedAt);
  return price === e.price ? e : { ...e, price };
}

/** the default reader: the service role's one select (a dynamic import — the goldens and scripts run without it) */
async function readPriceRows(): Promise<PriceOverlayRow[] | null> {
  // no database configured (a script, a golden): the snapshot, quietly
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const { createAdminClient } = await import("@/lib/supabase/server");
  const { data, error } = await createAdminClient().from("model_prices").select("model_id, price, price_version, synced_at").gt("synced_at", SNAPSHOT.syncedAt);
  if (error) throw new Error(error.message);
  return (data ?? []) as PriceOverlayRow[];
}

/** Read the daily task's rows when the in-process copy is older than 10 min (`force` = now). Never throws. */
export async function refreshPrices(opts: { force?: boolean; read?: () => Promise<PriceOverlayRow[] | null> } = {}): Promise<void> {
  if (!opts.force && overlay.until > Date.now()) return;
  if (refreshing) return refreshing;
  refreshing = (async () => {
    let rows: PriceOverlayRow[] = [];
    try {
      rows = (await (opts.read ?? readPriceRows)()) ?? [];
    } catch (e) {
      console.warn(`[models] the price rows could not be read (${e instanceof Error ? e.message : String(e)}) — the snapshot's prices stand`);
      rows = [];
    }
    const map = new Map<string, PriceOverlayRow>();
    let newest: string | null = null;
    for (const r of rows) {
      if (!r || typeof r.model_id !== "string" || !isPrice(r.price) || typeof r.synced_at !== "string") continue;
      if (!(Date.parse(r.synced_at) > Date.parse(SNAPSHOT.syncedAt))) continue;
      map.set(r.model_id, r);
      const iso = new Date(r.synced_at).toISOString();
      if (!newest || iso > newest) newest = iso;
    }
    overlay = { until: Date.now() + PRICES_TTL_MS, rows: map, newest };
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}
/** tests only: forget the rows */
export function clearPriceOverlay(): void {
  overlay = { until: 0, rows: new Map(), newest: null };
}

// ── the lazily read schema / example / readme ──
const DAY_MS = 24 * 60 * 60 * 1000;
const FALLBACK_MS = 5 * 60 * 1000;
const FETCH_MS = 10_000;
export const README_MAX_CHARS = 2000;

const modelCache = new Map<string, { until: number; model: CatalogModel; price: CatalogEntry["price"] }>();
const readmeCache = new Map<string, { until: number; text: string | null }>();

/** a provider file (schema / example / readme) — through the platform's shared fetch cache for a day (OP4b): a new
 *  instance's model card and readme no longer fetch the provider again. The files are public and change rarely; prices
 *  are not in them (the price overlay is read apart). Inside pickerSpecs' unstable_cache Next forces no-store, so the
 *  Studio's specs build gains nothing from it (pickerSpecs.ts keeps the built answer itself). A 200 whose body is not
 *  JSON is kept for the day too (it was asked again before); a non-200 is never kept. */
async function fetchText(url: string): Promise<{ ok: true; text: string } | { ok: false; why: string }> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": ATLAS_UA }, next: { revalidate: DAY_MS / 1000 }, signal: AbortSignal.timeout(FETCH_MS) });
    if (!res.ok) return { ok: false, why: `HTTP ${res.status}` };
    return { ok: true, text: await res.text() };
  } catch (e) {
    return { ok: false, why: e instanceof Error ? e.message : String(e) };
  }
}
async function fetchJson(url: string | null): Promise<{ ok: true; json: unknown } | { ok: false; why: string }> {
  if (!url) return { ok: false, why: "no URL" };
  const got = await fetchText(url);
  if (!got.ok) return got;
  try {
    return { ok: true, json: JSON.parse(got.text) };
  } catch {
    return { ok: false, why: "not JSON" };
  }
}

/** the saved fixture (scripts/fixtures/models/<dir>/<slug>.json) — present locally, not in a deployment */
function readFixture(dir: "schemas" | "examples", id: string): unknown | null {
  try {
    const file = join(/*turbopackIgnore: true*/ process.cwd(), "scripts", "fixtures", "models", dir, `${id.replaceAll("/", "-")}.json`);
    return JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8"));
  } catch {
    return null;
  }
}

/** The model with its inputs normalised, its example and its unsupported reason — or null (unknown id, or its
 *  schema unreadable live and not saved). */
export async function getModel(id: string): Promise<CatalogModel | null> {
  await refreshPrices();
  const entry = getCatalogEntry(id);
  if (!entry) return null;
  const hit = modelCache.get(id);
  if (hit && hit.until > Date.now()) return hit.price === entry.price ? hit.model : { ...hit.model, price: entry.price };
  const [schema, example] = await Promise.all([fetchJson(entry.schemaUrl), fetchJson(entry.exampleUrl)]);
  let json: unknown = schema.ok ? schema.json : null;
  let ttl = DAY_MS;
  if (!schema.ok) {
    json = readFixture("schemas", id);
    ttl = FALLBACK_MS;
    if (json === null) {
      console.warn(`[models] ${id}: the schema could not be read (${schema.why}) and no saved copy holds it`);
      return null;
    }
  }
  const n = normalizeSchema(entry, json);
  // curated.json's own `example` wins over the provider's (theirs can name the provider)
  const own = (CURATED[id] as { example?: Record<string, unknown> } | undefined)?.example;
  const exampleJson = own ? { examples: [{ inputs: own }] } : example.ok ? example.json : readFixture("examples", id);
  const model: CatalogModel = {
    ...entry,
    endpoint: n.endpoint,
    resultPath: n.resultPath,
    fields: n.fields,
    exampleInputs: exampleInputsFrom(n.fields, exampleJson),
    ...(n.unsupported ? { unsupported: n.unsupported } : {}),
  };
  modelCache.set(id, { until: Date.now() + ttl, model, price: entry.price });
  return model;
}

/** The model's readme (markdown), the provider's name scrubbed, cut at ≤ 2,000 chars on a line end — or null. */
export async function getModelReadme(id: string): Promise<string | null> {
  const entry = getCatalogEntry(id);
  if (!entry?.readmeUrl) return null;
  const hit = readmeCache.get(id);
  if (hit && hit.until > Date.now()) return hit.text;
  const got = await fetchText(entry.readmeUrl);
  if (!got.ok) {
    readmeCache.set(id, { until: Date.now() + FALLBACK_MS, text: null });
    return null;
  }
  readmeCache.set(id, { until: Date.now() + DAY_MS, text: trimReadme(scrubProvider(got.text)) });
  return readmeCache.get(id)!.text;
}

/** ≤ README_MAX_CHARS: cut on the last line end past the halfway mark, "…" appended */
export function trimReadme(text: string): string | null {
  const t = text.replace(/\r\n/g, "\n").trim();
  if (!t) return null;
  if (t.length <= README_MAX_CHARS) return t;
  const head = t.slice(0, README_MAX_CHARS - 2);
  const nl = head.lastIndexOf("\n");
  return `${(nl > README_MAX_CHARS / 2 ? head.slice(0, nl) : head).trimEnd()}\n…`;
}

/** tests only: forget what getModel / getModelReadme cached */
export function clearModelCache(): void {
  modelCache.clear();
  readmeCache.clear();
}
