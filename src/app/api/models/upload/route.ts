import { NextRequest, NextResponse } from "next/server";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createClient } from "@/lib/supabase/server";
import { r2Client, R2_BUCKET, R2_PUBLIC } from "@/lib/r2";

// Presigned direct-to-R2 upload INTO a model (drop 9's dropzone). Same shape
// as /api/upload/presign but user-scoped keys under uploads/{userId}/ — the
// uploads library is independent of models; memberships reference it.
// Designer's caps: JPG/PNG/WEBP + MP4/MOV, ≤200 MB each. Videos also get a
// poster presign for the client-captured frame (optional to use).

const MAX_BYTES = 200 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const VIDEO_TYPES = new Set(["video/mp4", "video/quicktime"]);

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const { filename, type, size } = (await req.json()) as {
      filename?: string;
      type?: string;
      size?: number;
    };
    const contentType = type?.trim().toLowerCase() ?? "";
    const isVideo = VIDEO_TYPES.has(contentType);
    if (!isVideo && !IMAGE_TYPES.has(contentType)) {
      return NextResponse.json({ error: "JPG, PNG, WEBP, MP4 or MOV only" }, { status: 400 });
    }
    const bytes = Number(size);
    if (!Number.isFinite(bytes) || bytes <= 0 || bytes > MAX_BYTES) {
      return NextResponse.json({ error: "files can be up to 200 MB each" }, { status: 400 });
    }
    const ext = (filename?.match(/\.[a-z0-9]{1,8}$/i)?.[0] ?? (isVideo ? ".mp4" : ".jpg")).toLowerCase();
    const key = `uploads/${user.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`;

    const uploadUrl = await getSignedUrl(
      r2Client(),
      new PutObjectCommand({
        Bucket: R2_BUCKET(),
        Key: key,
        ContentType: contentType,
        ContentLength: bytes,
      }),
      { expiresIn: 3600 },
    );
    const out: Record<string, string> = { uploadUrl, key, publicUrl: `${R2_PUBLIC()}/${key}` };

    if (isVideo) {
      const posterKey = `${key}_poster.jpg`;
      out.posterKey = posterKey;
      out.posterPublicUrl = `${R2_PUBLIC()}/${posterKey}`;
      out.posterUploadUrl = await getSignedUrl(
        r2Client(),
        new PutObjectCommand({ Bucket: R2_BUCKET(), Key: posterKey, ContentType: "image/jpeg" }),
        { expiresIn: 3600 },
      );
    }
    return NextResponse.json(out);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
