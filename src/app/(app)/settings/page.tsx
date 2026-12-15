"use client";

// Settings `/settings` (opened from the account menu; docs/SETTINGS.md): the account, the keys, the connectors (the
// Claude connector, Trend Hub), the team's members and the activity — everything that is not the spend (that stays on
// Costs, `/credits`). The page is src/components/settings/SettingsPage.tsx; the boxes' stylesheet (costs.css) and the
// page's frame (settings.css) are loaded here (the pure goldens import the components, tsx loads no CSS). Shell + auth
// live in (app)/layout.tsx.

import SettingsPage from "@/components/settings/SettingsPage";
import "@/components/costs/costs.css";
import "@/components/settings/settings.css";
import "@/components/settings/section.css";
import "@/components/settings/team/team.css";
import "@/components/settings/activity/activity.css";

export default function Settings() {
  return <SettingsPage />;
}
