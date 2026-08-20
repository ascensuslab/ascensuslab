import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { BOARD_UUID_RE, boardMigrationHint } from "@/lib/board";

// MotionBoard (Phase Z7) — delete a board. Media is untouched (cards only
// reference R2 URLs), matching the local tool's semantics.

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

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
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
