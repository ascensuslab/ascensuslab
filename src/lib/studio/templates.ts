// Studio prompt templates (ST2, 2026-11-26): the account's saved prompts — a name and the prompt, word for word. Kept
// in workflow_presets (phase-ao; no migration) as rows with workflow_slug "studio:prompt" and values { prompt }; the
// account (team mode: the data owner) owns them, so Daniel and Adam see the same list. SERVER ONLY (the route hands in
// the admin client).
//   listTemplates(admin, account)                   → the templates, last edited first (≤ TEMPLATE_LIMITS.count)
//   saveTemplate(admin, account, { id?, name, prompt, characters?, engines?, kind? }) → the template (id = update that one; ST2c:
//       characters = the character tags; TE1: engines = the video engine families — each left out on an update = kept as
//       it was; an update merges into the row's values, so no other key is lost; TE2: kind = "image" | "video", the
//       Studio it belongs in — null clears it (both Studios), left out on an update = kept; TV1: an update never changes
//       the text — a different prompt is refused (409), it is saved as a new template; TPR1, Adam 2026-12-06: unless the
//       update says `rewrite: true` (Edit prompt) — the text it had goes into values.prompts, the last 20, so the tries
//       made with it still count for it; TN1 2026-12-17: note = the team's words about it, in values.note — left out on
//       an update = kept, blank = removed; a note is never a rewrite and never reaches the prompt; TM2 2026-12-17:
//       model = the exact model it is for, in values.model — left out on an update = kept, null / "" = removed, never a
//       rewrite)
//   removeFromTemplate(admin, account, id, keys)    → TPR1: the template with those tries out of it (values.out, tile
//       keys like a session's SR2 `out`: deduped, the last 1000), else null (no such template)
//   deleteTemplate(admin, account, id)              → whether one was deleted

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { trashDelete } from "@/lib/trash/store";
import { TEMPLATE_LIMITS, readTemplateCharacters, readTemplateEngines, readTemplateKind, readTemplateModel, readTemplateNote, templateRefusal, type StudioTemplate } from "@/lib/studio/play";
import { readPastPrompts, rewriteRefusal, withPastPrompt } from "@/lib/studio/templatePrompts";
import { SESSION_LIMITS, cleanTryKeys, readOut, withOut } from "@/lib/studio/session";

export const TEMPLATE_SLUG = "studio:prompt";
const COLUMNS = "id, name, values, updated_at";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class TemplateRefusal extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

type Row = { id: string; name: string; values: ({ prompt?: unknown; characters?: unknown; engines?: unknown; kind?: unknown; prompts?: unknown; out?: unknown; note?: unknown; model?: unknown } & Record<string, unknown>) | null; updated_at: string };
const view = (r: Row): StudioTemplate => {
  const prompts = readPastPrompts(r.values?.prompts);
  const out = readOut(r.values?.out);
  const note = readTemplateNote(r.values?.note);
  const model = readTemplateModel(r.values?.model);
  return {
    id: r.id,
    name: r.name,
    prompt: typeof r.values?.prompt === "string" ? r.values.prompt : "",
    characters: readTemplateCharacters(r.values?.characters),
    engines: readTemplateEngines(r.values?.engines),
    kind: readTemplateKind(r.values?.kind),
    updatedAt: r.updated_at,
    ...(prompts.length ? { prompts } : {}),
    ...(out ? { out } : {}),
    ...(note ? { note } : {}),
    ...(model ? { model } : {}),
  };
};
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

