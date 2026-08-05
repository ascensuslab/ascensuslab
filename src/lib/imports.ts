import type { SupabaseClient } from "@supabase/supabase-js";
import { getDatasetItems, getRun } from "@/lib/apify";
import { ADAPTERS, type Platform } from "@/lib/import-adapters";
import { streamUrlToR2 } from "@/lib/r2";

// The import pipeline's core, shared by three callers exactly like
// applyTerminalStatus is for generations:
//   /api/webhooks/apify  (prod push)   → ingestApifyRun
//   /api/imports/reconcile (dev poll + safety net) → ingestApifyRun + finalize
//   /api/imports/drain   (media fetcher, self-invoked + client fallback)
// All paths are idempotent: ingest inserts with on-conflict-ignore on
// (account_id, post_id, media_idx); drain claims items via a conditional
// pending→fetching update; finalize only fires when nothing is pending.

const EGRESS_USD_PER_GB = 0.09; // R2-out estimate (handoff §4: dominant at scale)

export type JobRow = {
  id: string;
  account_id: string;
  user_id: string;
  status: string;
  apify_run_id: string | null;
  apify_dataset_id: string | null;
  found: number;
  cost_usd: number;
  params: Record<string, unknown> | null;
};

/**
 * Secondary actor runs (adapter.extraRuns — e.g. Instagram reels) live in the
 * job's params JSON, not in columns: `params.extraRuns = [{actorId, runId,
 * datasetId}]`. Parse defensively — older jobs have none.
 */
export function extraRunsOf(
  params: Record<string, unknown> | null | undefined,
): { runId: string; datasetId: string | null }[] {
  const list = (params as { extraRuns?: unknown } | null)?.extraRuns;
  if (!Array.isArray(list)) return [];
  return list
    .filter((r): r is { runId: string; datasetId?: unknown } => typeof (r as { runId?: unknown })?.runId === "string")
    .map((r) => ({ runId: r.runId, datasetId: typeof r.datasetId === "string" ? r.datasetId : null }));
}

type AccountRow = { id: string; platform: Platform; handle: string };

/**
 * Apify run finished → pull the dataset, normalize via the platform adapter,
 * insert import_items (dupes ignored — that IS incremental sync), move the
 * job to `fetching`. Safe to call twice: the second call inserts nothing new.
 */
