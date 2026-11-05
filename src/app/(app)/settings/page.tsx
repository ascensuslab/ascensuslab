"use client";

// Settings `/settings` (ST1, 2026-11-05 — opened from the account menu; docs/SETTINGS.md): the keys, the connectors (the Claude
// connector, Trend Hub) and the team's members — everything that is not the spend (the spend stays on Costs, `/credits`). The
// page is src/components/settings/SettingsPage.tsx; the boxes' stylesheet (costs.css) and the page's frame (settings.css) are
// loaded here (the pure goldens import the components, tsx loads no CSS). Shell + auth live in (app)/layout.tsx.

import SettingsPage from "@/components/settings/SettingsPage";
import "@/components/costs/costs.css";
import "@/components/settings/settings.css";

export default function Settings() {
  return <SettingsPage />;
}
