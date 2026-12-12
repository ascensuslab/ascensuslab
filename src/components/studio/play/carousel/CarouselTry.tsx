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

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "@/components/blueprints/bits";
import { SaveButton } from "../session/SaveTries";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { toast } from "@/components/ui/feedback";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { zipFiles } from "@/lib/zip";
import { CAROUSEL_NAME, usd } from "@/lib/studio/characterSwap";
import { CAROUSEL_WORDS, carouselRunOf, carouselZipFiles, modelAt, slideWords, type CarouselModelNames, type CarouselRunView, type CarouselSlide } from "@/lib/studio/carouselEngine";
import {
  PIC_LABELS, REMAKE_PRICE, STEP_NAMES, type RemakeModel, carouselStepsOf, gridReadingWords, planStylesOf, slidesReadingWords, slidesInPlace, takeInPlace, takesOf,
  type CbCall, type CbPic, type CbStepKey, type RemakeTarget, type Take,
} from "@/lib/studio/carouselSteps";
import { carouselItems, carouselStepItems } from "@/lib/studio/outputLightbox";
import type { LbItem } from "@/components/lightbox/lightboxModel";
import type { RunView } from "@/lib/workflows/types";
import { Media } from "../shared";
import { StagePic } from "../swap/SwapTry";
import { AskStage, EditText, Pic, PromptRow, SentPics, StepsColumn, TakesMark } from "./CarouselSteps";
import { useRemakes } from "./useRemakes";
import { useMediaDrag } from "../source/dragMedia";

type Obj = Record<string, unknown>;
/** her picture's place in the order (the slides are 0…n-1) */
const PICTURE = -1;
const AR = { "--ar": String(3 / 4) } as CSSProperties;

/** a slide tile's words, kept off the tile: "Pro 2 — <sentence>", and why when it is not made */
const titleOf = (s: CarouselSlide, read: CarouselRunView["read"], m: CarouselModelNames): string =>
  `${s.tag}${s.sentence ? ` — ${s.sentence}` : ""}${s.state === "made" ? "" : ` · ${slideWords(s, read, m)}`}`;
/** CM1: the models a remake goes with now (the bar's: useCarousel's `calls`); null model = the default's exact call */
export type RemakeCalls = Record<"slide" | "grid", { model: RemakeModel | null; usd: number | null; name: string; why: string | null }>;
const kindOf = (s: CarouselSlide): "done" | "working" | "failed" => (s.state === "made" ? "done" : s.state === "making" || s.state === "waiting" ? "working" : "failed");
/** a slide's place among the remakes ("s3", "g0") */
const slotOfSlide = (s: CarouselSlide): string => (s.grid ? `g${s.grid.n - 1}` : `s${s.i}`);

/** a grid tile's picture: a preview (the original stays for the big view, the download and the hand-offs) */
function Thumb({ url }: { url: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumbUrl(url, 400)} onError={thumbFallback} alt="" loading="lazy" draggable={false} {...useMediaDrag(url, "image").props} />;
}

