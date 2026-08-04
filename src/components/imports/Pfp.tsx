// The account profile picture with platform badge (`.rs-pfp`, design drop 8) —
// an account is always identified by its avatar, never a bare handle. Four
// sizes; `.na` fallback (sunk circle, centred platform glyph, no badge) when
// the scrape hasn't yielded an avatar yet. `stack` adds the surface ring so
// overlapping faces separate (the "All accounts" 3-face stack).

import PlatformIcon from "@/components/imports/PlatformIcon";
import type { Platform } from "@/lib/import-adapters";

export type PfpSize = 18 | 22 | 28 | 46;

const GLYPH: Record<PfpSize, number> = { 18: 8, 22: 9, 28: 10, 46: 13 };

export default function Pfp({
  platform,
  src,
  size = 18,
  stack = false,
}: {
  platform: Platform;
  src?: string | null;
  size?: PfpSize;
  stack?: boolean;
}) {
  if (!src) {
    return (
      <span className={`rs-pfp s${size} na ${stack ? "stack" : ""}`} aria-hidden>
        <PlatformIcon platform={platform} size={Math.round(size * 0.52)} />
      </span>
    );
  }
  return (
    <span className={`rs-pfp s${size} ${stack ? "stack" : ""}`} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" loading="lazy" />
      {/* "pfb" not "pf" — .rs-popover .pf is the PopoverFooter row and would
          inflate the badge with its padding when a Pfp renders inside one */}
      <span className="pfb">
        <PlatformIcon platform={platform} size={GLYPH[size]} />
      </span>
    </span>
  );
}
