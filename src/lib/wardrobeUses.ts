// The Library's "Used in" (LB2, 2026-11-04 — docs/LIBRARY.md "Used in"; Daniel: "when you click on it, it shows like open
// original, you can go to the video that this thing was used in"). SERVER ONLY (the service-role client; kept free of
// next/* and "server-only" — store.ts imports it and the Trigger.dev worker bundles store.ts).
//
//   collectStorageUrls(value)    every string anywhere in a run's inputs (objects and arrays, depth ≤ 8) that is a file on
//                                OUR storage (media.isOwnStorageUrl), each once, in the order met
//   recordRunUses(admin, rows)   the run rows createRun inserted (id, user_id, inputs) → the account's wardrobe_items whose
//                                url is among their URLs (one `in (…)` read a 40 URLs) → wardrobe_uses { item_id, run_id,
//                                user_id } upserted (on conflict (item_id, run_id) ignored). No URL → nothing read. Every
//                                Library picture counts — a reference filed at upload, an outfit, a background or a prop
//                                picked from the Library. NEVER throws (createRun awaits it after its insert succeeded): the
//                                table missing (supabase/phase-bz-library-uses.sql not applied — Postgres 42P01, PostgREST
//                                PGRST205) → one console.warn per process; any other error → a warn; either way the run
//                                stands as made.
//   listWardrobeUses(admin, account, item)  GET /api/wardrobe/uses: the runs the account's picture was used in, newest
//                                first, ≤ 50 — { runId, at (the run's created_at), name (workflowRunName — History's), status };
//                                a batch's child whose PARENT is listed too is left out (the parent stands for the batch —
//                                its History page shows the items; Fable, LB2 follow-up); a child alone stays;
//                                null = not the account's picture (the route's 404); the table missing → [].

import type { SupabaseClient } from "@supabase/supabase-js";
import { isOwnStorageUrl } from "@/lib/media";
import { workflowRunName } from "@/lib/imageEdit/models";
import type { WardrobeUse } from "@/lib/wardrobe";

/** how deep collectStorageUrls looks into a run's inputs (a picture slot is { url, name } inside a role, inside a list …) */
export const USES_MAX_DEPTH = 8;
/** "Used in" lists at most this many runs */
export const USES_LIMIT = 50;
/** URLs a read: PostgREST takes the `in (…)` list in the query string (≈ 115 characters a URL, encoded — 40 stay well under
 *  postgrest-js' 8 000-character hint) */
const URLS_PER_READ = 40;
/** use rows an upsert */
const ROWS_PER_WRITE = 500;

type Obj = Record<string, unknown>;
type DbError = { code?: string | null; message?: string | null } | null | undefined;

/** wardrobe_uses is not there (the migration not applied): Postgres 42P01, PostgREST PGRST205 / its words */
export function isMissingUsesTable(e: DbError): boolean {
  if (!e) return false;
  if (e.code === "42P01" || e.code === "PGRST205") return true;
  return /relation .*wardrobe_uses.* does not exist|could not find the table .*wardrobe_uses/i.test(e.message ?? "");
}

/** Every string anywhere in `value` (objects and arrays, ≤ USES_MAX_DEPTH levels down) that is a file on our storage —
 *  each once, in the order met. A foreign host, a data: URI, any other string → left out. */
export function collectStorageUrls(value: unknown, maxDepth = USES_MAX_DEPTH): string[] {
  const out = new Set<string>();
  const walk = (v: unknown, depth: number) => {
    if (typeof v === "string") {
      if (isOwnStorageUrl(v)) out.add(v);
      return;
    }
    if (depth >= maxDepth || !v || typeof v !== "object") return;
    for (const x of Array.isArray(v) ? v : Object.values(v as Obj)) walk(x, depth + 1);
  };
  walk(value, 0);
  return [...out];
}

let warnedMissing = false;
/** The golden: forget that the missing table was already warned about. */
export function resetUsesWarning(): void {
  warnedMissing = false;
}
function warnUses(e: unknown): void {
  const err = (e && typeof e === "object" ? e : null) as DbError;
  if (isMissingUsesTable(err)) {
    if (warnedMissing) return;
    warnedMissing = true;
    console.warn("wardrobe_uses is missing (run supabase/phase-bz-library-uses.sql): runs are not linked to Library pictures yet");
    return;
  }
  const msg = e instanceof Error ? e.message : (err?.message ?? String(e));
  console.warn(`wardrobe_uses not recorded: ${msg}`);
}

const chunks = <T,>(xs: readonly T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
};

