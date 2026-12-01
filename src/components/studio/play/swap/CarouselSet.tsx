"use client";

// The Carousel section of a try's side column (CB1, 2026-12-01 — the owner: "move the carousel to a engine inside image
// studio"): when the try on show is a slide of a Carousel press, its set — "Carousel · 5 slides", the slides' pictures in
// slide order (a running slide at half opacity, a failed one marked; a tap shows that slide's try), Download carousel (one
// zip of the made slides, slide-01.jpg…, the original files) and Again with these slides (the set's source slides back in
// the bar, in order, on the Carousel engine; nothing is spent until Generate). A set whose runs are not all read yet says
// "k of n loaded" and reads the older tries.

import { useState } from "react";
import { Icon } from "@/components/blueprints/bits";
import { toast } from "@/components/ui/feedback";
import { zipFiles } from "@/lib/zip";
import { carouselZipFiles } from "@/lib/studio/carouselEngine";
import { countOf } from "@/lib/studio/characterSwap";
import { Media } from "../shared";

/** one slide as the section shows it: its try's strip key (null = none of its runs is read yet), its state, its picture
 *  (made, else the slide given), whether it is the try on show */
export type SetSlideView = { slide: number; key: string | null; state: "done" | "working" | "failed" | "missing"; url: string | null; result: string | null; on: boolean };

export function CarouselSection({ set, of, slides, loaded, more, reading, onOlder, onShow, onAgain }: {
  /** the set's id (the zip's name) */
  set: string;
  of: number;
  slides: readonly SetSlideView[];
  loaded: number;
  /** older tries may hold the set's other slides */
  more: boolean;
  reading: boolean;
  onOlder: () => void;
  onShow: (key: string) => void;
  onAgain: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const made = slides.filter((s) => s.state === "done" && s.result).map((s) => ({ slide: s.slide, url: s.result! }));
  const download = async () => {
    if (!made.length || busy) return;
    const files = carouselZipFiles(made);
    setBusy(true);
    try {
      const res = await zipFiles(files, `carousel-${set.slice(0, 8)}`);
      if (res.skipped) toast({ kind: "err", title: `${res.skipped} of ${files.length} could not be fetched` });
    } catch (e) {
      toast({ kind: "err", title: "The carousel was not zipped", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="st-infosec cs-set" aria-label={`Carousel: ${countOf(of, "slide")}`}>
      <span className="cs-sethd">
        <span className="k">Carousel · {countOf(of, "slide")}</span>
        {loaded < of ? (
          more ? (
            <button type="button" className="lnk" onClick={onOlder} disabled={reading} title="Read your older tries: the rest of this carousel may be there">
              {reading ? "Reading" : `${loaded} of ${of} loaded · read more`}
            </button>
          ) : (
            <span className="m">{`${loaded} of ${of} loaded`}</span>
          )
        ) : made.length < of ? (
          <span className="m">{`${made.length} of ${of} made`}</span>
        ) : null}
      </span>
      <span className="cs-setrow">
        {slides.map((s) => (
          <button
            key={s.slide}
            type="button"
            className={`th ${s.state}${s.on ? " on" : ""}`}
            onClick={() => s.key && onShow(s.key)}
            disabled={!s.key}
            title={s.state === "missing" ? `Slide ${s.slide}: not loaded yet` : `Slide ${s.slide}${s.state === "failed" ? ": failed" : s.state === "working" ? ": running" : ""}`}
            aria-label={`Slide ${s.slide} of ${of}`}
            aria-current={s.on || undefined}
          >
            {s.url ? <Media url={s.url} kind="image" /> : null}
            {s.state === "failed" ? <span className="x">Failed</span> : null}
            <span className="n">{s.slide}</span>
          </button>
        ))}
      </span>
      <span className="cs-setact">
        <button type="button" className="bp-hbtn" onClick={() => void download()} disabled={!made.length || busy} title={made.length ? `The ${countOf(made.length, "slide")} made, in slide order, as one zip (the original files)` : "No slide is made yet"}>
          {Icon.download(12)} {busy ? "Zipping" : "Download carousel"}
        </button>
        <button type="button" className="bp-hbtn" onClick={onAgain} title="The carousel's slides back in the bar, in order, on the Carousel engine. Nothing is spent until you press Generate.">
          {Icon.undo(12)} Again with these slides
        </button>
      </span>
    </div>
  );
}
