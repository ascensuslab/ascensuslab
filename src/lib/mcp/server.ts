// The MCP server (docs/MCP.md): one McpServer per request (stateless, src/app/api/mcp/[token]/route.ts), its
// instructions = MCP_INSTRUCTIONS (kept verbatim), and every tool group registered against the request's McpCtx. Each
// group lives in its own file and exports register<Group>(server, ctx).
// logToolCalls is the account event log's one MCP choke point (src/lib/accountEvents.ts): it wraps registerTool before the
// groups register, and every tool that is not read-only by its annotations (annotations.readOnlyHint) logs one row per
// call (account, person, tool name, uuid-shaped argument values, 200 / 400 refusal / 500 threw) after the answer. The
// groups mix reads and writes, so the annotation decides, never the group.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BRAND } from "@/lib/brand";
import { registerBudget } from "@/lib/mcp/tools/budget";
import { registerRead } from "@/lib/mcp/tools/read";
import { registerTrending } from "@/lib/mcp/tools/trending";
import { registerPrompt } from "@/lib/mcp/tools/prompt";
import { registerAct } from "@/lib/mcp/tools/act";
import { registerManage } from "@/lib/mcp/tools/manage";
import { registerAtlas } from "@/lib/mcp/tools/atlas";
import { registerCarousel } from "@/lib/mcp/tools/carousel";
import { registerModels } from "@/lib/mcp/tools/models";
import { registerNotes } from "@/lib/mcp/tools/notes";
import { registerWorkflows } from "@/lib/mcp/tools/workflows";
import { registerReviews } from "@/lib/mcp/tools/reviews";
import { registerExport } from "@/lib/mcp/tools/export";
import { registerSaved } from "@/lib/mcp/tools/saved";
import { MCP_INSTRUCTIONS, type McpCtx } from "@/lib/mcp/types";
import { mcpEventOf, recordEvent } from "@/lib/accountEvents";

/** the server's name a client shows: the brand's slug */
export const MCP_SERVER_NAME = BRAND.slug;
export const MCP_SERVER_VERSION = "1.0.0";

/** One server per request (the HTTP route). The tools' after-the-answer work runs in next/server `after()`. */
export function buildServer(ctx: McpCtx): McpServer {
  const server = new McpServer(
    { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
    { instructions: MCP_INSTRUCTIONS },
  );
  logToolCalls(server, ctx);
  registerBudget(server, ctx);
  registerRead(server, ctx);
  registerTrending(server, ctx);
  registerPrompt(server, ctx);
  registerAct(server, ctx);
  registerManage(server, ctx);
  registerAtlas(server, ctx);
  registerCarousel(server, ctx);
  registerModels(server, ctx);
  registerNotes(server, ctx);
  registerWorkflows(server, ctx);
  registerReviews(server, ctx);
  registerExport(server, ctx); // export_zip
  registerSaved(server, ctx); // the Saved folders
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

