// The MCP server's shared types (opus5-changes/2026-10-02-mcp/PLAN.md "Build contract"). Every tool module
// exports register<Group>(server: McpServer, ctx: McpCtx): void; the route builds one McpCtx per request
// from the token in the path (src/lib/mcp/auth.ts) and a Guard over it (src/lib/mcp/guard.ts).
import type { SupabaseClient } from "@supabase/supabase-js";
import { BRAND } from "@/lib/brand";

/** The MCP server's instructions — every client gets them at connect time (Daniel, 2026-10-02: no
 *  playbook in the app; the owner instructs in the chat). BR1: the product's name is the brand's. */
export const MCP_INSTRUCTIONS =
  `You operate ${BRAND.name} for its owner through these tools. The owner's chat message is the instruction; ask before anything paid you are unsure about.`;

export type McpCtx = {
  /** the token's owner — every read and write is scoped to this user (the admin client bypasses RLS) */
  userId: string;
  /** api_tokens.id — what params.via.token stamps */
  tokenId: string;
  tokenName: string;
  /** the service-role client */
  admin: SupabaseClient;
  guard: Guard;
  /** when this request's work must be done by (ms since the epoch): the route's start + 280 s
   *  (maxDuration 300 less a margin, as /api/video). Pass it on as startWanJob's / startSwapJob's /
   *  startUpscaleJob's deadline; absent = their own default. */
  deadlineMs?: number;
};

export type Guard = {
  /** throws McpRefusal (words) when the token is paused, or today's spend + estUsd would pass the cap */
  assertCanSpend(estUsd: number, what: string): Promise<void>;
  /** throws McpRefusal when the token is paused, or this user already has max_in_flight jobs in flight */
  assertSlot(): Promise<void>;
  /** spread into params of every row the server creates: { via: { token, tokenName, at, claim? } } — `claim` = the
   *  last atomic claim this guard made (phase-aw; the row carrying it covers the claim) */
  stamp(): { via: { token: string; tokenName: string; at: string; claim?: string } };
  budget(): Promise<{
    capUsd: number | null;
    spentTodayUsd: number;
    inFlight: number;
    maxInFlight: number | null;
    paused: boolean;
  }>;
};

/** A guard's refusal: the message is meant for the agent (no stack, no keys). Thrown from a tool, the
 *  SDK answers it as { isError: true, content: [{ type: "text", text: message }] }. */
export class McpRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = "McpRefusal";
  }
}
