"use client";

// MO1 (2026-12-23): the movements CSS cannot do alone, for the whole app, from ONE place (mounted once, first in AppShell):
//   leaving — React takes a menu, a window, a message away at once; the node it removed is put back as a "ghost" (inert,
//             hidden from assistive tech, no pointer), plays its way out and goes. The next press or key drops every ghost
//             first, so no page listener ever takes one for an open window.
//   the pill — a single-choice row (SEGS): the chosen background slides from the old option to the new one.
//   the press — a button gives a little under the pointer.
//   the first tick — ticking a picture's hover box also turns Select mode on: its box is a new node, CSS has nothing to
//             move from, so it bounces here.
// No component knows about it, no state waits for it. Nothing runs under prefers-reduced-motion. The entries: motion.css;
// the numbers and the decisions: lib/ui/motion.ts.
import { useEffect } from "react";
import { EASE, MS, SEGS, growFrom, leavingOf, pillMove, pressScale, pressable, type Leaving } from "@/lib/ui/motion";

const TILES = ".tr-tile,.fd-tile,.lib-tile,.bp-try";
const TICKED = ".tr-chk.on,.manage.on .box";
const isEl = (n: Node | null): n is HTMLElement => n instanceof HTMLElement;

const chosen = (o: Element) =>
  o.classList.contains("on") || ["aria-checked", "aria-selected", "aria-pressed"].some((a) => o.getAttribute(a) === "true");
/** the row's options: its own buttons and links, not those of a menu hanging from it */
const optionsOf = (row: Element) =>
  Array.from(row.querySelectorAll<HTMLElement>("button,a")).filter((o) => o.closest(SEGS) === row && !o.closest(".hl-pop"));

const OUT: Record<Exclude<Leaving, "none">, { ms: number; to: Keyframe }> = {
  menu: { ms: MS.menuOut, to: { opacity: 0, scale: "0.98" } },
  window: { ms: MS.winOut, to: { opacity: 0 } },
  scrim: { ms: MS.sheetOut, to: { opacity: 0 } },
  sheet: { ms: MS.sheetOut, to: { translate: "0 100%" } },
  bar: { ms: MS.barOut, to: { translate: "0 100%" } },
  toast: { ms: MS.toastOut, to: { opacity: 0, translate: "0 12px" } },
};

