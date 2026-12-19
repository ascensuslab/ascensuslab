// The Carousel templates' store (CB5b, 2026-12-02; the rules in src/lib/studio/carouselTemplates.ts). Kept as the
// helper's are (src/lib/studio/helperTemplates.ts — no migration): workflow_presets rows with workflow_slug
// "studio:carousel" and values { key, line, ask, prompt, promptNoFace, model?, builtin?, hidden? } — `builtin` = the built-in
// this row replaces. The account (team mode: the data owner) owns them. SERVER ONLY (the route hands in the admin
// client).
//   listCarouselTemplates(admin, account)  → the account's rows, last edited first
//   saveCarouselTemplate(admin, account, { id?, builtin?, name, line?, ask, prompt, promptNoFace?, model? })
//       → the template (id = that one updated; builtin with no id = the account's copy of that built-in, made or
//         updated; neither = a new position of its own, its key from its name — ownKeyFor)
//   deleteCarouselTemplate(admin, account, id) → whether one went (into the Trash, restorable; a built-in's copy going
//       brings the built-in back = "Back to the original")
//   hideCarouselBuiltin / restoreCarouselBuiltin(admin, account, key) → a built-in deleted for the account / back
//   setOwnCarouselHidden(admin, account, id, hidden) → CM1: one of its own kept out of the bar (values.hidden) / back
// CT1 (2026-12-18): `model` = the template's model { id, name, quality } (templateModelOf); absent on an update = the one
// it had; null = none (the built-ins' Nano Banana 2).

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { trashDelete } from "@/lib/trash/store";
import { TEMPLATE_LIMITS } from "@/lib/carousel/templates";
import {
  CAROUSEL_BUILTINS, CAROUSEL_TEMPLATE_SLUG, carouselTemplateRefusal, isCarouselBuiltin, ownKeyFor, readCarouselTemplate, templateModelOf, type CarouselTemplate,
} from "@/lib/studio/carouselTemplates";

const COLUMNS = "id, name, values, created_at, updated_at";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** the rows an account may keep: a copy of each built-in + its own positions */
const MAX_ROWS = CAROUSEL_BUILTINS.length + TEMPLATE_LIMITS.own;

export class CarouselTemplateRefusal extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

type Row = { id: string; name: string; values: Record<string, unknown> | null; created_at?: string | null; updated_at: string };
const view = (r: Row): CarouselTemplate => readCarouselTemplate(r.id, r.name, r.values, r.updated_at, r.created_at ?? null);
const dbError = (what: string, e: { message: string } | null) => new Error(`${what}: ${e?.message ?? "no answer"}`);
const scoped = (admin: SupabaseClient, account: string) => admin.from("workflow_presets").select(COLUMNS).eq("user_id", account).eq("workflow_slug", CAROUSEL_TEMPLATE_SLUG);

export async function listCarouselTemplates(admin: SupabaseClient, account: string): Promise<CarouselTemplate[]> {
  const { data, error } = await scoped(admin, account).order("updated_at", { ascending: false }).limit(MAX_ROWS + 10);
  if (error) throw dbError("carousel templates list", error);
  return ((data ?? []) as Row[]).map(view);
}

export type CarouselTemplateInput = { id?: unknown; builtin?: unknown; name: unknown; line?: unknown; ask: unknown; prompt: unknown; promptNoFace?: unknown; model?: unknown };

