"use client";

// A Carousel try (CB2, 2026-12-01; CB3, 2026-12-02 "less text more visual"): ONE builtin:carousel run read back (its run
// view: the plan step's slides, the `edit` map's items — lib/studio/carouselEngine.ts carouselRunOf), shown as pictures:
//  - the grid (the default): her picture first (a small picture badge, a hairline), then the slides in plan order, 3:4,
//    no words on a tile (each tile's title carries its position and sentence); a slide being made is her picture ghosted
//    on the skeleton; one not made is dimmed with a ×. While the run reads her picture: her picture ghosted, one word and
//    the progress bar.
//  - a tap on a made tile (or her picture) → THE lightbox (LB1, 2026-12-02 — the owner: "Every time we wanna open a
//    media fully, Lightbox"; CB3's own focus view is gone): her picture and the made slides, ← → through them; closed,
//    the tile last looked at is ringed and focused. A slide not made says why in its tile's title.
// The header: Try n · Carousel · her · when (· 3/8 while it runs; the made-with words in its title); Cancel while it runs
// · Download (her picture + the slides as one zip of the originals: 00-original, slide-01…) · Use again (UA1).
// CarouselTile: its tile in Your tries (the first made slide; while it is made, her picture at half opacity with the share
// of slides made; the count of slides top left).
// CB4: a run with grids shows each grid's four slides after the styles' ("Grid 1 · 1/4", the grid reading's shot as the
// title's sentence), in the grid, the lightbox and the zip alike; the made-with words name the 4K grid.
// CB5a (2026-12-02 — the owner: "I can't see the process, can't know what the reference was even used, if it was used
// correctly"): the steps column beside the grid (CarouselSteps.tsx; the grid 3 across beside it; on a phone the steps fold
// under the grid) — To reproduce · Meta prompt · Prompts · Slides (· Grid meta prompt · Grid · Cut into 4), each with its
// model and price; a step tapped shows on the stage what that call was sent (the pictures, named, and the whole prompt)
// and what came back, read from the run (lib/studio/carouselSteps.ts). Slides is the grid. In Prompts (and on the Grid's
// stage) a prompt is editable; changed → Make this slide again ≈ $0.028 / Make this grid again ≈ $0.056 (one call, the
// same pictures: useRemakes). The newest made take is in the slide's place (the grid, the lightbox, the zip); "↻ n" on
// the tile = its takes, a tap picks the one in the carousel.
// CM1 (2026-12-12): every model word is the run's own (carouselRunOf's `models`: the reader, the slides' and the grid's
// models and qualities it was sent); a remake goes with the models picked in the bar now (`calls`, its price and why it
// can't go). The Grid's stage shows the 4K grid, then its four cut slides (each opens THE lightbox) and what is saved:
// the cut slides are generations of their own (All generations), the 4K grid stays with the try.
// CB6 (2026-12-14 — the owner: "the carousel mode must have the same ui thing as the motion control and character swap
// where we have checkboxes instead not like full control"): a Carousel try is laid out as a Character swap try
// (SwapRunTry): the grid of her picture and the slides on the stage, and beside it Use again and the shared live step
// list (steps/LiveSteps — ✓ done, running, waiting; view and copy only): Meta prompt · Her positions · each slide (its
// model, what it got, its prompt, Open in <model>) · Grid meta prompt · The four shots · each grid · Cut into 4. The
// steps column with its stages, the editable prompts and Make this slide / grid again are gone (none was ever made).

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "@/components/blueprints/bits";
import { SaveButton } from "../session/SaveTries";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { toast } from "@/components/ui/feedback";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { zipFiles } from "@/lib/zip";
import { CAROUSEL_NAME, usd } from "@/lib/studio/characterSwap";
import { carouselRunOf, carouselZipFiles, modelAt, slideWords, type CarouselModelNames, type CarouselRunView, type CarouselSlide } from "@/lib/studio/carouselEngine";
import { carouselLiveSteps } from "@/lib/studio/carouselSteps";
import { carouselItems, carouselStepItems } from "@/lib/studio/outputLightbox";
import type { LbItem } from "@/components/lightbox/lightboxModel";
import type { RunView } from "@/lib/workflows/types";
import { Media } from "../shared";
import LiveSteps from "../steps/LiveSteps";
import { useMediaDrag } from "../source/dragMedia";

