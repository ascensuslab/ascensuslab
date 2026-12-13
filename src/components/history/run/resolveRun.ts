// Where a run id points (the run view lives at `/history/<run>/<item>`; ids are the hand-off to the agent, so a short
// one works too). SERVER only (the cookie-bound client: RLS, the user's own runs). Used by the History run routes and by
// the old run address's redirect: a child run (a batch's item) → its parent + "c-NNN"; a short id ("fde5", up to the
// whole hex) → the newest of the user's runs that starts with it.

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { nounOf } from "@/components/runs/runModel";
import type { WorkflowDefinition } from "@/lib/workflows/types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_RE = /^[0-9a-f]{4,32}$/i;
const asUuid = (hex32: string) => `${hex32.slice(0, 8)}-${hex32.slice(8, 12)}-${hex32.slice(12, 16)}-${hex32.slice(16, 20)}-${hex32.slice(20)}`;

/** → the canonical path (`/history/<uuid>` or `/history/<parent uuid>/c-005`), or null when the user has no such run */
export async function resolveRunPath(id: string, item: string | null = null): Promise<string | null> {
  return resolveRunPathWith(await createClient(), id, item);
}

/** resolveRunPath with the client handed in (the cookie-bound one; OP9 (v): the redirect routes and their golden) */
export async function resolveRunPathWith(sb: SupabaseClient, id: string, item: string | null = null): Promise<string | null> {
  let uuid: string | null = null;
  if (UUID_RE.test(id)) uuid = id.toLowerCase();
  else {
    const hex = id.replace(/-/g, "").toLowerCase();
    if (!HEX_RE.test(hex)) return null;
    const { data } = await sb
      .from("workflow_runs")
      .select("id")
      .gte("id", asUuid(hex.padEnd(32, "0")))
      .lte("id", asUuid(hex.padEnd(32, "f")))
      .is("parent_run_id", null)
      .order("created_at", { ascending: false })
      .limit(1);
    uuid = (data?.[0] as { id?: string } | undefined)?.id ?? null;
  }
  if (!uuid) return null;
  const { data: row } = await sb.from("workflow_runs").select("id, parent_run_id, item_index").eq("id", uuid).maybeSingle();
  const r = row as { id: string; parent_run_id: string | null; item_index: number | null } | null;
  if (!r) return null;
  if (r.parent_run_id) {
    const { data: parent } = await sb.from("workflow_runs").select("inputs:definition->inputs").eq("id", r.parent_run_id).maybeSingle();
    const inputs = (parent as { inputs?: WorkflowDefinition["inputs"] } | null)?.inputs ?? [];
    const letter = nounOf({ inputs } as WorkflowDefinition) === "photo" ? "p" : "c";
    return `/history/${r.parent_run_id}/${letter}-${String((r.item_index ?? 0) + 1).padStart(3, "0")}`;
  }
  return item ? `/history/${r.id}/${item}` : `/history/${r.id}`;
}

export const isRunUuid = (id: string) => UUID_RE.test(id);