export async function saveCarouselTemplate(admin: SupabaseClient, account: string, input: CarouselTemplateInput): Promise<CarouselTemplate> {
  if (input.builtin !== undefined && input.builtin !== null && !isCarouselBuiltin(input.builtin)) throw new CarouselTemplateRefusal("No such built-in template.");
  const builtin = isCarouselBuiltin(input.builtin) ? input.builtin : null;
  const kind = builtin === "grid" ? "grid" : "pose";
  const refused = carouselTemplateRefusal({ ...input, kind });
  if (refused) throw new CarouselTemplateRefusal(refused);
  const name = String(input.name).trim();
  const updated_at = new Date().toISOString();
  const texts = {
    line: typeof input.line === "string" ? input.line.trim() : "",
    ask: input.ask as string,
    prompt: input.prompt as string,
    ...(kind === "pose" ? { promptNoFace: input.promptNoFace as string } : {}),
  };
  // CT1: its model (undefined = keep the one it had; null = none)
  const model = input.model === undefined ? undefined : templateModelOf(input.model);

  // the row to update: the one named, else the account's copy of the built-in
  let row: Row | null = null;
  if (input.id !== undefined && input.id !== null) {
    if (typeof input.id !== "string" || !UUID_RE.test(input.id)) throw new CarouselTemplateRefusal("No such template.", 404);
    const { data, error } = await scoped(admin, account).eq("id", input.id.toLowerCase()).limit(1);
    if (error) throw dbError("carousel template read", error);
    row = ((data ?? []) as Row[])[0] ?? null;
    if (!row) throw new CarouselTemplateRefusal("No such template — it may have been deleted.", 404);
  } else if (builtin) {
    const { data, error } = await scoped(admin, account).eq("values->>builtin", builtin).limit(1);
    if (error) throw dbError("carousel template read", error);
    row = ((data ?? []) as Row[])[0] ?? null;
  }
  if (row) {
    const old = row.values ?? {};
    // the key and the built-in stay what they were (a renamed own position keeps its key: the plan's)
    const kept = model === undefined ? templateModelOf(old.model) : model;
    const values = {
      ...texts, ...(kept ? { model: kept } : {}),
      ...(typeof old.builtin === "string" ? { builtin: old.builtin } : { key: old.key }), ...(old.hidden === true ? { hidden: true } : {}),
    };
    const { data, error } = await admin.from("workflow_presets").update({ name, values, updated_at }).eq("id", row.id).eq("user_id", account).eq("workflow_slug", CAROUSEL_TEMPLATE_SLUG).select(COLUMNS);
    if (error) throw dbError("carousel template update", error);
    const rows = (data ?? []) as Row[];
    if (rows.length !== 1) throw new CarouselTemplateRefusal("No such template — it may have been deleted.", 404);
    return view(rows[0]);
  }
  const all = await listCarouselTemplates(admin, account);
  if (!builtin && all.filter((t) => !t.builtin).length >= TEMPLATE_LIMITS.own) throw new CarouselTemplateRefusal(`Up to ${TEMPLATE_LIMITS.own} positions of your own — delete one first.`);
  const key = builtin ? null : ownKeyFor(name, all.map((t) => t.key));
  const values = { ...texts, ...(model ? { model } : {}), ...(builtin ? { builtin } : { key }) };
  const { data, error } = await admin
    .from("workflow_presets")
    .insert({ id: randomUUID(), user_id: account, workflow_id: null, workflow_slug: CAROUSEL_TEMPLATE_SLUG, character_id: null, created_at: updated_at, name, values, updated_at })
    .select(COLUMNS)
    .single();
  if (error || !data) throw dbError("carousel template insert", error);
  return view(data as Row);
}

/** → whether one of the account's carousel templates went — into the Trash (docs/TRASH.md), restorable. A built-in's
 *  copy going brings the built-in back ("Back to the original"). */
export async function deleteCarouselTemplate(admin: SupabaseClient, account: string, id: string): Promise<boolean> {
  if (!UUID_RE.test(id)) return false;
  const key = id.toLowerCase();
  const { data: own, error: readErr } = await admin.from("workflow_presets").select("id").eq("id", key).eq("user_id", account).eq("workflow_slug", CAROUSEL_TEMPLATE_SLUG).limit(1);
  if (readErr) throw dbError("carousel template read", readErr);
  if (!own?.length) return false;
  const trashed = await trashDelete(admin, account, "template", [key]);
  if (trashed) return trashed.length === 1;
  const { data, error } = await admin.from("workflow_presets").delete().eq("id", key).eq("user_id", account).eq("workflow_slug", CAROUSEL_TEMPLATE_SLUG).select("id");
  if (error) throw dbError("carousel template delete", error);
  return Array.isArray(data) && data.length === 1;
}

