// The MCP server (docs/MCP.md): one McpServer per request (stateless, src/app/api/mcp/[token]/route.ts), its
// instructions = MCP_INSTRUCTIONS, and its tools registered against the request's McpCtx.
// MC1 (2026-12-02, the owner: "strip it and start making the MCP from scratch"): the 84 tools are gone. The connector
// is the Studio's prompt writer: Claude reads what the Image / Video Studio has open (the model, its settings, her, the
// inputs as pictures it can see, the prompt) and writes the prompt back into the box — src/lib/mcp/studio.ts.
// AG1 (2026-12-16, the owner: "we need to be able to see all references … use all tools … instead of using atlas also i
// could be using the app"): the whole app beside it — the read tools (src/lib/mcp/appRead.ts: models and engines, her
// pictures, Trending / Saved / generations, files as pictures) and the run tools (src/lib/mcp/appRun.ts: run any model
// as the Studio's Generate, under the token's guard; get_run). 2.1.0.
// AO1 (2026-12-17, the owner: "even when we use some custom stuff on our own if we are connected it should show up in the
// ascensuslab"): the add tools (src/lib/mcp/appAdd.ts: upload_file, add_generation): work made outside the app becomes the
// person's own generation in History and All generations, with the model and the last prompt it was given. 2.2.0.
// AO3 (2026-12-18, the owner: "we should not have custom engines in the mcp we should have the custom engine RECEPE
// visible so we can reproduce it … the final generational model prompt and inputs, the model … and ofc the original
// video"): the custom engines are recipes (src/lib/mcp/appRecipe.ts: engine_info's steps + last run, get_run's made /
// original / detail), run takes source + recipe (params.via), the token's jobs-in-flight counts its own jobs, and the
// `guide` tool (src/lib/mcp/guide.ts: the app, the tools, the recipes, the rules — for a Claude new to it). 2.3.0.
// AO4 (2026-12-18): run spends only with the confirm code of a dry run of the same request (the person's yes; confirm.ts),
// Qwen 2.1 runs, get_run says when a run is stalled. 2.4.0. AO4b: find_media source library (the Library; her own outfits). 2.5.0.
// LT2: get_run names a Qwen 2.1 picture's version (with LUT / no LUT), the guide says it makes two. 2.5.1.
// AO4c: a run names its original (source, the engine's own, or "none"), part of the person's yes. 2.6.0.
// AO5 (2026-12-19, Bartolic: "can we also send them to content tracker via mcp? … with native export on"): the Content
// Tracker tools (src/lib/mcp/appTracker.ts: send_to_content_tracker — a dry check, then the send on its confirm code, Native
// Export on by default; content_tracker_status). 2.7.0.
// AO6 (2026-12-27, Bartolic: "make sure the connector has that ability"): save_to_folder (src/lib/mcp/appSave.ts — the
// account's own generations into a Saved folder, the app's Save). 2.8.0.
// logToolCalls is the account event log's one MCP choke point (src/lib/accountEvents.ts): it wraps registerTool before the
// tools register, and every tool that is not read-only by its annotations (annotations.readOnlyHint) logs one row per
// call (account, person, tool name, uuid-shaped argument values, 200 / 400 refusal / 500 threw) after the answer.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BRAND } from "@/lib/brand";
import { registerStudio } from "@/lib/mcp/studio";
import { registerAppRead } from "@/lib/mcp/appRead";
import { registerAppRun } from "@/lib/mcp/appRun";
import { registerAppAdd } from "@/lib/mcp/appAdd";
import { registerAppSave } from "@/lib/mcp/appSave";
import { registerAppTracker } from "@/lib/mcp/appTracker";
import { registerGuide } from "@/lib/mcp/guide";
import { MCP_INSTRUCTIONS, type McpCtx } from "@/lib/mcp/types";
import { mcpEventOf, recordEvent } from "@/lib/accountEvents";

/** the server's name a client shows: the brand's slug */
export const MCP_SERVER_NAME = BRAND.slug;
export const MCP_SERVER_VERSION = "2.8.0";

/** One server per request (the HTTP route). */
export function buildServer(ctx: McpCtx): McpServer {
  const server = new McpServer(
    { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
    { instructions: MCP_INSTRUCTIONS },
  );
  logToolCalls(server, ctx);
  registerGuide(server);
  registerStudio(server, ctx);
  registerAppRead(server, ctx);
  registerAppRun(server, ctx);
  registerAppAdd(server, ctx);
  registerAppSave(server, ctx);
  registerAppTracker(server, ctx);
  return server;
}

type ToolCb = (...args: unknown[]) => unknown;
type Register = (name: string, config: { inputSchema?: unknown; annotations?: { readOnlyHint?: unknown } } & Record<string, unknown>, cb: ToolCb) => unknown;
/** the event log's MCP choke point (see the header) — wraps `server.registerTool` once, so every tool registered after it
 *  that is not read-only by its annotations notes its calls. A tool with an input schema gets (args, extra): the ids come from
 *  `args` alone (never `extra`); the answer is returned as the tool gave it. */
export function logToolCalls(server: McpServer, ctx: Pick<McpCtx, "userId" | "actorId" | "admin">): void {
  const target = server as unknown as { registerTool: Register };
  const register = target.registerTool.bind(server) as Register;
  target.registerTool = (name, config, cb) => {
    if (config?.annotations?.readOnlyHint === true || typeof cb !== "function") return register(name, config, cb);
    const note = (args: unknown, status: number) => recordEvent(() => ctx.admin, mcpEventOf(name, ctx.userId, ctx.actorId ?? null, args, status));
    const hasInput = config?.inputSchema !== undefined;
    const wrapped: ToolCb = async (...args) => {
      try {
        const res = await cb(...args);
        note(hasInput ? args[0] : undefined, (res as { isError?: unknown } | null)?.isError === true ? 400 : 200);
        return res;
      } catch (err) {
        note(hasInput ? args[0] : undefined, 500);
        throw err;
      }
    };
    return register(name, config, wrapped);
  };
}

