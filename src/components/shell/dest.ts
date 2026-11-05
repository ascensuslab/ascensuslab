// The strip's tabs, strings and the route → tab rule (slice U0, 2026-10-12 — round 7 CHANGES §1 "Copy (strip)"; the
// Hairline README "History — Runs merged in"). Pure, shared by the desktop strip (Strip.tsx) and the phone kit.
// ST1 (2026-10-17 — round 10 CHANGES §1, Daniel's pick "next to Feed"): the Studio sits second; the Agent tab is gone —
// its reviews live at /reviews (slice R2), which lights History, and old /agent links do too.
// SV1 (2026-10-19, docs/SAVED.md): Saved — the user's own folders of agency reels — sits between Trending and History.
// Studio round 11 (SR1, 2026-10-31 — CHANGES §1.1, Daniel): Workflows moved from third to last. The phone TAB_BAR is
// separate (TabBar.tsx) and unchanged (the handoff's open point 11.4).
// LB1 (2026-11-04, Daniel: "we need library for clothing / background / misc items"): Library — the wardrobe as a page —
// right after Saved. The phone reaches it from the account menu (the Feed switch has no room for a fourth segment at 390).

import { BRAND } from "@/lib/brand";

export type StripDest = "feed" | "studio" | "workflows" | "playground" | "characters" | "trending" | "saved" | "library" | "history";

/** The tabs, in the strip's order (round 11 CHANGES §1.1: Feed · Studio · Playground · Characters · Trending · Saved ·
 *  History · Workflows — Workflows last; round 10 had it third; SV1 added Saved after Trending; LB1 Library after Saved). */
export const STRIP_TABS: { dest: StripDest; label: string; href: string }[] = [
  { dest: "feed", label: "Feed", href: "/feed" },
  { dest: "studio", label: "Studio", href: "/studio" },
  { dest: "playground", label: "Playground", href: "/playground" }, // U4 (2026-10-12): /models redirects here
  { dest: "characters", label: "Characters", href: "/characters" },
  { dest: "trending", label: "Trending Hub", href: "/trending" }, // LT1 (2026-11-04, Daniel): the page's name
  { dest: "saved", label: "Saved", href: "/saved" }, // SV1 (2026-10-19)
  { dest: "library", label: "Library", href: "/library" }, // LB1 (2026-11-04)
  { dest: "history", label: "History", href: "/history" },
  { dest: "workflows", label: "Workflows", href: "/workflows" }, // round 11: last
];

/** The strip's strings (CHANGES §1 "Copy (strip)"; the field's accessible name from Main's inline copy). */
export const STRIP_COPY = {
  logo: BRAND.name, // BR1: the brand's name
  field: "Search or jump to…",
  fieldKey: "⌘K",
  fieldTitle: "Search or jump to · ⌘K",
  fieldLabel: "Search or jump to",
  account: "Account",
  running: (n: number) => `${n} running`,
} as const;

/** History filtered to Running (D13) — the "{n} running" link. */
export const RUNNING_HREF = "/history?status=running";

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** The tab a path lights; null = none (`/` — it redirects to the Feed since U8 —, Costs `/credits`, Settings `/settings`). Runs merged into History
 *  (Hairline README "History — Runs merged in"), so `/runs*` lights History; so do the agent's reviews (`/reviews*`, and
 *  the old `/agent*` links that redirect there — ST1). Exported for the goldens. */
export function destOf(path: string): StripDest | null {
  const p = path.split("?")[0].split("#")[0] || "/";
  if (under(p, "/feed")) return "feed";
  if (under(p, "/studio")) return "studio";
  if (under(p, "/workflows")) return "workflows";
  if (under(p, "/models") || under(p, "/playground")) return "playground";
  if (under(p, "/characters")) return "characters";
  if (under(p, "/trending")) return "trending";
  if (under(p, "/saved")) return "saved";
  if (under(p, "/library")) return "library";
  if (under(p, "/history") || under(p, "/runs") || under(p, "/reviews") || under(p, "/agent")) return "history";
  return null;
}
