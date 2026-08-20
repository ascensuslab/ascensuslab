import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { BOARD_UUID_RE, boardMigrationHint } from "@/lib/board";

// MotionBoard (Phase Z7/Z7b) — load + save one board. The whole board is one
// jsonb doc (the local tool's board.json shape; card.file = absolute R2 URL).
// Save is POST (not PUT/PATCH) so the pagehide navigator.sendBeacon flush
// hits the same handler. Saves are OPTIMISTIC (Z7b): the client sends the rev
// it loaded; a mismatch means another writer (batch import, second tab) won —
// 409, client reloads. House rules: select-only RLS, service-role writes.

const MAX_DATA_BYTES = 2 * 1024 * 1024; // a board is coordinates, not media

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const id = req.nextUrl.searchParams.get("id") ?? "";
    if (!BOARD_UUID_RE.test(id)) return NextResponse.json({ error: "bad board id" }, { status: 400 });

    const { data: row, error } = await createAdminClient()
      .from("motion_boards")
      .select("id, name, data, rev")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();
    const hint = boardMigrationHint(error?.code);
    if (hint) return hint;
    if (!row) return NextResponse.json({ error: "board not found" }, { status: 404 });
    // The module keeps the name inside its state like the local tool did.
    const data = (row.data ?? {}) as Record<string, unknown>;
    data.name = row.name;
    return NextResponse.json({ id: row.id, name: row.name, data, rev: row.rev ?? 0 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const body = (await req.json()) as {
      id?: string;
      data?: Record<string, unknown>;
      baseRev?: number;
    };
    if (!body.id || !BOARD_UUID_RE.test(body.id)) {
      return NextResponse.json({ error: "bad board id" }, { status: 400 });
    }
    const data = body.data;
    const cards = (data as { cards?: unknown } | undefined)?.cards;
    if (!data || typeof data !== "object" || !Array.isArray(cards)) {
      return NextResponse.json({ error: "bad board data" }, { status: 400 });
    }
    const serialized = JSON.stringify(data);
    if (serialized.length > MAX_DATA_BYTES) {
      return NextResponse.json({ error: "board too large" }, { status: 400 });
    }
    const baseRev = Number(body.baseRev);
    if (!Number.isInteger(baseRev) || baseRev < 0) {
      return NextResponse.json({ error: "baseRev required" }, { status: 400 });
    }
    // Lift the module's in-state name to the column; keep the doc name-free.
    const name =
      typeof data.name === "string" && data.name.trim() ? data.name.trim().slice(0, 60) : "Untitled";
    delete data.name;

    const admin = createAdminClient();
    const { data: row, error } = await admin
      .from("motion_boards")
      .update({
        name,
        data,
        rev: baseRev + 1,
        card_count: cards.length,
        updated_at: new Date().toISOString(),
      })
      .eq("id", body.id)
      .eq("user_id", user.id)
      .eq("rev", baseRev) // optimistic: only write over what we read
      .select("id, rev")
      .maybeSingle();
    const hint = boardMigrationHint(error?.code);
    if (hint) return hint;
    if (row) return NextResponse.json({ ok: true, rev: row.rev });

    // No row matched: distinguish gone vs conflict.
    const { data: cur } = await admin
      .from("motion_boards")
      .select("id, rev")
      .eq("id", body.id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!cur) return NextResponse.json({ error: "board not found" }, { status: 404 });
    return NextResponse.json(
      { error: "board changed elsewhere", conflict: true, rev: cur.rev },
      { status: 409 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
