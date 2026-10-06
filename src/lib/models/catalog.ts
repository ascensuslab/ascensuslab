// Models — the catalog: every model the provider offers (the committed snapshot, `npm run models:sync`) and the
// curated set for our vertical (src/lib/models/curated.json), with each model's inputs read lazily from its
// published schema (docs/MODELS.md §3 A, 2026-10-06 — Daniel: "full access to every tool that's available … just
// what we're interested in — AI influencers and content like that"). SERVER ONLY (fetch, fs); the page reads it
// through GET /api/models and /api/models/info, the MCP tools and the run core import it.
//   listCatalog({ all?, vertical?, kind?, query? }) — the curated set in curated.json's order by default (an id
//       the snapshot lacks is skipped: the golden's drift gate catches it); `all` = the whole snapshot (sorted by
//       id); `kind` video | image | audio | "tools" (the task); `query` = every word found in the id / name /
//       family / tags, any case. curated.json is overlaid at load, so a curation change needs no sync.
//   getCatalogEntry(id) · snapshotSyncedAt() ("prices as of")
//   getModel(id) — the entry + normalizeSchema(the schema) + the example's inputs: fetched on first use (10 s
//       each, ATLAS_UA), kept in-process 24 h. When the schema cannot be fetched, the saved fixture
//       (scripts/fixtures/models/schemas/<slug>.json — local and the goldens; not deployed) stands in, kept 5 min
//       only; neither → null and one logged line.
//   getModelReadme(id) — the model's readme, ≤ 2,000 chars, the provider's name scrubbed; null when unreadable.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ATLAS_UA } from "@/lib/atlas";
import snapshotJson from "./catalog.snapshot.json";
import curatedJson from "./curated.json";
import { exampleInputsFrom, normalizeSchema, scrubProvider } from "./schema";
import type { CatalogEntry, CatalogModel, ModelKind } from "./types";

type Snapshot = { syncedAt: string; models: CatalogEntry[] };
type Curated = Record<string, NonNullable<CatalogEntry["curated"]>>;
const SNAPSHOT = snapshotJson as unknown as Snapshot;
const CURATED = curatedJson as unknown as Curated;

/** the snapshot's entries with curated.json overlaid (the file is the source of truth for the curation) */
const ENTRIES: CatalogEntry[] = SNAPSHOT.models.map((m) => {
  const { curated: _snap, ...rest } = m;
  void _snap;
  const c = CURATED[m.id];
  return c ? { ...rest, curated: c } : rest;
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

export const getCatalogEntry = (id: string): CatalogEntry | null => BY_ID.get(id) ?? null;
export const snapshotSyncedAt = (): string => SNAPSHOT.syncedAt;

// ── the lazily read schema / example / readme ────────────────────────────────────────────────────────────────
const DAY_MS = 24 * 60 * 60 * 1000;
const FALLBACK_MS = 5 * 60 * 1000;
const FETCH_MS = 10_000;
export const README_MAX_CHARS = 2000;

const modelCache = new Map<string, { until: number; model: CatalogModel }>();
const readmeCache = new Map<string, { until: number; text: string | null }>();

async function fetchText(url: string): Promise<{ ok: true; text: string } | { ok: false; why: string }> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": ATLAS_UA }, cache: "no-store", signal: AbortSignal.timeout(FETCH_MS) });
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
  const entry = getCatalogEntry(id);
  if (!entry) return null;
  const hit = modelCache.get(id);
  if (hit && hit.until > Date.now()) return hit.model;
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
  // curated.json's own `example` wins over the provider's (2026-10-06 — theirs can name the provider, e.g. ElevenLabs')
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
  modelCache.set(id, { until: Date.now() + ttl, model });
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