/** the 4K grid as it came (the original file, never a preview) — DM1: it drags into the bar too */
function Full({ url }: { url: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" draggable={false} {...useMediaDrag(url, "image").props} />;
}

export default function CarouselTry({ no, view, characterName, when, onAgain, onCancel, onZoom, zoomed = null, calls = null }: {
  no: number;
  view: RunView | undefined;
  characterName: string | null;
  when: ReactNode;
  /** her picture and the positions back in the bar */
  onAgain: () => void;
  onCancel: () => void;
  /** LB1: a tile tapped → THE lightbox (the page's) at that picture; CB5a: with the items it walks (the slides as they
   *  are in place, or one step's pictures) */
  onZoom?: (url: string, items?: LbItem[]) => void;
  /** the picture THE lightbox shows now (its URL), null = closed — the ring follows it */
  zoomed?: string | null;
  /** CM1: the models a remake goes with now (the bar's); absent = the defaults */
  calls?: RemakeCalls | null;
}) {
  const base = carouselRunOf(view as unknown as Obj | undefined);
  const st = useMemo(() => carouselStepsOf(view as unknown as Obj | undefined), [view]);
  const rm = useRemakes(view?.id ?? null);
  const takes = useMemo(() => (view ? takesOf(view.id, st, rm.remakes) : new Map<string, Take[]>()), [view, st, rm.remakes]);
  const slidesNow = slidesInPlace(base, takes, rm.picks);
  const r: CarouselRunView = { ...base, slides: slidesNow, made: slidesNow.filter((s) => s.state === "made").length };
  /** the tile last looked at: ringed in the grid */
  const [last, setLast] = useState<number | null>(null);
  const [zipping, setZipping] = useState(false);
  const [pick, setPick] = useState<CbStepKey>("slides");
  /** the prompts as changed, per place ("s3", "g0") */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const stageRef = useRef<HTMLDivElement>(null);

  const running = r.status === "running";
  const reading = !!view && running && (r.read === "waiting" || r.read === "reading");
  const wholeFailed = r.status === "failed" && r.made === 0 && (r.read === "failed" || !r.slides.length);
  const made = r.slides.filter((s) => s.state === "made");
  // CM1: the run's own models, in words
  const m = r.models;
  const slideAt = `${modelAt(m.slides, m.slideQuality)} · 3:4`;
  const gridAt = `${modelAt(m.grid, m.gridQuality)} · 3:4`;
  const madeWith = `Made with ${slideAt}${r.grids ? ` · the grid by ${modelAt(m.grid, m.gridQuality)}, cut in four` : ""}${characterName ? ` · ${characterName}'s face` : ""}`;
  const head = { no, engine: CAROUSEL_NAME, model: m.slides, character: characterName };
  /** the remake's model now, its price, why it can't go (the defaults: today's call and price) */
  const again = (grid: boolean) => {
    const c = calls?.[grid ? "grid" : "slide"];
    return { name: c?.name ?? (grid ? modelAt(m.grid, m.gridQuality) : modelAt(m.slides, m.slideQuality)), usd: c?.usd ?? (grid ? REMAKE_PRICE.grid : REMAKE_PRICE.slide), why: c?.why ?? null, model: c?.model ?? null };
  };

  // the lightbox's picture as a tile (← → in it move the ring; React's "adjust state when a prop changes", no effect)
  const zoomAt = !zoomed ? null : zoomed === r.photo ? PICTURE : (r.slides.find((s) => s.url === zoomed)?.i ?? null);
  if (zoomAt !== null && zoomAt !== last) setLast(zoomAt);
  const zoom = (i: number, url: string | null) => {
    if (!url || !onZoom) return;
    setLast(i);
    onZoom(url, carouselItems(r, head));
  };
  /** a step's picture → the lightbox over that block's pictures (`made`: the 4K grid and its cut — LE4: Edit) */
  const zoomPics = (step: string, madeWithWords: string | null) => (url: string, pics: readonly (CbPic & { made?: boolean })[]) => onZoom?.(url, carouselStepItems(pics, { no, engine: CAROUSEL_NAME, step, madeWith: madeWithWords }));
  const focused = !!zoomed;
  // the lightbox closed: the tile last looked at in view, and focused
  useEffect(() => {
    if (focused || last === null || pick !== "slides") return;
    const el = stageRef.current?.querySelector<HTMLElement>(`.cb-tile[data-at="${last}"]`);
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "nearest" });
  }, [focused, last, pick]);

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

  // ── the manual step: a prompt changed, made again ──
  /** the take in a place now (null = never made again) and its prompt (the one to change) */
  const inPlace = (slot: string): Take | null => takeInPlace(takes.get(slot) ?? [], rm.picks[slot]);
  const basePrompt = (slot: string, call: CbCall): string => {
    const t = inPlace(slot);
    return t && t.id !== "original" && t.prompt ? t.prompt : call.prompt;
  };
  const draftOf = (slot: string, call: CbCall) => drafts[slot] ?? basePrompt(slot, call);
  const setDraft = (slot: string) => (v: string) => setDrafts((d) => ({ ...d, [slot]: v }));
  const makeAgain = async (target: RemakeTarget, slot: string, call: CbCall) => {
    const prompt = draftOf(slot, call).trim();
    if (!prompt || !call.pics.length) return;
    const ok = await rm.make(target, { prompt, images: call.pics.map((p) => p.url) }, typeof view?.inputs.characterId === "string" ? view.inputs.characterId : null, again("grid" in target).model);
    if (ok) {
      setDrafts((d) => {
        const n = { ...d };
        delete n[slot];
        return n;
      });
      toast({ kind: "ok", title: `${call.tag} is being made again`, detail: "It goes in the carousel's place once made." });
    }
  };
  const canMake = (call: CbCall) => !!call.pics.length && call.state !== "waiting" && call.state !== "running";
  const markOf = (slot: string) => {
    const list = takes.get(slot) ?? [];
    const on = inPlace(slot)?.id ?? "original";
    return list.length > 1 ? <TakesMark takes={list} on={on} onPick={(id) => rm.pick(slot, id)} /> : null;
  };
  const gridPics = (g: number): (string | null)[] => {
    const t = inPlace(`g${g}`);
    return t && t.id !== "original" && t.state === "made" ? t.cut : st.cut.slice(g * 4, g * 4 + 4);
  };
  const gridUrl = (g: number, call: CbCall): string | null => {
    const t = inPlace(`g${g}`);
    return t && t.id !== "original" && t.state === "made" ? t.url : call.url;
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

  const flow = (key: string, children: ReactNode) => (
    <div className="stage cb-wstage" ref={stageRef}>
      <div className="cb-flow" data-stage={key}>
        <div className="cb-flowin">{children}</div>
      </div>
    </div>
  );

  let body: ReactNode;
  if (!view) body = big(ghost("Sending", false), true);
  else if (pick === "source") {
    body = (
      <div className="stage" ref={stageRef}>
        <StagePic url={r.photo} alt="Her picture: the one the slides are made from" progress={null} onZoom={(u) => zoomPics(STEP_NAMES.source, null)(u, [{ url: u, label: PIC_LABELS.photo }])} />
      </div>
    );
  } else if ((pick === "read" && st.read) || (pick === "gridRead" && st.gridRead)) {
    const grid = pick === "gridRead";
    const ask = grid ? st.gridRead! : st.read!;
    body = (
      <div className="stage cb-wstage" ref={stageRef}>
        <AskStage
          ask={ask}
          grid={grid}
          reading={grid ? gridReadingWords(ask.answer) : slidesReadingWords(ask.answer, planStylesOf(view as unknown as Obj), view.inputs.templates)}
          onZoom={zoomPics(grid ? STEP_NAMES.gridRead : STEP_NAMES.read, m.reader)}
          model={m.reader}
        />
      </div>
    );
  } else if (pick === "prompts") {
    body = flow(
      "prompts",
      <>
        <div className="cb-bhd top">
          <b>Prompts</b>
          <span className="m">Each slide&apos;s whole prompt as it was sent, and the pictures with it. Change one to make that slide again.</span>
        </div>
        {st.slides.map((c) => {
          const slot = `s${c.i}`;
          const s = r.slides[c.i];
          const k = s ? kindOf(s) : "failed";
          return (
            <PromptRow
              key={slot}
              call={c}
              grid={false}
              base={basePrompt(slot, c)}
              value={draftOf(slot, c)}
              onChange={setDraft(slot)}
              onZoom={zoomPics(`${STEP_NAMES.prompts} · ${c.tag}`, slideAt)}
              model={modelAt(m.slides, m.slideQuality)}
              again={again(false)}
              sentence={s?.sentence ?? null}
              tile={
                <button type="button" className={`cb-tile ${k}`} {...(k === "done" && s?.url ? { "data-zoom": "" } : { "aria-disabled": true })} onClick={() => s && zoom(s.i, k === "done" ? s.url : null)} title={s ? titleOf(s, r.read, m) : c.tag} aria-label={c.tag}>
                  {k === "done" && s?.url ? <Thumb url={s.url} /> : k === "working" ? <><span className="rs-skel" />{s?.state === "making" ? <span className="cb-tbar"><ProgressBar pct={null} sweep /></span> : null}</> : <span className="cb-x">{Icon.x(18)}</span>}
                </button>
              }
              mark={markOf(slot)}
              sending={rm.sending === slot}
              canMake={canMake(c)}
              onMake={() => void makeAgain({ of: view.id, slide: c.i }, slot, c)}
            />
          );
        })}
        {st.grids.map((c) => {
          const slot = `g${c.i}`;
          const url = gridUrl(c.i, c);
          const t = inPlace(slot);
          const makingAgain = t?.id !== "original" && t?.state === "making";
          return (
            <PromptRow
              key={slot}
              call={c}
              grid
              base={basePrompt(slot, c)}
              value={draftOf(slot, c)}
              onChange={setDraft(slot)}
              onZoom={zoomPics(`${STEP_NAMES.prompts} · ${c.tag}`, gridAt)}
              model={modelAt(m.grid, m.gridQuality)}
              again={again(true)}
              tile={
                <button type="button" className={`cb-tile ${url && !makingAgain ? "done" : c.state === "failed" ? "failed" : "working"}`} {...(url && !makingAgain ? { "data-zoom": "" } : { "aria-disabled": true })} onClick={() => url && !makingAgain && zoomPics(STEP_NAMES.grid, gridAt)(url, [{ url, label: `${c.tag} · ${m.gridQuality ?? "grid"}`, made: true }])} title={`${c.tag}: one picture, cut into four slides`} aria-label={c.tag}>
                  {url && !makingAgain ? <Thumb url={url} /> : c.state === "failed" ? <span className="cb-x">{Icon.x(18)}</span> : <><span className="rs-skel" /><span className="cb-tbar"><ProgressBar pct={null} sweep /></span></>}
                </button>
              }
              mark={markOf(slot)}
              sending={rm.sending === slot}
              canMake={canMake(c)}
              onMake={() => void makeAgain({ of: view.id, grid: c.i }, slot, c)}
            />
          );
        })}
        {!st.slides.length && !st.grids.length ? <p className="cb-bnote">No prompts yet: they are written after the reading.</p> : null}
      </>,
    );
  } else if (pick === "grid" && st.grids.length) {
    body = flow(
      "grid",
      st.grids.map((c) => {
        const slot = `g${c.i}`;
        const url = gridUrl(c.i, c);
        const value = draftOf(slot, c);
        const b = basePrompt(slot, c);
        const changed = value.trim() !== b.trim() && !!value.trim();
        const zp = zoomPics(c.tag, gridAt);
        const ag = again(true);
        const cut = gridPics(c.i);
        const cutPics = cut.flatMap((u, k) => (u ? [{ url: u, label: `${c.tag} · ${k + 1}/4`, made: true }] : []));
        const big = `${c.tag} · ${m.gridQuality ?? "grid"}`;
        return (
          <div key={slot} className="cb-gridset" data-grid={c.i + 1}>
            <section className="cb-blk" aria-label="Sent">
              <div className="cb-bhd">
                <span className="cb-bno">1</span>
                <b>Sent{st.grids.length > 1 ? ` · ${c.tag}` : ""}</b>
                <span className="m">The pictures {m.grid} was sent, in this order</span>
                {markOf(slot) ? <span className="ctl">{markOf(slot)}</span> : null}
              </div>
              <SentPics pics={c.pics} onZoom={zp} />
            </section>
            <section className="cb-blk" aria-label="Prompt">
              <div className="cb-bhd">
                <span className="cb-bno">2</span>
                <b>Prompt</b>
                <span className="m">What {m.grid} was told, as sent · {gridAt.replace(`${m.grid} · `, "")}</span>
              </div>
              {b || value ? <EditText base={b} value={value} onChange={setDraft(slot)} label={`${c.tag}: its prompt`} /> : <p className={`cb-bnote${c.state === "failed" ? " bad" : ""}`}>{c.error ?? "Written after the grid's reading."}</p>}
              {changed ? (
                <div className="cb-pft">
                  {ag.why ? <span className="m">{ag.why}</span> : null}
                  <span className="sp" />
                  <button type="button" className="bp-hbtn" onClick={() => setDraft(slot)(b)}>
                    Put it back
                  </button>
                  <button type="button" className="bp-gen cb-make" disabled={!canMake(c) || rm.sending === slot || !!ag.why} title={ag.why ?? `One call to ${ag.name}, cut into its four slides`} onClick={() => void makeAgain({ of: view.id, grid: c.i }, slot, c)} data-make>
                    {rm.sending === slot ? "Sending…" : "Make this grid again"} <span className="pr">≈ {usd(ag.usd)}</span>
                  </button>
                </div>
              ) : null}
            </section>
            <section className="cb-blk" aria-label="The grid">
              <div className="cb-bhd">
                <span className="cb-bno">3</span>
                <b>The {m.gridQuality ?? ""}{m.gridQuality ? " " : ""}grid</b>
                <span className="m">As it came: the original, cut into the four slides</span>
              </div>
              {url ? (
                <button type="button" className="cb-grid4k" data-zoom="" onClick={() => zp(url, [{ url, label: big, made: true }, ...cutPics])} aria-label={`${c.tag}, the picture as it came — open it big`}>
                  {/* the original file, never a preview: the grid as it came */}
                  <Full url={url} />
                </button>
              ) : (
                <p className={`cb-bnote${c.state === "failed" ? " bad" : ""}`}>{c.state === "failed" ? (c.error ?? "Not made") : `${m.grid} is making it`}</p>
              )}
            </section>
            <section className="cb-blk" aria-label="Its four slides" data-grid-cut>
              <div className="cb-bhd">
                <span className="cb-bno">4</span>
                <b>Its four slides</b>
                <span className="m">Top left · top right · bottom left · bottom right</span>
              </div>
              <div className="cb-cut">
                {cut.map((u, k) =>
                  u ? (
                    <button key={k} type="button" className="cb-tile done" data-zoom="" onClick={() => zp(u, [{ url, label: big, made: true }, ...cutPics].filter((p): p is { url: string; label: string; made: boolean } => !!p.url))} aria-label={`${c.tag}, slide ${k + 1} of 4`}>
                      <Pic url={u} />
                    </button>
                  ) : (
                    <span key={k} className={`cb-tile ${c.state === "failed" ? "failed" : "working"}`} aria-label="Not cut yet">
                      {c.state === "failed" ? <span className="cb-x">{Icon.x(18)}</span> : <span className="rs-skel" />}
                    </span>
                  ),
                )}
              </div>
              <p className="cb-bnote" data-grid-saved>
                {CAROUSEL_WORDS.cutSaved}
              </p>
            </section>
          </div>
        );
      }),
    );
  } else if (pick === "split" && st.grids.length) {
    body = flow(
      "split",
      <>
        <div className="cb-bhd top">
          <b>Cut into 4</b>
          <span className="m">A plain crop into four equal panels, each saved as a lossless PNG; nothing resized. Free.</span>
        </div>
        {st.grids.map((c) => {
          const cut = gridPics(c.i);
          const pics = cut.flatMap((u, k) => (u ? [{ url: u, label: `${c.tag} · ${k + 1}/4`, made: true }] : []));
          return (
            <section key={c.i} className="cb-blk" aria-label={c.tag}>
              <div className="cb-bhd">
                <b>{c.tag}</b>
                <span className="m">Top left · top right · bottom left · bottom right</span>
              </div>
              <div className="cb-cut">
                {cut.map((u, k) =>
                  u ? (
                    <button key={k} type="button" className="cb-tile done" data-zoom="" onClick={() => zoomPics(STEP_NAMES.split, "A plain crop, lossless PNG")(u, pics)} aria-label={`${c.tag}, slide ${k + 1} of 4`}>
                      <Pic url={u} />
                    </button>
                  ) : (
                    <span key={k} className="cb-tile failed" aria-label="Not cut">
                      <span className="cb-x">{Icon.x(18)}</span>
                    </span>
                  ),
                )}
              </div>
            </section>
          );
        })}
      </>,
    );
  } else if (wholeFailed)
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
            const slot = slotOfSlide(s);
            const mark = !s.grid || s.grid.panel === 1 ? markOf(slot) : null;
            return (
              <div key={s.i} className="cb-cell">
                <button type="button" data-at={s.i} {...(k === "done" && s.url ? { "data-zoom": "" } : { "aria-disabled": true })} className={`cb-tile ${k}${last === s.i ? " on" : ""}`} onClick={() => zoom(s.i, k === "done" ? s.url : null)} title={t} aria-label={t}>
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
                {mark}
              </div>
            );
          })}
        </div>
      </div>
    );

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
        <button type="button" className="bp-hbtn" onClick={onAgain} disabled={!view} title="Her picture and these positions back in the bar. Nothing is spent until you press Generate.">
          {Icon.undo(12)} Use again
        </button>
      </div>
      <div className={`st-view${view ? " with-info cb-view" : ""}`}>
        {body}
        {view ? <StepsColumn steps={st.steps} pick={pick} onPick={setPick} total={st.total} estimated={st.estimated} running={running} label={`Try ${no}: its steps`} /> : null}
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
