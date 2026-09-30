// Trending (2026-09-30) — the page's glyphs: the network marks on a tile (no words — ig / tt / the
// telegram paper plane; a network without a glyph draws nothing, its word is in the hover meta), the
// carousel stack, the speaker for the panel's mute toggle, the search lens (History's). currentColor,
// stroke 1.8 like the dock's and History's icons.

import { KNOWN_NETWORKS } from "@/lib/trending/types";

const svg = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** The Ascensus mark (the agency the feed comes from, Daniel's screenshot 2026-09-30): a heavy "Λ"
 *  chevron with flat cuts — filled, currentColor, so it sits in a tag like BETA or beside a dot. */
export function AscensusGlyph({ size = 10 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M10.2 2.5h3.6L22 21.5h-4.6L12 7.6 6.6 21.5H2z" />
    </svg>
  );
}

/** a glyph exists for this network */
export const hasNetworkGlyph = (n: string): boolean => KNOWN_NETWORKS.includes(n);

export function NetworkGlyph({ network, size = 12 }: { network: string; size?: number }) {
  if (network === "telegram") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" {...svg} aria-hidden>
        <path d="M21 4 3 11.2l6.2 2.3L19 7l-7.6 8.1v4.4l3.3-3.4 4.1 3z" />
      </svg>
    );
  }
  if (network !== "instagram" && network !== "tiktok") return null;
  return network === "instagram" ? (
    <svg width={size} height={size} viewBox="0 0 24 24" {...svg} aria-hidden>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.2 6.8h.01" />
    </svg>
  ) : (
    <svg width={size} height={size} viewBox="0 0 24 24" {...svg} aria-hidden>
      <path d="M13.5 3.5v11a3.5 3.5 0 1 1-3.5-3.5" />
      <path d="M13.5 3.5c.4 2.8 2.3 4.6 5 4.8" />
    </svg>
  );
}

export function StackGlyph({ size = 10 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...svg} strokeWidth={2.2} aria-hidden>
      <rect x="3.5" y="7.5" width="13" height="13" rx="2.5" />
      <path d="M8 3.5h10a2.5 2.5 0 0 1 2.5 2.5v10" />
    </svg>
  );
}

export function SpeakerGlyph({ muted, size = 14 }: { muted: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...svg} aria-hidden>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      {muted ? <path d="M16 9.5l5 5 M21 9.5l-5 5" /> : <path d="M16 9a4.5 4.5 0 0 1 0 6 M18.5 6.5a8 8 0 0 1 0 11" />}
    </svg>
  );
}

export function SearchGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" {...svg} aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}
