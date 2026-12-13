// SH1 (2026-12-13): her sheet builds on the server (service role, scoped by the account) — lib/sheetBuilds.ts says what they
// are. readSheetHidden: the ids her Generations grid hides among a page's rows (her stored list with her first page, plus
// the rows of marked runs). setSheetBuild: one generation hidden / shown again (POST /api/characters/sheet-builds).
import type { SupabaseClient } from "@supabase/supabase-js";
import { namedRunIdsOf, RUNS_READ_MAX } from "@/lib/feedRunRows";
import { readSheetBuilds, settingsWithSheetBuilds, sheetHiddenOf, withSheetBuild, type SheetBuilds } from "@/lib/sheetBuilds";

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const runIdOf = (params: unknown): string | null => {
  const w = isObj(params) ? params.workflow : null;
  const id = isObj(w) ? w.runId : null;
  return typeof id === "string" && id ? id.toLowerCase() : null;
};

async function storedOf(admin: SupabaseClient, accountId: string, characterId: string): Promise<{ settings: unknown; sb: SheetBuilds } | null> {
  const { data, error } = await admin.from("characters").select("settings").eq("id", characterId).eq("user_id", accountId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const settings = (data as { settings?: unknown }).settings;
  return { settings, sb: readSheetBuilds(settings) };
}

/** the marked runs among `runIds` (the run's Studio page says sheetBuild: true); a read that answers an error stops
 *  there (the marker unread: her stored list still holds); a throw is the caller's */
async function markedRunsOf(admin: SupabaseClient, accountId: string, runIds: readonly string[]): Promise<Set<string>> {
  const marked = new Set<string>();
  for (let i = 0; i < runIds.length; i += RUNS_READ_MAX) {
    const { data, error } = await admin.from("workflow_runs").select("id, sb:params->studio->sheetBuild").eq("user_id", accountId).in("id", runIds.slice(i, i + RUNS_READ_MAX)).not(`params->studio->sheetBuild`, "is", null);
    if (error) break;
    for (const r of (data ?? []) as unknown as { id: string; sb: unknown }[]) if (r.sb === true) marked.add(r.id.toLowerCase());
  }
  return marked;
}

/** the ids among `rows` (and, with `all`, her whole stored list) that her grid hides; null = could not be read (the grid
 *  then hides nothing, as before SH1).
 *  C5 (2026-12-13): her stored list and the marked runs are read side by side (neither needs the other; one after the
 *  other they were the route's "sheet" part, ~145 ms on www) — the same answer: no character → null; any throw → null;
 *  a marker read that answers an error → her stored list alone. */
export async function readSheetHidden(admin: SupabaseClient, accountId: string, characterId: string, rows: readonly { id?: unknown; params?: unknown }[], all: boolean): Promise<string[] | null> {
  try {
    const [stored, marked] = await Promise.all([storedOf(admin, accountId, characterId), markedRunsOf(admin, accountId, namedRunIdsOf(rows))]);
    if (!stored) return null;
    const markedRows = rows.flatMap((r) => (typeof r.id === "string" && marked.has(runIdOf(r.params) ?? "") ? [r.id.toLowerCase()] : []));
    const ids = new Set(rows.flatMap((r) => (typeof r.id === "string" ? [r.id.toLowerCase()] : [])));
    const hidden = sheetHiddenOf(stored.sb, markedRows);
    return all ? hidden : hidden.filter((x) => ids.has(x));
  } catch {
    return null;
  }
}

/** one generation of the account hidden from her grid (`hide`) or shown again; false = no such character / generation */
export async function setSheetBuild(admin: SupabaseClient, accountId: string, characterId: string, generationId: string, hide: boolean): Promise<boolean> {
  const { data: gen, error: ge } = await admin.from("generations").select("id").eq("id", generationId).eq("user_id", accountId).maybeSingle();
  if (ge) throw new Error(ge.message);
  if (!gen) return false;
  const stored = await storedOf(admin, accountId, characterId);
  if (!stored) return false;
  const next = withSheetBuild(stored.sb, generationId, hide);
  const { error } = await admin.from("characters").update({ settings: settingsWithSheetBuilds(stored.settings, next) }).eq("id", characterId).eq("user_id", accountId);
  if (error) throw new Error(error.message);
  return true;
}
