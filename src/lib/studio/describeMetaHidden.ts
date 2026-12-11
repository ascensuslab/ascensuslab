// DG12 (2026-12-11, the owner: "i should also be able to 'not display' them … a soft delete … it doesnt show in the little
// menu"): the meta prompts the account keeps out of Describe & generate's Meta prompt menu — the built-ins ("A", "C")
// and his own ("own:<id>"). Nothing is deleted: one row per account in workflow_presets (no migration), workflow_slug
// "studio:describe-meta-hidden", values { ids }. SERVER ONLY (the route hands in the admin client).

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export const META_HIDDEN_SLUG = "studio:describe-meta-hidden";
const ID = /^(A|C|own:[\w-]{1,64})$/;
/** the ids as kept: known shapes only, no repeats, at most 200. Pure. */
export const readHiddenIds = (v: unknown): string[] => [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && ID.test(x)))].slice(0, 200);

export async function getHiddenMetas(admin: SupabaseClient, account: string): Promise<string[]> {
  const { data, error } = await admin.from("workflow_presets").select("values").eq("user_id", account).eq("workflow_slug", META_HIDDEN_SLUG).limit(1);
  if (error) throw new Error(`hidden meta prompts: ${error.message}`);
  return readHiddenIds((data?.[0]?.values as { ids?: unknown } | null)?.ids);
}

export async function setHiddenMetas(admin: SupabaseClient, account: string, ids: unknown): Promise<string[]> {
  const kept = readHiddenIds(ids);
  const updated_at = new Date().toISOString();
  const { data, error } = await admin.from("workflow_presets").update({ values: { ids: kept }, updated_at }).eq("user_id", account).eq("workflow_slug", META_HIDDEN_SLUG).select("id");
  if (error) throw new Error(`hidden meta prompts: ${error.message}`);
  if (!data?.length) {
    const { error: e } = await admin.from("workflow_presets").insert({ id: randomUUID(), user_id: account, workflow_id: null, workflow_slug: META_HIDDEN_SLUG, character_id: null, created_at: updated_at, name: "Hidden meta prompts", values: { ids: kept }, updated_at });
    if (e) throw new Error(`hidden meta prompts: ${e.message}`);
  }
  return kept;
}
