// The MCP server's shared types. Every tool module exports register<Group>(server, ctx); the route builds one McpCtx per
// request from the token in the path (auth.ts) and a Guard over it (guard.ts).
import type { SupabaseClient } from "@supabase/supabase-js";
import { BRAND } from "@/lib/brand";

/** The MCP server's instructions — every client gets them at connect time. MC1: the Studio's prompt writer
 *  (src/lib/mcp/studio.ts); AG1 (2026-12-16): the whole app — its references and every model as the Studio runs them
 *  (appRead.ts, appRun.ts); AO1 (2026-12-17): work made outside the app, added as the owner's own (appAdd.ts); AO5 (2026-12-19):
 *  the Content Tracker send (appTracker.ts); AO6 (2026-12-27): saving into a Saved folder (appSave.ts). The product's
 *  name is the brand's. */
export const MCP_INSTRUCTIONS =
  `You work in ${BRAND.name}, the agency's app for pictures and videos of its characters. You see what the owner sees and make what the Studio makes. ` +
  `New to the app: call guide first (how it works, what each of her pictures is for, the engines' recipes, the money, the agency's rules). ` +
  `get_studio shows the Image Studio or Video Studio the owner has open (the model, its settings, the character, every input with its tag @img1, @img2, @vid1, the prompt box); write_prompt puts a prompt in that box for the owner to press Generate. ` +
  `find_engines lists every model (the whole catalog), the custom engines and the tools; engine_info gives a model's inputs and price, or a custom engine's recipe. Qwen 2.1 (custom:qwen21, the head swap) runs through run like a model. The other custom engines (Motion control, Pose control, …) are not run here: engine_info shows each one's steps and its last run's final model call (the model, the prompt as sent, the files, the settings) and the original it was made from, and get_run with detail: true shows every step of a run as it ran; make the same thing with that model through run, passing source (the original) and recipe (the engine's name). characters gives a character's description and every picture of hers; find_media finds references in Trending, Saved, the account's own generations and the Library (outfits, backgrounds, props; a character's own outfits); view_media shows any of those files as pictures. ` +
  `run makes pictures and videos through the app on the account's own key, exactly as the Studio's Generate (the try shows in the Studio, History and the Feed): it spends only on the person's yes: dry_run: true first (free) gives the price and what is sent — show the person the model, the files, the prompt, the settings, the price and the original (source: the reel or picture it remakes, or "none") and wait for their yes; then run again with the same request and confirm = the dry run's code (refused without it). get_run (wait_seconds) returns the files; a run marked stalled has not started: tell the person and stop waiting. ` +
  `add_generation brings a picture or video made OUTSIDE the app (a model called straight on the provider, a custom pipeline) into it as the owner's own generation, with the model and the request it was made with: use it after making something outside the app, so it shows in History and All generations (upload_file first for a file on your own machine). ` +
  `save_to_folder saves the account's own generations (a run's results, an upscale) into a Saved folder, as the app's Save (free); the Content Tracker only takes files saved in a character's folder, so save them first. ` +
  `send_to_content_tracker sends the account's own pictures and videos (a Saved folder, or files) to the agency's Content Tracker with Native Export on (the iPhone look and metadata on a copy), as the app's Send to the Content Tracker: dry_run: true first (free) shows the files, her Content Tracker model and the Native Export settings — show them to the person and wait for their yes, then call it again with confirm = the dry run's code. content_tracker_status says where those files are. ` +
  `In a prompt, refer to the input pictures by their tags (@img1 is the first picture, @vid1 the first video): the app writes each the model's way. Runs spend the account's money: never start one the person has not seen and confirmed, not even to test, and never run more than confirmed.`;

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
