"use client";

// CT2a — the feature's two small pieces (CT3: the mark is the Ascensus mark, and opens its details).
//   CtMark          a tile's mark (CT3, docs/changes/2026-12-05-ct3-export-mark.md): the brand mark (shell/BrandMark — never
//                   a copy of the art) in a small dark chip — in the CT ("2/4" beside it when only some of a post's
//                   files are), "Sending…" with the mark dimmed, the mark + a red dot when a copy failed. A press opens
//                   the details (AnchoredPop: model, added by, added; Try again when failed; CT8: "Open in the Content
//                   Tracker" when the file is done and the CT gave its https link) — never the lightbox, never
//                   the selection. `variant` "tile" (absolute, top-right) · "inline" · "button" (the lightbox's quiet row)
//   CtSendButton    "Send to Content Tracker" — `variant` "tool" = the set bar's icon button (Saved's tools pill: .ib on
//                   the desktop, .sec in the phone's bar), "quiet" = a quiet button (the lightbox's top row). When every
//                   file is already in the CT it reads "In Content Tracker" and is inert. CT4: the "tool" wears the
//                   Ascensus mark (not the tray, taken for "share"); every button carries its hover explanation
//                   (CT_HINTS, drawn by ui/HoverTips where the page mounts it).
// Render neither when useCtGate().connected is false.

import { Fragment, useMemo, useRef, useState, type MouseEvent, type RefObject, type SyntheticEvent } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { BrandMark } from "@/components/shell/BrandMark";
import { CT_HINTS, CT_UI_COPY, ctCountOf, ctDetailsOf, type CtMarkInfo } from "@/lib/ctExport/ui";
import { tipAttrs } from "@/components/ui/HoverTips";

/** a mark as a page hands it to a tile / the lightbox: the files' state + the send again of the failed ones */
export type CtTileMark = CtMarkInfo & { retry?: () => void };

const stop = (e: SyntheticEvent) => e.stopPropagation();
const titleOf = (m: CtMarkInfo): string => (m.state === "done" ? CT_UI_COPY.markDone : m.state === "sending" ? CT_UI_COPY.markSending : CT_UI_COPY.markFailed);

/** the CT glyph: a tray with an arrow going up into it (send) or a tick in it (in the CT) */
export function CtGlyph({ size = 14, done = false }: { size?: number; done?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
      {done ? <path d="M8 9.5l3 3 5-6" /> : <path d="M12 15V4M7.5 8.5L12 4l4.5 4.5" />}
    </svg>
  );
}

export function CtMark({ mark, inline = false, variant }: { mark: CtTileMark | null | undefined; inline?: boolean; variant?: "tile" | "inline" | "button" }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  if (!mark) return null;
  const v = variant ?? (inline ? "inline" : "tile");
  const words = titleOf(mark);
  const count = ctCountOf(mark);
  const label = count ? `${words} · ${count}` : words;
  const press = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setOpen((o) => !o);
  };
  const common = {
    ref,
    type: "button" as const,
    title: label,
    "aria-haspopup": "dialog" as const,
    "aria-expanded": open,
    "data-ct-mark": mark.state,
    onPointerDown: stop,
    onKeyDown: stop,
    onClick: press,
    ...tipAttrs(mark.state === "done" ? CT_HINTS.markDone : mark.state === "sending" ? CT_HINTS.markSending : CT_HINTS.markFailed),
  };
  const glyph = (
    <span className="mk">
      <BrandMark size={12} />
      {mark.failed > 0 && <span className="dot" aria-hidden="true" />}
    </span>
  );
  return (
    <>
      {v === "button" ? (
        <button {...common} className={`ct-lbbtn ct-mkbtn ${mark.state}`}>
          {glyph}
          {mark.state === "done" ? CT_UI_COPY.inCt : mark.state === "sending" ? CT_UI_COPY.sending : CT_UI_COPY.copyFailed}
          {count && <span className="n">{count}</span>}
        </button>
      ) : (
        <button {...common} className={`ct-mark ${mark.state}${v === "inline" ? " inline" : ""}`} aria-label={label}>
          {glyph}
          {count && <span className="n">{count}</span>}
          {mark.state === "sending" && <span className="w">{CT_UI_COPY.sending}</span>}
        </button>
      )}
      <CtDetailsPop anchor={ref} open={open} onClose={() => setOpen(false)} mark={mark} />
    </>
  );
}

