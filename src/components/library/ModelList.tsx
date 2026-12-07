"use client";

// RD4 (2026-12-07, Adam) — the one piece for a list of models that must stay readable at 30+ (rules: modelListModel.ts).
//   · ModelStack: up to 3 overlapping photos, then a « +N » bubble; beside them the first names that fit, then « +N »
//     (never an ellipsis cut mid-list; one model = her full name). Hover (a mouse, after the tips' 300 ms), a keyboard
//     focus or a tap (touch) shows EVERY model, photo before the name, by name, on the popup glass; past ~10 rows it
//     scrolls (the pointer may go into it). Placed like the text tips (HoverTips tipLeftOf: above, below when no room,
//     inside the viewport near the edges). The stack carries `data-tip-off`, so the card's own text tip does not show over
//     it. Esc, a press elsewhere, a scroll outside it or a resize closes it.
//   · ModelSearchField: « Search models » at the top of a menu past 8 models (showModelSearch); Esc clears it first (the
//     menus' own Esc handlers skip an Esc that clears it: escClearsField), then the menu's Esc closes the menu.
//   · useMenuModels: a menu's models — the order taken when it opens (the selected first, then by name), the search.

import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { tipLeftOf, HOVER_TIP_MS } from "@/components/ui/HoverTips";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { LibCharacter } from "./libraryModel";
import { MODEL_LIST_WORDS as W, filterModels, namesThatFit, selectedFirst, showModelSearch, sortModels, stackOf } from "./modelListModel";

type M = Pick<LibCharacter, "id" | "name" | "photo">;

/** a model's small round photo (her initial when she has none) */
export function ModelPhoto({ c, size = 18 }: { c: Pick<LibCharacter, "name" | "photo">; size?: number }) {
  return c.photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="libp-mph" src={thumbUrl(c.photo, 64)} alt="" width={size} height={size} style={{ width: size, height: size }} loading="lazy" decoding="async" draggable={false} onError={thumbFallback} />
  ) : (
    <span className="libp-mph none" style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }} aria-hidden="true">
      {(c.name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

/** an Esc typed in a non-empty « Search models » field clears it — the menus' capture / window Esc handlers leave it alone */
export function escClearsField(e: Pick<KeyboardEvent, "key" | "target">): boolean {
  const t = e.target;
  return e.key === "Escape" && t instanceof HTMLInputElement && t.hasAttribute("data-esc-clear") && t.value !== "";
}

/** a text measurer in the element's own font (a canvas; a rough guess with no canvas) */
let canvasCtx: CanvasRenderingContext2D | null | undefined;
function measurerOf(el: HTMLElement): (s: string) => number {
  if (canvasCtx === undefined) canvasCtx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  const cs = getComputedStyle(el);
  const px = parseFloat(cs.fontSize) || 12;
  if (!canvasCtx) return (s) => s.length * px * 0.56;
  const ctx = canvasCtx;
  const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  return (s) => {
    ctx.font = font;
    return ctx.measureText(s).width;
  };
}

type At = { x: number; right: number; top: number; bottom: number };

/** the whole list on the popup glass: photo then name, every model, scrolls past ~10 rows */
function ModelTip({ id, models, at, onEnter, onLeave }: { id: string; models: readonly M[]; at: At; onEnter: () => void; onLeave: () => void }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const h = el?.offsetHeight ?? 0;
  const w = el?.offsetWidth ?? 0;
  const above = at.top - h - 6 >= 8;
  const left = el ? tipLeftOf(at.x, at.right, w, window.innerWidth) : 8;
  const top = above ? at.top - h - 6 : Math.min(at.bottom + 6, Math.max(8, window.innerHeight - h - 8));
  return createPortal(
    <div
      ref={setEl}
      id={id}
      role="tooltip"
      className="hl-pop ml-tip"
      data-model-tip=""
      style={{ position: "fixed", left, top, visibility: el ? "visible" : "hidden" }}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
    >
      <b className="ml-tiph">{W.models(models.length)}</b>
      <ul className="ml-tipl">
        {models.map((c) => (
          <li key={c.id} className="ml-tipr" data-model={c.id}>
            <ModelPhoto c={c} size={18} />
            <span className="n">{c.name}</span>
          </li>
        ))}
      </ul>
    </div>,
    document.body,
  );
}

/** Up to 3 overlapping photos, « +N », the names that fit then « +N »; the whole list on hover / focus / tap. `models` in
 *  any order (shown by name). `size` = a photo's. */
export function ModelStack({ models, size = 16, className, empty }: { models: readonly M[]; size?: number; className?: string; empty?: ReactNode }) {
  const tipId = useId();
  const sorted = sortModels(models);
  const names = sorted.map((c) => c.name);
  const namesKey = names.join("\n");
  const nmRef = useRef<HTMLSpanElement>(null);
  const boxRef = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState<{ key: string; shown: number; more: number } | null>(null);
  const [at, setAt] = useState<At | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPointer = useRef<string>("mouse");

  // the names that fit the room left beside the photos, measured in its own font; again on every resize
  useEffect(() => {
    const el = nmRef.current;
    if (!el) return;
    const list = namesKey ? namesKey.split("\n") : [];
    const again = () => {
      const r = namesThatFit(list, el.clientWidth, measurerOf(el));
      setFit((f) => (f && f.key === namesKey && f.shown === r.shown.length && f.more === r.more ? f : { key: namesKey, shown: r.shown.length, more: r.more }));
    };
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(again) : null;
    if (ro) ro.observe(el);
    else again();
    return () => ro?.disconnect();
  }, [namesKey]);

  const many = sorted.length > 1;
  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const show = () => {
    clearTimer();
    const r = boxRef.current?.getBoundingClientRect();
    if (!r || (!r.width && !r.height)) return;
    setAt({ x: r.left + r.width / 2, right: r.right, top: r.top, bottom: r.bottom });
  };
  const hideSoon = () => {
    clearTimer();
    timer.current = setTimeout(() => setAt(null), 120);
  };
  const hide = () => {
    clearTimer();
    setAt(null);
  };

  // open: Esc, a press elsewhere, a scroll outside the list, a resize close it
  const open = !!at;
  useEffect(() => {
    if (!open) return;
    const hide = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      setAt(null);
    };
    const inside = (t: EventTarget | null) => t instanceof Node && (!!boxRef.current?.contains(t) || !!document.getElementById(tipId)?.contains(t));
    const onDown = (e: PointerEvent) => {
      if (!inside(e.target)) hide();
    };
    const onScroll = (e: Event) => {
      if (!inside(e.target)) hide();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", hide);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", hide);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, tipId]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  if (!sorted.length) return empty ? <span className={className}>{empty}</span> : null;
  const { photos, more } = stackOf(sorted);
  const cur = fit && fit.key === namesKey ? fit : { shown: names.length, more: 0 };
  const text = names.slice(0, cur.shown).join(", ");
  const onKey = (e: ReactKeyboardEvent) => {
    if (!many) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      if (open) hide();
      else show();
    }
  };
  return (
    <span
      ref={boxRef}
      className={["ml-stack", className].filter(Boolean).join(" ")}
      data-tip-off=""
      data-models={sorted.length}
      tabIndex={many ? 0 : undefined}
      aria-label={W.stackLabel(names)}
      aria-describedby={open ? tipId : undefined}
      onPointerDown={(e) => {
        lastPointer.current = e.pointerType;
      }}
      onPointerEnter={(e) => {
        if (!many || e.pointerType !== "mouse") return;
        clearTimer();
        if (!open) timer.current = setTimeout(show, HOVER_TIP_MS);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "mouse") return;
        hideSoon();
      }}
      onFocus={(e) => {
        if (many && e.target === e.currentTarget && e.currentTarget.matches(":focus-visible")) show();
      }}
      onBlur={hide}
      onKeyDown={onKey}
      onClick={(e) => {
        // a tap (touch, pen) shows / hides the list instead of opening the card under it; a mouse click goes on to the card
        if (!many || lastPointer.current === "mouse") return;
        e.stopPropagation();
        if (open) hide();
        else show();
      }}
    >
      <span className="ml-ph" aria-hidden="true">
        {photos.map((c) => (
          <ModelPhoto key={c.id} c={c} size={size} />
        ))}
        {more > 0 && (
          <span className="ml-bub tnum" style={{ height: size, minWidth: size }}>
            {W.more(more)}
          </span>
        )}
      </span>
      <span ref={nmRef} className="ml-nm" aria-hidden="true">
        <span className="t">{text}</span>
        {cur.more > 0 && <span className="k tnum">{W.more(cur.more)}</span>}
      </span>
      {at && <ModelTip id={tipId} models={sorted} at={at} onEnter={clearTimer} onLeave={hideSoon} />}
    </span>
  );
}

