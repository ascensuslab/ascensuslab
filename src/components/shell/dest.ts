// The strip's tabs, strings and the route → tab rule (slice U0, 2026-10-12 — round 7 CHANGES §1 "Copy (strip)"; the
// Hairline README "History — Runs merged in"). Pure, shared by the desktop strip (Strip.tsx) and the phone kit.

export type StripDest = "feed" | "workflows" | "playground" | "characters" | "trending" | "history" | "agent";

/** The tabs, in the strip's order (CHANGES §1 "Copy (strip)"). */
export const STRIP_TABS: { dest: StripDest; label: string; href: string }[] = [
  { dest: "feed", label: "Feed", href: "/feed" },
  { dest: "workflows", label: "Workflows", href: "/workflows" },
  { dest: "playground", label: "Playground", href: "/playground" }, // U4 (2026-10-12): /models redirects here
  { dest: "characters", label: "Characters", href: "/characters" },
  { dest: "trending", label: "Trending", href: "/trending" },
  { dest: "history", label: "History", href: "/history" },
  { dest: "agent", label: "Agent", href: "/agent" },
];

/** The strip's strings (CHANGES §1 "Copy (strip)"; the field's accessible name from Main's inline copy). */
export const STRIP_COPY = {
  logo: "Realstagram",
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

/** The tab a path lights; null = none (`/` — it redirects to the Feed since U8 —, Costs `/credits`). Runs merged into History
 *  (Hairline README "History — Runs merged in"), so `/runs*` lights History. Exported for the goldens. */
export function destOf(path: string): StripDest | null {
  const p = path.split("?")[0].split("#")[0] || "/";
  if (under(p, "/feed")) return "feed";
  if (under(p, "/workflows")) return "workflows";
  if (under(p, "/models") || under(p, "/playground")) return "playground";
  if (under(p, "/characters")) return "characters";
  if (under(p, "/trending")) return "trending";
  if (under(p, "/history") || under(p, "/runs")) return "history";
  if (under(p, "/agent")) return "agent";
  return null;
}
