// The app's own Claude model, pinned in ONE place (Hairline A3, D5: Haiku 5.5 — Daniel, 2026-10-13). Since R1
// (2026-10-15, the in-app agent retired) it serves the two app-paid calls that stayed: the Trending outfit pick
// (src/lib/trending/outfitPick.ts) and the wardrobe describe (src/lib/wardrobeDescribeServer.ts); Costs names it.
// No imports: the browser reads the name (model disclosure), the server the id (./client.ts).
// To change the model: both lines here and the price table in ./cost.ts.
export const HAIKU_MODEL = "claude-haiku-5-5";
/** What the UI names the model (every step names its model; the host is never named). */
export const HAIKU_MODEL_NAME = "Claude Haiku 5.5";
