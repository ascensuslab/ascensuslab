// The Realstagram mark (design/handoff-logo-2026-10-13, "S1 · Soft square": a squircle with its shine bent round the
// top-left corner; one colour, one path, no font). public/brand/mark.svg inlined so the text colour drives it
// (currentColor — ink on light, white on dark); the tab icon (src/app/icon.svg) and favicon.ico carry their own colours
// because browsers ignore currentColor in favicons; the 180 px app icon is src/app/apple-icon.png.
// Earlier marks: the handoff's phone outline (a placeholder), then the "RS" in the corner brackets (2026-08 → 2026-10-13,
// live text in JetBrains Mono — Daniel: "doesn't fit the website").
export function BrandMark({ size = 22, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="currentColor" aria-hidden={title ? undefined : true} role={title ? "img" : undefined}>
      {title ? <title>{title}</title> : null}
      <path fillRule="evenodd" d="M29.2 16C29.2 28.36 28.36 29.2 16 29.2C3.64 29.2 2.8 28.36 2.8 16C2.8 3.64 3.64 2.8 16 2.8C28.36 2.8 29.2 3.64 29.2 16ZM8.95 13.37L8.92 13.73L8.73 14.24L8.52 14.54L8.27 14.8L7.96 14.99L7.63 15.13L7.27 15.2L6.91 15.19L6.38 15.06L6.06 14.88L5.78 14.65L5.56 14.37L5.39 14.05L5.26 13.52L5.26 12.78L5.31 10.95L5.44 9.4L5.58 8.58L5.78 7.85L6.03 7.26L6.33 6.78L6.56 6.52L6.81 6.3L7.12 6.1L7.47 5.93L8.31 5.65L9.38 5.45L10.21 5.36L11.25 5.3L13.52 5.26L14.05 5.39L14.52 5.66L14.88 6.06L15.06 6.38L15.19 6.91L15.2 7.27L15.13 7.63L14.99 7.96L14.8 8.27L14.4 8.63L14.08 8.81L13.55 8.94L10.7 9.03L9.88 9.11L9.23 9.23L9.11 9.88L9.03 10.7Z" />
    </svg>
  );
}
