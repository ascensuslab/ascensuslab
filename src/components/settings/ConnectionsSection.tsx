"use client";

// Settings › Connections (#connect; #hub lands here too — docs/SETTINGS.md): two cards, each person's own — the Claude
// connector (costs/ConnectPanel.tsx, docs/MCP.md) and Trend Hub (costs/HubConnectBox.tsx, docs/TRENDING.md). The section
// reads both once on open; the Trend Hub sign-in's notice (/settings?hub=<notice>#hub) is read here and shown on its card.

import { SectionBody, SectionHead } from "@/components/settings/SectionHead";
import { ConnectCard, useConnection } from "@/components/costs/ConnectPanel";
import { HubCard, useHubBox } from "@/components/costs/HubConnectBox";

const CONNECTIONS_COPY = { title: "Connections" } as const;

export function ConnectionsSection() {
  const conn = useConnection();
  const hub = useHubBox();
  return (
    <section className="se-sec" aria-label={CONNECTIONS_COPY.title} data-settings-connect>
      <SectionHead title={CONNECTIONS_COPY.title} />
      <SectionBody>
        <ConnectCard st={conn.st} notSetUp={conn.notSetUp} take={conn.take} />
        <HubCard hub={hub} />
      </SectionBody>
    </section>
  );
}
