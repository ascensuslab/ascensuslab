// One adapter per platform (the medley POC's reusable idea): classify a
// pasted profile URL, build the actor's bespoke input, normalize its raw
// dataset items into MediaPost[]. Adding/swapping a platform = one entry.
//
// Actor input schemas verified against the live Apify openapi endpoints
// (Aug 2026); output parsing is defensive — field spellings vary between
// actor builds, and anything without downloadable media is skipped.

export type Platform = "instagram" | "tiktok" | "x";

export type MediaFile = {
  url: string; // transient CDN url — must be fetched to R2 promptly
  type: "image" | "video";
  posterUrl?: string; // video cover/thumbnail (transient too — drain copies it)
  width?: number;
  height?: number;
};

export type MediaPost = {
  postId: string;
  postUrl?: string;
  caption?: string;
  postedAt?: string; // ISO
  media: MediaFile[];
};

export type Adapter = {
  platform: Platform;
  actorId: string;
  buildInput(handle: string, limit: number): Record<string, unknown>;
  parseItems(raw: Record<string, unknown>[]): MediaPost[];
  /** Profile picture URL from the dataset (transient CDN — ingest copies it to R2). */
  avatarOf(raw: Record<string, unknown>[], handle: string): string | undefined;
  /**
   * Additional actor runs a sync starts alongside the primary one (Instagram:
   * reels live in a separate actor). Their datasets are concatenated with the
   * primary's before parseItems — so parseItems must accept both shapes.
   */
  extraRuns?(handle: string, limit: number): { actorId: string; input: Record<string, unknown> }[];
};

/* eslint-disable @typescript-eslint/no-explicit-any */
const s = (v: any): string | undefined => (typeof v === "string" && v ? v : undefined);
const n = (v: any): number | undefined => (typeof v === "number" && v > 0 ? v : undefined);
// Identifier: some actor builds emit pk/id as a number — stringify those.
const id = (v: any): string | undefined =>
  typeof v === "number" && Number.isFinite(v) ? String(v) : s(v);

function isoFromUnix(v: any): string | undefined {
  const t = Number(v);
  if (!Number.isFinite(t) || t <= 0) return undefined;
  return new Date(t * (t < 2e10 ? 1000 : 1)).toISOString();
}

// ── Instagram · instagram-scraper/fast-instagram-post-scraper ──
// Output is IG's internal media shape: image_versions2/images, video_versions,
// carousel_media, code (shortcode), taken_at, caption.text.
// Reels come from a SECOND actor (instagram-profile-reels-scraper, via
// extraRuns) whose items are flatter: video_url + image cover + dimensions.
function igMediaOf(m: any): MediaFile | null {
  const reel = s(m?.video_url);
  if (reel) {
    return {
      url: reel,
      type: "video",
      posterUrl: s(m?.image) ?? s(m?.display_url),
      width: n(m?.dimensions?.width),
      height: n(m?.dimensions?.height),
    };
  }
  const vid = m?.video_versions?.[0];
  if (vid?.url) {
    const still =
      s(m?.image) ??
      s(m?.image_versions2?.candidates?.[0]?.url) ??
      s(m?.display_url);
    return { url: vid.url, type: "video", posterUrl: still, width: n(vid.width), height: n(vid.height) };
  }
  const img =
    m?.image_versions2?.candidates?.[0] ??
    (Array.isArray(m?.images) ? m.images[0] : m?.images?.candidates?.[0]);
  if (img?.url) return { url: img.url, type: "image", width: n(img.width), height: n(img.height) };
  if (s(m?.display_url)) return { url: m.display_url, type: "image" };
  return null;
}

