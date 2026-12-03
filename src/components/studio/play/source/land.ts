// An item of the right side, brought to our storage as the bar's place asked (CSW2; lib/studio/source.ts). CLIENT.
// Nothing is spent: a Trending reel or slide is copied over (lib/trending/bringOver.ts: /api/studio/clip, /api/video/trim,
// /api/trending/copy), a reel's cover frame is the frame route's (/api/blueprints/frame, at 0 s — the tag reads
// "Frame 0:00.00"), a carousel gives its slide ("Slide 1 of 7"). CSW8: a reel where only pictures go is the frame
// picker's (its reel brought over, then the frame picked; useBar.tsx).

import { frameTag, type BarItem, type Landing } from "@/lib/studio/source";
import type { StudioPic } from "@/lib/studio/play";
import { bringTrending } from "@/lib/trending/bringOver";
import { rememberReel } from "../tools/frameSource";

/** the reel's frame at `at` seconds, full size, as a picture (the frame route: free, our server). CSW3: the frame keeps
 *  its reel (its tag's "Pick another frame" opens the frame picker on it again) */
export async function frameAt(video: StudioPic, at: number): Promise<StudioPic> {
  const t = Math.max(0, at);
  const res = await fetch("/api/blueprints/frame", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: video.url, at: t }) });
  const b = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
  if (!res.ok || !b?.url) throw new Error(`The frame could not be taken: ${b?.error ?? `HTTP ${res.status}`}`);
  rememberReel(b.url, video, t);
  return { url: b.url, kind: "image", label: frameTag(t), from: video.from, ...(video.origin ? { origin: video.origin } : {}) };
}
const coverFrame = (video: StudioPic) => frameAt(video, 0);

/** CSW8: the reel itself, on our storage — where only pictures go, the frame picker opens on it */
export const reelOfItem = (item: BarItem): Promise<StudioPic> => (item.from === "pic" ? Promise.resolve(item.pic) : bringTrending(item.t));

export async function landOf(item: BarItem, as: Landing, maxSeconds?: number): Promise<StudioPic> {
  if (item.from === "pic") return as === "picture" && item.pic.kind === "video" ? coverFrame(item.pic) : item.pic;
  const t = item.t;
  // a slide (or a picture post) is a picture either way
  if (t.kind === "image") return bringTrending(t);
  if (as === "as-is") return bringTrending(t, { maxSeconds });
  return coverFrame(await bringTrending(t));
}
