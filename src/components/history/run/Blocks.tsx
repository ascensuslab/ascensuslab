"use client";

// The run view's typed blocks, drawn (slice U2, 2026-10-12 — round 7 CHANGES §7 "Run view › Blocks"): key / value rows
// (≥ 30 px, the key 120 px), files (84 × 149, the @tag the prompt uses top-left, the caption under), text boxes (prose
// 13 px / JSON 11.5 mono, pre-wrap, each with its max height, scrolling inside), the error block (the head in red, the
// line, what it was doing), a finished step's media (opens the lightbox) and a plain note. Markup only — RunView.tsx
// wires it; scripts/runs-ui-golden.mts renders it to a string. The values are Run.dc.html's (run.css).

import VideoStill from "@/components/ui/VideoStill";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { stillOf } from "@/components/history/historyModel";
import type { Block, FileCard } from "@/components/history/run/runViewModel";

function FileThumb({ f }: { f: FileCard }) {
  return (
    <span className="rv-fthumb">
      {f.video ? (
        <VideoStill src={f.url} thumbWidth={200} hoverPlay={false} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumbUrl(f.url, 200)} onError={thumbFallback} alt={f.cap} style={{ objectPosition: f.pos }} loading="lazy" />
      )}
      {f.tag && <span className="tag">{f.tag}</span>}
    </span>
  );
}

/** one typed block (CHANGES §7 "Blocks") */
/** a file on the phone: 112 px tall at its real shape (the still's own shape — the img's width follows), the tag at inset 4 */
function PhoneFile({ f }: { f: FileCard }) {
  return (
    <span className="rvp-fthumb">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={thumbUrl(stillOf(f.url) ?? f.url, 200)} onError={thumbFallback} alt={f.cap} loading="lazy" />
      {f.tag && <span className="tag">{f.tag}</span>}
    </span>
  );
}

export function BlockView({ b, onMedia, phone = false }: { b: Block; onMedia?: (url: string) => void; phone?: boolean }) {
  return (
    <div className="rv-blk" data-block={b.type}>
      {b.title && <span className="bt">{b.title}</span>}
      {b.type === "kv" && (
        <div className="rv-kv">
          {b.rows.map((r, i) => (
            <div key={i} className="r">
              <span className="k">{r.k}</span>
              <span className="v">{r.v}</span>
            </div>
          ))}
        </div>
      )}
      {b.type === "files" && (
        <div className="rv-files">
          {b.files.map((f, i) => (
            <div key={`${f.url}:${i}`} className="rv-file" title={f.url}>
              {phone ? <PhoneFile f={f} /> : <FileThumb f={f} />}
              <span className="cap">{f.cap}</span>
            </div>
          ))}
        </div>
      )}
      {b.type === "media" && (
        <div className="rv-media">
          {b.files.map((f, i) => (
            <button key={`${f.url}:${i}`} type="button" className="m" onClick={() => onMedia?.(f.url)} title={f.cap}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(stillOf(f.url) ?? f.url, 400)} onError={thumbFallback} alt={f.cap} />
            </button>
          ))}
        </div>
      )}
      {b.type === "text" && (
        <div className={`rv-text${b.mono ? " mono" : ""}`} style={phone ? undefined : { maxHeight: b.maxH }} tabIndex={0}>
          {b.text}
        </div>
      )}
      {b.type === "error" && (
        <div className="rv-err">
          <span className="h">{b.head}</span>
          <span className="l">{b.line}</span>
          {b.sub && <span className="s">{b.sub}</span>}
        </div>
      )}
      {b.type === "note" && <span className="rv-note">{b.text}</span>}
    </div>
  );
}

