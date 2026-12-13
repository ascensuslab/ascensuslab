// SH1 (2026-12-13): a DEV-ONLY preview of a character's real Generations grid (components/characters/MadeWith.tsx) with the
// dry run's sheet builds hidden IN MEMORY — scripts/references/hide-sheet-gens.mts --dry-run writes its plan to
// scripts/references/out/hide-sheet-gens.json (git-ignored); this page reads it and her rows (service role, read-only: no
// write of any kind). Production: 404 (and the middleware lets /dev/ through without a session only outside production).
// Query: ?character=<id | name> (default Katzu) · ?view=before|after (default after) · ?show=1 (the sheet builds shown,
// faded) · ?shape=rows|square · ?size=0–4 (default 2) · ?theme=dark · ?n=<rows read, default 300>.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { notFound } from "next/navigation";
import "@/components/characters/characters.css";
import "@/components/feed/feed.css";
import "@/components/lightbox/lightbox.css";
import "@/components/saved/saved.css";
import { createAdminClient } from "@/lib/supabase/server";
import { getCharacterForUser } from "@/lib/charactersServer";
import { madeWithRows, readRowRuns } from "@/lib/characterRowsServer";
import type { GenRow } from "@/lib/jobs";
import SheetGensPreview from "./SheetGensPreview";

export const dynamic = "force-dynamic";
const TEAM = "561c2781-1ac1-4914-8501-82ccb4669f37";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function DevSheetGens({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const q = await searchParams;
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "");
  const admin = createAdminClient();
  const want = one("character") || "Katzu";
  let id = UUID_RE.test(want) ? want : null;
  if (!id) {
    const { data } = await admin.from("characters").select("id, settings").eq("user_id", TEAM).ilike("name", want);
    id = ((data ?? []) as { id: string; settings: { retired?: boolean } | null }[]).find((r) => !r.settings?.retired)?.id ?? null;
  }
  const c = id ? await getCharacterForUser(admin, TEAM, id) : null;
  if (!c) notFound();
  const n = Math.max(1, Math.min(1000, Number(one("n")) || 300));
  const { data, error } = await madeWithRows(admin, TEAM, c.id).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(n);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as GenRow[];
  const runs = await readRowRuns(admin, TEAM, rows);
  let hidden: string[] = [];
  if (one("view") !== "before") {
    try {
      const plan = JSON.parse(readFileSync(resolve(process.cwd(), "scripts/references/out/hide-sheet-gens.json"), "utf8")) as { plan?: Record<string, { hide?: { id: string }[] }> };
      hidden = (plan.plan?.[c.id]?.hide ?? []).map((h) => h.id);
    } catch {
      hidden = [];
    }
  }
  const size = Math.max(0, Math.min(4, Number(one("size") || 2)));
  return (
    <SheetGensPreview
      c={c}
      rows={rows}
      runs={runs}
      hidden={hidden}
      show={one("show") === "1"}
      shape={one("shape") === "square" ? "square" : "rows"}
      size={size}
      theme={one("theme") === "dark" ? "dark" : "light"}
    />
  );
}
