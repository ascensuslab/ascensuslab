// Trending's copies (slice H2, 2026-10-14 — docs/TRENDING_HUB_PLAN.md "The contract", Fable's call 5; the table:
// supabase/phase-ba-trending-hub.sql `trending_copies`). SERVER-ONLY.
//   withCopies(userId, items)  the `copies` field on every trending item answer (GET /api/trending, a profile's reels /
//                              posts): the user's rows for the page's items, newest first. A read that fails (the table
//                              not there yet) leaves the field off — the page never breaks on it.
//   settleTrendingCopy(…)      a child run reached a terminal state (runner.ts, where a run's status is written): the
//                              copy row flips — done + the Done mark for its character through the MCP's own writer
//                              (markDone: source_marks + the agency mirror on models_done), failed on a failure or a
//                              cancel. Guarded by "is there a trending_copies row for this run" — one query, and only
//                              for runs whose params carry the copy note (a child inherits its batch's params), so every
//                              other run (and every golden's fake database) never reaches the table. Never throws.

import type { SupabaseClient } from "@supabase/supabase-js";
import { COPY_RUN_NOTE, copiesByItem, settledStatusOf } from "@/components/trending/copy/copyModel";
import type { TrendingItem } from "@/lib/trending/types";

const COLS = "item_id, character_id, run_id, batch_id, status, created_at";

/** the page's items with their `copies` (a failed read → the items as they were) */
export async function withCopies<T extends Pick<TrendingItem, "id">>(userId: string, items: T[], admin?: SupabaseClient): Promise<(T & { copies?: TrendingItem["copies"] })[]> {
  if (!items.length) return items;
  try {
    const db = admin ?? (await import("@/lib/supabase/server")).createAdminClient();
    const ids = [...new Set(items.map((i) => i.id))];
    const rows: { item_id: string; character_id: string; run_id: string; batch_id: string | null; status: string; created_at: string }[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await db.from("trending_copies").select(COLS).eq("user_id", userId).in("item_id", ids.slice(i, i + 100));
      if (error) throw new Error(error.message);
      rows.push(...((data ?? []) as typeof rows));
    }
    if (!rows.length) return items;
    const by = copiesByItem(rows);
    return items.map((it) => (by.has(it.id) ? { ...it, copies: by.get(it.id) } : it));
  } catch (e) {
    console.warn(`trending copies not read: ${e instanceof Error ? e.message : String(e)}`);
    return items;
  }
}

type RunLike = { id: string; user_id: string; parent_run_id?: string | null; params?: unknown };

/** see the header. `status` = the run's new terminal status. */
export async function settleTrendingCopy(admin: SupabaseClient, run: RunLike, status: string): Promise<void> {
  const flip = settledStatusOf(status);
  if (!flip) return;
  const note = run.params && typeof run.params === "object" ? (run.params as { note?: unknown }).note : null;
  if (note !== COPY_RUN_NOTE) return;
  try {
    const { data, error } = await admin
      .from("trending_copies")
      .update({ status: flip, settled_at: new Date().toISOString() })
      .eq("run_id", run.id)
      .eq("status", "queued")
      .select("item_id, character_id, user_id");
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as { item_id: string; character_id: string; user_id: string }[];
    if (flip !== "done") return;
    if (!rows.length) return;
    const [{ markDone }, { dbMarks }, { getSource }, { copyItemMedia }] = await Promise.all([
      import("@/lib/mcp/tools/trending"),
      import("@/lib/trending/marks"),
      import("@/lib/trending/source"),
      import("@/lib/trending/copy"),
    ]);
    for (const r of rows) {
      try {
        await markDone({ source: getSource, copy: copyItemMedia }, dbMarks(admin), r.user_id, { source: { trending_id: r.item_id }, character_id: r.character_id, run_id: run.id }, false);
      } catch (e) {
        console.error(`trending copy ${run.id}: the Done mark was not written: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  } catch (e) {
    console.error(`trending copy ${run.id}: not settled: ${e instanceof Error ? e.message : String(e)}`);
  }
}
