import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { paymentsEnabled } from "@/lib/flags";

// Start a credit-pack purchase: pending txn → NOWPayments hosted invoice.
// The client sends ONLY a packId — price and credits are re-read from the
// credit_packs table server-side (never trust client-sent amounts).
export async function POST(req: NextRequest) {
  // Phase F freeze: self-serve purchases are off. Everything below stays
  // intact — flipping PAYMENTS_ENABLED restores it.
  if (!paymentsEnabled()) {
    return NextResponse.json({ error: "payments disabled" }, { status: 403 });
  }
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "not signed in" }, { status: 401 });
    }

    const { packId } = (await req.json()) as { packId?: string };
    if (!packId) {
      return NextResponse.json({ error: "no packId" }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: pack } = await admin
      .from("credit_packs")
      .select("id, usd, credits")
      .eq("id", packId)
      .eq("active", true)
      .maybeSingle();
    if (!pack) {
      return NextResponse.json({ error: "unknown pack" }, { status: 400 });
    }

    const { data: txn, error: txnErr } = await admin
      .from("credit_transactions")
      .insert({
        user_id: user.id,
        pack: pack.id,
        credits: pack.credits,
        amount_usd: pack.usd,
        status: "pending",
      })
      .select("id")
      .single();
    if (txnErr || !txn) {
      throw new Error(`txn insert: ${txnErr?.message ?? "no row"}`);
    }

    const appUrl = process.env.APP_URL ?? req.nextUrl.origin;
    const res = await fetch("https://api.nowpayments.io/v1/invoice", {
      method: "POST",
      headers: {
        "x-api-key": process.env.NOWPAYMENTS_API_KEY ?? "",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        price_amount: Number(pack.usd),
        price_currency: "usd",
        order_id: txn.id, // ← how the IPN webhook finds this txn
        order_description: `Realstagram credits — ${pack.id} (${pack.credits})`,
        ipn_callback_url: `${appUrl}/api/webhooks/nowpayments`,
        success_url: `${appUrl}/credits?status=success`,
        cancel_url: `${appUrl}/credits?status=cancel`,
      }),
    });
    if (!res.ok) {
      const detail = await res.text();
      await admin
        .from("credit_transactions")
        .update({ status: "failed" })
        .eq("id", txn.id)
        .eq("status", "pending");
      throw new Error(`NOWPayments invoice ${res.status}: ${detail}`);
    }
    const invoice = await res.json();
    if (!invoice.invoice_url) {
      throw new Error(`NOWPayments returned no invoice_url: ${JSON.stringify(invoice)}`);
    }

    return NextResponse.json({ invoiceUrl: invoice.invoice_url, txnId: txn.id });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
