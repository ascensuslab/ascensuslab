"use client";

// CT4 (2026-12-05, docs/changes/2026-12-05-ct4-confirm-and-hints.md) — the hover explanations of a page's buttons, drawn
// once per page: `<HoverTips />` watches the document for an element carrying `data-tip` (its name) and `data-tip-say`
// (one plain sentence) — `tipAttrs({ name, say })` writes both — and shows them on the popup glass (.hl-pop .ui-tip, the
// Studio's shape tip look: playground.css .st-tip), above the button (below when there is no room), never over it.
//   · a mouse: after 300 ms of hover; a touch or a pen: never (nothing covers the next tap)
//   · the keyboard: at once on a :focus-visible focus
//   · gone on leave, blur, a press, Esc, a scroll or a resize; it never takes a pointer
//   · the button's native `title` is set aside while the tip shows (no double tooltip) and put back after; pages that do
//     not mount HoverTips keep their native titles untouched. `aria-label`s are never touched; the tip is
//     `role="tooltip"` and the button's `aria-describedby` while it shows.
// Used on Saved and the Feed (their pages import ui/hoverTip.css).
// RD1s (2026-12-06): near the viewport's right edge the tip keeps its width (.ui-tip width:max-content) and lines its
// right edge up with the button's right edge instead of centring, then stays 8px inside the viewport; never shrunk.
// RD4 (2026-12-07): `tipLeftOf` (that placement, pure) is shared with the Library's rich model-list tip (library/ModelList
// ModelStack); an element marked `data-tip-off` inside a tipped one (a card's stack of model photos, which shows its own
// list) shows no tip of the card's — the text tips are unchanged otherwise.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

export type HoverTip = { name: string; say?: string | null };

/** the data attributes a button carries for HoverTips */
export function tipAttrs(t: HoverTip | null | undefined): Record<string, string> {
  if (!t) return {};
  return t.say ? { "data-tip": t.name, "data-tip-say": t.say } : { "data-tip": t.name };
}

export const HOVER_TIP_MS = 300;
const TIP_ID = "ui-hover-tip";

type Shown = { name: string; say: string | null; x: number; right: number; top: number; bottom: number };

/** where a tip `w` wide goes (its left, px): centred on the button (`x`); past the viewport's right edge (`vw`), its right
 *  edge on the button's right edge (`right`); then 8px inside the viewport */
export function tipLeftOf(x: number, right: number, w: number, vw: number): number {
  const centred = x - w / 2;
  const want = centred + w > vw - 8 ? right - w : centred;
  return Math.max(8, Math.min(vw - w - 8, want));
}

function TipPop({ tip }: { tip: Shown }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const h = el?.offsetHeight ?? 0;
  const w = el?.offsetWidth ?? 0;
  const above = tip.top - h - 6 >= 8;
  // centred on the button; past the right edge, its right edge on the button's right edge; then inside the viewport
  const left = tipLeftOf(tip.x, tip.right, w, window.innerWidth);
  return createPortal(
    <div
      ref={setEl}
      id={TIP_ID}
      role="tooltip"
      className="hl-pop ui-tip"
      style={{ position: "fixed", pointerEvents: "none", left, top: above ? tip.top - h - 6 : tip.bottom + 6, visibility: el ? "visible" : "hidden" }}
    >
      <b>{tip.name}</b>
      {tip.say ? <span>{tip.say}</span> : null}
    </div>,
    document.body,
  );
}

export default function HoverTips() {
  const [tip, setTip] = useState<Shown | null>(null);
  useEffect(() => {
    let cur: HTMLElement | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const hide = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      if (cur) {
        const t = cur.getAttribute("data-tip-title");
        if (t !== null) {
          cur.setAttribute("title", t);
          cur.removeAttribute("data-tip-title");
        }
        if (cur.getAttribute("aria-describedby") === TIP_ID) cur.removeAttribute("aria-describedby");
      }
      cur = null;
      setTip(null);
    };
    const show = (el: HTMLElement) => {
      if (!el.isConnected || cur !== el) return;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) return;
      if (!el.hasAttribute("aria-describedby")) el.setAttribute("aria-describedby", TIP_ID);
      setTip({ name: el.getAttribute("data-tip") ?? "", say: el.getAttribute("data-tip-say"), x: r.left + r.width / 2, right: r.right, top: r.top, bottom: r.bottom });
    };
    const take = (el: HTMLElement) => {
      if (cur === el) return false;
      hide();
      cur = el;
      // the native tooltip set aside while ours shows
      const t = el.getAttribute("title");
      if (t !== null) {
        el.setAttribute("data-tip-title", t);
        el.removeAttribute("title");
      }
      return true;
    };
    // RD4: the nearest of a tipped element and a `data-tip-off` one inside it — the latter shows none
    const tipOf = (n: EventTarget | null): HTMLElement | null => {
      const el = n instanceof Element ? n.closest<HTMLElement>("[data-tip], [data-tip-off]") : null;
      return el && el.hasAttribute("data-tip") ? el : null;
    };

    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const el = tipOf(e.target);
      if (!el) return;
      if (!take(el)) return;
      timer = setTimeout(() => show(el), HOVER_TIP_MS);
    };
    const onOut = (e: PointerEvent) => {
      if (!cur) return;
      const to = e.relatedTarget;
      if (to instanceof Node && cur.contains(to) && tipOf(to) === cur) return;
      if (tipOf(e.target) === cur) hide();
    };
    const onFocus = (e: FocusEvent) => {
      const el = tipOf(e.target);
      if (!el || !(e.target instanceof Element) || !e.target.matches(":focus-visible")) return;
      take(el);
      show(el);
    };
    const onBlur = (e: FocusEvent) => {
      if (cur && tipOf(e.target) === cur) hide();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && cur) hide();
    };
    document.addEventListener("pointerover", onOver);
    document.addEventListener("pointerout", onOut);
    document.addEventListener("pointerdown", hide, true);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onBlur);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      hide();
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("pointerdown", hide, true);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onBlur);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, []);
  return tip ? <TipPop key={`${tip.name}:${tip.x}:${tip.top}`} tip={tip} /> : null;
}
