"use client";

// A Carousel try (CB2, 2026-12-01; CB3, 2026-12-02 "less text more visual"): ONE builtin:carousel run read back (its run
// view: the plan step's slides, the `edit` map's items — lib/studio/carouselEngine.ts carouselRunOf), shown as pictures:
//  - the grid (the default): her picture first (a small picture badge, a hairline), then the slides in plan order, 3:4,
//    no words on a tile (each tile's title carries its position and sentence); a slide being made is her picture ghosted
//    on the skeleton; one not made is dimmed with a ×. While the run reads her picture: her picture ghosted, one word and
//    the progress bar.
//  - a tap on a tile → the focus view: that picture big, ‹ › on its sides, Instagram's dots under it, ← → move, Esc (or
//    the grid button in the header) goes back to the grid with that tile ringed. A slide not made says why (the one
//    place words stay). The Next row sends a made slide on.
// The header: Try n · Carousel · her · when (· 3/8 while it runs; the made-with words in its title). The grid: Cancel
// while it runs · Download (her picture + the slides as one zip of the originals: 00-original, slide-01…) · Again; the
// focus view: the grid · Download (that file) · Original.
// CarouselTile: its tile in Your tries (the first made slide; while it is made, her picture at half opacity with the share
// of slides made; the count of slides top left).

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { DownloadButton, Icon } from "@/components/blueprints/bits";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { toast } from "@/components/ui/feedback";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { zipFiles } from "@/lib/zip";
import { CAROUSEL_NAME } from "@/lib/studio/characterSwap";
import { CAROUSEL_SLIDE_MODEL, carouselRunOf, carouselZipFiles, slideWords, type CarouselRunView, type CarouselSlide } from "@/lib/studio/carouselEngine";
import type { RunView } from "@/lib/workflows/types";
import { Media } from "../shared";
import { ToolIcon } from "../toolIcons";

type Obj = Record<string, unknown>;
/** her picture's place in the order (the slides are 0…n-1) */
const PICTURE = -1;
const AR = { "--ar": String(3 / 4) } as CSSProperties;

const P = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const Glyph = {
  grid: (s = 13) => (
    <svg width={s} height={s} viewBox="0 0 24 24" {...P} aria-hidden>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1" />
    </svg>
  ),
  prev: (s = 16) => (
    <svg width={s} height={s} viewBox="0 0 24 24" {...P} strokeWidth={2.2} aria-hidden>
      <path d="M15 6l-6 6 6 6" />
    </svg>
  ),
  next: (s = 16) => (
    <svg width={s} height={s} viewBox="0 0 24 24" {...P} strokeWidth={2.2} aria-hidden>
      <path d="M9 6l6 6-6 6" />
    </svg>
  ),
};

/** a slide tile's words, kept off the tile: "Pro 2 — <sentence>", and why when it is not made */
const titleOf = (s: CarouselSlide, read: CarouselRunView["read"]): string =>
  `${s.tag}${s.sentence ? ` — ${s.sentence}` : ""}${s.state === "made" ? "" : ` · ${slideWords(s, read)}`}`;
const kindOf = (s: CarouselSlide): "done" | "working" | "failed" => (s.state === "made" ? "done" : s.state === "making" || s.state === "waiting" ? "working" : "failed");

/** a grid tile's picture: a preview (the original stays for the big view, the download and the hand-offs) */
function Thumb({ url }: { url: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumbUrl(url, 400)} onError={thumbFallback} alt="" loading="lazy" draggable={false} />;
}

