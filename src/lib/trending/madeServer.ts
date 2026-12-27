// HD1 (2026-12-19): the items made from (lib/trending/made.ts), read on the server for the Status filter — the same rows
// and the same count as the ✦ badges: the account's top-level runs that name an original (the browser's read,
// components/originals/useOriginalUses.ts readAll, scoped here by the account), the posts of the ids that carry none
// (UB1: from the list itself, else GET /api/originals' read, originalsServer.ts originalItems), and the runs' finished
// outputs (madeOutputsServer.ts countOutputs — POST /api/originals' count). SERVER-ONLY (service role, every read scoped
// by the account). Kept per account for MADE_TTL_MS (a generation takes longer than that to finish; the view reads this
// on every answer and its poll). A failed read answers nothing made (the Status then reads the marks alone) — never a
// failed view.

import type { SupabaseClient } from "@supabase/supabase-js";
import { COUNT_MAX_RUNS } from "@/lib/madeOutputs";
import { countOutputs } from "@/lib/madeOutputsServer";
import { USES_MAX_ROWS, USES_PAGE, idsWithoutPost, segId, usesOf, type UseRow } from "@/lib/originals";
import { originalItems } from "@/lib/originalsServer";
import { postKeyOfId, postKeyOfItem } from "@/lib/trending/postKey";
import { madeOfItems, runsOfItems } from "@/lib/trending/made";
import type { TrendingItem } from "@/lib/trending/types";
import type { TrendingSource } from "@/lib/trending/source";

export const MADE_TTL_MS = 30_000;
/** the ids looked up for their post in one read (GET /api/originals' own cap) */
const POST_LOOKUP_MAX = 200;
const MADE_ACCOUNTS_MAX = 50;

type MadeCache = { at: number; rows: UseRow[]; posts: Map<string, string | null>; outputs: Map<string, number> };
const cache = new Map<string, MadeCache>();
/** the golden's reset (view.ts setViewDeps) */
export const clearMadeCache = (): void => cache.clear();

async function readUseRows(admin: SupabaseClient, accountId: string): Promise<UseRow[]> {
  const out: UseRow[] = [];
  for (let from = 0; from < USES_MAX_ROWS; from += USES_PAGE) {
    const { data, error } = await admin
      .from("workflow_runs")
      .select("id, created_at, originals:params->originals, character:params->>characterId")
      .eq("user_id", accountId)
      .not("params->originals", "is", null)
      .is("parent_run_id", null)
      .order("created_at", { ascending: false })
      .range(from, from + USES_PAGE - 1);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as unknown as { id: string; created_at: string; originals: unknown; character: string | null }[];
    for (const r of page) out.push({ id: r.id, at: r.created_at, originals: r.originals, character: r.character });
    if (page.length < USES_PAGE) break;
  }
  return out;
}

/** the account's uses, kept MADE_TTL_MS (starts as soon as the account is known — beside the view's first round) */
export async function madeContextOf(admin: SupabaseClient, accountId: string, now = Date.now()): Promise<MadeCache> {
  const hit = cache.get(accountId);
  if (hit && now - hit.at < MADE_TTL_MS) return hit;
  const ctx: MadeCache = { at: now, rows: await readUseRows(admin, accountId), posts: new Map(), outputs: new Map() };
  cache.delete(accountId);
  cache.set(accountId, ctx);
  while (cache.size > MADE_ACCOUNTS_MAX) cache.delete(cache.keys().next().value as string);
  return ctx;
}

/** the items of `items` made from (made.ts MadeById, only the made ones). `ctx` = madeContextOf's answer (or its read).
 *  THROWS on a failed read: for a reader that must not take "not read" for "not made" (saved/savedReels.ts). */
export async function readMadeOf(
  admin: SupabaseClient,
  source: Pick<TrendingSource, "getMany">,
  accountId: string,
  items: readonly Pick<TrendingItem, "id" | "original_url">[],
  ctx?: Promise<MadeCache>,
): Promise<Record<string, string[]>> {
  const c = await (ctx ?? madeContextOf(admin, accountId));
  if (!c.rows.length || !items.length) return {};
  // UB1: the posts of the used ids that carry none — the list's own items first, then a lookup of the rest
  for (const it of items) if (!postKeyOfId(it.id) && !c.posts.has(segId(it.id))) c.posts.set(segId(it.id), postKeyOfItem(it));
  const missing = idsWithoutPost(c.rows, c.posts).slice(0, POST_LOOKUP_MAX);
  if (missing.length) {
    const found = new Map((await originalItems(source, admin, missing)).map((it) => [segId(it.id), it] as const));
    for (const id of missing) {
      const it = found.get(segId(id));
      c.posts.set(segId(id), it ? postKeyOfItem(it) : null);
    }
  }
  const uses = usesOf(c.rows, c.posts);
  const want = runsOfItems(items, uses).filter((r) => !c.outputs.has(r));
  for (let i = 0; i < want.length; i += COUNT_MAX_RUNS) {
    const part = want.slice(i, i + COUNT_MAX_RUNS);
    const { outputs } = await countOutputs(admin, accountId, part);
    for (const r of part) c.outputs.set(r, outputs[r] ?? 0);
  }
  return madeOfItems(items, uses, c.outputs);
}

/** the same, for a view: a failed read answers nothing made, never a failed view */
export async function madeOf(...args: Parameters<typeof readMadeOf>): Promise<Record<string, string[]>> {
  try {
    return await readMadeOf(...args);
  } catch (e) {
    console.warn("trending: what was made could not be read", e instanceof Error ? e.message : e);
    return {};
  }
}
