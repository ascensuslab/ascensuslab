// Shared media constants (moved out of CardMedia.tsx — three of its four
// importers only ever wanted these, ADDENDUM-12 scout note).

/** a result URL that is a video, not an image */
export const VIDEO_URL_RE = /\.(mp4|webm)(\?|$)/i;

/** drag payload type for generation tiles (tile → compose/faceswap/video/bulk) */
export const GEN_DRAG_TYPE = "application/x-realstagram-gen";
