// The Playground — one model /playground/<id> (slice U4, 2026-10-12 — Hairline README §5; the page is
// src/components/playground/ModelPage.tsx, its sheet playground.css loaded here). The id is the one the product shows
// (catalogView.displayIdOf — the catalog's id, the provider's own models as "realstagram/…"); a catalog id that differs
// from it is redirected to it.
// The entry and its versions (the catalog's twins) are read here from the committed snapshot, so the page paints its
// breadcrumb, versions and price at once; an id the catalog does not hold → the catalogue. Shell + auth: (app)/layout.tsx.

import { redirect } from "next/navigation";
import "@/components/playground/playground.css";
// M1 (2026-10-16): the "Do manually" Outfit row is the Copy sheet's control (Auto · Pick… · Own clothes · None)
import "@/components/trending/copy/copySheet.css";
import ModelPage from "@/components/playground/ModelPage";
import { listCatalog } from "@/lib/models/catalog";
import { displayIdOf, entryOfDisplayId, modelHref, versionsOf } from "@/components/playground/catalogView";

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export default async function PlaygroundModelPage({ params }: { params: Promise<{ id: string[] }> }) {
  const { id } = await params;
  const shown = (id ?? []).map(decode).join("/");
  const all = listCatalog({ all: true });
  const entry = entryOfDisplayId(shown, all);
  if (!entry) redirect("/playground");
  // a catalog id that names the provider (its own models) → the id the product shows
  if (shown !== displayIdOf(entry)) redirect(modelHref(entry));
  // a client component only takes plain data: the entries as they are (the snapshot's JSON)
  return <ModelPage key={entry.id} entry={entry} versions={versionsOf(entry, all)} />;
}
