"use client";

// A node on the board (slice U4, 2026-10-07 — design/handoff-workflows-2026-10-07/CHANGES.md "Editor · turn 4", the
// prototype `Workflow Editor v4.dc.html`). Top to bottom: the step disc (mono) + **kind · model** (12.5 / 700 + 500
// --text-2) · the sub line (11, --text-3: what it is / what the model reads) · the rate (mono 10.5) · an LLM / Model node
// before its pick: the 34 px selector with the 1.5 px ring ("Pick a model" / "Search 413 models") · the in-ports · the
// out-ports · "+ n more" · a Workflow node's dashed fold "▸ 6 steps inside" · the MEDIA, always last (r12): a video's
// poster still (VideoStill — hover plays it muted), a picture, a character's face + name chip, the Character helper's
// three role thumbs, text's first two lines, JSON's keys in mono + the first value line, a Model / GPU / Output's still
// with a mono scrim badge ("▶ 0:14 · 480p"). Inputs: no disc, no rate — "input · video" + the Run sheet label.
// Motion (4d, the run view's four states): running = the working tint (GenTint in the source's colours over the source,
// blurred) + a 1.5 px --text ring; done = the media focuses in (blur 10 → 0, opacity .35 → 1, 0.9 s) when it arrives
// while you watch; failed = --bad-tint over the greyed source + "failed · nothing charged" + the reason + "↺ Retry";
// queued = quiet (the media box --surface, the ports dim). Positions and sizes are the canvas's; the geometry is
// layout.ts's (the wires end where it says, nothing is measured).
// RAW (slice S4a, 2026-10-07): a step with its own title leads with it ("Who is who · Gemini 3.8 Flash", "Build the
// who-message") and the kind word opens the sub line ("LLM · reads text · pictures", "Script · JavaScript · 2 in → 1
// out") — graph.ts nodeHead; a script has no media box (its values are in its card).

import { useEffect, useState, type PointerEvent as RPointerEvent } from "react";
import VideoStill from "@/components/ui/VideoStill";
import GenTint from "@/components/studio/GenTint";
import { NEUTRAL_PALETTE, imagePalette } from "@/components/studio/cardTint";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { failedWords, nodeHead, type Motion } from "./graph";
import { InPortRow, OutPortRow, type LinkMark } from "./Port";
import type { MediaSpec, NodeView } from "./useEditorState";

function Chevron() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}
function SearchGlyph() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </svg>
  );
}

/** the source's colours for the working tint (its picture, once per source) */
function usePalette(src: string | null, on: boolean): readonly string[] {
  const [got, setGot] = useState<{ src: string; p: string[] | null } | null>(null);
  useEffect(() => {
    if (!on || !src) return;
    let alive = true;
    void imagePalette(src).then((p) => alive && setGot({ src, p }));
    return () => {
      alive = false;
    };
  }, [src, on]);
  return (got && got.src === src && got.p) || NEUTRAL_PALETTE;
}

function Content({ m, onDuration }: { m: MediaSpec; onDuration?: (src: string, s: number) => void }) {
  switch (m.k) {
    case "video":
      return (
        <>
          <VideoStill src={m.src} poster={m.poster} thumbWidth={400} onDuration={(s) => onDuration?.(m.src, s)} />
          {m.badge && <span className="we-badge">{m.badge}</span>}
        </>
      );
    case "image":
      return (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="we-fill" src={thumbUrl(m.src, 400)} onError={thumbFallback} alt="" loading="lazy" draggable={false} />
          {m.badge && <span className="we-badge">{m.badge}</span>}
        </>
      );
    case "face":
      return (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {m.src && <img className="we-fill" src={thumbUrl(m.src, 400)} onError={thumbFallback} alt="" loading="lazy" draggable={false} />}
          <span className="we-cap">{m.cap}</span>
        </>
      );
    case "thumbs":
      return (
        <span className="we-thumbs">
          {m.srcs.map((s) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={s} src={thumbUrl(s, 200)} onError={thumbFallback} alt="" loading="lazy" draggable={false} />
          ))}
        </span>
      );
    case "text":
      return <span className={`we-mtext${m.mono ? " mono" : ""}`}>{m.text}</span>;
    case "json":
      return (
        <span className="we-mjson">
          <span className="k">{m.keys}</span>
          <span className="l">{m.line}</span>
        </span>
      );
    default:
      return null;
  }
}

function MediaBox({
  view,
  motion,
  onDuration,
  onRetry,
}: {
  view: NodeView;
  motion: Motion | null;
  onDuration?: (src: string, s: number) => void;
  onRetry?: () => void;
}) {
  const m = view.media!;
  const working = motion === "running";
  const failed = motion === "failed";
  const palette = usePalette(view.tintSrc, working);
  // the done reveal: the media arrives while you watch (the motion moved from running to done in this view)
  const [prev, setPrev] = useState<Motion | null>(motion);
  const [reveal, setReveal] = useState(false);
  if (prev !== motion) {
    setPrev(motion);
    setReveal(prev === "running" && motion === "done");
  }
  const src = view.tintSrc;
  return (
    <div className={`we-media${motion === "queued" ? " queued" : ""}`} style={{ height: view.mediaH }}>
      {working || failed ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {src && <img className={`we-src${failed ? " failed" : ""}`} src={thumbUrl(src, 200)} onError={thumbFallback} alt="" draggable={false} />}
          {working && <GenTint palette={palette} stage={3} failed={false} leaving={false} seed={view.id} onGone={() => {}} />}
          {failed && (
            <span className="we-fail">
              <b>{failedWords(view.motion?.usd ?? 0)}</b>
              {view.motion?.error && <span>{view.motion.error}</span>}
              {onRetry && (
                <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={onRetry}>
                  ↺ Retry
                </button>
              )}
            </span>
          )}
        </>
      ) : motion === "queued" || m.k === "tint" ? null : reveal ? (
        <span className="we-focus">
          <Content m={m} onDuration={onDuration} />
        </span>
      ) : (
        <Content m={m} onDuration={onDuration} />
      )}
    </div>
  );
}

