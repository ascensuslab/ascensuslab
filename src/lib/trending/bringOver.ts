// A Trending reel or picture brought into the Studio's bar (2026-12-01 — Bartolic: "drag and drop straight up from
// trending"; kept from the rolled-back Create · Studio patch, used by CSW2's sources). The agency's files are on its
// storage, and the models only get ours, so a drop (or + on a tile) copies it over first. Nothing is spent. CLIENT:
//   a reel    → POST /api/studio/clip { reel_id } (the store's shared copy when there is one, as the Add sheet does);
//               longer than `maxSeconds` → POST /api/video/trim (a copy of its first seconds; the reel stays whole)
//   a picture → POST /api/trending/copy { id, media: [slide] } (the original, byte for byte; reused when there)
//   SV2b: a saved picture with its own stored file (`t.file`, on our storage already) → that file as it is, no call (a
//               video one longer than `maxSeconds` → /api/video/trim of it, as a reel)

import { slideTag, type TrendingDrop } from "@/lib/studio/source";
import type { StudioPic } from "@/lib/studio/play";
import { isOwnStorageUrl } from "@/lib/media";

async function post<T>(url: string, body: unknown, what: string): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const b = (await res.json().catch(() => null)) as (T & { error?: unknown }) | null;
  if (!res.ok || !b) throw new Error(`${what}: ${typeof b?.error === "string" ? b.error : `HTTP ${res.status}`}`);
  return b;
}

/** the words a brought-over picture carries (its label and where from) */
export function trendingPicWords(t: Pick<TrendingDrop, "kind" | "slide" | "handle" | "slides">, trimmedTo: number | null = null): { label: string; from: string } {
  const from = t.handle ? `@${t.handle}` : "Trending";
  if (t.kind === "video") return { label: trimmedTo ? `Reel · first ${trimmedTo} s` : "Reel", from };
  return { label: t.slides && t.slides > 1 ? slideTag(t.slide, t.slides) : t.slide > 0 ? `Slide ${t.slide + 1}` : "Picture", from };
}

/** TR1 (2026-12-02): one bring-over per reel / slide and cut length per page load — a second drop of the same one, and
 *  `warmTrending`'s head start (Put N in the bar), reuse the first call's answer; a failure is forgotten (tried again) */
const brought = new Map<string, Promise<StudioPic>>();

/** the reel or picture, now on our storage, as a picture of the page */
export function bringTrending(t: TrendingDrop, opts: { maxSeconds?: number | undefined } = {}): Promise<StudioPic> {
  // SV2b: a pinned file is its own entry (by its address) — never the positional copy's
  const key = t.file ? `file|${t.file.url}|${t.file.kind === "video" ? (opts.maxSeconds ?? "") : ""}` : `${t.kind}|${t.id}|${t.kind === "video" ? (opts.maxSeconds ?? "") : t.slide}`;
  const had = brought.get(key);
  if (had) return had;
  const p = bringOnce(t, opts);
  brought.set(key, p);
  p.catch(() => brought.delete(key));
  return p;
}

/** TR1: bring several over at once, at most `lanes` at a time (their answers wait in bringTrending's memo, so the bar
 *  lands them one after the other without waiting on each copy). Never throws: a failure says so when it lands. */
export async function warmTrending(list: readonly { t: TrendingDrop; maxSeconds?: number | undefined }[], lanes = 4): Promise<void> {
  let next = 0;
  const lane = async () => {
    while (next < list.length) {
      const { t, maxSeconds } = list[next++];
      await bringTrending(t, { maxSeconds }).catch(() => {});
    }
  };
  await Promise.all(Array.from({ length: Math.min(lanes, list.length) }, lane));
}

async function bringOnce(t: TrendingDrop, opts: { maxSeconds?: number | undefined }): Promise<StudioPic> {
  // OG1: the picture says which original it is — a run made from it (or from a frame / a cut of it) counts against it
  const origin = { id: t.id, n: t.kind === "video" ? 0 : t.slide };
  // SV2b: the saved picture's own file — on our storage already (checked: never another host's address)
  if (t.file && isOwnStorageUrl(t.file.url)) {
    const f = t.file;
    // a saved picture's origin is its place in the post (the OG1 count), whatever its kind
    const at = { id: t.id, n: t.slide };
    const max = opts.maxSeconds;
    if (f.kind === "video" && max && (t.seconds ?? 0) > max) {
      const cut = await post<{ url?: string }>("/api/video/trim", { url: f.url, start: 0, seconds: max }, `The reel could not be cut to ${max} s`);
      if (!cut.url) throw new Error(`The reel could not be cut to ${max} s.`);
      return { url: cut.url, kind: "video", ...trendingPicWords(t, max), origin: at };
    }
    const still = f.kind === "video" && isOwnStorageUrl(f.poster) ? { poster: f.poster } : {};
    return { url: f.url, kind: f.kind, ...trendingPicWords(t), origin: at, ...still };
  }
  if (t.kind === "video") {
    const clip = await post<{ url?: string; seconds?: number; poster?: string | null }>("/api/studio/clip", { reel_id: t.id }, "The reel could not be brought over");
    if (!clip.url) throw new Error("The reel could not be brought over.");
    const max = opts.maxSeconds;
    if (max && (clip.seconds ?? 0) > max) {
      const cut = await post<{ url?: string }>("/api/video/trim", { url: clip.url, start: 0, seconds: max }, `The reel could not be cut to ${max} s`);
      if (!cut.url) throw new Error(`The reel could not be cut to ${max} s.`);
      return { url: cut.url, kind: "video", ...trendingPicWords(t, max), origin };
    }
    // VT1: the reel's own still, kept (a store copy's file can have no `<file>.poster.jpg`); a cut has its own (the trim's)
    const still = isOwnStorageUrl(clip.poster) ? { poster: clip.poster } : {};
    return { url: clip.url, kind: "video", ...trendingPicWords(t), origin, ...still };
  }
  const d = await post<{ files?: { url?: string }[] }>("/api/trending/copy", { id: t.id, media: [t.slide] }, "The picture could not be brought over");
  const url = d.files?.[0]?.url;
  if (!url) throw new Error("The picture could not be brought over.");
  return { url, kind: "image", ...trendingPicWords(t), origin };
}
