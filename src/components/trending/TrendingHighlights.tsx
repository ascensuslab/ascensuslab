"use client";

// Trending · Profiles › Highlights (2026-10-03, Adam: "please mirror it") — a followed Instagram profile's
// highlights, the third tab of its view (Reels | Posts | Highlights). Data: useHighlights — GET
// /api/trending/profiles/[handle]/highlights, asked when a profile opens (Adam: no webhook; call it then) and again
// on ↻; the seg counts `total` once it landed. TikTok profiles have none: the page never asks for them.
// One block per highlight (the page's day-group look): the cover, the title, "12 photos · 3 videos · scraped 2 h
// ago", "Download all"; under it the stories in story order (oldest first) as the grid's 9:16 tiles — a video is
// its poster (LazyVideo: plays muted on hover) with the ▶ + length badge, a photo the full JPEG. Every tile has a
// download button bottom-right, always visible (phone too — a real <button> beside the tile's, not inside it), that
// saves that ONE file without opening anything; a click anywhere else opens MediaLightbox (the app's viewer:
// ← →, the strip, sound) over the highlight's stories.
// Downloads never touch the agency's host from the browser (it sends no CORS header to realstagram.ai — it
// reflects only localhost, so a dev browser would hide a prod failure): POST /api/trending/copy { highlight } copies
// the file(s) to our storage (originals byte for byte, HEAD-and-reuse; keyed by scraped_at so a re-scrape never
// reuses an old copy), then the browser fetches OUR copy (?cors= — downloadUrl's recipe) and saves it as
// "{handle}-highlight-{title-slug}-{n}.mp4|.jpg" (n = the story's place, 1-based). "Download all" = ONE zip (the
// Selbar's "Download n" path — Daniel 2026-09-30: no burst of separate downloads; Adam's 0.5 s spacing exists for
// exactly that burst): copies in chunks of CHUNK_FILES ("Copying 8 of 58…"), a chunk that fails is retried file by
// file and a dead file is skipped (said in a toast), then boardApi's zipFiles → "{handle}-highlight-{slug}-{date}.zip"
// with a manifest.json. The copy route answering 409 (re-scraped since the page read it) or 404 (gone) → a toast and
// the highlights reload. The viewer is MediaLightbox driven by props only: `url: null` hides its own ↓ (that one
// would fetch the agency's file), the stage is drawn by renderMedia, the strip by thumb / poster, and our ↓ is
// topExtra (desktop), the rail's Download button (phone: the rail is the column under the video) and `D`.

import { useEffect, useState } from "react";
import GridTile from "@/components/ui/GridTile";
import MediaLightbox, { type LightboxItem } from "@/components/ui/MediaLightbox";
import { Group } from "@/components/ui/Group";
import { KV } from "@/components/ui/unified";
import { toast } from "@/components/ui/feedback";
import { zipFiles } from "@/components/board/boardApi";
import { fmtClock, relTime } from "@/lib/trending/format";
import type { TrendingCopiedItemFile, TrendingHighlight, TrendingHighlightMedia, TrendingMedia, TrendingProfileHighlightsAnswer } from "@/lib/trending/types";
import { MediaStill, TILE_ASPECT } from "@/components/trending/TrendingGrid";

/** "Download all": files per copy request (the Selbar's chunk — the bar's progress steps) */
const CHUNK_FILES = 8;

type Loaded = { key: string; data: TrendingProfileHighlightsAnswer | null; error: string | null; at: number | null; done: string };

/** A followed profile's highlights — asked when `target` is set (a profile opened), again on reload(). The answer
 *  of another profile never shows (keyed); a failed reload keeps what was shown and says why. */
export function useHighlights(target: { handle: string; network?: string } | null) {
  const key = target ? `${target.handle}|${target.network ?? ""}` : "";
  const [state, setState] = useState<Loaded | null>(null);
  const [tick, setTick] = useState(0);
  const ask = `${key}#${tick}`;
  useEffect(() => {
    if (!key) return;
    let live = true;
    const [handle, network] = key.split("|");
    fetch(`/api/trending/profiles/${encodeURIComponent(handle)}/highlights${network ? `?network=${encodeURIComponent(network)}` : ""}`, { cache: "no-store" })
      .then(async (res) => {
        const d = (await res.json().catch(() => null)) as (TrendingProfileHighlightsAnswer & { error?: unknown }) | null;
        if (!res.ok || !d || !Array.isArray(d.highlights)) throw new Error(typeof d?.error === "string" ? d.error : `The highlights didn't load (HTTP ${res.status}).`);
        if (live) setState({ key, data: d, error: null, at: Date.now(), done: `${key}#${tick}` });
      })
      .catch((e: unknown) => {
        if (live) setState((s) => ({ key, data: s?.key === key ? s.data : null, error: e instanceof Error ? e.message : String(e), at: s?.key === key ? s.at : null, done: `${key}#${tick}` }));
      });
    return () => {
      live = false;
    };
  }, [key, tick]);
  const cur = state && state.key === key ? state : null;
  return {
    /** null = not loaded yet (or failed — see `error`) */
    data: cur?.data ?? null,
    error: cur?.error ?? null,
    /** the last successful read (ms) */
    at: cur?.at ?? null,
    /** a read of the current target is under way */
    loading: !!key && state?.done !== ask,
    source: cur?.data?.source ?? null,
    reload: () => setTick((t) => t + 1),
  };
}