/** the mark's details — the popup glass under the mark; an outside press or Esc closes it. Its presses stay inside
 *  (the popup is portalled, but React bubbles through the tile: stopped here so the tile never opens nor picks) */
function CtDetailsPop({ anchor, open, onClose, mark }: { anchor: RefObject<HTMLButtonElement | null>; open: boolean; onClose: () => void; mark: CtTileMark }) {
  const d = useMemo(() => (open ? ctDetailsOf(mark) : null), [open, mark]);
  return (
    <AnchoredPop anchor={anchor} open={open} onClose={onClose} align="right" className="ct-pop" role="dialog" label={CT_UI_COPY.details}>
      {d && (
        <div className="ct-pop-in" onClick={stop} onKeyDown={stop} onDoubleClick={stop}>
          <div className="ct-pop-h">
            <span className={`ct-pop-mk ${mark.state}`} aria-hidden="true">
              <BrandMark size={12} />
            </span>
            <span className="t">{d.title}</span>
          </div>
          {d.files && <div className="ct-pop-files">{d.files}</div>}
          {d.blocks.map((b, i) => (
            <div className="ct-pop-b" key={b.head ?? i}>
              {b.head && <div className="hd">{b.head}</div>}
              <dl>
                {b.rows.map((r) => (
                  <Fragment key={r.label}>
                    <dt>{r.label}</dt>
                    <dd>{r.value}</dd>
                  </Fragment>
                ))}
              </dl>
              {b.openUrl && (
                <a className="ct-lbbtn ct-pop-open" href={b.openUrl} target="_blank" rel="noopener noreferrer" title={CT_HINTS.openInCt.say} {...tipAttrs(CT_HINTS.openInCt)}>
                  {CT_UI_COPY.openInCt}
                </a>
              )}
            </div>
          ))}
          {d.reason && (
            <p className="ct-pop-why">
              {d.reason}
              {d.reasonDetail && <span className="x">{d.reasonDetail}</span>}
            </p>
          )}
          {d.retry && mark.retry && (
            <button
              type="button"
              className="ct-lbbtn ct-pop-retry"
              onClick={() => {
                onClose();
                mark.retry?.();
              }}
            >
              {CT_UI_COPY.tryAgain}
            </button>
          )}
        </div>
      )}
    </AnchoredPop>
  );
}

export function CtSendButton({ onSend, state = null, busy = false, disabled = false, variant = "quiet", phone = false, pill = false }: {
  onSend: (e: MouseEvent<HTMLButtonElement>) => void;
  /** the files' mark (CT3): the "tool" is inert when every file is in the CT; the "quiet" one shows the mark and opens
   *  its details once any file is in the CT, on its way, or failed */
  state?: CtTileMark | null;
  /** a send running */
  busy?: boolean;
  disabled?: boolean;
  variant?: "tool" | "quiet";
  phone?: boolean;
  /** CT5: the "tool" inside Saved's tools pill (its `.ib`, widened for the words); else the Feed's `.ln` */
  pill?: boolean;
}) {
  const done = state?.state === "done" && state.inCt === state.total;
  if (variant === "quiet" && state) return <CtMark mark={state} variant="button" />;
  const label = done ? CT_UI_COPY.inCt : CT_UI_COPY.send;
  const off = disabled || busy || done;
  const click = off ? undefined : onSend;
  if (variant === "tool") {
    return (
      <button type="button" className={phone ? "sec" : pill ? "ib ct-tool" : "ln ct-tool"} aria-label={label} title={label} aria-disabled={off} aria-busy={busy || undefined} onClick={click} data-ct-send={done ? "done" : "send"} {...tipAttrs(done ? CT_HINTS.sendSetDone : CT_HINTS.sendSet)}>
        <BrandMark size={phone ? 18 : pill ? 16 : 14} />
        {/* CT5 (Adam: "I want to see the option"): the mark + the words on desktop; the phone's bar stays icons (its neighbours') */}
        {!phone && <span className="t">{label}</span>}
      </button>
    );
  }
  return (
    <button type="button" className="ct-lbbtn" aria-disabled={off} aria-busy={busy || undefined} title={label} onClick={click} data-ct-send={done ? "done" : "send"} {...tipAttrs(done ? CT_HINTS.sendSetDone : CT_HINTS.sendOne)}>
      <CtGlyph size={13} done={done} />
      {label}
    </button>
  );
}
