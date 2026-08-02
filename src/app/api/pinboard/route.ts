import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";

// Pinboard CRUD (Phase D). Same shape as the other user-scoped routes:
// reads/writes via the admin client, every query pinned to the session user.
// Pins reference media by URL (R2 assets live forever — see
// docs/RETENTION_14D_PLAN.md before that ever changes).

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MISSING_TABLE = new Set(["42P01", "PGRST205"]);
const MAX_PINS = 100;

const COLUMNS = "id, kind, url, generation_id, pair_image_url, sort, created_at";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

function badUrl(u: unknown): boolean {
  return typeof u !== "string" || !/^https:\/\//.test(u) || u.length > 600;
}

export async function GET() {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("pinboard_items")
    .select(COLUMNS)
    .eq("user_id", user.id)
    .order("sort", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) {
    if (MISSING_TABLE.has(error.code)) {
      return NextResponse.json({ pins: [], migrationPending: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ pins: data ?? [] });
}

export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const body = (await req.json()) as {
    kind?: string;
    url?: string;
    generationId?: string;
  };
  const kind = body.kind === "video" ? "video" : "image";
  if (badUrl(body.url)) {
    return NextResponse.json({ error: "url must be https (≤600 chars)" }, { status: 400 });
  }
  if (body.generationId && !UUID_RE.test(body.generationId)) {
    return NextResponse.json({ error: "bad generationId" }, { status: 400 });
  }
  const admin = createAdminClient();
  const { count } = await admin
    .from("pinboard_items")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id);
  if ((count ?? 0) >= MAX_PINS) {
    return NextResponse.json({ error: `pinboard is full (max ${MAX_PINS})` }, { status: 400 });
  }
  // Idempotent-ish: pinning the same URL twice just returns the existing pin.
  const { data: existing } = await admin
    .from("pinboard_items")
    .select(COLUMNS)
    .eq("user_id", user.id)
    .eq("url", body.url!)
    .maybeSingle();
  if (existing) return NextResponse.json({ pin: existing, existed: true });

  const { data: last } = await admin
    .from("pinboard_items")
    .select("sort")
    .eq("user_id", user.id)
    .order("sort", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data, error } = await admin
    .from("pinboard_items")
    .insert({
      user_id: user.id,
      kind,
      url: body.url,
      generation_id: body.generationId ?? null,
      sort: (Number(last?.sort) || 0) + 1,
    })
    .select(COLUMNS)
    .single();
  if (error) {
    if (MISSING_TABLE.has(error.code)) {
      return NextResponse.json(
        { error: "pinboard migration not applied — run supabase/phase-v-pinboard.sql" },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ pin: data });
}

export async function PATCH(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const body = (await req.json()) as {
    id?: string;
    pairImageUrl?: string | null; // string sets, null clears
    sort?: number;
  };
  if (!body.id || !UUID_RE.test(body.id)) {
    return NextResponse.json({ error: "bad pin id" }, { status: 400 });
  }
  const patch: Record<string, unknown> = {};
  if (body.pairImageUrl !== undefined) {
    if (body.pairImageUrl !== null && badUrl(body.pairImageUrl)) {
      return NextResponse.json({ error: "pairImageUrl must be https" }, { status: 400 });
    }
    patch.pair_image_url = body.pairImageUrl;
  }
  if (body.sort !== undefined) {
    if (!Number.isFinite(body.sort)) {
      return NextResponse.json({ error: "bad sort" }, { status: 400 });
    }
    patch.sort = body.sort;
  }
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "nothing to update" }, { status: 400 });
  }
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("pinboard_items")
    .update(patch)
    .eq("id", body.id)
    .eq("user_id", user.id)
    .select(COLUMNS)
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ pin: data });
}

export async function DELETE(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const { id } = (await req.json()) as { id?: string };
  if (!id || !UUID_RE.test(id)) {
    return NextResponse.json({ error: "bad pin id" }, { status: 400 });
  }
  const admin = createAdminClient();
  const { error } = await admin
    .from("pinboard_items")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
