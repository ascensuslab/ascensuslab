// The old run view address (retired 2026-10-12, slice U2 — the run view lives at `/history/<run>/<item>` now; D10: one redirect each,
// U8 removes the route). A batch item's own run id lands on its item of the parent; an unknown id on History.

import { redirect } from "next/navigation";
import { resolveRunPath } from "@/components/history/run/resolveRun";

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect((await resolveRunPath(decodeURIComponent(id))) ?? "/history");
}
