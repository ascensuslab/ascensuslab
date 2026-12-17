// The media types our public storage takes. PURE: client and server.
//
// The storage host serves every object with the Content-Type it was stored with, on the SAME SITE as the app. A stored
// SVG / HTML / XML / JS file would run script there (and post to the app's API as any victim who opens it), so every
// way a file lands in the public bucket takes ONLY these types:
//   - presign (POST /api/upload/presign, the MCP's presign_upload): the type must be here; the key's extension is the
//     type's (never the client's filename)
//   - a model run's `data:` input (models/validate.ts): the same list, an `accept: "any"` slot included
//   - r2.ts's put / stream / mirror helpers refuse (or, for a provider's mirrored output, replace) any other type —
//     the last guard; the app's own non-media files (zips, JSON, 3D models) are STORABLE_TYPES below
// Refused in plain words (mediaTypeRefusal): "SVG files are not taken — upload a PNG, JPEG or WebP."

export type MediaFamily = "image" | "video" | "audio";
export const MEDIA_FAMILIES: readonly MediaFamily[] = ["image", "video", "audio"];

type MediaEntry = { family: MediaFamily; ext: string };

/** every media type taken → its family and the extension the server gives its key (aliases share one extension) */
export const MEDIA_TYPES: Readonly<Record<string, MediaEntry>> = Object.freeze({
  // raster pictures (no SVG, no BMP / TIFF / ICO)
  "image/jpeg": { family: "image", ext: "jpg" },
  "image/jpg": { family: "image", ext: "jpg" },
  "image/png": { family: "image", ext: "png" },
  "image/webp": { family: "image", ext: "webp" },
  "image/gif": { family: "image", ext: "gif" },
  "image/avif": { family: "image", ext: "avif" },
  "image/heic": { family: "image", ext: "heic" },
  "image/heif": { family: "image", ext: "heif" },
  // video
  "video/mp4": { family: "video", ext: "mp4" },
  "video/quicktime": { family: "video", ext: "mov" },
  "video/webm": { family: "video", ext: "webm" },
  "video/x-m4v": { family: "video", ext: "m4v" },
  // sound (the models' audio slots: a voice, a song)
  "audio/mpeg": { family: "audio", ext: "mp3" },
  "audio/mp3": { family: "audio", ext: "mp3" },
  "audio/wav": { family: "audio", ext: "wav" },
  "audio/x-wav": { family: "audio", ext: "wav" },
  "audio/wave": { family: "audio", ext: "wav" },
  "audio/ogg": { family: "audio", ext: "ogg" },
  "audio/flac": { family: "audio", ext: "flac" },
  "audio/x-flac": { family: "audio", ext: "flac" },
  "audio/aac": { family: "audio", ext: "aac" },
  "audio/mp4": { family: "audio", ext: "m4a" },
  "audio/x-m4a": { family: "audio", ext: "m4a" },
  "audio/m4a": { family: "audio", ext: "m4a" },
  "audio/webm": { family: "audio", ext: "webm" },
});

/** The app's OWN non-media outputs a server writer may put in the public bucket (never from a user's type): the
 *  download zips (zipServer), JSON, and a model's 3D output (EXT_BY_TYPE's glb). */
const APP_TYPES: ReadonlySet<string> = new Set(["application/zip", "application/json", "model/gltf-binary"]);

/** "Image/PNG; charset=binary" → "image/png" (the bare type, lower case) */
export const bareType = (type: unknown): string => (typeof type === "string" ? type.split(";")[0].trim().toLowerCase() : "");

/** the most bytes one uploaded file may be, per family — the presign's caps (POST /api/upload/presign), and what the
 *  browser checks first where it says so before sending (Saved's upload, SU1) */
export const UPLOAD_MAX_BYTES: Readonly<Record<MediaFamily, number>> = Object.freeze({
  image: 32 * 1024 * 1024,
  video: 500 * 1024 * 1024,
  audio: 50 * 1024 * 1024,
});

