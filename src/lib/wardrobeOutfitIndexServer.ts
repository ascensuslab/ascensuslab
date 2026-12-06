// RD1l (2026-12-06, Adam: a raw and its extracted outfit are found at ANY time): the outfit index's database reads — the
// SERVER side of wardrobeExtractedFrom.ts buildOutfitIndex. Shared by GET /api/wardrobe/extracted-from (every mode),
// Save to Library's made_from write (from-outputs) and the backfill (scripts/wardrobe-made-from-backfill.mts).
// Every read is scoped to the account (user_id), asks only the columns it needs, and pages by KEYSET — no bound:
//   · the copies: wardrobe_items whose url is a Save to Library copy, by id (with made_from; the column missing →
//     read again without it — supabase/phase-rd1l-wardrobe-made-from.sql not applied yet);
//   · the outputs: generations made by a run (params.workflow.runId), newest first by created_at (the
//     (user_id, created_at desc) index), the rows sharing the page's last instant read whole so none is skipped;
//   · the runs (parts of 100 ids), the raws (parts of 50 urls / 100 ids);
//   · the unlinked: the Trash's rows that hold wardrobe_character_items (an unlink's "removed from <her>", a deleted
//     character's links), by id — the table missing → none.

import type { SupabaseClient } from "@supabase/supabase-js";
import { storageBase } from "@/lib/brand";
import { cachedOutfitIndex } from "@/lib/wardrobePairsCache";
import { buildOutfitIndex, type ExtractedRunRow, type IndexCopyRow, type IndexOutput, type OutfitIndex, type OutfitIndexDeps } from "@/lib/wardrobeExtractedFrom";

const PAGE = 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const chunk = <T,>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const uuids = (xs: readonly string[]) => [...new Set(xs.filter((x) => UUID_RE.test(x)).map((x) => x.toLowerCase()))];
/** the parts of a long list read at once (one round trip, not one per part); the answers keep the parts' order */
const perPart = async <T, R>(xs: readonly T[], n: number, read: (part: T[]) => Promise<R[]>): Promise<R[]> => (await Promise.all(chunk(xs, n).map(read))).flat();

type DbError = { code?: string | null; message?: string | null };
/** wardrobe_items.made_from is not there: Postgres 42703 (a read), PostgREST PGRST204 (a write) — naming the column */
export const isMissingMadeFrom = (e: DbError | null | undefined): boolean => !!e && (e.code === "42703" || e.code === "PGRST204") && /made_from/.test(e.message ?? "");
const isMissingTable = (e: DbError | null | undefined): boolean => !!e && ["42P01", "PGRST205"].includes(e.code ?? "");

