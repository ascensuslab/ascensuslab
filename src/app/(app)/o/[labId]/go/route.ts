// `/o/<labId>`'s open mode (CT9: the Content Tracker card's "Open in Ascensus Lab"), answered here: the middleware rewrites
// `/o/<labId>` without `ne=1` to this path (src/lib/redirectRoutes.ts openGoRewriteOf), so the address stays and the
// answer is a real 307 before any page byte (OP9 (v), 2026-12-13, docs/changes/2026-12-13-op9-real-redirects.md). The
// output's page: src/lib/ctExport/openTarget.ts, under the person's own rows (RLS). Not one of the account's outputs →
// back to `/o/<labId>?missing=1`, the page's standard not-found (the rewrite skips that flag: no loop). Reads only.

import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { openTargetOf } from "@/lib/ctExport/openTarget";
import { openMissingPathOf } from "@/lib/redirectRoutes";
import { gatedTarget, redirect307 } from "@/lib/redirectGate";

export async function GET(request: NextRequest, { params }: { params: Promise<{ labId: string }> }) {
  const { labId } = await params;
  const to = await gatedTarget({ unchecked: "/history", none: openMissingPathOf(labId) }, async () => openTargetOf(await createClient(), labId));
  return redirect307(request, to);
}
