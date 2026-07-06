import { NextRequest, NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

// Source-image staging for i2i / grid. The bench uploaded to the local ComfyUI
// input folder; on serverless there is no persistent box, so we stage to R2 and
// the worker pulls the public URL via LoadImageFromURL_DB.

const MAX_UPLOAD_BYTES = 32 * 1024 * 1024;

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
    const fd = await req.formData();
    const file = fd.get("image");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "no image file" }, { status: 400 });
    }
    if (!file.type.startsWith("image/")) {
      return NextResponse.json({ error: "not an image" }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "image too large (32 MB max)" }, { status: 400 });
    }

    const ext = (file.name.match(/\.[a-z0-9]+$/i)?.[0] ?? ".png").toLowerCase();
    const key = `uploads/${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`;

    await s3().send(
      new PutObjectCommand({
        Bucket: process.env.R2_BUCKET ?? "realstagram",
        Key: key,
        Body: Buffer.from(await file.arrayBuffer()),
        ContentType: file.type,
      }),
    );

    const base = process.env.CLOUDFLARE_R2_PUBLIC_URL ?? "https://storage.realstagram.ai";
    return NextResponse.json({ url: `${base.replace(/\/$/, "")}/${key}` });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
