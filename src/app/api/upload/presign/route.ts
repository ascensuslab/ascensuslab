import { NextRequest, NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createClient } from "@/lib/supabase/server";

// Presigned direct-to-R2 upload — THE upload path for every client file
// (images and videos; see lib/uploadClient). Vercel functions cap request
// bodies at ~4.5 MB, so the browser PUTs straight to R2 with a short-lived
// signed URL (the bucket CORS already allows PUT). Auth-gated; the key is
// server-issued and user-scoped so clients can't choose paths.

const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
const MAX_IMAGE_BYTES = 32 * 1024 * 1024;

let _s3: S3Client | null = null;
function s3(): S3Client {
  if (!_s3) {
    _s3 = new S3Client({
      region: "auto",
      endpoint: process.env.R2_ENDPOINT,
      credentials: {
        accessKeyId: process.env.CLOUDFLARE_R2_ACCESS_KEY_ID ?? "",
        secretAccessKey: process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY ?? "",
      },
    });
  }
  return _s3;
}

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
    const contentType = type?.trim() ?? "";
    const bytes = Number(size);
    const isVideo = contentType.startsWith("video/");
    const isImage = contentType.startsWith("image/");
    if (!isVideo && !isImage) {
      return NextResponse.json({ error: "only image/* or video/* uploads" }, { status: 400 });
    }
    const cap = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
    if (!Number.isFinite(bytes) || bytes <= 0 || bytes > cap) {
      return NextResponse.json(
        { error: `file must be 1 byte – ${Math.round(cap / 1024 / 1024)} MB` },
        { status: 400 },
      );
    }
    const ext = (filename?.match(/\.[a-z0-9]{1,8}$/i)?.[0] ?? (isVideo ? ".mp4" : ".png")).toLowerCase();
    const key = `uploads/${user.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`;

    const uploadUrl = await getSignedUrl(
      s3(),
      new PutObjectCommand({
        Bucket: process.env.R2_BUCKET ?? "realstagram",
        Key: key,
        ContentType: contentType,
        ContentLength: bytes,
      }),
      { expiresIn: 600 },
    );
    const base = process.env.CLOUDFLARE_R2_PUBLIC_URL ?? "https://storage.realstagram.ai";
    return NextResponse.json({ uploadUrl, publicUrl: `${base.replace(/\/$/, "")}/${key}` });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
