import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { DEFAULT_BOARD_DATA, boardMigrationHint } from "@/lib/board";

// MotionBoard (Phase Z7) — create a fresh board with the default doc.

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const body = (await req.json().catch(() => ({}))) as { name?: unknown };
    const name =
      typeof body.name === "string" && body.name.trim()
        ? body.name.trim().slice(0, 60)
        : "Untitled";

    const { data: row, error } = await createAdminClient()
      .from("motion_boards")
      .insert({ user_id: user.id, name, data: DEFAULT_BOARD_DATA })
      .select("id")
      .single();
    const hint = boardMigrationHint(error?.code);
    if (hint) return hint;
    if (error || !row) throw new Error(error?.message ?? "insert failed");
    return NextResponse.json({ id: row.id });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
