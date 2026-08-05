// Provenance glyphs (design drop 9): the two sprite additions g-gen (four-point
// sparkle, filled) and g-up (arrow over a line), plus the drop-8 platform
// glyphs for imported items. Same 16px viewBox geometry as the mock sprite.

import PlatformIcon from "@/components/imports/PlatformIcon";
import type { ModelSource } from "@/lib/models";

export function GenGlyph({ size = 10 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      style={{ display: "block", flex: "none" }}
      aria-hidden
    >
      <path
        d="M8 2.3l1.35 4.35L13.7 8l-4.35 1.35L8 13.7l-1.35-4.35L2.3 8l4.35-1.35z"
        fill="currentColor"
      />
    </svg>
  );
}

export function UpGlyph({ size = 10 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ display: "block", flex: "none" }}
      aria-hidden
    >
      <path d="M8 10.4V3.1" />
      <path d="M5.1 6L8 3.1 10.9 6" />
      <path d="M3.5 12.7h9" />
    </svg>
  );
}

const PLATFORM_OF_SOURCE = { ig: "instagram", tt: "tiktok", x: "x" } as const;

export default function SourceGlyph({ source, size = 10 }: { source: ModelSource; size?: number }) {
  if (source === "generated") return <GenGlyph size={size} />;
  if (source === "uploaded") return <UpGlyph size={size} />;
  return <PlatformIcon platform={PLATFORM_OF_SOURCE[source]} size={size} />;
}
