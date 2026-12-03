// Studio prompt templates (ST2, 2026-11-26): the account's saved prompts — a name and the prompt, word for word. Kept
// in workflow_presets (phase-ao; no migration) as rows with workflow_slug "studio:prompt" and values { prompt }; the
// account (team mode: the data owner) owns them, so Daniel and Adam see the same list. SERVER ONLY (the route hands in
// the admin client).
//   listTemplates(admin, account)                   → the templates, last edited first (≤ TEMPLATE_LIMITS.count)
//   saveTemplate(admin, account, { id?, name, prompt, characters?, engines?, kind? }) → the template (id = update that one; ST2c:
//       characters = the character tags; TE1: engines = the video engine families — each left out on an update = kept as
//       it was; an update merges into the row's values, so no other key is lost; TE2: kind = "image" | "video", the
//       Studio it belongs in — null clears it (both Studios), left out on an update = kept; TV1: an update that changes
//       the text keeps the text it replaces in values.history, newest first, ≤ TEMPLATE_HISTORY)
//   deleteTemplate(admin, account, id)              → whether one was deleted

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { trashDelete } from "@/lib/trash/store";
import { TEMPLATE_LIMITS, readTemplateCharacters, readTemplateEngines, readTemplateKind, templateRefusal, type StudioTemplate } from "@/lib/studio/play";

export const TEMPLATE_SLUG = "studio:prompt";
const COLUMNS = "id, name, values, updated_at";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class TemplateRefusal extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

type Row = { id: string; name: string; values: ({ prompt?: unknown; characters?: unknown; engines?: unknown; kind?: unknown } & Record<string, unknown>) | null; updated_at: string };
const view = (r: Row): StudioTemplate => ({
  id: r.id,
  name: r.name,
  prompt: typeof r.values?.prompt === "string" ? r.values.prompt : "",
  characters: readTemplateCharacters(r.values?.characters),
  engines: readTemplateEngines(r.values?.engines),
  kind: readTemplateKind(r.values?.kind),
  updatedAt: r.updated_at,
});
const dbError = (what: string, e: { message: string } | null) => new Error(`${what}: ${e?.message ?? "no answer"}`);

/** how many earlier texts a template keeps (TV1): values.history, newest first, each { prompt, until } */
export const TEMPLATE_HISTORY = 20;
type Earlier = { prompt: string; until: string };
/** the row's earlier texts after an update to `next`: the text it held goes first (with when it was last saved) when the
 *  text changes; a rename or a tag change keeps the list as it was. Pure. */
export function historyAfter(old: Record<string, unknown>, next: string, savedAt: string): Earlier[] {
  const list = Array.isArray(old.history) ? (old.history as unknown[]).filter((h): h is Earlier => !!h && typeof (h as Earlier).prompt === "string" && typeof (h as Earlier).until === "string") : [];
  const was = typeof old.prompt === "string" ? old.prompt : "";
  if (!was || was === next) return list.slice(0, TEMPLATE_HISTORY);
  return [{ prompt: was, until: savedAt }, ...list].slice(0, TEMPLATE_HISTORY);
}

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

export async function saveTemplate(admin: SupabaseClient, account: string, input: { id?: unknown; name: unknown; prompt: unknown; characters?: unknown; engines?: unknown; kind?: unknown }): Promise<StudioTemplate> {
  const refused = templateRefusal(input.name, input.prompt);
  if (refused) throw new TemplateRefusal(refused);
  if (input.characters !== undefined && !Array.isArray(input.characters)) throw new TemplateRefusal("characters is a list of character ids.");
  if (input.engines !== undefined && !Array.isArray(input.engines)) throw new TemplateRefusal("engines is a list of engine families.");
  if (input.kind !== undefined && input.kind !== null && !readTemplateKind(input.kind)) throw new TemplateRefusal('kind is "image", "video" or null.');
  // TE2: undefined = keep (an update) / none (a new one); null = none (both Studios)
  const kind = input.kind === undefined ? undefined : readTemplateKind(input.kind);
  const characters = input.characters === undefined ? null : readTemplateCharacters(input.characters);
  const engines = input.engines === undefined ? null : readTemplateEngines(input.engines);
  const updated_at = new Date().toISOString();
  const name = String(input.name).trim();
  if (input.id !== undefined && input.id !== null) {
    if (typeof input.id !== "string" || !UUID_RE.test(input.id)) throw new TemplateRefusal("No such template.", 404);
    const id = input.id.toLowerCase();
    // an update merges into the row's values: the tags left out are kept, and so is any other key
    const { data: was, error: readErr } = await admin.from("workflow_presets").select(COLUMNS).eq("id", id).eq("user_id", account).eq("workflow_slug", TEMPLATE_SLUG).maybeSingle();
    if (readErr) throw dbError("studio template read", readErr);
    if (!was) throw new TemplateRefusal("No such template — it may have been deleted.", 404);
    const old = ((was as Row).values ?? {}) as Record<string, unknown>;
    const values: Record<string, unknown> = {
      ...old,
      prompt: input.prompt as string,
      history: historyAfter(old, input.prompt as string, (was as Row).updated_at),
      characters: characters ?? readTemplateCharacters(old.characters),
      engines: engines ?? readTemplateEngines(old.engines),
    };
    if (kind) values.kind = kind;
    else if (kind === null) delete values.kind;
    const { data, error } = await admin.from("workflow_presets").update({ name, values, updated_at }).eq("id", id).eq("user_id", account).eq("workflow_slug", TEMPLATE_SLUG).select(COLUMNS);
    if (error) throw dbError("studio template update", error);
    const rows = (data ?? []) as Row[];
    if (rows.length !== 1) throw new TemplateRefusal("No such template — it may have been deleted.", 404);
    return view(rows[0]);
  }
  const fields = { name, values: { prompt: input.prompt as string, characters: characters ?? [], engines: engines ?? [], ...(kind ? { kind } : {}) }, updated_at };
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
