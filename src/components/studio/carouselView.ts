// The Studio's photo words and the photo's lines — what the old Studio modes still share (the Image mode, its photo
// picker, the door, photoShare). Pure: no React, no network.
// CB1 (2026-12-01): the one-photo Carousel page (CR1: CarouselMode / useCarousel / carousel.css) was removed — the owner
// chose Drop it, 12-01 15:15Z, when the Carousel became an engine of the Image Studio (lib/studio/carouselEngine.ts). Its
// plan, price, run, stage, strip, zip and session models went with it; CAROUSEL_COPY keeps its words whole for now (the
// picker, the door and the Image mode read some of them). lib/carousel/** (the builtin:carousel workflow, the MCP's
// generate_carousel, History) is untouched.

import { runShortId } from "@/lib/displayIds";
import type { PhotoSource } from "@/components/studio/studioView";

// ── the words ────────────────────────────────────────────────────────────────────────────────────────────────────────
export const CAROUSEL_COPY = {
  // the page (CR1)
  title: "Carousel",
  imageStudio: "Image Studio",
  // the three steps (CR1c: the Studio's A4 layout — SL1)
  stepCharacter: "Character",
  engine: "Engine",
  engineTip: "Every slide is made by Nano Banana 2; Gemini 3.8 Flash reads the photo and writes the poses",
  // the photo
  photo: "Photo",
  photoEmpty: "Drop a photo here",
  photoEmptyLine: "or tap to choose a file",
  upload: "Upload",
  library: "Library",
  dropUse: "Drop to use this photo",
  dropInstead: "Drop to use this photo instead",
  pickPhoto: "Pick a photo",
  /** the door's Continue row */
  noPhoto: "No photo yet",
  rides: "The original rides with the set as its first picture.",
  /** not drawn: the photo on its way in (a Trending post is copied onto our storage first) */
  bringing: "Bringing the photo in…",
  /** not drawn */
  photoFailed: (why: string) => `The photo could not be brought in: ${why.replace(/[.\s]+$/, "")}.`,
  /** not drawn: a Trending post whose first picture is a video */
  firstIsVideo: "This post starts with a video — pick one of its photos with Change.",
  metaHistory: (run: string | null) => `From History${run ? ` · run ${run}` : ""}`,
  metaTrending: (n: number | null) => `From Trending${n ? ` · photo ${n}` : ""}`,
  /** not drawn */
  metaLibrary: "From the Library",
  /** not drawn */
  metaUpload: "Uploaded",
  /** not drawn: a History picture whose character we do not know */
  aPicture: "A picture",
  // the mode row's source line
  fromHistory: (run: string | null, forName: string | null) => `From History${run ? ` · run ${run}` : ""}${forName ? ` · for ${forName}` : ""}`,
  fromTrending: (handle: string, forName: string | null) => `From Trending${handle ? ` · ${handle}` : ""}${forName ? ` · for ${forName}` : ""}`,
  /** not drawn */
  fromLibrary: (forName: string | null) => `From the Library${forName ? ` · for ${forName}` : ""}`,
  /** not drawn */
  fromUpload: (forName: string | null) => `Uploaded${forName ? ` · for ${forName}` : ""}`,
  // the face
  face: "Face",
  faceLine: "sent only when her face shows in the photo",
  /** not drawn */
  noFace: "She has no face picture yet — add one on Characters.",
  starTip: (name: string, star: boolean) => `${name}${star ? " · ★ her default" : ""}`,
  /** not drawn: how a set is made */
  how: "Gemini 3.8 Flash reads the photo once and writes one pose per slide. Nano Banana 2 makes each slide: her, a few seconds before or after the photo, same place, same light.",
  /** the foot: the count and the model (the full breakdown is its tooltip) */
  footLine: (n: number) => `${n === 1 ? "1 slide" : `${n} slides`} · Nano Banana 2`,
  // the plan
  plan: "Slides",
  poseGroup: "Her pose",
  poseTip: "The camera and her place stay; she moves",
  sceneGroup: "The scene",
  sceneTip: "The same shoot and place; the camera and her spot in it move",
  count: (n: number) => (n === 1 ? "1 slide" : `${n} slides`),
  reset: "Default · 4 × 2",
  fewer: "One fewer",
  more: "One more",
  // the poses
  posesWait: "Written when you run: Gemini 3.8 Flash reads the photo and writes one line per slide (≈ $0.004, on your key). They show here, next to their slide.",
  /** not drawn: the read still going */
  posesReading: "Gemini 3.8 Flash is reading the photo…",
  posesSubRead: (run: string) => `Gemini 3.8 Flash · read · run ${run}`,
  posesSubDone: (n: number) => `${n} lines · Gemini 3.8 Flash`,
  declinedPose: " — declined, retry to try again",
  /** not drawn: a slide that failed for another reason */
  failedPose: " — not made, retry to try again",
  // the price and Run
  breakdown: (n: number, rate: string) => `${n} ${n === 1 ? "slide" : "slides"} × ${rate} · Nano Banana 2 · on your key`,
  /** the slide's price quoted on the user's key */
  quotedBreakdown: (n: number, rate: string) => `${n} ${n === 1 ? "slide" : "slides"} × ${rate} · Nano Banana 2 · quoted on your key`,
  quotedRunTip: (n: number, rate: string) => `Run · ⌘⏎ — ${n} × ${rate} quoted on your key, plus the read ≈ $0.004 (Gemini 3.8 Flash, on your key)`,
  pickPhotoPrice: "Pick a photo to see the price.",
  /** not drawn: every tile off */
  noStyle: "Pick at least one style.",
  run: "Run",
  runAgain: "Run again",
  making: (k: number, n: number) => `Making ${k} of ${n}`,
  runTip: (n: number, rate: string) => `Run · ⌘⏎ — ${n} × ${rate} on your key, plus the read ≈ $0.004 (Gemini 3.8 Flash, on your key)`,
  // the stage
  stage: "Output",
  outputIdle: "No set yet",
  pose: "Pose",
  sets: "Your sets",
  theSet: "The set",
  landSub: (n: number) => `${n} ${n === 1 ? "slide lands" : "slides land"} next to the original`,
  landSubPhone: (n: number) => `${n} ${n === 1 ? "slide lands" : "slides land"} here`,
  runningSub: (run: string, made: number, n: number) => `run ${run} · Nano Banana 2 · ${made} of ${n}`,
  runningSubPhone: (made: number, n: number) => `Nano Banana 2 · ${made} of ${n}`,
  doneSub: (name: string, run: string, ok: number, n: number, usd: string) => `${name ? `${name} · ` : ""}run ${run} · ${ok} of ${n} slides · ${usd}`,
  doneSubPhone: (run: string, ok: number, n: number, usd: string) => `run ${run} · ${ok === n ? `${n} slides` : `${ok} of ${n} slides`} · ${usd}`,
  /** not drawn: a run that stopped before any slide (the read failed, say) */
  failedSub: (run: string) => `run ${run} · Nano Banana 2`,
  notMade: "Not made",
  /** the photo's entry in the strip, its corner label when big and the header's position */
  photoEntry: "Photo",
  /** the header's position — "3 / 8" */
  position: (k: number, n: number) => `${k} / ${n}`,
  /** the big slide's own actions (the set's stay as they were) */
  open: "Open",
  openTip: "Open it full size",
  download: "Download",
  downloadTip: "Download this picture, the original file",
  prev: "Previous",
  next: "Next",
  strip: "The photo and the slides",
  hintFilled: "Change the plan and the slots and the price follow.",
  hintRunning: "You can leave the page: the set lands in Feed and History too.",
  hintRunningPhone: "You can leave: the set lands in Feed and History too.",
  declined: "Declined by Nano Banana 2",
  /** not drawn: a slide that failed for another reason */
  failed: "Not made by Nano Banana 2",
  retry: "Retry · $0.028",
  retryTip: (label: string) => `Makes ${label} alone again: one Nano Banana 2 run with the same prompt and pictures · $0.028 on your key`,
  downloadAll: "Download all",
  openHistory: "Open in History",
  reuse: "Reuse",
  reuseTip: "Put this run's inputs back on the page",
  dropTitle: "Drop a photo here",
  dropLine: "One photo becomes a set of her, seconds before and after it.",
  sources: ["Upload", "Library", "History", "Trending"] as const,
  // the photo picker (the clip picker's)
  pickerTitle: "Photo",
  pickerSub: "newest first",
  pickerFoot: "The original rides with the set as its first picture. Nothing is spent until you press Run.",
  useThis: "Use this photo",
  /** not drawn */
  pickerEmpty: { Upload: "Drop a photo here, or choose one.", Library: "Your Library opens in its own window: pick a picture there.", History: "No pictures in History yet.", Trending: "No carousel posts in Trending right now." } as Record<string, string>,
  libraryOpen: "Open the Library",
  // refused (the carousel's model)
  model: "Nano Banana 2",
} as const;

