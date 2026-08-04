// Mono platform glyphs — the designer's exact geometry from design drop 8
// (16px viewBox sprite symbols #g-ig/#g-tt/#g-x, currentColor, no brand fill).
// Used in the pfp badge, account chip, popover rows, section headers, add box.

import type { Platform } from "@/lib/import-adapters";

export default function PlatformIcon({
  platform,
  size = 13,
}: {
  platform: Platform;
  size?: number;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "currentColor",
    style: { display: "block", flex: "none" },
    "aria-hidden": true,
  };
  if (platform === "instagram") {
    return (
      <svg {...common} strokeWidth={1.3}>
        <rect x="2.4" y="2.4" width="11.2" height="11.2" rx="3.4" />
        <circle cx="8" cy="8" r="2.9" />
        <circle cx="11.5" cy="4.6" r="0.6" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (platform === "tiktok") {
    return (
      <svg {...common} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round">
        <path d="M9.5 2.4v6.9a2.55 2.55 0 1 1-2.2-2.52" />
        <path d="M9.5 2.4c.35 1.63 1.6 2.73 3.3 2.87" />
      </svg>
    );
  }
  // x
  return (
    <svg {...common} strokeWidth={1.4} strokeLinecap="round">
      <path d="M3.6 3.6l8.8 8.8M12.4 3.6l-8.8 8.8" />
    </svg>
  );
}
