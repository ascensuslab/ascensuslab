// AU1 (2026-12-12): one of the agency's voices (her voice, the Character page's voice tiles) onto OUR storage, for a
// model's audio input in the Studio. SERVER ONLY. The voice is named by its id and re-read from the agency's listing
// (agencyVoices — the client never sends a URL); its ~5 s sample is copied byte for byte (trending/copy.ts's checked GET
// and counted stream) to uploads/{account}/voices/{voice}-{hash of the sample's URL}.{ext} — HEAD first, so the same
// sample is copied once (a new sample from the agency gets a new key; the old file stays). A sample already on our
// storage is answered as it is. Nothing is spent.
import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { R2_BUCKET, R2_PUBLIC, r2Client } from "@/lib/r2";
import { isOwnStorageUrl } from "@/lib/media";
import { mediaExt, mediaType, typeOfExt } from "@/lib/mediaTypes";
import { agencyVoices, type AgencyVoice } from "@/lib/trending/agencyVoices";
import { safeGet, storageSegment as seg, streamToR2 } from "@/lib/trending/copy";

export class VoiceSampleError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export type CopiedSample = { url: string; label: string; voiceId: string };

const notFound = (e: unknown): boolean =>
  (e as { name?: string })?.name === "NotFound" || (e as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode === 404;

/** the sample's extension from its address (mp3 when it names none we take) */
function extOfSample(url: string): string {
  const e = /\.([A-Za-z0-9]{2,5})(?:[?#]|$)/.exec(new URL(url).pathname)?.[1]?.toLowerCase();
  const t = typeOfExt(e);
  return t && t.startsWith("audio/") ? (mediaExt(t) ?? "mp3") : "mp3";
}

/** the bucket key of a voice's sample for this account */
export const sampleKey = (accountId: string, voice: Pick<AgencyVoice, "voice_id" | "sample_url">): string =>
  `uploads/${seg(accountId)}/voices/${seg(voice.voice_id)}-${createHash("sha1").update(voice.sample_url).digest("hex").slice(0, 12)}.${extOfSample(voice.sample_url)}`;

export async function copyVoiceSample(accountId: string, voiceId: string): Promise<CopiedSample> {
  const { voices } = await agencyVoices();
  const voice = voices.find((v) => v.voice_id === voiceId);
  if (!voice) throw new VoiceSampleError("That voice is not in the agency's list any more.", 404);
  const label = voice.voice_name;
  if (isOwnStorageUrl(voice.sample_url)) return { url: voice.sample_url, label, voiceId };
  const key = sampleKey(accountId, voice);
  const url = `${R2_PUBLIC()}/${key}`;
  const head = await r2Client()
    .send(new HeadObjectCommand({ Bucket: R2_BUCKET(), Key: key }))
    .catch((e: unknown) => {
      if (notFound(e)) return null;
      throw e;
    });
  if (head) return { url, label, voiceId };
  const res = await safeGet(voice.sample_url, 0);
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => {});
    throw new VoiceSampleError(`The agency's sample of ${label} could not be read (HTTP ${res.status}).`, 502);
  }
  // stored only as a sound type of the allowlist: the answer's, else the key's extension's
  const type = mediaType(res.headers.get("content-type") ?? "", ["audio"]) ?? typeOfExt(key.split(".").pop()) ?? "audio/mpeg";
  await streamToR2(res, key, type, 0);
  return { url, label, voiceId };
}
