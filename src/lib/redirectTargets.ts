// OP9 (v), 2026-12-13 (docs/changes/2026-12-13-op9-real-redirects.md): where the redirect-only addresses send the person,
// read with the client handed in (the routes give the cookie-bound one: RLS, the acting account's own rows, so another
// account's id answers like an unknown one). `/o/<labId>`'s is src/lib/ctExport/openTarget.ts. Reads only. SERVER ONLY.

import type { SupabaseClient } from "@supabase/supabase-js";
import { ROW_COLUMNS, type GenRow } from "@/lib/jobs";
import { isModelRunRow } from "@/lib/models/types";
import { runHref } from "@/components/models/modelsView";
import { playgroundRunTargetOf } from "@/lib/models/playgroundRunTarget";
import { resolveRunPathWith } from "@/components/history/run/resolveRun";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** the `reuse` id `/` asks for: one value, a uuid (lower case); else none (`/` then goes home, as before) */
export function reuseIdOf(params: URLSearchParams): string | null {
  const all = params.getAll("reuse");
  const id = all.length === 1 ? all[0].trim().toLowerCase() : "";
  return id && UUID_RE.test(id) ? id : null;
}

/** where `/?reuse=<id>` goes: a model run no workflow made → its model's Playground page (as /playground?run=<id> sends
 *  it on), or /playground?run=<id> itself (the catalogue) when the catalog no longer holds its model; null = History */
export async function reuseTargetOf(sb: SupabaseClient, id: string): Promise<string | null> {
  const { data } = await sb.from("generations").select(ROW_COLUMNS).eq("id", id).maybeSingle();
  const row = data as GenRow | null;
  if (!row || !isModelRunRow(row)) return null;
  return (await playgroundRunTargetOf(sb, id)) ?? runHref(id);
}

/** where `/runs/<seg>` goes (resolveRunPath); null = History (a segment that does not decode, too) */
export async function runTargetOf(sb: SupabaseClient, seg: string): Promise<string | null> {
  return resolveRunPathWith(sb, decodeURIComponent(seg));
}