export type NodeHandlers = {
  onNodeDown: (e: RPointerEvent, id: string) => void;
  onGripDown: (e: RPointerEvent, id: string) => void;
  onDotDown: (e: RPointerEvent, nodeId: string, dir: "in" | "out", port: string) => void;
  onPick: (id: string) => void;
  onMore: (id: string) => void;
  onFold: (id: string) => void;
  onRetry?: () => void;
  onDuration: (src: string, s: number) => void;
  /** while a wire is drawn: may this port take / give it */
  mark: (nodeId: string, dir: "in" | "out", port: string) => LinkMark;
};

export default function BoardNode({
  view,
  selected,
  dragging,
  flash,
  readOnly,
  linking,
  outputDrop,
  h,
}: {
  view: NodeView;
  selected: boolean;
  dragging: boolean;
  flash: boolean;
  readOnly: boolean;
  linking: boolean;
  /** the Output node while a wire is drawn: "drop here for a new output" */
  outputDrop: LinkMark;
  h: NodeHandlers;
}) {
  const motion = view.motion?.motion ?? null;
  const cls = [
    "we-node",
    view.role === "input" ? "input" : "",
    motion === "running" ? "running" : "",
    motion === "queued" ? "queued" : "",
    selected ? "sel" : "",
    view.bad ? "bad" : "",
    dragging ? "dragging" : "",
    flash ? "flash" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const head = view.head;
  const nh = nodeHead(head);
  return (
    <div
      className={cls}
      style={{ left: view.x, top: view.y, width: view.w, height: view.box.h }}
      data-we-node={view.id}
      onPointerDown={(e) => h.onNodeDown(e, view.id)}
    >
      <div className="we-nhead" title={head.title ? `${head.title} · ${head.kind}${head.model ? ` · ${head.model}` : ""}` : undefined}>
        {view.n > 0 && <span className="we-disc">{view.n}</span>}
        <span className={`we-kind${head.title ? " own" : ""}`}>{nh.lead}</span>
        {nh.model && <span className="we-model">· {nh.model}</span>}
      </div>
      <div className="we-nsub">
        <span>{nh.sub}</span>
      </div>
      {head.rate && <div className="we-nrate">{head.rate}</div>}
      {head.selector && (
        <button type="button" className="we-pick" disabled={readOnly} onPointerDown={(e) => e.stopPropagation()} onClick={() => h.onPick(view.id)}>
          {head.search && <SearchGlyph />}
          <span>{head.selector}</span>
          <Chevron />
        </button>
      )}
      {view.ins.map((p) => (
        <InPortRow key={`i-${p.name}`} nodeId={view.id} p={p} note={view.notes[p.name]} mark={linking ? h.mark(view.id, "in", p.name) : null} readOnly={readOnly} onDotDown={h.onDotDown} />
      ))}
      {view.outs.map((p) => (
        <OutPortRow key={`o-${p.name}`} nodeId={view.id} p={p} mark={linking ? h.mark(view.id, "out", p.name) : null} onDotDown={h.onDotDown} />
      ))}
      {view.role === "output" ? (
        <div className={`we-drop${outputDrop === "ok" ? " ok" : ""}`} data-we-port="in" data-node={view.id} data-port="">
          {linking && outputDrop === "ok" ? "drop it here · a new output" : view.ins.length ? "drag a port here for another" : "drag a port here"}
        </div>
      ) : (
        (view.more > 0 || view.expanded) && (
          <button type="button" className="we-more" onPointerDown={(e) => e.stopPropagation()} onClick={() => h.onMore(view.id)}>
            {view.expanded ? "fewer" : `+ ${view.more} more`}
          </button>
        )
      )}
      {view.fold && (
        <>
          <button type="button" className={`we-fold${view.fold.open ? " open" : ""}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => h.onFold(view.id)}>
            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
              <path d="M9 6l6 6-6 6" />
            </svg>
            <span>
              <span className="num">{view.fold.count}</span> {view.fold.count === 1 ? "step" : "steps"} inside
            </span>
          </button>
          {view.fold.open &&
            view.fold.lines.map((l, i) => (
              <div key={i} className="we-foldrow">
                {l}
              </div>
            ))}
        </>
      )}
      {view.media && <MediaBox view={view} motion={motion} onDuration={h.onDuration} onRetry={motion === "failed" ? h.onRetry : undefined} />}
      {!readOnly && (
        <span className="we-grip" title="Drag to resize" onPointerDown={(e) => h.onGripDown(e, view.id)}>
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden>
            <path d="M9 3L3 9 M9 6.5L6.5 9" />
          </svg>
        </span>
      )}
    </div>
  );
}
