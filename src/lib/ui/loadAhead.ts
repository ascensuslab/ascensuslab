// RG1 (2026-12-30) — a grid's pictures are asked for BEFORE they come into view (docs/changes/2026-12-30-smooth-reels-rg1.md).
// `loading="lazy"` alone is too late here: the grids scroll inside their own box, where Safari starts a picture only once
// its tile is on screen, and Chrome starts none inside a tile it is not drawing (content-visibility) — so a normal scroll
// showed grey tiles that filled in afterwards. The picture stays lazy in the markup (a grid holds up to 1 000 tiles); it
// turns eager when its TILE is within AHEAD of the scroller's edges. One observer per scroller; nothing runs on scroll.
// The same observer rests the tiles that are far away where the browser does not do it by itself: content-visibility is
// Chrome's only (trending.css says why), so elsewhere a tile outside AHEAD carries `data-far` and draws nothing inside its
// box (`.tr-tile[data-far]>*`; the box keeps its size, so nothing moves). It wakes 2.5 screens before it is seen.
//   <img ref={loadAhead} loading="lazy" …>   — a stable function: React attaches it once per <img>.

/** how far ahead, above and below, in screens (the scroller's own height) — a quick flick covers two while a picture comes */
const AHEAD = 2.5;
/** the app's grid scrollers; elsewhere the browser's own lazy loading is left as it is */
const SCROLLER = ".tr-scroll,.fd-scroll";
/** what is watched: the tile's box — a picture inside a tile the browser skips has none */
const TILE = ".tr-tile,.fd-tile,.rs-tile";

/** the browser rests a far tile by itself (the guard of trending.css's content-visibility rule, the same two tests) */
const restsAlone = () => typeof CSS !== "undefined" && !CSS.supports("font", "-apple-system-body") && !CSS.supports("-moz-appearance", "none") && CSS.supports("content-visibility", "auto");

const observers = new WeakMap<Element, IntersectionObserver>();
const pictureOf = new WeakMap<Element, HTMLImageElement>();

/** the box that really scrolls: the grid's own scroller, or the pane around it (the Hub inside the Studio) */
function scrollRootOf(from: Element): Element | null {
  for (let el: Element | null = from; el && el !== document.body; el = el.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
  }
  return null;
}

/** on screen now, not only within AHEAD of it (`rootBounds` carries the margin) */
function inView(e: IntersectionObserverEntry): boolean {
  const zone = e.rootBounds;
  if (!zone) return true;
  const ahead = (zone.height / (1 + 2 * AHEAD)) * AHEAD;
  return e.boundingClientRect.bottom > zone.top + ahead && e.boundingClientRect.top < zone.bottom - ahead;
}

function observerOf(scroller: Element): IntersectionObserver {
  const known = observers.get(scroller);
  if (known) return known;
  const alone = restsAlone();
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!alone) e.target.toggleAttribute("data-far", !e.isIntersecting);
        if (!e.isIntersecting) continue;
        const img = pictureOf.get(e.target);
        if (img && img.loading !== "eager") {
          if (!inView(e)) img.fetchPriority = "low"; // what is on screen comes first
          img.loading = "eager";
        }
        if (alone) io.unobserve(e.target);
      }
    },
    { root: scrollRootOf(scroller), rootMargin: `${AHEAD * 100}% 0px` },
  );
  observers.set(scroller, io);
  return io;
}

/** the ref of a grid tile's lazy picture; it cleans up after itself */
export function loadAhead(img: HTMLImageElement | null): (() => void) | undefined {
  if (!img || typeof IntersectionObserver === "undefined") return undefined;
  const scroller = img.closest(SCROLLER);
  if (!scroller) return undefined;
  const tile = img.closest(TILE) ?? img;
  const io = observerOf(scroller);
  pictureOf.set(tile, img);
  io.observe(tile);
  return () => {
    // the tile may already hold its next picture (a new video in the same tile)
    if (pictureOf.get(tile) !== img) return;
    pictureOf.delete(tile);
    io.unobserve(tile);
    tile.removeAttribute("data-far");
  };
}
