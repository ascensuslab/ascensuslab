import { NextRequest, NextResponse } from "next/server";
import { fetchStatus, type JobStatus } from "@/lib/runpod";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { applyTerminalStatus } from "@/lib/generations";

// Batch poll proxy: GET /api/status?ids=<jobRef>,... → { [jobRef]: JobStatus }.
// Since Phase E the webhook + reconcile own the write path; this remains as a
// direct passthrough for anything that still wants live job status. Terminal
// results are persisted through the same idempotent helper the webhook uses,
// scoped to the caller's own rows.
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "not signed in" }, { status: 401 });
  }

  const ids = (req.nextUrl.searchParams.get("ids") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const admin = createAdminClient();

  const entries = await Promise.all(
    ids.map(async (id): Promise<[string, JobStatus]> => {
      try {
        const status = await fetchStatus(id);
        await applyTerminalStatus(admin, id, status, { userId: user.id });
        return [id, status];
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return [id, { status: "error", error: message }];
      }
    }),
  );
  return NextResponse.json(Object.fromEntries(entries));
}
