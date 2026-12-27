/** A drawing surface for the editor's readers and fills: a canvas on the page, an OffscreenCanvas in a worker, where the
 *  video editor reads every frame (VB1, components/videoEditor/body/). */
export function newCanvas(): HTMLCanvasElement {
  return typeof document === "undefined" ? (new OffscreenCanvas(1, 1) as unknown as HTMLCanvasElement) : document.createElement("canvas");
}
