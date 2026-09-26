import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { r2Client } from "@/lib/r2";

// Downscale a describe input to ≤1MP before it ever reaches the model —
// vision token cost scales with resolution, so this caps the input price.
// Called ONCE when the lab's image is set; every model run reuses the result.
// Images already ≤1MP pass through untouched (original URL returned).

const MAX_PIXELS = 1_000_000;
const MAX_FETCH_BYTES = 32 * 1024 * 1024;

export async function POST(req: NextRequest) {
  try {
    // Session check of its own since 2026-09-26 (the middleware answers 401 first anyway —
    // belt and braces like every other session route).
    if (!(await requireUser())) return unauthorized();
    const { imageUrl } = (await req.json()) as { imageUrl?: string };
    if (!imageUrl || !/^https:\/\//.test(imageUrl)) {
      return NextResponse.json({ error: "imageUrl (https) required" }, { status: 400 });
    }

    const res = await fetch(imageUrl);
    if (!res.ok) {
      return NextResponse.json(
        { error: `image fetch ${res.status}` },
        { status: 400 },
      );
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > MAX_FETCH_BYTES) {
      return NextResponse.json({ error: "image too large (32 MB max)" }, { status: 400 });
    }

    const meta = await sharp(buf).metadata();
    const w = meta.width ?? 0;
    const h = meta.height ?? 0;
    if (!w || !h) {
      return NextResponse.json({ error: "not a decodable image" }, { status: 400 });
    }

    if (w * h <= MAX_PIXELS) {
      return NextResponse.json({
        url: imageUrl,
        width: w,
        height: h,
        scaled: false,
      });
    }

    const scale = Math.sqrt(MAX_PIXELS / (w * h));
    const nw = Math.max(1, Math.round(w * scale));
    const nh = Math.max(1, Math.round(h * scale));
    const jpeg = await sharp(buf)
      .resize(nw, nh, { fit: "fill" })
      .jpeg({ quality: 85 })
      .toBuffer();

    const key = `describe-inputs/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.jpg`;
    await r2Client().send(
      new PutObjectCommand({
        Bucket: process.env.R2_BUCKET ?? "realstagram",
        Key: key,
        Body: jpeg,
        ContentType: "image/jpeg",
      }),
    );
    const base = process.env.CLOUDFLARE_R2_PUBLIC_URL ?? "https://storage.realstagram.ai";

    return NextResponse.json({
      url: `${base.replace(/\/$/, "")}/${key}`,
      width: nw,
      height: nh,
      scaled: true,
      originalWidth: w,
      originalHeight: h,
    });
  } catch (err) {
    return failed(err);
  }
}
