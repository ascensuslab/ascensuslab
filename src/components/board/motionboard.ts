// MotionBoard — the local vanilla whiteboard (~/Projects/motionboard) ported
// into the app as a framework-free client island (precedent: batchEngineCore).
// BoardPage renders the DOM skeleton ONCE and calls initMotionBoard(root,
// deps); React never re-renders it, so the two never fight over the DOM.
//
// Diffs from the local tool (everything else is a 1:1 port — undo/redo,
// marquee, bundling brain, grid arrange, resize, clipboard, volume, trim UI):
//  · persistence/upload/trim go through `deps` (Supabase + R2 + /api/board*)
//  · media src = card.file directly (absolute R2 URL, was "/media/…")
//  · pointer coords are ROOT-local — the board lives in a grid cell, not at
//    the window origin (local() / vw() / vh() replace client coords)
//  · bridges to Bulk: selbar send-videos/-images, bundle → Videos pairs;
//    Wan clips (docs/CHARACTERS_BULK_WAN.md §8.5): "Send to Bulk · Wan clips"
//    for an all-video selection and "Send B# clips → Bulk · Wan" in a bundle's
//    popover — more than MAX_WAN_CLIPS is refused, never truncated; clips over
//    14 s are sent with a warning (Bulk refuses them until trimmed). A video
//    card remembers its length (card.seconds) from the trim route and from any
//    player that loads its metadata.
//  · exports are client-side zips via deps.zipFiles (no python file-copy)
//  · theme button dropped (the app shell's <html data-theme> drives the CSS)
//  · localStorage keys renamed rs.mb.* (never collide with the local tool)
//  · init/destroy lifecycle with a disposer list ("alive" guards StrictMode)

import { thumbUrl } from "@/lib/thumb";
import { parallel } from "@/lib/parallel";
import { MAX_WAN_CLIPS } from "@/lib/bulk-handoff";
import { CLIP_MAX_SECONDS } from "@/lib/wan/compose";

/** Thrown by deps.saveBoard when another writer (batch import, second tab)
 *  bumped the board's rev — the module reloads instead of clobbering. */
export class BoardConflictError extends Error {
  rev: number;
  constructor(rev: number) {
    super("board changed elsewhere");
    this.name = "BoardConflictError";
    this.rev = rev;
  }
}

export type BoardCard = {
  id: string;
  kind: "video" | "image";
  file: string; // absolute R2 URL (dataset.file is the undo-diff key)
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  naturalW: number;
  naturalH: number;
  /** perf (LightBoard adaptation): video cards render this captured frame at
   *  rest — no <video> element/decoder exists until the user presses play */
  poster?: string;
  /** video cards: the clip's length in seconds — from the trim route, or from
   *  a player / the poster capture once its metadata loads (absent = unknown) */
  seconds?: number;
};
export type BoardBundle = {
  id: string;
  num: number;
  videoIds: string[];
  imageIds: string[];
  /** legacy (SKY pairs, retired 2026-09-24): still stored on old boards,
   *  no longer shown or editable — a Wan 3.0 Bulk mode will decide their fate */
  resolution: string;
  fps: number;
  hue: number;
};
export type BoardState = {
  version: number;
  name: string;
  view: { x: number; y: number; scale: number };
  cards: BoardCard[];
  bundles: BoardBundle[];
  nextBundleNum: number;
};
export type BoardListing = { id: string; name: string; cardCount: number };
export type BoardDeps = {
  initialBoardId?: string | null;
  listBoards(): Promise<BoardListing[]>;
  loadBoard(id: string): Promise<{ state: BoardState; rev: number }>;
  /** throws BoardConflictError on a rev mismatch */
  saveBoard(id: string, state: BoardState, baseRev: number): Promise<number>;
  saveBeacon(id: string, state: BoardState, baseRev: number): void;
  createBoard(name: string): Promise<string>;
  deleteBoard(id: string): Promise<void>;
  upload(file: File): Promise<{ url: string; kind: "video" | "image"; name: string }>;
  /** `seconds` = the trimmed clip's length (the trim route answers it) */
  trim(card: BoardCard, start: number, end: number): Promise<{ url: string; seconds?: number }>;
  /** Bulk's video-frames / images modes — image features, passed only with dev mode on
   *  (2026-09-25c); without them the "Send N to Bulk ▸ frames/images" button isn't built */
  sendVideosToBulk?(v: { url: string; name: string }[]): void;
  sendImagesToBulk?(s: { url: string; width?: number; height?: number }[]): void;
  /** Bulk's clips mode (Wan 3.0): one Wan video per clip — at most MAX_WAN_CLIPS */
  sendClipsToBulk(clips: { url: string; name: string; seconds?: number }[]): void;
  /** client zip: fetch each url (cors-busted), pack, trigger download;
   *  unfetchable files are skipped and counted, never abort the export */
  zipFiles(
    items: { url: string; name: string }[],
    zipName: string,
    manifest?: unknown,
  ): Promise<{ skipped: number }>;
};

const HUES = [210, 30, 130, 280, 0, 60, 170, 320];
const MIN_DIM = 80,
  MAX_DIM = 1200; // world px, max(w,h) clamp for resize

