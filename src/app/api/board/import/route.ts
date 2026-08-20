import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { BOARD_UUID_RE, boardMigrationHint } from "@/lib/board";

// MotionBoard (Phase Z7) — the batch→board bridge: append a set of media
// URLs to a board as grid-arranged cards below its existing content. Cards
// REFERENCE the generations' R2 URLs (no copying); the client's fitCard
// auto-sizes them when the media loads (naturalW 0). Items may carry x/y
// offsets (relative to the landing origin) — the send-with-inputs bridge
// uses them to lay each source and its outputs on one row.

const VIDEO_RE = /\.(mp4|webm|mov)(\?|$)/i;
const MAX_ITEMS = 500;
const MAX_CARDS = 2000;

type ItemIn = { url?: string; kind?: string; name?: string; x?: number; y?: number };
type Card = {
  id: string;
  kind: "video" | "image";
  file: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  naturalW: number;
  naturalH: number;
};

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const body = (await req.json()) as { id?: string; items?: ItemIn[] };
    if (!body.id || !BOARD_UUID_RE.test(body.id)) {
      return NextResponse.json({ error: "bad board id" }, { status: 400 });
    }
    const items = Array.isArray(body.items) ? body.items : [];
    if (items.length === 0) return NextResponse.json({ error: "nothing to import" }, { status: 400 });
    if (items.length > MAX_ITEMS) {
      return NextResponse.json({ error: `too many items (max ${MAX_ITEMS})` }, { status: 400 });
    }
    for (const it of items) {
      const url = typeof it?.url === "string" ? it.url : "";
      if (!/^https:\/\//.test(url) || url.length > 600) {
        return NextResponse.json({ error: "every item needs an https url" }, { status: 400 });
      }
      for (const v of [it?.x, it?.y]) {
        if (v !== undefined && (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > 200_000)) {
          return NextResponse.json({ error: "bad item position" }, { status: 400 });
        }
      }
    }
    // Caller layout is all-or-nothing: every item has x+y or the auto grid runs.
    const hasLayout = items.every((it) => typeof it.x === "number" && typeof it.y === "number");

    const admin = createAdminClient();
    // Optimistic read-modify-write (Z7b): only write over the rev we read;
    // a concurrent board autosave bumps rev and we retry on the fresh doc —
    // an import can never be built on a stale read.
    for (let attempt = 1; attempt <= 4; attempt++) {
      const { data: row, error } = await admin
        .from("motion_boards")
        .select("id, name, data, rev")
        .eq("id", body.id)
        .eq("user_id", user.id)
        .maybeSingle();
      const hint = boardMigrationHint(error?.code);
      if (hint) return hint;
      if (!row) return NextResponse.json({ error: "board not found" }, { status: 404 });

      const data = (row.data ?? {}) as { cards?: Card[] } & Record<string, unknown>;
      const cards: Card[] = Array.isArray(data.cards) ? data.cards : [];
      if (cards.length + items.length > MAX_CARDS) {
        return NextResponse.json(
          { error: `board would exceed ${MAX_CARDS} cards — split across boards` },
          { status: 400 },
        );
      }

      // Grid-arranged below existing content: same pitch as the board's own
      // dblclick arrange (240 card + 30 gap).
      const baseX = cards.length ? Math.min(...cards.map((c) => c.x)) : 0;
      const baseY = cards.length ? Math.max(...cards.map((c) => c.y + c.h)) + 120 : 0;
      const cols = Math.max(1, Math.ceil(Math.sqrt(items.length)));
      const PITCH = 270;
      const fresh: Card[] = items.map((it, i) => {
        const url = (it.url as string).trim();
        const kind: "video" | "image" =
          it.kind === "video" || it.kind === "image"
            ? it.kind
            : VIDEO_RE.test(url)
              ? "video"
              : "image";
        return {
          id: "c_" + crypto.randomUUID().slice(0, 8),
          kind,
          file: url,
          name:
            typeof it.name === "string" && it.name.trim()
              ? it.name.trim().slice(0, 80)
              : (url.split("/").pop() ?? "media"),
          x: Math.round(baseX + (hasLayout ? (it.x as number) : (i % cols) * PITCH)),
          y: Math.round(baseY + (hasLayout ? (it.y as number) : Math.floor(i / cols) * PITCH)),
          w: 240,
          h: 240,
          naturalW: 0,
          naturalH: 0,
        };
      });
      data.cards = [...cards, ...fresh];

      const { data: upd, error: upErr } = await admin
        .from("motion_boards")
        .update({
          data,
          rev: (row.rev ?? 0) + 1,
          card_count: data.cards.length,
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id)
        .eq("user_id", user.id)
        .eq("rev", row.rev ?? 0)
        .select("id")
        .maybeSingle();
      const upHint = boardMigrationHint(upErr?.code);
      if (upHint) return upHint;
      if (upErr) throw new Error(upErr.message);
      if (upd) return NextResponse.json({ ok: true, added: fresh.length });
      // rev moved under us — brief backoff, re-read, retry
      await new Promise((r) => setTimeout(r, 150 * attempt));
    }
    return NextResponse.json(
      { error: "board is being saved elsewhere — try again" },
      { status: 409 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