class CopyFail extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** a highlight's files `which` onto our storage (the copy route re-reads the highlight — no URL leaves the page) */
async function copyFiles(handle: string, network: string | undefined, hl: TrendingHighlight, which: number[]): Promise<TrendingCopiedItemFile[]> {
  const res = await fetch("/api/trending/copy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ highlight: { handle, ...(network ? { network } : {}), id: hl.id, scraped_at: hl.scraped_at }, media: which }),
  });
  const d = (await res.json().catch(() => null)) as { files?: TrendingCopiedItemFile[]; error?: unknown } | null;
  if (!res.ok || !Array.isArray(d?.files) || d.files.length !== which.length) {
    throw new CopyFail(typeof d?.error === "string" ? d.error : `the copy failed (HTTP ${res.status})`, res.status);
  }
  return d.files;
}

/** a title as a file-name slug ("its here ;)" → "its-here"; "Paris ✨" → "paris"); "highlight" when nothing is left */
export const slugOf = (s: string): string =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "") || "highlight";

const extOf = (url: string, m: TrendingHighlightMedia): string =>
  url.split("?")[0].match(/\.([a-z0-9]{2,4})$/i)?.[1]?.toLowerCase() ?? (m.kind === "video" ? "mp4" : "jpg");

/** "{handle}-highlight-{title-slug}-{n}.{ext}" — n = the story's place in the highlight, 1-based */
const fileName = (handle: string, hl: TrendingHighlight, n: number, url: string): string => `${handle}-highlight-${slugOf(hl.title)}-${n + 1}.${extOf(url, hl.media[n])}`;

/** OUR storage's copy → a download named `name` (downloadUrl's recipe: ?cors= forces an edge MISS that carries
 *  CORS); if the browser can't read it, the file opens in a tab instead */
