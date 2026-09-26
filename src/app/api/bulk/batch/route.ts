import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";

// Bulk batch status (Phase K §5). PATCH moves a batch's status (running → done, or →
// cancelled) — the batch engine uses it for Wan 3.0 clips batches (settle → done, Cancel, a
// retry re-opening a done batch). POST (the image batch create, templates + HF LoRA + the
// credit pre-flight) was removed with the image pipeline on 2026-09-26; see
// archive/image-pipeline/README.md and the tag image-pipeline-final. Wan batches are created by
// /api/bulk/batch-wan.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TRANSITIONS: Record<string, string[]> = {
  // done → running: the engine re-opens a settled batch when a retry finds
  // real work (failed analyses / generations), so the batch's state and the
  // second settle stay truthful.
  running: ["preparing", "done"],
  done: ["preparing", "running"],
  cancelled: ["preparing", "running"],
};

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();

    const { batchId, status } = (await req.json()) as { batchId?: string; status?: string };
    if (!batchId || !UUID_RE.test(batchId)) {
      return NextResponse.json({ error: "bad batchId" }, { status: 400 });
    }
    const from = TRANSITIONS[status ?? ""];
    if (!from) return NextResponse.json({ error: "bad status" }, { status: 400 });

    const admin = createAdminClient();
    await admin
      .from("bulk_batches")
      .update({ status })
      .eq("id", batchId)
      .eq("user_id", user.id)
      .in("status", from);

    const { data: row } = await admin
      .from("bulk_batches")
      .select("id, status")
      .eq("id", batchId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!row) return NextResponse.json({ error: "batch not found" }, { status: 404 });
    return NextResponse.json({ batchId: row.id, status: row.status });
  } catch (err) {
    return failed(err);
  }
}
