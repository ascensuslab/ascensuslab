// `/` redirects to the Feed (the Studio lives at `/studio`).
// The old Reuse address `/?reuse=<generation id>` (still in bookmarks): a model run no workflow made → its Playground
// page (/playground?run=<id>, which opens /playground/<model>?run=<id>); anything else (a workflow's row, not the
// user's row, gone) → History. The row is read under the user's own rows (RLS).

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ROW_COLUMNS, type GenRow } from "@/lib/jobs";
import { isModelRunRow } from "@/lib/models/types";
import { runHref } from "@/components/models/modelsView";
import { HOME_HREF } from "@/components/shell/dest";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** where `/?reuse=<id>` goes (see the header); null = History */
async function reuseTarget(id: string): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.from("generations").select(ROW_COLUMNS).eq("id", id).maybeSingle();
    const row = data as GenRow | null;
    if (!row) return null;
    return isModelRunRow(row) ? runHref(id) : null;
  } catch {
    return null;
  }
}

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const reuse = typeof sp.reuse === "string" ? sp.reuse.trim().toLowerCase() : "";
  if (reuse && UUID_RE.test(reuse)) redirect((await reuseTarget(reuse)) ?? "/history");
  redirect(HOME_HREF);
}
