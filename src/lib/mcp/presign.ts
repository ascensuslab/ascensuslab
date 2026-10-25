// MCP (slice read) — a presigned direct-to-R2 upload for presign_upload, SERVER ONLY. The core of
// POST /api/upload/presign (src/app/api/upload/presign/route.ts:34-96) is inline in that route, so it is built
// here with the SAME rules, never relaxed: image/* or video/* only; 1 byte – 32 MB for a picture, 500 MB for a
// video; a server-issued, user-scoped key (the caller never chooses a path); the scope files a PICTURE elsewhere
// than uploads/{user}/ — refs → characters/{user}/{character}/refs/ (one of the user's own characters, else
// "character not found"), wardrobe / backgrounds / misc → wardrobe/{user}/outfit|background|misc/; the URL is
// signed for exactly this Content-Type and Content-Length, valid 600 s. Its refusals use the route's words.
// (Glue candidate: the route could call presignUpload — one core, as with trimServer.)
// 2026-10-06 (docs/MODELS.md slice C, Fable): the MCP also takes audio/* (≤ 50 MB, into uploads/{user}/ only) — a voice
// track for run_model's lipsync / avatar models need not be a data: URI. The route is unchanged (the app uploads none).
// H1 lockdown (2026-10-24, security audit S2): the route's new rules, the same here — the type must be on the media
// allowlist (lib/mediaTypes; image / video / audio — no SVG, HTML, XML, octet-stream; refused in its words), the key's
// extension is the TYPE's (the filename is still required by the tool's schema, but no longer read), and the
// Content-Type is a SIGNED header (r2.presignSigning): the agent's PUT must send exactly the type answered.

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
/** the MCP's own (2026-10-06): an audio input for run_model */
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
