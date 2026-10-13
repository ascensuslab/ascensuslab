// The agent routes' shared scaffolding (Hairline A3, brief §3): the session first, the service-role client scoped to that
// user, an AgentInputError → its status and words, anything else → 500 in words (never a stack).
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { AgentInputError } from "@/lib/agent/context";
import { pageMessages, type ThreadRow } from "@/lib/agent/store";
import { threadView, type TurnView } from "@/lib/agent/view";

const NO_STORE = { "Cache-Control": "no-store" };
export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

export async function withUser(work: (userId: string, admin: SupabaseClient) => Promise<Response>): Promise<Response> {
  try {
    const user = await requireUser();
    if (!user) return json({ error: "not signed in" }, 401);
    return await work(user.id, createAdminClient());
  } catch (e) {
    if (e instanceof AgentInputError) return json({ error: e.message }, e.status);
    const words = e instanceof Error ? e.message : String(e);
    console.error(`agent route: ${words}`);
    return json({ error: words || "Something went wrong." }, 500);
  }
}

export async function paramId(ctx: { params: Promise<{ id: string }> }): Promise<string> {
  return String((await ctx.params).id ?? "").trim().toLowerCase();
}

/** What the thread view carries: the thread (no lock internals), its turns (a page, oldest first), the paging cursor. */
export type ThreadAnswer = {
  thread: { id: string; title: string | null; running: boolean; created_at: string };
  turns: TurnView[];
  /** seq to pass as ?before= for the older page; null = the start of the thread */
  before: number | null;
};

export async function threadAnswer(admin: SupabaseClient, t: ThreadRow, before?: number | null): Promise<ThreadAnswer> {
  const page = await pageMessages(admin, t.id, { before: before ?? null });
  const running = !!t.active_turn_id && !!t.active_turn_at && Date.now() - Date.parse(t.active_turn_at) < 6 * 60 * 1000;
  return {
    thread: { id: t.id, title: t.title, running, created_at: t.created_at },
    turns: threadView(page.rows),
    before: page.more && page.rows.length ? page.rows[0]!.seq : null,
  };
}
