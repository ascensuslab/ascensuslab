import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";

// NOWPayments IPN receiver. No session — authenticity comes from the HMAC:
// x-nowpayments-sig = HMAC_SHA512(JSON of the body with keys sorted
// alphabetically (recursively — a NOWPayments quirk), IPN secret).
// Credits land ONLY on `finished`, via the idempotent confirm_credit_payment
// RPC, so provider retries can't double-credit.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value !== null && typeof value === "object") {
    return Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((acc, k) => {
        acc[k] = sortKeysDeep((value as Record<string, unknown>)[k]);
        return acc;
      }, {});
  }
  return value;
}

function verifySignature(rawBody: string, signature: string | null): boolean {
  const secret = process.env.NOWPAYMENTS_IPN_SECRET;
  if (!secret || !signature) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return false;
  }
  const expected = createHmac("sha512", secret)
    .update(JSON.stringify(sortKeysDeep(parsed)))
    .digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  if (!verifySignature(rawBody, req.headers.get("x-nowpayments-sig"))) {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }

  const ipn = JSON.parse(rawBody) as {
    order_id?: string;
    payment_id?: number | string;
    payment_status?: string;
    pay_currency?: string;
  };
  const txnId = ipn.order_id ?? "";
  if (!UUID_RE.test(txnId)) {
    return NextResponse.json({ error: "bad order_id" }, { status: 400 });
  }

  const admin = createAdminClient();

  if (ipn.payment_status === "finished") {
    const { data: credited, error } = await admin.rpc("confirm_credit_payment", {
      p_txn: txnId,
      p_payment_id: String(ipn.payment_id ?? ""),
    });
    if (error) {
      console.error("confirm_credit_payment:", error.message);
      return NextResponse.json({ error: "credit failed" }, { status: 500 }); // provider retries
    }
    if (credited && ipn.pay_currency) {
      await admin
        .from("credit_transactions")
        .update({ pay_currency: ipn.pay_currency })
        .eq("id", txnId);
    }
    return NextResponse.json({ ok: true, credited });
  }

  if (["failed", "expired", "refunded"].includes(ipn.payment_status ?? "")) {
    await admin
      .from("credit_transactions")
      .update({ status: ipn.payment_status === "expired" ? "expired" : "failed" })
      .eq("id", txnId)
      .eq("status", "pending"); // never demote a confirmed txn
    return NextResponse.json({ ok: true });
  }

  // waiting / confirming / confirmed / sending / partially_paid → acknowledge, no action
  return NextResponse.json({ ok: true, ignored: ipn.payment_status });
}
