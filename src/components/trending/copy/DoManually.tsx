"use client";

// "Do manually…" — the lightbox's second making row, Trending only (slice M1, 2026-10-16 — the brief §1; Daniel: "when
// you click on the video there is now Copy this reel, Download original, Open original, Copy id — we also need Do
// manually"). A row under Copy this reel… (outline, 30 high like Download original; the sliders glyph). Click → a compact
// popover in the H2 picker's style (the Copy sheet's character chips and segmented control): the character (the For
// row's choice preselected; the user's characters as chips) and the model — Wan 3.0 · Seedance 2.5 (the two
// reference-to-video models; default Wan). Confirm → /playground/<model id>?clip=<reel id>&character=<character id>
// (manualView.manualHref): the Playground opens with the clip and her pictures in the slots. Nothing is spent here.
// Desktop: the popover on the popup glass, portalled to the body (the rail has its own backdrop blur — a popup never sits
// inside one), placed beside the row; Esc / a click outside closes it (the lightbox's own keys wait — data-mk-manual).
// Phone: the row in the details sheet (48 outline) opens a bottom sheet with the same content.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { SheetView } from "@/components/shell/Sheet";
import { MANUAL_COPY, MANUAL_MODELS, manualHref, type ManualKey } from "@/components/playground/manualView";
import type { Making } from "@/components/trending/copy/TrendingMaking";

/** the sliders glyph (the row's icon) */
export function SlidersGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
      <circle cx="16" cy="6" r="2" />
      <circle cx="10" cy="12" r="2" />
      <circle cx="18" cy="18" r="2" />
    </svg>
  );
}

/** the popover's / the sheet's content (pure render: the goldens draw it) */
export function ManualPickView({ m, charId, model, onChar, onModel, onCancel, onOpen, phone = false }: {
  m: Pick<Making, "forChoices">;
  charId: string | null;
  model: ManualKey;
  onChar: (id: string) => void;
  onModel: (k: ManualKey) => void;
  onCancel: () => void;
  onOpen: () => void;
  phone?: boolean;
}) {
  const chars = m.forChoices;
  return (
    <div className={`mk-man-body${phone ? " phone" : ""}`}>
      {!phone && (
        <div className="mk-man-hd">
          <span className="t">{MANUAL_COPY.popTitle}</span>
          <span className="s">{MANUAL_COPY.popSub}</span>
        </div>
      )}
      {phone && <span className="mk-man-sub">{MANUAL_COPY.popSub}</span>}
      <span className="cs-lab">{MANUAL_COPY.character}</span>
      {chars.length ? (
        <div className="cs-chars" role="radiogroup" aria-label={MANUAL_COPY.character}>
          {chars.map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={c.id === charId} className={c.id === charId ? "on" : undefined} onClick={() => onChar(c.id)} data-man-char={c.id}>
              {c.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl(c.avatar, 64)} alt="" onError={thumbFallback} />
              ) : (
                <span className="av" />
              )}
              {c.name}
            </button>
          ))}
        </div>
      ) : (
        <span className="cs-mhint">{MANUAL_COPY.noCharacters}</span>
      )}
      <span className="cs-lab">{MANUAL_COPY.model}</span>
      <div className="cs-seg mk-man-seg" role="radiogroup" aria-label={MANUAL_COPY.model}>
        {MANUAL_MODELS.map((x) => (
          <button key={x.key} type="button" role="radio" aria-checked={x.key === model} className={x.key === model ? "on" : undefined} onClick={() => onModel(x.key)} data-man-model={x.key}>
            {x.label}
          </button>
        ))}
      </div>
      <div className="mk-man-ft">
        {!phone && (
          <button type="button" className="cs-ol" onClick={onCancel}>
            {MANUAL_COPY.cancel}
          </button>
        )}
        <button type="button" className="mk-man-go" disabled={!charId} onClick={onOpen} data-man-open>
          {MANUAL_COPY.open}
        </button>
      </div>
    </div>
  );
}

/** the row's state: open, the picks (the For row's character preselected), confirm = the hand-off */
function useManual(m: Making) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [charPick, setCharPick] = useState<string | null>(null);
  const [model, setModel] = useState<ManualKey>("wan");
  const charId = charPick && m.forChoices.some((c) => c.id === charPick) ? charPick : (m.forChar?.id ?? m.forChoices[0]?.id ?? null);
  const go = () => {
    if (!m.reel || !charId) return;
    setOpen(false);
    router.push(manualHref(model, m.reel.id, charId));
  };
  return { open, setOpen, charId, setCharPick, model, setModel, go };
}

/** desktop: the rail's row + the popover */
export function DoManuallyRow({ m }: { m: Making }) {
  const s = useManual(m);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ right: number; bottom: number } | null>(null);
  const { open, setOpen } = s;
  useLayoutEffect(() => {
    if (!open) return;
    const r = btn.current?.getBoundingClientRect();
    // beside the rail, its foot level with the row (the rail is 260 wide on the right)
    if (r) queueMicrotask(() => setAt({ right: Math.max(8, window.innerWidth - r.left + 8), bottom: Math.max(8, window.innerHeight - r.bottom) }));
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node | null;
      if (t && !pop.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("mousedown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("mousedown", onDown, true);
    };
  }, [open, setOpen]);
  return (
    <>
      <button ref={btn} type="button" className="dl ol mk-man" title={MANUAL_COPY.doManuallyTip} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)} data-do-manually>
        <SlidersGlyph size={13} />
        {MANUAL_COPY.doManually}
      </button>
      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={pop}
            className="mk-man-pop hl-pop"
            role="dialog"
            aria-label={MANUAL_COPY.popTitle}
            data-mk-manual
            style={at ? { right: at.right, bottom: at.bottom } : { visibility: "hidden" }}
            onClick={(e) => e.stopPropagation()}
          >
            <ManualPickView m={m} charId={s.charId} model={s.model} onChar={s.setCharPick} onModel={s.setModel} onCancel={() => setOpen(false)} onOpen={s.go} />
          </div>,
          document.body,
        )}
    </>
  );
}

/** phone: the details sheet's row + the bottom sheet */
export function DoManuallyPhone({ m }: { m: Making }) {
  const s = useManual(m);
  return (
    <>
      <button type="button" className="ol big mk-man" onClick={() => s.setOpen(true)} data-do-manually>
        <SlidersGlyph size={16} />
        {MANUAL_COPY.doManually}
      </button>
      {s.open &&
        typeof document !== "undefined" &&
        createPortal(
          // over the lightbox (z 40): the sheet's own scrim and glass inside a fixed layer of its own
          <div className="mk-man-sheet" data-mk-manual onClick={(e) => e.stopPropagation()}>
            <SheetView title={MANUAL_COPY.popTitle} onClose={() => s.setOpen(false)} closeLabel={MANUAL_COPY.cancel} done={MANUAL_COPY.cancel}>
              <ManualPickView phone m={m} charId={s.charId} model={s.model} onChar={s.setCharPick} onModel={s.setModel} onCancel={() => s.setOpen(false)} onOpen={s.go} />
            </SheetView>
          </div>,
          document.body,
        )}
    </>
  );
}