export async function saveTemplate(admin: SupabaseClient, account: string, input: { id?: unknown; name: unknown; prompt: unknown; characters?: unknown; engines?: unknown; kind?: unknown; rewrite?: unknown; note?: unknown; model?: unknown }): Promise<StudioTemplate> {
  const refused = templateRefusal(input.name, input.prompt);
  if (refused) throw new TemplateRefusal(refused);
  if (input.characters !== undefined && !Array.isArray(input.characters)) throw new TemplateRefusal("characters is a list of character ids.");
  if (input.engines !== undefined && !Array.isArray(input.engines)) throw new TemplateRefusal("engines is a list of engine families.");
  if (input.kind !== undefined && input.kind !== null && !readTemplateKind(input.kind)) throw new TemplateRefusal('kind is "image", "video" or null.');
  if (input.note !== undefined && input.note !== null && typeof input.note !== "string") throw new TemplateRefusal("note is text.");
  if (typeof input.note === "string" && input.note.trim().length > TEMPLATE_LIMITS.noteMax) throw new TemplateRefusal(`A template's note is at most ${TEMPLATE_LIMITS.noteMax.toLocaleString("en")} characters.`);
  if (input.model !== undefined && input.model !== null && input.model !== "" && !readTemplateModel(input.model)) throw new TemplateRefusal("model is a model id.");
  // TN1: undefined = keep (an update) / none (a new one); "" or null = none
  const note = input.note === undefined ? undefined : readTemplateNote(input.note);
  // TM2: the same rule as the note's
  const model = input.model === undefined ? undefined : readTemplateModel(input.model);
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
    // TV1 (Bartolic, 2026-12-03): a template's text is set when it is made — an update renames or retags it, never
    // rewrites it by accident (a changed prompt is a new template), so no stray tap can wipe a hand-written template.
    // TPR1 (Adam, 2026-12-06): an explicit rewrite (`rewrite: true`, the Edit prompt forms) is allowed — the text it had
    // is kept in values.prompts (the last 20), so the tries made with it still count for it
    const refusedText = rewriteRefusal(old.prompt, input.prompt, input.rewrite);
    if (refusedText) throw new TemplateRefusal(refusedText, 409);
    const rewritten = typeof old.prompt === "string" && old.prompt !== input.prompt;
    const values: Record<string, unknown> = {
      ...old,
      prompt: input.prompt as string,
      characters: characters ?? readTemplateCharacters(old.characters),
      engines: engines ?? readTemplateEngines(old.engines),
      ...(rewritten ? { prompts: withPastPrompt(readPastPrompts(old.prompts), old.prompt as string, updated_at, input.prompt as string) } : {}),
    };
    if (kind) values.kind = kind;
    else if (kind === null) delete values.kind;
    if (note) values.note = note;
    else if (note === "") delete values.note;
    if (model) values.model = model;
    else if (model === "") delete values.model;
    const { data, error } = await admin.from("workflow_presets").update({ name, values, updated_at }).eq("id", id).eq("user_id", account).eq("workflow_slug", TEMPLATE_SLUG).select(COLUMNS);
    if (error) throw dbError("studio template update", error);
    const rows = (data ?? []) as Row[];
    if (rows.length !== 1) throw new TemplateRefusal("No such template — it may have been deleted.", 404);
    return view(rows[0]);
  }
  const fields = { name, values: { prompt: input.prompt as string, characters: characters ?? [], engines: engines ?? [], ...(kind ? { kind } : {}), ...(note ? { note } : {}), ...(model ? { model } : {}) }, updated_at };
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

/** TPR1: Remove from template — the picked tries (their tile keys) no longer count for it; kept in values.out (merged:
 *  deduped, the newest last, the last 1000). The runs and pictures stay in History / All generations; updated_at is left
 *  as it was (the list's order is the edits'). `keys` refused (not strings of the key shape, none, too many) →
 *  TemplateRefusal 400; no such template → null. */
export async function removeFromTemplate(admin: SupabaseClient, account: string, id: unknown, keys: unknown): Promise<StudioTemplate | null> {
  const clean = cleanTryKeys(keys);
  if (!clean) throw new TemplateRefusal(`Send out: 1 to ${SESSION_LIMITS.removeAtOnce} try ids.`);
  if (typeof id !== "string" || !UUID_RE.test(id)) return null;
  const where = { id: id.toLowerCase(), user_id: account, workflow_slug: TEMPLATE_SLUG };
  const { data: found, error: readErr } = await admin.from("workflow_presets").select(COLUMNS).match(where).maybeSingle();
  if (readErr) throw dbError("studio template read", readErr);
  if (!found) return null;
  const was = ((found as Row).values ?? {}) as Record<string, unknown>;
  const { data, error } = await admin.from("workflow_presets").update({ values: { ...was, out: withOut(readOut(was.out), clean) } }).match(where).select(COLUMNS);
  if (error) throw dbError("studio template remove", error);
  const rows = (data ?? []) as Row[];
  return rows.length === 1 ? view(rows[0]) : null;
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
