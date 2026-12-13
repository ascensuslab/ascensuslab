// The old run view address: the run view lives at `/history/<run>/<item>`. A batch item's own run id lands on its item
// of the parent; an unknown id (or another account's: RLS) on History (src/lib/redirectTargets.ts runTargetOf).
// OP9 (v), 2026-12-13 (docs/changes/2026-12-13-op9-real-redirects.md): a route handler, so it answers a real 307 before
// any page byte (src/lib/redirectRoutes.ts). Reads only.

import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { runTargetOf } from "@/lib/redirectTargets";
import { gatedTarget, redirect307 } from "@/lib/redirectGate";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const to = await gatedTarget({ unchecked: "/history", none: "/history" }, async () => runTargetOf(await createClient(), id));
  return redirect307(request, to);
}