// ── the photo ────────────────────────────────────────────────────────────────────────────────────────────────────────
export type StudioPhoto = {
  /** on our storage (the original — never re-encoded) */
  url: string;
  source: PhotoSource;
  /** the hand-off's id (a History row "<id>#<n>", a Trending post "<id>#<n>", a Library item) — null for an upload */
  id: string | null;
  /** its name (History: her name; Trending: the handle; Library: the item's; Upload: the file's) */
  title: string;
  /** History: the run the picture came from */
  runId?: string | null;
  /** Trending: the post's handle and which of its pictures */
  handle?: string | null;
  n?: number | null;
  /** the character the picture is of (History), when known */
  characterId?: string | null;
};
export function photoLinesOf(p: StudioPhoto): { title: string; meta: string } {
  const meta =
    p.source === "history" ? CAROUSEL_COPY.metaHistory(p.runId ? runShortId(p.runId) : null)
    : p.source === "trending" ? CAROUSEL_COPY.metaTrending(p.n ?? null)
    : p.source === "library" ? CAROUSEL_COPY.metaLibrary
    : CAROUSEL_COPY.metaUpload;
  return { title: p.title || CAROUSEL_COPY.aPicture, meta };
}
/** the mode row's source line: `From History · run 3c90 · for Elena/Valentine` */
export function carouselSourceLineOf(p: StudioPhoto | null, forName: string | null): string {
  if (!p) return "";
  if (p.source === "history") return CAROUSEL_COPY.fromHistory(p.runId ? runShortId(p.runId) : null, forName);
  if (p.source === "trending") return CAROUSEL_COPY.fromTrending(p.handle ? (p.handle.startsWith("@") ? p.handle : `@${p.handle}`) : "", forName);
  if (p.source === "library") return CAROUSEL_COPY.fromLibrary(forName);
  return CAROUSEL_COPY.fromUpload(forName);
}
/** "<id>#<n>" → the id and the 1-based picture (absent / bad = 1) */
export function splitPick(id: string): { id: string; n: number } {
  const at = id.lastIndexOf("#");
  if (at <= 0) return { id, n: 1 };
  const n = Number(id.slice(at + 1));
  return { id: id.slice(0, at), n: Number.isInteger(n) && n >= 1 && n <= 50 ? n : 1 };
}
/** a Trending copy's file name ("lena.moves-2" / "lena.moves") → the handle */
export const handleOfCopyName = (name: string): string => `@${name.replace(/^@/, "").replace(/-\d+$/, "")}`;
