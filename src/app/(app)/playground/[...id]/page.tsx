// The Playground — one model /playground/<id> (slice U4, 2026-10-12 — Hairline README §5; the page is
// src/components/playground/ModelPage.tsx, its sheet playground.css loaded here). The id is the one the product shows
// (catalogView.displayIdOf — the catalog's id, the provider's own models as "realstagram/…"); a catalog id that differs
// from it is redirected to it.
// The entry and its versions (the catalog's twins) are read here from the committed snapshot, so the page paints its
// breadcrumb, versions and price at once; an id the catalog does not hold → the catalogue. Shell + auth: (app)/layout.tsx.
// AR4 (2026-10-24): the twin's "for" line is read here too (it needs the whole catalog's twins).
// PV1 (2026-10-30): /playground/llm/<model id> = a chat model's page (src/components/playground/LlmModelPage.tsx) — the
// entry read from the one catalog (src/lib/models/unified.ts listUnified, OpenRouter's every listable model); an id it does
// not hold → the catalogue.

import { redirect } from "next/navigation";
import "@/components/playground/playground.css";
import ModelPage from "@/components/playground/ModelPage";
import LlmModelPage from "@/components/playground/LlmModelPage";
import { listCatalog } from "@/lib/models/catalog";
import { listUnified } from "@/lib/models/unified";
import { isLlmEntry } from "@/lib/models/types";
import { displayIdOf, entryOfDisplayId, forLineOf, modelHref, twinCountsOf, versionsOf } from "@/components/playground/catalogView";

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export default async function PlaygroundModelPage({ params }: { params: Promise<{ id: string[] }> }) {
  const { id } = await params;
  const parts = (id ?? []).map(decode);
  // PV1: a chat model's page
  if (parts[0] === "llm" && parts.length > 1) {
    const modelId = parts.slice(1).join("/");
    const llm = listUnified({ all: true, providers: ["openrouter"] }).find((e) => isLlmEntry(e) && e.modelId === modelId);
    if (!llm || !isLlmEntry(llm)) redirect("/playground");
    return <LlmModelPage key={llm.id} entry={llm} />;
  }
  const shown = parts.join("/");
  const all = listCatalog({ all: true });
  const entry = entryOfDisplayId(shown, all);
  if (!entry) redirect("/playground");
  // a catalog id that names the provider (its own models) → the id the product shows
  if (shown !== displayIdOf(entry)) redirect(modelHref(entry));
  // a client component only takes plain data: the entries as they are (the snapshot's JSON)
  // AR4: a twin's "for" line (what this version is for — over the whole catalog's twins)
  return <ModelPage key={entry.id} entry={entry} versions={versionsOf(entry, all)} forLine={forLineOf(entry, twinCountsOf(all))} />;
}
