// The Studio as Claude sees it, server side (MC1; the shapes and rules: lib/studio/live.ts). Kept in workflow_presets
// (no migration, as the Studio's sessions): one row per person and Studio with workflow_slug "studio:live" (the page's
// state), and one "studio:live-write" row per person and Studio while Claude's prompt waits for the open page. Rows are
// the ACCOUNT's (user_id = the data owner, team mode) and the PERSON's (values.actor), so two people on one account each
// have their own Studio. SERVER ONLY (the callers hand in the admin client).
//   putLive(admin, account, actor, state)          → the page's state stored (one row per person and Studio)
//   readLive(admin, account, actor, studio?)       → that Studio's state, or the newest of the two; null = none yet
//   putWrite(admin, account, actor, studio, prompt) → Claude's prompt left for the page (replaces one waiting)
//   readWrite(admin, account, actor, studio)       → the prompt waiting, or null
//   dropWrite(admin, account, actor, studio, id)   → the page took it
//   claudeLink(admin, actor)                       → the badge: the person's live tokens and when one was last used

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { StudioKind } from "@/lib/studio/play";
import { LIVE_SLUG, WRITE_SLUG, claudeLinkOf, readLiveWrite, type ClaudeLink, type LiveState, type LiveWrite } from "@/lib/studio/live";
import { isMissingRelation } from "@/lib/charactersServer";

type Row = { id: string; values: Record<string, unknown> | null; updated_at: string };
const dbError = (what: string, e: { message: string } | null) => new Error(`${what}: ${e?.message ?? "no answer"}`);

async function rowsOf(admin: SupabaseClient, account: string, actor: string, slug: string, studio?: StudioKind): Promise<Row[]> {
  let q = admin.from("workflow_presets").select("id, values, updated_at").eq("user_id", account).eq("workflow_slug", slug).eq("values->>actor", actor);
  if (studio) q = q.eq("values->>studio", studio);
  const { data, error } = await q.order("updated_at", { ascending: false }).limit(4);
  if (error) throw dbError(`${slug} read`, error);
  return (data ?? []) as Row[];
}

/** one row per person, Studio and slug: the newest is updated, a stray second one (two first writes at once) removed */
async function upsert(admin: SupabaseClient, account: string, actor: string, slug: string, studio: StudioKind, values: Record<string, unknown>): Promise<void> {
  const rows = await rowsOf(admin, account, actor, slug, studio);
  const at = new Date().toISOString();
  const all = { ...values, actor, studio };
  if (rows.length) {
    const { error } = await admin.from("workflow_presets").update({ values: all, updated_at: at }).eq("id", rows[0].id).eq("user_id", account);
    if (error) throw dbError(`${slug} update`, error);
    if (rows.length > 1) await admin.from("workflow_presets").delete().in("id", rows.slice(1).map((r) => r.id)).eq("user_id", account);
    return;
  }
  const { error } = await admin
    .from("workflow_presets")
    .insert({ id: randomUUID(), user_id: account, workflow_id: null, workflow_slug: slug, character_id: null, name: `${slug} ${studio}`, values: all, created_at: at, updated_at: at });
  if (error) throw dbError(`${slug} insert`, error);
}

export const putLive = (admin: SupabaseClient, account: string, actor: string, state: LiveState): Promise<void> =>
  upsert(admin, account, actor, LIVE_SLUG, state.studio, { state });

export async function readLive(admin: SupabaseClient, account: string, actor: string, studio?: StudioKind): Promise<LiveState | null> {
  const rows = await rowsOf(admin, account, actor, LIVE_SLUG, studio);
  const states = rows.map((r) => r.values?.state as LiveState | undefined).filter((s): s is LiveState => !!s && typeof s.at === "number");
  return states.sort((a, b) => b.at - a.at)[0] ?? null;
}

export async function putWrite(admin: SupabaseClient, account: string, actor: string, studio: StudioKind, prompt: string): Promise<LiveWrite> {
  const w: LiveWrite = { id: randomUUID(), studio, prompt, at: Date.now() };
  await upsert(admin, account, actor, WRITE_SLUG, studio, { write: w });
  return w;
}

export async function readWrite(admin: SupabaseClient, account: string, actor: string, studio: StudioKind): Promise<LiveWrite | null> {
  const rows = await rowsOf(admin, account, actor, WRITE_SLUG, studio);
  return rows.length ? readLiveWrite(rows[0].values?.write) : null;
}

export async function dropWrite(admin: SupabaseClient, account: string, actor: string, studio: StudioKind, id: string): Promise<void> {
  const { error } = await admin
    .from("workflow_presets")
    .delete()
    .eq("user_id", account)
    .eq("workflow_slug", WRITE_SLUG)
    .eq("values->>actor", actor)
    .eq("values->>studio", studio)
    .eq("values->write->>id", id);
  if (error) throw dbError("studio live write delete", error);
}

/** the person's live (unrevoked) connector tokens — api_tokens.user_id is the token's person */
export async function claudeLink(admin: SupabaseClient, actor: string): Promise<ClaudeLink> {
  const { data, error } = await admin.from("api_tokens").select("last_used_at").eq("user_id", actor).is("revoked_at", null).limit(20);
  if (error) {
    if (isMissingRelation(error.code)) return claudeLinkOf([], Date.now());
    throw dbError("api tokens read", error);
  }
  return claudeLinkOf(((data ?? []) as { last_used_at: string | null }[]).map((r) => r.last_used_at), Date.now());
}
