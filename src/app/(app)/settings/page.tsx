"use client";

// Settings `/settings` (opened from the account menu; docs/SETTINGS.md): the account, the API keys, the connections (the
// Claude connector, Trend Hub), the team and the activity — everything that is not the spend (that stays on Costs,
// `/credits`). The page is src/components/settings/SettingsPage.tsx (the frame: the sidebar + the section the URL's hash
// names). The stylesheets are loaded here (the pure goldens import the components, tsx loads no CSS): settings.css (the
// frame + Account / API keys / Connections), section.css (every section's head), team.css / activity.css (those two
// sections), costs-section.css (Settings › Costs, SR4), costs.css (the shared .co-keys / .cn-* vocabulary the API keys
// and Connections cards still draw with, and Team's .mb-bad).
// Suspense: the frame reads useSearchParams (a router navigation that only changes the hash). Shell + auth live in
// (app)/layout.tsx.

import { Suspense } from "react";
import SettingsPage from "@/components/settings/SettingsPage";
import "@/components/costs/costs.css";
import "@/components/settings/settings.css";
import "@/components/settings/section.css";
import "@/components/settings/team/team.css";
import "@/components/settings/activity/activity.css";
import "@/components/settings/costs/costs-section.css";

export default function Settings() {
  return (
    <Suspense>
      <SettingsPage />
    </Suspense>
  );
}
