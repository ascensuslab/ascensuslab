// The helper's templates (Create · Studio slice 2, 2026-12-01): the account's own, next to the five built-ins of
// src/lib/studio/helper.ts. Kept in workflow_presets (no migration) as rows with workflow_slug "studio:helper" and values
// { text, line, writes, needs, examples, builtin? } — `builtin` = the built-in this row replaces (an edit of it, or an
// example saved on it). The account (team mode: the data owner) owns them, as the Studio's prompt templates
// (src/lib/studio/templates.ts, whose shape this mirrors). SERVER ONLY (the route hands in the admin client).
//   listHelperTemplates(admin, account)  → the account's rows, last edited first
//   saveHelperTemplate(admin, account, { id?, builtin?, name, line?, writes?, needs?, text, examples? })
//       → the template (id = update that one; builtin with no id = the account's copy of that built-in, made or updated)
//   deleteHelperTemplate(admin, account, id) → whether one went (into the Trash, restorable)

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { trashDelete } from "@/lib/trash/store";
import { BUILTINS, HELPER_LIMITS, helperTemplateRefusal, readExamples, readHelperTemplate, readNeeds, type HelperTemplate } from "@/lib/studio/helper";

export const HELPER_TEMPLATE_SLUG = "studio:helper";
const COLUMNS = "id, name, values, updated_at";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class HelperTemplateRefusal extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

type Row = { id: string; name: string; values: Record<string, unknown> | null; updated_at: string };
const view = (r: Row): HelperTemplate => readHelperTemplate(r.id, r.name, r.values, r.updated_at);
const dbError = (what: string, e: { message: string } | null) => new Error(`${what}: ${e?.message ?? "no answer"}`);
const scoped = (admin: SupabaseClient, account: string) => admin.from("workflow_presets").select(COLUMNS).eq("user_id", account).eq("workflow_slug", HELPER_TEMPLATE_SLUG);

export async function listHelperTemplates(admin: SupabaseClient, account: string): Promise<HelperTemplate[]> {
  const { data, error } = await scoped(admin, account).order("updated_at", { ascending: false }).limit(HELPER_LIMITS.count);
  if (error) throw dbError("helper templates list", error);
  return ((data ?? []) as Row[]).map(view);
}

export type HelperTemplateInput = { id?: unknown; builtin?: unknown; name: unknown; line?: unknown; writes?: unknown; needs?: unknown; text: unknown; examples?: unknown };

export async function saveHelperTemplate(admin: SupabaseClient, account: string, input: HelperTemplateInput): Promise<HelperTemplate> {
  const refused = helperTemplateRefusal(input);
  if (refused) throw new HelperTemplateRefusal(refused);
  if (input.needs !== undefined && !Array.isArray(input.needs)) throw new HelperTemplateRefusal("needs is a list of { label, optional, kind }.");
  if (input.examples !== undefined && !Array.isArray(input.examples)) throw new HelperTemplateRefusal("examples is a list of { name, pictures, note, answer, model }.");
  if (Array.isArray(input.examples) && input.examples.length > HELPER_LIMITS.examples) throw new HelperTemplateRefusal(`Up to ${HELPER_LIMITS.examples} examples a template — remove one first.`);
  const builtin = typeof input.builtin === "string" && BUILTINS.some((t) => t.builtin === input.builtin) ? input.builtin : null;
  if (input.builtin !== undefined && input.builtin !== null && !builtin) throw new HelperTemplateRefusal("No such built-in template.");
  const values: Record<string, unknown> = {
    text: input.text as string,
    line: typeof input.line === "string" ? input.line.slice(0, HELPER_LIMITS.line) : "",
    writes: typeof input.writes === "string" ? input.writes.slice(0, 80) : "",
    needs: readNeeds(input.needs),
    examples: readExamples(input.examples),
    ...(builtin ? { builtin } : {}),
  };
  const name = String(input.name).trim();
  const updated_at = new Date().toISOString();

  // the row to update: the one named, else the account's copy of the built-in
  let id: string | null = null;
  if (input.id !== undefined && input.id !== null) {
    if (typeof input.id !== "string" || !UUID_RE.test(input.id)) throw new HelperTemplateRefusal("No such template.", 404);
    id = input.id.toLowerCase();
  } else if (builtin) {
    const { data, error } = await scoped(admin, account).eq("values->>builtin", builtin).limit(1);
    if (error) throw dbError("helper template read", error);
    id = ((data ?? []) as Row[])[0]?.id ?? null;
  }
  if (id) {
    const { data, error } = await admin.from("workflow_presets").update({ name, values, updated_at }).eq("id", id).eq("user_id", account).eq("workflow_slug", HELPER_TEMPLATE_SLUG).select(COLUMNS);
    if (error) throw dbError("helper template update", error);
    const rows = (data ?? []) as Row[];
    if (rows.length !== 1) throw new HelperTemplateRefusal("No such template — it may have been deleted.", 404);
    return view(rows[0]);
  }
  const { count } = await admin.from("workflow_presets").select("id", { count: "exact", head: true }).eq("user_id", account).eq("workflow_slug", HELPER_TEMPLATE_SLUG);
  if ((count ?? 0) >= HELPER_LIMITS.count) throw new HelperTemplateRefusal(`Up to ${HELPER_LIMITS.count} templates — delete one first.`);
  const { data, error } = await admin
    .from("workflow_presets")
    .insert({ id: randomUUID(), user_id: account, workflow_id: null, workflow_slug: HELPER_TEMPLATE_SLUG, character_id: null, created_at: updated_at, name, values, updated_at })
    .select(COLUMNS)
    .single();
  if (error || !data) throw dbError("helper template insert", error);
  return view(data as Row);
}

/** → whether one of the account's helper templates went — into the Trash (docs/TRASH.md), restorable. A built-in's copy
 *  going brings the built-in back. */
export async function deleteHelperTemplate(admin: SupabaseClient, account: string, id: string): Promise<boolean> {
  if (!UUID_RE.test(id)) return false;
  const key = id.toLowerCase();
  const { data: own, error: readErr } = await admin.from("workflow_presets").select("id").eq("id", key).eq("user_id", account).eq("workflow_slug", HELPER_TEMPLATE_SLUG).limit(1);
  if (readErr) throw dbError("helper template read", readErr);
  if (!own?.length) return false;
  const trashed = await trashDelete(admin, account, "template", [key]);
  if (trashed) return trashed.length === 1;
  const { data, error } = await admin.from("workflow_presets").delete().eq("id", key).eq("user_id", account).eq("workflow_slug", HELPER_TEMPLATE_SLUG).select("id");
  if (error) throw dbError("helper template delete", error);
  return Array.isArray(data) && data.length === 1;
}