export default function MotionLayer() {
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const off = new AbortController();
    const on = (type: string, fn: (e: Event) => void, passive = true) =>
      window.addEventListener(type, fn, { capture: true, passive, signal: off.signal });

    // ── leaving ──
    const ghosts = new Set<HTMLElement>();
    const scrolls = new WeakMap<Element, number>(); // a removed node forgets its scroll: remembered while it lives
    const drop = (g: HTMLElement) => {
      ghosts.delete(g);
      g.remove();
    };
    const leave = (el: HTMLElement, kind: Exclude<Leaving, "none">, parent: Node, before: Node | null) => {
      if (!parent.isConnected || el.isConnected || el.querySelector("iframe,canvas")) return;
      el.setAttribute("data-mo-ghost", "");
      el.setAttribute("aria-hidden", "true");
      el.inert = true;
      for (const n of [el, ...el.querySelectorAll("[id],[role],[aria-modal],video,audio")]) {
        for (const a of ["id", "role", "aria-modal", "autoplay"]) n.removeAttribute(a);
        if (n instanceof HTMLMediaElement) n.pause();
      }
      ghosts.add(el);
      parent.insertBefore(el, before && before.parentNode === parent ? before : null);
      for (const n of [el, ...el.querySelectorAll("*")]) {
        const y = scrolls.get(n);
        if (y) n.scrollTop = y;
      }
      const { ms } = OUT[kind];
      const to: Keyframe = { ...OUT[kind].to };
      const opts: KeyframeAnimationOptions = { duration: ms, easing: kind === "sheet" || kind === "bar" ? EASE.emph : EASE.in, fill: "forwards" };
      if (kind === "menu") to.translate = `0 ${Number(el.style.getPropertyValue("--mo-dy") || -6) * 0.66}px`;
      // a window's ground fades, the window itself draws in (on the phone the confirm is a bottom sheet: it goes down)
      if (kind === "window" && isEl(el.firstElementChild) && !el.matches(".hl-pop")) {
        const down = el.firstElementChild.matches(".rs-dialog") && window.matchMedia("(max-width:700px)").matches;
        el.firstElementChild.animate([down ? { translate: "0 100%" } : { scale: "0.97" }], opts);
      }
      el.animate([to], opts).finished.then(() => drop(el), () => drop(el));
    };

    // ── where a menu comes from: the last press, else the focused button ──
    let press: { x: number; y: number; t: number } | null = null;
    const origin = () => {
      if (press && performance.now() - press.t < 800) return press;
      const a = document.activeElement;
      if (!a || a === document.body || a.closest(".hl-pop")) return null;
      const r = a.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };

    const tree = new MutationObserver((records) => {
      if (still.matches) return;
      const gone: { el: HTMLElement; kind: Exclude<Leaving, "none">; parent: Node; next: Node | null }[] = [];
      const come: { el: HTMLElement; kind: Leaving; parent: Node }[] = [];
      for (const r of records) {
        for (const n of r.removedNodes) {
          if (!isEl(n) || n.hasAttribute("data-mo-ghost") || n.isConnected) continue;
          const kind = leavingOf((s) => n.matches(s));
          if (kind !== "none") gone.push({ el: n, kind, parent: r.target, next: r.nextSibling });
        }
        for (const n of r.addedNodes) {
          if (!isEl(n) || n.hasAttribute("data-mo-ghost") || !n.isConnected) continue;
          const kind = leavingOf((s) => n.matches(s));
          if (kind !== "none") come.push({ el: n, kind, parent: r.target });
        }
      }
      for (const c of come) {
        if (c.kind !== "menu") continue;
        const o = growFrom(c.el.getBoundingClientRect(), origin());
        c.el.style.setProperty("--mo-ox", `${o.ox}%`);
        c.el.style.setProperty("--mo-oy", `${o.oy}%`);
        c.el.style.setProperty("--mo-dy", String(o.dy));
      }
      for (const g of gone) {
        // the next window, the next words of the same message: one takes the other's place, nothing leaves
        const next = g.kind === "window" || g.kind === "toast" ? come.find((c) => c.kind === g.kind && c.parent === g.parent) : undefined;
        if (next) next.el.setAttribute("data-mo-still", "");
        else leave(g.el, g.kind, g.parent, g.next);
      }
    });
    tree.observe(document.body, { childList: true, subtree: true });

    // ── the pill ──
    const pills = new Map<HTMLElement, { pill: HTMLElement; end: () => void }>();
    const waits = new Map<HTMLElement, () => void>();
    const slide = (row: HTMLElement, from: DOMRect, to: HTMLElement) => {
      pills.get(row)?.end();
      const look = getComputedStyle(to);
      const bare = look.backgroundColor === "rgba(0, 0, 0, 0)" && look.backgroundImage === "none" && look.boxShadow === "none";
      const a = row.getBoundingClientRect();
      const b = to.getBoundingClientRect();
      if (bare || !b.width || !from.width || Math.abs(from.top - b.top) > b.height * 4) return;
      const pill = document.createElement("span");
      pill.setAttribute("data-mo-pill", "");
      pill.setAttribute("aria-hidden", "true");
      const at = (r: DOMRect) => ({
        left: `${r.left - a.left - row.clientLeft + row.scrollLeft}px`,
        top: `${r.top - a.top - row.clientTop + row.scrollTop}px`,
        width: `${r.width}px`,
        height: `${r.height}px`,
      });
      Object.assign(pill.style, at(b), { background: look.background, borderRadius: look.borderRadius, boxShadow: look.boxShadow });
      row.setAttribute("data-mo-seg", getComputedStyle(row).position === "static" ? "rel" : "");
      to.setAttribute("data-mo-to", "");
      row.append(pill);
      const run = pill.animate([at(from), at(b)], { duration: MS.pill, easing: EASE.emph });
      const end = () => {
        if (pills.get(row)?.pill !== pill) return;
        pills.delete(row);
        run.cancel();
        pill.remove();
        to.removeAttribute("data-mo-to");
        row.removeAttribute("data-mo-seg");
      };
      pills.set(row, { pill, end });
      run.finished.then(end, end);
    };
    const watch = (t: Element) => {
      const opt = t.closest<HTMLElement>("button,a");
      const row = opt?.closest<HTMLElement>(SEGS);
      if (!opt || !row || opt.closest(".hl-pop") !== row.closest(".hl-pop")) return;
      const before = optionsOf(row).filter(chosen);
      if (before.length !== 1 || before[0] === opt) return;
      waits.get(row)?.();
      const from = (pills.get(row)?.pill ?? before[0]).getBoundingClientRect(); // caught mid-way: it goes on from there
      const seen = new MutationObserver(() => {
        const move = pillMove(before, optionsOf(row).filter(chosen));
        if (!move) return;
        stop();
        slide(row, from, move.to);
      });
      // a page's tab is only chosen once its page is there: 6 s, then it is left alone
      const timer = window.setTimeout(() => stop(), 6000);
      const stop = () => {
        seen.disconnect();
        window.clearTimeout(timer);
        waits.delete(row);
      };
      waits.set(row, stop);
      seen.observe(row, { attributes: true, subtree: true, attributeFilter: ["class", "aria-checked", "aria-selected", "aria-pressed"] });
    };

    // ── the press ──
    let down: Animation | null = null;
    const give = (t: Element) => {
      const b = t.closest<HTMLElement>("button,a.rs-btn,a.st-btn");
      if (!b) return;
      const r = b.getBoundingClientRect();
      const ok = pressable({
        width: r.width,
        height: r.height,
        opens: b.hasAttribute("aria-haspopup") || b.hasAttribute("aria-expanded"),
        tab: !!b.closest(SEGS) || !!b.closest(".hl-pop[role='menu']") || b.matches(TILES),
        disabled: b.matches(":disabled,[aria-disabled='true']"),
      });
      if (ok) down = b.animate([{ scale: "1" }, { scale: String(pressScale(r.width)) }], { duration: MS.press, easing: "ease-out", fill: "forwards" });
    };
    const release = () => {
      const d = down;
      down = null;
      const el = (d?.effect as KeyframeEffect | null)?.target;
      if (!d || !el) return;
      // a quick click still shows: the way back starts once the way in is over
      d.finished.then(
        () => {
          el.animate([{ scale: getComputedStyle(el).scale }, { scale: "1" }], { duration: MS.release, easing: EASE.expo });
          d.cancel();
        },
        () => {},
      );
    };

    // ── the listeners ──
    on("pointerdown", (e) => {
      for (const g of [...ghosts]) drop(g);
      const p = e as PointerEvent;
      press = { x: p.clientX, y: p.clientY, t: performance.now() };
      release();
      if (!still.matches && p.button === 0 && p.target instanceof Element) give(p.target);
    });
    for (const t of ["pointerup", "pointercancel", "dragstart", "blur"]) on(t, release);
    on("keydown", () => {
      for (const g of [...ghosts]) drop(g);
      press = null;
    });
    on("scroll", (e) => {
      if (e.target instanceof Element && e.target.closest(".hl-pop,.rs-modal-ov,.ch-dlg-ov,.bp-ov,.hb-dlg-ov,.hl-sheet")) scrolls.set(e.target, e.target.scrollTop);
    });
    on("click", (e) => {
      if (still.matches || !(e.target instanceof Element)) return;
      watch(e.target);
      const tile = e.target.closest(TILES);
      if (!tile || tile.querySelector(".tr-chk:not(.hov),.box:not(.hov)")) return; // its box is there: motion.css moves it
      requestAnimationFrame(() => {
        const tick = tile.matches(".lib-tile") ? tile.closest(".lib-cell")?.querySelector(TICKED) : tile.querySelector(TICKED);
        tick?.animate([{ scale: "0.4" }, { scale: "1.3", offset: 0.55 }, { scale: "1.1" }], { duration: MS.tick, easing: "ease-out" });
      });
    });

    return () => {
      off.abort();
      tree.disconnect();
      for (const stop of [...waits.values()]) stop();
      for (const p of [...pills.values()]) p.end();
      for (const g of [...ghosts]) drop(g);
    };
  }, []);
  return null;
}
