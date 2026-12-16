import { NextResponse } from "next/server";
import { requireActiveUser, sessionAdmin } from "@/lib/apiRoute";
import { isManagerActor } from "@/lib/team";
import { COSTS_SECTION_COPY } from "@/lib/costs/overview";
import { costsOverviewFor, realReads } from "@/lib/costs/overviewServer";

// Settings › Costs (SR4, 2026-12-15 — docs/SETTINGS.md "Costs"), for OWNERS (the account's own owner, an owner seat):
//   GET → { month: { subscriptionsUsd, subscriptionCount, approx, asOf }, services: [{ id, name, plan, price, monthlyUsd,
//          purpose, note, billingUrl, asOf, now }], keys: [{ name, service, purpose, where, set }], at }
// A manager seat → 403 in words. The services are lib/costs/services.ts's static facts + the free live reads (3 s each, in
// parallel, kept 5 minutes per account on this instance — overviewServer.ts); the keys are lib/costs/appKeys.ts's inventory
// with presence ONLY. The answer never carries a key or a value of the env (not even its last four).

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  if (isManagerActor(user)) return NextResponse.json({ error: COSTS_SECTION_COPY.ownerOnly }, { status: 403 });
  try {
    // the account's keys are read with the session gate's service-role client (the golden's fake under setSessionDeps)
    const overview = await costsOverviewFor(user.id, { reads: realReads({ db: sessionAdmin }) });
    return NextResponse.json(overview, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    // no error text is passed on (nothing of a read's insides reaches the answer)
    return NextResponse.json({ error: "The costs could not be read — try again." }, { status: 500 });
  }
}