export async function ingestApifyRun(
  admin: SupabaseClient,
  jobId: string,
): Promise<{ found: number; inserted: number } | { error: string }> {
  const { data: job } = await admin
    .from("import_jobs")
    .select("id, account_id, user_id, status, apify_run_id, apify_dataset_id, found, cost_usd, params")
    .eq("id", jobId)
    .maybeSingle<JobRow>();
  if (!job) return { error: "unknown job" };
  if (!job.apify_run_id) return { error: "job has no run" };
  if (["done", "failed", "cancelled"].includes(job.status)) {
    return { found: job.found, inserted: 0 };
  }

  // The primary run governs the job's fate; extras (IG reels) are best-effort
  // — but ingest waits for ALL of them so one merged pass sees every dataset.
  const run = await getRun(job.apify_run_id);
  const extras = await Promise.all(extraRunsOf(job.params).map((x) => getRun(x.runId)));
  const live = (r: { status: string }) => r.status === "RUNNING" || r.status === "READY";
  if (live(run) || extras.some(live)) return { error: "still running" };
  if (run.status !== "SUCCEEDED") {
    // ABORTED = the user cancelled (via /api/imports/cancel or the Apify
    // console) — not a failure. Whoever writes first wins the race; both
    // paths agree on "cancelled".
    const cancelled = run.status === "ABORTED";
    await admin
      .from("import_jobs")
      .update({
        status: cancelled ? "cancelled" : "failed",
        error: cancelled ? null : `apify run ${run.status}`,
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobId)
      .in("status", ["running", "fetching"]);
    return { error: `run ${run.status}` };
  }

  const { data: account } = await admin
    .from("import_accounts")
    .select("id, platform, handle")
    .eq("id", job.account_id)
    .maybeSingle<AccountRow>();
  if (!account) return { error: "unknown account" };

  const datasetId = job.apify_dataset_id ?? run.defaultDatasetId;
  const raw = await getDatasetItems(datasetId);
  // Failed extras are simply skipped — the posts dataset still imports.
  for (const x of extras) {
    if (x.status !== "SUCCEEDED" || !x.defaultDatasetId) continue;
    raw.push(...(await getDatasetItems(x.defaultDatasetId)));
  }
  const adapter = ADAPTERS[account.platform];
  const posts = adapter.parseItems(raw);

  // Account avatar (design drop 8: accounts are identified by profile
  // picture). The scrape CDN URL expires, so copy it to R2 now. Entirely
  // non-fatal — pre-phase-s3 DBs have no avatar_url column and the UI has a
  // glyph fallback.
  try {
    const avatarSrc = adapter.avatarOf(raw, account.handle);
    if (avatarSrc) {
      const key = `imports/${job.user_id}/${account.platform}/${account.handle}/avatar.jpg`;
      const { url } = await streamUrlToR2(avatarSrc, key);
      await admin.from("import_accounts").update({ avatar_url: url }).eq("id", account.id);
    }
  } catch {}

  const rows = posts.flatMap((post) =>
    post.media.map((m, idx) => ({
      job_id: job.id,
      account_id: account.id,
      user_id: job.user_id,
      platform: account.platform,
      post_id: post.postId,
      media_idx: idx,
      media_type: m.type,
      post_url: post.postUrl ?? null,
      caption: post.caption?.slice(0, 2000) ?? null,
      posted_at: post.postedAt ?? null,
      media_url: m.url,
      poster_url: m.posterUrl ?? null, // transient until drain copies it
      width: m.width ?? null,
      height: m.height ?? null,
    })),
  );

  let inserted = 0;
  if (rows.length) {
    // upsert+ignoreDuplicates = insert … on conflict do nothing.
    const { data, error } = await admin
      .from("import_items")
      .upsert(rows, { onConflict: "account_id,post_id,media_idx", ignoreDuplicates: true })
      .select("id");
    if (error) return { error: error.message };
    inserted = data?.length ?? 0;
  }

  await admin
    .from("import_jobs")
    .update({
      status: "fetching",
      found: rows.length,
      apify_dataset_id: datasetId,
      cost_usd:
        run.usageTotalUsd == null && !extras.length
          ? job.cost_usd
          : (run.usageTotalUsd ?? 0) + extras.reduce((sum, x) => sum + (x.usageTotalUsd ?? 0), 0),
    })
    .eq("id", jobId)
    .in("status", ["running"]);
  return { found: rows.length, inserted };
}

/**
 * Fetch pending media to R2 within a time budget. Claims items one at a time
 * with a conditional update so concurrent drains never double-fetch.
 */
export async function drainPending(
  admin: SupabaseClient,
  opts: { userId?: string; budgetMs?: number } = {},
): Promise<{ fetched: number; failed: number; remaining: number }> {
  const started = Date.now();
  const budget = opts.budgetMs ?? 45_000;
  let fetched = 0;
  let failed = 0;

  for (;;) {
    if (Date.now() - started > budget) break;
    let q = admin
      .from("import_items")
      .select("id, user_id, account_id, platform, post_id, media_idx, media_type, media_url, poster_url")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(1);
    if (opts.userId) q = q.eq("user_id", opts.userId);
    const { data: candidates } = await q;
    const item = candidates?.[0];
    if (!item) break;

    // Atomic claim — only one drain wins the row.
    const { data: claimed } = await admin
      .from("import_items")
      .update({ status: "fetching" })
      .eq("id", item.id)
      .eq("status", "pending")
      .select("id");
    if (!claimed?.length) continue;

    const { data: account } = await admin
      .from("import_accounts")
      .select("handle")
      .eq("id", item.account_id)
      .maybeSingle();
    const ext = item.media_type === "video" ? ".mp4" : ".jpg";
    const key = `imports/${item.user_id}/${item.platform}/${account?.handle ?? "unknown"}/${item.post_id}_${item.media_idx}${ext}`;

    try {
      if (!item.media_url) throw new Error("no media url");
      // TikTok's downloaded videos live in Apify's key-value store — those
      // URLs are token-gated (unlike the public IG/X CDN links).
      const src = item.media_url.includes("api.apify.com/")
        ? `${item.media_url}${item.media_url.includes("?") ? "&" : "?"}token=${process.env.APIFY_TOKEN}`
        : item.media_url;
      const { url, bytes } = await streamUrlToR2(src, key);
      // Video poster: copy the (also transient) cover still next to the
      // video. Non-fatal — a missing poster just means lazy-load without one.
      let posterR2: string | null = null;
      if (item.media_type === "video" && item.poster_url && !item.poster_url.includes("storage.realstagram.ai")) {
        const pkey = `imports/${item.user_id}/${item.platform}/${account?.handle ?? "unknown"}/${item.post_id}_${item.media_idx}_poster.jpg`;
        posterR2 = await streamUrlToR2(item.poster_url, pkey)
          .then((r) => r.url)
          .catch(() => null);
      }
      await admin
        .from("import_items")
        .update({ status: "done", r2_url: url, bytes, poster_url: posterR2, error: null })
        .eq("id", item.id);
      fetched++;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await admin
        .from("import_items")
        .update({ status: "failed", error: /403|410/.test(msg) ? "url expired — re-sync to retry" : msg.slice(0, 300) })
        .eq("id", item.id);
      failed++;
    }
  }

  let remQ = admin
    .from("import_items")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  if (opts.userId) remQ = remQ.eq("user_id", opts.userId);
  const { count } = await remQ;
  return { fetched, failed, remaining: count ?? 0 };
}

/**
 * Close out `fetching` jobs whose items are all terminal: roll up counts,
 * bytes, egress cost, stamp the account's last_synced_at.
 */
export async function finalizeJobs(
  admin: SupabaseClient,
  opts: { userId?: string } = {},
): Promise<number> {
  let q = admin
    .from("import_jobs")
    .select("id, account_id, cost_usd")
    .eq("status", "fetching");
  if (opts.userId) q = q.eq("user_id", opts.userId);
  const { data: jobs } = await q;
  let closed = 0;

  for (const job of jobs ?? []) {
    const { data: items } = await admin
      .from("import_items")
      .select("status, bytes")
      .eq("job_id", job.id);
    if (!items || items.some((i) => i.status === "pending" || i.status === "fetching")) continue;

    const done = items.filter((i) => i.status === "done");
    const bytes = done.reduce((s, i) => s + (i.bytes ?? 0), 0);
    const egress = (bytes / 1e9) * EGRESS_USD_PER_GB;
    const now = new Date().toISOString();
    await admin
      .from("import_jobs")
      .update({
        status: "done",
        fetched: done.length,
        failed: items.length - done.length,
        bytes,
        cost_usd: Number(job.cost_usd ?? 0) + egress,
        finished_at: now,
      })
      .eq("id", job.id)
      .eq("status", "fetching");
    await admin.from("import_accounts").update({ last_synced_at: now }).eq("id", job.account_id);
    closed++;
  }
  return closed;
}