async function saveAs(url: string, name: string) {
  try {
    const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}cors=${Date.now()}`, { cache: "reload", mode: "cors" });
    if (!res.ok) throw new Error(String(res.status));
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
  } catch {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

/** the grid tile's file as the Trending grid draws one (MediaStill: a video's poster first) */
const still = (m: TrendingHighlightMedia): TrendingMedia => ({ kind: m.kind, url: m.url, poster_url: m.poster_url, width: 0, height: 0, duration_seconds: m.duration_seconds, bytes: null, content_type: m.content_type });

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "12 photos · 3 videos" (a zero left out) */
export function countText(media: TrendingHighlightMedia[]): string {
  const videos = media.filter((m) => m.kind === "video").length;
  const photos = media.length - videos;
  return [photos ? plural(photos, "photo") : null, videos ? plural(videos, "video") : null].filter(Boolean).join(" · ");
}

const dayOf = (iso: string | null): string => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");

function DownloadGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10" />
    </svg>
  );
}

export function TrendingHighlights({
  handle,
  network,
  tiktok,
  state,
  now,
}: {
  handle: string;
  /** passed to the copy route as the page asked (the handle's network when known) */
  network?: string;
  /** a TikTok profile: no highlights there, nothing was asked */
  tiktok: boolean;
  state: ReturnType<typeof useHighlights>;
  now: number;
}) {
  const [open, setOpen] = useState<string | null>(null);
  /** what is being downloaded: `${id}#${n}` → "", or a highlight id → its progress line */
  const [busy, setBusy] = useState<Record<string, string>>({});
  const hls = state.data?.highlights ?? null;
  const setB = (k: string, v: string | null) =>
    setBusy((b) => {
      const n = { ...b };
      if (v === null) delete n[k];
      else n[k] = v;
      return n;
    });

  /** a failed copy: said in a toast; re-scraped (409) or gone (404) → the highlights reload */
  function failed(e: unknown, title: string) {
    const f = e instanceof CopyFail ? e : null;
    toast({ title, detail: e instanceof Error ? e.message : String(e) });
    if (f && (f.status === 409 || f.status === 404)) state.reload();
  }

  async function downloadOne(hl: TrendingHighlight, n: number) {
    const k = `${hl.id}#${n}`;
    if (busy[k] !== undefined) return;
    setB(k, "");
    try {
      const [f] = await copyFiles(handle, network, hl, [n]);
      await saveAs(f.url, fileName(handle, hl, n, f.url));
    } catch (e) {
      failed(e, "Nothing was downloaded");
    } finally {
      setB(k, null);
    }
  }

  async function downloadAll(hl: TrendingHighlight) {
    if (busy[hl.id] !== undefined) return;
    const total = hl.media.length;
    const got: { n: number; f: TrendingCopiedItemFile }[] = [];
    let dead = 0;
    setB(hl.id, `Copying 0 of ${total}…`);
    try {
      for (let i = 0; i < total; i += CHUNK_FILES) {
        const chunk = hl.media.slice(i, i + CHUNK_FILES).map((_, k) => i + k);
        try {
          const files = await copyFiles(handle, network, hl, chunk);
          files.forEach((f, k) => got.push({ n: chunk[k], f }));
        } catch (e) {
          // re-scraped / gone / signed out: stop; anything else (a dead file fails its whole chunk): file by file
          if (e instanceof CopyFail && [401, 404, 409].includes(e.status)) throw e;
          for (const n of chunk) {
            try {
              const [f] = await copyFiles(handle, network, hl, [n]);
              got.push({ n, f });
            } catch (e2) {
              if (e2 instanceof CopyFail && [401, 404, 409].includes(e2.status)) throw e2;
              dead++;
            }
          }
        }
        setB(hl.id, `Copying ${got.length + dead} of ${total}…`);
      }
      if (got.length === 0) throw new Error("none of its files could be fetched from the agency");
      setB(hl.id, "Zipping…");
      const list = got.map(({ n, f }) => ({ url: f.url, name: fileName(handle, hl, n, f.url) }));
      const manifest = {
        profile: `@${handle}`,
        highlight: { id: hl.id, title: hl.title, original_url: hl.original_url || null, scraped_at: hl.scraped_at || null, scraped_by: hl.scraped_by || null },
        files: got.map(({ n }, k) => ({ file: list[k].name, story: n + 1, kind: hl.media[n].kind, taken_at: hl.media[n].taken_at, duration_seconds: hl.media[n].duration_seconds })),
      };
      const { skipped } = await zipFiles(list, `${handle}-highlight-${slugOf(hl.title)}`, manifest);
      const miss = dead + skipped;
      if (miss) toast({ title: `${miss} of ${total} files couldn't be fetched`, detail: "skipped — the rest are in the zip" });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/exceed|1\.2 ?GB/i.test(msg)) toast({ title: "Too big for one zip", detail: msg });
      else failed(e, "Nothing was downloaded");
    } finally {
      setB(hl.id, null);
    }
  }

  if (tiktok) {
    return (
      <div className="st-hempty">
        <b>Highlights are Instagram only.</b>
        <span>TikTok profiles have none — their reels are in the Reels tab.</span>
      </div>
    );
  }
  const errLine = state.error && (
    <div className="st-tr-err" role="alert">
      <span>{state.error}</span>
      <button type="button" className="st-link" onClick={state.reload}>
        Retry
      </button>
    </div>
  );
  if (hls === null) {
    return (
      <>
        {errLine}
        {!state.error && (
          <div className="st-hempty">
            <b>Loading…</b>
          </div>
        )}
      </>
    );
  }
  if (hls.length === 0) {
    return (
      <>
        {errLine}
        <div className="st-hempty">
          <b>No highlights from @{handle} yet.</b>
          <span>the agency scrapes them on its side — they show here once it has</span>
        </div>
      </>
    );
  }

  // the viewer: the open highlight's stories (ids "<highlight id>#<n>")
  const openHl = open ? (hls.find((h) => open.startsWith(`${h.id}#`)) ?? null) : null;
  const nOf = (id: string) => Number(id.slice(id.lastIndexOf("#") + 1));
  const lbItems: LightboxItem[] = openHl
    ? openHl.media.map((m, n) => ({ id: `${openHl.id}#${n}`, url: null, video: m.kind === "video", thumb: m.kind === "video" ? (m.poster_url ?? m.url) : m.url, poster: m.poster_url }))
    : [];
  const dlButton = (hl: TrendingHighlight, n: number, cls: string, label?: string) => {
    const on = busy[`${hl.id}#${n}`] !== undefined;
    return (
      <button
        type="button"
        className={cls}
        disabled={on}
        aria-busy={on}
        aria-label={`Download story ${n + 1}`}
        title={`download this ${hl.media[n].kind === "video" ? "video" : "photo"} (copied to your storage first — original, untouched)`}
        onClick={(e) => {
          e.stopPropagation();
          void downloadOne(hl, n);
        }}
      >
        {on ? <i className="st-tr-hlspin" aria-hidden="true" /> : <DownloadGlyph />}
        {label}
      </button>
    );
  };

  return (
    <>
      {errLine}
      {hls.map((hl) => {
        const progress = busy[hl.id];
        return (
          <section key={hl.id} className="st-day st-tr-hl" data-highlight-id={hl.id}>
            <div className="st-tr-hlh">
              <span className="cov">
                {hl.cover_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={hl.cover_url} alt="" loading="lazy" />
                ) : (
                  <i>{(hl.title || "H").slice(0, 1).toUpperCase()}</i>
                )}
              </span>
              <span className="tx">
                <b title={hl.title}>{hl.title || "Highlight"}</b>
                <span className="mt" title={hl.scraped_at ? `scraped ${new Date(hl.scraped_at).toLocaleString()}${hl.scraped_by ? ` by ${hl.scraped_by}` : ""}` : undefined}>
                  {countText(hl.media)}
                  {hl.scraped_at && ` · scraped ${relTime(hl.scraped_at, Math.max(now, Date.parse(hl.scraped_at)))}`}
                </span>
              </span>
              <button
                type="button"
                className="st-btn st-tr-hlall"
                disabled={progress !== undefined}
                title={`one zip of ${plural(hl.media.length, "file")} (copied to your storage first — originals, untouched)`}
                onClick={() => void downloadAll(hl)}
              >
                {progress ?? "Download all"}
              </button>
            </div>
            <div className="st-tr-grid">
              {hl.media.map((m, n) => (
                <div key={n} className="st-tr-cell st-tr-hlcell" data-n={n} data-kind={m.kind}>
                  <GridTile
                    aspect={TILE_ASPECT}
                    current={open === `${hl.id}#${n}`}
                    meta={
                      <>
                        <span className="h">
                          {n + 1} / {hl.media.length}
                        </span>
                        <span className="w">{dayOf(m.taken_at)}</span>
                      </>
                    }
                    title={`${hl.title || "highlight"} · story ${n + 1} of ${hl.media.length} · ${m.kind === "video" ? "video" : "photo"}`}
                    onOpen={() => setOpen(`${hl.id}#${n}`)}
                    renderMedia={() => <MediaStill m={still(m)} />}
                  >
                    {m.kind === "video" && <span className="st-badge num st-tr-len">▶{m.duration_seconds ? ` ${fmtClock(m.duration_seconds)}` : ""}</span>}
                  </GridTile>
                  {dlButton(hl, n, "st-tr-hldl")}
                </div>
              ))}
            </div>
          </section>
        );
      })}
      <MediaLightbox
        items={lbItems}
        openId={openHl ? open : null}
        onOpen={setOpen}
        topLeft={() => `@${handle}`}
        kindLabel={(it) => (it.video ? "video" : "photo")}
        topContext={openHl?.title || "highlight"}
        keysLine="← → · d · i · esc"
        renderMedia={(it) => {
          const m = openHl?.media[nOf(it.id)];
          if (!m) return null;
          return m.kind === "video" ? (
            <video key={m.url} className="rs-lb-media vid" src={m.url} poster={m.poster_url ?? undefined} controls loop playsInline autoPlay />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={m.url} className="rs-lb-media" src={m.url} alt="" />
          );
        }}
        topExtra={(it) => (openHl ? dlButton(openHl, nOf(it.id), "dl") : null)}
        extraKeys={(e, it) => {
          if (!openHl || e.metaKey || e.ctrlKey || e.altKey || (e.key !== "d" && e.key !== "D")) return false;
          e.preventDefault();
          void downloadOne(openHl, nOf(it.id));
          return true;
        }}
        renderRail={(it) => {
          if (!openHl) return null;
          const n = nOf(it.id);
          const m = openHl.media[n];
          if (!m) return null;
          return (
            <div className="st-tr-hlrail">
              <Group title={openHl.title || "Highlight"}>
                <KV k="story" v={`${n + 1} of ${openHl.media.length}`} />
                <KV k="kind" v={m.kind === "video" ? `video${m.duration_seconds ? ` · ${fmtClock(m.duration_seconds)}` : ""}` : "photo"} />
                <KV k="posted" v={dayOf(m.taken_at)} />
                <KV k="scraped" v={openHl.scraped_at ? `${relTime(openHl.scraped_at, Math.max(now, Date.parse(openHl.scraped_at)))}${openHl.scraped_by ? ` · ${openHl.scraped_by}` : ""}` : "—"} />
              </Group>
              {dlButton(openHl, n, "st-btn primary st-tr-hlraildl", "Download")}
              {openHl.original_url && (
                <a className="st-link" href={openHl.original_url} target="_blank" rel="noreferrer noopener">
                  Open on Instagram ↗
                </a>
              )}
            </div>
          );
        }}
      />
    </>
  );
}
