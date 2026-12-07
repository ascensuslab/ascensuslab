// The Library page's one Esc rule (RD1m / RD1q, moved here by OP7 for LIB-8): an open layer above the page — the
// Lightbox, the Library window, any open menu / dialog / listbox / popover marked data-top-layer — owns the Esc; the
// detail, Select mode and All outfits' selection wait for the next one. Client-safe, no React.

/** RD1m: the layers over the Library page that own an Esc before the detail (the Lightbox, the Library window) */
const ESC_LAYERS_ABOVE = "[data-lightbox], [data-library-host] > *";
/** RD1q: any other open top layer — a menu (All outfits' Assign to ▾), a dialog (+ New model, a confirm), a popover marked
 *  `data-top-layer` — owns its Esc too. Generic by role, not a list of classes. The detail's own menus (inside its body,
 *  `[data-detail]`) and a frame holding the detail are not "above" it. */
const TOP_LAYERS = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [aria-modal="true"], [data-top-layer], .rs-modal-ov';
/** an open layer over the detail owns the Esc (true) — the panel waits for the next one */
export function layerAboveDetail(doc: Pick<Document, "querySelector" | "querySelectorAll"> = document): boolean {
  if (doc.querySelector(ESC_LAYERS_ABOVE)) return true;
  for (const el of Array.from(doc.querySelectorAll(TOP_LAYERS))) {
    if (el.closest("[data-detail]") || el.querySelector("[data-detail]")) continue; // the detail's own, or its frame
    if (el.closest('[hidden], [aria-hidden="true"], [inert]')) continue; // not shown
    return true;
  }
  return false;
}
