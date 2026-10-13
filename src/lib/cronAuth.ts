import type { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";

/** Vercel Cron's own credential: it sends `Authorization: Bearer $CRON_SECRET` to every cron path (vercel.json).
 *  The middleware lets `/api/cron/*` through without a session, so each cron route MUST call this first.
 *  No secret configured → nothing is authorized (a missing env var never opens the route). Constant-time compare
 *  so the secret cannot be guessed byte by byte. Shared by /api/cron/reconcile and /api/cron/backup
 *  (docs/HAIRLINE_PLAN.md E0, 2026-10-12 — the logic moved here unchanged from the reconcile route). */
export function authorizedCron(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
