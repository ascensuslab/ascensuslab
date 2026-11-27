// Studio prompt templates (ST2, 2026-11-26): the account's saved prompts — a name and the prompt, word for word. Kept
// in workflow_presets (phase-ao; no migration) as rows with workflow_slug "studio:prompt" and values { prompt }; the
// account (team mode: the data owner) owns them, so Daniel and Adam see the same list. SERVER ONLY (the route hands in
// the admin client).
//   listTemplates(admin, account)                   → the templates, last edited first (≤ TEMPLATE_LIMITS.count)
//   saveTemplate(admin, account, { id?, name, prompt, characters? }) → the template (id = update that one; ST2c: characters =
//       the character tags — left out on an update = kept as they were)
//   deleteTemplate(admin, account, id)              → whether one was deleted

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { trashDelete } from "@/lib/trash/store";
import { TEMPLATE_LIMITS, readTemplateCharacters, templateRefusal, type StudioTemplate } from "@/lib/studio/play";

export const TEMPLATE_SLUG = "studio:prompt";
const COLUMNS = "id, name, values, updated_at";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class TemplateRefusal extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

type Row = { id: string; name: string; values: { prompt?: unknown; characters?: unknown } | null; updated_at: string };
const view = (r: Row): StudioTemplate => ({
  id: r.id,
  name: r.name,
  prompt: typeof r.values?.prompt === "string" ? r.values.prompt : "",
  characters: readTemplateCharacters(r.values?.characters),
  updatedAt: r.updated_at,
});
const dbError = (what: string, e: { message: string } | null) => new Error(`${what}: ${e?.message ?? "no answer"}`);

export async function listTemplates(admin: SupabaseClient, account: string): Promise<StudioTemplate[]> {
  const { data, error } = await admin
    .from("workflow_presets")
    .select(COLUMNS)
    .eq("user_id", account)
    .eq("workflow_slug", TEMPLATE_SLUG)
    .order("updated_at", { ascending: false })
    .limit(TEMPLATE_LIMITS.count);
  if (error) throw dbError("studio templates list", error);
  return ((data ?? []) as Row[]).map(view);
}

export async function saveTemplate(admin: SupabaseClient, account: string, input: { id?: unknown; name: unknown; prompt: unknown; characters?: unknown }): Promise<StudioTemplate> {
  const refused = templateRefusal(input.name, input.prompt);
  if (refused) throw new TemplateRefusal(refused);
  if (input.characters !== undefined && !Array.isArray(input.characters)) throw new TemplateRefusal("characters is a list of character ids.");
  let characters = input.characters === undefined ? null : readTemplateCharacters(input.characters);
  if (input.id !== undefined && input.id !== null && characters === null) {
    // an update that leaves the tags out keeps them
    if (typeof input.id !== "string" || !UUID_RE.test(input.id)) throw new TemplateRefusal("No such template.", 404);
    const { data } = await admin.from("workflow_presets").select(COLUMNS).eq("id", input.id.toLowerCase()).eq("user_id", account).eq("workflow_slug", TEMPLATE_SLUG).maybeSingle();
    characters = data ? readTemplateCharacters((data as Row).values?.characters) : [];
  }
  const fields = { name: String(input.name).trim(), values: { prompt: input.prompt as string, characters: characters ?? [] }, updated_at: new Date().toISOString() };
  if (input.id !== undefined && input.id !== null) {
    if (typeof input.id !== "string" || !UUID_RE.test(input.id)) throw new TemplateRefusal("No such template.", 404);
    const { data, error } = await admin.from("workflow_presets").update(fields).eq("id", input.id.toLowerCase()).eq("user_id", account).eq("workflow_slug", TEMPLATE_SLUG).select(COLUMNS);
    if (error) throw dbError("studio template update", error);
    const rows = (data ?? []) as Row[];
    if (rows.length !== 1) throw new TemplateRefusal("No such template — it may have been deleted.", 404);
    return view(rows[0]);
  }
  const { count } = await admin.from("workflow_presets").select("id", { count: "exact", head: true }).eq("user_id", account).eq("workflow_slug", TEMPLATE_SLUG);
  if ((count ?? 0) >= TEMPLATE_LIMITS.count) throw new TemplateRefusal(`Up to ${TEMPLATE_LIMITS.count} templates — delete one first.`);
  const { data, error } = await admin
    .from("workflow_presets")
    .insert({ id: randomUUID(), user_id: account, workflow_id: null, workflow_slug: TEMPLATE_SLUG, character_id: null, created_at: fields.updated_at, ...fields })
    .select(COLUMNS)
    .single();
  if (error || !data) throw dbError("studio template insert", error);
  return view(data as Row);
}

/** → whether one of the account's templates went — into the Trash (docs/TRASH.md), restorable */
export async function deleteTemplate(admin: SupabaseClient, account: string, id: string): Promise<boolean> {
  if (!UUID_RE.test(id)) return false;
  const key = id.toLowerCase();
  const { data: own, error: readErr } = await admin.from("workflow_presets").select("id").eq("id", key).eq("user_id", account).eq("workflow_slug", TEMPLATE_SLUG).limit(1);
  if (readErr) throw dbError("studio template read", readErr);
  if (!own?.length) return false;
  const trashed = await trashDelete(admin, account, "template", [key]);
  if (trashed) return trashed.length === 1;
  // the Trash not set up (a fresh database): deleted as before
  const { data, error } = await admin.from("workflow_presets").delete().eq("id", key).eq("user_id", account).eq("workflow_slug", TEMPLATE_SLUG).select("id");
  if (error) throw dbError("studio template delete", error);
  return Array.isArray(data) && data.length === 1;
}
