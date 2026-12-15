// TU3 (2026-12-15 — Bartolic: "all tutorials should have a page", "make me a checkmark on what videos i need to make";
// TU3b the same day: "it should be just flexible how many videos I want to have"). The Tutorials page's list and the
// link rules. Pure — shared by the page (components/tutorials/TutorialsPage.tsx), the store (videosStore.ts) and the
// golden (scripts/tutorials-golden.mts).
// - TUTORIAL_SECTIONS = the page's parts, in order: the app's pages, the Image Studio, the Video Studio, Later (shown,
//   never counted: the Claude connector waits for a proper connector).
// - TUTORIAL_PLAN = the videos he listed (12-15 03:47Z), the page's list until an owner first changes it; from then the
//   list is the owners' own (videosStore.ts): any number of tutorials per section, each a title, one line and a video.
// - A tutorial's video is ONE link: a Loom or YouTube page, or a video file on our own storage (an owner can upload one
//   from the page). embedOf turns it into what the page plays; anything else is refused.
// - recordedOf = the title row's "N of M recorded" (the checklist: a tutorial with a video is ticked; Later not counted).

export type TutorialSectionKey = "app" | "image" | "video" | "later";
export const TUTORIAL_SECTIONS: readonly { key: TutorialSectionKey; label: string }[] = [
  { key: "app", label: "The app" },
  { key: "image", label: "Image Studio" },
  { key: "video", label: "Video Studio" },
  { key: "later", label: "Later" },
];
export const isSectionKey = (v: unknown): v is TutorialSectionKey => TUTORIAL_SECTIONS.some((s) => s.key === v);

/** one tutorial as the page shows it. `id` = its row (a uuid) once the owners' list exists, else its plan key. */
export type Tutorial = { id: string; section: TutorialSectionKey; title: string; sub: string; url: string | null; order: number };

const plan = (id: string, section: TutorialSectionKey, order: number, title: string, sub: string): Tutorial => ({ id, section, title, sub, url: null, order });
/** the videos he listed (12-15), in his order */
export const TUTORIAL_PLAN: readonly Tutorial[] = [
  plan("trending", "app", 10, "Trending Hub", "Finding reels and posts, the filters, bringing them to the Studio"),
  plan("studio", "app", 20, "Studio", "Sessions, the bar, Output and Save"),
  plan("media", "app", 30, "Media", "Characters · Saved · Library · History · All generations · Trash"),
  plan("playground", "app", 40, "Playground", "Every model, raw, with all its settings"),
  plan("pose-control", "image", 10, "Pose control", "Custom engine"),
  plan("describe-generate", "image", 20, "Describe & generate", "Custom engine"),
  plan("picture-models", "image", 30, "Picture models", "The standalone picture models, together in one video"),
  plan("motion-control", "video", 10, "Motion control", "Custom engine"),
  plan("video-models", "video", 20, "Video models", "The standalone video models, together in one video"),
  plan("claude-connector", "later", 10, "Claude connector", "A full tutorial once the new connector is built"),
];
export const isPlanKey = (v: unknown): boolean => TUTORIAL_PLAN.some((t) => t.id === v);

/** the list in sections, each in its order (a section with nothing in it stays, so an owner can add to it) */
export function sectionsOf(list: readonly Tutorial[]): { key: TutorialSectionKey; label: string; items: Tutorial[] }[] {
  return TUTORIAL_SECTIONS.map((s) => ({
    ...s,
    items: list.filter((t) => t.section === s.key).sort((a, b) => a.order - b.order || a.title.localeCompare(b.title)),
  }));
}

/** the title row's count: every tutorial outside Later, and how many have a video */
export function recordedOf(list: readonly Tutorial[]): { done: number; total: number } {
  const open = list.filter((t) => t.section !== "later");
  return { done: open.filter((t) => !!t.url).length, total: open.length };
}

/** the next order at the end of a section */
export const nextOrderIn = (list: readonly Tutorial[], section: TutorialSectionKey): number =>
  list.filter((t) => t.section === section).reduce((m, t) => Math.max(m, t.order), 0) + 10;

export const TUTORIAL_LIMITS = { title: 80, sub: 160, items: 60 } as const;

/** what an owner sends for one tutorial, checked: the words trimmed, the section known, the link playable (or none) */
export function checkTutorialInput(
  input: { title?: unknown; sub?: unknown; section?: unknown; url?: unknown },
  storage: string,
): { ok: true; title: string; sub: string; section: TutorialSectionKey; url: string | null } | { ok: false; error: string } {
  const title = typeof input.title === "string" ? input.title.trim().replace(/\s+/g, " ") : "";
  const sub = typeof input.sub === "string" ? input.sub.trim().replace(/\s+/g, " ") : "";
  const url = typeof input.url === "string" && input.url.trim() ? input.url.trim() : null;
  if (!title) return { ok: false, error: TUTORIALS_COPY.needTitle };
  if (title.length > TUTORIAL_LIMITS.title) return { ok: false, error: TUTORIALS_COPY.tooLong("title", TUTORIAL_LIMITS.title) };
  if (sub.length > TUTORIAL_LIMITS.sub) return { ok: false, error: TUTORIALS_COPY.tooLong("line", TUTORIAL_LIMITS.sub) };
  if (!isSectionKey(input.section)) return { ok: false, error: "No such section." };
  if (url !== null && !embedOf(url, storage)) return { ok: false, error: TUTORIALS_COPY.badLink };
  return { ok: true, title, sub, section: input.section, url };
}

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

/** a link → the player, or null. `storage` = our storage's origin (storageBase, handed to the page): a video file
 *  there plays in a <video>; Loom's share / embed pages and YouTube's watch / short / embed / youtu.be pages play in
 *  their own embed player (YouTube's without cookies). */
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

export const TUTORIALS_COPY = {
  title: "Tutorials",
  count: (done: number, total: number) => `${done} of ${total} recorded`,
  toRecord: "To record",
  recorded: "Recorded",
  later: "Later",
  addVideo: "Add video",
  edit: "Edit",
  addTutorial: "Add tutorial",
  newTitle: "New tutorial",
  editTitle: "Edit tutorial",
  fieldTitle: "Title",
  fieldSub: "One line",
  fieldSubHint: "What it shows (optional)",
  fieldSection: "Section",
  fieldVideo: "Video",
  fieldVideoHint: "Paste a Loom or YouTube link",
  upload: "Upload a video",
  uploading: (pct: number) => `Uploading ${pct}%`,
  uploaded: "Uploaded to our storage",
  uploadFailed: "The upload failed. Try again.",
  clear: "No video",
  cancel: "Cancel",
  save: "Save",
  saving: "Saving",
  remove: "Remove",
  removeAsk: (title: string) => `Remove “${title}” from Tutorials?`,
  removeBody: "Its video file stays where it is.",
  play: (title: string) => `Play ${title}`,
  badLink: "Paste a Loom or YouTube link, or upload a video.",
  needTitle: "Give it a title.",
  tooLong: (what: string, n: number) => `The ${what} is longer than ${n} characters.`,
  notSaved: "Not saved. Try again.",
  readFailed: "The tutorials could not be read. Reload the page.",
  notYet: "Not recorded yet",
} as const;
