"use client";
// OP10 / OP9 (2026-12-08): a press on a link starts that page's first read at once, not after the page's code loads.
// ONE table (path → warmer) and ONE pair of document listeners for the whole shell (capture phase):
//   - pointerdown, for the mouse only (the click comes ~100 ms later);
//   - click, for everything else (touch, pen, keyboard).
// No hover; no pointerdown on touch or pen (a scroll starts there too). Which page a press leads to: warmRule.ts (same
// origin, a plain left press, not a new tab / download, not the page already open; the path must match exactly).
// A warmer is called with (the link's URL, who: the keeper's "account~actor", resolved once here) and must be cheap and
// idempotent, since pointerdown + click both call it: each row goes through a read that shares one in flight.
// To warm another page: one row in WARMERS. A page whose path holds an id (C2, 2026-12-13: one character's page) is a
// row in WARMER_PATTERNS instead: a pinned test of the path → the page's key; the page on screen (the same key) never warms.

import { useEffect } from "react";
import { keptSessionOf, startOpen } from "@/components/studio/play/openEarly";
import { useKeeper } from "@/components/studio/play/keep/useKept";
import { pressedPathOf } from "./warmRule";
import { warmSavedEarly } from "@/lib/early/savedEarly";
import { characterPageIdOf, warmMadeWithEarly } from "@/lib/early/characterEarly";

export type Warmer = (url: URL, who: string) => void;

/** path → warmer (the exact pathname) */
export const WARMERS: Readonly<Record<string, Warmer>> = {
  // OP9 P: the Studio's open read, with the session this browser keeps (openEarly.ts; useSessions takes it while fresh)
  "/studio": (_url, who) => startOpen(who, keptSessionOf("all", who)),
  // OP10: the Library's list read through the client cache (a read in flight is shared; libraryEarly.ts is the cold load's)
  "/library": () => {
    void import("@/lib/wardrobe").then((m) => m.fetchLibrary()).catch(() => {});
  },
  // W1: Saved's first list page and its folder tree, the document boot's two reads into its slots (lib/early/
  // savedEarly.ts; none for a folder or Trash); the page's first pass takes them as on a document load
  "/saved": (url) => {
    warmSavedEarly(url.search);
  },
};

/** a row for pages whose path holds an id: `pageOf` (pure) → the page's key, or null when the path is not this page */
export type WarmPattern = { pageOf: (path: string) => string | null; warm: Warmer };
/** pattern rows, tried in order after the exact table */
export const WARMER_PATTERNS: readonly WarmPattern[] = [
  // C2: one character's page (/characters/<uuid> — characterEarly.ts's test, the boot's): her Made with page into the
  // boot's slot (warmMadeWithEarly; one read per pointerdown + click). No list read: the list's client cache has her.
  {
    pageOf: characterPageIdOf,
    warm: (url) => {
      warmMadeWithEarly(url.pathname);
    },
  },
];

/** the warmer this press starts, with the link's URL — or null. Pure: scripts/library-early-golden.mts pins it
 *  (the pattern rows: scripts/character-early-golden.mts). */
export function warmOf(
  ev: { type: string; pointerType?: string; button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean },
  a: { href: string; target?: string; download?: boolean } | null,
  here: { origin: string; pathname: string },
  table: Readonly<Record<string, Warmer>> = WARMERS,
  patterns: readonly WarmPattern[] = WARMER_PATTERNS,
): { warm: Warmer; url: URL } | null {
  if (!a) return null;
  if (ev.type === "pointerdown" && ev.pointerType !== "mouse") return null; // touch / pen: a scroll starts here too; their click comes
  if (ev.type !== "pointerdown" && ev.type !== "click") return null;
  const path = pressedPathOf(a, ev, here);
  if (path === null) return null;
  if (Object.prototype.hasOwnProperty.call(table, path)) return { warm: table[path], url: new URL(a.href, here.origin) };
  for (const p of patterns) {
    const page = p.pageOf(path);
    // never the page on screen: the same page by its key (another spelling of its path included)
    if (page !== null) return page === p.pageOf(here.pathname) ? null : { warm: p.warm, url: new URL(a.href, here.origin) };
  }
  return null;
}

/** the app shell's one pair of listeners */
export function useWarmers(): void {
  const who = useKeeper();
  useEffect(() => {
    const onPress = (ev: MouseEvent | PointerEvent) => {
      const a = ev.target instanceof Element ? ev.target.closest("a[href]") : null;
      if (!(a instanceof HTMLAnchorElement)) return;
      const hit = warmOf(
        { type: ev.type, pointerType: (ev as PointerEvent).pointerType, button: ev.button, metaKey: ev.metaKey, ctrlKey: ev.ctrlKey, shiftKey: ev.shiftKey, altKey: ev.altKey },
        { href: a.href, target: a.target, download: a.hasAttribute("download") },
        window.location,
      );
      if (!hit) return;
      try {
        hit.warm(hit.url, who);
      } catch {
        /* a warmer never breaks a click */
      }
    };
    document.addEventListener("pointerdown", onPress, true);
    document.addEventListener("click", onPress, true);
    return () => {
      document.removeEventListener("pointerdown", onPress, true);
      document.removeEventListener("click", onPress, true);
    };
  }, [who]);
}
