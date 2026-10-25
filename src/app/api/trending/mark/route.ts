import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { TrendingSourceError } from "@/lib/trending/errors";
import { getSource } from "@/lib/trending/source";
import { ITEM_ID_RE } from "@/lib/trending/shape";
import { dbMarks } from "@/lib/trending/marks";
import { copyItemMedia } from "@/lib/trending/copy";
import { markDone } from "@/lib/mcp/tools/trending";
import { McpRefusal } from "@/lib/mcp/types";

// The lightbox's For row (slice H2, 2026-10-14 — CHANGES §5 item 5: "the existing Done / Retire per character,
// unchanged" — the MCP's own writers, called in-process):
//   POST { id, character_id, action: "done" | "undo" }   our Done mark for the character (mark_done / unmark_done:
//        source_marks + the agency's models_done mirror)
//   POST { id, action: "retire" | "unretire" }           the agency's status (done = retired for every model; todo again)
// → { ok: true, … the writer's answer } · 400 / 401 / 404 in words. Session auth.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const b = (await req.json().catch(() => null)) as { id?: unknown; character_id?: unknown; action?: unknown } | null;
  const id = typeof b?.id === "string" ? b.id : "";
  const action = b?.action;
  if (!ITEM_ID_RE.test(id) || !["done", "undo", "retire", "unretire"].includes(String(action))) {
    return NextResponse.json({ error: "Send { id, action: done | undo | retire | unretire, character_id? }." }, { status: 400 });
  }
  try {
    if (action === "retire" || action === "unretire") {
      const result = await getSource(user.id).setStatus(id, action === "retire" ? "done" : "todo");
      return NextResponse.json({ ok: true, result });
    }
    const cid = typeof b?.character_id === "string" ? b.character_id.toLowerCase() : "";
    if (!UUID_RE.test(cid)) return NextResponse.json({ error: "character_id is one of your characters' ids." }, { status: 400 });
    const out = await markDone({ source: getSource, copy: copyItemMedia }, dbMarks(createAdminClient()), user.id, { source: { trending_id: id }, character_id: cid }, action === "undo");
    return NextResponse.json({ ok: true, ...out });
  } catch (err) {
    if (err instanceof McpRefusal) return NextResponse.json({ error: err.message }, { status: 400 });
    if (err instanceof TrendingSourceError) return NextResponse.json({ error: err.message }, { status: err.status });
    return failed(err);
  }
}
