import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { BOARD_UUID_RE, boardMigrationHint } from "@/lib/board";

// MotionBoard (Phase Z7) — delete a board. Media is untouched (cards only
// reference R2 URLs), matching the local tool's semantics.

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();

    const { id } = (await req.json()) as { id?: string };
    if (!id || !BOARD_UUID_RE.test(id)) {
      return NextResponse.json({ error: "bad board id" }, { status: 400 });
    }
    const { data: row, error } = await createAdminClient()
      .from("motion_boards")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id")
      .maybeSingle();
    const hint = boardMigrationHint(error?.code);
    if (hint) return hint;
    if (!row) return NextResponse.json({ error: "board not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return failed(err);
  }
}
