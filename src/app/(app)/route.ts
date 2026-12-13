// `/` sends the person to the home page (HOME_HREF; the Studio lives at `/studio`).
// The old Reuse address `/?reuse=<generation id>` (still in bookmarks): a model run no workflow made → its model's
// Playground page; anything else (a workflow's row, another account's row, gone, a failed read) → History
// (src/lib/redirectTargets.ts reuseTargetOf, under the person's own rows: RLS).
// OP9 (v), 2026-12-13 (docs/changes/2026-12-13-op9-real-redirects.md): a route handler, so both answer a real 307 before
// any page byte (src/lib/redirectRoutes.ts), and `/?reuse=` goes to the model's page at once (it was two pages on the
// way: `/`, then /playground?run=). Reads only.

import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { HOME_HREF } from "@/components/shell/dest";
import { reuseIdOf, reuseTargetOf } from "@/lib/redirectTargets";
import { gatedTarget, redirect307 } from "@/lib/redirectGate";

export async function GET(request: NextRequest) {
  const reuse = reuseIdOf(request.nextUrl.searchParams);
  if (!reuse) return redirect307(request, HOME_HREF);
  const to = await gatedTarget({ unchecked: "/history", none: "/history" }, async () => reuseTargetOf(await createClient(), reuse));
  return redirect307(request, to);
}
