// The Agent tab (Hairline A1, 2026-10-12 — round 7 CHANGES §4; the phone package §2): the Thread | Reviews switch
// (?view=reviews = the board), the Connect button (today's Connect page lives in its panel now — it was this route's page
// since 2026-10-02). The tab is src/components/agent/AgentTab.tsx; its stylesheet loads here (the goldens import the
// components — tsx loads no CSS). Shell + auth: (app)/layout.tsx.

import { Suspense } from "react";
import "@/components/agent/agent.css";
import AgentTab from "@/components/agent/AgentTab";

export default function AgentPage() {
  return (
    <Suspense fallback={null}>
      <AgentTab />
    </Suspense>
  );
}
