"use client";

// A Carousel try (CB2, 2026-12-01): ONE builtin:carousel run read back (its run view: the plan step's slides, the `edit`
// map's items — lib/studio/carouselEngine.ts carouselRunOf). The stage shows the slide on show big (3:4; one being made,
// declined or not made says so); the side column opens with the Carousel section (CB1's CarouselSet adapted): her
// picture, then the slides in plan order, each tagged by its position ("Pro 2"), a tap shows it; Download carousel (one
// zip of the originals: 00-original, slide-01…) and Again with this picture (her picture and the positions back in the
// bar); then the position the reader wrote for the slide on show. The Next row sends the slide on.
// CarouselTile: its tile in Your tries (the first made slide; while it is made, her picture at half opacity with the share
// of slides made; the count of slides top left).

import { useState, type CSSProperties } from "react";
import { DownloadButton, Icon } from "@/components/blueprints/bits";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { toast } from "@/components/ui/feedback";
import { zipFiles } from "@/lib/zip";
import { CAROUSEL_NAME, countOf } from "@/lib/studio/characterSwap";
import { CAROUSEL_SLIDE_MODEL, carouselRunOf, carouselZipFiles, slideWords, type CarouselRunView } from "@/lib/studio/carouselEngine";
import type { RunView } from "@/lib/workflows/types";
import { Media } from "../shared";
import { ToolIcon } from "../toolIcons";

type Obj = Record<string, unknown>;
const PICTURE = -1;

