"use client";

// MF1 (2026-12-11 — the owner: "we just need a better ui more separating the generation and original, it can still be in
// lightbox maybe"): what the use badge opens. A Lightbox-framed view in two parts: the ORIGINAL on the left, alone, and
// everything MADE FROM IT on the right as a grid, newest first. A click on the original opens THE Lightbox on it (the
// shared rule); a click on a generation opens THE Lightbox on it Side by side with the original, its arrows walking the
// generations only. Closing the Lightbox comes back here; esc here closes.
// AM2 (2026-12-14 — Adam judges here what is good and what to make again): an output in a folder of her tree says
// "Saved" (savedMarks.ts) and the header counts them; a tile says who, then what made it on its own line, whole (the
// Studio's engine when the run came from the Studio: OriginalBox.tsx MadeItem).
// BY1 (2026-12-18 — the owner: "we dont see who made the reel in lightbox"): an opened generation's last Info row says who
// made it, "By | Simon · 17 Dec" (team mode only, as the Feed's — rowMakers.ts useByOf).

import { useEffect, useMemo, useRef, useState } from "react";
import Lightbox from "@/components/lightbox/Lightbox";
import type { LbItem } from "@/components/lightbox/lightboxModel";
import { Icon } from "@/components/blueprints/bits";
import VideoStill from "@/components/ui/VideoStill";
import { lightboxItemsOf, rowIdOf } from "@/components/feed/feedItems";
import { useByOf } from "@/components/feed/rowMakers";
import { displayUrl, thumbFallback, thumbUrl } from "@/lib/thumb";
import type { MadeItem } from "./OriginalBox";
import { useSavedOutputs } from "./savedMarks";
import "@/components/lightbox/lightbox.css";
import "./originals.css";

export const MF_COPY = {
  title: "Made from this",
  original: "Original",
  made: (n: number | null, saved = 0) => ["Made from it", ...(n === null ? [] : [n.toLocaleString("en-US")]), ...(n && saved ? [`${saved.toLocaleString("en-US")} saved`] : [])].join(" · "),
  saved: "Saved",
  reading: "Reading what was made from it",
  none: "Nothing finished was made from it yet.",
  close: "Close",
  openOriginal: "Open the original",
  openMade: "Open beside the original",
  slides: (n: number) => `The first of ${n} pictures · open to see all`,
};

const NO_OUTS: MadeItem[] = [];
const dayOf = (at: number) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** what made it: the Studio's engine ("Krea 2"), else the workflow's or the model's name */
const engineOf = (it: MadeItem) => it.engine || it.name;
/** what a generation's tile says: who is in it and what made it ("Aria · Krea 2") */
const captionOf = (it: MadeItem) => [it.names.join(", "), engineOf(it)].filter(Boolean).join(" · ");

export default function OriginalFamily({
  original,
  outs,
  where,
  onClose,
}: {
  /** the original as the Lightbox shows it (a reel, or a post's pictures — the first is shown) */
  original: LbItem[];
  /** what was made from it, newest first; null = still reading */
  outs: MadeItem[] | null;
  /** the original's line ("@handle · 1/7") */
  where: string;
  onClose: () => void;
}) {
  // the Lightbox over this view: which set it walks, and the open item
  const [lb, setLb] = useState<{ set: "original" | "made"; key: string } | null>(null);
  const byOf = useByOf(outs ?? NO_OUTS);
  const made = useMemo(() => (outs ? lightboxItemsOf(outs, outs, byOf).map((x) => (x.sources.length ? { ...x, pair: true as const } : x)) : []), [outs, byOf]);
  const saved = useSavedOutputs(outs);
  const head = original[0];
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (lb) return; // the Lightbox owns the keys while it is open
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lb, onClose]);

  if (!head) return null;
  const label = MF_COPY.made(outs === null ? null : outs.length, outs?.filter((it) => saved.has(rowIdOf(it))).length);
  return (
    <>
      <div className="mf-root" role="dialog" aria-modal="true" aria-label={MF_COPY.title} tabIndex={-1} ref={rootRef} data-made-from="" onClick={onClose}>
        <div className="mf-top" onClick={(e) => e.stopPropagation()}>
          <span className="t">{MF_COPY.title}</span>
          <span className="meta">{where}</span>
          <span className="sp" />
          <button type="button" className="mf-x" title={MF_COPY.close} aria-label={MF_COPY.close} onClick={onClose}>
            {Icon.x(12)}
          </button>
        </div>
        <div className="mf-body" onClick={(e) => e.stopPropagation()}>
          <section className="mf-orig" aria-label={MF_COPY.original}>
            <div className="mf-lab">{MF_COPY.original}</div>
            <button type="button" className="mf-om" title={MF_COPY.openOriginal} aria-label={MF_COPY.openOriginal} onClick={() => setLb({ set: "original", key: head.key })} data-mf-original="">
              {head.video ? (
                  // the reel plays here, quiet, as the page's tiles do on hover — its own file, never a re-encode
                  <video className="m" src={head.url} poster={head.poster ?? undefined} muted loop playsInline autoPlay preload="metadata" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element -- own-storage pictures use Cloudflare Image Transformations
                  <img className="m" src={head.display ?? displayUrl(head.url)} alt="" decoding="async" draggable={false} onError={thumbFallback} />
                )}
            </button>
            {original.length > 1 && <div className="mf-who">{MF_COPY.slides(original.length)}</div>}
          </section>
          <section className="mf-made" aria-label={label}>
            <div className="mf-lab">
              {Icon.spark(12)}
              {label}
            </div>
            {outs === null ? (
              <div className="mf-grid" aria-busy="true" aria-label={MF_COPY.reading}>
                {Array.from({ length: 6 }, (_, i) => (
                  <span className="mf-tile sk" key={i} />
                ))}
              </div>
            ) : outs.length === 0 ? (
              <div className="mf-none">{MF_COPY.none}</div>
            ) : (
              <div className="mf-grid">
                {outs.map((it) => {
                  const kept = saved.has(rowIdOf(it));
                  const who = it.names.join(", ");
                  const words = `${captionOf(it)} · ${dayOf(it.at)}${kept ? ` · ${MF_COPY.saved}` : ""}`;
                  return (
                    <button type="button" key={it.key} className="mf-tile" title={words} aria-label={`${MF_COPY.openMade}: ${words}`} onClick={() => setLb({ set: "made", key: it.key })} data-mf-made={it.key}>
                      {it.video ? (
                        <VideoStill src={it.url ?? ""} thumbWidth={400} hoverPlay className="m" />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element -- own-storage pictures use Cloudflare Image Transformations
                        <img className="m" src={thumbUrl(it.url ?? "", 400)} alt="" loading="lazy" decoding="async" draggable={false} onError={thumbFallback} />
                      )}
                      {it.video && <span className="vid">{Icon.play(10)}</span>}
                      {kept && (
                        <span className="sv" data-mf-saved="">
                          {Icon.check(10)}
                          {MF_COPY.saved}
                        </span>
                      )}
                      <span className={`cap${who ? "" : " anon"}`}>
                        {who && <span className="a">{who}</span>}
                        <span className="d">{dayOf(it.at)}</span>
                        <span className="e">{engineOf(it)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
      <Lightbox items={lb?.set === "made" ? made : original} openKey={lb?.key ?? null} onOpen={(key) => setLb(key ? { set: lb?.set ?? "made", key } : null)} />
    </>
  );
}
