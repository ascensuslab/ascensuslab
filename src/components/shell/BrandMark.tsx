// The Ascensus Lab mark: the agency's chevron (ascensusagency.com — its tab icon, icon.svg, taken 2026-10-30; Daniel: "get
// the logo from here"). One colour, one path, no font. The path is the agency's own `M32 13 L49.5 50.5 H41 L32 30.5 L23
// 50.5 H14.5 Z` (a 64 box) scaled × 0.68 and moved by (−5.76, −6.34) — nothing reshaped: centred across (x 4.1 → 27.9),
// its box 0.75 above the middle (y 2.5 → 28; the area's centre falls at y 18) because a chevron's weight sits low.
// MARK_PATH is the ONE source of the path: scripts/brand-icons.mts writes public/brand/mark.svg (the strip's hover sweep
// is masked by that file — hairline.css .hl-logo::after — so it must be this path in this box), src/app/icon.svg and
// public/brand/lockup.svg from it, and renders the rasters (apple-icon.png + favicon.ico are the agency's dark tile).
// currentColor — ink on light, white on dark; the tab icon and the favicon carry their own colours (browsers ignore
// currentColor in favicons). fill-rule evenodd changes nothing on this outline (the shell golden pins it).
// Earlier marks (Realstagram's): the handoff's phone outline, the "RS" in corner brackets, the soft square (2026-10-13).
export const MARK_PATH = "M16 2.5L27.9 28H22.12L16 14.4L9.88 28H4.1Z";

export function BrandMark({ size = 22, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="currentColor" aria-hidden={title ? undefined : true} role={title ? "img" : undefined}>
      {title ? <title>{title}</title> : null}
      <path fillRule="evenodd" d={MARK_PATH} />
    </svg>
  );
}
