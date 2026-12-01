// The short list of daily models the Studio's pickers lead with (born on the old Blueprints test page, 2026-11-24 —
// that page gave way to Blueprint mode on 2026-12-01: src/lib/blueprintMode).

/** the models a picker leads with, by kind (the rest of the catalog follows) */
export const DAILY_MODELS: Readonly<Record<"image" | "video", readonly { id: string; label: string }[]>> = {
  image: [
    { id: "bytedance/seedream-v5.5/edit", label: "Seedream 5.5" },
    { id: "google/nano-banana-2/edit-developer", label: "Nano Banana 2 Dev" },
    { id: "google/nano-banana-pro/edit-developer", label: "Nano Banana Pro Dev" },
    { id: "bytedance/seedream-v5.0-pro/edit", label: "Seedream 5.0 Pro" },
    { id: "openai/gpt-image-2.6-sunburst/edit", label: "GPT Image 2.6 Sunburst" },
    { id: "openai/gpt-image-2.6-flare/edit", label: "GPT Image 2.6 Flare" },
    { id: "xai/grok-imagine-image-2.0-developer/edit", label: "Grok Image 2.0 Dev" },
  ],
  video: [
    { id: "alibaba/wan-3.0-prime/reference-to-video", label: "Wan 3.0 Prime" },
    { id: "bytedance/seedance-2.5/reference-to-video", label: "Seedance 2.5" },
    { id: "bytedance/seedance-2.5-flash/reference-to-video", label: "Seedance 2.5 Flash" },
    { id: "alibaba/wan-3.0/reference-to-video", label: "Wan 3.0" },
  ],
};

/** a model's short name for the menu and the cards */
export const modelLabel = (id: string): string =>
  [...DAILY_MODELS.image, ...DAILY_MODELS.video].find((m) => m.id === id)?.label ?? id.split("/").slice(1).join(" ");