/** The run rows a createRun inserted → their uses of the account's Library pictures (see the header). Never throws. */
export async function recordRunUses(
  admin: SupabaseClient,
  rows: readonly { id: string; user_id: string; inputs: unknown }[],
): Promise<void> {
  try {
    // per account (a createRun writes one), each run's URLs
    const byUser = new Map<string, { runId: string; urls: string[] }[]>();
    for (const r of rows) {
      const urls = collectStorageUrls(r.inputs);
      if (!urls.length) continue;
      byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), { runId: r.id, urls }]);
    }
    if (!byUser.size) return;
    for (const [userId, runs] of byUser) {
      const all = [...new Set(runs.flatMap((r) => r.urls))];
      const itemsByUrl = new Map<string, string[]>();
      for (const part of chunks(all, URLS_PER_READ)) {
        const { data, error } = await admin.from("wardrobe_items").select("id, url").eq("user_id", userId).in("url", part);
        if (error) return warnUses(error);
        for (const it of (data ?? []) as { id: unknown; url: unknown }[]) {
          if (typeof it.id !== "string" || typeof it.url !== "string") continue;
          itemsByUrl.set(it.url, [...(itemsByUrl.get(it.url) ?? []), it.id]);
        }
      }
      if (!itemsByUrl.size) continue;
      const uses: { item_id: string; run_id: string; user_id: string }[] = [];
      const seen = new Set<string>();
      for (const run of runs) {
        for (const url of run.urls) {
          for (const itemId of itemsByUrl.get(url) ?? []) {
            const k = `${itemId}/${run.runId}`;
            if (seen.has(k)) continue;
            seen.add(k);
            uses.push({ item_id: itemId, run_id: run.runId, user_id: userId });
          }
        }
      }
      for (const part of chunks(uses, ROWS_PER_WRITE)) {
        const { error } = await admin.from("wardrobe_uses").upsert(part, { onConflict: "item_id,run_id", ignoreDuplicates: true });
        if (error) return warnUses(error);
      }
    }
  } catch (e) {
    warnUses(e);
  }
}

/** The runs the account's picture was used in, newest first (≤ USES_LIMIT); null = not the account's picture. The table
 *  missing → []. Any other database error throws (the route answers 500). */
export async function listWardrobeUses(admin: SupabaseClient, accountId: string, itemId: string): Promise<WardrobeUse[] | null> {
  const item = await admin.from("wardrobe_items").select("id").eq("id", itemId).eq("user_id", accountId).maybeSingle();
  if (item.error) throw new Error(`wardrobe_items read: ${item.error.message}`);
  if (!item.data) return null;
  const read = await admin
    .from("wardrobe_uses")
    .select("run_id, used_at")
    .eq("item_id", itemId)
    .eq("user_id", accountId)
    .order("used_at", { ascending: false })
    .limit(USES_LIMIT);
  if (read.error) {
    if (isMissingUsesTable(read.error)) return [];
    throw new Error(`wardrobe_uses read: ${read.error.message}`);
  }
  const uses = (read.data ?? []) as { run_id: unknown; used_at: unknown }[];
  const ids = [...new Set(uses.map((u) => u.run_id).filter((x): x is string => typeof x === "string"))];
  if (!ids.length) return [];
  const runs = await admin
    .from("workflow_runs")
    .select("id, parent_run_id, workflow_slug, name:definition->>name, model:inputs->>model, status, created_at")
    .eq("user_id", accountId)
    .in("id", ids);
  if (runs.error) throw new Error(`workflow_runs read: ${runs.error.message}`);
  const byId = new Map(((runs.data ?? []) as Obj[]).map((r) => [String(r.id), r]));
  const out: WardrobeUse[] = [];
  for (const u of uses) {
    const r = typeof u.run_id === "string" ? byId.get(u.run_id) : undefined;
    if (!r) continue; // a run removed in between (its uses go with it)
    // a batch's child whose parent is listed: the parent's row stands for the batch
    if (typeof r.parent_run_id === "string" && byId.has(r.parent_run_id)) continue;
    const at = typeof r.created_at === "string" ? r.created_at : typeof u.used_at === "string" ? u.used_at : "";
    out.push({
      runId: String(r.id),
      at,
      name: workflowRunName({ workflow_slug: (r.workflow_slug as string | null) ?? null, model: (r.model as string | null) ?? null, name: (r.name as string | null) ?? null }),
      status: typeof r.status === "string" ? r.status : "",
    });
  }
  // newest first by the run's own time (the uses' order breaks a tie: a batch's parent and children share one)
  return out
    .map((u, i) => ({ u, i }))
    .sort((a, b) => (a.u.at < b.u.at ? 1 : a.u.at > b.u.at ? -1 : a.i - b.i))
    .map((x) => x.u);
}
