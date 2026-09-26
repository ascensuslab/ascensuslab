import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { boardMigrationHint } from "@/lib/board";

// MotionBoard (Phase Z7) — list the user's boards for the switcher popover
// and the batch-monitor "Send to MotionBoard" picker. card_count is the Z7b
// denormalized column — listing never ships whole jsonb docs.

export async function GET() {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();

    const { data: rows, error } = await createAdminClient()
      .from("motion_boards")
      .select("id, name, updated_at, card_count")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(100);
    const hint = boardMigrationHint(error?.code);
    if (hint) return hint;
    if (error) throw new Error(error.message);
    return NextResponse.json({
      boards: (rows ?? []).map((r) => ({
        id: r.id,
        name: r.name,
        updated_at: r.updated_at,
        cardCount: r.card_count ?? 0,
      })),
    });
  } catch (err) {
    return failed(err);
  }
}
