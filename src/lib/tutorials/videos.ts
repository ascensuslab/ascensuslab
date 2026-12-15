// TU3 (2026-12-15 — Bartolic: "all tutorials should have a page", "make me a checkmark on what videos i need to make";
// the design he OK'd: docs/changes/2026-12-15-tutorials-tu3.md). The Tutorials page's slots and the link rules. Pure —
// shared by the page (components/tutorials/TutorialsPage.tsx), the store (videosStore.ts) and the golden.
// - TUTORIAL_SECTIONS = the videos he records, in his order: the app's pages, the Image Studio's engines + its plain
//   models in one video, the Video Studio's Motion control + its plain models in one video; the Claude connector waits
//   ("later": shown, never counted, no link).
// - A slot holds ONE link he pastes: a Loom or YouTube page, or a video file on our own storage. embedOf turns it into
//   what the page plays (Loom / YouTube's embed player, or our file in a <video>); anything else is refused.
// - recordedOf = the title row's "N of 9 recorded" (the checklist: a slot with a link is ticked).

export type TutorialId =
  | "trending" | "studio" | "media" | "playground"
  | "pose-control" | "describe-generate" | "picture-models"
  | "motion-control" | "video-models"
  | "claude-connector";

export type TutorialSlot = { id: TutorialId; title: string; sub: string; later?: true };
export type TutorialSection = { key: string; label: string; slots: TutorialSlot[] };

export const TUTORIAL_SECTIONS: readonly TutorialSection[] = [
  {
    key: "app",
    label: "The app",
    slots: [
      { id: "trending", title: "Trending Hub", sub: "Finding reels and posts, the filters, bringing them to the Studio" },
      { id: "studio", title: "Studio", sub: "Sessions, the bar, Output and Save" },
      { id: "media", title: "Media", sub: "Characters · Saved · Library · History · All generations · Trash" },
      { id: "playground", title: "Playground", sub: "Every model, raw, with all its settings" },
    ],
  },
  {
    key: "image",
    label: "Image Studio",
    slots: [
      { id: "pose-control", title: "Pose control", sub: "Custom engine" },
      { id: "describe-generate", title: "Describe & generate", sub: "Custom engine" },
      { id: "picture-models", title: "Picture models", sub: "The standalone picture models, together in one video" },
    ],
  },
  {
    key: "video",
    label: "Video Studio",
    slots: [
      { id: "motion-control", title: "Motion control", sub: "Custom engine" },
      { id: "video-models", title: "Video models", sub: "The standalone video models, together in one video" },
    ],
  },
  {
    key: "later",
    label: "Later",
    slots: [{ id: "claude-connector", title: "Claude connector", sub: "A full tutorial once the new connector is built", later: true }],
  },
];

const SLOTS = TUTORIAL_SECTIONS.flatMap((s) => s.slots);

/** the slot of an id, or null (an unknown id, or one that takes no link yet: "later") */
export function recordableSlot(id: unknown): TutorialSlot | null {
  const slot = SLOTS.find((s) => s.id === id);
  return slot && !slot.later ? slot : null;
}

/** one slot's video as stored and shown: the link as pasted (cleaned), when, and who set it */
export type TutorialVideo = { url: string; at: string; by: string | null };
export type TutorialVideos = Partial<Record<TutorialId, TutorialVideo>>;

/** what the page plays: an embed player (Loom, YouTube) in an iframe, or our own file in a <video> */
export type TutorialEmbed = { kind: "frame"; src: string; from: "Loom" | "YouTube" } | { kind: "file"; src: string };

const LOOM_ID = /([0-9a-f]{32})$/i;
const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const VIDEO_FILE = /\.(mp4|m4v|mov|webm)$/i;

function parsed(link: string): URL | null {
  try {
    const u = new URL(link.trim());
    return u.protocol === "https:" && !u.username && !u.password ? u : null;
  } catch {
    return null;
  }
}

/** a link → the player, or null. `storage` = our storage's origin (BRAND.storageUrl / storageBase): a video file there
 *  plays in a <video>; Loom's share / embed pages and YouTube's watch / short / embed / youtu.be pages play in their
 *  own embed player (YouTube's without cookies). */
export function embedOf(link: unknown, storage: string): TutorialEmbed | null {
  if (typeof link !== "string" || link.length > 2048) return null;
  const u = parsed(link);
  if (!u) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const segs = u.pathname.split("/").filter(Boolean);
  if (host === "loom.com" && (segs[0] === "share" || segs[0] === "embed") && segs.length === 2) {
    const id = LOOM_ID.exec(segs[1])?.[1]?.toLowerCase();
    return id ? { kind: "frame", src: `https://www.loom.com/embed/${id}`, from: "Loom" } : null;
  }
  let yt: string | null = null;
  if (host === "youtu.be" && segs.length === 1) yt = segs[0];
  else if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
    if (segs.length === 1 && segs[0] === "watch") yt = u.searchParams.get("v");
    else if (segs.length === 2 && ["shorts", "embed", "live"].includes(segs[0])) yt = segs[1];
  }
  if (yt !== null) return YT_ID.test(yt) ? { kind: "frame", src: `https://www.youtube-nocookie.com/embed/${yt}`, from: "YouTube" } : null;
  const own = parsed(storage);
  // the raw link is checked for a climb (URL() would already have folded "%2e%2e" away), as media.ts isOwnStorageUrl
  const raw = link.trim().split(/[?#]/)[0];
  if (own && u.origin === own.origin && VIDEO_FILE.test(u.pathname) && !/%2e|%2f|%5c/i.test(raw) && !raw.includes("..") && !raw.includes("\\")) {
    return { kind: "file", src: `${u.origin}${u.pathname}` };
  }
  return null;
}

/** the player's address when it starts on a press (the page shows its own play button first). Loom's own parameters
 *  (support.atlassian.com/loom, "Make embedded videos autoplay"): autoplay=1, and the top bar (title, owner, share) off;
 *  YouTube's: autoplay=1, related videos from the same channel only. */
export function playingSrc(e: TutorialEmbed): string {
  if (e.kind === "file") return e.src;
  return e.from === "Loom" ? `${e.src}?autoplay=1&hideEmbedTopBar=true` : `${e.src}?autoplay=1&rel=0`;
}

/** the title row's count: the slots that take a link, and how many have one */
export function recordedOf(videos: TutorialVideos): { done: number; total: number } {
  const open = SLOTS.filter((s) => !s.later);
  return { done: open.filter((s) => !!videos[s.id]?.url).length, total: open.length };
}

export const TUTORIALS_COPY = {
  title: "Tutorials",
  count: (done: number, total: number) => `${done} of ${total} recorded`,
  toRecord: "To record",
  recorded: "Recorded",
  later: "Later",
  add: "Add video link",
  change: "Change link",
  field: "Video link",
  fieldHint: "Paste a Loom or YouTube link",
  cancel: "Cancel",
  save: "Save",
  saving: "Saving",
  play: (title: string) => `Play ${title}`,
  badLink: "Paste a Loom or YouTube link, or a video from our storage.",
  readFailed: "The videos could not be read. Reload the page.",
  notYet: "Not recorded yet",
} as const;
