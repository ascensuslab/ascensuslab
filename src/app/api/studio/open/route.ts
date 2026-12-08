import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readStudioScope } from "@/lib/studio/sessions";
import { isSessionId } from "@/lib/studio/session";
import { readStudioOpen, serverTimingOf, type OpenTimings } from "@/lib/studio/openRead";

// The Studio's open in one read (OP9 A2; lib/studio/openRead.ts): the sessions + the open session's first strip page +
// its tries' states. Session auth; the account's own (team mode: the data owner), every read scoped to it in code
// (service role: no row security here). Never cached.
//   GET ?studio=all|image|video&kept=<session id>  → { sessions, stripKey?, strip?, viewIds?, views? }
//   Server-Timing: gate (sign-in + account), sessions, strip, states (ms)

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(req: NextRequest) {
  try {
    const t0 = performance.now();
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    // the sign-in and account check, then each read: Server-Timing, so a walk sees where the open's time goes
    const timings: OpenTimings = { gate: performance.now() - t0 };
    const raw = req.nextUrl.searchParams.get("studio");
    const studio = raw === null ? "all" : readStudioScope(raw);
    if (!studio) return NextResponse.json({ error: "Say which Studio: ?studio=all, ?studio=image, or ?studio=video." }, { status: 400, headers: NO_STORE });
    const k = req.nextUrl.searchParams.get("kept");
    const kept = isSessionId(k) ? k.toLowerCase() : null;
    const body = await readStudioOpen(createAdminClient(), user.id, studio, kept, timings);
    return NextResponse.json(body, { headers: { ...NO_STORE, "Server-Timing": serverTimingOf(timings) } });
  } catch (err) {
    return failed(err);
  }
}
