// The picture under the cursor of a drag that carries more than one item (SD1, 2026-12-14 — moved out of the Library,
// where LB6b made it; the Library and Saved share it). Plain DOM, no React: built on dragstart, snapshotted by the browser
// (setDragImage), gone on the next frame. One item keeps the browser's own ghost (the caller asks only past one).
// The look: dragGhost.css — the page that drags imports it.

/** `thumbs` — up to three of the dragged items' pictures, the pressed tile's first; `count` — the whole drag (7 even though
 *  three thumbnails show) */
export type DragStack = { thumbs: string[]; count: number };

/** the stack of these items: the pressed one (`frontId`) first, then the others in the selection's order. `thumbOf` = the
 *  picture a tile shows (a file the grid has loaded already, a STILL for a video — never an mp4); null = none: skipped, still
 *  counted. A repeated id counts once. Pure. */
export function dragStackOf(ids: readonly string[], thumbOf: (id: string) => string | null | undefined, frontId: string): DragStack {
  const carried = [...new Set(ids)];
  const order = carried.includes(frontId) ? [frontId, ...carried.filter((x) => x !== frontId)] : carried;
  const thumbs: string[] = [];
  for (const id of order) {
    const t = thumbOf(id);
    if (t) thumbs.push(t);
    if (thumbs.length === 3) break;
  }
  return { thumbs, count: carried.length };
}

/** the element — dragGhost.css .ui-drag-ghost: the thumbnails stacked (`--i` = a thumb's place, 0 = the front; appended back
 *  to front so the front paints on top; `--k` = the top one's place, where the badge sits) and the count on the badge. */
export function dragGhostOf(stack: DragStack): HTMLDivElement {
  const ghost = document.createElement("div");
  ghost.className = "ui-drag-ghost";
  ghost.setAttribute("aria-hidden", "true");
  ghost.style.setProperty("--k", String(Math.max(0, stack.thumbs.length - 1)));
  for (let i = stack.thumbs.length - 1; i >= 0; i--) {
    const t = document.createElement("div");
    t.className = "t";
    t.style.setProperty("--i", String(i));
    const img = document.createElement("img");
    img.alt = "";
    img.decoding = "sync";
    img.draggable = false;
    img.src = stack.thumbs[i];
    t.appendChild(img);
    ghost.appendChild(t);
  }
  const n = document.createElement("span");
  n.className = "n";
  n.textContent = stack.count.toLocaleString("en-US");
  ghost.appendChild(n);
  return ghost;
}

/** put the stack under the cursor (the grab point near its centre): appended off-screen but painted — the browser snapshots
 *  it in setDragImage's wake — and removed on the next frame */
export function showDragStack(dt: Pick<DataTransfer, "setDragImage">, stack: DragStack): void {
  const ghost = dragGhostOf(stack);
  document.body.appendChild(ghost);
  dt.setDragImage(ghost, 48, 85);
  requestAnimationFrame(() => ghost.remove());
}
