"use client";

// openLibrary(...) — the one way to open the Library pick window (from the Character node's outfit field, the Run
// popover's Character row, the Change-inputs view, the Studio's rows, the Character page's "Add from the Library"). It
// renders the Library into its own root on document.body (no provider needed in the opener), one at a time: a second
// call replaces the first. Returns a function that closes it.
//   openLibrary({ for: "Sidewalk", folder: "outfits", current: outfit?.id ?? null, onPick: (item) => … })
//   - for: the row / node's label for the context line ("Picking an outfit for Sidewalk"; "the Character node")
//   - folder: the folder to open in ("outfits" / "backgrounds" / "props" → Pictures with that kind's chip; one of a
//     character's folders → it; any other path → Pictures · All) · current: the picked item's id or URL, null = None
//     (keeps own clothes)
//   - onPick(item | null): null = None; the Library closes itself after a pick · onClose / onChange: optional
// OP2 (2026-12-07, audit PF-1): the window's code loads on the first open (import("./Library"), like its CSS), so an
// opener's page — the Lightbox's Copy sheet on every media page, the Studio — never ships the Library up front.

import { createRoot, type Root } from "react-dom/client";
import type { WardrobeItem } from "@/lib/wardrobe";
import type { LibraryProps } from "./Library";

export type OpenLibraryOptions = {
  for?: string;
  folder?: string;
  current?: string | null;
  /** show the None tile (default true) */
  none?: boolean;
  onPick: (item: WardrobeItem | null) => void;
  onClose?: () => void;
  onChange?: () => void;
};

let host: HTMLDivElement | null = null;
let root: Root | null = null;
let seq = 0;

export function openLibrary(opts: OpenLibraryOptions): () => void {
  if (typeof document === "undefined") return () => {};
  // the window's styles travel with the first open (a route that uses the Library often may import
  // "@/components/library/library.css" up front, as the character page does, so the first frame is styled)
  void import("./library.css");
  if (!host || !host.isConnected) {
    host = document.createElement("div");
    host.setAttribute("data-library-host", "");
    document.body.appendChild(host);
    root = createRoot(host);
  }
  const my = ++seq;
  const close = () => {
    if (my !== seq) return; // a newer Library replaced this one
    seq++;
    root?.render(null);
    opts.onClose?.();
  };
  const props: LibraryProps = {
    for: opts.for,
    folder: opts.folder,
    current: opts.current,
    none: opts.none,
    onPick: opts.onPick,
    onChange: opts.onChange,
    onClose: close,
  };
  import("./Library")
    .then(({ default: Library }) => {
      if (my !== seq) return; // closed, or a newer Library replaced this one, while the code loaded
      root?.render(<Library key={my} {...props} />);
    })
    // the code did not load (offline, an old tab after a deploy): end this open cleanly, so the opener hears onClose
    .catch(close);
  return close;
}
