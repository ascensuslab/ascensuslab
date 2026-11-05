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
  /** the ACCOUNT the token acts for — every read and write is scoped to it (the admin client bypasses RLS). TM1: a
   *  member's token acts for the owner's account; an owner's for their own (= actorId) */
  userId: string;
  /** OF1 (2026-11-05): the ACCOUNT's owner-id set (the account + its former owners — storageOwners.ownerIdsOf, read with
   *  the token): what every READ-side own-file check takes. Read it through storageOwners.ownerSetOf(ctx) — absent =
   *  [userId] (a golden's ctx). New keys stay under userId. */
  ownerIds?: readonly string[];
  /** TM1: the token's PERSON (api_tokens.user_id) — what the actor columns are stamped with (team.ts actorOf); absent =
   *  the account itself (a golden's ctx) */
  actorId?: string;
  /** TM1: phase-by's columns are there (the token's profile answered account_id) */
  actorColumns?: boolean;
  /** TM1: the token's person's role on the account (a member: capped per day, the keys read-only); absent = the owner */
  role?: "owner" | "member";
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
