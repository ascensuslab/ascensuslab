// OP8 D5: the old Studio modes' names on their own (Trending's / Saved's set panel names its destination with them),
// so the set bar on every media page doesn't load studioView.ts (the Studio's whole view model; doorView.ts, the old door, is deleted).
import type { StudioPath } from "@/components/studio/studioView";

export const MODE_NAMES: Record<StudioPath, string> = { wan: "Wan 3.0 Prime", seedance: "Seedance 2.5", image: "Image", carousel: "Carousel" };
