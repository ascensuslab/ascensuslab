"use client";

// Agent (2026-10-02, opus5-changes/2026-10-02-mcp/PLAN.md) — the Connect page for the MCP server: the
// connector URL, how to add it to Claude, the safety limits, the status, revoke. The page is
// src/components/agent/AgentConnect.tsx (desktop + phone). Shell + auth live in (app)/layout.tsx.

import AgentConnect from "@/components/agent/AgentConnect";

export default function AgentPage() {
  return <AgentConnect />;
}