/** the index's reads for one account (see the header) */
export function outfitIndexDeps(admin: SupabaseClient, accountId: string): OutfitIndexDeps {
  const copyPrefix = `${storageBase()}/wardrobe/${accountId}/outfit/studio-%`;
  return {
    copies: async () => {
      const out: IndexCopyRow[] = [];
      let withMadeFrom = true;
      let last: string | null = null;
      for (;;) {
        let q = admin
          .from("wardrobe_items")
          .select(withMadeFrom ? "id, url, created_at, made_from" : "id, url, created_at")
          .eq("user_id", accountId)
          .like("url", copyPrefix);
        if (last) q = q.gt("id", last);
        const { data, error } = await q.order("id", { ascending: true }).limit(PAGE);
        if (error) {
          if (withMadeFrom && isMissingMadeFrom(error)) {
            withMadeFrom = false;
            out.length = 0;
            last = null;
            continue;
          }
          throw new Error(`wardrobe_items read: ${error.message}`);
        }
        const rows = (data ?? []) as unknown as Record<string, unknown>[];
        for (const r of rows)
          out.push({
            id: String(r.id),
            url: String(r.url),
            created_at: typeof r.created_at === "string" ? r.created_at : null,
            ...(withMadeFrom ? { made_from: typeof r.made_from === "string" ? r.made_from : null } : {}),
          });
        if (rows.length < PAGE) return out;
        last = String(rows[rows.length - 1].id);
      }
    },
    eachOutput: async (visit) => {
      const seen = new Set<string>();
      const take = (rows: Record<string, unknown>[]) => {
        for (const g of rows) {
          const gid = String(g.id);
          if (seen.has(gid)) continue;
          seen.add(gid);
          const runId = typeof g.run === "string" && UUID_RE.test(g.run) ? g.run : null;
          if (Array.isArray(g.image_urls)) for (const u of g.image_urls) if (typeof u === "string") visit({ url: u, runId } satisfies IndexOutput);
        }
      };
      const base = () => admin.from("generations").select("id, created_at, image_urls, run:params->workflow->>runId").eq("user_id", accountId).not("params->workflow->>runId", "is", null);
      const page = async (before: string | null) => {
        let q = base();
        if (before) q = q.lt("created_at", before);
        const { data, error } = await q.order("created_at", { ascending: false }).limit(PAGE);
        if (error) throw new Error(`generations read: ${error.message}`);
        return (data ?? []) as unknown as Record<string, unknown>[];
      };
      let rows = await page(null);
      for (;;) {
        take(rows);
        if (rows.length < PAGE) return;
        const at = rows[rows.length - 1].created_at;
        if (typeof at !== "string") return;
        // the rows at the page's last instant, whole (a page may cut through them; the next page starts strictly before)
        // — read BESIDE the next page (one round trip a page)
        const [same, next] = await Promise.all([base().eq("created_at", at), page(at)]);
        if (same.error) throw new Error(`generations read: ${same.error.message}`);
        take((same.data ?? []) as unknown as Record<string, unknown>[]);
        rows = next;
      }
    },
    runs: (ids) =>
      perPart(uuids(ids), 100, async (part) => {
        const { data, error } = await admin.from("workflow_runs").select("id, parent_run_id, stamp:params->studio").eq("user_id", accountId).in("id", part);
        if (error) throw new Error(`workflow_runs read: ${error.message}`);
        return ((data ?? []) as { id: unknown; parent_run_id: unknown; stamp: unknown }[]).map(
          (r): ExtractedRunRow => ({ id: String(r.id), parent_run_id: typeof r.parent_run_id === "string" ? r.parent_run_id : null, stamp: r.stamp }),
        );
      }),
    itemsOfUrls: (urls) =>
      perPart([...new Set(urls)], 50, async (part) => {
        const { data, error } = await admin.from("wardrobe_items").select("id, url").eq("user_id", accountId).in("url", part);
        if (error) throw new Error(`wardrobe_items read: ${error.message}`);
        return ((data ?? []) as { id: unknown; url: unknown }[]).map((r) => ({ id: String(r.id), url: String(r.url) }));
      }),
    itemsOfIds: (ids) =>
      perPart(uuids(ids), 100, async (part) => {
        const { data, error } = await admin.from("wardrobe_items").select("id, url").eq("user_id", accountId).in("id", part);
        if (error) throw new Error(`wardrobe_items read: ${error.message}`);
        return ((data ?? []) as { id: unknown; url: unknown }[]).map((r) => ({ id: String(r.id), url: String(r.url) }));
      }),
    unlinked: async () => {
      const out = new Set<string>();
      let last: string | null = null;
      for (;;) {
        let q = admin.from("trash_items").select("id, tables:payload->tables").eq("user_id", accountId).in("kind", ["library_links", "character"]);
        if (last) q = q.gt("id", last);
        const { data, error } = await q.order("id", { ascending: true }).limit(200);
        if (error) {
          if (isMissingTable(error)) return [];
          throw new Error(`trash_items read: ${error.message}`);
        }
        const rows = (data ?? []) as { id: unknown; tables: unknown }[];
        for (const r of rows)
          if (Array.isArray(r.tables))
            for (const t of r.tables)
              if (isObj(t) && t.t === "wardrobe_character_items" && Array.isArray(t.rows))
                for (const row of t.rows) if (isObj(row) && typeof row.item_id === "string" && UUID_RE.test(row.item_id)) out.add(row.item_id.toLowerCase());
        if (rows.length < 200) return [...out];
        last = String(rows[rows.length - 1].id);
      }
    },
  };
}

/** The account's outfit index, from the server's short cache (wardrobePairsCache.ts) or built now. */
export function readOutfitIndex(admin: SupabaseClient, accountId: string, ownerIds: readonly string[]): Promise<OutfitIndex> {
  return cachedOutfitIndex(accountId, () => buildOutfitIndex(outfitIndexDeps(admin, accountId), accountId, ownerIds));
}

/** RD1l: made_from written on these copies, ONLY where it is still null (a link once set is never moved), one update per
 *  raw, scoped to the account. → "missing" while the column is not there (nothing written), else how many asked. */
export async function writeMadeFrom(admin: SupabaseClient, accountId: string, rows: readonly { id: string; madeFrom: string }[]): Promise<number | "missing"> {
  const byRaw = new Map<string, string[]>();
  for (const r of rows) if (UUID_RE.test(r.id) && UUID_RE.test(r.madeFrom)) byRaw.set(r.madeFrom.toLowerCase(), [...(byRaw.get(r.madeFrom.toLowerCase()) ?? []), r.id.toLowerCase()]);
  let n = 0;
  for (const [raw, ids] of byRaw)
    for (const part of chunk(ids, 100)) {
      const { error } = await admin.from("wardrobe_items").update({ made_from: raw }).eq("user_id", accountId).in("id", part).is("made_from", null);
      if (error) {
        if (isMissingMadeFrom(error)) return "missing";
        throw new Error(`wardrobe_items made_from write: ${error.message}`);
      }
      n += part.length;
    }
  return n;
}
