// Carousel export: zip of the finished slides, name-prefixed and zero-padded
// (renaming the carousel renames the files), optional source as -00 so it
// sorts ahead of the set. JPG re-encodes through a canvas; PNG passes the R2
// master through untouched at native size.
import { doneSlides, exportName, RATIOS, slugify, type CarouselRow } from "@/lib/carousels";

export type ExportFormat = "jpg" | "png";
export type ExportSize = { label: string; w: number; h: number; native: boolean };

export function exportSizes(ratio: CarouselRow["ratio"]): ExportSize[] {
  const r = RATIOS[ratio];
  return [
    { label: `${r.w} × ${r.h}`, w: r.w, h: r.h, native: true },
    { label: `${r.small.w} × ${r.small.h}`, w: r.small.w, h: r.small.h, native: false },
  ];
}

async function fetchBlob(url: string): Promise<Blob> {
  let lastErr: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      const u = `${url}${url.includes("?") ? "&" : "?"}cors=${Date.now()}-${i}`;
      const res = await fetch(u, { mode: "cors" });
      if (!res.ok) throw new Error(`fetch ${res.status}`);
      return await res.blob();
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("fetch failed");
}

async function convert(blob: Blob, w: number, h: number, format: ExportFormat): Promise<Blob> {
  if (format === "png") return blob; // R2 master is png at native size already
  const bmp = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas context");
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode failed"))), "image/jpeg", 0.92),
  );
}

export async function exportCarouselZip(args: {
  carousel: CarouselRow;
  format: ExportFormat;
  size: ExportSize;
  includeSource: boolean;
  onProgress: (at: number, label: string) => void;
}): Promise<void> {
  const { carousel, format, size, includeSource, onProgress } = args;
  const slides = doneSlides(carousel.slides);
  if (!slides.length) throw new Error("nothing finished to export");
  const ext = format;
  const JSZip = (await import("jszip")).default; // zip code loads on demand
  const zip = new JSZip();

  const jobs: { name: string; url: string }[] = [];
  if (includeSource) jobs.push({ name: exportName(carousel.name, 0, ext), url: carousel.source_url });
  // real 1-based slide position, not array order — partial sets stay truthful
  slides.forEach((s) => jobs.push({ name: exportName(carousel.name, s.idx, ext), url: s.image_url as string }));

  for (let i = 0; i < jobs.length; i++) {
    onProgress(Math.round((i / jobs.length) * 70), `fetching ${i + 1}/${jobs.length}`);
    const raw = await fetchBlob(jobs[i].url);
    const out = format === "png" ? raw : await convert(raw, size.w, size.h, format);
    zip.file(jobs[i].name, out);
  }
  onProgress(80, "zipping");
  const blob = await zip.generateAsync({ type: "blob" }, (m) =>
    onProgress(80 + Math.round((m.percent / 100) * 20), "zipping"),
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${slugify(carousel.name)}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}

/** "Copy slide 1" — the finished first slide onto the clipboard as PNG */
export async function copyFirstSlide(carousel: CarouselRow): Promise<void> {
  const first = doneSlides(carousel.slides)[0];
  if (!first?.image_url) throw new Error("no finished slide to copy");
  const blob = await fetchBlob(first.image_url);
  const png = blob.type === "image/png"
    ? blob
    : await convert(blob, RATIOS[carousel.ratio].w, RATIOS[carousel.ratio].h, "jpg")
      .then(async (j) => {
        // clipboard wants png — re-encode via canvas
        const bmp = await createImageBitmap(j);
        const c = document.createElement("canvas");
        c.width = bmp.width;
        c.height = bmp.height;
        c.getContext("2d")?.drawImage(bmp, 0, 0);
        bmp.close();
        return await new Promise<Blob>((res, rej) =>
          c.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/png"),
        );
      });
  await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
}

/** Multi-set export (the list page's selection bar): ONE zip, a folder per
 *  set, native PNG masters passed through untouched — the batch path favors
 *  fidelity and speed over the single-set pane's size/format knobs. Sets with
 *  duplicate names get -2/-3 folder suffixes so nothing overwrites. */
export async function exportCarouselsZip(args: {
  carousels: CarouselRow[];
  onProgress: (at: number, label: string) => void;
}): Promise<{ sets: number; files: number }> {
  const sets = args.carousels.filter((c) => doneSlides(c.slides).length > 0);
  if (!sets.length) throw new Error("nothing finished to export");
  const JSZip = (await import("jszip")).default; // zip code loads on demand
  const zip = new JSZip();

  const seen = new Map<string, number>();
  const jobs: { path: string; url: string }[] = [];
  for (const c of sets) {
    const base = slugify(c.name) || "set";
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const folder = n === 1 ? base : `${base}-${n}`;
    // number by the slide's REAL position (idx is 1-based) — in a partial
    // set, slide 3 must export as -03 even when 1 and 2 are still generating
    doneSlides(c.slides).forEach((s) =>
      jobs.push({ path: `${folder}/${exportName(c.name, s.idx, "png")}`, url: s.image_url as string }));
  }

  for (let i = 0; i < jobs.length; i++) {
    args.onProgress(Math.round((i / jobs.length) * 80), `fetching ${i + 1}/${jobs.length}`);
    zip.file(jobs[i].path, await fetchBlob(jobs[i].url));
  }
  args.onProgress(85, "zipping");
  const blob = await zip.generateAsync({ type: "blob" }, (m) =>
    args.onProgress(85 + Math.round((m.percent / 100) * 15), "zipping"),
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `carousels-${sets.length}-sets.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
  return { sets: sets.length, files: jobs.length };
}
