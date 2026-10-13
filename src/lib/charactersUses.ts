// What a character picture can be FOR (Hairline U5, 2026-10-12 — README §6 "References": "Main · every model",
// "For Nano Banana 2", "Main · Wan 3.0", "For Qwen 2.1"; docs/HAIRLINE_PLAN.md D8; E2's `for_use`). SERVER ONLY (the
// catalog reads its snapshot from disk).
//   forUseName(tag): the words a tag shows as — 'any' → null (every model), 'video' → "videos", 'image' → "pictures",
//     a GPU worker → its title without the trailing " swap" ("Qwen 2.1 swap" → "Qwen 2.1"), a model family (the
//     first two "/" segments of a three-segment id: 'google/nano-banana-2') → the words its models' names share
//     ("Nano Banana 2"), an exact model id → its name; the catalog's "Wan-3.0-Prime" spelling reads "Wan 3.0 Prime".
//     An unknown tag → the tag itself.
//   forUseOptions(): what the tile menu offers — the kinds, the GPU workers, then the curated video / image models as
//     families, in the curated order.

import { listCatalog } from "@/lib/models/catalog";
import { RUNPOD_WORKERS } from "@/lib/workflows/runpodWorkers";
import type { CatalogEntry } from "@/lib/models/types";

export type UseOption = { tag: string; name: string };

/** 'alibaba/wan-3.0-prime/reference-to-video' → 'alibaba/wan-3.0-prime'; a two-segment id is its own family. */
export const familyOfId = (id: string): string => {
  const parts = id.split("/");
  return parts.length >= 3 ? parts.slice(0, 2).join("/") : id;
};

/** "Wan-3.0-Prime" → "Wan 3.0 Prime" (a hyphen between two word characters becomes a space). */
export const prettyModelName = (s: string): string => s.replace(/(?<=[A-Za-z0-9.])-(?=[A-Za-z0-9])/g, " ").replace(/\s+/g, " ").trim();

/** The leading words every name shares ("Nano Banana 2 Edit", "Nano Banana 2 Text-to-Image" → "Nano Banana 2"). */
export function sharedWords(names: readonly string[]): string {
  if (!names.length) return "";
  const split = names.map((n) => n.trim().split(/\s+/));
  const out: string[] = [];
  for (let i = 0; i < split[0].length; i++) {
    const w = split[0][i];
    if (split.every((ws) => ws[i] === w)) out.push(w);
    else break;
  }
  return out.join(" ");
}

/** The family's name from its entries: their shared words, else the first entry's name. */
export function familyName(entries: readonly Pick<CatalogEntry, "name">[]): string {
  const shared = sharedWords(entries.map((e) => e.name));
  return prettyModelName(shared || entries[0]?.name || "");
}

export const workerUseName = (title: string): string => title.replace(/\s+swap$/i, "").trim();

function catalogAll(): CatalogEntry[] {
  return listCatalog({ all: true });
}

export function forUseName(tag: string, catalog: readonly CatalogEntry[] = catalogAll()): string | null {
  const t = tag.trim();
  const low = t.toLowerCase();
  if (!t || low === "any") return null;
  if (low === "video") return "videos";
  if (low === "image") return "pictures";
  const worker = Object.values(RUNPOD_WORKERS).find((w) => w.id.toLowerCase() === low);
  if (worker) return workerUseName(worker.title);
  const exact = catalog.find((e) => e.id.toLowerCase() === low);
  if (exact) return prettyModelName(exact.name);
  const fam = catalog.filter((e) => e.id.toLowerCase().startsWith(`${low}/`));
  if (fam.length) return familyName(fam);
  return t;
}

export function forUseOptions(): UseOption[] {
  const all = catalogAll();
  const out: UseOption[] = [
    { tag: "video", name: "videos" },
    { tag: "image", name: "pictures" },
    ...Object.values(RUNPOD_WORKERS).map((w) => ({ tag: w.id, name: workerUseName(w.title) })),
  ];
  const seen = new Set(out.map((o) => o.tag));
  for (const e of listCatalog()) {
    if ((e.kind !== "video" && e.kind !== "image") || e.task === "tools") continue;
    const fam = familyOfId(e.id);
    if (seen.has(fam)) continue;
    seen.add(fam);
    const members = all.filter((x) => x.id === fam || x.id.startsWith(`${fam}/`));
    out.push({ tag: fam, name: fam === e.id ? prettyModelName(e.name) : familyName(members) });
  }
  return out;
}
