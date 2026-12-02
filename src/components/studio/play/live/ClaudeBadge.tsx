"use client";
// The badge beside the Studio's title (MC1, the owner: "an indicator … like Claude disconnected"): connected while one of
// the person's connector tokens was used in the last 15 minutes (lib/studio/live.ts CONNECTED_MS). A tap opens
// Settings › Connectors, where the connector's URL is made.

import Link from "next/link";
import type { ClaudeLink } from "@/lib/studio/live";
import "./live.css";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "never");

export function ClaudeBadge({ link }: { link: ClaudeLink | null }) {
  if (!link) return null;
  const title = link.connected
    ? `Claude used the connector at ${when(link.lastUsedAt)}. It can see this Studio's inputs and write the prompt.`
    : link.hasToken
      ? `Claude has not used the connector in the last 15 minutes (last: ${when(link.lastUsedAt)}). Ask Claude, in a chat with the connector on, to look at the Studio.`
      : "No connector yet. Make its URL in Settings › Connectors and add it to Claude.";
  return (
    <Link href="/settings#connect" className={`claude-badge${link.connected ? " on" : ""}`} title={title}>
      <span className="dot" aria-hidden />
      {link.connected ? "Claude connected" : "Claude disconnected"}
    </Link>
  );
}
