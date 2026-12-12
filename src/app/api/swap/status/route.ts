import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { readSwapProgress, type SwapProgress } from "@/lib/runpod";
import { isSwapRow, settleSwapGeneration } from "@/lib/swapSettle";

// Swap status poll (docs/SWAP_QWEN21.md) — what the Studio calls every ~3 s while a swap card is
// pending: GET /api/swap/status?ids=<uuid>,<uuid>… (≤ 20).
//   → { rows: [{ id, status, progress?, error? }] } — the caller's OWN swap rows among the ids
//     (anything else is left out), each in-flight one first settled / refreshed against RunPod
//     (settleSwapGeneration, source "poll": a finished job completes the row here; a running one
//     writes params.progress when it moved). `progress` = the worker's live progress
//     (SwapProgress) while in flight; `error` on a failed row.
// Realtime then pushes the row itself (image_urls etc.) to the feed as usual. A settle that throws
// (a database write) is logged and the row answered as it stands; the next poll tries again.

// SP-W5 1b (2026-12-12): no route config of its own, so this page read shares the project's default function, which the
// shell's reads keep warm (in the 30 s one it paid 1.3-1.7 s cold starts after a few quiet minutes). The default limit is
// 300 s; its RunPod calls and storage HEADs carry their own 10-30 s timeouts (scripts/warm-routes-golden.mts pins it).

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IDS = 20;
const SETTLE_COLS = "id, user_id, provider_job_id, status, error, r2_prefix, created_at, params";

type Answer = { id: string; status: string; progress?: SwapProgress; error?: string };

export async function GET(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;

    const raw = (req.nextUrl.searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const ids = [...new Set(raw.map((s) => s.toLowerCase()))];
    if (!ids.length) return NextResponse.json({ error: "ids is missing" }, { status: 400 });
    if (ids.length > MAX_IDS) return NextResponse.json({ error: `at most ${MAX_IDS} ids` }, { status: 400 });
    if (!ids.every((s) => UUID_RE.test(s))) return NextResponse.json({ error: "bad ids" }, { status: 400 });

    const admin = createAdminClient();
    const { data, error } = await admin.from("generations").select(SETTLE_COLS).eq("user_id", user.id).in("id", ids);
    if (error) return failed(error.message);
    const rows = (data ?? []).filter(isSwapRow);

    // the in-flight ones, all at once (≤ 20 RunPod /status calls), sharing ONE RunPod key lookup per (user, keyId)
    const inFlightRows = rows.filter((r) => r.status === "pending" || r.status === "processing");
    if (inFlightRows.length) {
      const keyCache = new Map<string, Promise<string | null>>();
      await Promise.all(
        inFlightRows.map((r) =>
          settleSwapGeneration(admin, { ...r, user_id: user.id }, undefined, { source: "poll", keyCache }).catch((e) => {
            console.error(`swap status: settle failed for ${r.id}:`, e instanceof Error ? e.message : e);
          }),
        ),
      );
    }

    // If no rows were in flight, answer directly from the first read (no second DB round-trip).
    let answer: Answer[] = [];
    if (!inFlightRows.length) {
      answer = rows.map((r) => ({
        id: r.id,
        status: r.status,
        ...(r.status === "failed" && typeof (r as { error?: unknown }).error === "string" && (r as { error: string }).error
          ? { error: (r as { error: string }).error }
          : {}),
      }));
    } else if (rows.length) {
      const swapIds = rows.map((r) => r.id);
      const { data: after, error: afterErr } = await admin
        .from("generations")
        .select("id, status, error, progress:params->progress")
        .eq("user_id", user.id)
        .in("id", swapIds);
      if (afterErr) return failed(afterErr.message);
      answer = (after ?? []).map((r: { id: string; status: string; error: string | null; progress: unknown }) => {
        const inFlight = r.status === "pending" || r.status === "processing";
        const progress = inFlight ? readSwapProgress(r.progress) : undefined;
        return {
          id: r.id,
          status: r.status,
          ...(progress ? { progress } : {}),
          ...(r.status === "failed" && r.error ? { error: r.error } : {}),
        };
      });
    }
    return NextResponse.json({ rows: answer });
  } catch (err) {
    return failed(err);
  }
}
