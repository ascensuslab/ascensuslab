// The drawn picture (the Draw tool's Save, DT1): the picture's own pixels with the marks and the pictures put on top
// painted in, as a JPEG — the same marks the surface shows (a pen stroke: the same smooth path, its pressure's widths).
// Drawn in the browser (a canvas at the picture's size) from our storage's copies, fetched with a cache-busting query so
// the answer carries CORS headers (lib/download.ts' recipe) and the canvas can be read back. Browser only.

import { MARK_FONT, arrowHead, boxOf, brushPieces, fontOf, strokeOf, type Mark } from "@/lib/studio/marks";

/** browsers refuse canvases past about this many pixels (iOS Safari: 4096 × 4096); a bigger picture is drawn smaller */
const MAX_PIXELS = 16_000_000;
const JPEG_QUALITY = 0.95;

/** our storage's copy of a picture, readable by a canvas */
async function readBitmap(url: string): Promise<ImageBitmap> {
  const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}cors=${Date.now()}`, { mode: "cors", credentials: "omit", cache: "reload" });
  if (!res.ok) throw new Error(`A picture could not be read (HTTP ${res.status}).`);
  return createImageBitmap(await res.blob());
}

/** the marks onto a 2D context whose units are the picture's own pixels, in order (later on top); `pictures` = the
 *  pictures put on top, read beforehand */
export function drawMarks(ctx: CanvasRenderingContext2D, marks: readonly Mark[], w: number, h: number, pictures: ReadonlyMap<string, ImageBitmap>): void {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const m of marks) {
    if (m.t === "image") {
      const bmp = pictures.get(m.url);
      if (bmp) ctx.drawImage(bmp, m.x, m.y, m.w, m.h);
      continue;
    }
    const lw = strokeOf(m.s, w, h);
    ctx.strokeStyle = m.c;
    ctx.fillStyle = m.c;
    ctx.lineWidth = lw;
    if (m.t === "brush") {
      for (const piece of brushPieces(m.p, m.q, lw)) {
        ctx.lineWidth = piece.w;
        ctx.stroke(new Path2D(piece.d));
      }
    } else if (m.t === "rect") {
      const b = boxOf(m);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    } else if (m.t === "ellipse") {
      const b = boxOf(m);
      ctx.beginPath();
      ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (m.t === "arrow") {
      const [lx, ly, tx, ty, rx, ry] = arrowHead(m, lw);
      ctx.beginPath();
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
      ctx.moveTo(lx, ly);
      ctx.lineTo(tx, ty);
      ctx.lineTo(rx, ry);
      ctx.stroke();
    } else {
      const px = fontOf(m.s, w, h);
      ctx.font = MARK_FONT.replace("{px}", String(px));
      ctx.textBaseline = "middle";
      ctx.fillText(m.text, m.x, m.y);
    }
  }
}

/** the picture at `url` with the marks painted on → a JPEG file, at the picture's own size (smaller only past MAX_PIXELS) */
export async function markedFile(url: string, marks: readonly Mark[]): Promise<File> {
  const urls = [...new Set(marks.flatMap((m) => (m.t === "image" ? [m.url] : [])))];
  const [bmp, ...layers] = await Promise.all([readBitmap(url), ...urls.map(readBitmap)]);
  const pictures = new Map(urls.map((u, i) => [u, layers[i]]));
  const w = bmp.width;
  const h = bmp.height;
  const k = w * h > MAX_PIXELS ? Math.sqrt(MAX_PIXELS / (w * h)) : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot draw the marks.");
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  ctx.scale(k, k);
  drawMarks(ctx, marks, w, h, pictures);
  for (const b of layers) b.close();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", JPEG_QUALITY));
  if (!blob) throw new Error("The marked picture could not be made.");
  const base = (url.split("?")[0].split("/").pop() ?? "picture").replace(/\.[^.]+$/, "").slice(0, 40) || "picture";
  return new File([blob], `${base}-marked.jpg`, { type: "image/jpeg" });
}
