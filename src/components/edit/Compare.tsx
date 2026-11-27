"use client";

// A result over its original: one box, the result on the right of the line and the original on the left; drag (or tap)
// anywhere to move the line, ← → move it from the keyboard. Without an original it is the result alone.

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useFit, useNaturalSize } from "./useFit";

export default function Compare({ before, after }: { before: string | null; after: string }) {
  const [pos, setPos] = useState(0.5);
  const [drag, setDrag] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const nat = useNaturalSize(after);
  const box = useFit(stage, nat ? nat.w / nat.h : null);

  const at = (e: ReactPointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPos(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)));
  };
  return (
    <div className="ed-stage" ref={stage}>
      {!nat || !box ? (
        <span className="ed-pic wait">
          <span className="rs-skel" />
        </span>
      ) : (
        <span
          className={`ed-pic ed-cmp${before ? "" : " solo"}`}
          style={{ width: box.w, height: box.h }}
          role={before ? "slider" : undefined}
          aria-label={before ? "Original and result: move the line" : undefined}
          aria-valuemin={before ? 0 : undefined}
          aria-valuemax={before ? 100 : undefined}
          aria-valuenow={before ? Math.round(pos * 100) : undefined}
          tabIndex={before ? 0 : undefined}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setPos((p) => Math.max(0, p - 0.05));
            if (e.key === "ArrowRight") setPos((p) => Math.min(1, p + 0.05));
          }}
          onPointerDown={(e) => {
            if (!before) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            setDrag(true);
            at(e);
          }}
          onPointerMove={(e) => drag && at(e)}
          onPointerUp={() => setDrag(false)}
          onPointerCancel={() => setDrag(false)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={after} alt="Result" draggable={false} />
          {before ? (
            <>
              <span className="bf" style={{ clipPath: `inset(0 ${(1 - pos) * 100}% 0 0)` }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={before} alt="Original" draggable={false} />
              </span>
              <span className="ln" style={{ left: `${pos * 100}%` }}>
                <span className="kn" aria-hidden>
                  ‹ ›
                </span>
              </span>
              <span className="tg l">Original</span>
              <span className="tg r">Result</span>
            </>
          ) : null}
        </span>
      )}
    </div>
  );
}