const builtinKey = (key: unknown): string => {
  const k = typeof key === "string" ? key.replace(/^builtin:/, "") : "";
  if (!isCarouselBuiltin(k)) throw new CarouselTemplateRefusal("No such built-in template.", 404);
  return k;
};
const copyOf = async (admin: SupabaseClient, account: string, key: string): Promise<Row | null> => {
  const { data, error } = await scoped(admin, account).eq("values->>builtin", key).limit(1);
  if (error) throw dbError("carousel template read", error);
  return ((data ?? []) as Row[])[0] ?? null;
};

/** a built-in deleted for this account (its copy, edits kept under the flag; else a marker row) */
export async function hideCarouselBuiltin(admin: SupabaseClient, account: string, key: unknown): Promise<string> {
  const k = builtinKey(key);
  const row = await copyOf(admin, account, k);
  const updated_at = new Date().toISOString();
  if (row) {
    const { error } = await admin.from("workflow_presets").update({ values: { ...(row.values ?? {}), hidden: true }, updated_at }).eq("id", row.id).eq("user_id", account);
    if (error) throw dbError("carousel template hide", error);
    return k;
  }
  const name = CAROUSEL_BUILTINS.find((t) => t.key === k)!.name;
  const { error } = await admin
    .from("workflow_presets")
    .insert({ id: randomUUID(), user_id: account, workflow_id: null, workflow_slug: CAROUSEL_TEMPLATE_SLUG, character_id: null, created_at: updated_at, name, values: { builtin: k, hidden: true }, updated_at });
  if (error) throw dbError("carousel template hide", error);
  return k;
}

/** a deleted built-in back: its copy as it was, or the built-in itself (the marker row goes) */
export async function restoreCarouselBuiltin(admin: SupabaseClient, account: string, key: unknown): Promise<string> {
  const k = builtinKey(key);
  const row = await copyOf(admin, account, k);
  if (!row) return k;
  const { hidden: _hidden, ...values } = row.values ?? {};
  void _hidden;
  const marker = typeof values.ask !== "string" || !values.ask.trim();
  const q = marker
    ? admin.from("workflow_presets").delete().eq("id", row.id).eq("user_id", account)
    : admin.from("workflow_presets").update({ values, updated_at: new Date().toISOString() }).eq("id", row.id).eq("user_id", account);
  const { error } = await q;
  if (error) throw dbError("carousel template restore", error);
  return k;
}

/** CM1 (2026-12-12): one of the account's own positions kept out of the bar (its row's values.hidden, its texts kept —
 *  the manager's Shown tick) or brought back. A built-in's copy is not one of its own (hide / restore the built-in). */
export async function setOwnCarouselHidden(admin: SupabaseClient, account: string, id: unknown, hidden: boolean): Promise<string> {
  if (typeof id !== "string" || !UUID_RE.test(id)) throw new CarouselTemplateRefusal("No such template.", 404);
  const { data, error } = await scoped(admin, account).eq("id", id.toLowerCase()).limit(1);
  if (error) throw dbError("carousel template read", error);
  const row = ((data ?? []) as Row[])[0] ?? null;
  if (!row || typeof row.values?.builtin === "string") throw new CarouselTemplateRefusal("No such template of your own.", 404);
  const { hidden: _h, ...rest } = row.values ?? {};
  void _h;
  const values = hidden ? { ...rest, hidden: true } : rest;
  const { error: upErr } = await admin.from("workflow_presets").update({ values, updated_at: new Date().toISOString() }).eq("id", row.id).eq("user_id", account).eq("workflow_slug", CAROUSEL_TEMPLATE_SLUG);
  if (upErr) throw dbError("carousel template hide", upErr);
  return row.id;
}
