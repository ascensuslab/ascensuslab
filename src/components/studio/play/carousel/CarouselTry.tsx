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
// PS1 (2026-12-17 — the owner: "everything should be displayed in sessions separately … separate images"): every slide
// is a try of its own in the session (StudioPlay tilesOf: one tile per slide), so the stage shows ONE slide — the tile's
// (`slide`) — big, as a plain try's picture: made → a click opens THE lightbox over her picture and the slides; being
// made → her picture ghosted with the sweep; not made → why. The grid of every slide is gone. Save and Download take
// that slide; the steps beside it are the run's, as before.

import { useMemo, type CSSProperties, type ReactNode } from "react";
import { DownloadButton, Icon } from "@/components/blueprints/bits";
import { SaveButton } from "../session/SaveTries";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { CAROUSEL_NAME, usd } from "@/lib/studio/characterSwap";
import { carouselRunOf, modelAt, slideWords, type CarouselSlide } from "@/lib/studio/carouselEngine";
import { carouselLiveSteps } from "@/lib/studio/carouselSteps";
import { carouselItems, carouselStepItems } from "@/lib/studio/outputLightbox";
import type { LbItem } from "@/components/lightbox/lightboxModel";
import type { RunView } from "@/lib/workflows/types";
import { Media, zoomProps } from "../shared";
import LiveSteps from "../steps/LiveSteps";

type Obj = Record<string, unknown>;
const AR = { "--ar": String(3 / 4) } as CSSProperties;

/** a slide's state as a try's */
const kindOf = (s: Pick<CarouselSlide, "state">): "done" | "working" | "failed" => (s.state === "made" ? "done" : s.state === "making" || s.state === "waiting" ? "working" : "failed");

export default function CarouselTry({ no, view, slide = 0, characterName, when, onAgain, onCancel, onZoom, onOpenStep }: {
  no: number;
  view: RunView | undefined;
  /** PS1: the slide this try is (its place in the run's slides, from 0) */
  slide?: number;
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
}) {
  const r = carouselRunOf(view as unknown as Obj | undefined);
  const live = useMemo(() => carouselLiveSteps(view as unknown as Obj | undefined), [view]);

  const running = r.status === "running";
  const reading = !!view && running && (r.read === "waiting" || r.read === "reading");
  const wholeFailed = r.status === "failed" && r.made === 0 && (r.read === "failed" || !r.slides.length);
  const s = r.slides[slide] ?? null;
  const url = s?.state === "made" ? s.url : null;
  // CM1: the run's own models, in words
  const m = r.models;
  const madeWith = `Made with ${modelAt(m.slides, m.slideQuality)} · 3:4${r.grids ? ` · the grid by ${modelAt(m.grid, m.gridQuality)}, cut in four` : ""}${characterName ? ` · ${characterName}'s face` : ""}`;
  const head = { no, engine: CAROUSEL_NAME, model: m.slides, character: characterName };

  /** one picture big in the stage (3:4): the slide, or the run before its slides; `open` = a click opens it */
  const big = (inner: ReactNode, wait: boolean, open?: { url: string; label: string }) => (
    <div className="stage cb-fstage">
      <div className="st-fit">
        <span className={`bp-media st-true cb-big${wait ? " wait" : ""}`} style={AR} {...(open && onZoom ? zoomProps(() => onZoom(open.url, carouselItems(r, head)), open.label) : {})}>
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
  else if (wholeFailed || (s && kindOf(s) === "failed"))
    body = big(
      <span className="fail">
        <b>{s && !wholeFailed ? "This slide wasn’t made" : "This try didn’t work"}</b>
        <span>{s && !wholeFailed ? slideWords(s, r.read, m) : (r.error ?? (r.read === "failed" ? "The picture was not read." : "The run failed."))}</span>
      </span>,
      true,
    );
  else if (reading || !s) body = big(ghost("Reading", true), true);
  else if (url) body = big(<Media key={url} url={url} kind="image" big />, false, { url, label: `Try ${no}, ${s.tag}` });
  else body = big(ghost(s.state === "making" ? "Being made" : "Waiting", s.state === "making"), true);

  /** a step's picture → THE lightbox over every step's pictures, at that one (Lab's own: Edit) */
  const zoomStep = (url: string, all: readonly { url: string; label?: string }[]) =>
    onZoom?.(url, carouselStepItems(all.map((x) => ({ url: x.url, label: x.label ?? "", made: live.made.has(x.url) })), { no, engine: CAROUSEL_NAME, step: "Steps", madeWith }));

  return (
    <>
      <div className="hd">
        <b>Try {no}</b>
        <span className="st" title={madeWith}>
          {CAROUSEL_NAME}
          {s ? ` · ${s.tag}` : ""}
          {characterName ? ` · ${characterName}` : ""} · {when}
          {running && r.slides.length ? ` · ${r.made}/${r.slides.length}` : ""}
        </span>
        <span className="sp" />
        {running ? (
          <button type="button" className="bp-hbtn cb-ic" onClick={onCancel} title="Stop this carousel: the slides already made stay" aria-label="Cancel">
            {Icon.x(11)} <span className="w">Cancel</span>
          </button>
        ) : null}
        {url ? (
          <>
            <SaveButton urls={[url]} />
            <DownloadButton url={url} />
          </>
        ) : null}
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

/** PS1: the slides of a run, as tiles (1 before its plan is read: the run as one tile) */
export const carouselSlidesOf = (view: RunView | undefined): number => Math.max(1, carouselRunOf(view as unknown as Obj | undefined).slides.length);

/** PS1: a slide's tile in the session (`slide` from 0): the slide when made; while it is made, or while the run reads her
 *  picture, her picture ghosted; not made (or the whole try failed) → failed. `tag` = its place ("Pro 2"), for the title */
export function carouselTileOf(view: RunView | undefined, slide = 0): { state: "done" | "working" | "failed"; url: string | null; ghost: string | null; tag: string } {
  const r = carouselRunOf(view as unknown as Obj | undefined);
  const s = r.slides[slide] ?? null;
  const tag = s?.tag ?? "";
  if (s?.state === "made" && s.url) return { state: "done", url: s.url, ghost: null, tag };
  const working = s ? kindOf(s) === "working" && r.status !== "failed" : r.status === "running";
  return { state: working ? "working" : "failed", url: null, ghost: working ? r.photo : null, tag };
}
