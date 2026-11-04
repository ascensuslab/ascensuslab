import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { TrendingSourceError } from "@/lib/trending/errors";
import { getSource, usesStore } from "@/lib/trending/source";
import { ITEM_ID_RE } from "@/lib/trending/shape";
import { dbMarks } from "@/lib/trending/marks";
import { copyItemMedia } from "@/lib/trending/copy";
import { markDone } from "@/lib/mcp/tools/trending";
import { McpRefusal } from "@/lib/mcp/types";
import { hubCall, markTrend, storedRowWriter, type MarkAction } from "@/lib/trending/hub";
import { isHubConnected } from "@/lib/trending/hubConnections";
import { actorOf } from "@/lib/team";

// The lightbox's For row (slice H2, 2026-10-14 — CHANGES §5 item 5: "the existing Done / Retire per character,
// unchanged" — the MCP's own writers, called in-process):
//   POST { id, character_id, action: "done" | "undo" }   our Done mark for the character (mark_done / unmark_done:
//        source_marks + the agency's models_done mirror)
//   POST { id, action: "retire" | "unretire" }           the agency's status (done = retired for every model; todo again)
// → { ok: true, … the writer's answer, via } · 400 / 401 / 404 in words. Session auth.
// TH2 (2026-11-01, docs/TRENDING.md "Trend Hub both ways (TH2)"): when the person has a live Trend Hub connection the
// agency's part goes AS THE PERSON (src/lib/trending/hub.ts markTrend): retire → { action: "done", id }, unretire →
// { action: "undone", id }, Done / Undo → { action: "doneModel", id, model: the character's agency name, done }; not
// connected (or the connection went meanwhile) → exactly today's path, the app key's PATCH (`via: "app"`) — never a 428
// here. OUR source_marks are written as today either way.
// TM1 (2026-11-04): the marks are the ACCOUNT's (user.id); the connection is the PERSON's (user.actorId — markTrend's
// personId); a new mark carries source_marks.marked_by = the person (team.ts actorOf; dbMarks' `by`).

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
  const cid = typeof b?.character_id === "string" ? b.character_id.toLowerCase() : "";
  if ((action === "done" || action === "undo") && !UUID_RE.test(cid)) {
    return NextResponse.json({ error: "character_id is one of your characters' ids." }, { status: 400 });
  }
  try {
    const admin = createAdminClient();
    const out = await markTrend(
      {
        source: getSource,
        copy: copyItemMedia,
        marks: dbMarks(admin, { by: actorOf(user) }),
        markDone,
        connected: (uid) => isHubConnected(admin, uid),
        hub: (uid, call) => hubCall(admin, uid, call),
        optimistic: usesStore() ? storedRowWriter(admin) : null,
      },
      user.id,
      { id, action: action as MarkAction, ...(cid ? { character_id: cid } : {}) },
      user.actorId,
    );
    return NextResponse.json(out);
  } catch (err) {
    if (err instanceof McpRefusal) return NextResponse.json({ error: err.message }, { status: 400 });
    if (err instanceof TrendingSourceError) return NextResponse.json({ error: err.message }, { status: err.status });
    return failed(err);
  }
}