const instagram: Adapter = {
  platform: "instagram",
  actorId: "instagram-scraper/fast-instagram-post-scraper",
  buildInput: (handle, limit) => ({
    instagramUsernames: [handle],
    postsPerProfile: Math.max(5, limit), // actor minimum is 5
  }),
  extraRuns: (handle, limit) => [
    {
      actorId: "instagram-scraper/instagram-profile-reels-scraper",
      input: { instagramUsernames: [handle], postsPerProfile: Math.max(5, limit) },
    },
  ],
  parseItems: (raw) => {
    const posts: MediaPost[] = [];
    for (const item of raw as any[]) {
      // pk first — it's the dedupe key in the DB, keep it stable across builds
      // AND across the two actors (a reel cross-posted to the grid shares its
      // pk, so the DB on-conflict drops the duplicate). id() also accepts
      // numeric pks.
      const postId = id(item?.pk) ?? s(item?.shortcode) ?? s(item?.code) ?? id(item?.id);
      if (!postId) continue;
      const media: MediaFile[] = [];
      if (Array.isArray(item?.carousel_media)) {
        for (const m of item.carousel_media) {
          const f = igMediaOf(m);
          if (f) media.push(f);
        }
      } else {
        const f = igMediaOf(item);
        if (f) media.push(f);
      }
      if (!media.length) continue;
      const shortcode = s(item?.shortcode) ?? s(item?.code);
      posts.push({
        postId,
        postUrl:
          s(item?.post_url) ??
          s(item?.url) ??
          (shortcode ? `https://www.instagram.com/p/${shortcode}/` : undefined),
        caption: s(item?.caption?.text) ?? s(item?.caption),
        // taken_at is unix on the posts actor, ISO on the reels actor.
        postedAt: s(item?.date) ?? isoFromUnix(item?.taken_at) ?? s(item?.taken_at) ?? s(item?.timestamp),
        media,
      });
    }
    return posts;
  },
  avatarOf: (raw, handle) => {
    for (const item of raw as any[]) {
      const u = item?.user ?? item?.owner; // reels items carry `owner`
      if (!u) continue;
      if (s(u?.username) && u.username.toLowerCase() !== handle) continue;
      const url = s(u?.hd_profile_pic_url_info?.url) ?? s(u?.profile_pic_url);
      if (url) return url;
    }
    return undefined;
  },
};

// ── TikTok · clockworks/tiktok-scraper ──
// shouldDownloadVideos is MANDATORY (without it mediaUrls is empty — POC §3).
// Downloaded media lands in mediaUrls[] (Apify KV store urls); covers via
// videoMeta.coverUrl.
const tiktok: Adapter = {
  platform: "tiktok",
  actorId: "clockworks/tiktok-scraper",
  buildInput: (handle, limit) => ({
    profiles: [handle],
    resultsPerPage: limit,
    profileSorting: "latest",
    shouldDownloadVideos: true,
    shouldDownloadSlideshowImages: true,
    shouldDownloadCovers: false,
  }),
  parseItems: (raw) => {
    const posts: MediaPost[] = [];
    for (const item of raw as any[]) {
      const postId = s(item?.id);
      if (!postId) continue;
      const media: MediaFile[] = [];
      const urls: any[] = Array.isArray(item?.mediaUrls) ? item.mediaUrls : [];
      const w = n(item?.videoMeta?.width);
      const h = n(item?.videoMeta?.height);
      const cover = s(item?.videoMeta?.coverUrl) ?? s(item?.videoMeta?.originalCoverUrl);
      for (const u of urls) {
        const url = s(u) ?? s(u?.url);
        if (!url) continue;
        const isImage = Boolean(item?.imagePost) || /\.(jpe?g|png|webp)(\?|$)/i.test(url);
        media.push({
          url,
          type: isImage ? "image" : "video",
          posterUrl: isImage ? undefined : cover,
          width: w,
          height: h,
        });
      }
      if (!media.length) continue;
      posts.push({
        postId,
        postUrl: s(item?.webVideoUrl),
        caption: s(item?.text),
        postedAt: s(item?.createTimeISO) ?? isoFromUnix(item?.createTime),
        media,
      });
    }
    return posts;
  },
  avatarOf: (raw, handle) => {
    for (const item of raw as any[]) {
      const a = item?.authorMeta;
      if (!a) continue;
      if (s(a?.name) && a.name.toLowerCase() !== handle) continue;
      const url = s(a?.avatar) ?? s(a?.originalAvatarUrl);
      if (url) return url;
    }
    return undefined;
  },
};

