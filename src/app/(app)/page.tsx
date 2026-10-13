// `/` — the Studio is retired (Hairline U8, 2026-10-13 — HAIRLINE_PLAN D10: "one redirect each"; the git tag
// `stone-final` keeps it). Home is the Feed (login lands there too — U7).
// The Studio's Reuse address `/?reuse=<generation id>` (History's "Reuse exact inputs", the old lightbox's Reuse; still
// in bookmarks) → the built-in workflow that makes that kind of row, its Run popover prefilled from the row
// (/workflows/<built-in>?run=1&from=<id> — run/ReuseFrom.tsx); a model run no workflow made → its Playground page
// (/playground?run=<id>, which opens /playground/<model>?run=<id>); anything else (not the user's row, gone, an old
// image row) → History. The row is read under the user's own rows (RLS).

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ROW_COLUMNS, type GenRow } from "@/lib/jobs";
import { isModelRunRow } from "@/lib/models/types";
import { presetFromRow } from "@/lib/workflows/presets";
import { runHref } from "@/components/models/modelsView";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** where `/?reuse=<id>` goes (see the header); null = History */
async function reuseTarget(id: string): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.from("generations").select(ROW_COLUMNS).eq("id", id).maybeSingle();
    const row = data as GenRow | null;
    if (!row) return null;
    const draft = presetFromRow(row);
    if (draft) return `/workflows/${encodeURIComponent(draft.workflow)}?run=1&from=${encodeURIComponent(id)}`;
    return isModelRunRow(row) ? runHref(id) : null;
  } catch {
    return null;
  }
}

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const reuse = typeof sp.reuse === "string" ? sp.reuse.trim().toLowerCase() : "";
  if (reuse && UUID_RE.test(reuse)) redirect((await reuseTarget(reuse)) ?? "/history");
  redirect("/feed");
}
