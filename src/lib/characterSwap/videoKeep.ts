// Keep on a finished Character swap video (CSW4, 2026-12-01): a mark on the run's own Studio stamp —
// params.studio.swapVideo.kept = { at, by } (by: null — the person is not written outside the actor sites, team:golden I). No table of its own and no migration: the try reads its
// stamp (RunView.studio), so its tile and its Keep button show the green dot. Only the account's done runs of the engine
// are marked; the write is conditional on the status read. SERVER ONLY.
import type { SupabaseClient } from "@supabase/supabase-js";
import { CHARACTER_SWAP_VIDEO } from "./video";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export type KeepAnswer = { ok: true; id: string; kept: { at: string; by: string | null } | null } | { ok: false; status: number; error: string };

/** the params with the mark set (or taken off); null = not a Character swap video's stamp. Pure. */
export function keptParams(params: unknown, kept: { at: string; by: string | null } | null): Obj | null {
  if (!isObj(params) || !isObj(params.studio) || params.studio.model !== CHARACTER_SWAP_VIDEO) return null;
  const sv = isObj(params.studio.swapVideo) ? params.studio.swapVideo : {};
  return { ...params, studio: { ...params.studio, swapVideo: { ...sv, kept } } };
}

export async function keepVideoTry(admin: SupabaseClient, userId: string, by: string | null, id: unknown, on: boolean, now = () => Date.now()): Promise<KeepAnswer> {
  if (typeof id !== "string" || !UUID_RE.test(id)) return { ok: false, status: 400, error: "Send { id } — the try's run id." };
  const { data, error } = await admin.from("workflow_runs").select("id, status, params").eq("id", id.toLowerCase()).eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`keep: ${error.message}`);
  if (!data) return { ok: false, status: 404, error: "No try with that id." };
  if (data.status !== "done") return { ok: false, status: 409, error: "Only a finished video can be kept." };
  const kept = on ? { at: new Date(now()).toISOString(), by } : null;
  const params = keptParams(data.params, kept);
  if (!params) return { ok: false, status: 400, error: "That try is not a Character swap video." };
  const { error: werr } = await admin.from("workflow_runs").update({ params }).eq("id", data.id).eq("user_id", userId).eq("status", "done");
  if (werr) throw new Error(`keep: ${werr.message}`);
  return { ok: true, id: data.id, kept };
}
