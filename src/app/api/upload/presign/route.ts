import { NextRequest, NextResponse } from "next/server";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { bareType, mediaExt, mediaFamilyOf, mediaTypeRefusal, type MediaFamily } from "@/lib/mediaTypes";
import { presignSigning, r2Client } from "@/lib/r2";
import { characterPrefix, ownsCharacter, readUuid } from "@/lib/charactersServer";
import { readPosterFor } from "@/lib/posterServer";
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
//     wardrobe/{user}/background/, { kind: "misc" } → wardrobe/{user}/misc/ (the
//     account-wide library; no character). ({ kind: "agent" } — the in-app agent's attachments — went with the
//     agent, R1 2026-10-15; the files already in uploads/{user}/agent/ stay.)
// `posterFor` (2026-10-06, docs/INSTANT.md §3 — "everything instant"): { posterFor:
// <video URL>, size } signs the PUT of that video's still, <video key>.poster.jpg
// (image/jpeg, 1 byte – 2 MB) — the browser captures the frame at 0.5 s after its
// own video upload (uploadClient). The video must be on our storage, in the
// caller's folder (posterServer.readPosterFor: the key's second segment is the
// user id); no filename / type / scope with it. Presigned PUTs carry no
// Cache-Control (it would become a signed header the browser must send — r2.ts).
// H1 lockdown (2026-10-24, security audit S2): the type must be on the media allowlist (lib/mediaTypes: raster
// pictures and videos here — no SVG, HTML, XML, octet-stream; refused in words), the key's extension is the TYPE's
// (never the filename's — `filename` is no longer read), and the Content-Type is a SIGNED header (r2.presignSigning):
// the PUT must send exactly the type signed, so a picture cannot be stored as text/html.

/** A wardrobe scope → its folder under wardrobe/{user}/ (one per wardrobe kind). */
const WARDROBE_FOLDER: Record<Exclude<PresignScope["kind"], "refs">, string> = {
  wardrobe: "outfit",
  backgrounds: "background",
  misc: "misc",
};

/** what this route takes (audio rides as a data: URI in the app; the MCP's presign takes it too) */
const PRESIGN_FAMILIES: readonly MediaFamily[] = ["image", "video"];
const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
const MAX_IMAGE_BYTES = 32 * 1024 * 1024;

export async function POST(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;

    const { type, size, scope, posterFor } = (await req.json()) as {
      type?: string;
      size?: number;
      scope?: unknown;
      posterFor?: unknown;
    };
    if (posterFor !== undefined) {
      // a video's still (see the header) — nothing else of the body is read
      const p = readPosterFor(posterFor, size, user.id);
      if (!p.ok) return NextResponse.json({ error: p.error }, { status: 400 });
      return NextResponse.json(await signedPut(p.key, "image/jpeg", p.bytes));
    }
    // H1 (S2): only the media allowlist (lib/mediaTypes — no SVG / HTML / XML / octet-stream), signed for the bare type;
    // the key's extension is the TYPE's, never the client's filename
    const refused = mediaTypeRefusal(type, PRESIGN_FAMILIES);
    if (refused) return NextResponse.json({ error: refused }, { status: 400 });
    const contentType = bareType(type);
    const bytes = Number(size);
    const isVideo = mediaFamilyOf(contentType) === "video";
    const isImage = mediaFamilyOf(contentType) === "image";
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
        folder = `${wardrobePrefix(user.id)}/${WARDROBE_FOLDER[s.kind as keyof typeof WARDROBE_FOLDER]}`;
      }
    }
    const key = `${folder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${mediaExt(contentType)}`;
    return NextResponse.json(await signedPut(key, contentType, bytes));
  } catch (err) {
    return failed(err);
  }
}

/** The signed PUT for `key` (600 s) and the file's public URL once it is there. */
async function signedPut(key: string, contentType: string, bytes: number): Promise<{ uploadUrl: string; publicUrl: string }> {
  const uploadUrl = await getSignedUrl(
    r2Client(),
    new PutObjectCommand({
      Bucket: process.env.R2_BUCKET ?? "realstagram",
      Key: key,
      ContentType: contentType,
      ContentLength: bytes,
    }),
    { expiresIn: 600, ...presignSigning() },
  );
  const base = process.env.CLOUDFLARE_R2_PUBLIC_URL ?? "https://storage.realstagram.ai";
  return { uploadUrl, publicUrl: `${base.replace(/\/$/, "")}/${key}` };
}
