import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { DEFAULT_BOARD_DATA, boardMigrationHint } from "@/lib/board";

// MotionBoard (Phase Z7) — create a fresh board with the default doc.

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();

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
    return failed(err);
  }
}