type Obj = Record<string, unknown>;
/** her picture's place in the order (the slides are 0…n-1) */
const PICTURE = -1;
const AR = { "--ar": String(3 / 4) } as CSSProperties;

/** a slide tile's words, kept off the tile: "Pro 2 — <sentence>", and why when it is not made */
const titleOf = (s: CarouselSlide, read: CarouselRunView["read"], m: CarouselModelNames): string =>
  `${s.tag}${s.sentence ? ` — ${s.sentence}` : ""}${s.state === "made" ? "" : ` · ${slideWords(s, read, m)}`}`;
const kindOf = (s: CarouselSlide): "done" | "working" | "failed" => (s.state === "made" ? "done" : s.state === "making" || s.state === "waiting" ? "working" : "failed");

/** a grid tile's picture: a preview (the original stays for the big view, the download and the hand-offs) */
function Thumb({ url }: { url: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumbUrl(url, 400)} onError={thumbFallback} alt="" loading="lazy" draggable={false} {...useMediaDrag(url, "image").props} />;
}

export default function CarouselTry({ no, view, characterName, when, onAgain, onCancel, onZoom, onOpenStep, zoomed = null }: {
  no: number;
  view: RunView | undefined;
  characterName: string | null;
  when: ReactNode;
  /** her picture and the positions back in the bar */
  onAgain: () => void;
  onCancel: () => void;
  /** LB1: a tile tapped → THE lightbox (the page's) at that picture, with the items it walks (the slides, or the steps'
   *  pictures) */
  onZoom?: (url: string, items?: LbItem[]) => void;
  /** CB6: a slide's or a grid's step opened as its model on its own ("s0", "g0"; nothing runs) */
  onOpenStep?: (key: string) => void;
  /** the picture THE lightbox shows now (its URL), null = closed — the ring follows it */
  zoomed?: string | null;
}) {
  const r = carouselRunOf(view as unknown as Obj | undefined);
  const live = useMemo(() => carouselLiveSteps(view as unknown as Obj | undefined), [view]);
  /** the tile last looked at: ringed in the grid */
  const [last, setLast] = useState<number | null>(null);
  const [zipping, setZipping] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  const running = r.status === "running";
  const reading = !!view && running && (r.read === "waiting" || r.read === "reading");
  const wholeFailed = r.status === "failed" && r.made === 0 && (r.read === "failed" || !r.slides.length);
  const made = r.slides.filter((s) => s.state === "made");
  // CM1: the run's own models, in words
  const m = r.models;
  const madeWith = `Made with ${modelAt(m.slides, m.slideQuality)} · 3:4${r.grids ? ` · the grid by ${modelAt(m.grid, m.gridQuality)}, cut in four` : ""}${characterName ? ` · ${characterName}'s face` : ""}`;
  const head = { no, engine: CAROUSEL_NAME, model: m.slides, character: characterName };

  // the lightbox's picture as a tile (← → in it move the ring; React's "adjust state when a prop changes", no effect)
  const zoomAt = !zoomed ? null : zoomed === r.photo ? PICTURE : (r.slides.find((s) => s.url === zoomed)?.i ?? null);
  if (zoomAt !== null && zoomAt !== last) setLast(zoomAt);
  const zoom = (i: number, url: string | null) => {
    if (!url || !onZoom) return;
    setLast(i);
    onZoom(url, carouselItems(r, head));
  };
  const focused = !!zoomed;
  // the lightbox closed: the tile last looked at in view, and focused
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

  /** one picture big in the stage (3:4): the run before its slides */
  const big = (inner: ReactNode, wait: boolean) => (
    <div className="stage cb-fstage" ref={stageRef}>
      <div className="st-fit">
        <span className={`bp-media st-true cb-big${wait ? " wait" : ""}`} style={AR}>
          {inner}
        </span>
      </div>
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
        <b>This try didn’t work</b>
        <span>{r.error ?? (r.read === "failed" ? "The picture was not read." : "The run failed.")}</span>
      </span>,
      true,
    );
  else if (reading) body = big(ghost("Reading", true), true);
  else
    body = (
      <div className="stage cb-gstage" ref={stageRef}>
        <div className="cb-grid" role="group" aria-label={`Try ${no}: her picture and the slides`}>
          {r.photo ? (
            <button type="button" data-at={PICTURE} data-zoom="" className={`cb-tile pic${last === PICTURE ? " on" : ""}`} onClick={() => zoom(PICTURE, r.photo)} title="Her picture" aria-label="Her picture">
              <Thumb url={r.photo} />
              <span className="cb-badge" aria-hidden>
                {Icon.image(12)}
              </span>
            </button>
          ) : null}
          {r.slides.map((s) => {
            const k = kindOf(s);
            const t = titleOf(s, r.read, m);
            return (
              <button key={s.i} type="button" data-at={s.i} {...(k === "done" && s.url ? { "data-zoom": "" } : { "aria-disabled": true })} className={`cb-tile ${k}${last === s.i ? " on" : ""}`} onClick={() => zoom(s.i, k === "done" ? s.url : null)} title={t} aria-label={t}>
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

  /** a step's picture → THE lightbox over every step's pictures, at that one (Lab's own: Edit) */
  const zoomStep = (url: string, all: readonly { url: string; label?: string }[]) =>
    onZoom?.(url, carouselStepItems(all.map((x) => ({ url: x.url, label: x.label ?? "", made: live.made.has(x.url) })), { no, engine: CAROUSEL_NAME, step: "Steps", madeWith }));

  return (
    <>
      <div className="hd">
        <b>Try {no}</b>
        <span className="st" title={madeWith}>
          {CAROUSEL_NAME}
          {characterName ? ` · ${characterName}` : ""} · {when}
          {running && r.slides.length ? ` · ${r.made}/${r.slides.length}` : ""}
        </span>
        <span className="sp" />
        {running ? (
          <button type="button" className="bp-hbtn cb-ic" onClick={onCancel} title="Stop this carousel: the slides already made stay" aria-label="Cancel">
            {Icon.x(11)} <span className="w">Cancel</span>
          </button>
        ) : null}
        {made.length ? <SaveButton urls={made.flatMap((x) => (x.url ? [x.url] : []))} /> : null}
        <button type="button" className="bp-hbtn cb-ic" onClick={() => void download()} disabled={!made.length || zipping} title="Her picture and the slides as they are in the carousel, in order, as one zip" aria-label="Download">
          {Icon.download(12)} <span className="w">{zipping ? "Zipping" : "Download"}</span>
        </button>
      </div>
      <div className={`st-view${view ? " with-info cb-view" : ""}`}>
        {body}
        {view ? (
          <aside className="st-info cs-side cs-run" aria-label={`Try ${no}: its steps`}>
            {!running ? (
              <button type="button" className="bp-hbtn st-again" onClick={onAgain} title="Her picture, her face and these positions back in the bar. Nothing is spent until you press Generate.">
                {Icon.undo(12)} Use again
              </button>
            ) : null}
            <LiveSteps
              steps={live.steps}
              total={live.total ? `${live.estimated ? "≈ " : ""}${usd(live.total)}${running ? " so far" : ""}` : null}
              onZoom={onZoom ? zoomStep : undefined}
              onOpen={onOpenStep}
            />
          </aside>
        ) : null}
      </div>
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
