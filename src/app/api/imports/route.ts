import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { classifyUrl, ADAPTERS } from "@/lib/import-adapters";
import { startRun } from "@/lib/apify";
import { getImportMonthlyPostCap } from "@/lib/credits";

// Add / sync a social account: classify the pasted profile URL, upsert the
// account, start the Apify actor run (webhook registered in prod — same
// APP_URL split as RunPod submits; dev relies on /api/imports/reconcile).
// Re-running an existing account IS the sync — the unique
// (account_id, post_id, media_idx) constraint drops everything already seen.

const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 500;

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const body = (await req.json()) as { url?: string; accountId?: string; limit?: number };
    const limit = Math.min(MAX_LIMIT, Math.max(1, Math.round(Number(body.limit) || DEFAULT_LIMIT)));
    const admin = createAdminClient();

    // Resolve the account: fresh URL or an existing account id (Sync button).
    let account: { id: string; platform: keyof typeof ADAPTERS; handle: string; profile_url: string };
    if (body.accountId) {
      const { data } = await admin
        .from("import_accounts")
        .select("id, platform, handle, profile_url")
        .eq("id", body.accountId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (!data) return NextResponse.json({ error: "unknown account" }, { status: 404 });
      account = data;
    } else {
      const parsed = classifyUrl(body.url ?? "");
      if (!parsed) {
        return NextResponse.json(
          { error: "paste an Instagram, TikTok or X profile URL" },
          { status: 400 },
        );
      }
      const { data, error } = await admin
        .from("import_accounts")
        .upsert(
          {
            user_id: user.id,
            platform: parsed.platform,
            handle: parsed.handle,
            profile_url: parsed.profileUrl,
          },
          { onConflict: "user_id,platform,handle" },
        )
        .select("id, platform, handle, profile_url")
        .single();
      if (error || !data) {
        return NextResponse.json({ error: error?.message ?? "account upsert failed" }, { status: 500 });
      }
      account = data;
    }

    // One run at a time per account.
    const { data: live } = await admin
      .from("import_jobs")
      .select("id")
      .eq("account_id", account.id)
      .in("status", ["running", "fetching"])
      .limit(1);
    if (live?.length) {
      return NextResponse.json({ error: "an import for this account is already running" }, { status: 409 });
    }

    // Soft monthly cap (admin-tunable via app_settings) — Apify + egress guard.
    const cap = await getImportMonthlyPostCap(admin);
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const { data: monthJobs } = await admin
      .from("import_jobs")
      .select("found")
      .eq("user_id", user.id)
      .gte("created_at", monthStart.toISOString());
    const used = (monthJobs ?? []).reduce((s, j) => s + (j.found ?? 0), 0);
    if (used + limit > cap) {
      return NextResponse.json(
        { error: `monthly import cap reached (${used}/${cap} posts) — ask the admin to raise it` },
        { status: 402 },
      );
    }

    const adapter = ADAPTERS[account.platform];
    const baseParams = { url: account.profile_url, limit, actorId: adapter.actorId };
    const { data: job, error: jobErr } = await admin
      .from("import_jobs")
      .insert({
        account_id: account.id,
        user_id: user.id,
        status: "running",
        requested: limit,
        params: baseParams,
      })
      .select("id")
      .single();
    if (jobErr || !job) {
      return NextResponse.json({ error: jobErr?.message ?? "job insert failed" }, { status: 500 });
    }

    const webhookToken = process.env.APIFY_WEBHOOK_TOKEN;
    const appUrl = process.env.APP_URL?.replace(/\/$/, "");
    const webhookUrl =
      webhookToken && appUrl
        ? `${appUrl}/api/webhooks/apify?token=${encodeURIComponent(webhookToken)}&job=${job.id}`
        : undefined;

    try {
      const run = await startRun(adapter.actorId, adapter.buildInput(account.handle, limit), {
        webhookUrl,
      });
      // Secondary actors (IG reels) ride the same job: run ids go into
      // params.extraRuns — ingest waits for all of them and merges datasets.
      // A failed extra start is non-fatal; the primary scrape still imports.
      const extraRuns: { actorId: string; runId: string; datasetId: string }[] = [];
      let extraError: string | undefined;
      for (const extra of adapter.extraRuns?.(account.handle, limit) ?? []) {
        try {
          const r = await startRun(extra.actorId, extra.input, { webhookUrl });
          extraRuns.push({ actorId: extra.actorId, runId: r.id, datasetId: r.defaultDatasetId });
        } catch (e) {
          extraError = (e instanceof Error ? e.message : String(e)).slice(0, 300);
        }
      }
      await admin
        .from("import_jobs")
        .update({
          apify_run_id: run.id,
          apify_dataset_id: run.defaultDatasetId,
          ...(extraRuns.length || extraError
            ? { params: { ...baseParams, ...(extraRuns.length ? { extraRuns } : {}), ...(extraError ? { extraError } : {}) } }
            : {}),
        })
        .eq("id", job.id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await admin
        .from("import_jobs")
        .update({ status: "failed", error: msg.slice(0, 300), finished_at: new Date().toISOString() })
        .eq("id", job.id);
      return NextResponse.json({ error: msg }, { status: 502 });
    }

    return NextResponse.json({ jobId: job.id, accountId: account.id });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
