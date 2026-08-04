// Mono platform glyphs (currentColor, neutral-only design system) — used in
// the imports account chip, popover rows, section headers and the add box.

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
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    style: { display: "block", flex: "none" },
    "aria-hidden": true,
  };
  if (platform === "instagram") {
    return (
      <svg {...common}>
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4.2" />
        <circle cx="17.2" cy="6.8" r="0.6" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (platform === "tiktok") {
    return (
      <svg {...common}>
        <path d="M14.5 3v10.5a4 4 0 1 1-4-4" />
        <path d="M14.5 5.5c.8 2.2 2.6 3.6 5 3.8" />
      </svg>
    );
  }
  // x
  return (
    <svg {...common}>
      <path d="M4 4l16 16" />
      <path d="M20 4L4 20" />
    </svg>
  );
}
