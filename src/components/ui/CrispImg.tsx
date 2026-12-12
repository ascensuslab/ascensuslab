"use client";

// IMG1 (2026-12-13): a stored picture drawn sharp at the size its tile really shows it — never the multi-MB original
// downscaled by the browser (stair-stepped edges on a contained ~3× reduction), never a soft 400 px q78 thumb stretched at 2×.
//   - first (server render included): the 400 px thumb (thumb.thumbUrl, its onError → the original) — instant, often cached;
//   - once mounted, it measures the box the picture is drawn in (ResizeObserver; object-fit: contain → the drawn width is
//     min(box width, box height × the picture's ratio), the ratio from `fileWidth`/`fileHeight` else from the thumb once
//     loaded) and lays over it a second <img> of the SAME class with thumb.crispSrcSet (1× / 2× / 3× of that width, Cloudflare
//     resized: quality 90, sharpen 1, AVIF/WebP) and `sizes` = that width, so the browser takes width × its density;
//   - the sharp one stays invisible (opacity 0) until it has loaded, then the thumb is hidden (visibility, so it keeps its
//     box for the measure): no layout shift, no ghost edge on a transparent cut-out; it fails → the thumb stays;
//   - `eager`: the first visible row (loading eager + fetchpriority high); else lazy. decoding async.
// Non-storage URLs, videos and data: URIs: the thumb alone (thumbUrl passes them through). Clicks, downloads and the
// lightbox keep the ORIGINAL url — this only draws.

import { useEffect, useRef, useState } from "react";
import { crispSrcSet, thumbFallback, thumbUrl } from "@/lib/thumb";

export type CrispImgProps = {
  /** the stored ORIGINAL url */
  url: string;
  className?: string;
  alt?: string;
  /** the file's own pixels, when known (caps the variants at the file's width; gives the ratio before the thumb loads) */
  fileWidth?: number | null;
  fileHeight?: number | null;
  /** the first visible row: loading eager + fetchpriority high */
  eager?: boolean;
  draggable?: boolean;
  /** the thumb's own lazy loading (the templates'); slots and extras load theirs at once, as before */
  lazyThumb?: boolean;
};

export default function CrispImg({ url, className, alt = "", fileWidth = null, fileHeight = null, eager = false, draggable, lazyThumb = false }: CrispImgProps) {
  const ref = useRef<HTMLImageElement>(null);
  const [box, setBox] = useState<readonly [number, number] | null>(null);
  // the thumb's ratio, for the url it was read from
  const [thumbAr, setThumbAr] = useState<readonly [string, number] | null>(null);
  // the url whose sharp picture has loaded / failed (a new url starts over: the thumb first)
  const [readyFor, setReadyFor] = useState<string | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const read = () => {
      const w = Math.round(el.clientWidth);
      const h = Math.round(el.clientHeight);
      setBox((b) => (w > 0 && h > 0 ? (b && b[0] === w && b[1] === h ? b : [w, h]) : null));
    };
    read();
    // a thumb already loaded before hydration fires no onLoad
    if (el.complete && el.naturalWidth > 0 && el.naturalHeight > 0) setThumbAr([url, el.naturalWidth / el.naturalHeight]);
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [url]);

  const fileAr = fileWidth && fileHeight && fileWidth > 0 && fileHeight > 0 ? fileWidth / fileHeight : null;
  const ar = fileAr ?? (thumbAr && thumbAr[0] === url ? thumbAr[1] : null);
  const drawn = box && ar ? Math.min(box[0], box[1] * ar) : null;
  const set = drawn && failedFor !== url ? crispSrcSet(url, drawn, fileWidth) : "";
  const ready = !!set && readyFor === url;

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={ref}
        className={className}
        alt={alt}
        src={thumbUrl(url, 400)}
        loading={lazyThumb ? "lazy" : undefined}
        decoding={lazyThumb ? "async" : undefined}
        onError={thumbFallback}
        onLoad={(e) => {
          const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
          if (w > 0 && h > 0) setThumbAr([url, w / h]);
        }}
        draggable={draggable}
        style={ready ? { visibility: "hidden" } : undefined}
      />
      {set && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={url}
          className={className}
          alt=""
          aria-hidden="true"
          srcSet={set}
          sizes={`${Math.ceil(drawn as number)}px`}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : "auto"}
          decoding="async"
          draggable={draggable}
          data-crisp=""
          onLoad={() => setReadyFor(url)}
          onError={() => setFailedFor(url)}
          style={ready ? undefined : { opacity: 0 }}
        />
      )}
    </>
  );
}