/** the bare type when it is a taken media type (optionally of one of `families`), else null */
export function mediaType(type: unknown, families: readonly MediaFamily[] = MEDIA_FAMILIES): string | null {
  const t = bareType(type);
  const e = MEDIA_TYPES[t];
  return e && families.includes(e.family) ? t : null;
}

/** a taken media type → its family, else null */
export const mediaFamilyOf = (type: unknown): MediaFamily | null => MEDIA_TYPES[bareType(type)]?.family ?? null;

/** a taken media type → the extension its key gets (no dot), else null */
export const mediaExt = (type: unknown): string | null => MEDIA_TYPES[bareType(type)]?.ext ?? null;

/** an extension (no dot; "jpeg" = "jpg") → the first media type that names it, else null */
export function typeOfExt(ext: unknown): string | null {
  if (typeof ext !== "string") return null;
  const e = ext.toLowerCase() === "jpeg" ? "jpg" : ext.toLowerCase();
  for (const [t, v] of Object.entries(MEDIA_TYPES)) if (v.ext === e) return t;
  return null;
}

/** true for a type a server writer may store in the PUBLIC bucket: a taken media type or one of the app's own (r2.ts) */
export const isStorableType = (type: unknown): boolean => {
  const t = bareType(type);
  return !!MEDIA_TYPES[t] || APP_TYPES.has(t);
};

// ── the words ──
const TAKES: Record<MediaFamily, string> = { image: "a PNG, JPEG or WebP", video: "an MP4, MOV or WebM", audio: "an MP3, WAV or M4A" };
const TAKES_NAMED: Record<MediaFamily, string> = {
  image: "a picture (PNG, JPEG or WebP)",
  video: "a video (MP4, MOV or WebM)",
  audio: "a sound (MP3, WAV or M4A)",
};
const NAMES: Record<string, string> = {
  "svg+xml": "SVG", html: "HTML", "xhtml+xml": "XHTML", xml: "XML", javascript: "JavaScript", ecmascript: "JavaScript",
  css: "CSS", pdf: "PDF", plain: "Text", bmp: "BMP", "x-ms-bmp": "BMP", tiff: "TIFF", "x-icon": "ICO",
  "vnd.microsoft.icon": "ICO", "x-msvideo": "AVI", "x-matroska": "MKV", "x-flv": "FLV", "x-ms-wmv": "WMV", "3gpp": "3GP",
  zip: "ZIP", json: "JSON",
};
const FULL_NAMES: Record<string, string> = { "audio/mpeg": "MP3", "audio/mp3": "MP3", "audio/mp4": "M4A", "audio/x-m4a": "M4A" };
/** "image/svg+xml" → "SVG"; an unknown subtype → its upper-cased name when short and plain, else null */
function typeName(t: string): string | null {
  if (FULL_NAMES[t]) return FULL_NAMES[t];
  const sub = t.split("/")[1] ?? "";
  if (NAMES[sub]) return NAMES[sub];
  if (sub.endsWith("+xml")) return "XML";
  const plain = sub.replace(/^(x-|vnd\.)/, "");
  return /^[a-z0-9]{2,6}$/.test(plain) ? plain.toUpperCase() : null;
}
const or = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`);

/** null when `type` is a taken media type of `families`, else the refusal in plain words:
 *  "SVG files are not taken — upload a PNG, JPEG or WebP." (a type of the slot's own family names that family's formats;
 *  anything else names every family the slot takes). */
export function mediaTypeRefusal(type: unknown, families: readonly MediaFamily[] = MEDIA_FAMILIES): string | null {
  if (mediaType(type, families)) return null;
  const t = bareType(type);
  const fam = (["image", "video", "audio"] as const).find((f) => t.startsWith(`${f}/`));
  const upload = fam && families.includes(fam) ? TAKES[fam] : or(families.map((f) => TAKES_NAMED[f]));
  if (!t || t === "application/octet-stream" || t === "binary/octet-stream") return `The file's type is unknown — upload ${upload}.`;
  const name = typeName(t);
  return `${name ? `${name} files are` : `This file type (${t}) is`} not taken — upload ${upload}.`;
}
