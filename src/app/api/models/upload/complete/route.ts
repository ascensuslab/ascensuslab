import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { headObject, R2_PUBLIC } from "@/lib/r2";
import { refKeyOfUpload } from "@/lib/models";

// After the browser PUT lands on R2: record the upload (its own library row)
// and bundle it into the model (source=uploaded). The key must be one WE
// issued for this user — prefix check + HEAD, never trust client sizes.

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const { modelId, key, posterKey, filename, width, height } = (await req.json()) as {
      modelId?: string;
      key?: string;
      posterKey?: string;
      filename?: string;
      width?: number;
      height?: number;
    };
    if (!modelId || !key) return NextResponse.json({ error: "missing modelId or key" }, { status: 400 });
    const prefix = `uploads/${user.id}/`;
    if (!key.startsWith(prefix) || key.includes("..")) {
      return NextResponse.json({ error: "bad key" }, { status: 400 });
    }
    if (posterKey && (!posterKey.startsWith(prefix) || posterKey.includes(".."))) {
      return NextResponse.json({ error: "bad poster key" }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: model } = await admin
      .from("models")
      .select("id")
      .eq("id", modelId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!model) return NextResponse.json({ error: "unknown model" }, { status: 404 });

    const head = await headObject(key);
    if (!head) return NextResponse.json({ error: "upload not found on storage" }, { status: 400 });
    const isVideo = head.contentType.startsWith("video/") || /\.(mp4|mov)$/i.test(key);
    const posterOk = posterKey ? await headObject(posterKey) : null;

    const { data: upload, error: upErr } = await admin
      .from("uploads")
      .insert({
        user_id: user.id,
        media_type: isVideo ? "video" : "image",
        r2_url: `${R2_PUBLIC()}/${key}`,
        poster_url: posterOk && posterKey ? `${R2_PUBLIC()}/${posterKey}` : null,
        filename: filename?.slice(0, 200) ?? null,
        bytes: head.bytes,
        width: Number.isFinite(Number(width)) && Number(width) > 0 ? Math.round(Number(width)) : null,
        height: Number.isFinite(Number(height)) && Number(height) > 0 ? Math.round(Number(height)) : null,
      })
      .select("id, media_type, r2_url, poster_url, filename, bytes, width, height")
      .single();
    if (upErr || !upload) {
      return NextResponse.json({ error: upErr?.message ?? "upload insert failed" }, { status: 500 });
    }

    const { data: item, error: itErr } = await admin
      .from("model_items")
      .insert({
        model_id: modelId,
        user_id: user.id,
        source: "uploaded",
        ref_key: refKeyOfUpload(upload.id),
        upload_id: upload.id,
        media_type: upload.media_type,
        media_url: upload.r2_url,
        poster_url: upload.poster_url,
        caption: upload.filename,
        bytes: upload.bytes,
        width: upload.width,
        height: upload.height,
      })
      .select("id")
      .single();
    if (itErr || !item) {
      return NextResponse.json({ error: itErr?.message ?? "item insert failed" }, { status: 500 });
    }
    await admin
      .from("models")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", modelId)
      .eq("user_id", user.id);
    return NextResponse.json({ upload, itemId: item.id });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
