// CT9 (2026-12-05, docs/changes/2026-12-05-ct9-open-output.md) — `/o/<labId>` (labId = `<generation uuid>:<media index>`,
// the Content Tracker's key for one output; the colon raw or %3A): the CT card's "Open in Ascensus Lab" lands here and is
// sent on to the page that already shows the output and how it was made (src/lib/ctExport/open.ts says which). No page
// of its own. Every read is the cookie-bound client (RLS: the account's own rows — what History reads with the browser
// client), so another account's id answers the standard not-found like a bad or unknown one. Signed out: the middleware
// sends every (app) page to /login first.
// CT10 (docs/changes/2026-12-05-ct10-apply-native-export.md) — `/o/<labId>?ne=1` (open.ts openModeOf): the CT card's
// "Apply Native Export" lands here and gets a small page of its own for that ONE output (CtApplyNative: its preview,
// name, character, the CT's state, Apply Native Export). The same RLS reads; anything else is the standard not-found.
// OP9 (v), 2026-12-13 (docs/changes/2026-12-13-op9-real-redirects.md): the open mode is answered by the route
// `/o/<labId>/go` (the middleware rewrites it there: a real 307 before any page byte); its reads are
// src/lib/ctExport/openTarget.ts. This page keeps `?ne=1`, the not-found (`?missing=1`) and a fallback.

import "@/components/saved/saved.css"; // CT10: CtApplyNative's send (useCtSend) can open the Saved picker
import "@/components/blueprints/blueprints.css"; // CTM1: the Native Export panel's dropdowns (bits.tsx Menu)
import "@/components/ctExport/ctExport.css"; // CT10: the send's dialogs (also imported by CtApplyNative)
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fileOfRow, openModeOf, openPathOf, readOpenLabId } from "@/lib/ctExport/open";
import { openTargetOf } from "@/lib/ctExport/openTarget";
import { OPEN_MISSING } from "@/lib/redirectRoutes";
import { filenameOfUrl, kindOfUrl, labIdOf } from "@/lib/ctExport/model";
import type { CtCharacter } from "@/lib/ctExport/ui";
import { CtApplyNative, type CtApplyNativeProps } from "@/components/ctExport/CtApplyNative";

/** CT10: what the "Apply Native Export" page shows of the output (null = not one of the account's outputs) */
async function applyPropsOf(seg: string): Promise<CtApplyNativeProps | null> {
  const t = readOpenLabId(seg);
  if (!t) return null;
  const sb = await createClient();
  const { data } = await sb.from("generations").select("id, image_urls, character_id, created_at").eq("id", t.generation_id).is("archived_at", null).maybeSingle();
  const row = data as { id: string; image_urls: string[] | null; character_id: string | null; created_at: string } | null;
  if (!row) return null;
  const url = fileOfRow(row, t.media_index);
  if (!url) return null;
  const { data: chars } = await sb.from("characters").select("id, name").order("name", { ascending: true }).limit(500);
  const characters: CtCharacter[] = ((chars ?? []) as { id: string; name: string | null }[]).map((c) => ({ id: c.id, name: c.name?.trim() || "Unnamed" }));
  const labId = labIdOf(t.generation_id, t.media_index);
  return {
    labId,
    generationId: t.generation_id,
    mediaIndex: t.media_index,
    url,
    kind: kindOfUrl(url),
    name: filenameOfUrl(url, labId, row.created_at),
    character: characters.find((c) => c.id === row.character_id) ?? null,
    characters,
    openHref: openPathOf(labId),
  };
}

export default async function OpenOutputPage({ params, searchParams }: { params: Promise<{ labId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { labId } = await params;
  const sp = await searchParams;
  if (openModeOf(sp) === "apply") {
    const props = await applyPropsOf(labId);
    if (!props) notFound();
    return <CtApplyNative {...props} />;
  }
  // OP9 (v): the open mode answers from the route /o/<labId>/go (the middleware's rewrite: a real 307). It sends an
  // unknown or foreign id back here with the flag: the not-found at once, no read
  if (sp[OPEN_MISSING] !== undefined) notFound();
  // reached without the rewrite (it never should be): the redirect as before, in the stream
  const path = await openTargetOf(await createClient(), labId);
  if (!path) notFound();
  redirect(path);
}
