import { NextRequest, NextResponse } from "next/server";
import { getCatalog } from "@/lib/describe-catalog";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import {
  describeCredits,
  getCreditValueUsd,
  getDescribeMargin,
} from "@/lib/credits";
import { applyDescribeTerminal } from "@/lib/describes";
import { WS_BASE } from "@/lib/wavespeed";

// Submit an image→prompt task (Phase G: fully async, mirroring generation).
// Deduct credits → insert a pending `describes` row → submit to WaveSpeed with
// a webhook → return immediately. The webhook (or the reconcile sweep) flips
// the row to a terminal state and Realtime pushes it to the UI, so a closed
// tab or a killed function never loses the result — and every failure path
// refunds through the row's idempotent pending→failed transition.

export async function POST(req: NextRequest) {
  try {
    const key = process.env.WAVESPEED_KEY;
    if (!key) {
      return NextResponse.json({ error: "WAVESPEED_KEY not set" }, { status: 500 });
    }

    const { imageUrl, model, prompt } = (await req.json()) as {
      imageUrl?: string;
      model?: string;
      prompt?: string;
    };
    if (!imageUrl || !/^https:\/\//.test(imageUrl)) {
      return NextResponse.json({ error: "imageUrl (https) required" }, { status: 400 });
    }
    const { models } = await getCatalog();
    const cat = models.find((m) => m.id === model);
    if (!cat) {
      return NextResponse.json({ error: "unknown model" }, { status: 400 });
    }
    if (!prompt?.trim()) {
      return NextResponse.json({ error: "prompt required" }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "not signed in" }, { status: 401 });
    }

    const admin = createAdminClient();
    const [creditValueUsd, margin] = await Promise.all([
      getCreditValueUsd(admin),
      getDescribeMargin(admin),
    ]);
    const cost = describeCredits(cat.priceIn, cat.priceOut, creditValueUsd, margin);

    const { data: ok, error: deductErr } = await admin.rpc("deduct_credits", {
      p_user: user.id,
      p_amount: cost,
    });
    if (deductErr) throw new Error(`credits: ${deductErr.message}`);
    if (!ok) {
      return NextResponse.json({ error: "out of credits" }, { status: 402 });
    }

    // The pending row IS the durability: from here on, refunds flow through
    // its idempotent transition, and reconcile can always finish the job.
    const { data: row, error: insertErr } = await admin
      .from("describes")
      .insert({
        user_id: user.id,
        status: "pending",
        image_url: imageUrl,
        model: cat.id,
        prompt: prompt.trim(),
        credits_charged: cost,
      })
      .select("id")
      .single();
    if (insertErr || !row) {
      // no row to refund through — return the credits directly
      const { error: refundErr } = await admin.rpc("refund_credits", {
        p_user: user.id,
        p_amount: cost,
      });
      if (refundErr) console.error("describe refund failed:", refundErr.message);
      throw new Error(`describes insert: ${insertErr?.message ?? "no row"}`);
    }

    // Webhook only when WaveSpeed can actually reach us (prod). Local dev has
    // no public URL — the reconcile sweep completes pending rows there.
    const token = process.env.DESCRIBE_WEBHOOK_TOKEN;
    const appUrl = process.env.APP_URL?.replace(/\/$/, "");
    const webhook =
      token && appUrl
        ? `${appUrl}/api/webhooks/wavespeed?token=${encodeURIComponent(token)}&d=${row.id}`
        : null;

    const submit = await fetch(
      `${WS_BASE}/wavespeed-ai/any-llm/vision${webhook ? `?webhook=${encodeURIComponent(webhook)}` : ""}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: cat.id,
          prompt: prompt.trim(),
          images: [imageUrl],
          max_tokens: 1024,
        }),
      },
    );
    if (!submit.ok) {
      const detail = await submit.text();
      await applyDescribeTerminal(admin, row.id, {
        status: "failed",
        error: `WaveSpeed ${submit.status}: ${detail.slice(0, 200)}`,
      });
      return NextResponse.json(
        { error: `WaveSpeed ${submit.status}: ${detail.slice(0, 300)}` },
        { status: 502 },
      );
    }
    const body = await submit.json();
    const task = body?.data ?? body;
    if (!task?.id) {
      await applyDescribeTerminal(admin, row.id, {
        status: "failed",
        error: "WaveSpeed returned no task id",
      });
      return NextResponse.json({ error: "no task id from provider" }, { status: 502 });
    }

    // If this update is lost the orphan age-gate rescues the row later.
    await admin
      .from("describes")
      .update({ provider_task_id: String(task.id) })
      .eq("id", row.id)
      .eq("status", "pending");

    return NextResponse.json({ describeId: row.id, creditsCharged: cost });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
