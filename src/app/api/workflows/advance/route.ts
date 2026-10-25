import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { advanceRun } from "@/lib/workflows/runner";

// Workflows — the UI's nudge (docs/WORKFLOWS.md §4 EC, 2026-10-07): POST { id } → advanceRun on the caller's own run
// for up to 20 s → { leased, status, started, settled }. Safe to spam: a second nudge while one runs finds the lease
// taken and answers leased: false. 20 s is under the 45 s a paid step needs to start — those are left to the tick
// (next_wake_at = now), so a nudge never holds the page for a submit.

export const maxDuration = 30;
const BUDGET_MS = 20_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const body = (await req.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id.trim().toLowerCase() : "";
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "id must be a run's id" }, { status: 400 });
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.from("workflow_runs").select("id").eq("id", id).eq("user_id", user.id).maybeSingle();
    if (error) return failed(error.message);
    if (!data) return NextResponse.json({ error: "No run with that id." }, { status: 404 });
    return NextResponse.json(await advanceRun(admin, id, { budgetMs: BUDGET_MS, source: "ui" }));
  } catch (e) {
    return failed(e);
  }
}
