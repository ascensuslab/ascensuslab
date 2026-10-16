"use client";

// The per-slot picker of "Do manually" (slice M1, 2026-10-16 — the brief §2 "Per-slot picker"): beside every reference
// file of a hand-off (an image, the clip, a sound) a small button under the thumb — the slot's role ("Face ▾") and the
// file's name — that opens the role's choices: her pictures for that role (the ★ default, the alternatives with their
// for_use tag), for the clip the reel's clip, then "Library…" (the Library window — pictures only) and "Upload". Desktop:
// a menu on the popup glass, placed fixed under the button (the panel's body scrolls); phone: a bottom sheet.
// The data is manualView.slotInfoOf's; this file only draws it.

import { useEffect, useRef, useState } from "react";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import Sheet from "@/components/shell/Sheet";
import { MANUAL_COPY, type SlotInfo } from "@/components/playground/manualView";

export type SlotActions = {
  onPick: (url: string) => void;
  onLibrary: () => void;
  onUpload: (file: File) => void;
};

function Caret() {
  return (
    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

/** the list (pure render — the goldens draw it): the options, then Library… and Upload */
export function SlotMenuView({ slot, onPick, onLibrary, onUpload, phone = false }: { slot: SlotInfo; onPick: (url: string) => void; onLibrary: () => void; onUpload: () => void; phone?: boolean }) {
  return (
    <div className={`pg-slotlist${phone ? " phone" : ""}`} role="listbox" aria-label={MANUAL_COPY.pickFor(slot.label.toLowerCase())} data-slot-menu={slot.role}>
      {slot.options.map((o) => (
        <button key={o.key} type="button" role="option" aria-selected={o.on} className={`opt${o.on ? " on" : ""}`} onClick={() => onPick(o.url)} data-slot-opt={o.key}>
          {slot.role === "video" ? (
            <span className="th v" aria-hidden />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="th" src={thumbUrl(o.url, 64)} alt="" draggable={false} onError={thumbFallback} />
          )}
          <span className="tx">
            <span className="n">{o.label}</span>
            {(o.star || o.tag) && (
              <span className="m">
                {o.star && (
                  <span className="star" title={MANUAL_COPY.starTip}>
                    {MANUAL_COPY.star} {MANUAL_COPY.starTip}
                  </span>
                )}
                {o.tag && <span className="tag">{o.tag}</span>}
              </span>
            )}
          </span>
        </button>
      ))}
      {slot.options.length > 0 && (slot.library || slot.upload) && <span className="sep" aria-hidden />}
      {slot.library && (
        <button type="button" className="act" onClick={onLibrary} data-slot-library>
          {MANUAL_COPY.library}
        </button>
      )}
      {slot.upload && (
        <button type="button" className="act" onClick={onUpload} data-slot-upload>
          {MANUAL_COPY.upload}
        </button>
      )}
    </div>
  );
}

/** the button under a thumb + its menu / sheet */
export default function SlotPicker({ slot, phone, accept, onPick, onLibrary, onUpload }: { slot: SlotInfo; phone: boolean; accept: string } & SlotActions) {
  const btn = useRef<HTMLButtonElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [at, setAt] = useState<{ top: number; left: number; up: boolean } | null>(null);
  const [sheet, setSheet] = useState(false);
  const close = () => {
    setAt(null);
    setSheet(false);
  };
  useEffect(() => {
    if (!at) return;
    const since = Date.now();
    const onScroll = () => Date.now() - since > 250 && setAt(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setAt(null);
      }
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t?.closest?.(".pg-slotmenu") && !btn.current?.contains(t)) setAt(null);
    };
    const onResize = () => setAt(null);
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("resize", onResize);
    document.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("scroll", onScroll, true);
    };
  }, [at]);
  const open = () => {
    if (phone) return setSheet(true);
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const up = window.innerHeight - r.bottom < 300;
    setAt({ top: up ? r.top - 4 : r.bottom + 4, left: Math.min(r.left, window.innerWidth - 288), up });
  };
  const pick = (url: string) => {
    close();
    onPick(url);
  };
  const lib = () => {
    close();
    onLibrary();
  };
  const up = () => {
    close();
    file.current?.click();
  };
  const list = <SlotMenuView slot={slot} phone={phone} onPick={pick} onLibrary={lib} onUpload={up} />;
  return (
    <>
      <button
        ref={btn}
        type="button"
        className="pg-slotbtn"
        aria-haspopup="listbox"
        aria-expanded={!!at || sheet}
        title={`${MANUAL_COPY.pickFor(slot.label.toLowerCase())} · ${slot.name}`}
        onClick={() => (at ? setAt(null) : open())}
        data-slot={slot.role}
      >
        <span className="r">{slot.label}</span>
        <Caret />
      </button>
      <span className="pg-slotnm" title={slot.name}>
        {slot.name}
      </span>
      <input
        ref={file}
        type="file"
        hidden
        accept={accept || undefined}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onUpload(f);
        }}
      />
      {at && (
        <div className="pg-menu pg-slotmenu hl-pop" style={{ left: at.left, ...(at.up ? { bottom: window.innerHeight - at.top } : { top: at.top }) }}>
          {list}
        </div>
      )}
      {sheet && (
        <Sheet title={MANUAL_COPY.pickFor(slot.label.toLowerCase())} onClose={() => setSheet(false)}>
          {list}
        </Sheet>
      )}
    </>
  );
}