/** the slide on show by default: the first made, else the first */
const firstMade = (r: CarouselRunView): number => {
  const i = r.slides.findIndex((s) => s.state === "made");
  return i >= 0 ? i : r.slides.length ? 0 : PICTURE;
};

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
  const [pick, setPick] = useState<number | null>(null);
  const [zipping, setZipping] = useState(false);
  const at = pick !== null && (pick === PICTURE || r.slides[pick]) ? pick : firstMade(r);
  const slide = at >= 0 ? r.slides[at] : null;
  const bigUrl = at === PICTURE ? r.photo : slide?.state === "made" ? slide.url : null;
  const running = r.status === "running";
  const label = slide ? `Try ${no} · ${slide.tag}` : `Try ${no}`;
  const made = r.slides.filter((s) => s.state === "made");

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

  const stage = !view ? (
    <div className="bp-media wait">
      <span className="rs-skel" />
      <span className="word">Sending</span>
    </div>
  ) : bigUrl ? (
    <div className="st-fit">
      <span className="bp-media st-true cb-big" style={{ "--ar": String(at === PICTURE ? 3 / 4 : 3 / 4) } as CSSProperties}>
        <Media url={bigUrl} kind="image" big />
        <span className="cb-tl">{at === PICTURE ? "Her picture" : `${slide?.tag} · ${at + 1}/${r.slides.length}`}</span>
      </span>
    </div>
  ) : (
    <div className={`bp-media wait${slide && (slide.state === "failed" || slide.state === "declined") ? " bad" : ""}`}>
      {slide && (slide.state === "failed" || slide.state === "declined") ? (
        <span className="fail">
          <b>{slide.tag}</b>
          <span>{slideWords(slide, r.read)}</span>
        </span>
      ) : r.status === "failed" && !r.slides.length ? (
        <span className="fail">
          <b>Failed</b>
          <span>{r.error ?? "The run failed."}</span>
        </span>
      ) : (
        <>
          {r.photo ? (
            <span className="cb-ghost">
              <Media url={r.photo} kind="image" />
            </span>
          ) : (
            <span className="rs-skel" />
          )}
          <span className="word">{slide ? `${slide.tag} · ${slideWords(slide, r.read)}` : "Reading the picture"}</span>
          <span className="bar">
            <ProgressBar pct={r.slides.length ? Math.round((r.made / r.slides.length) * 100) : null} sweep={!r.made} label="Making the carousel" />
          </span>
        </>
      )}
    </div>
  );

  return (
    <>
      <div className="hd">
        <b>Try {no}</b>
        <span className="st">
          {CAROUSEL_NAME}
          {characterName ? ` · ${characterName}` : ""} · {when}
        </span>
        <span className="sp" />
        {running ? (
          <button type="button" className="bp-hbtn" onClick={onCancel} title="Stop this carousel: the slides already made stay">
            {Icon.x(11)} Cancel
          </button>
        ) : null}
        {bigUrl ? (
          <>
            <DownloadButton url={bigUrl} />
            <a className="bp-hbtn" href={bigUrl} target="_blank" rel="noreferrer">
              {Icon.open(12)} Original
            </a>
          </>
        ) : null}
      </div>
      <div className="st-view with-info">
        <div className="stage">{stage}</div>
        <aside className="st-info cs-side" aria-label={`Try ${no}: the carousel`}>
          <div className="st-infosec cs-set cb-set" aria-label={`Carousel: ${countOf(r.slides.length, "slide")}`}>
            <span className="cs-sethd">
              <span className="k">
                {CAROUSEL_NAME} · {countOf(r.slides.length, "slide")}
              </span>
              {r.slides.length && r.made < r.slides.length ? <span className="m">{`${r.made} of ${r.slides.length} made`}</span> : null}
            </span>
            <span className="cs-setrow cb-setrow">
              {r.photo ? (
                <button type="button" className={`th pic${at === PICTURE ? " on" : ""}`} onClick={() => setPick(PICTURE)} title="Her picture: what the slides are made from" aria-label="Her picture" aria-current={at === PICTURE || undefined}>
                  <Media url={r.photo} kind="image" />
                  <span className="n">Picture</span>
                </button>
              ) : null}
              {r.slides.map((s) => {
                const st = s.state === "made" ? "done" : s.state === "making" || s.state === "waiting" ? "working" : "failed";
                return (
                  <button
                    key={s.i}
                    type="button"
                    className={`th ${st}${s.i === at ? " on" : ""}`}
                    onClick={() => setPick(s.i)}
                    title={`${s.tag}${s.state === "made" ? "" : ` · ${slideWords(s, r.read)}`}`}
                    aria-label={`Slide ${s.i + 1} of ${r.slides.length}: ${s.tag}`}
                    aria-current={s.i === at || undefined}
                  >
                    {s.url ? <Media url={s.url} kind="image" /> : r.photo && st === "working" ? <Media url={r.photo} kind="image" /> : null}
                    {st === "failed" ? <span className="x">{s.state === "declined" ? "Declined" : "Not made"}</span> : null}
                    <span className="n">{s.tag}</span>
                  </button>
                );
              })}
            </span>
            <span className="cs-setact">
              <button type="button" className="bp-hbtn" onClick={() => void download()} disabled={!made.length || zipping} title={made.length ? `Her picture and the ${countOf(made.length, "slide")} made, in order, as one zip (the original files)` : "No slide is made yet"}>
                {Icon.download(12)} {zipping ? "Zipping" : "Download carousel"}
              </button>
              <button type="button" className="bp-hbtn" onClick={onAgain} disabled={!view} title="Her picture and these positions back in the bar. Nothing is spent until you press Generate.">
                {Icon.undo(12)} Again
              </button>
            </span>
          </div>
          {slide ? (
            <div className="st-infosec">
              <span className="k">Position · {slide.tag}</span>
              <span className="v cb-sentence">{slide.sentence ?? (r.read === "failed" ? "The picture was not read." : "Written when the picture is read.")}</span>
            </div>
          ) : null}
          <div className="st-infosec">
            <span className="k">Made with</span>
            <span className="v">
              {CAROUSEL_SLIDE_MODEL} · 1K · 3:4{characterName ? ` · ${characterName}'s face` : ""}
            </span>
          </div>
        </aside>
      </div>
      {bigUrl && at !== PICTURE ? (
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