/** « Search models »: a small field on top of a menu past 8 models. Esc clears it first (then the menu's Esc closes the
 *  menu). `autoFocus` only with a fine pointer (the phone's keyboard does not jump up on its own). */
export function ModelSearchField({ q, onQ, className, autoFocus = true }: { q: string; onQ: (q: string) => void; className?: string; autoFocus?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!autoFocus || typeof window === "undefined" || !window.matchMedia?.("(pointer: fine)").matches) return;
    ref.current?.focus({ preventScroll: true });
  }, [autoFocus]);
  return (
    <label className={["ml-search", className].filter(Boolean).join(" ")} data-tip={W.search} data-tip-say={W.searchTip}>
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <circle cx="7" cy="7" r="4.5" />
        <path d="M10.5 10.5 14 14" strokeLinecap="round" />
      </svg>
      <input
        ref={ref}
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        placeholder={W.search}
        aria-label={W.search}
        value={q}
        data-esc-clear=""
        data-model-search=""
        onChange={(e) => onQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && q) {
            e.preventDefault();
            e.stopPropagation();
            onQ("");
          } else if (e.key === " " || e.key === "Enter") e.stopPropagation(); // a menu row's keys stay the field's
        }}
      />
    </label>
  );
}

/** A menu's models: the order taken each time it opens (the selected first, then by name — a click never reorders the
 *  rows), a model added while it is open goes last; « Search models » past 8 (`search`), the query reset on each open. */
export function useMenuModels<T extends M>(open: boolean, models: readonly T[], selected: ReadonlySet<string> | readonly string[]) {
  const [was, setWas] = useState(false);
  const [order, setOrder] = useState<string[]>([]);
  const [q, setQ] = useState("");
  if (open !== was) {
    setWas(open);
    if (open) {
      setOrder(selectedFirst(models, selected).map((m) => m.id));
      setQ("");
    }
  }
  const pos = new Map(order.map((id, i) => [id, i]));
  const ordered = [...models].sort((a, b) => (pos.get(a.id) ?? Infinity) - (pos.get(b.id) ?? Infinity) || a.name.localeCompare(b.name));
  const search = showModelSearch(models.length);
  const list = search ? filterModels(ordered, q) : ordered;
  return { q, setQ, search, list, none: search && !!q.trim() && !list.length };
}

/** the « No model matches » row of a filtered menu */
export function NoModelMatch() {
  return (
    <span className="ml-none" role="presentation">
      {W.noMatch}
    </span>
  );
}
