import { NextRequest, NextResponse } from "next/server";
import { getCatalog } from "@/lib/describe-catalog";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import {
  describeCredits,
  getCreditValueUsd,
  getDescribeMargin,
} from "@/lib/credits";

// Proxy to WaveSpeed's any-llm/vision endpoint (key stays server-side).
// Sync mode first; if WaveSpeed still hands back a task, poll its result URL.
// Auth comes from the session middleware like every other /api route.

const WS_BASE = "https://api.wavespeed.ai/api/v3";
const POLL_MS = 1500;
const TIMEOUT_MS = 90_000;

type WsResult = {
  id?: string;
  status?: string;
  outputs?: unknown[];
  error?: string;
  urls?: { get?: string };
  // usage/billing fields vary by model — passed through verbatim if present
  usage?: unknown;
};

function extractText(outputs: unknown[] | undefined): string | null {
  const first = outputs?.[0];
  return typeof first === "string" && first.length > 0 ? first : null;
}

export async function POST(req: NextRequest) {
  // set once credits are deducted; the catch-all refunds through it, so an
  // unhandled throw (network hiccup mid-call) can't eat a client's credits
  let refund: (() => Promise<void>) | null = null;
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

    // ---- credits: price the call from the catalog, deduct up front,
    // refund if the provider call fails ----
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
    const doRefund = async () => {
      const { error: e } = await admin.rpc("refund_credits", {
        p_user: user.id,
        p_amount: cost,
      });
      if (e) console.error("describe refund failed:", e.message);
    };
    refund = doRefund;

    const t0 = Date.now();
    const submit = await fetch(`${WS_BASE}/wavespeed-ai/any-llm/vision`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        prompt: prompt.trim(),
        images: [imageUrl],
        max_tokens: 1024,
        enable_sync_mode: true,
      }),
    });
    if (!submit.ok) {
      await doRefund();
      const detail = await submit.text();
      return NextResponse.json(
        { error: `WaveSpeed ${submit.status}: ${detail.slice(0, 300)}` },
        { status: 502 },
      );
    }

    const body = await submit.json();
    let result: WsResult = body?.data ?? body;

    // Async fallback: poll the prediction until terminal.
    while (
      result?.status &&
      !["completed", "failed"].includes(result.status) &&
      Date.now() - t0 < TIMEOUT_MS
    ) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      const pollUrl =
        result.urls?.get ?? `${WS_BASE}/predictions/${result.id}/result`;
      const poll = await fetch(pollUrl, {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (!poll.ok) {
        await doRefund();
        return NextResponse.json(
          { error: `WaveSpeed poll ${poll.status}` },
          { status: 502 },
        );
      }
      const pollBody = await poll.json();
      result = pollBody?.data ?? pollBody;
    }

    if (result?.status === "failed" || result?.error) {
      await doRefund();
      return NextResponse.json(
        { error: result.error || "WaveSpeed task failed" },
        { status: 502 },
      );
    }
    const text = extractText(result?.outputs);
    if (!text) {
      await doRefund();
      return NextResponse.json(
        { error: `no text output (status ${result?.status ?? "?"})` },
        { status: 502 },
      );
    }

    return NextResponse.json({
      text,
      ms: Date.now() - t0,
      creditsCharged: cost,
      usage: result.usage ?? null,
    });
  } catch (err) {
    if (refund) await refund();
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
