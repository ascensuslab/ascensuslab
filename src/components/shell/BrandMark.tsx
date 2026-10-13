// The Realstagram mark (public/brand/mark-rs.svg, inlined so it follows the theme through currentColor — the file's
// own stroke is a fixed dark; Daniel, 2026-10-12: "make sure the logo actually shows our realstagram logo", the Hairline
// handoff's phone-outline glyph was the designer's placeholder). The corner brackets + "RS" in the mono stack.
export function BrandMark({ size = 22, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden={title ? undefined : true} role={title ? "img" : undefined}>
      {title ? <title>{title}</title> : null}
      <g stroke="currentColor" strokeWidth="2">
        <path d="M1 10V1h9" />
        <path d="M22 1h9v9" />
        <path d="M31 22v9h-9" />
        <path d="M10 31H1v-9" />
      </g>
      <text
        x="16"
        y="16.5"
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily="var(--font-num), ui-monospace, monospace"
        fontSize="9.5"
        fontWeight="500"
        letterSpacing="-0.4"
        fill="currentColor"
      >
        RS
      </text>
    </svg>
  );
}
