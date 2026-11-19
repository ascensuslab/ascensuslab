// MCP — a presigned direct-to-R2 upload for presign_upload. SERVER ONLY. The same rules as POST /api/upload/presign
// (whose core is inline in that route), never relaxed: the type must be on the media allowlist (lib/mediaTypes — image /
// video / audio; no SVG, HTML, XML, octet-stream); 1 byte – 32 MB for a picture, 500 MB for a video, 50 MB for audio
// (audio into uploads/{user}/ only — a voice track for run_model); a server-issued, user-scoped key whose extension is
// the TYPE's (the tool's filename is never read); the scope files a PICTURE elsewhere (refs → characters/{user}/
// {character}/refs/ for one of the user's own characters; wardrobe / backgrounds / misc → wardrobe/{user}/…). The URL is
// signed for exactly this Content-Type (a SIGNED header — r2.presignSigning) and Content-Length, valid 600 s.

import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { SupabaseClient } from "@supabase/supabase-js";
import { characterPrefix, ownsCharacter, readUuid } from "@/lib/charactersServer";
import { McpRefusal } from "@/lib/mcp/types";
import { bareType, mediaExt, mediaFamilyOf, mediaTypeRefusal } from "@/lib/mediaTypes";
import { R2_BUCKET, R2_PUBLIC, presignSigning, r2Client } from "@/lib/r2";
import type { PresignScope } from "@/lib/uploadClient";
import { wardrobePrefix } from "@/lib/wardrobeServer";

/** the route's caps */
export const PRESIGN_MAX_VIDEO_BYTES = 500 * 1024 * 1024;
export const PRESIGN_MAX_IMAGE_BYTES = 32 * 1024 * 1024;
/** an audio input for run_model (the MCP only; the app uploads none) */
export const PRESIGN_MAX_AUDIO_BYTES = 50 * 1024 * 1024;
export const PRESIGN_EXPIRES_S = 600;

/** A wardrobe scope → its folder under wardrobe/{user}/ (the route's WARDROBE_FOLDER). */
const WARDROBE_FOLDER: Record<Exclude<PresignScope["kind"], "refs">, string> = {
  wardrobe: "outfit",
  backgrounds: "background",
  misc: "misc",
};

export type PresignInput = {
  filename: string;
  contentType: string;
  sizeBytes: number;
  /** absent / "uploads" = uploads/{user}/ */
  scope?: "uploads" | PresignScope;
};
export type Presigned = { uploadUrl: string; publicUrl: string; key: string; contentType: string; sizeBytes: number };

/** The route's checks and key, then the signed PUT. Throws McpRefusal (the route's words) for a request to fix. */
export async function presignUpload(admin: SupabaseClient, userId: string, input: PresignInput): Promise<Presigned> {
  const refused = mediaTypeRefusal(input.contentType);
  if (refused) throw new McpRefusal(refused);
  const contentType = bareType(input.contentType);
  const bytes = Number(input.sizeBytes);
  const family = mediaFamilyOf(contentType);
  const isVideo = family === "video";
  const isImage = family === "image";
  const isAudio = family === "audio";
  const cap = isVideo ? PRESIGN_MAX_VIDEO_BYTES : isAudio ? PRESIGN_MAX_AUDIO_BYTES : PRESIGN_MAX_IMAGE_BYTES;
  if (!Number.isFinite(bytes) || bytes <= 0 || bytes > cap) {
    throw new McpRefusal(`file must be 1 byte – ${Math.round(cap / 1024 / 1024)} MB`);
  }
  let folder = `uploads/${userId}`;
  const scope = input.scope;
  if (scope !== undefined && scope !== "uploads") {
    if (scope.kind === "refs") {
      if (!isImage) throw new McpRefusal("a character's files are pictures");
      const characterId = readUuid(scope.characterId);
      if (!characterId || !(await ownsCharacter(admin, userId, characterId))) throw new McpRefusal("character not found");
      folder = `${characterPrefix(userId, characterId)}/refs`;
    } else {
      if (!isImage) throw new McpRefusal("the wardrobe takes pictures");
      const sub = WARDROBE_FOLDER[scope.kind];
      if (!sub) throw new McpRefusal("bad upload scope");
      folder = `${wardrobePrefix(userId)}/${sub}`;
    }
  }
  const key = `${folder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${mediaExt(contentType)}`;
  const uploadUrl = await getSignedUrl(
    r2Client(),
    new PutObjectCommand({ Bucket: R2_BUCKET(), Key: key, ContentType: contentType, ContentLength: bytes }),
    { expiresIn: PRESIGN_EXPIRES_S, ...presignSigning() },
  );
  return { uploadUrl, publicUrl: `${R2_PUBLIC()}/${key}`, key, contentType, sizeBytes: bytes };
}
