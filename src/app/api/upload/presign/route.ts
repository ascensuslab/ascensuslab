import { NextRequest, NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { characterPrefix, ownsCharacter, readUuid } from "@/lib/charactersServer";
import { PRESIGN_SCOPE_KINDS, type PresignScope } from "@/lib/uploadClient";
import { wardrobePrefix } from "@/lib/wardrobeServer";

// Presigned direct-to-R2 upload — THE upload path for every client file
// (images and videos; see lib/uploadClient). Vercel functions cap request
// bodies at ~4.5 MB, so the browser PUTs straight to R2 with a short-lived
// signed URL (the bucket CORS already allows PUT). Auth-gated; the key is
// server-issued and user-scoped so clients can't choose paths.
// `scope` (docs/CHARACTERS_BULK_WAN.md §2 + "Wardrobe (2026-09-25b)") files a
// picture somewhere else than uploads/{user}/ — pictures only (400):
//   { kind: "refs", characterId } → characters/{user}/{character}/refs/, only for
//     one of the caller's own characters (service role; 404 "character not found");
//   { kind: "wardrobe" } → wardrobe/{user}/outfit/, { kind: "backgrounds" } →
//     wardrobe/{user}/background/ (the account-wide library; no character).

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

    const { filename, type, size, scope } = (await req.json()) as {
      filename?: string;
      type?: string;
      size?: number;
      scope?: unknown;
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
    let folder = `uploads/${user.id}`;
    if (scope !== undefined && scope !== null) {
      const s = scope as { kind?: unknown; characterId?: unknown };
      if (typeof s !== "object" || Array.isArray(s) || !PRESIGN_SCOPE_KINDS.includes(s.kind as PresignScope["kind"])) {
        return NextResponse.json({ error: "bad upload scope" }, { status: 400 });
      }
      if (s.kind === "refs") {
        if (!isImage) {
          return NextResponse.json({ error: "a character's files are pictures" }, { status: 400 });
        }
        const characterId = readUuid(s.characterId);
        if (!characterId || !(await ownsCharacter(createAdminClient(), user.id, characterId))) {
          return NextResponse.json({ error: "character not found" }, { status: 404 });
        }
        folder = `${characterPrefix(user.id, characterId)}/refs`;
      } else {
        // the wardrobe library: no character (a characterId, if sent, is ignored)
        if (!isImage) {
          return NextResponse.json({ error: "the wardrobe takes pictures" }, { status: 400 });
        }
        folder = `${wardrobePrefix(user.id)}/${s.kind === "wardrobe" ? "outfit" : "background"}`;
      }
    }
    const ext = (filename?.match(/\.[a-z0-9]{1,8}$/i)?.[0] ?? (isVideo ? ".mp4" : ".png")).toLowerCase();
    const key = `${folder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`;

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