export default function CarouselTry({ no, view, characterName, when, inPictures, onUseAsPicture, onUseInCarousel, onCutout, onMakeVideo, onAgain, onCancel }: {
  no: number;
  view: RunView | undefined;
  characterName: string | null;
  when: string;
  inPictures: (url: string) => boolean;
  onUseAsPicture: (url: string, label: string) => void;
  onUseInCarousel: (url: string, label: string) => void;
  onCutout: (url: string, label: string) => void;
  onMakeVideo: (url: string, label: string) => void;
  /** her picture and the positions back in the bar */
  onAgain: () => void;
  onCancel: () => void;
}) {
  const r = carouselRunOf(view as unknown as Obj | undefined);
  /** the picture in the focus view (PICTURE or a slide's index); null = the grid */
  const [focus, setFocus] = useState<number | null>(null);
  /** the tile last looked at: ringed in the grid */
  const [last, setLast] = useState<number | null>(null);
  const [zipping, setZipping] = useState(false);
  const head = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const order = [...(r.photo ? [PICTURE] : []), ...r.slides.map((s) => s.i)];
  const at = focus !== null && order.includes(focus) ? focus : null;
  const pos = at === null ? -1 : order.indexOf(at);
  const slide = at !== null && at >= 0 ? r.slides[at] : null;
  const bigUrl = at === PICTURE ? r.photo : slide?.state === "made" ? slide.url : null;
  const running = r.status === "running";
  const reading = !!view && running && (r.read === "waiting" || r.read === "reading");
  const wholeFailed = r.status === "failed" && r.made === 0 && (r.read === "failed" || !r.slides.length);
  const label = slide ? `Try ${no} · ${slide.tag}` : `Try ${no}`;
  const made = r.slides.filter((s) => s.state === "made");
  const madeWith = `Made with ${CAROUSEL_SLIDE_MODEL} · 1K · 3:4${characterName ? ` · ${characterName}'s face` : ""}`;

  const show = (i: number) => {
    setFocus(i);
    setLast(i);
  };
  const toGrid = () => setFocus(null);
  const step = (d: -1 | 1) => {
    const to = order[pos + d];
    if (to !== undefined) show(to);
  };

  // the focus view's keys: ← → move, Esc back to the grid (not while typing, not on another part's button, not under a
  // dialog)
  const keys = useRef({ step, toGrid });
  useEffect(() => {
    keys.current = { step, toGrid };
  });
  const focused = at !== null;
  useEffect(() => {
    if (!focused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const ours = (n: HTMLElement) => !!(head.current?.contains(n) || stageRef.current?.contains(n));
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || (el.tagName === "BUTTON" && !ours(el)))) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        keys.current.step(e.key === "ArrowLeft" ? -1 : 1);
      } else if (e.key === "Escape") {
        e.preventDefault();
        keys.current.toGrid();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focused]);
  // back in the grid: the tile last looked at in view, and focused
  useEffect(() => {
    if (focused || last === null) return;
    const el = stageRef.current?.querySelector<HTMLElement>(`.cb-tile[data-at="${last}"]`);
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "nearest" });
  }, [focused, last]);

  const download = async () => {
    const files = carouselZipFiles(r.photo, r.slides);
    if (!made.length || zipping) return;
    setZipping(true);
    try {
      const res = await zipFiles(files, `carousel-try-${no}`);
      if (res.skipped) toast({ kind: "err", title: `${res.skipped} of ${files.length} could not be fetched` });
    } catch (e) {
      toast({ kind: "err", title: "The carousel was not zipped", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setZipping(false);
    }
  };

  /** one picture big in the stage (3:4): the focus view, and the run before its slides */
  const big = (inner: ReactNode, wait: boolean, under?: ReactNode) => (
    <div className="stage cb-fstage" ref={stageRef}>
      <div className="st-fit">
        <span className={`bp-media st-true cb-big${wait ? " wait" : ""}`} style={AR}>
          {inner}
        </span>
      </div>
      {under}
    </div>
  );
  /** her picture ghosted on the skeleton; the sweep while something is under way; one word only before the slides */
  const ghost = (word: string | null, sweep: boolean) => (
    <>
      <span className="rs-skel" />
      {r.photo ? (
        <span className="cb-ghost">
          <Media url={r.photo} kind="image" />
        </span>
      ) : null}
      {word ? <span className="word">{word}</span> : null}
      {sweep ? (
        <span className="bar">
          <ProgressBar pct={null} sweep label={word ?? "Being made"} />
        </span>
      ) : null}
    </>
  );

  let body: ReactNode;
  if (!view) body = big(ghost("Sending", false), true);
  else if (wholeFailed)
    body = big(
      <span className="fail">
        <b>Failed</b>
        <span>{r.error ?? (r.read === "failed" ? "The picture was not read." : "The run failed.")}</span>
      </span>,
      true,
    );
  else if (reading) body = big(ghost("Reading", true), true);
  else if (at !== null) {
    const bad = !!slide && (slide.state === "failed" || slide.state === "declined");
    const prev = order[pos - 1];
    const next = order[pos + 1];
    body = big(
      <>
        {bigUrl ? (
          <Media url={bigUrl} kind="image" big />
        ) : bad && slide ? (
          <span className="fail">
            <b>{slide.tag}</b>
            <span>{slideWords(slide, r.read)}</span>
          </span>
        ) : (
          ghost(null, slide?.state === "making")
        )}
        {prev !== undefined ? (
          <button type="button" className="cb-arrow l" onClick={() => step(-1)} title="Previous" aria-label="Previous">
            {Glyph.prev()}
          </button>
        ) : null}
        {next !== undefined ? (
          <button type="button" className="cb-arrow r" onClick={() => step(1)} title="Next" aria-label="Next">
            {Glyph.next()}
          </button>
        ) : null}
      </>,
      !bigUrl,
      <span className="cb-dots" role="img" aria-label={`${pos + 1} of ${order.length}`}>
        {order.map((k, j) => (
          <span key={k} className={j === pos ? "on" : undefined} />
        ))}
      </span>,
    );
  } else
    body = (
      <div className="stage cb-gstage" ref={stageRef}>
        <div className="cb-grid" role="group" aria-label={`Try ${no}: her picture and the slides`}>
          {r.photo ? (
            <button type="button" data-at={PICTURE} className={`cb-tile pic${last === PICTURE ? " on" : ""}`} onClick={() => show(PICTURE)} title="Her picture" aria-label="Her picture">
              <Thumb url={r.photo} />
              <span className="cb-badge" aria-hidden>
                {Icon.image(12)}
              </span>
            </button>
          ) : null}
          {r.slides.map((s) => {
            const k = kindOf(s);
            const t = titleOf(s, r.read);
            return (
              <button key={s.i} type="button" data-at={s.i} className={`cb-tile ${k}${last === s.i ? " on" : ""}`} onClick={() => show(s.i)} title={t} aria-label={t}>
                {k === "done" && s.url ? (
                  <Thumb url={s.url} />
                ) : k === "working" ? (
                  <>
                    <span className="rs-skel" />
                    {r.photo ? <Thumb url={r.photo} /> : null}
                    {s.state === "making" ? (
                      <span className="cb-tbar">
                        <ProgressBar pct={null} sweep />
                      </span>
                    ) : null}
                  </>
                ) : (
                  <span className="cb-x">{Icon.x(18)}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );

  return (
    <>
      <div className="hd" ref={head}>
        <b>Try {no}</b>
        <span className="st" title={madeWith}>
          {CAROUSEL_NAME}
          {characterName ? ` · ${characterName}` : ""} · {when}
          {running && r.slides.length ? ` · ${r.made}/${r.slides.length}` : ""}
        </span>
        <span className="sp" />
        {at === null ? (
          <>
            {running ? (
              <button type="button" className="bp-hbtn cb-ic" onClick={onCancel} title="Stop this carousel: the slides already made stay" aria-label="Cancel">
                {Icon.x(11)} <span className="w">Cancel</span>
              </button>
            ) : null}
            <button type="button" className="bp-hbtn cb-ic" onClick={() => void download()} disabled={!made.length || zipping} title="Her picture and the slides, in order, as one zip" aria-label="Download">
              {Icon.download(12)} <span className="w">{zipping ? "Zipping" : "Download"}</span>
            </button>
            <button type="button" className="bp-hbtn" onClick={onAgain} disabled={!view} title="Her picture and these positions back in the bar. Nothing is spent until you press Generate.">
              {Icon.undo(12)} Again
            </button>
          </>
        ) : (
          <>
            <button type="button" className="bp-hbtn cb-gridbtn" onClick={toGrid} title="All slides" aria-label="All slides">
              {Glyph.grid()}
            </button>
            {bigUrl ? (
              <>
                <DownloadButton url={bigUrl} />
                <a className="bp-hbtn" href={bigUrl} target="_blank" rel="noreferrer">
                  {Icon.open(12)} Original
                </a>
              </>
            ) : null}
          </>
        )}
      </div>
      <div className="st-view">{body}</div>
      {bigUrl && at !== null && at !== PICTURE ? (
        <div className="ft st-next">
          <span className="m">Next</span>
          <button type="button" className="bp-hbtn" onClick={() => onUseAsPicture(bigUrl, label)}>
            {inPictures(bigUrl) ? (
              <>
                {Icon.check(12)} In the pictures
              </>
            ) : (
              <>
                {Icon.plus(12)} Use as a picture
              </>
            )}
          </button>
          <button type="button" className="bp-hbtn" onClick={() => onUseInCarousel(bigUrl, label)} title="This slide in the Carousel's place: her positions from it">
            {Icon.image(13)} Use in Carousel
          </button>
          <button type="button" className="bp-hbtn" onClick={() => onCutout(bigUrl, label)}>
            {ToolIcon.cutout(13)} Cut-out
          </button>
          <button type="button" className="bp-hbtn" onClick={() => onMakeVideo(bigUrl, label)}>
            {Icon.film(13)} Make a video with Wan 3.0 Prime
          </button>
        </div>
      ) : null}
    </>
  );
}

/** its tile in Your tries: the first made slide; while it is made, her picture at half opacity and the share made; the
 *  count of slides top left */
export function carouselTileOf(view: RunView | undefined): { state: "done" | "working" | "failed"; url: string | null; ghost: string | null; pct: number; count: string } {
  const r = carouselRunOf(view as unknown as Obj | undefined);
  const first = r.slides.find((s) => s.state === "made")?.url ?? null;
  const state = r.status === "running" ? "working" : first ? "done" : "failed";
  return { state, url: state === "done" ? first : null, ghost: state === "working" ? (first ?? r.photo) : null, pct: r.slides.length ? r.made / r.slides.length : 0, count: r.slides.length ? `${r.slides.length}` : "" };
}
