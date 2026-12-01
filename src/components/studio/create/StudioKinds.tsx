// Create · Studio's switch: Image | Video | Blueprint — the line under the bar, left (the handoff's 9a). Three addresses:
// /studio/images, /studio/videos, /studio/blueprint; each keeps its own draft.

import Link from "next/link";
import { STUDIO_PATH } from "@/lib/studio/play";

export const BLUEPRINT_PATH = "/studio/blueprint";
export type StudioTab = "image" | "video" | "blueprint";
const TABS: { key: StudioTab; label: string; href: string }[] = [
  { key: "image", label: "Image", href: STUDIO_PATH.image },
  { key: "video", label: "Video", href: STUDIO_PATH.video },
  { key: "blueprint", label: "Blueprint", href: BLUEPRINT_PATH },
];

export default function StudioKinds({ on }: { on: StudioTab }) {
  return (
    <div className="cs-kinds" role="tablist" aria-label="Image, video or blueprint">
      {TABS.map((k) => (
        <Link key={k.key} role="tab" aria-selected={k.key === on} className={k.key === on ? "on" : undefined} href={k.href} data-kind={k.key}>
          {k.label}
        </Link>
      ))}
    </div>
  );
}
