// TU3 / TU3b (2026-12-15): the Tutorials page's list — SERVER ONLY. One `workflow_presets` row per tutorial
// (workflow_slug TUTORIAL_SLUG, name = its title, values { section, sub, url, order, plan?, hidden?, by }) on the
// AGENCY's team account (agencyAccountId): the tutorials are the app's, the same for every signed-in person. Read with
// the service role; written only by the agency's owners (the route asks agencyOwner, read fresh). No migration.
// - No row yet = the page shows TUTORIAL_PLAN (the videos he listed). The first change writes the plan as rows (each
//   with `plan` = its key, so a page opened before that still names them), then applies the change.
// - Remove = `hidden` (the row stays; the video file is never touched).

import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { storageBase } from "@/lib/brand";
import { checkTutorialInput, isSectionKey, nextOrderIn, TUTORIAL_LIMITS, TUTORIAL_PLAN, type Tutorial } from "@/lib/tutorials/videos";
import { agencyAccountId } from "@/lib/voice/ownerGate";

export const TUTORIAL_SLUG = "tutorials:item";
const COLUMNS = "id, name, values, updated_at";

type Values = { section?: unknown; sub?: unknown; url?: unknown; order?: unknown; plan?: unknown; hidden?: unknown; by?: unknown };
type Row = { id: string; name: string; values: Values | null; updated_at: string };

export class TutorialRefusal extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

const dbError = (what: string, e: { message: string } | null) => new Error(`tutorials ${what}: ${e?.message ?? "no answer"}`);
const scoped = (admin: SupabaseClient) => admin.from("workflow_presets").select(COLUMNS).eq("user_id", agencyAccountId()).eq("workflow_slug", TUTORIAL_SLUG);

/** a row as the page shows it; null = hidden or unreadable */
function tutorialOf(r: Row): Tutorial | null {
  const v = r.values ?? {};
  if (v.hidden === true || !isSectionKey(v.section)) return null;
  const url = typeof v.url === "string" && v.url ? v.url : null;
  return {
    id: r.id,
    section: v.section,
    title: r.name,
    sub: typeof v.sub === "string" ? v.sub : "",
    url,
    order: typeof v.order === "number" && Number.isFinite(v.order) ? v.order : 0,
  };
}

async function rowsOf(admin: SupabaseClient): Promise<Row[]> {
  const { data, error } = await scoped(admin).order("updated_at", { ascending: true }).limit(TUTORIAL_LIMITS.items * 3);
  if (error) throw dbError("read", error);
  return (data ?? []) as Row[];
}

const listOf = (rows: Row[]): Tutorial[] => rows.map(tutorialOf).filter((t): t is Tutorial => !!t);

/** the page's list: the owners' rows, or the plan while there are none */
export async function readTutorials(admin: SupabaseClient): Promise<Tutorial[]> {
  const rows = await rowsOf(admin);
  return rows.length ? listOf(rows) : TUTORIAL_PLAN.map((t) => ({ ...t }));
}

/** the rows, the plan written first when there are none */
async function ownRows(admin: SupabaseClient, by: string | null): Promise<Row[]> {
  const rows = await rowsOf(admin);
  if (rows.length) return rows;
  const at = new Date().toISOString();
  const { data, error } = await admin
    .from("workflow_presets")
    .insert(TUTORIAL_PLAN.map((t) => ({
      id: randomUUID(), user_id: agencyAccountId(), workflow_id: null, workflow_slug: TUTORIAL_SLUG, character_id: null, name: t.title,
      values: { section: t.section, sub: t.sub, url: null, order: t.order, plan: t.id, by }, created_at: at, updated_at: at,
    })))
    .select(COLUMNS);
  if (error) throw dbError("plan write", error);
  return (data ?? []) as Row[];
}

/** the row an id names: a row's uuid, or a plan key (a page opened before the plan was written) */
const rowNamed = (rows: Row[], id: string): Row | undefined => rows.find((r) => r.id === id) ?? rows.find((r) => r.values?.plan === id && r.values?.hidden !== true);

/** one tutorial saved — `id` = that one changed, none = a new one at the end of its section. Answers the whole list. */
export async function saveTutorial(
  admin: SupabaseClient,
  input: { id?: unknown; title?: unknown; sub?: unknown; section?: unknown; url?: unknown },
  by: string | null,
): Promise<Tutorial[]> {
  const checked = checkTutorialInput(input, storageBase());
  if (!checked.ok) throw new TutorialRefusal(checked.error);
  const rows = await ownRows(admin, by);
  const list = listOf(rows);
  const updated_at = new Date().toISOString();
  if (input.id !== undefined && input.id !== null) {
    const row = typeof input.id === "string" ? rowNamed(rows, input.id) : undefined;
    if (!row || row.values?.hidden === true) throw new TutorialRefusal("No such tutorial — it may have been removed.", 404);
    const old = row.values ?? {};
    const order = old.section === checked.section && typeof old.order === "number" ? old.order : nextOrderIn(list, checked.section);
    const values = { ...old, section: checked.section, sub: checked.sub, url: checked.url, order, by };
    const { error } = await admin.from("workflow_presets").update({ name: checked.title, values, updated_at }).eq("id", row.id).eq("user_id", agencyAccountId()).eq("workflow_slug", TUTORIAL_SLUG);
    if (error) throw dbError("update", error);
  } else {
    if (list.length >= TUTORIAL_LIMITS.items) throw new TutorialRefusal(`Up to ${TUTORIAL_LIMITS.items} tutorials — remove one first.`);
    const values = { section: checked.section, sub: checked.sub, url: checked.url, order: nextOrderIn(list, checked.section), by };
    const { error } = await admin
      .from("workflow_presets")
      .insert({ id: randomUUID(), user_id: agencyAccountId(), workflow_id: null, workflow_slug: TUTORIAL_SLUG, character_id: null, name: checked.title, values, created_at: updated_at, updated_at });
    if (error) throw dbError("insert", error);
  }
  return listOf(await rowsOf(admin));
}

/** one tutorial taken off the page (hidden; its row and its video file stay). Answers the whole list. */
export async function removeTutorial(admin: SupabaseClient, id: unknown, by: string | null): Promise<Tutorial[]> {
  const rows = await ownRows(admin, by);
  const row = typeof id === "string" ? rowNamed(rows, id) : undefined;
  if (!row || row.values?.hidden === true) throw new TutorialRefusal("No such tutorial — it may have been removed already.", 404);
  const values = { ...(row.values ?? {}), hidden: true, by };
  const { error } = await admin.from("workflow_presets").update({ values, updated_at: new Date().toISOString() }).eq("id", row.id).eq("user_id", agencyAccountId()).eq("workflow_slug", TUTORIAL_SLUG);
  if (error) throw dbError("remove", error);
  return listOf(await rowsOf(admin));
}

