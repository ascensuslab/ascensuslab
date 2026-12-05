// CT4 (2026-12-05, docs/changes/2026-12-05-ct4-confirm-and-hints.md) — the hover explanations of the set bars' tools and
// the lightbox's header buttons: one plain sentence each (the name is the button's own words). Drawn by
// components/ui/HoverTips on the pages that mount it (Saved, the Feed); elsewhere the buttons keep their native titles.
// The Content Tracker's own: lib/ctExport/ui.ts CT_HINTS.

export const TOOL_HINTS = {
  // the set bars
  selectAll: "Picks everything shown on the page.",
  clear: "Unpicks everything. Nothing is deleted.",
  saveTo: "Saves the selected items into one of your folders. Nothing is copied.",
  moveTo: "Moves the selected items into another of your folders.",
  download: "Downloads the selected originals as a zip.",
  copyIds: "Copies the selected items' ids, one per line.",
  compare: "Opens the selected items side by side in the Lightbox.",
  compareFew: "Pick 2 or more to compare them side by side.",
  removeHere: "Takes the selected items out of this folder. The originals are kept.",
  removeSaved: "Takes the selected items out of Saved. The originals are kept.",
  moveTrash: "Moves them out of the Feed into Saved › Trash. Nothing is deleted; Restore brings them back.",
  recreate: "Recreates the selected posts with Qwen 2.1.",
  done: "Leaves Select mode and goes back to browsing.",
  // the lightbox's header
  sideBySide: "Shows this result next to the picture it was made from. Shortcut: C.",
  edit: "Opens a light retouch right here. Saving makes a new file; the original stays as it is.",
  raw: "Shows the picture without its colour grade (the LUT). Shortcut: L.",
  details: "Shows or hides the panel with this item's details. Shortcut: I.",
  downloadOne: "Downloads the original file.",
  close: "Closes the viewer. Shortcut: Esc.",
} as const;
