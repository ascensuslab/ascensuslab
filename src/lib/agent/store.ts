// The in-app agent's tables (Hairline A3, supabase/phase-ay-agent.sql): threads, their messages (the API's FULL content
// blocks, compaction blocks included, in seq order — a thread replays byte for byte), the turn lock, the stop flag,
// today's agent spend and the user's cap. SERVER ONLY (the service-role client; every query scoped to user_id).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BetaMessageParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { utcDayStart } from "@/lib/mcp/guard";
import { AgentInputError } from "@/lib/agent/context";
import type { MessageRow } from "@/lib/agent/view";

export type ThreadRow = {
  id: string;
  user_id: string;
  title: string | null;
  status: "open" | "archived";
  created_at: string;
  updated_at: string;
  last_message_at: string | null;
  compaction: unknown;
  active_turn_id: string | null;
  active_turn_at: string | null;
  stop_requested_at: string | null;
};

export const THREAD_COLUMNS =
  "id, user_id, title, status, created_at, updated_at, last_message_at, compaction, active_turn_id, active_turn_at, stop_requested_at";
export const MESSAGE_COLUMNS =
  "id, seq, turn_id, role, content, cost_usd, created_at, stopped:usage->stopped, attachments:usage->attachments, compact:usage->compact, folded:usage->folded";
/** a turn lock older than this is dead (a turn is ≤ 300 s) */
export const TURN_LOCK_MS = 6 * 60 * 1000;
export const DEFAULT_AGENT_CAP_USD = 2;
const PAGE = 1000;