export function initMotionBoard(root: HTMLElement, deps: BoardDeps): { destroy(): void } {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector(s) as T;
  const viewport = $("#mbViewport");
  const world = $("#mbWorld");
  const chipsHost = $("#mbChips");
  const selbar = $("#mbSelbar");

  // ── lifecycle: every listener registers a disposer; destroy() runs them ──
  let alive = true;
  const disposers: (() => void)[] = [];
  function on(
    target: HTMLElement | Window | Document,
    type: string,
    fn: (e: any) => void,
    opts?: AddEventListenerOptions,
  ) {
    target.addEventListener(type, fn as EventListener, opts);
    disposers.push(() => target.removeEventListener(type, fn as EventListener, opts));
  }

  // root-local coordinates — the board is a grid cell, not the window
  const rootRect = () => root.getBoundingClientRect();
  const local = (e: { clientX: number; clientY: number }) => {
    const r = rootRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const vw = () => root.clientWidth;
  const vh = () => root.clientHeight;

  // ── state ────────────────────────────────────────────────────────────────
  const EMPTY_BOARD = (): BoardState => ({
    version: 1,
    name: "Untitled",
    view: { x: 0, y: 0, scale: 1 },
    cards: [],
    bundles: [],
    nextBundleNum: 1,
  });
  let boardId: string | null = null;
  let boardRev = 0; // optimistic-concurrency token (Z7b)
  let state = EMPTY_BOARD();
  let videoVolume = Math.min(
    1,
    Math.max(0, Number(localStorage.getItem("rs.mb.volume") ?? 100) / 100),
  );
  const selection = new Set<string>();
  let drag: any = null;
  let resizing: any = null;
  let lastCollapse: { id: string; ids: string[]; at: number } | null = null;
  const cardEls = new Map<string, HTMLElement>();
  const uid = () => "c_" + Math.random().toString(36).slice(2, 9);
  // perf state (LightBoard adaptation): selection renders as a DELTA against
  // this set; chips are keyed nodes repositioned in place; live video
  // players are a bounded LRU pool — full rebuilds happen only on mutations.
  const selRendered = new Set<string>();
  const chipEls = new Map<string, HTMLDivElement>();
  const livePool: string[] = []; // video card ids with a live player, oldest first
  const LIVE_MAX = 10;
  const posterQueue: { c: BoardCard; local?: File }[] = [];
  let posterWorkers = 0;
  // ONE poster per FILE, not per card — copy/paste and stress boards share
  // media, and the second card must get the poster for free. Session-global
  // on purpose (file → poster is true across boards).
  const posterByFile = new Map<string, string>();
  const posterInFlight = new Set<string>();
  const SPK_ON =
    '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>';
  const SPK_OFF =
    '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none"/><line x1="15" y1="9.5" x2="21" y2="14.5"/><line x1="21" y1="9.5" x2="15" y2="14.5"/></svg>';

  // perf: id → card Map — dragging a big selection used to linear-scan per
  // card per pointermove (O(n²)). Kept in sync at every mutation site;
  // reindexCards() rebuilds it when state.cards is replaced wholesale.
  const cardIndex = new Map<string, BoardCard>();
  const cardById = (id: string) => cardIndex.get(id);
  function reindexCards() {
    cardIndex.clear();
    for (const c of state.cards) cardIndex.set(c.id, c);
  }
  const bundleOf = (id: string) =>
    state.bundles.find((b) => b.videoIds.includes(id) || b.imageIds.includes(id));
  const isMissing = (id: string) => cardEls.get(id)?.classList.contains("missing") ?? false;

  // ── undo / redo (snapshot-based, diffed restore) ─────────────────────────
  const undoStack: string[] = [],
    redoStack: string[] = [];
  const snapState = () =>
    JSON.stringify({ cards: state.cards, bundles: state.bundles, nextBundleNum: state.nextBundleNum });
  function pushUndo(snap?: string) {
    undoStack.push(snap ?? snapState());
    if (undoStack.length > 50) undoStack.shift();
    redoStack.length = 0;
  }
  function restoreSnap(json: string) {
    const d = JSON.parse(json);
    state.cards = d.cards;
    state.bundles = d.bundles;
    state.nextBundleNum = d.nextBundleNum;
    reindexCards();
    selection.clear();
    // Diff, don't rebuild: recreating every card reloads all media and looks
    // like a page refresh. Only cards that (re)appear or whose file changed
    // (trim replace) get fresh DOM; the rest just move/resize in place.
    const aliveIds = new Set(state.cards.map((c) => c.id));
    for (const [id, el] of [...cardEls]) {
      if (!aliveIds.has(id)) {
        el.remove();
        cardEls.delete(id);
      }
    }
    for (const c of state.cards) {
      const el = cardEls.get(c.id);
      if (el && el.dataset.file === c.file) positionCard(c);
      else {
        el?.remove();
        cardEls.delete(c.id);
        selRendered.delete(c.id);
        addCardToDom(c);
      }
    }
    // Snapshots predate async poster landings — reconcile from the session's
    // per-file truth so undo never strips a landed poster from the doc and
    // redo never leaves a permanently pulsing card.
    for (const c of state.cards) {
      if (c.kind !== "video" || c.poster) continue;
      const known = posterByFile.get(c.file);
      if (known) applyPoster(c, known);
      else queuePoster(c);
    }
    // live players whose element was rebuilt/removed are gone — drop them
    for (let i = livePool.length - 1; i >= 0; i--) {
      if (!cardEls.get(livePool[i])?.querySelector("video")) livePool.splice(i, 1);
    }
    updateCounts();
    refreshOverlay(); // full: rings + chips must reflect the restored bundles
    scheduleSave();
  }
  function undo() {
    if (!undoStack.length) return;
    redoStack.push(snapState());
    restoreSnap(undoStack.pop()!);
  }
  function redo() {
    if (!redoStack.length) return;
    undoStack.push(snapState());
    restoreSnap(redoStack.pop()!);
  }

  // ── save ─────────────────────────────────────────────────────────────────
  // SERIALIZED writer: exactly one save on the wire at a time. Without this,
  // a second flush (next debounce, or the visibility flush while cmd-tabbing
  // away) raced the in-flight save with a stale rev and 409'd — the tab
  // "conflicted" with ITSELF and reloaded, losing the last gesture. Now a
  // flush during an in-flight save just marks saveAgain; the follow-up pass
  // sends the LATEST state with the rev the response just returned.
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let saving = false;
  let saveAgain = false;
  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 800);
  }
  async function flushSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    if (!boardId) return;
    if (saving) {
      saveAgain = true;
      return;
    }
    saving = true;
    const id = boardId;
    try {
      boardRev = await deps.saveBoard(id, state, boardRev);
    } catch (e) {
      if (e instanceof BoardConflictError && alive && boardId === id) {
        // A REAL other writer won (batch import / second tab) — their doc is
        // the truth. Reload it instead of clobbering; this tab's last
        // un-saved gesture is lost, which the toast says out loud.
        saveAgain = false;
        await loadInto(id);
        toast("Board changed elsewhere — reloaded with the latest version");
      }
      // other errors: the next debounce retries; the beacon is the backstop
    } finally {
      saving = false;
      // deliberately NOT gated on `alive`: a save chained during unmount
      // still flushes the final gesture (it's just a fetch).
      if (saveAgain && boardId === id) {
        saveAgain = false;
        void flushSave();
      }
    }
  }
  on(window, "pagehide", () => {
    // Beacon only when something is actually unsaved — an unconditional
    // beacon bumped the rev on every navigation and left a bfcache-restored
    // page holding a stale rev (= guaranteed fake conflict on return).
    if (boardId && (saveTimer !== null || saving || saveAgain)) {
      deps.saveBeacon(boardId, state, boardRev);
    }
  });
  on(window, "pageshow", (e) => {
    // Back/forward-cache restore: this JS state (incl. boardRev) is a frozen
    // snapshot — resync silently instead of conflicting on the next edit.
    if ((e as PageTransitionEvent).persisted && boardId) void loadInto(boardId);
  });
  // Flush when the tab goes to the background — keeps an idle tab's doc
  // saved (small beacon payloads) and shrinks the conflict window.
  on(document, "visibilitychange", () => {
    if (document.visibilityState === "hidden" && boardId) void flushSave();
  });

  // ── view transform ───────────────────────────────────────────────────────
  // THE hot path: pan/zoom is one transform write + three CSS vars — never
  // any per-card work. Handles size via var(--hs), bundle rings via
  // var(--ring), chip inverse-scale via var(--inv); all consumers are CSS.
  function applyView() {
    const { x, y, scale } = state.view;
    world.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    world.style.setProperty("--hs", `${Math.max(18, 24 / scale)}px`);
    world.style.setProperty("--ring", `${Math.max(2, 2.5 / scale)}px`);
    world.style.setProperty("--inv", String(1 / scale));
    $("#mbZoomPct").textContent = Math.round(scale * 100) + "%";
  }
  const toWorld = (sx: number, sy: number) => ({
    x: (sx - state.view.x) / state.view.scale,
    y: (sy - state.view.y) / state.view.scale,
  });
  function setScale(s2: number, sx: number, sy: number) {
    const s = state.view.scale;
    s2 = Math.min(4, Math.max(0.05, s2));
    state.view.x = sx - ((sx - state.view.x) * s2) / s;
    state.view.y = sy - ((sy - state.view.y) * s2) / s;
    state.view.scale = s2;
    applyView();
    scheduleSave();
  }
  const zoomAround = (sx: number, sy: number, factor: number) =>
    setScale(state.view.scale * factor, sx, sy);
  const viewCenter = () => ({ x: vw() / 2, y: vh() / 2 });

  function fitAll() {
    if (!state.cards.length) {
      state.view = { x: 0, y: 0, scale: 1 };
      applyView();
      scheduleSave();
      return;
    }
    const minX = Math.min(...state.cards.map((c) => c.x)) - 60;
    const minY = Math.min(...state.cards.map((c) => c.y)) - 60 - 46; // topbar
    const maxX = Math.max(...state.cards.map((c) => c.x + c.w)) + 60;
    const maxY = Math.max(...state.cards.map((c) => c.y + c.h)) + 60;
    const s = Math.min(
      4,
      Math.max(0.05, Math.min(vw() / (maxX - minX), vh() / (maxY - minY))),
    );
    state.view.scale = s;
    state.view.x = (vw() - (maxX - minX) * s) / 2 - minX * s;
    state.view.y = (vh() - (maxY - minY) * s) / 2 - minY * s;
    applyView();
    scheduleSave();
  }

  // Figma-style: scroll pans, ⌘/ctrl-scroll (and pinch) zooms.
  on(
    viewport,
    "wheel",
    (e: WheelEvent) => {
      e.preventDefault();
      const p = local(e);
      // ⌘-scroll = fine zoom (~3% per wheel notch, Daniel-tuned); ctrl-wheel
      // is Chrome's synthesized pinch and keeps the faster curve.
      if (e.metaKey) zoomAround(p.x, p.y, Math.exp(-e.deltaY * 0.0003));
      else if (e.ctrlKey) zoomAround(p.x, p.y, Math.exp(-e.deltaY * 0.01));
      else {
        state.view.x -= e.deltaX;
        state.view.y -= e.deltaY;
        applyView();
        scheduleSave();
      }
    },
    { passive: false },
  );
  // Safari pinch
  let gestureBase = 1;
  on(viewport, "gesturestart", (e: any) => {
    e.preventDefault();
    gestureBase = state.view.scale;
  });
  on(viewport, "gesturechange", (e: any) => {
    e.preventDefault();
    const p = local(e);
    setScale(gestureBase * e.scale, p.x, p.y);
  });
  on(viewport, "gestureend", (e: any) => e.preventDefault());

  // zoom cluster
  on($("#mbZoomOut"), "click", () => {
    const c = viewCenter();
    zoomAround(c.x, c.y, 0.8);
  });
  on($("#mbZoomIn"), "click", () => {
    const c = viewCenter();
    zoomAround(c.x, c.y, 1.25);
  });
  on($("#mbZoomPct"), "click", () => {
    const c = viewCenter();
    setScale(1, c.x, c.y);
  });
  on($("#mbZoomFit"), "click", fitAll);

  // Background: plain drag pans, ⌘-drag rubber-band selects, click clears.
  let panning: any = null;
  let marquee: { sx: number; sy: number } | null = null;
  const marqueeEl = $("#mbMarquee");
  on(viewport, "pointerdown", (e: PointerEvent) => {
    if (e.target !== viewport && e.target !== world) return;
    viewport.setPointerCapture(e.pointerId);
    const p = local(e);
    if (e.metaKey || e.ctrlKey) {
      marquee = { sx: p.x, sy: p.y };
      return;
    }
    panning = { sx: p.x, sy: p.y, vx: state.view.x, vy: state.view.y, moved: false };
    viewport.classList.add("panning");
  });
  on(viewport, "pointermove", (e: PointerEvent) => {
    const p = local(e);
    if (marquee) {
      const x1 = Math.min(marquee.sx, p.x),
        y1 = Math.min(marquee.sy, p.y);
      const x2 = Math.max(marquee.sx, p.x),
        y2 = Math.max(marquee.sy, p.y);
      marqueeEl.hidden = false;
      marqueeEl.style.left = x1 + "px";
      marqueeEl.style.top = y1 + "px";
      marqueeEl.style.width = x2 - x1 + "px";
      marqueeEl.style.height = y2 - y1 + "px";
      const a = toWorld(x1, y1),
        b = toWorld(x2, y2);
      selection.clear();
      for (const c of state.cards) {
        if (c.x < b.x && c.x + c.w > a.x && c.y < b.y && c.y + c.h > a.y) selection.add(c.id);
      }
      refreshSelection();
      return;
    }
    if (!panning) return;
    const dx = p.x - panning.sx,
      dy = p.y - panning.sy;
    if (Math.hypot(dx, dy) > 3) panning.moved = true;
    state.view.x = panning.vx + dx;
    state.view.y = panning.vy + dy;
    applyView();
  });
  on(viewport, "pointerup", () => {
    if (marquee) {
      marquee = null;
      marqueeEl.hidden = true;
      return;
    }
    if (panning && !panning.moved) {
      selection.clear();
      refreshSelection();
    }
    if (panning) scheduleSave();
    panning = null;
    viewport.classList.remove("panning");
  });

  // ── cards ────────────────────────────────────────────────────────────────
  function makeCardEl(c: BoardCard): HTMLElement {
    const el = document.createElement("div");
    // "ld" pulses the empty box until media arrives — for videos that means
    // "until a poster exists" (pre-poster cards from older boards included).
    const needsPulse = c.kind === "video" ? !c.poster : !c.naturalW;
    el.className = "card" + (needsPulse ? " ld" : "");
    el.dataset.id = c.id;
    el.dataset.file = c.file; // restoreSnap diffs on this to skip media reloads
    if (c.kind === "video") {
      // perf: NO <video> at rest — the card is its poster (or a pulse until
      // the pump captures one). ensureVideo() creates the player on play.
      const poster = document.createElement("img");
      poster.className = "poster";
      poster.draggable = false;
      poster.loading = "lazy";
      poster.decoding = "async";
      if (c.poster) poster.src = c.poster;
      poster.addEventListener("load", () => el.classList.remove("ld"));
      poster.addEventListener("error", () => {
        // stale/deleted poster — purge it EVERYWHERE (card, doc, share map),
        // then re-capture; otherwise the dead URL poisons every session
        if (!poster.getAttribute("src")) return;
        const cur = cardById(c.id);
        poster.removeAttribute("src");
        el.classList.add("ld");
        if (cur?.poster) {
          if (posterByFile.get(cur.file) === cur.poster) posterByFile.delete(cur.file);
          cur.poster = undefined;
          scheduleSave();
          queuePoster(cur);
        }
      });
      el.appendChild(poster);
      const badge = document.createElement("span");
      badge.className = "vb";
      badge.textContent = "▶";
      el.appendChild(badge);
      const spk = document.createElement("button");
      spk.className = "spk";
      spk.type = "button";
      spk.innerHTML = SPK_OFF;
      spk.title = "toggle sound";
      spk.addEventListener("pointerdown", (e) => e.stopPropagation());
      spk.addEventListener("click", (e) => {
        e.stopPropagation();
        const v = el.querySelector("video"); // only meaningful once live
        if (!v) return;
        v.muted = !v.muted;
        spk.innerHTML = v.muted ? SPK_OFF : SPK_ON;
      });
      el.appendChild(spk);
      const TRM_ICON =
        '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/></svg>';
      const trm = document.createElement("button");
      trm.className = "spk trm";
      trm.type = "button";
      trm.innerHTML = TRM_ICON;
      trm.title = "trim video · T";
      trm.addEventListener("pointerdown", (e) => e.stopPropagation());
      trm.addEventListener("click", (e) => {
        e.stopPropagation();
        openTrim(cardById(c.id) ?? c); // el outlives snapshots — resolve fresh
      });
      el.appendChild(trm);
      // sizing comes from the poster (aspect-true) when one exists; the pump
      // and ensureVideo() supply real videoWidth/Height otherwise
      poster.addEventListener("load", () => {
        const cur = cardById(c.id);
        if (cur && !cur.naturalW) fitCard(cur, poster.naturalWidth, poster.naturalHeight);
      });
    } else {
      const img = document.createElement("img");
      // perf: cards render the Cloudflare CDN thumbnail, never the original —
      // 1000 originals is a gigabyte-scale decode bomb. card.file stays the
      // ORIGINAL for exports/bridges/drag (thumb.ts rule). One-step fallback
      // to the original if the transform 404s.
      img.src = thumbUrl(c.file, 400);
      img.loading = "lazy";
      img.decoding = "async";
      img.draggable = false;
      el.appendChild(img);
      img.addEventListener("load", () => {
        el.classList.remove("missing", "ld");
        const cur = cardById(c.id);
        if (cur && !cur.naturalW) fitCard(cur, img.naturalWidth, img.naturalHeight);
      });
      img.addEventListener("error", () => {
        if (img.src !== c.file) img.src = c.file; // transform miss → original, once
        else el.classList.add("missing");
      });
    }
    const miss = document.createElement("span");
    miss.className = "miss";
    miss.innerHTML = `<span class="w">⚠</span><span class="t">file missing</span>`;
    const mf = document.createElement("span");
    mf.className = "f";
    mf.textContent = c.name;
    miss.appendChild(mf);
    el.appendChild(miss);
    const nm = document.createElement("span");
    nm.className = "nm";
    nm.textContent = c.name;
    el.appendChild(nm);

    el.addEventListener("pointerdown", (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).classList.contains("handle")) return;
      e.stopPropagation();
      el.setPointerCapture(e.pointerId);
      const ids = selection.has(c.id) ? [...selection] : [c.id];
      const orig: Record<string, { x: number; y: number }> = {};
      for (const id of ids) {
        const cc = cardById(id)!;
        orig[id] = { x: cc.x, y: cc.y };
      }
      drag = {
        ids,
        startSx: e.clientX,
        startSy: e.clientY,
        orig,
        passed: false,
        id: c.id,
        modified: e.metaKey || e.ctrlKey || e.altKey,
      };
    });
    el.addEventListener("pointermove", (e: PointerEvent) => {
      if (!drag || drag.id !== c.id) return;
      const dx = e.clientX - drag.startSx,
        dy = e.clientY - drag.startSy;
      if (!drag.passed && Math.hypot(dx, dy) < 5) return;
      if (!drag.passed) pushUndo(); // state is still pre-move right here
      drag.passed = true;
      for (const id of drag.ids) {
        const cc = cardById(id)!;
        cc.x = drag.orig[id].x + dx / state.view.scale;
        cc.y = drag.orig[id].y + dy / state.view.scale;
        positionCard(cc);
      }
      throttledOverlay();
    });
    el.addEventListener("pointerup", () => {
      if (!drag || drag.id !== c.id) return;
      if (drag.passed) {
        scheduleSave();
      } else if (drag.modified) {
        // ⌘-click (or ⌥): toggle in selection, never touches playback
        if (selection.has(c.id)) selection.delete(c.id);
        else selection.add(c.id);
        refreshSelection();
      } else {
        // remember a multi-selection this click is about to collapse, so a
        // double-click can restore it and grid-arrange instead
        if (selection.size > 1 && selection.has(c.id))
          lastCollapse = { id: c.id, ids: [...selection], at: Date.now() };
        selection.clear();
        selection.add(c.id);
        refreshSelection();
        if (c.kind === "video") {
          const cur = cardById(c.id) ?? c;
          const v = ensureVideo(cur, el);
          if (v.paused) v.play().catch(() => {});
          else v.pause();
        }
      }
      drag = null;
      refreshSelection();
    });
    el.addEventListener("dblclick", (e) => {
      if ((e.target as HTMLElement).tagName === "BUTTON") return; // spk / trim chips
      if (!lastCollapse || lastCollapse.id !== c.id || Date.now() - lastCollapse.at > 600) return;
      e.preventDefault();
      arrangeGrid(lastCollapse.ids);
      lastCollapse = null;
    });
    return el;
  }

  // ── grid arrange (dblclick inside a multi-selection) ─────────────────────
  function arrangeGrid(ids: string[]) {
    const cards = ids.map(cardById).filter(Boolean) as BoardCard[];
    if (cards.length < 2) return;
    pushUndo();
    cards.sort((a, b) => a.y - b.y || a.x - b.x);
    const minX = Math.min(...cards.map((c) => c.x));
    const minY = Math.min(...cards.map((c) => c.y));
    const cellW = Math.max(...cards.map((c) => c.w));
    const cellH = Math.max(...cards.map((c) => c.h));
    const GAP = 30;
    const cols = Math.ceil(Math.sqrt(cards.length));
    cards.forEach((c, i) => {
      c.x = Math.round(minX + (i % cols) * (cellW + GAP) + (cellW - c.w) / 2);
      c.y = Math.round(minY + Math.floor(i / cols) * (cellH + GAP) + (cellH - c.h) / 2);
      positionCard(c);
    });
    selection.clear();
    for (const c of cards) selection.add(c.id);
    refreshSelection();
    throttledOverlay(); // arranged cards moved — chips follow
    scheduleSave();
  }

  function positionCard(c: BoardCard) {
    const el = cardEls.get(c.id);
    if (!el) return;
    el.style.left = c.x + "px";
    el.style.top = c.y + "px";
    el.style.width = c.w + "px";
    el.style.height = c.h + "px";
  }

  function fitCard(c: BoardCard, nw: number, nh: number) {
    // Only auto-size from natural dims once (fresh drops) — never fight a
    // manual resize that happened before metadata arrived.
    if (!nw || !nh || c.naturalW) return;
    const cx = c.x + c.w / 2,
      cy = c.y + c.h / 2;
    const scale = 240 / Math.max(nw, nh);
    c.naturalW = nw;
    c.naturalH = nh;
    c.w = Math.round(nw * scale);
    c.h = Math.round(nh * scale);
    c.x = Math.round(cx - c.w / 2);
    c.y = Math.round(cy - c.h / 2);
    positionCard(c);
    throttledOverlay(); // chips follow; nothing else changed
    scheduleSave();
  }

  // ── live video pool (perf: bounded decoders) ─────────────────────────────
  // A video card only owns a real <video> while someone pressed play on it.
  // The pool caps live players at LIVE_MAX; overflow tears the oldest PAUSED
  // one back down to its poster (src removal + load() releases the decoder).
  function teardownVideo(id: string) {
    const el = cardEls.get(id);
    const v = el?.querySelector("video");
    if (!el || !v) return;
    el.classList.remove("live");
    const badge = el.querySelector(".vb") as HTMLElement | null;
    if (badge) badge.style.display = "grid";
    // a recreated player starts muted — the icon must not lie
    const spk = el.querySelector(".spk:not(.trm)") as HTMLElement | null;
    if (spk) spk.innerHTML = SPK_OFF;
    v.removeAttribute("src");
    v.load();
    v.remove();
  }
  function evictIfNeeded() {
    while (livePool.length > LIVE_MAX) {
      const idx = livePool.findIndex((id) => {
        const v = cardEls.get(id)?.querySelector("video");
        return !v || v.paused; // playing videos are never evicted
      });
      if (idx < 0) return; // everything is playing — allow the overflow
      const [id] = livePool.splice(idx, 1);
      teardownVideo(id);
    }
  }
  function ensureVideo(c: BoardCard, el: HTMLElement): HTMLVideoElement {
    // refresh/dedupe the LRU slot up front — a rebuilt element (trim replace,
    // undo) can leave a stale pool entry behind
    const i = livePool.indexOf(c.id);
    if (i >= 0) livePool.splice(i, 1);
    let v = el.querySelector("video");
    if (v) {
      livePool.push(c.id);
      return v;
    }
    v = document.createElement("video");
    v.src = c.file;
    v.playsInline = true;
    v.loop = true;
    v.muted = true;
    v.volume = videoVolume;
    v.preload = "auto";
    const badge = el.querySelector(".vb") as HTMLElement | null;
    // the clip's length rides the card (Bulk · Wan clips warns about > 14 s before sending)
    v.addEventListener("loadedmetadata", () => {
      const cur = cardById(c.id);
      if (cur && cur.file === c.file) noteSeconds(cur, v!.duration);
    });
    v.addEventListener("loadeddata", () => {
      el.classList.add("live"); // hides the poster — no black flash
      el.classList.remove("ld", "missing");
      const cur = cardById(c.id);
      if (cur && !cur.naturalW) fitCard(cur, v!.videoWidth, v!.videoHeight);
    });
    v.addEventListener("play", () => {
      if (badge) badge.style.display = "none";
    });
    v.addEventListener("pause", () => {
      if (badge) badge.style.display = "grid";
    });
    v.addEventListener("error", () => el.classList.add("missing"));
    el.insertBefore(v, el.firstChild);
    livePool.push(c.id);
    evictIfNeeded();
    return v;
  }

  /** Store a video card's length (a player's or the poster capture's metadata) — only a real,
   *  changed value, so a replayed card doesn't re-save the board. */
  function noteSeconds(cur: BoardCard, dur: number) {
    if (cur.kind !== "video" || !Number.isFinite(dur) || dur <= 0) return;
    const s = Math.round(dur * 1000) / 1000;
    if (cur.seconds !== undefined && Math.abs(cur.seconds - s) < 0.01) return;
    cur.seconds = s;
    scheduleSave();
  }

  // ── poster pump (perf: video cards are jpegs at rest) ────────────────────
  // Captures one frame per posterless video card — from the local File on
  // fresh drops (no CORS, no refetch), else from R2 in CORS mode with the
  // cache-buster (the poisoned-cache trap) — scales to ≤640px, uploads the
  // jpeg via the normal presign path, persists card.poster in the board doc.
  function applyPoster(cur: BoardCard, url: string, vw?: number, vh?: number) {
    cur.poster = url;
    if (!cur.naturalW && vw && vh) fitCard(cur, vw, vh);
    const el = cardEls.get(cur.id);
    const p = el?.querySelector("img.poster") as HTMLImageElement | null;
    if (p) p.src = url; // its load handler clears .ld
  }
  function queuePoster(c: BoardCard, local?: File) {
    if (c.kind !== "video" || c.poster) {
      if (c.poster) posterByFile.set(c.file, c.poster); // seed the share map
      return;
    }
    const known = posterByFile.get(c.file);
    if (known) {
      applyPoster(c, known);
      scheduleSave();
      return;
    }
    if (posterInFlight.has(c.file) || posterQueue.some((q) => q.c.file === c.file)) return;
    posterQueue.push({ c, local });
    pumpPosters();
  }
  function pumpPosters() {
    while (posterWorkers < 3 && posterQueue.length) {
      const job = posterQueue.shift()!;
      posterWorkers++;
      makePoster(job).finally(() => {
        posterWorkers--;
        if (alive) pumpPosters();
      });
    }
  }
  async function makePoster({ c, local }: { c: BoardCard; local?: File }) {
    if (!alive || c.poster || posterByFile.has(c.file)) return;
    posterInFlight.add(c.file);
    const src = local
      ? URL.createObjectURL(local)
      : `${c.file}${c.file.includes("?") ? "&" : "?"}cors=p${c.id}`;
    const v = document.createElement("video");
    if (!local) v.crossOrigin = "anonymous"; // canvas capture needs CORS
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = src;
    try {
      await new Promise<void>((res, rej) => {
        const to = setTimeout(() => rej(new Error("timeout")), 25_000);
        v.addEventListener("loadeddata", () => {
          clearTimeout(to);
          res();
        }, { once: true });
        v.addEventListener("error", () => {
          clearTimeout(to);
          rej(new Error("load failed"));
        }, { once: true });
      });
      if (!alive) return; // board switches don't abort — posters are per-FILE truth
      const vw = v.videoWidth, vh = v.videoHeight;
      // the length is per-FILE truth too: every card of this board sharing the file learns it
      for (const cur of state.cards) if (cur.kind === "video" && cur.file === c.file) noteSeconds(cur, v.duration);
      if (!vw || !vh) throw new Error("no frame");
      const k = Math.min(1, 640 / Math.max(vw, vh));
      const cnv = document.createElement("canvas");
      cnv.width = Math.round(vw * k);
      cnv.height = Math.round(vh * k);
      cnv.getContext("2d")!.drawImage(v, 0, 0, cnv.width, cnv.height);
      const blob = await new Promise<Blob | null>((res) => cnv.toBlob(res, "image/jpeg", 0.8));
      if (!blob) throw new Error("encode failed");
      const up = await deps.upload(new File([blob], `poster-${c.id}.jpg`, { type: "image/jpeg" }));
      if (!alive) return;
      posterByFile.set(c.file, up.url);
      // fan out to EVERY card of the CURRENT board sharing this file — even
      // when the capture started on another board (per-file truth; a board
      // switch mid-capture must not strand the new board's cards pulsing)
      let touched = 0;
      for (const cur of state.cards) {
        if (cur.kind === "video" && cur.file === c.file && !cur.poster) {
          applyPoster(cur, up.url, vw, vh);
          touched++;
        }
      }
      if (touched) scheduleSave();
    } catch {
      // leave the placeholder — the card is still fully playable on click
      cardEls.get(c.id)?.classList.remove("ld");
    } finally {
      posterInFlight.delete(c.file);
      if (local) URL.revokeObjectURL(src);
      v.removeAttribute("src");
      v.load();
    }
  }

  function addCardToDom(c: BoardCard, target: ParentNode = world) {
    const el = makeCardEl(c);
    cardEls.set(c.id, el);
    target.appendChild(el);
    positionCard(c);
  }

  function refreshSelection() {
    syncSelection(); // delta — a marquee sweep touches only changed cards
    refreshSelbar();
  }

  function updateCounts() {
    const v = state.cards.filter((c) => c.kind === "video").length;
    const i = state.cards.length - v;
    $("#mbCounts").textContent =
      `${v} video${v === 1 ? "" : "s"} · ${i} image${i === 1 ? "" : "s"} · ${state.bundles.length} bundle${state.bundles.length === 1 ? "" : "s"}`;
    $("#mbEmpty").hidden = state.cards.length > 0;
  }

  // ── resize (corner handles, aspect locked) ───────────────────────────────
  const CORNERS = ["tl", "tr", "bl", "br"] as const;
  function anchorFor(c: BoardCard, corner: string) {
    return {
      tl: { x: c.x + c.w, y: c.y + c.h },
      tr: { x: c.x, y: c.y + c.h },
      bl: { x: c.x + c.w, y: c.y },
      br: { x: c.x, y: c.y },
    }[corner]!;
  }
  function startResize(e: PointerEvent, c: BoardCard, corner: string) {
    e.stopPropagation();
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    pushUndo();
    resizing = { card: c, corner, anchor: anchorFor(c, corner), w0: c.w, h0: c.h };
  }
  on(window, "pointermove", (e: PointerEvent) => {
    if (!resizing) return;
    const { card: c, corner, anchor, w0, h0 } = resizing;
    const lp = local(e);
    const p = toWorld(lp.x, lp.y);
    const dx = Math.abs(p.x - anchor.x),
      dy = Math.abs(p.y - anchor.y);
    let k = Math.max(dx / w0, dy / h0);
    const maxDim = Math.max(w0, h0) * k;
    if (maxDim > MAX_DIM) k = MAX_DIM / Math.max(w0, h0);
    if (maxDim < MIN_DIM) k = MIN_DIM / Math.max(w0, h0);
    c.w = Math.round(w0 * k);
    c.h = Math.round(h0 * k);
    if (corner === "tl") {
      c.x = anchor.x - c.w;
      c.y = anchor.y - c.h;
    } else if (corner === "tr") {
      c.x = anchor.x;
      c.y = anchor.y - c.h;
    } else if (corner === "bl") {
      c.x = anchor.x - c.w;
      c.y = anchor.y;
    } else {
      c.x = anchor.x;
      c.y = anchor.y;
    }
    positionCard(c);
    throttledOverlay();
  });
  on(window, "pointerup", () => {
    if (resizing) {
      resizing = null;
      scheduleSave();
      refreshOverlay();
    }
  });

  // ── drop / upload ────────────────────────────────────────────────────────
  on(viewport, "dragover", (e: DragEvent) => e.preventDefault());
  on(viewport, "drop", async (e: DragEvent) => {
    e.preventDefault();
    const files = [...(e.dataTransfer?.files || [])];
    if (!files.length) return;
    pushUndo();
    const lp = local(e);
    const origin = toWorld(lp.x, lp.y);
    // R2 uploads take seconds-to-minutes — if the user switches boards
    // mid-flight, the remaining cards must NOT land on the new board.
    const bid = boardId;
    const n = files.length;
    // Landing positions upfront: small drops cascade like always; big drops
    // land in a ⌈√n⌉ grid — a +40px diagonal for 1000 files is a 40,000px line.
    const cols = Math.ceil(Math.sqrt(n));
    const posOf = (i: number) =>
      n <= 20
        ? { x: Math.round(origin.x - 120 + i * 40), y: Math.round(origin.y - 120 + i * 40) }
        : {
            x: Math.round(origin.x - 120 + (i % cols) * 270),
            y: Math.round(origin.y - 120 + Math.floor(i / cols) * 270),
          };
    // Per-file "uploading…" ghosts only for small drops — a thousand
    // CSS-animated ghost divs is its own lag machine. Big drops get ONE toast.
    const useGhosts = n <= 20;
    const mkGhost = (gx: number, gy: number, nm: string) => {
      const g = document.createElement("div");
      g.className = "card ghost";
      g.style.left = gx + "px";
      g.style.top = gy + "px";
      g.style.width = "240px";
      g.style.height = "240px";
      const l = document.createElement("span");
      l.className = "gl";
      l.textContent = "uploading…";
      const nmEl = document.createElement("span");
      nmEl.className = "gn";
      nmEl.textContent = nm;
      g.append(l, nmEl);
      world.appendChild(g);
      return g;
    };
    let done = 0;
    let failed = 0;
    if (!useGhosts) toast(`uploading 0/${n}…`);
    await parallel(files, 6, async (f, i) => {
      const pos = posOf(i);
      const ghost = useGhosts ? mkGhost(pos.x, pos.y, f.name) : null;
      try {
        const data = await deps.upload(f);
        ghost?.remove();
        if (!alive || boardId !== bid) return;
        const c: BoardCard = {
          id: uid(),
          kind: data.kind,
          file: data.url,
          name: data.name,
          x: pos.x,
          y: pos.y,
          w: 240,
          h: 240,
          naturalW: 0,
          naturalH: 0,
        };
        state.cards.push(c);
        cardIndex.set(c.id, c);
        addCardToDom(c); // lands as a placeholder instantly — O(1) per file
        if (c.kind === "video") queuePoster(c, f); // capture from the local File
        done++;
        if (!useGhosts) toast(`uploading ${done}/${n}…`);
      } catch (err) {
        ghost?.remove();
        failed++;
        if (!alive || boardId !== bid) return;
        if (useGhosts) toast(`${f.name}: ${err instanceof Error ? err.message : "upload failed"}`);
      }
    });
    if (!alive || boardId !== bid) return;
    if (!useGhosts) {
      toast(
        `${done} file${done === 1 ? "" : "s"} added${failed ? ` · ${failed} failed` : ""}`,
        undefined,
        failed === 0,
      );
    }
    updateCounts();
    refreshOverlay();
    scheduleSave();
  });

  // ── bundles ──────────────────────────────────────────────────────────────
  const shapeValid = (v: number, i: number) => v >= 1 && i >= 1 && (v === 1 || i === 1);
  function bundleValid(b: BoardBundle) {
    return shapeValid(b.videoIds.length, b.imageIds.length);
  }

  function createBundleFrom(cards: BoardCard[]) {
    const b: BoardBundle = {
      id: "b_" + state.nextBundleNum,
      num: state.nextBundleNum,
      videoIds: cards.filter((c) => c.kind === "video").map((c) => c.id),
      imageIds: cards.filter((c) => c.kind === "image").map((c) => c.id),
      resolution: "704x1280",
      fps: 30,
      hue: HUES[(state.nextBundleNum - 1) % HUES.length],
    };
    state.nextBundleNum += 1;
    state.bundles.push(b);
    afterMutation();
  }
  function extendBundleWith(b: BoardBundle, cards: BoardCard[]) {
    for (const c of cards) (c.kind === "video" ? b.videoIds : b.imageIds).push(c.id);
    afterMutation();
  }
  function removeFromBundle(bundleId: string, cardId: string) {
    const b = state.bundles.find((x) => x.id === bundleId);
    if (!b) return;
    b.videoIds = b.videoIds.filter((id) => id !== cardId);
    b.imageIds = b.imageIds.filter((id) => id !== cardId);
    if (!b.videoIds.length || !b.imageIds.length)
      state.bundles = state.bundles.filter((x) => x.id !== b.id);
    afterMutation();
  }
  function dissolveBundle(bundleId: string) {
    state.bundles = state.bundles.filter((x) => x.id !== bundleId);
    afterMutation();
  }
  function deleteCards(ids: string[]) {
    pushUndo();
    for (const id of ids) {
      const b = bundleOf(id);
      if (b) removeFromBundle(b.id, id);
      state.cards = state.cards.filter((c) => c.id !== id);
      cardIndex.delete(id);
      cardEls.get(id)?.remove();
      cardEls.delete(id);
      selection.delete(id);
      selRendered.delete(id);
      const pi = livePool.indexOf(id);
      if (pi >= 0) livePool.splice(pi, 1);
    }
    afterMutation();
  }
  function afterMutation() {
    hidePopover();
    updateCounts();
    refreshOverlay();
    scheduleSave();
  }

  // The selection bar's brain: what would B do right now?
  function selAction(): any {
    if (!selection.size) return null;
    const cards = [...selection].map(cardById).filter(Boolean) as BoardCard[];
    const inBundles = new Set(cards.map((c) => bundleOf(c.id)).filter(Boolean));
    const free = cards.filter((c) => !bundleOf(c.id));
    if (inBundles.size === 1 && !free.length) {
      const b = [...inBundles][0]!;
      const selIds = new Set(cards.map((c) => c.id));
      const vSel = b.videoIds.filter((id) => selIds.has(id)).length;
      const iSel = b.imageIds.filter((id) => selIds.has(id)).length;
      const touchesSingleton =
        (b.videoIds.length === 1 && vSel > 0) || (b.imageIds.length === 1 && iSel > 0);
      const isEverything = vSel + iSel === b.videoIds.length + b.imageIds.length;
      if (touchesSingleton || isEverything) {
        return { type: "dissolve", bundle: b, label: `Unbundle B${b.num} · B` };
      }
      return {
        type: "pop",
        bundle: b,
        cards,
        label: `Remove ${cards.length === 1 ? cards[0].kind : cards.length + " items"} from B${b.num} · B`,
      };
    }
    if (selection.size < 2) return null;
    if (inBundles.size > 1) {
      // sweep touching several bundles (e.g. select-all) → B unbundles every
      // touched bundle; loose cards in the selection are unaffected
      return {
        type: "dissolveAll",
        bundles: [...inBundles],
        label: `Unbundle ${inBundles.size} bundles · B`,
      };
    }
    if (inBundles.size === 1) {
      const b = [...inBundles][0]!;
      const v = b.videoIds.length + free.filter((c) => c.kind === "video").length;
      const i = b.imageIds.length + free.filter((c) => c.kind === "image").length;
      if (!shapeValid(v, i))
        return { reason: "invalid — a bundle is N videos + 1 image OR 1 video + N images" };
      return { type: "extend", bundle: b, cards: free, label: `Add ${free.length} to B${b.num} · B` };
    }
    const v = free.filter((c) => c.kind === "video").length;
    const i = free.filter((c) => c.kind === "image").length;
    if (!shapeValid(v, i)) return { reason: "needs N videos + 1 image or 1 video + N images" };
    return { type: "bundle", cards: free, label: `Bundle ${free.length} items · B` };
  }
  function runSelAction() {
    const a = selAction();
    if (!a || !a.type) return;
    pushUndo();
    if (a.type === "bundle") {
      createBundleFrom(a.cards);
      selection.clear();
    } else if (a.type === "extend") {
      extendBundleWith(a.bundle, a.cards);
      selection.clear();
    } else if (a.type === "dissolve") dissolveBundle(a.bundle.id);
    else if (a.type === "dissolveAll") for (const b of a.bundles) dissolveBundle(b.id);
    else if (a.type === "pop") for (const c of a.cards) removeFromBundle(a.bundle.id, c.id);
    refreshSelection();
  }

  // ── bridges to Bulk (Phase Z7) ───────────────────────────────────────────
  // Selection sends: all-videos → frames mode, all-images → images mode,
  // mixed → reason. Bundles expand to their video×image cross product with
  // PER-PAIR resolution/fps (the bundle's chips) + maxSeconds from each
  // clip's real duration. .missing cards are excluded, never sent.
  function selectedCards(): BoardCard[] {
    return [...selection].map(cardById).filter(Boolean) as BoardCard[];
  }
  function splitMissing(cards: BoardCard[]): { ok: BoardCard[]; missing: number } {
    const ok = cards.filter((c) => !isMissing(c.id));
    return { ok, missing: cards.length - ok.length };
  }
  async function sendSelectionToBulk() {
    const { ok, missing } = splitMissing(selectedCards());
    if (!ok.length) {
      toast("all selected files are missing — nothing to send");
      return;
    }
    const videos = ok.filter((c) => c.kind === "video");
    const images = ok.filter((c) => c.kind === "image");
    if (videos.length && images.length) return; // mixed — button never shows
    const sendVideos = deps.sendVideosToBulk;
    const sendImages = deps.sendImagesToBulk;
    if (!sendVideos || !sendImages) return; // dev mode off — button never shows
    await flushSave();
    if (missing) toast(`${missing} missing file${missing === 1 ? "" : "s"} skipped`);
    if (videos.length) sendVideos(videos.map((c) => ({ url: c.file, name: c.name })));
    else
      sendImages(
        images.map((c) => ({
          url: c.file,
          width: c.naturalW || undefined,
          height: c.naturalH || undefined,
        })),
      );
  }
  /** a video card's known length (seconds), else undefined */
  const clipSeconds = (c: BoardCard) =>
    typeof c.seconds === "number" && Number.isFinite(c.seconds) && c.seconds > 0 ? c.seconds : undefined;
  /** Wan clips → Bulk's clips mode (§8.5). More than MAX_WAN_CLIPS is refused, never
   *  truncated; clips over 14 s still go (with a warning) — Bulk shows them and refuses to
   *  queue until they are trimmed. .missing cards are skipped, as everywhere. */
  async function sendClipsToBulk(cards: BoardCard[], what: string) {
    const { ok, missing } = splitMissing(cards.filter((c) => c.kind === "video"));
    if (!ok.length) {
      toast(missing ? "all the clips are missing — nothing to send" : "no clips to send");
      return;
    }
    if (ok.length > MAX_WAN_CLIPS) {
      toast(
        `${what} has ${ok.length} clips — Wan batches take at most ${MAX_WAN_CLIPS}`,
        "nothing was sent · select fewer and send again",
      );
      return;
    }
    await flushSave();
    const long = ok.filter((c) => (clipSeconds(c) ?? 0) > CLIP_MAX_SECONDS + 0.05).length;
    const notes = [
      long
        ? `${long} clip${long === 1 ? " is" : "s are"} over ${CLIP_MAX_SECONDS} s — Bulk will refuse ${long === 1 ? "it" : "them"}`
        : "",
      missing ? `${missing} missing file${missing === 1 ? "" : "s"} skipped` : "",
    ].filter(Boolean);
    if (notes.length) toast(notes.join(" · "));
    deps.sendClipsToBulk(
      ok.map((c) => {
        const s = clipSeconds(c);
        return s ? { url: c.file, name: c.name, seconds: s } : { url: c.file, name: c.name };
      }),
    );
  }
  let selbarKey = ""; // rebuilt only when the bar's CONTENT would change
  function refreshSelbar() {
    const a = selAction();
    const selCards = selectedCards();
    const vidCount = selCards.filter((c) => c.kind === "video").length;
    const key = selection.size
      ? `${selection.size}|${vidCount}|${a?.label ?? a?.reason ?? ""}`
      : "";
    if (key === selbarKey) return;
    selbarKey = key;
    if (!selection.size) {
      selbar.hidden = true;
      return;
    }
    selbar.hidden = false;
    selbar.innerHTML = "";
    if (a?.type) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = a.label;
      btn.addEventListener("click", runSelAction);
      selbar.appendChild(btn);
    } else if (a?.reason) {
      const span = document.createElement("span");
      span.textContent = `${selection.size} selected — ${a.reason}`;
      selbar.appendChild(span);
    }
    // bridge: homogeneous selections travel to Bulk (frames / images: only
    // when the image deps were passed — dev mode on)
    const cards = selectedCards();
    const vids = cards.filter((c) => c.kind === "video").length;
    const imgs = cards.length - vids;
    if (cards.length && (vids === 0 || imgs === 0) && deps.sendVideosToBulk && deps.sendImagesToBulk) {
      const send = document.createElement("button");
      send.type = "button";
      send.className = "sec";
      send.textContent = vids
        ? `Send ${vids} to Bulk ▸ frames`
        : `Send ${imgs} to Bulk ▸ images`;
      send.addEventListener("click", sendSelectionToBulk);
      selbar.appendChild(send);
    }
    // an all-video selection can also go as Wan 3.0 clips (one video each)
    if (vids > 0 && imgs === 0) {
      const wan = document.createElement("button");
      wan.type = "button";
      wan.className = "sec";
      wan.textContent = "Send to Bulk · Wan clips";
      wan.title = `each clip becomes a Wan 3.0 video of one character · at most ${MAX_WAN_CLIPS} clips, ${CLIP_MAX_SECONDS} s each`;
      wan.addEventListener("click", () => void sendClipsToBulk(selectedCards(), "the selection"));
      selbar.appendChild(wan);
    }
    const ex = document.createElement("button");
    ex.type = "button";
    ex.className = "sec";
    ex.textContent = `Export ${selection.size} · E`;
    ex.addEventListener("click", exportSelected);
    selbar.appendChild(ex);
  }

  // ── export = SELECTION, always (Daniel's rule) ───────────────────────────
  // Bundles whose members are ALL selected export as bundles (b01_ prefixes +
  // manifest jobs); every other selected card exports under its own name.
  // Both together when both are selected. Nothing outside the selection ever
  // rides along.
  const extOf = (c: BoardCard) =>
    c.file.split("?")[0].match(/\.[a-z0-9]+$/i)?.[0] ?? (c.kind === "video" ? ".mp4" : ".png");
  async function exportSelected() {
    const sel = selectedCards();
    if (!sel.length) {
      toast("select cards first — export zips exactly the selection");
      return;
    }
    const { ok, missing } = splitMissing(sel);
    if (!ok.length) {
      toast("all selected files are missing — nothing to export");
      return;
    }
    const okIds = new Set(ok.map((c) => c.id));
    const fullBundles = state.bundles
      .filter((b) => bundleValid(b) && [...b.videoIds, ...b.imageIds].every((id) => okIds.has(id)))
      .sort((a, b) => a.num - b.num);
    const bundledIds = new Set(fullBundles.flatMap((b) => [...b.videoIds, ...b.imageIds]));
    const loose = ok.filter((c) => !bundledIds.has(c.id));

    const files: { url: string; name: string }[] = [];
    /* eslint-disable @typescript-eslint/no-explicit-any */
    let manifest: any;
    if (fullBundles.length) {
      manifest = { exportedAt: new Date().toISOString(), bundles: [], loose: loose.map((c) => c.name) };
      fullBundles.forEach((b, i) => {
        const bid = `b${String(i + 1).padStart(2, "0")}`;
        const vids = b.videoIds.map(cardById).filter(Boolean) as BoardCard[];
        const imgs = b.imageIds.map(cardById).filter(Boolean) as BoardCard[];
        const entry: any = {
          id: bid,
          shape: `${vids.length}v+${imgs.length}i`,
          files: [],
        };
        const exported: Record<string, string> = {};
        (
          [
            ["video", vids],
            ["img", imgs],
          ] as const
        ).forEach(([role, cards]) => {
          cards.forEach((c, n) => {
            const ename = `${bid}_${role}${n + 1}${extOf(c)}`;
            files.push({ url: c.file, name: ename });
            entry.files.push({
              role: role === "video" ? "video" : "image",
              exported: ename,
              original: c.name,
            });
            exported[c.id] = ename;
          });
        });
        manifest.bundles.push(entry);
      });
    }
    for (const c of loose) {
      // sanitize: "/" in a name would create folders inside the zip
      const base = c.name.replace(/[/\\]/g, "-");
      files.push({ url: c.file, name: /\.[a-z0-9]+$/i.test(base) ? base : base + extOf(c) });
    }

    try {
      toast("zipping…");
      const r = await deps.zipFiles(files, fullBundles.length ? "bundles" : "selection", manifest);
      const skippedTotal = missing + r.skipped;
      toast(
        `Exported ${fullBundles.length ? `${fullBundles.length} bundle${fullBundles.length === 1 ? "" : "s"}` : ""}${fullBundles.length && loose.length ? " + " : ""}${loose.length ? `${loose.length} file${loose.length === 1 ? "" : "s"}` : ""}${skippedTotal ? ` · ${skippedTotal} missing skipped` : ""}`,
        undefined,
        true,
      );
    } catch (e) {
      toast("export failed: " + (e instanceof Error ? e.message : e));
    }
  }

  // ── overlay rendering, split for the no-lag contract ─────────────────────
  // Full rebuilds happen ONLY on mutations (refreshOverlay). Pan/zoom does
  // none of this (CSS vars); drags reposition chips in place; marquee moves
  // touch only cards whose selection state changed.

  /** delta-render .sel + handles: only cards entering/leaving the selection */
  function syncSelection() {
    for (const id of [...selRendered]) {
      if (selection.has(id)) continue;
      selRendered.delete(id);
      const el = cardEls.get(id);
      if (!el) continue;
      el.classList.remove("sel");
      el.querySelectorAll(".handle").forEach((h) => h.remove());
    }
    for (const id of selection) {
      if (selRendered.has(id)) continue;
      selRendered.add(id);
      const el = cardEls.get(id);
      if (!el) continue;
      el.classList.add("sel");
      for (const corner of CORNERS) {
        const h = document.createElement("div");
        h.className = "handle " + corner; // sized by var(--hs) — zoom-proof
        h.addEventListener("pointerdown", (e) => {
          const c = cardById(id);
          if (c) startResize(e as PointerEvent, c, corner);
        });
        el.appendChild(h);
      }
    }
  }

  /** bundle rings — width rides var(--ring), so this runs only on mutations */
  function syncRings() {
    for (const [id, el] of cardEls) {
      const b = bundleOf(id);
      el.style.boxShadow = b
        ? `0 0 0 var(--ring, 2px) hsl(${b.hue} 70% 55%), 0 1px 8px rgba(0,0,0,.5)`
        : "";
    }
  }

  /** chips: rebuild nodes only when the bundle set changes; drags just move
   *  the existing nodes (position-only pass) */
  function layoutChips(rebuild: boolean) {
    if (rebuild) {
      const aliveB = new Set(state.bundles.map((b) => b.id));
      for (const [bid, el] of [...chipEls]) {
        if (!aliveB.has(bid)) {
          el.remove();
          chipEls.delete(bid);
        }
      }
    }
    for (const b of state.bundles) {
      const members = [...b.videoIds, ...b.imageIds].map(cardById).filter(Boolean) as BoardCard[];
      let chip = chipEls.get(b.id);
      if (!members.length) {
        chip?.remove();
        chipEls.delete(b.id);
        continue;
      }
      if (rebuild || !chip) {
        chip?.remove();
        chip = document.createElement("div");
        chip.className = "chip";
        // inverse scale + gap are pure CSS vars — zooming never touches chips
        chip.style.transform =
          "translate(-50%, calc(-100% - (8px * var(--inv, 1)))) scale(var(--inv, 1))";
        chip.style.transformOrigin = "center bottom";
        chip.innerHTML =
          `<span class="dot" style="background:hsl(${b.hue} 70% 55%)"></span>` +
          `B${b.num} · ${b.videoIds.length}v+${b.imageIds.length}i`;
        chip.addEventListener("pointerdown", (e) => e.stopPropagation());
        chip.addEventListener("click", (e) => {
          e.stopPropagation();
          const bb = state.bundles.find((x) => x.id === b.id);
          if (!bb) return;
          const lp = local(e as MouseEvent);
          showPopover(bb, lp.x, lp.y);
        });
        chipsHost.appendChild(chip);
        chipEls.set(b.id, chip);
      }
      const top = members.reduce((m, c) => (c.y < m.y ? c : m));
      const cxs = members.map((c) => c.x + c.w / 2);
      chip.style.left = (Math.min(...cxs) + Math.max(...cxs)) / 2 + "px";
      chip.style.top = top.y + "px";
    }
  }

  // drag/resize frames: chips follow their members; everything else is free
  let overlayRaf = 0;
  function throttledOverlay() {
    if (overlayRaf) return;
    overlayRaf = requestAnimationFrame(() => {
      overlayRaf = 0;
      layoutChips(false);
    });
  }

  /** mutation-time full refresh */
  function refreshOverlay() {
    syncSelection();
    syncRings();
    layoutChips(true);
    refreshSelbar();
  }

  // ── popover (root-local coordinates) ─────────────────────────────────────
  const popover = $("#mbPopover");
  function showPopover(b: BoardBundle, sx: number, sy: number) {
    popover.innerHTML = "";
    const h3 = document.createElement("h4");
    h3.textContent = "Members";
    popover.appendChild(h3);
    for (const id of [...b.videoIds, ...b.imageIds]) {
      const c = cardById(id);
      if (!c) continue;
      const row = document.createElement("div");
      row.className = "member";
      const nm = document.createElement("span");
      nm.textContent = `${c.kind === "video" ? "▶" : "▣"} ${c.name.length > 22 ? c.name.slice(0, 21) + "…" : c.name}`;
      const x = document.createElement("button");
      x.type = "button";
      x.textContent = "✕";
      x.title = "remove from bundle";
      x.addEventListener("click", () => {
        pushUndo();
        removeFromBundle(b.id, id);
      });
      row.append(nm, x);
      popover.appendChild(row);
    }
    // its videos (only) → Bulk · Wan 3.0 clips
    const clips = b.videoIds.map(cardById).filter(Boolean) as BoardCard[];
    if (clips.length) {
      const send = document.createElement("button");
      send.className = "tobulk";
      send.type = "button";
      send.textContent = `Send B${b.num} clips → Bulk · Wan`;
      send.title = `${clips.length} clip${clips.length === 1 ? "" : "s"} → one Wan 3.0 video each (the bundle's images stay)`;
      send.addEventListener("click", () => {
        hidePopover();
        void sendClipsToBulk(clips, `B${b.num}`);
      });
      popover.appendChild(send);
    }
    const un = document.createElement("button");
    un.className = "unbundle";
    un.type = "button";
    un.textContent = "Unbundle";
    un.addEventListener("click", () => {
      pushUndo();
      dissolveBundle(b.id);
    });
    popover.appendChild(un);
    popover.hidden = false;
    const w = 230,
      pad = 10;
    popover.style.left = Math.min(vw() - w - pad, Math.max(pad, sx - w / 2)) + "px";
    popover.style.top = Math.min(vh() - popover.offsetHeight - pad, sy + 12) + "px";
  }
  function hidePopover() {
    popover.hidden = true;
  }
  on(document, "pointerdown", (e: PointerEvent) => {
    if (!popover.hidden && !popover.contains(e.target as Node)) hidePopover();
  });

  // ── clipboard (⌘C / ⌘V — works across boards, media is shared R2) ────────
  function copySelection() {
    const cards = selectedCards();
    if (!cards.length) return;
    const ids = new Set(cards.map((c) => c.id));
    const bundles = state.bundles
      .filter((b) => [...b.videoIds, ...b.imageIds].every((id) => ids.has(id)))
      .map((b) => ({
        videoIds: [...b.videoIds],
        imageIds: [...b.imageIds],
        resolution: b.resolution,
        fps: b.fps,
      }));
    localStorage.setItem("rs.mb.clip", JSON.stringify({ cards, bundles }));
    toast(
      `Copied ${cards.length} item${cards.length === 1 ? "" : "s"}${bundles.length ? ` + ${bundles.length} bundle${bundles.length === 1 ? "" : "s"}` : ""} — ⌘V pastes on any board`,
    );
  }
  function pasteClipboard() {
    let clip: { cards: BoardCard[]; bundles?: any[] } | null = null;
    try {
      clip = JSON.parse(localStorage.getItem("rs.mb.clip") || "null");
    } catch {
      /* stale */
    }
    if (!clip?.cards?.length) return;
    pushUndo();
    const minX = Math.min(...clip.cards.map((c) => c.x)),
      maxX = Math.max(...clip.cards.map((c) => c.x + c.w));
    const minY = Math.min(...clip.cards.map((c) => c.y)),
      maxY = Math.max(...clip.cards.map((c) => c.y + c.h));
    const ctr = toWorld(vw() / 2, vh() / 2);
    let dx = Math.round(ctr.x - (minX + maxX) / 2),
      dy = Math.round(ctr.y - (minY + maxY) / 2);
    while (
      clip.cards.some((src) => state.cards.some((c) => c.x === src.x + dx && c.y === src.y + dy))
    ) {
      dx += 30;
      dy += 30;
    }
    const idMap: Record<string, string> = {};
    selection.clear();
    for (const src of clip.cards) {
      const c = { ...src, id: uid(), x: src.x + dx, y: src.y + dy };
      idMap[src.id] = c.id;
      state.cards.push(c);
      cardIndex.set(c.id, c);
      addCardToDom(c);
      queuePoster(c); // no-op when the copied card already carries a poster
      selection.add(c.id);
    }
    for (const b of clip.bundles || []) {
      state.bundles.push({
        id: "b_" + state.nextBundleNum,
        num: state.nextBundleNum,
        videoIds: b.videoIds.map((id: string) => idMap[id]).filter(Boolean),
        imageIds: b.imageIds.map((id: string) => idMap[id]).filter(Boolean),
        resolution: b.resolution || "704x1280",
        fps: b.fps || 30,
        hue: HUES[(state.nextBundleNum - 1) % HUES.length],
      });
      state.nextBundleNum += 1;
    }
    updateCounts();
    refreshOverlay(); // pasted bundles need their rings + chips
    scheduleSave();
  }

  // ── keyboard ─────────────────────────────────────────────────────────────
  on(window, "keydown", (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (trim) {
      // trim editor swallows the keyboard
      if (e.key === "Escape" && !trim.busy) closeTrim();
      else if (e.key === " ") {
        e.preventDefault();
        tTogglePlay();
      }
      return;
    }
    const mod = e.metaKey || e.ctrlKey;
    if (mod && (e.key === "z" || e.key === "Z")) {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (mod && (e.key === "=" || e.key === "+")) {
      e.preventDefault();
      const c = viewCenter();
      zoomAround(c.x, c.y, 1.25);
    } else if (mod && e.key === "-") {
      e.preventDefault();
      const c = viewCenter();
      zoomAround(c.x, c.y, 0.8);
    } else if (mod && e.key === "0") {
      e.preventDefault();
      const c = viewCenter();
      setScale(1, c.x, c.y);
    } else if (mod && e.key === "1") {
      e.preventDefault();
      fitAll();
    } else if (mod && (e.key === "c" || e.key === "C") && selection.size) {
      copySelection();
    } else if (mod && (e.key === "v" || e.key === "V")) {
      pasteClipboard();
    } else if ((e.key === "b" || e.key === "B") && !mod) {
      runSelAction();
    } else if ((e.key === "e" || e.key === "E") && !mod && selection.size) {
      exportSelected();
    } else if ((e.key === "t" || e.key === "T") && !mod && selection.size === 1) {
      const c = cardById([...selection][0]);
      if (c?.kind === "video") openTrim(c);
    } else if ((e.key === "Delete" || e.key === "Backspace") && selection.size) {
      e.preventDefault();
      deleteCards([...selection]);
    } else if (e.key === "Escape") {
      selection.clear();
      refreshSelection();
      hidePopover();
    }
  });

  // ── boards (multiple pages) ──────────────────────────────────────────────
  const boardBtn = $("#mbBoardBtn");
  const boardPop = $("#mbBoardPop");

  function resetCanvas() {
    for (const el of cardEls.values()) el.remove();
    cardEls.clear();
    // stray upload ghosts from an interrupted drop must not haunt a new board
    world.querySelectorAll(".card.ghost").forEach((g) => g.remove());
    for (const el of chipEls.values()) el.remove();
    chipEls.clear();
    selRendered.clear();
    livePool.length = 0;
    posterQueue.length = 0;
    selbarKey = "";
    selbar.hidden = true;
    selection.clear();
    undoStack.length = 0;
    redoStack.length = 0;
    drag = null;
    resizing = null;
  }
  async function openBoard(id: string) {
    await flushSave();
    await loadInto(id);
  }
  /** load WITHOUT saving first — the conflict-reload path must not recurse */
  async function loadInto(id: string) {
    let loaded: { state: BoardState; rev: number };
    try {
      loaded = await deps.loadBoard(id);
    } catch (e) {
      toast(e instanceof Error ? e.message : "board not found");
      return;
    }
    if (!alive) return;
    boardId = id;
    boardRev = loaded.rev;
    localStorage.setItem("rs.mb.board", id);
    state = loaded.state;
    state.view = state.view || { x: 0, y: 0, scale: 1 };
    state.name = state.name || "Untitled";
    state.bundles = (state.bundles || []).filter(bundleValid);
    state.nextBundleNum = state.nextBundleNum || 1;
    state.cards = state.cards || [];
    reindexCards();
    resetCanvas();
    // perf: one reflow instead of n — every card lands in a fragment
    const frag = document.createDocumentFragment();
    for (const c of state.cards) addCardToDom(c, frag);
    world.appendChild(frag);
    applyView();
    updateCounts();
    refreshOverlay();
    boardBtn.textContent = state.name + " ▾";
    boardPop.hidden = true;
    // poster backfill starts AFTER first paint settles, never against it
    setTimeout(() => {
      if (!alive || boardId !== id) return;
      for (const c of state.cards) queuePoster(c);
    }, 800);
  }
  async function createBoard() {
    const id = await deps.createBoard("Board " + String(Math.floor(Math.random() * 9000) + 1000));
    if (!alive) return;
    await openBoard(id);
    // Only offer the rename when the new board actually opened AND we're
    // still mounted — never rename some previously open board.
    if (alive && boardId === id) startRename();
  }
  // Inline rename (no browser prompt): the topbar board button swaps to an
  // input; Enter/blur commit, Esc cancels. The global shortcut handler
  // already ignores INPUT targets, so typing b/t/space here is safe.
  const nameInput = $("#mbBoardName") as HTMLInputElement;
  let renameFor: string | null = null;
  function startRename() {
    renameFor = boardId;
    nameInput.value = state.name;
    boardBtn.hidden = true;
    nameInput.hidden = false;
    nameInput.focus();
    nameInput.select();
  }
  function endRename(commit: boolean) {
    if (renameFor === null) return;
    const forBoard = renameFor;
    renameFor = null;
    nameInput.hidden = true;
    boardBtn.hidden = false;
    if (!commit || !alive || boardId !== forBoard) return;
    const name = nameInput.value.trim().slice(0, 60);
    if (name && name !== state.name) {
      state.name = name;
      boardBtn.textContent = state.name + " ▾";
      scheduleSave();
    }
  }
  on(nameInput, "keydown", (e: KeyboardEvent) => {
    if (e.key === "Enter") endRename(true);
    else if (e.key === "Escape") endRename(false);
  });
  on(nameInput, "blur", () => endRename(true));
  async function showBoardPop() {
    const boards = await deps.listBoards().catch(() => [] as BoardListing[]);
    if (!alive) return;
    boardPop.innerHTML = "";
    for (const b of boards) {
      const row = document.createElement("div");
      row.className = "row" + (b.id === boardId ? " on" : "");
      const n = document.createElement("span");
      n.className = "n";
      n.textContent = b.name;
      const m = document.createElement("span");
      m.className = "m";
      m.textContent = `${b.cardCount}`;
      row.append(n, m);
      if (b.id !== boardId) {
        const del = document.createElement("button");
        del.className = "del";
        del.type = "button";
        del.textContent = "✕";
        del.title = "delete board";
        del.addEventListener("click", async (e) => {
          e.stopPropagation();
          // two-step instead of a browser confirm: first click arms
          if (del.dataset.arm !== "1") {
            del.dataset.arm = "1";
            del.textContent = "sure?";
            del.classList.add("arm");
            setTimeout(() => {
              del.dataset.arm = "";
              del.textContent = "✕";
              del.classList.remove("arm");
            }, 2500);
            return;
          }
          await deps.deleteBoard(b.id).catch(() => {});
          showBoardPop();
        });
        row.appendChild(del);
      }
      row.addEventListener("click", () => {
        if (b.id !== boardId) openBoard(b.id);
        else boardPop.hidden = true;
      });
      boardPop.appendChild(row);
    }
    const foot = document.createElement("div");
    foot.className = "foot";
    const nb = document.createElement("button");
    nb.type = "button";
    nb.textContent = "New board";
    nb.addEventListener("click", createBoard);
    const rn = document.createElement("button");
    rn.type = "button";
    rn.textContent = "Rename";
    rn.addEventListener("click", () => {
      boardPop.hidden = true;
      startRename();
    });
    foot.append(nb, rn);
    boardPop.appendChild(foot);
    boardPop.hidden = false;
    const r = boardBtn.getBoundingClientRect();
    boardPop.style.left = Math.round(r.left - rootRect().left) + "px";
  }
  on(boardBtn, "click", () => {
    if (boardPop.hidden) showBoardPop();
    else boardPop.hidden = true;
  });
  on(document, "pointerdown", (e: PointerEvent) => {
    if (!boardPop.hidden && !boardPop.contains(e.target as Node) && e.target !== boardBtn)
      boardPop.hidden = true;
  });

  // ── topbar: export zip (export = SELECTION, always) ──────────────────────
  on($("#mbExportBtn"), "click", exportSelected);

  // ── volume ───────────────────────────────────────────────────────────────
  const volSlider = $("#mbVol") as HTMLInputElement;
  volSlider.value = String(Math.round(videoVolume * 100));
  on(volSlider, "input", () => {
    videoVolume = Number(volSlider.value) / 100;
    localStorage.setItem("rs.mb.volume", volSlider.value);
    for (const el of cardEls.values()) {
      const v = el.querySelector("video");
      if (v) v.volume = videoVolume;
    }
  });

  // ── trim editor (macOS QuickTime-style) ──────────────────────────────────
  // Identical UI to the local tool; the cut happens server-side via
  // deps.trim (ffmpeg on Vercel reading the R2 URL directly).
  const trimEl = $("#mbTrim"),
    tpanel = $("#mbTrim .tpanel"),
    tvid = $("#mbTvid") as HTMLVideoElement,
    tline = $("#mbTline"),
    tstrip = $("#mbTstrip"),
    tselEl = $("#mbTsel"),
    tgripL = $("#mbTrim .grip.l"),
    tgripR = $("#mbTrim .grip.r"),
    tphead = $("#mbTphead"),
    tshadeL = $("#mbTrim .tshade.l"),
    tshadeR = $("#mbTrim .tshade.r"),
    tplayBtn = $("#mbTplay"),
    trangeEl = $("#mbTrange");
  const PLAY_ICON =
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="7 3 21 12 7 21 7 3"/></svg>';
  const PAUSE_ICON =
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="5" height="16" rx="1"/><rect x="14" y="4" width="5" height="16" rx="1"/></svg>';
  let trim: { card: BoardCard; dur: number; tin: number; tout: number; busy: boolean } | null =
    null;
  let tdrag: "in" | "out" | "scrub" | null = null;

  function fmtT(t: number) {
    const m = Math.floor(t / 60),
      s = t - m * 60;
    return m + ":" + (s < 10 ? "0" : "") + s.toFixed(1);
  }

  function openTrim(c: BoardCard) {
    const cardEl = cardEls.get(c.id);
    if (cardEl?.classList.contains("missing")) {
      toast("file is missing — can't trim");
      return;
    }
    closeTrim();
    trim = { card: c, dur: 0, tin: 0, tout: 0, busy: false };
    const t = trim;
    tstrip.innerHTML = "";
    // NO crossOrigin here — the preview never touches a canvas, and R2's
    // cached responses can lack CORS headers (only buildStrip needs it, with
    // a cache-buster to force a CORS-carrying edge MISS).
    tvid.removeAttribute("crossorigin");
    tvid.src = c.file;
    tvid.loop = false;
    tvid.muted = false;
    tvid.volume = videoVolume;
    setTrimBusy(false);
    tpanel.style.visibility = "hidden";
    trimEl.hidden = false;
    tvid.addEventListener(
      "loadedmetadata",
      () => {
        if (trim !== t) return;
        t.dur = tvid.duration || 0;
        t.tout = t.dur;
        placeTrimPanel(cardEl);
        buildStrip(t);
      },
      { once: true },
    );
    requestAnimationFrame(trimRaf);
  }

  function closeTrim() {
    if (!trim) return;
    trim = null;
    tdrag = null;
    tvid.pause();
    tvid.removeAttribute("src");
    tvid.load();
    tstrip.innerHTML = "";
    trimEl.hidden = true;
  }

  function placeTrimPanel(cardEl?: HTMLElement) {
    tpanel.style.left = "0px";
    tpanel.style.top = "0px";
    const pw = tpanel.offsetWidth,
      ph = tpanel.offsetHeight;
    const rr = rootRect();
    const cr = cardEl?.getBoundingClientRect();
    const r = cr
      ? { left: cr.left - rr.left, right: cr.right - rr.left, top: cr.top - rr.top, height: cr.height }
      : { left: vw() / 2, right: vw() / 2, top: vh() / 2, height: 0 };
    let left = r.right + 18;
    if (left + pw > vw() - 12) left = r.left - pw - 18;
    if (left < 12) left = Math.max(12, (vw() - pw) / 2);
    const top = Math.min(vh() - ph - 12, Math.max(56, r.top + r.height / 2 - ph / 2));
    tpanel.style.left = Math.round(left) + "px";
    tpanel.style.top = Math.round(top) + "px";
    tpanel.style.visibility = "";
  }

  async function buildStrip(t: NonNullable<typeof trim>) {
    const lineW = tline.clientWidth,
      lineH = tline.clientHeight;
    const v = document.createElement("video");
    // The filmstrip draws frames to canvas → crossOrigin required; the
    // cache-buster forces an edge MISS so the response carries CORS headers
    // (cached R2 objects can lack them — the app-wide workaround).
    v.crossOrigin = "anonymous";
    const src = t.card.file;
    v.src = `${src}${src.includes("?") ? "&" : "?"}cors=${Date.now()}`;
    v.muted = true;
    v.preload = "auto";
    await new Promise((res) => v.addEventListener("loadedmetadata", res, { once: true }));
    if (trim !== t || !alive) return;
    const aspect = v.videoWidth / v.videoHeight || 0.6;
    const th = lineH,
      tw = Math.max(16, Math.round(th * aspect));
    const n = Math.max(1, Math.ceil(lineW / tw));
    for (let i = 0; i < n; i++) {
      if (trim !== t || !alive) return;
      v.currentTime = Math.min((t.dur * (i + 0.5)) / n, Math.max(0, t.dur - 0.05));
      await new Promise((res) => v.addEventListener("seeked", res, { once: true }));
      if (trim !== t || !alive) return;
      const cnv = document.createElement("canvas");
      cnv.width = tw * 2;
      cnv.height = th * 2;
      cnv.style.width = tw + "px";
      try {
        cnv.getContext("2d")!.drawImage(v, 0, 0, cnv.width, cnv.height);
      } catch {
        /* decode hiccup — skip frame */
      }
      tstrip.appendChild(cnv);
    }
  }

  function trimRaf() {
    if (!alive || !trim) return;
    if (trim.dur && !tvid.paused && tvid.currentTime >= trim.tout) {
      tvid.pause();
      tvid.currentTime = trim.tout;
    }
    renderTrim();
    requestAnimationFrame(trimRaf);
  }

  function renderTrim() {
    if (!trim || !trim.dur) return;
    const { dur, tin, tout } = trim;
    const pIn = (tin / dur) * 100,
      pOut = (tout / dur) * 100;
    tselEl.style.left = pIn + "%";
    tselEl.style.width = pOut - pIn + "%";
    tgripL.style.left = pIn + "%";
    tgripR.style.left = `calc(${pOut}% - 14px)`;
    tshadeL.style.left = "0";
    tshadeL.style.width = pIn + "%";
    tshadeR.style.left = pOut + "%";
    tshadeR.style.right = "0";
    const t = Math.min(Math.max(tvid.currentTime || 0, tin), tout);
    tphead.style.left = `calc(${(t / dur) * 100}% - 1px)`;
    trangeEl.textContent = `${fmtT(t)} · trim ${fmtT(tin)} – ${fmtT(tout)} · ${(tout - tin).toFixed(1)}s`;
    tplayBtn.innerHTML = tvid.paused ? PLAY_ICON : PAUSE_ICON;
  }

  function tlineMove(e: PointerEvent) {
    if (!trim || !trim.dur || !tdrag) return;
    const r = tline.getBoundingClientRect();
    const t = Math.min(trim.dur, Math.max(0, ((e.clientX - r.left) / r.width) * trim.dur));
    if (tdrag === "in") {
      trim.tin = Math.max(0, Math.min(t, trim.tout - 0.1));
      tvid.pause();
      tvid.currentTime = trim.tin; // live preview of the in frame, like macOS
    } else if (tdrag === "out") {
      trim.tout = Math.min(trim.dur, Math.max(t, trim.tin + 0.1));
      tvid.pause();
      tvid.currentTime = trim.tout;
    } else {
      tvid.currentTime = Math.min(Math.max(t, trim.tin), trim.tout);
    }
  }
  on(tline, "pointerdown", (e: PointerEvent) => {
    if (!trim || !trim.dur) return;
    e.stopPropagation();
    tline.setPointerCapture(e.pointerId);
    tdrag = e.target === tgripL ? "in" : e.target === tgripR ? "out" : "scrub";
    tlineMove(e);
  });
  on(tline, "pointermove", (e: PointerEvent) => {
    if (tdrag) tlineMove(e);
  });
  on(tline, "pointerup", () => {
    tdrag = null;
  });

  function tTogglePlay() {
    if (!trim || !trim.dur) return;
    if (tvid.paused) {
      if (tvid.currentTime < trim.tin || tvid.currentTime >= trim.tout - 0.03)
        tvid.currentTime = trim.tin;
      tvid.play().catch(() => {});
    } else tvid.pause();
  }
  on(tplayBtn, "click", tTogglePlay);
  on($("#mbTrim .tstage"), "click", tTogglePlay);
  // A source that won't load must never leave a dead dim overlay — close
  // with an explanation instead (review finding: silent blank veil).
  on(tvid, "error", () => {
    if (trim && tvid.getAttribute("src")) {
      toast("couldn't load the video for trimming — is the file missing?");
      closeTrim();
    }
  });
  on(tvid, "timeupdate", () => {
    if (trim && trim.dur && !tvid.paused && tvid.currentTime >= trim.tout) {
      tvid.pause();
      tvid.currentTime = trim.tout;
    }
  });

  function setTrimBusy(b: boolean) {
    ($("#mbTcancel") as HTMLButtonElement).disabled = b;
    ($("#mbTnew") as HTMLButtonElement).disabled = b;
    ($("#mbTreplace") as HTMLButtonElement).disabled = b;
  }
  async function saveTrim(mode: "replace" | "new") {
    if (!trim || trim.busy || !trim.dur) return;
    const t = trim;
    t.busy = true;
    setTrimBusy(true);
    const btn = (mode === "replace" ? $("#mbTreplace") : $("#mbTnew")) as HTMLButtonElement;
    const oldLabel = btn.textContent;
    btn.textContent = "Trimming…";
    tvid.pause();
    try {
      const data = await deps.trim(t.card, t.tin, t.tout);
      if (!alive) return;
      pushUndo();
      const c = t.card;
      // the cut's length, as the trim route measured it (its range) — else the range asked for
      const cutSeconds =
        typeof data.seconds === "number" && Number.isFinite(data.seconds) && data.seconds > 0
          ? Math.round(data.seconds * 1000) / 1000
          : Math.round((t.tout - t.tin) * 1000) / 1000;
      if (mode === "replace") {
        c.file = data.url; // old file stays on R2 so ⌘Z still shows it
        c.poster = undefined; // the old frame belongs to the old cut
        c.seconds = cutSeconds;
        cardEls.get(c.id)?.remove();
        cardEls.delete(c.id);
        selRendered.delete(c.id);
        const pi = livePool.indexOf(c.id); // its player died with the element
        if (pi >= 0) livePool.splice(pi, 1);
        addCardToDom(c);
        queuePoster(c);
      } else {
        const nc: BoardCard = {
          id: uid(),
          kind: "video",
          file: data.url,
          name: t.card.name.replace(/\.[^.]*$/, "") + "-trim.mp4",
          x: Math.round(c.x + c.w + 24),
          y: c.y,
          w: c.w,
          h: c.h,
          naturalW: c.naturalW,
          naturalH: c.naturalH,
          seconds: cutSeconds,
        };
        state.cards.push(nc);
        cardIndex.set(nc.id, nc);
        addCardToDom(nc);
        queuePoster(nc);
        selection.clear();
        selection.add(nc.id);
      }
      updateCounts();
      refreshOverlay();
      scheduleSave();
      closeTrim();
      toast(
        `Trimmed to ${(t.tout - t.tin).toFixed(1)}s — ${mode === "replace" ? "original replaced" : "new clip added"}`,
        undefined,
        true,
      );
    } catch (err) {
      toast("trim failed: " + (err instanceof Error ? err.message : err));
    } finally {
      t.busy = false;
      btn.textContent = oldLabel;
      if (trim === t) setTrimBusy(false);
    }
  }
  on($("#mbTreplace"), "click", () => saveTrim("replace"));
  on($("#mbTnew"), "click", () => saveTrim("new"));
  on($("#mbTcancel"), "click", closeTrim);
  on(trimEl, "pointerdown", (e: PointerEvent) => {
    if (e.target === trimEl && !trim?.busy) closeTrim();
  });

  // ── toast ────────────────────────────────────────────────────────────────
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  function toast(msg: unknown, detail?: string, ok?: boolean) {
    const el = $("#mbToast");
    el.className = ok ? "ok" : "";
    el.innerHTML = "";
    el.appendChild(document.createTextNode(String(msg)));
    if (detail) {
      const d = document.createElement("div");
      d.className = "d";
      d.textContent = detail;
      el.appendChild(d);
    }
    el.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, ok ? 8000 : 4500);
  }

  // ── boot ─────────────────────────────────────────────────────────────────
  (async function boot() {
    // A ?b= deep link (batch-monitor "Open board →") opens directly — even if
    // the listing is stale or momentarily unavailable.
    if (deps.initialBoardId) {
      await loadInto(deps.initialBoardId);
      if (!alive || boardId === deps.initialBoardId) return;
    }
    let boards: BoardListing[];
    try {
      boards = await deps.listBoards();
    } catch (e) {
      // Never create a junk board off a transient failure — say so and stop.
      toast(e instanceof Error ? e.message : "couldn't load your boards — refresh to retry");
      return;
    }
    if (!alive) return;
    const remembered = localStorage.getItem("rs.mb.board");
    let id = boards.find((b) => b.id === remembered)?.id ?? boards[0]?.id;
    if (!id) {
      try {
        id = await deps.createBoard("Board 1");
      } catch (e) {
        toast(e instanceof Error ? e.message : "couldn't create a board");
        return;
      }
    }
    if (!alive) return;
    await openBoard(id);
  })();

  return {
    destroy() {
      alive = false;
      // Route the final unsaved gesture through the serialized writer — the
      // old direct saveBoard here could race an in-flight save with a stale
      // rev and silently lose the write.
      if (saveTimer || saveAgain) void flushSave();
      if (toastTimer) clearTimeout(toastTimer);
      if (overlayRaf) cancelAnimationFrame(overlayRaf);
      trim = null; // stops trimRaf on its next frame
      for (const d of disposers) d();
      for (const el of cardEls.values()) el.remove();
      cardEls.clear();
    },
  };
}