// ── X · apidojo/twitter-profile-scraper ──
// Tweets with media in extendedEntities.media / media: photos use
// media_url_https, videos use the highest-bitrate mp4 variant.
function xMediaOf(m: any): MediaFile | null {
  const type = s(m?.type);
  if (type === "photo") {
    const url = s(m?.media_url_https) ?? s(m?.media_url);
    return url ? { url, type: "image", width: n(m?.sizes?.large?.w), height: n(m?.sizes?.large?.h) } : null;
  }
  if (type === "video" || type === "animated_gif") {
    const variants: any[] = m?.video_info?.variants ?? [];
    const best = variants
      .filter((v) => s(v?.url) && (v?.content_type ?? "").includes("mp4"))
      .sort((a, b) => (b?.bitrate ?? 0) - (a?.bitrate ?? 0))[0];
    // For X videos, media_url_https IS the thumbnail still.
    return best
      ? { url: best.url, type: "video", posterUrl: s(m?.media_url_https) ?? s(m?.media_url) }
      : null;
  }
  return null;
}

const x: Adapter = {
  platform: "x",
  actorId: "apidojo/twitter-profile-scraper",
  buildInput: (handle, limit) => ({
    twitterHandles: [handle],
    maxItems: limit,
    includeNativeRetweets: false,
  }),
  parseItems: (raw) => {
    const posts: MediaPost[] = [];
    for (const item of raw as any[]) {
      const postId = s(item?.id) ?? s(item?.id_str);
      if (!postId) continue;
      const mediaRaw: any[] =
        item?.extendedEntities?.media ?? item?.extended_entities?.media ?? item?.media ?? [];
      const media: MediaFile[] = [];
      for (const m of Array.isArray(mediaRaw) ? mediaRaw : []) {
        const f = xMediaOf(m);
        if (f) media.push(f);
      }
      if (!media.length) continue;
      posts.push({
        postId,
        postUrl: s(item?.url) ?? s(item?.twitterUrl),
        caption: s(item?.text) ?? s(item?.fullText) ?? s(item?.full_text),
        postedAt: s(item?.createdAt) ?? s(item?.created_at),
        media,
      });
    }
    return posts;
  },
  // Best-effort — unverified until the actor leaves demo mode (paid plan).
  avatarOf: (raw, handle) => {
    for (const item of raw as any[]) {
      const a = item?.author ?? item?.user;
      if (!a) continue;
      const nm = s(a?.userName) ?? s(a?.username) ?? s(a?.screen_name);
      if (nm && nm.toLowerCase() !== handle) continue;
      const url =
        s(a?.profilePicture) ?? s(a?.profile_image_url_https) ?? s(a?.profile_image_url) ?? s(a?.avatar);
      if (url) return url;
    }
    return undefined;
  },
};
/* eslint-enable @typescript-eslint/no-explicit-any */

export const ADAPTERS: Record<Platform, Adapter> = { instagram, tiktok, x };

/** Parse a pasted profile URL (or bare @handle+platform hint is NOT supported — URL only). */
export function classifyUrl(input: string): { platform: Platform; handle: string; profileUrl: string } | null {
  const raw = input.trim();
  let u: URL;
  try {
    u = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  const seg = u.pathname.split("/").filter(Boolean);
  if (host === "instagram.com" && seg[0] && !["p", "reel", "reels", "stories", "explore"].includes(seg[0])) {
    const handle = seg[0].replace(/^@/, "").toLowerCase();
    return { platform: "instagram", handle, profileUrl: `https://www.instagram.com/${handle}/` };
  }
  if (host === "tiktok.com" && seg[0]?.startsWith("@") && seg.length === 1) {
    const handle = seg[0].slice(1).toLowerCase();
    return { platform: "tiktok", handle, profileUrl: `https://www.tiktok.com/@${handle}` };
  }
  if ((host === "x.com" || host === "twitter.com") && seg[0] && !["i", "home", "search", "hashtag"].includes(seg[0]) && seg.length === 1) {
    const handle = seg[0].replace(/^@/, "").toLowerCase();
    return { platform: "x", handle, profileUrl: `https://x.com/${handle}` };
  }
  return null;
}
