// The MCP server's shared types. Every tool module exports register<Group>(server, ctx); the route builds one McpCtx per
// request from the token in the path (auth.ts) and a Guard over it (guard.ts).
import type { SupabaseClient } from "@supabase/supabase-js";
import { BRAND } from "@/lib/brand";

/** The MCP server's instructions — every client gets them at connect time. MC1: the connector is the Studio's prompt
 *  writer (src/lib/mcp/studio.ts). The product's name is the brand's. */
export const MCP_INSTRUCTIONS =
  `You write prompts for ${BRAND.name}'s Image Studio and Video Studio. get_studio shows what the owner has open right now: the engine (model) and its settings, the character, every input picture or video with its tag (@img1, @img2, @vid1 — the owner calls them img1, img2…) and the prompt box. Look at the inputs, follow the owner's short instruction, and put the prompt in the box with write_prompt, referring to the inputs by their tags. Nothing is generated: the owner presses Generate in the app.`;

export type McpCtx = {
  /** the ACCOUNT the token acts for — every read and write is scoped to it (the admin client bypasses RLS). a
   *  member's token acts for the owner's account; an owner's for their own (= actorId) */
  userId: string;
  /** the ACCOUNT's owner-id set (the account + its former owners): what every READ-side own-file check takes. Read it
  *  through storageOwners.ownerSetOf(ctx) — absent = [userId]. New keys stay under userId. */
  ownerIds?: readonly string[];
  /** the token's PERSON (api_tokens.user_id) — what the actor columns are stamped with; absent = the account itself */
  actorId?: string;
  /** the actor columns exist (the token's profile answered account_id) */
  actorColumns?: boolean;
  /** the token's person's role on the account (a member: capped per day, the keys read-only); absent = the owner */
  role?: "owner" | "manager";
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
  /** spread into params of every row the server creates: { via: { token, tokenName, at, claim? } } — `claim` = the last
  *  atomic claim this guard made (the row carrying it covers the claim) */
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
