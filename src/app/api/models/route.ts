import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { deleteKeys, R2_PUBLIC } from "@/lib/r2";

// Models CRUD (design drop 9). A model is a bundle of references — every verb
// here touches models/model_items rows only, never the media they point at.
// Writes go through the service role, so every query is scoped .eq("user_id").

const NAME_MAX = 60;

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const { name } = (await req.json()) as { name?: string };
    const clean = name?.trim() ?? "";
    if (!clean || clean.length > NAME_MAX) {
      return NextResponse.json({ error: `name must be 1–${NAME_MAX} characters` }, { status: 400 });
    }
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("models")
      .insert({ user_id: user.id, name: clean })
      .select("id, name, created_at, updated_at")
      .single();
    if (error) {
      const dup = error.code === "23505";
      return NextResponse.json(
        { error: dup ? `a model named "${clean}" already exists` : error.message },
        { status: dup ? 409 : 500 },
      );
    }
    return NextResponse.json({ model: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const { modelId, name } = (await req.json()) as { modelId?: string; name?: string };
    const clean = name?.trim() ?? "";
    if (!modelId || !clean || clean.length > NAME_MAX) {
      return NextResponse.json({ error: "missing modelId or bad name" }, { status: 400 });
    }
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("models")
      .update({ name: clean, updated_at: new Date().toISOString() })
      .eq("id", modelId)
      .eq("user_id", user.id)
      .select("id, name, created_at, updated_at")
      .maybeSingle();
    if (error) {
      const dup = error.code === "23505";
      return NextResponse.json(
        { error: dup ? `a model named "${clean}" already exists` : error.message },
        { status: dup ? 409 : 500 },
      );
    }
    if (!data) return NextResponse.json({ error: "unknown model" }, { status: 404 });
    return NextResponse.json({ model: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const { modelId } = (await req.json()) as { modelId?: string };
    if (!modelId) return NextResponse.json({ error: "missing modelId" }, { status: 400 });
    const admin = createAdminClient();

    // Preserved/ objects exist only for this user's models — collect the ones
    // this bundle references so the post-delete sweep can drop orphans.
    const preservedPrefix = `${R2_PUBLIC()}/preserved/${user.id}/`;
    const { data: items } = await admin
      .from("model_items")
      .select("media_url, poster_url, source_avatar_url")
      .eq("model_id", modelId)
      .eq("user_id", user.id);
    const candidates = new Set<string>();
    for (const it of items ?? []) {
      for (const u of [it.media_url, it.poster_url, it.source_avatar_url]) {
        if (u?.startsWith(preservedPrefix)) candidates.add(u);
      }
    }

    const { data: gone, error } = await admin
      .from("models")
      .delete()
      .eq("id", modelId)
      .eq("user_id", user.id)
      .select("id");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!gone?.length) return NextResponse.json({ error: "unknown model" }, { status: 404 });

    // Best-effort orphan sweep: a preserved copy still referenced by another
    // of the user's models must stay. Failure here is harmless (tiny orphans).
    try {
      if (candidates.size) {
        const urls = [...candidates];
        const still = new Set<string>();
        for (const col of ["media_url", "poster_url", "source_avatar_url"] as const) {
          const { data: refs } = await admin
            .from("model_items")
            .select(col)
            .eq("user_id", user.id)
            .in(col, urls);
          for (const r of refs ?? []) {
            const v = (r as Record<string, string | null>)[col];
            if (v) still.add(v);
          }
        }
        const orphanKeys = urls
          .filter((u) => !still.has(u))
          .map((u) => u.slice(R2_PUBLIC().length + 1));
        if (orphanKeys.length) await deleteKeys(orphanKeys);
      }
    } catch {}

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
