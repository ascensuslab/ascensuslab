import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { boardMigrationHint } from "@/lib/board";

// MotionBoard (Phase Z7) — list the user's boards for the switcher popover
// and the batch-monitor "Send to MotionBoard" picker. card_count is the Z7b
// denormalized column — listing never ships whole jsonb docs.

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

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
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
