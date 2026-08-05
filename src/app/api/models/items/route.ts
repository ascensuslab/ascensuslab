import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import {
  refKeyOfGeneration,
  refKeyOfImport,
  SOURCE_OF_PLATFORM,
} from "@/lib/models";

// Add/remove model memberships (design drop 9). Adding writes a denormalized
// snapshot per item — the model page renders without joins, and the media
// survives its source's deletion. Dedupe is the (model_id, ref_key) unique:
// upsert-ignore, exactly the import_items incremental-sync trick.

export const maxDuration = 60;

type AddBody = {
  modelId?: string;
  importItemIds?: string[];
  generations?: { generationId: string; mediaIdx?: number }[];
};

async function ownModel(admin: ReturnType<typeof createAdminClient>, userId: string, modelId: string) {
  const { data } = await admin
    .from("models")
    .select("id")
    .eq("id", modelId)
    .eq("user_id", userId)
    .maybeSingle();
  return !!data;
}

const touch = (admin: ReturnType<typeof createAdminClient>, userId: string, modelId: string) =>
  admin
    .from("models")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", modelId)
    .eq("user_id", userId);

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const body = (await req.json()) as AddBody;
    const modelId = body.modelId ?? "";
    const importIds = (body.importItemIds ?? []).filter((v) => typeof v === "string").slice(0, 500);
    const gens = (body.generations ?? [])
      .filter((g) => typeof g?.generationId === "string")
      .map((g) => ({ generationId: g.generationId, mediaIdx: Math.max(0, Math.round(Number(g.mediaIdx) || 0)) }))
      .slice(0, 500);
    if (!modelId || (!importIds.length && !gens.length)) {
      return NextResponse.json({ error: "missing modelId or items" }, { status: 400 });
    }
    const admin = createAdminClient();
    if (!(await ownModel(admin, user.id, modelId))) {
      return NextResponse.json({ error: "unknown model" }, { status: 404 });
    }

    type Row = Record<string, unknown>;
    const rows: Row[] = [];

    if (importIds.length) {
      const { data: items } = await admin
        .from("import_items")
        .select(
          "id, account_id, platform, media_type, post_url, caption, posted_at, r2_url, poster_url, bytes, width, height, status",
        )
        .in("id", importIds)
        .eq("user_id", user.id)
        .eq("status", "done");
      const accountIds = [...new Set((items ?? []).map((i) => i.account_id))];
      const { data: accounts } = accountIds.length
        ? await admin
            .from("import_accounts")
            .select("id, handle, platform, avatar_url")
            .in("id", accountIds)
            .eq("user_id", user.id)
        : { data: [] };
      const accOf = new Map((accounts ?? []).map((a) => [a.id, a]));
      for (const it of items ?? []) {
        if (!it.r2_url) continue; // only media that actually landed on R2
        const acc = accOf.get(it.account_id);
        rows.push({
          model_id: modelId,
          user_id: user.id,
          source: SOURCE_OF_PLATFORM[it.platform] ?? "ig",
          ref_key: refKeyOfImport(it.id),
          import_item_id: it.id,
          source_account_id: it.account_id,
          media_type: it.media_type,
          media_url: it.r2_url,
          poster_url: it.poster_url ?? null,
          post_url: it.post_url ?? null,
          caption: it.caption ?? null,
          posted_at: it.posted_at ?? null,
          source_platform: it.platform,
          source_handle: acc?.handle ?? null,
          source_avatar_url: acc?.avatar_url ?? null,
          bytes: it.bytes ?? 0,
          width: it.width ?? null,
          height: it.height ?? null,
        });
      }
    }

    if (gens.length) {
      const genIds = [...new Set(gens.map((g) => g.generationId))];
      const { data: genRows } = await admin
        .from("generations")
        .select("id, status, image_urls, prompt, params, completed_at, created_at")
        .in("id", genIds)
        .eq("user_id", user.id)
        .eq("status", "completed");
      const genOf = new Map((genRows ?? []).map((g) => [g.id, g]));
      // Best-effort byte sizes via parallel HEADs (R2 public URLs).
      const sized = await Promise.all(
        gens.map(async ({ generationId, mediaIdx }) => {
          const g = genOf.get(generationId);
          const url: string | undefined = g?.image_urls?.[mediaIdx];
          if (!g || !url) return null;
          let bytes = 0;
          try {
            const res = await fetch(url, { method: "HEAD" });
            const len = Number(res.headers.get("content-length"));
            if (res.ok && Number.isFinite(len)) bytes = len;
          } catch {}
          const p = (g.params ?? {}) as Record<string, unknown>;
          const video = /\.(mp4|webm|mov)(\?|$)/i.test(url);
          return {
            model_id: modelId,
            user_id: user.id,
            source: "generated",
            ref_key: refKeyOfGeneration(generationId, mediaIdx),
            generation_id: generationId,
            media_idx: mediaIdx,
            media_type: video ? "video" : "image",
            media_url: url,
            posted_at: g.completed_at ?? g.created_at ?? null,
            caption: g.prompt ?? null,
            bytes,
            width: typeof p.width === "number" ? p.width : null,
            height: typeof p.height === "number" ? p.height : null,
          } as Row;
        }),
      );
      rows.push(...sized.filter((r): r is Row => r !== null));
    }

    if (!rows.length) return NextResponse.json({ added: 0, skipped: 0, itemIds: [] });

    const { data: inserted, error } = await admin
      .from("model_items")
      .upsert(rows, { onConflict: "model_id,ref_key", ignoreDuplicates: true })
      .select("id");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await touch(admin, user.id, modelId);
    return NextResponse.json({
      added: inserted?.length ?? 0,
      skipped: rows.length - (inserted?.length ?? 0),
      itemIds: (inserted ?? []).map((r) => r.id),
    });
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

    const { modelId, itemIds } = (await req.json()) as { modelId?: string; itemIds?: string[] };
    const ids = (itemIds ?? []).filter((v) => typeof v === "string").slice(0, 1000);
    if (!modelId || !ids.length) {
      return NextResponse.json({ error: "missing modelId or itemIds" }, { status: 400 });
    }
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("model_items")
      .delete()
      .eq("model_id", modelId)
      .eq("user_id", user.id)
      .in("id", ids)
      .select("id");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await touch(admin, user.id, modelId);
    return NextResponse.json({ removed: data?.length ?? 0 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
