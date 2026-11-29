// When each Atlas Cloud model was added (PG1, Adam 2026-11-29: "the official date, either when Atlas added the model or
// when it was released"). The provider's model list carries no date; its static files do: a HEAD on the model's cover
// (static.atlascloud.ai/uploads/models/<uuid>), its schema and its readme answers `Last-Modified`. The model's date =
// the EARLIEST of the three (a schema edited later moves its own header, never the cover's). Read-only, free, no key.
// The store: src/lib/models/added.json { "<id>": "YYYY-MM-DD" } — one id per line, sorted; an id with no date is absent
// (never a made-up day). A date once stored never changes.
//   readAdded() / writeAdded(store)          the file
//   headDay(url)                             one HEAD → "YYYY-MM-DD" (UTC) of its Last-Modified, or null
//   providerDayOf(entry)                     the earliest of the cover / schema / readme headers, or null
//   stampNew(entries, store, opts)           the ids missing from the store: the provider's day, else `fallback(id)`
// Used by scripts/models-catalog-sync.mts (new ids, every sync) and scripts/models-added.mts (the one-time backfill).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ATLAS_UA } from "@/lib/atlas";

export const ADDED_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "src/lib/models/added.json");
export type AddedStore = Record<string, string>;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function readAdded(file = ADDED_FILE): AddedStore {
  if (!existsSync(file)) return {};
  const raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  const out: AddedStore = {};
  for (const [id, d] of Object.entries(raw)) if (typeof d === "string" && DAY.test(d)) out[id] = d;
  return out;
}

export function writeAdded(store: AddedStore, file = ADDED_FILE): void {
  const ids = Object.keys(store).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  writeFileSync(file, `{\n${ids.map((id) => `${JSON.stringify(id)}:${JSON.stringify(store[id])}`).join(",\n")}\n}\n`);
}

/** a HEAD on one static file → the UTC day of its Last-Modified ("2026-11-05"), null on any failure */
export async function headDay(url: string | null | undefined, timeoutMs = 10_000): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { method: "HEAD", headers: { "User-Agent": ATLAS_UA }, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    const lm = res.headers.get("last-modified");
    const t = lm ? Date.parse(lm) : NaN;
    return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
  } catch {
    return null;
  }
}

type Dated = { id: string; coverUrl?: string | null; schemaUrl?: string | null; readmeUrl?: string | null };

/** the earliest Last-Modified day among the model's cover, schema and readme (null = none answered one) */
export async function providerDayOf(e: Dated): Promise<string | null> {
  const days = (await Promise.all([headDay(e.coverUrl), headDay(e.schemaUrl), headDay(e.readmeUrl)])).filter((d): d is string => !!d);
  return days.length ? days.sort()[0] : null;
}

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}

/** Dates the entries the store lacks (a stored date is never changed): the provider's day (≈ 8 models at a time, three
 *  HEADs each), else `fallback(id)` (null = no date). Returns the new store and how each new id was dated. */
export async function stampNew(
  entries: readonly Dated[],
  store: AddedStore,
  opts: { fallback?: (id: string) => string | null; parallel?: number } = {},
): Promise<{ store: AddedStore; header: string[]; fallback: string[]; none: string[] }> {
  const next: AddedStore = { ...store };
  const header: string[] = [];
  const fell: string[] = [];
  const none: string[] = [];
  const todo = entries.filter((e) => !next[e.id]);
  await pool(todo, opts.parallel ?? 8, async (e) => {
    const d = await providerDayOf(e);
    if (d) {
      next[e.id] = d;
      header.push(e.id);
      return;
    }
    const f = opts.fallback?.(e.id) ?? null;
    if (f) {
      next[e.id] = f;
      fell.push(e.id);
    } else none.push(e.id);
  });
  return { store: next, header: header.sort(), fallback: fell.sort(), none: none.sort() };
}
