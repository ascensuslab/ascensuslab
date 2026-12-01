// An item of the right side, brought to our storage as the bar's place asked (CSW2; lib/studio/source.ts). CLIENT.
// Nothing is spent: a Trending reel or slide is copied over (lib/trending/bringOver.ts: /api/studio/clip, /api/video/trim,
// /api/trending/copy), a reel's cover frame is the frame route's (/api/blueprints/frame, at 0 s — the tag reads
// "Frame 0:00.00"), a carousel gives its slide ("Slide 1 of 7").

import { frameTag, type BarItem, type Landing } from "@/lib/studio/source";
import type { StudioPic } from "@/lib/studio/play";
import { bringTrending } from "@/lib/trending/bringOver";
import { rememberReel } from "../tools/frameSource";

/** the reel's cover frame, as a picture */
async function coverFrame(video: StudioPic): Promise<StudioPic> {
  const res = await fetch("/api/blueprints/frame", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: video.url, at: 0 }) });
  const b = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
  if (!res.ok || !b?.url) throw new Error(`The frame could not be taken: ${b?.error ?? `HTTP ${res.status}`}`);
  // CSW3: the frame keeps its reel (its tag's "Pick another frame" opens Keyframe on it)
  rememberReel(b.url, video, 0);
  return { url: b.url, kind: "image", label: frameTag(0), from: video.from };
}

export async function landOf(item: BarItem, as: Landing, maxSeconds?: number): Promise<StudioPic> {
  if (item.from === "pic") return as === "picture" && item.pic.kind === "video" ? coverFrame(item.pic) : item.pic;
  const t = item.t;
  // a slide (or a picture post) is a picture either way
  if (t.kind === "image") return bringTrending(t);
  if (as === "as-is") return bringTrending(t, { maxSeconds });
  return coverFrame(await bringTrending(t));
}
