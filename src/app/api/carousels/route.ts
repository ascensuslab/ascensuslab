import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { requireDevMode } from "@/lib/devModeServer";
import { deletePrefix } from "@/lib/r2";
import { isRatio, RECIPES } from "@/lib/carousels";

// Carousel v2 CRUD. A carousel is one source photo + exactly four predefined
// slides (Addendum-11). Creation charges NOTHING — money moves only in
// /api/carousels/analyze, after the manifest validates. Service-role writes,
// so every query is scoped .eq("user_id", ...).

const NAME_MAX = 60;

function isMissingTable(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return err.code === "42P01" || Boolean(err.code?.startsWith("PGRST2")) ||
    Boolean(err.message?.includes("does not exist"));
}

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    const devGate = await requireDevMode(user);
    if (devGate) return devGate;
    const admin = createAdminClient();
    const { data: carousels, error } = await admin
      .from("carousels")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) {
      if (isMissingTable(error)) return NextResponse.json({ carousels: [], missing: true });
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    const ids = (carousels ?? []).map((c) => c.id);
    let slides: unknown[] = [];
    if (ids.length) {
      const { data: s, error: se } = await admin
        .from("carousel_slides")
        .select("*")
        .eq("user_id", user.id)
        .in("carousel_id", ids)
        .order("idx");
      if (se) return NextResponse.json({ error: se.message }, { status: 500 });
      slides = s ?? [];
    }
    const byCar = new Map<string, unknown[]>();
    for (const s of slides as { carousel_id: string }[]) {
      const arr = byCar.get(s.carousel_id) ?? [];
      arr.push(s);
      byCar.set(s.carousel_id, arr);
    }
    return NextResponse.json({
      carousels: (carousels ?? []).map((c) => ({ ...c, slides: byCar.get(c.id) ?? [] })),
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    const devGate = await requireDevMode(user);
    if (devGate) return devGate;

    const { sourceUrl, ratio, name } = (await req.json()) as {
      sourceUrl?: string; ratio?: string; name?: string;
    };
    if (!sourceUrl || !/^https:\/\/[^\s]+$/.test(sourceUrl) || sourceUrl.length > 600) {
      return NextResponse.json({ error: "a valid https source image URL is required" }, { status: 400 });
    }
    if (!isRatio(ratio)) {
      return NextResponse.json({ error: "ratio must be 4:5, 3:4 or 9:16" }, { status: 400 });
    }
    const clean = (name ?? "").trim().slice(0, NAME_MAX) || "untitled";

    const admin = createAdminClient();
    const { data: carousel, error } = await admin
      .from("carousels")
      .insert({ user_id: user.id, name: clean, source_url: sourceUrl, ratio })
      .select("*")
      .single();
    if (error) {
      if (isMissingTable(error)) {
        return NextResponse.json(
          { error: "carousels needs its database tables — run supabase/phase-z2-carousels.sql" },
          { status: 503 },
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    const { data: slides, error: se } = await admin
      .from("carousel_slides")
      .insert(RECIPES.map((r, i) => ({
        carousel_id: carousel.id,
        user_id: user.id,
        idx: i + 1,
        recipe: r.key,
        status: "wait",
      })))
      .select("*");
    if (se) return NextResponse.json({ error: se.message }, { status: 500 });
    return NextResponse.json({
      carousel: { ...carousel, slides: (slides ?? []).sort((a, b) => a.idx - b.idx) },
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    const devGate = await requireDevMode(user);
    if (devGate) return devGate;

    const { id, name, orderedIds } = (await req.json()) as {
      id?: string; name?: string; orderedIds?: string[];
    };
    if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
    const admin = createAdminClient();

    if (typeof name === "string") {
      const clean = name.trim().slice(0, NAME_MAX);
      if (!clean) return NextResponse.json({ error: "name can't be empty" }, { status: 400 });
      const { error } = await admin
        .from("carousels")
        .update({ name: clean, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("user_id", user.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    if (Array.isArray(orderedIds)) {
      const { data: slides, error } = await admin
        .from("carousel_slides")
        .select("id")
        .eq("carousel_id", id)
        .eq("user_id", user.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      const have = new Set((slides ?? []).map((s) => s.id));
      const want = new Set(orderedIds);
      if (have.size !== want.size || ![...have].every((x) => want.has(x))) {
        return NextResponse.json({ error: "orderedIds must be exactly this carousel's slides" }, { status: 400 });
      }
      // two-phase rewrite so the (carousel_id, idx) pairs never collide mid-update
      for (let i = 0; i < orderedIds.length; i++) {
        await admin.from("carousel_slides").update({ idx: 1000 + i })
          .eq("id", orderedIds[i]).eq("user_id", user.id);
      }
      for (let i = 0; i < orderedIds.length; i++) {
        await admin.from("carousel_slides").update({ idx: i + 1 })
          .eq("id", orderedIds[i]).eq("user_id", user.id);
      }
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "nothing to update" }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    const devGate = await requireDevMode(user);
    if (devGate) return devGate;
    const { id } = (await req.json()) as { id?: string };
    if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
    const admin = createAdminClient();
    const { data: row, error } = await admin
      .from("carousels").delete()
      .eq("id", id).eq("user_id", user.id)
      .select("id").maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });
    // best-effort media cleanup — deleting a carousel deletes its four slides,
    // never the source photo (which lives wherever it came from)
    deletePrefix(`carousels/${user.id}/${id}/`).catch((e) =>
      console.error("carousel R2 cleanup failed:", e),
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