const fail = (what: string, e: { message: string } | null): never => {
  throw new Error(`The agent's ${what} (${e?.message ?? "no answer"}).`);
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isThreadId = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

export async function readThread(admin: SupabaseClient, userId: string, id: string): Promise<ThreadRow | null> {
  if (!isThreadId(id)) return null;
  const { data, error } = await admin.from("agent_threads").select(THREAD_COLUMNS).eq("id", id).eq("user_id", userId).maybeSingle();
  if (error) fail("thread could not be read", error);
  return (data as ThreadRow | null) ?? null;
}

/** Archives every open thread of the user but `keep` (one open thread per user — "New conversation" / picking one). */
async function archiveOthers(admin: SupabaseClient, userId: string, keep: string | null): Promise<void> {
  let q = admin.from("agent_threads").update({ status: "archived" }).eq("user_id", userId).eq("status", "open");
  if (keep) q = q.neq("id", keep);
  const { error } = await q;
  if (error) fail("threads could not be archived", error);
}

/** The user's current thread (the open one touched last), or a new one when there is none — or always new with `fresh`
 *  ("New conversation": the open one is archived first, every row kept). */
export async function currentThread(admin: SupabaseClient, userId: string, fresh = false): Promise<ThreadRow> {
  if (fresh) await archiveOthers(admin, userId, null);
  if (!fresh) {
    const { data, error } = await admin
      .from("agent_threads")
      .select(THREAD_COLUMNS)
      .eq("user_id", userId)
      .eq("status", "open")
      // updated_at moves on creation and on every turn's start and end: the thread touched last is the current one
      .order("updated_at", { ascending: false })
      .limit(1);
    if (error) fail("threads could not be read", error);
    const row = (data as ThreadRow[] | null)?.[0];
    if (row) return row;
  }
  const { data, error } = await admin.from("agent_threads").insert({ user_id: userId }).select(THREAD_COLUMNS).single();
  if (error || !data) fail("thread could not be made", error);
  return data as ThreadRow;
}

/** "Conversations": the user's threads, the one touched last first — a thread with no message yet is listed only when it
 *  is the current one. */
export type ThreadListItem = { id: string; title: string | null; status: "open" | "archived"; created_at: string; last_message_at: string | null; current: boolean };
export async function listThreads(admin: SupabaseClient, userId: string, limit = 30): Promise<ThreadListItem[]> {
  const { data, error } = await admin
    .from("agent_threads")
    .select("id, title, status, created_at, last_message_at, updated_at")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(limit + 10);
  if (error) fail("threads could not be read", error);
  const rows = (data ?? []) as (Omit<ThreadListItem, "current"> & { updated_at: string })[];
  const current = rows.find((r) => r.status === "open")?.id ?? null;
  return rows
    .filter((r) => r.last_message_at || r.id === current)
    .slice(0, limit)
    .map(({ id, title, status, created_at, last_message_at }) => ({ id, title, status, created_at, last_message_at, current: id === current }));
}

/** Picking a conversation: it becomes the open (current) one, every other is archived. Null = not the user's. */
export async function openThread(admin: SupabaseClient, userId: string, id: string): Promise<ThreadRow | null> {
  const t = await readThread(admin, userId, id);
  if (!t) return null;
  await archiveOthers(admin, userId, id);
  const { data, error } = await admin
    .from("agent_threads")
    .update({ status: "open", updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .select(THREAD_COLUMNS)
    .single();
  if (error) fail("thread could not be opened", error);
  return data as ThreadRow;
}

/** The title once, when the first message lands: its first 60 characters (Daniel 2026-10-13, "Conversations"). */
export const titleOf = (text: string): string => {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > 60 ? `${t.slice(0, 59).trimEnd()}…` : t;
};
export async function setTitleOnce(admin: SupabaseClient, threadId: string, text: string): Promise<void> {
  await admin.from("agent_threads").update({ title: titleOf(text) }).eq("id", threadId).is("title", null);
}

/** A page of a thread's messages, oldest first: the newest `limit` rows before seq `before` (null = the end). */
export async function pageMessages(
  admin: SupabaseClient,
  threadId: string,
  o: { before?: number | null; limit?: number } = {},
): Promise<{ rows: MessageRow[]; more: boolean }> {
  const limit = Math.max(1, Math.min(200, o.limit ?? 120));
  let q = admin.from("agent_messages").select(MESSAGE_COLUMNS).eq("thread_id", threadId);
  if (o.before) q = q.lt("seq", o.before);
  const { data, error } = await q.order("seq", { ascending: false }).limit(limit + 1);
  if (error) fail("messages could not be read", error);
  const rows = ((data ?? []) as MessageRow[]).map((r) => ({ ...r, seq: Number(r.seq) }));
  const more = rows.length > limit;
  return { rows: rows.slice(0, limit).reverse(), more };
}

/** Every message of a thread as the API takes it back (role + content, seq order) — the replay. */
export async function threadHistory(admin: SupabaseClient, threadId: string): Promise<BetaMessageParam[]> {
  const out: BetaMessageParam[] = [];
  for (let page = 0; page < 100; page++) {
    const { data, error } = await admin
      .from("agent_messages")
      .select("seq, role, content")
      .eq("thread_id", threadId)
      .order("seq", { ascending: true })
      .range(out.length, out.length + PAGE - 1);
    if (error) fail("messages could not be read", error);
    const rows = (data ?? []) as { role: "user" | "assistant"; content: BetaMessageParam["content"] }[];
    // a row with no blocks (an answer with nothing in it: its cost is kept) is not sent — the API refuses an empty message
    for (const r of rows) if (Array.isArray(r.content) && r.content.length) out.push({ role: r.role, content: r.content });
    if (rows.length < PAGE) break;
  }
  return out;
}

export async function insertMessage(
  admin: SupabaseClient,
  m: {
    threadId: string;
    userId: string;
    turnId: string;
    role: "user" | "assistant";
    content: unknown[];
    usage?: Record<string, unknown> | null;
    costUsd?: number;
    model?: string | null;
  },
): Promise<void> {
  const { error } = await admin.from("agent_messages").insert({
    thread_id: m.threadId,
    user_id: m.userId,
    turn_id: m.turnId,
    role: m.role,
    content: m.content,
    usage: m.usage ?? null,
    cost_usd: m.costUsd ?? 0,
    model: m.model ?? null,
  });
  if (error) fail("message could not be saved", error);
}

/** Takes the thread's turn lock (one turn at a time; a lock older than TURN_LOCK_MS is dead). false = a turn is running. */
export async function lockTurn(admin: SupabaseClient, userId: string, threadId: string, turnId: string, now = new Date()): Promise<boolean> {
  const stale = new Date(now.getTime() - TURN_LOCK_MS).toISOString();
  const { data, error } = await admin
    .from("agent_threads")
    .update({ active_turn_id: turnId, active_turn_at: now.toISOString(), stop_requested_at: null, updated_at: now.toISOString() })
    .eq("id", threadId)
    .eq("user_id", userId)
    .or(`active_turn_id.is.null,active_turn_at.lt.${stale}`)
    .select("id");
  if (error) fail("thread could not be locked", error);
  return (data?.length ?? 0) > 0;
}

/** Ends the turn: the lock off, last_message_at, the title (the first message's start) when it has none. */
export async function endTurn(
  admin: SupabaseClient,
  threadId: string,
  turnId: string,
  patch: { lastMessageAt: string; title?: string | null; compaction?: unknown },
): Promise<void> {
  const set: Record<string, unknown> = {
    active_turn_id: null,
    active_turn_at: null,
    stop_requested_at: null,
    last_message_at: patch.lastMessageAt,
    updated_at: new Date().toISOString(),
  };
  if (patch.compaction !== undefined) set.compaction = patch.compaction;
  const { error } = await admin.from("agent_threads").update(set).eq("id", threadId).eq("active_turn_id", turnId);
  if (error) console.error(`agent: the turn lock of ${threadId} was not released: ${error.message}`);
  if (patch.title) {
    await admin.from("agent_threads").update({ title: patch.title }).eq("id", threadId).is("title", null);
  }
}

/** Whether the owner pressed Stop for this turn (POST …/stop — maybe on another instance than the stream). */
export async function stopRequested(admin: SupabaseClient, threadId: string, turnId: string): Promise<boolean> {
  const { data } = await admin.from("agent_threads").select("active_turn_id, stop_requested_at").eq("id", threadId).maybeSingle();
  const r = data as { active_turn_id: string | null; stop_requested_at: string | null } | null;
  return !!r && (r.active_turn_id !== turnId || !!r.stop_requested_at);
}

export async function requestStop(admin: SupabaseClient, userId: string, threadId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("agent_threads")
    .update({ stop_requested_at: new Date().toISOString() })
    .eq("id", threadId)
    .eq("user_id", userId)
    .not("active_turn_id", "is", null)
    .select("id");
  if (error) fail("stop could not be saved", error);
  return (data?.length ?? 0) > 0;
}

/** Σ agent_messages.cost_usd of this user since 00:00 UTC. */
export async function agentSpentToday(admin: SupabaseClient, userId: string, now = new Date()): Promise<number> {
  let sum = 0;
  let seen = 0;
  for (let page = 0; page < 50; page++) {
    const { data, error } = await admin
      .from("agent_messages")
      .select("cost_usd")
      .eq("user_id", userId)
      .gte("created_at", utcDayStart(now))
      .gt("cost_usd", 0)
      .order("created_at")
      .range(seen, seen + PAGE - 1);
    if (error) fail("spend could not be read", error);
    const rows = (data ?? []) as { cost_usd: unknown }[];
    for (const r of rows) sum += Number(r.cost_usd) || 0;
    seen += rows.length;
    if (rows.length < PAGE) break;
  }
  return Math.round(sum * 1e8) / 1e8;
}

/** profiles.agent_daily_cap_usd (default 2.00) + whether the account is active. */
export async function agentCap(admin: SupabaseClient, userId: string): Promise<{ capUsd: number; active: boolean }> {
  const { data, error } = await admin.from("profiles").select("agent_daily_cap_usd, is_active").eq("id", userId).maybeSingle();
  if (error) fail("budget could not be read", error);
  const r = data as { agent_daily_cap_usd?: unknown; is_active?: unknown } | null;
  const cap = Number(r?.agent_daily_cap_usd);
  return { capUsd: Number.isFinite(cap) && cap >= 0 ? cap : DEFAULT_AGENT_CAP_USD, active: r?.is_active !== false };
}

export { AgentInputError };
