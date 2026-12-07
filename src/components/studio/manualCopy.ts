// OP8 D5: the words "Do manually in the Studio" shows — on their own so the Lightbox's Do manually (trending/copy/
// DoManually.tsx) doesn't load studioView.ts (≈ 2,100 lines of the Studio's view model) on every media page.
// studioView.ts's STUDIO_COPY takes them from here.
export const MANUAL_COPY = {
  doManually: "Do manually in the Studio",
  dmHint: (forName: string | null) => `Opens the Studio with this clip${forName ? `, for ${forName}` : ""}. It asks nothing here, and nothing is spent until you press Run there.`,
} as const;
